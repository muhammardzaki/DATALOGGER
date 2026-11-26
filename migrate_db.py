
import sqlite3

conn = sqlite3.connect('/home/datalogger/datalogger/data/telemetry.db')
c = conn.cursor()

# 1. Check existing columns in telemetry_records
c.execute("PRAGMA table_info(telemetry_records)")
cols = [r[1] for r in c.fetchall()]
print("telemetry_records columns:", cols)

if "power" not in cols:
    c.execute("ALTER TABLE telemetry_records ADD COLUMN power INTEGER DEFAULT NULL")
    print("Added power column to telemetry_records")

# 2. Check latest_node_state
c.execute("PRAGMA table_info(latest_node_state)")
ln_cols = [r[1] for r in c.fetchall()]
print("latest_node_state columns:", ln_cols)

if "power" not in ln_cols:
    c.execute("ALTER TABLE latest_node_state ADD COLUMN power INTEGER DEFAULT NULL")
    print("Added power column to latest_node_state")

# 3. Check hourly_records
c.execute("PRAGMA table_info(hourly_records)")
hr_cols = [r[1] for r in c.fetchall()]
print("hourly_records columns:", hr_cols)

if "ND_11_power" not in hr_cols:
    c.execute("ALTER TABLE hourly_records ADD COLUMN ND_11_power INTEGER DEFAULT NULL")
if "ND_12_power" not in hr_cols:
    c.execute("ALTER TABLE hourly_records ADD COLUMN ND_12_power INTEGER DEFAULT NULL")
print("hourly_records power columns verified")

# 4. Clean up existing records outside 08:00 to 17:00 for ND_11 and ND_12
c.execute('''
    DELETE FROM telemetry_records 
    WHERE node_id IN ('ND_11', 'ND_12')
      AND (CAST(strftime('%H', server_time) AS INTEGER) < 8 OR CAST(strftime('%H', server_time) AS INTEGER) > 17)
''')
deleted_count = c.rowcount
print(f"Deleted {deleted_count} out-of-hours records for ND_11/ND_12")

# 5. Clean up latest_node_state if last seen was outside 08:00-17:00
c.execute('''
    UPDATE latest_node_state 
    SET status = 'UNAVAILABLE', lux = 0.0, power = NULL
    WHERE node_id IN ('ND_11', 'ND_12')
      AND (CAST(strftime('%H', last_seen_iso) AS INTEGER) < 8 OR CAST(strftime('%H', last_seen_iso) AS INTEGER) > 17)
''')
print("Reset latest_node_state for out-of-hours ND_11/ND_12")

conn.commit()
conn.close()
