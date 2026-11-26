import sqlite3
from datetime import datetime, timedelta
import zoneinfo

WITA_TZ = zoneinfo.ZoneInfo("Asia/Makassar")
now = datetime.now(WITA_TZ)
today = now.date()

print(f"Current WITA time: {now}")

# Diurnal working window: 08:00 to 18:00 WITA
base_date = today
if now.hour < 8:
    base_date = base_date - timedelta(days=1)

start_time = datetime(base_date.year, base_date.month, base_date.day, 8, 0, 0, tzinfo=WITA_TZ)
end_time = datetime(base_date.year, base_date.month, base_date.day, 18, 0, 0, tzinfo=WITA_TZ)
step_seconds = 600 # 10 minutes
num_points = 61
timeout_seconds = 3600

conn = sqlite3.connect('/home/datalogger/datalogger/data/telemetry.db')
c = conn.cursor()

start_str = start_time.strftime("%Y-%m-%d %H:%M:%S")
end_str = end_time.strftime("%Y-%m-%d %H:%M:%S")

c.execute("""
    SELECT server_time, node_id, lux, voltage
    FROM telemetry_records
    WHERE server_time >= ? AND server_time <= ?
    ORDER BY server_time ASC
""", (start_str, end_str))
records = c.fetchall()
print(f"Records in diurnal window ({start_str} to {end_str}): {len(records)}")

buckets = {}
for s_time_str, node_id, lux, volt in records:
    rec_dt = datetime.strptime(s_time_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
    sec_offset = (rec_dt - start_time).total_seconds()
    if 0 <= sec_offset <= (num_points * step_seconds):
        b_idx = min(int(sec_offset // step_seconds), num_points - 1)
        if (b_idx, node_id) not in buckets:
            buckets[(b_idx, node_id)] = []
        buckets[(b_idx, node_id)].append((lux, volt, rec_dt))

series = []
last_known = {}
last_known_time = {}
last_known_volt = {}

for i in range(num_points):
    t = start_time + timedelta(seconds=i * step_seconds)
    is_future = t > (now + timedelta(minutes=5))
    formatted_time = t.strftime("%H:%M")
    
    pt = {
        "timestamp": t.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "formattedTime": formatted_time
    }
    
    active_volts = []
    for ch in range(1, 17):
        ch_key = f"ND_{ch:02d}"
        if is_future:
            pt[ch_key] = None
        else:
            if (i, ch_key) in buckets:
                b_recs = buckets[(i, ch_key)]
                avg_lx = round(sum(r[0] for r in b_recs) / len(b_recs), 2)
                last_known[ch_key] = avg_lx
                last_known_time[ch_key] = b_recs[-1][2]
                valid_v = [r[1] for r in b_recs if r[1] and r[1] > 0]
                if valid_v:
                    last_known_volt[ch_key] = round(sum(valid_v) / len(valid_v), 2)
                pt[ch_key] = avg_lx
            elif ch_key in last_known and last_known_time.get(ch_key):
                time_diff = (t - last_known_time[ch_key]).total_seconds()
                if time_diff > timeout_seconds:
                    pt[ch_key] = 0.0
                else:
                    pt[ch_key] = last_known[ch_key]
            else:
                pt[ch_key] = 0.0
                
            if ch_key in last_known_volt:
                if (t - last_known_time.get(ch_key, t)).total_seconds() <= timeout_seconds * 2:
                    active_volts.append(last_known_volt[ch_key])
                    
    pt["V_BATT_AVG"] = round(sum(active_volts) / len(active_volts), 2) if active_volts else (None if is_future else 0.0)
    series.append(pt)

print(f"Total points: {len(series)}")
print("Point 0 (Start):", series[0]["formattedTime"], "Timestamp:", series[0]["timestamp"])
print("Point 24 (Solar Noon):", series[24]["formattedTime"], "Timestamp:", series[24]["timestamp"])
print("Point 60 (End):", series[60]["formattedTime"], "Timestamp:", series[60]["timestamp"])

print("Samples around current time:")
for pt in series:
    if "08:10" <= pt["formattedTime"] <= "09:30":
        active = {k: v for k, v in pt.items() if k.startswith("ND_") and v is not None and v > 0}
        print(f"  {pt['formattedTime']} WITA: {active}")

print("Future point sample:")
print("12:00 WITA:", {k: v for k, v in series[24].items() if k in ["formattedTime", "ND_01", "ND_08", "V_BATT_AVG"]})
