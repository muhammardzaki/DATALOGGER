import sqlite3
from datetime import datetime, timedelta
import zoneinfo

WITA_TZ = zoneinfo.ZoneInfo("Asia/Makassar")
now = datetime.now(WITA_TZ)

conn = sqlite3.connect('/home/datalogger/datalogger/data/telemetry.db')

start_time = now - timedelta(hours=24)
end_time = now
step_seconds = 1440 # 24 minutes per point -> 61 points for 24 hours
num_points = 61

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
print(f"Records in past 24H: {len(records)}")

buckets = {}
for s_time_str, node_id, lux, volt in records:
    rec_dt = datetime.strptime(s_time_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
    sec_offset = (rec_dt - start_time).total_seconds()
    if 0 <= sec_offset <= (num_points * step_seconds):
        b_idx = min(int(sec_offset // step_seconds), num_points - 1)
        if (b_idx, node_id) not in buckets:
            buckets[(b_idx, node_id)] = []
        buckets[(b_idx, node_id)].append((lux, volt))

print(f"Buckets filled: {len(buckets)}")
for (b, nid), vals in sorted(buckets.items()):
    t = start_time + timedelta(seconds=b * step_seconds)
    avg_lx = round(sum(v[0] for v in vals) / len(vals), 1)
    print(f"Bucket {b} ({t.strftime('%m-%d %H:%M')}): {nid} = {avg_lx} lx ({len(vals)} recs)")
