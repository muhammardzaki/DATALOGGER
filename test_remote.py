import sqlite3
from datetime import datetime, timedelta
import zoneinfo

WITA_TZ = zoneinfo.ZoneInfo("Asia/Makassar")
now = datetime.now(WITA_TZ)
today = now.date()

print(f"Current WITA time: {now}")

# Test 24H window from 08:00 to 18:00 WITA
start_time = datetime(today.year, today.month, today.day, 8, 0, 0, tzinfo=WITA_TZ)
step_seconds = 600
num_points = 61

conn = sqlite3.connect('/home/datalogger/datalogger/data/telemetry.db')
c = conn.cursor()

c.execute("SELECT server_time, node_id, lux, voltage FROM telemetry_records WHERE date = ? ORDER BY server_time ASC", (today.strftime("%Y-%m-%d"),))
records = c.fetchall()
print(f"Total records today: {len(records)}")

buckets = {}
first_seen = {}
last_known = {}

for s_time_str, node_id, lux, volt in records:
    rec_dt = datetime.strptime(s_time_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
    if node_id not in first_seen:
        first_seen[node_id] = rec_dt
    sec_offset = (rec_dt - start_time).total_seconds()
    if sec_offset >= 0:
        b_idx = int(sec_offset // step_seconds)
        if b_idx < num_points:
            if (b_idx, node_id) not in buckets:
                buckets[(b_idx, node_id)] = []
            buckets[(b_idx, node_id)].append((lux, volt))

series = []
for i in range(num_points):
    t = start_time + timedelta(seconds=i * step_seconds)
    is_future = t > (now + timedelta(minutes=5))
    point = {
        "timestamp": t.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "time": t.strftime("%H:%M")
    }
    
    for ch in range(1, 17):
        ch_key = f"ND_{ch:02d}"
        if is_future:
            point[ch_key] = None
        else:
            if (i, ch_key) in buckets:
                readings = buckets[(i, ch_key)]
                avg_lux = round(sum(r[0] for r in readings) / len(readings), 2)
                last_known[ch_key] = avg_lux
                point[ch_key] = avg_lux
            elif ch_key in last_known:
                point[ch_key] = last_known[ch_key]
            else:
                point[ch_key] = 0.0
                
    series.append(point)

print(f"Generated {len(series)} points.")
print("Sample points between 08:10 and 09:10:")
for pt in series:
    if "08:10" <= pt["time"] <= "09:10":
        active_nodes = {k: v for k, v in pt.items() if k.startswith("ND_") and v and v > 0}
        print(f"{pt['time']}: {active_nodes}")
