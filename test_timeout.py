import sqlite3
from datetime import datetime, timedelta
import zoneinfo

WITA_TZ = zoneinfo.ZoneInfo("Asia/Makassar")
now = datetime.now(WITA_TZ)

conn = sqlite3.connect('/home/datalogger/datalogger/data/telemetry.db')

def build_series(time_range="24H"):
    now = datetime.now(WITA_TZ)
    if time_range == "1H":
        start_time = now - timedelta(hours=1)
        step_seconds = 60
        num_points = 61
        timeout_seconds = 600  # 10 minutes timeout in 1H view
    elif time_range == "6H":
        start_time = now - timedelta(hours=6)
        step_seconds = 360
        num_points = 61
        timeout_seconds = 1800 # 30 minutes timeout in 6H view
    else: # 24H rolling
        start_time = now - timedelta(hours=24)
        step_seconds = 1440
        num_points = 61
        timeout_seconds = 3600 # 60 minutes timeout in 24H view
        
    end_time = now
    start_str = start_time.strftime("%Y-%m-%d %H:%M:%S")
    end_str = end_time.strftime("%Y-%m-%d %H:%M:%S")
    
    c = conn.cursor()
    c.execute("""
        SELECT server_time, node_id, lux, voltage
        FROM telemetry_records
        WHERE server_time >= ? AND server_time <= ?
        ORDER BY server_time ASC
    """, (start_str, end_str))
    records = c.fetchall()
    
    # Query last known before start_time
    c.execute("""
        SELECT node_id, lux, voltage, MAX(server_time)
        FROM telemetry_records
        WHERE server_time < ?
        GROUP BY node_id
    """, (start_str,))
    prior = {row[0]: (row[1], row[2], row[3]) for row in c.fetchall()}
    
    buckets = {}
    for s_time_str, node_id, lux, volt in records:
        rec_dt = datetime.strptime(s_time_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
        sec_offset = (rec_dt - start_time).total_seconds()
        if 0 <= sec_offset <= (num_points * step_seconds):
            b_idx = min(int(sec_offset // step_seconds), num_points - 1)
            if (b_idx, node_id) not in buckets:
                buckets[(b_idx, node_id)] = []
            buckets[(b_idx, node_id)].append((lux, volt, rec_dt))
                
    last_known = {}
    last_known_time = {}
    last_known_volt = {}
    
    # Initialize from prior records if within timeout
    for nid, (lx, vlt, s_time) in prior.items():
        prior_dt = datetime.strptime(s_time, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
        if (start_time - prior_dt).total_seconds() <= timeout_seconds:
            last_known[nid] = lx
            last_known_time[nid] = prior_dt
            if vlt and vlt > 0:
                last_known_volt[nid] = vlt

    series = []
    for i in range(num_points):
        t = start_time + timedelta(seconds=i * step_seconds)
        pt = {
            "timestamp": t.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
            "formattedTime": t.strftime("%H:%M")
        }
        
        is_night = (t.hour >= 19 or t.hour < 6)
        active_volts = []
        
        for ch in range(1, 17):
            ch_key = f"ND_{ch:02d}"
            if (i, ch_key) in buckets:
                readings = buckets[(i, ch_key)]
                avg_lx = round(sum(r[0] for r in readings) / len(readings), 2)
                last_known[ch_key] = avg_lx
                last_known_time[ch_key] = readings[-1][2]
                valid_v = [r[1] for r in readings if r[1] and r[1] > 0]
                if valid_v:
                    last_known_volt[ch_key] = round(sum(valid_v) / len(valid_v), 2)
                pt[ch_key] = avg_lx
            elif ch_key in last_known and last_known_time.get(ch_key):
                time_diff = (t - last_known_time[ch_key]).total_seconds()
                if is_night or time_diff > timeout_seconds:
                    pt[ch_key] = 0.0 # Timed out or night
                else:
                    pt[ch_key] = last_known[ch_key]
            else:
                pt[ch_key] = 0.0
                
            if ch_key in last_known_volt:
                # Only include voltage if recently updated
                if (t - last_known_time.get(ch_key, t - timedelta(hours=10))).total_seconds() <= timeout_seconds * 2:
                    active_volts.append(last_known_volt[ch_key])
                
        pt["V_BATT_AVG"] = round(sum(active_volts) / len(active_volts), 2) if active_volts else 0.0
        series.append(pt)
        
    return series

for r in ["1H", "6H", "24H"]:
    s = build_series(r)
    print(f"=== {r} (points: {len(s)}) ===")
    samples = [p for p in s if any(v > 0 for k, v in p.items() if k.startswith("ND_"))]
    print(f"Active points: {len(samples)}/{len(s)}")
    if samples:
        for p in samples[::max(1, len(samples)//4)][:5]:
            vals = {k: v for k, v in p.items() if k.startswith("ND_") and v > 0}
            print(f"  {p['formattedTime']}: {vals}")
