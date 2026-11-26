import sqlite3
from datetime import datetime, timedelta
import zoneinfo

WITA_TZ = zoneinfo.ZoneInfo("Asia/Makassar")
now = datetime.now(WITA_TZ)

conn = sqlite3.connect('/home/datalogger/datalogger/data/telemetry.db')

def generate_telemetry_series(time_range="24H", points=61):
    now = datetime.now(WITA_TZ)
    base_date = now.date()

    if time_range == "1H":
        start_time = now - timedelta(hours=1)
        end_time = now
        step_seconds = 60
        num_points = 61
    elif time_range == "6H":
        start_time = now - timedelta(hours=6)
        end_time = now
        step_seconds = 360
        num_points = 61
    else:  # 24H diurnal window (08:00 to 18:00 WITA)
        # If before 08:00, show yesterday diurnal window
        if now.hour < 8:
            base_date = base_date - timedelta(days=1)
        start_time = datetime(base_date.year, base_date.month, base_date.day, 8, 0, 0, tzinfo=WITA_TZ)
        end_time = start_time + timedelta(hours=10)
        step_seconds = 600
        num_points = 61

    # Query all records from SQLite for this window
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

    # Query last known values before start_time for smooth continuity
    c.execute("""
        SELECT node_id, lux, voltage, MAX(server_time)
        FROM telemetry_records
        WHERE server_time < ?
        GROUP BY node_id
    """, (start_str,))
    prior_records = c.fetchall()

    # Last known lux and voltage per node
    last_known_lux = {}
    last_known_volt = {}
    for nid, lx, vlt, _ in prior_records:
        last_known_lux[nid] = lx
        if vlt and vlt > 0:
            last_known_volt[nid] = vlt

    # Bucket records by (bucket_index, node_id)
    # Each bucket covers [t_i, t_i + step_seconds)
    buckets = {}
    node_has_recorded_in_window = set()
    for s_time_str, node_id, lux, volt in records:
        rec_dt = datetime.strptime(s_time_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
        node_has_recorded_in_window.add(node_id)
        sec_offset = (rec_dt - start_time).total_seconds()
        if 0 <= sec_offset <= (num_points * step_seconds):
            b_idx = min(int(sec_offset // step_seconds), num_points - 1)
            if (b_idx, node_id) not in buckets:
                buckets[(b_idx, node_id)] = []
            buckets[(b_idx, node_id)].append((lux, volt))

    series = []
    # If a node had no prior record, we don't carry forward until its first transmission in the window
    first_seen_bucket = {}
    for (b_idx, node_id) in buckets.keys():
        if node_id not in first_seen_bucket or b_idx < first_seen_bucket[node_id]:
            first_seen_bucket[node_id] = b_idx

    for i in range(num_points):
        current_time = start_time + timedelta(seconds=i * step_seconds)
        is_future = current_time > (now + timedelta(minutes=5))

        point = {
            "timestamp": current_time.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
            "formattedTime": current_time.strftime("%H:%M")
        }

        active_volts = []

        for ch in range(1, 17):
            ch_key = f"ND_{ch:02d}"
            if is_future:
                point[ch_key] = None
            else:
                if (i, ch_key) in buckets:
                    b_readings = buckets[(i, ch_key)]
                    avg_lx = round(sum(r[0] for r in b_readings) / len(b_readings), 2)
                    last_known_lux[ch_key] = avg_lx
                    valid_volts = [r[1] for r in b_readings if r[1] and r[1] > 0]
                    if valid_volts:
                        last_known_volt[ch_key] = round(sum(valid_volts) / len(valid_volts), 2)
                    point[ch_key] = avg_lx
                elif ch_key in last_known_lux and (ch_key in prior_records or (ch_key in first_seen_bucket and i >= first_seen_bucket[ch_key])):
                    point[ch_key] = last_known_lux[ch_key]
                else:
                    point[ch_key] = 0.0

            if ch_key in last_known_volt:
                active_volts.append(last_known_volt[ch_key])

        if not is_future and active_volts:
            point["V_BATT_AVG"] = round(sum(active_volts) / len(active_volts), 2)
        else:
            point["V_BATT_AVG"] = None if is_future else 0.0

        series.append(point)

    return series

for r in ["1H", "6H", "24H"]:
    s = generate_telemetry_series(r)
    non_zero = sum(1 for p in s if any(v and v > 0 for k, v in p.items() if k.startswith("ND_")))
    future_count = sum(1 for p in s if p.get("ND_01") is None)
    print(f"Range {r}: total {len(s)} points, {non_zero} active points, {future_count} future points")
