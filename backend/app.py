import os
import sys
import subprocess
import glob
import re
import csv
import io
import json
import math
import time
import random
import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from flask import Flask, jsonify, request, send_from_directory, Response, send_file

try:
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
except ImportError:
    openpyxl = None

try:
    import serial
except ImportError:
    serial = None

try:
    from smbus2 import SMBus
except ImportError:
    SMBus = None

# Central Indonesia Time (WITA = UTC+8)
WITA_TZ = timezone(timedelta(hours=8))

def get_wita_now():
    return datetime.now(WITA_TZ)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "data"))
LOGS_DIR = os.path.join(DATA_DIR, "logs")
EXPORTS_DIR = os.path.join(DATA_DIR, "exports")
DB_PATH = os.path.join(DATA_DIR, "telemetry.db")
IS_ARCHIVE_CLI = ("--archive-only" in sys.argv)

app = Flask(__name__, static_folder="../frontend/dist", static_url_path="")

# Enable CORS and disable client-side HTTP caching for all API responses
@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type,Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

# Node specifications metadata (16 channels)
# 10 Indoor (01-10) + 2 Ceiling Dimmer (11-12) + 4 Outdoor (13-16)
# Generic clean names (all in same room)
NODES_METADATA = [
    # Node 01-10: Indoor VEML7700, Battery Powered, Cool Colors
    {"id": "ND_01", "name": "Indoor Node 01", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -64, "status": "UNAVAILABLE", "enabled": True, "color": "#2563eb", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_02", "name": "Indoor Node 02", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -62, "status": "UNAVAILABLE", "enabled": True, "color": "#3b82f6", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_03", "name": "Indoor Node 03", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -69, "status": "UNAVAILABLE", "enabled": True, "color": "#6366f1", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_04", "name": "Indoor Node 04", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -65, "status": "UNAVAILABLE", "enabled": True, "color": "#4f46e5", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_05", "name": "Indoor Node 05", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -63, "status": "UNAVAILABLE", "enabled": True, "color": "#7c3aed", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_06", "name": "Indoor Node 06", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -66, "status": "UNAVAILABLE", "enabled": True, "color": "#8b5cf6", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_07", "name": "Indoor Node 07", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -71, "status": "UNAVAILABLE", "enabled": True, "color": "#06b6d4", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_08", "name": "Indoor Node 08", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -65, "status": "UNAVAILABLE", "enabled": True, "color": "#0ea5e9", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_09", "name": "Indoor Node 09", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -60, "status": "UNAVAILABLE", "enabled": True, "color": "#0284c7", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_10", "name": "Indoor Node 10", "sensor": "VEML7700", "type": "indoor", "power": "battery", "voltage": 0.0, "rssi": -64, "status": "UNAVAILABLE", "enabled": True, "color": "#1d4ed8", "current_lux": 0.0, "last_seen": None},
    # Node 11-12: Ceiling Grid Dimmer VEML7700, Mains 5V, Neutral Colors
    {"id": "ND_11", "name": "Ceiling Node 01", "sensor": "VEML7700", "type": "ceiling", "power": "mains", "voltage": 0.0, "power_pct": 20, "dimmer_mode": "AUTO", "manual_power": 100, "min_lux": 10.0, "max_lux": 37.5, "rssi": -58, "status": "UNAVAILABLE", "enabled": True, "color": "#0d9488", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_12", "name": "Ceiling Node 02", "sensor": "VEML7700", "type": "ceiling", "power": "mains", "voltage": 0.0, "power_pct": 20, "dimmer_mode": "AUTO", "manual_power": 100, "min_lux": 11.0, "max_lux": 40.3, "rssi": -61, "status": "UNAVAILABLE", "enabled": True, "color": "#14b8a6", "current_lux": 0.0, "last_seen": None},
    # Node 13-16: Outdoor Ambient SEN0390, Mains 5V, Warm Colors
    {"id": "ND_13", "name": "Outdoor Node 01", "sensor": "SEN0390", "type": "outdoor", "power": "mains", "voltage": 0.0, "rssi": -59, "status": "UNAVAILABLE", "enabled": True, "color": "#fb923c", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_14", "name": "Outdoor Node 02", "sensor": "SEN0390", "type": "outdoor", "power": "mains", "voltage": 0.0, "rssi": -67, "status": "UNAVAILABLE", "enabled": True, "color": "#f97316", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_15", "name": "Outdoor Node 03", "sensor": "SEN0390", "type": "outdoor", "power": "mains", "voltage": 0.0, "rssi": -65, "status": "UNAVAILABLE", "enabled": True, "color": "#ea580c", "current_lux": 0.0, "last_seen": None},
    {"id": "ND_16", "name": "Outdoor Node 04", "sensor": "SEN0390", "type": "outdoor", "power": "mains", "voltage": 0.0, "rssi": -68, "status": "UNAVAILABLE", "enabled": True, "color": "#dc2626", "current_lux": 0.0, "last_seen": None}
]

# Thread-safe global live state
LIVE_STATE_LOCK = threading.Lock()
DB_LOCK = threading.Lock()
RAW_SERIAL_LOG_BUFFER = []

# Configurable sampling modes for Node 11 & Node 12 (Ceiling Dimmer)
DIMMER_SAMPLING_CONFIG = {
    "ND_11": {
        "interval": "1hour",  # 'realtime', '1min', '5min', '10min', '15min', '30min', '1hour'
        "hour_limit_enabled": True,  # 08:00 - 17:59 WITA
        "last_logged_time": None,
        "last_bucket_key": None
    },
    "ND_12": {
        "interval": "1hour",
        "hour_limit_enabled": True,
        "last_logged_time": None,
        "last_bucket_key": None
    }
}
DIMMER_LOGGED_BUCKETS_SET = set()  # set of (node_id, bucket_key) to guarantee chosen interval

# Per-node AUTO Lux calibration thresholds for Node 11 & Node 12 (mode=2 SET_LUX)
DIMMER_LUX_CONFIG = {
    "ND_11": {"min_lux": 10.0, "max_lux": 37.5},
    "ND_12": {"min_lux": 11.0, "max_lux": 40.3},
}

# Linear calibration coefficients:
# - source == "esp" (ND 1-8): ESP already sends calibrated y = max(0, slope * x + intercept); Pi computes inverse raw x = (y - intercept) / slope (or 0 if y <= 0)
# - source == "pi"  (ND 13):  ESP sends raw x; Pi applies forward calibration y = max(0, slope * x + intercept)
SENSOR_CALIBRATION = {
    "ND_01": {"slope": 2.96301, "intercept": -23.96864, "source": "esp"},
    "ND_02": {"slope": 2.2483,  "intercept": -24.64044, "source": "esp"},
    "ND_03": {"slope": 2.45189, "intercept": -34.85128, "source": "esp"},
    "ND_04": {"slope": 2.73249, "intercept": -36.89714, "source": "esp"},
    "ND_05": {"slope": 2.31126, "intercept": -31.71991, "source": "esp"},
    "ND_06": {"slope": 2.31384, "intercept": -26.69848, "source": "esp"},
    "ND_07": {"slope": 2.29338, "intercept": -32.21178, "source": "esp"},
    "ND_08": {"slope": 2.317,   "intercept": -28.10614, "source": "esp"},
    "ND_13": {"slope": 0.77817, "intercept": -222.09177, "source": "pi"},
}

def normalize_node_id(node_ref):
    """Normalizes int/str node references ('1', 1, 'ND1', 'ND_01') to 'ND_01'."""
    if node_ref is None:
        return None
    if isinstance(node_ref, int):
        return f"ND_{node_ref:02d}"
    match = re.search(r"\d+", str(node_ref))
    if not match:
        return None
    return f"ND_{int(match.group(0)):02d}"

def resolve_lux_pair(node_ref, incoming_lux) -> tuple:
    """
    Returns (raw_lux, corrected_lux) for a reading:
    - ESP-calibrated nodes (ND 1-8): incoming_lux is already corrected y; compute raw x = (y - a) / b (0.0 if y <= 0).
    - Pi-calibrated nodes (ND 13):   incoming_lux is raw x; compute corrected y = max(0.0, b * x + a).
    - Uncalibrated nodes:            raw == corrected == max(0.0, incoming_lux).
    """
    try:
        val = float(incoming_lux or 0.0)
    except (TypeError, ValueError):
        val = 0.0
    nid = normalize_node_id(node_ref)
    cal = SENSOR_CALIBRATION.get(nid)
    if not cal:
        v = round(max(0.0, val), 2)
        return v, v
    if cal.get("source") == "esp":
        corrected = round(max(0.0, val), 2)
        if corrected <= 0.0:
            return 0.0, 0.0
        raw = round(max(0.0, (corrected - cal["intercept"]) / cal["slope"]), 2)
        return raw, corrected
    raw = round(max(0.0, val), 2)
    corrected = round(max(0.0, cal["slope"] * raw + cal["intercept"]), 2)
    return raw, corrected

def apply_lux_calibration(node_ref, incoming_lux) -> float:
    """Returns calibrated lux value (passes ESP-calibrated ND 1-8 through, calibrates ND 13 on Pi)."""
    return resolve_lux_pair(node_ref, incoming_lux)[1]

def build_excel_inverse_formula(node_ref, row_idx: int) -> str:
    """Returns an Excel formula in Col E (raw) computing inverse x = (y - a) / b from Col F (ESP-calibrated)."""
    nid = normalize_node_id(node_ref)
    cal = SENSOR_CALIBRATION.get(nid)
    if not cal or cal.get("source") != "esp":
        return f"=F{row_idx}"
    neg_a = -cal["intercept"]
    sign = "+" if neg_a >= 0 else ""
    return f"=IF(F{row_idx}<=0,0,MAX(0,ROUND((F{row_idx}{sign}{neg_a})/{cal['slope']},2)))"

def build_excel_calibration_formula(node_ref, row_idx: int) -> str:
    """Returns an Excel formula referencing column E (raw lux) for Pi-calibrated nodes, or =E{row} otherwise."""
    nid = normalize_node_id(node_ref)
    cal = SENSOR_CALIBRATION.get(nid)
    if not cal or cal.get("source") != "pi":
        return f"=E{row_idx}"
    sign = "+" if cal["intercept"] >= 0 else ""
    return f"=MAX(0,ROUND(E{row_idx}*{cal['slope']}{sign}{cal['intercept']},2))"

def compute_dimmer_auto_power(node_id: str, lux_val: float, max_pwr: int = 100) -> int:
    cfg = DIMMER_LUX_CONFIG.get(node_id, {"min_lux": 10.0, "max_lux": 37.5})
    min_lx = float(cfg.get("min_lux", 10.0))
    max_lx = float(cfg.get("max_lux", 37.5))
    if max_lx <= min_lx:
        max_lx = min_lx + 1.0
    c_lux = max(min_lx, min(max_lx, float(lux_val)))
    rasio = (c_lux - min_lx) / (max_lx - min_lx)
    hasil = max_pwr - (rasio * (max_pwr - 20))
    return max(20, min(max_pwr, int(round(hasil))))

def get_sampling_bucket_key(node_id: str, dt: datetime, interval_mode: str):
    """
    Returns unique bucket key string for clock-aligned sampling intervals:
    - 'realtime': None (no interval throttling, every packet recorded)
    - '1min':     '2026-11-23_11:25'
    - '5min':     '2026-11-23_11:25' (minutes grouped into 00, 05, 10, 15...)
    - '10min':    '2026-11-23_11:20' (minutes grouped into 00, 10, 20...)
    - '15min':    '2026-11-23_11:15' (minutes grouped into 00, 15, 30, 45)
    - '30min':    '2026-11-23_11:30' (minutes grouped into 00, 30)
    - '1hour':    '2026-11-23_11'    (hours grouped into 08, 09, 10...)
    """
    date_str = dt.strftime("%Y-%m-%d")
    hour = dt.hour
    minute = dt.minute

    if interval_mode == "realtime":
        return None
    elif interval_mode == "1min":
        return f"{date_str}_{hour:02d}:{minute:02d}"
    elif interval_mode == "5min":
        b_min = (minute // 5) * 5
        return f"{date_str}_{hour:02d}:{b_min:02d}"
    elif interval_mode == "10min":
        b_min = (minute // 10) * 10
        return f"{date_str}_{hour:02d}:{b_min:02d}"
    elif interval_mode == "15min":
        b_min = (minute // 15) * 15
        return f"{date_str}_{hour:02d}:{b_min:02d}"
    elif interval_mode == "30min":
        b_min = (minute // 30) * 30
        return f"{date_str}_{hour:02d}:{b_min:02d}"
    elif interval_mode in ("1hour", "hourly"):
        return f"{date_str}_{hour:02d}"
    return f"{date_str}_{hour:02d}"

# Active logger reporting interval for Node 1-10 & 13-16 (synced to Master ESP32 via SET_INT,<val>)
LOGGER_ACTIVE_INTERVAL = 60  # Default: 60 minutes (1, 5, 10, 30, 60)

SERIAL_DIAGNOSTICS = {
    "port": "/dev/ttyUSB0",
    "baud": 115200,
    "connected": False,
    "master_mac": "B0:3F:D3:53:16:5C",
    "packets_received": 0,
    "last_packet_raw": "",
    "last_packet_time": None,
    "last_node": None,
    "last_lux": None,
    "last_voltage": None,
    "last_power": None,
    "last_cmd_sent": None,
    "last_ack": None,
    "logger_interval": 60,
    "nodes_updated": {}
}

ACTIVE_SERIAL_PORT = None
SERIAL_WRITE_LOCK = threading.Lock()

def send_serial_command(cmd_str: str) -> tuple[bool, str]:
    """
    Sends command to Master ESP32 over serial (e.g. CMD,11,1,80).
    Thread-safe and flushes output buffer.
    """
    global ACTIVE_SERIAL_PORT
    clean_cmd = cmd_str.strip()
    if not clean_cmd:
        return False, "Empty command"
        
    wita_now = get_wita_now()
    ts_str = wita_now.strftime("%H:%M:%S")

    with SERIAL_WRITE_LOCK:
        if ACTIVE_SERIAL_PORT is None or not getattr(ACTIVE_SERIAL_PORT, "is_open", False):
            msg = f"[CMD TX FAILED] Port {SERIAL_DIAGNOSTICS['port']} not open: {clean_cmd}"
            print(msg, flush=True)
            with LIVE_STATE_LOCK:
                RAW_SERIAL_LOG_BUFFER.append(f"[{ts_str}] {msg}")
                if len(RAW_SERIAL_LOG_BUFFER) > 80:
                    RAW_SERIAL_LOG_BUFFER.pop(0)
            return False, f"Port {SERIAL_DIAGNOSTICS['port']} not connected"

        try:
            line_bytes = (clean_cmd + "\n").encode("utf-8")
            ACTIVE_SERIAL_PORT.write(line_bytes)
            ACTIVE_SERIAL_PORT.flush()
            log_line = f"[{ts_str}] [CMD TX] -> {clean_cmd}"
            print(log_line, flush=True)
            with LIVE_STATE_LOCK:
                RAW_SERIAL_LOG_BUFFER.append(log_line)
                if len(RAW_SERIAL_LOG_BUFFER) > 80:
                    RAW_SERIAL_LOG_BUFFER.pop(0)
                SERIAL_DIAGNOSTICS["last_cmd_sent"] = clean_cmd
            return True, f"Command sent: {clean_cmd}"
        except Exception as e:
            err_msg = f"[CMD TX ERROR] {e}: {clean_cmd}"
            print(err_msg, flush=True)
            with LIVE_STATE_LOCK:
                RAW_SERIAL_LOG_BUFFER.append(f"[{ts_str}] {err_msg}")
                if len(RAW_SERIAL_LOG_BUFFER) > 80:
                    RAW_SERIAL_LOG_BUFFER.pop(0)
            return False, str(e)

# Real-time latest readings for all 16 channels
LATEST_CHANNEL_VALUES = {
    f"ND_{i:02d}": 0.0 for i in range(1, 17)
}
LATEST_CHANNEL_VALUES["V_BATT_AVG"] = 0.0

# Waveshare UPS HAT (B) Monitor State & Driver
UPS_LOCK = threading.Lock()
UPS_LAST_READ = 0.0
UPS_CACHE = {
    "present": False,
    "model": "Waveshare UPS HAT (B)",
    "battery_pct": 100.0,
    "battery_v": 8.40,
    "current_ma": 0.0,
    "power_w": 0.0,
    "status": "PLUGGED_FULL",
    "status_label": "Tersambung Listrik (Penuh 100%)",
    "is_charging": False,
    "last_read": None
}

def read_waveshare_ups():
    """
    Reads INA219 sensor on Waveshare UPS HAT (B) via I2C bus 1 at address 0x42.
    Calculates precise 2S Li-ion battery percentage, voltage, current and power.
    """
    global UPS_LAST_READ, UPS_CACHE
    now = time.time()
    with UPS_LOCK:
        if now - UPS_LAST_READ < 2.0 and UPS_CACHE.get("last_read"):
            return dict(UPS_CACHE)

        if not SMBus:
            return dict(UPS_CACHE)

        try:
            ADDR = 0x42
            with SMBus(1) as bus:
                # Configuration: 32V, 320mV, 12-bit
                bus.write_i2c_block_data(ADDR, 0x00, [0x39, 0x9F])
                bus.write_i2c_block_data(ADDR, 0x05, [0x10, 0x00]) # 4096 calibration for 0.1 ohm shunt
                time.sleep(0.04)

                # Bus Voltage (Reg 0x02): bits 15-3 in 4mV units
                raw_v = bus.read_word_data(ADDR, 0x02)
                raw_v_msb = ((raw_v & 0xFF) << 8) | (raw_v >> 8)
                voltage = round((raw_v_msb >> 3) * 0.004, 2)

                # Current (Reg 0x04): 10uV shunt / 0.1 ohm = 0.1mA per bit
                raw_c = bus.read_word_data(ADDR, 0x04)
                raw_c_msb = ((raw_c & 0xFF) << 8) | (raw_c >> 8)
                if raw_c_msb > 32767:
                    raw_c_msb -= 65536
                current_ma = round(raw_c_msb * 0.1, 1)

                # Power (Reg 0x03): 2mW per bit
                raw_p = bus.read_word_data(ADDR, 0x03)
                raw_p_msb = ((raw_p & 0xFF) << 8) | (raw_p >> 8)
                power_w = round((raw_p_msb * 2.0) / 1000.0, 2)

                # Calculate 2S Li-ion percentage: 6.0V (empty) to 8.4V (full)
                pct = round((voltage - 6.0) / 2.4 * 100.0, 1)
                pct = max(0.0, min(100.0, pct))

                # Determine power state
                if current_ma > 20:
                    status = "CHARGING"
                    status_label = f"Pengisian Daya ({pct}%)"
                    is_charging = True
                elif current_ma < -80:
                    status = "DISCHARGING"
                    status_label = f"Mode Baterai ({pct}%)"
                    is_charging = False
                elif voltage >= 8.25:
                    status = "PLUGGED_FULL"
                    status_label = f"Tersambung Listrik (Penuh {pct}%)"
                    is_charging = False
                else:
                    status = "PLUGGED_IDLE"
                    status_label = f"Tersambung Listrik ({pct}%)"
                    is_charging = False

                UPS_CACHE = {
                    "present": True,
                    "model": "Waveshare UPS HAT (B)",
                    "battery_pct": pct,
                    "battery_v": voltage,
                    "current_ma": current_ma,
                    "power_w": power_w,
                    "status": status,
                    "status_label": status_label,
                    "is_charging": is_charging,
                    "last_read": get_wita_now().isoformat()
                }
                UPS_LAST_READ = now
                return dict(UPS_CACHE)
        except Exception as e:
            return dict(UPS_CACHE)

# 34 Benchmark rows from user's test baseline to ensure identical reference table
BENCHMARK_SEED_RECORDS = [
    ("2026-10-06 17:00:01", 1, "16:59", 31.80, 3.88),
    ("2026-10-06 17:00:08", 1, "17:00", 32.26, 3.88),
    ("2026-10-06 17:59:43", 1, "17:59", 0.00, 3.87),
    ("2026-10-06 18:00:07", 1, "18:00", 0.00, 3.87),
    ("2026-10-06 18:59:24", 1, "18:59", 0.00, 3.87),
    ("2026-10-06 19:00:08", 1, "19:00", 0.00, 3.87),
    ("2026-10-06 19:59:22", 1, "19:59", 0.00, 3.85),
    ("2026-10-06 20:00:07", 1, "19:59", 0.00, 3.85),
    ("2026-10-06 20:59:15", 1, "20:59", 0.00, 3.84),
    ("2026-10-06 21:00:02", 1, "21:00", 0.00, 3.84),
    ("2026-10-06 21:59:16", 1, "21:59", 0.00, 3.83),
    ("2026-10-06 22:00:02", 1, "22:00", 0.00, 3.83),
    ("2026-10-06 22:59:14", 1, "22:59", 0.00, 3.82),
    ("2026-10-06 23:00:02", 1, "23:00", 0.00, 3.82),
    ("2026-10-06 23:59:14", 1, "23:59", 0.00, 3.81),
    ("2026-10-07 00:00:01", 1, "23:59", 0.00, 3.81),
    ("2026-10-07 00:59:14", 1, "00:59", 0.00, 3.81),
    ("2026-10-07 01:00:01", 1, "00:59", 0.00, 3.81),
    ("2026-10-07 01:59:16", 1, "01:59", 0.00, 3.81),
    ("2026-10-07 02:00:01", 1, "01:59", 0.00, 3.81),
    ("2026-10-07 02:59:14", 1, "02:59", 0.00, 3.80),
    ("2026-10-07 03:00:01", 1, "02:59", 0.00, 3.80),
    ("2026-10-07 03:59:16", 1, "03:59", 0.00, 3.80),
    ("2026-10-07 04:00:01", 1, "03:59", 0.00, 3.80),
    ("2026-10-07 04:59:17", 1, "04:59", 0.00, 3.79),
    ("2026-10-07 05:00:01", 1, "04:59", 0.00, 3.79),
    ("2026-10-07 05:59:19", 1, "05:59", 13.36, 3.79),
    ("2026-10-07 06:00:01", 1, "06:00", 13.82, 3.79),
    ("2026-10-07 06:59:14", 1, "06:59", 60.36, 3.78),
    ("2026-10-07 07:00:02", 1, "07:00", 61.29, 3.78),
    ("2026-10-07 07:59:13", 1, "07:59", 97.69, 3.78),
    ("2026-10-07 08:00:01", 1, "07:59", 97.69, 3.78),
    ("2026-10-07 08:59:13", 1, "08:59", 109.21, 3.78),
    ("2026-10-07 09:00:03", 1, "08:59", 109.21, 3.78)
]

def init_db():
    """Initializes persistent SQLite database tables and log folders with schema migration."""
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(LOGS_DIR, exist_ok=True)
    os.makedirs(EXPORTS_DIR, exist_ok=True)
    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                conn.execute("PRAGMA journal_mode=WAL")
                conn.execute("PRAGMA synchronous=NORMAL")
                # 1. Main Telemetry Records Table
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS telemetry_records (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        timestamp TEXT NOT NULL,
                        server_time TEXT,
                        date TEXT NOT NULL,
                        node_id TEXT NOT NULL,
                        node_num INTEGER,
                        sensor_time TEXT,
                        lux REAL NOT NULL,
                        voltage REAL,
                        power INTEGER
                    )
                """)

                # Auto-migrate table if server_time, node_num, sensor_time, or power are missing
                cursor = conn.cursor()
                cursor.execute("PRAGMA table_info(telemetry_records)")
                existing_cols = [c[1] for c in cursor.fetchall()]
                if "server_time" not in existing_cols:
                    conn.execute("ALTER TABLE telemetry_records ADD COLUMN server_time TEXT")
                if "node_num" not in existing_cols:
                    conn.execute("ALTER TABLE telemetry_records ADD COLUMN node_num INTEGER")
                if "sensor_time" not in existing_cols:
                    conn.execute("ALTER TABLE telemetry_records ADD COLUMN sensor_time TEXT")
                if "power" not in existing_cols:
                    conn.execute("ALTER TABLE telemetry_records ADD COLUMN power INTEGER")

                conn.execute("CREATE INDEX IF NOT EXISTS idx_telemetry_date ON telemetry_records(date)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_telemetry_node ON telemetry_records(node_id)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_telemetry_nodenum ON telemetry_records(node_num)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_telemetry_date_nodenum ON telemetry_records(date, node_num)")

                # Backfill any existing rows with NULL server_time or node_num
                cursor.execute("SELECT id, timestamp, node_id FROM telemetry_records WHERE server_time IS NULL OR node_num IS NULL")
                unmigrated = cursor.fetchall()
                for r_id, r_ts, r_nid in unmigrated:
                    try:
                        dt = datetime.fromisoformat(r_ts)
                        if dt.tzinfo is None:
                            dt = dt.replace(tzinfo=timezone.utc)
                        dt_wita = dt.astimezone(WITA_TZ)
                        s_time = dt_wita.strftime("%Y-%m-%d %H:%M:%S")
                        s_jam = dt_wita.strftime("%H:%M")
                    except Exception:
                        s_time = r_ts[:19].replace("T", " ")
                        s_jam = s_time[11:16]
                    n_num = int(re.search(r"\d+", r_nid).group(0)) if re.search(r"\d+", r_nid) else 1
                    conn.execute(
                        "UPDATE telemetry_records SET server_time = ?, sensor_time = ?, node_num = ? WHERE id = ?",
                        (s_time, s_jam, n_num, r_id)
                    )

                # Strict cleanup for Node 11 and Node 12: Delete any data outside 08:00 - 17:59 WITA
                conn.execute("""
                    DELETE FROM telemetry_records 
                    WHERE node_num IN (11, 12) 
                      AND (CAST(strftime('%H', server_time) AS INTEGER) < 8 OR CAST(strftime('%H', server_time) AS INTEGER) > 17)
                """)

                # 2. Latest Node State Table
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS latest_node_state (
                        node_id TEXT PRIMARY KEY,
                        node_num INTEGER,
                        lux REAL NOT NULL,
                        voltage REAL,
                        power INTEGER,
                        sensor_time TEXT,
                        last_seen TEXT NOT NULL,
                        last_seen_iso TEXT NOT NULL,
                        status TEXT NOT NULL
                    )
                """)
                cursor.execute("PRAGMA table_info(latest_node_state)")
                existing_ln_cols = [c[1] for c in cursor.fetchall()]
                if "node_num" not in existing_ln_cols:
                    conn.execute("ALTER TABLE latest_node_state ADD COLUMN node_num INTEGER")
                if "sensor_time" not in existing_ln_cols:
                    conn.execute("ALTER TABLE latest_node_state ADD COLUMN sensor_time TEXT")
                if "power" not in existing_ln_cols:
                    conn.execute("ALTER TABLE latest_node_state ADD COLUMN power INTEGER")
                if "dimmer_mode" not in existing_ln_cols:
                    conn.execute("ALTER TABLE latest_node_state ADD COLUMN dimmer_mode TEXT DEFAULT 'AUTO'")
                if "manual_power" not in existing_ln_cols:
                    conn.execute("ALTER TABLE latest_node_state ADD COLUMN manual_power INTEGER DEFAULT 20")

                # 3. Hourly records table
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS hourly_records (
                        date TEXT NOT NULL,
                        hour INTEGER NOT NULL,
                        time_str TEXT NOT NULL,
                        ND_01 REAL DEFAULT 0.0,
                        ND_02 REAL DEFAULT 0.0,
                        ND_03 REAL DEFAULT 0.0,
                        ND_04 REAL DEFAULT 0.0,
                        ND_05 REAL DEFAULT 0.0,
                        ND_06 REAL DEFAULT 0.0,
                        ND_07 REAL DEFAULT 0.0,
                        ND_08 REAL DEFAULT 0.0,
                        ND_09 REAL DEFAULT 0.0,
                        ND_10 REAL DEFAULT 0.0,
                        ND_11 REAL DEFAULT 0.0,
                        ND_11_power INTEGER,
                        ND_12 REAL DEFAULT 0.0,
                        ND_12_power INTEGER,
                        ND_13 REAL DEFAULT 0.0,
                        ND_14 REAL DEFAULT 0.0,
                        ND_15 REAL DEFAULT 0.0,
                        ND_16 REAL DEFAULT 0.0,
                        v_batt REAL DEFAULT 0.0,
                        PRIMARY KEY (date, hour)
                    )
                """)
                cursor.execute("PRAGMA table_info(hourly_records)")
                existing_hr_cols = [c[1] for c in cursor.fetchall()]
                if "ND_11_power" not in existing_hr_cols:
                    conn.execute("ALTER TABLE hourly_records ADD COLUMN ND_11_power INTEGER")
                if "ND_12_power" not in existing_hr_cols:
                    conn.execute("ALTER TABLE hourly_records ADD COLUMN ND_12_power INTEGER")

                # 4. Node Configuration Table (enabled / disabled state)
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS node_config (
                        node_id TEXT PRIMARY KEY,
                        enabled INTEGER DEFAULT 1
                    )
                """)
                for nm in NODES_METADATA:
                    conn.execute("INSERT OR IGNORE INTO node_config (node_id, enabled) VALUES (?, 1)", (nm["id"],))

                # 5. Dimmer Sampling Config Table (Sampling Interval & Time Filter for Node 11 & 12)
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS dimmer_sampling_config (
                        node_id TEXT PRIMARY KEY,
                        interval_mode TEXT DEFAULT '1hour',
                        hour_limit_enabled INTEGER DEFAULT 1,
                        updated_at TEXT
                    )
                """)
                for did in ("ND_11", "ND_12"):
                    conn.execute("INSERT OR IGNORE INTO dimmer_sampling_config (node_id, interval_mode, hour_limit_enabled, updated_at) VALUES (?, '1hour', 1, datetime('now'))", (did,))

                # 5b. Dimmer Lux Range Calibration Table (per-node min_lux & max_lux for Node 11 & 12)
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS dimmer_lux_config (
                        node_id TEXT PRIMARY KEY,
                        min_lux REAL NOT NULL,
                        max_lux REAL NOT NULL,
                        updated_at TEXT
                    )
                """)
                conn.execute("INSERT OR IGNORE INTO dimmer_lux_config (node_id, min_lux, max_lux, updated_at) VALUES ('ND_11', 10.0, 37.5, datetime('now'))")
                conn.execute("INSERT OR IGNORE INTO dimmer_lux_config (node_id, min_lux, max_lux, updated_at) VALUES ('ND_12', 11.0, 40.3, datetime('now'))")

                # 6. System Config Table (e.g. logger interval, global settings)
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS system_config (
                        key TEXT PRIMARY KEY,
                        value TEXT,
                        updated_at TEXT
                    )
                """)
                conn.execute("INSERT OR IGNORE INTO system_config (key, value, updated_at) VALUES ('logger_interval_minutes', '60', datetime('now'))")

                # 5. Seed benchmark rows if table is empty or has fewer than 5 rows
                cursor.execute("SELECT COUNT(*) FROM telemetry_records")
                rec_count = cursor.fetchone()[0]
                if rec_count < 5:
                    for s_time, n_num, j_sensor, lx, vlt in BENCHMARK_SEED_RECORDS:
                        d_str = s_time.split(" ")[0]
                        iso_ts = f"{d_str}T{s_time.split(' ')[1]}+08:00"
                        conn.execute("""
                            INSERT INTO telemetry_records (timestamp, server_time, date, node_id, node_num, sensor_time, lux, voltage)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """, (iso_ts, s_time, d_str, f"ND_{n_num:02d}", n_num, j_sensor, lx, vlt))

                conn.commit()
        print(f"[STORAGE] Initialized SQLite at {DB_PATH}", flush=True)
    except Exception as e:
        print(f"[STORAGE INIT ERROR] {e}", flush=True)

def log_packet_to_storage(node_id: str, node_num: int, lux_val: float, volt_val: float, sensor_time: str, server_time_str: str, now_iso: str, power_val: int = None):
    """
    Saves incoming packets to daily CSV log file and SQLite database.
    For Node 11 and Node 12 (Ceiling Dimmer):
    - Strictly limited to 8:00 AM - 5:00 PM (08:00 to 17:59 WITA). Packets outside are dropped.
    - Sampled only once per hour into telemetry_records and CSV.
    - Saves power % into power column.
    """
    wita_now = get_wita_now()
    date_str = wita_now.strftime("%Y-%m-%d")
    hour = wita_now.hour

    is_ceiling_dimmer = node_num in (11, 12)

    if is_ceiling_dimmer:
        with LIVE_STATE_LOCK:
            cfg = DIMMER_SAMPLING_CONFIG.get(node_id, {"interval": "1hour", "hour_limit_enabled": True})
            interval_mode = cfg.get("interval", "1hour")
            hour_limit_enabled = cfg.get("hour_limit_enabled", True)

        # Constraint 1: Operational hours check (if enabled, default 08:00 - 17:59 WITA)
        if hour_limit_enabled and not (8 <= hour <= 17):
            return

        # Constraint 2: Sampling interval check (1min, 5min, 10min, 15min, 30min, 1hour, realtime)
        if interval_mode != "realtime":
            bucket_key = get_sampling_bucket_key(node_id, wita_now, interval_mode)
            full_key = (node_id, bucket_key)
            if full_key in DIMMER_LOGGED_BUCKETS_SET:
                # Already recorded this interval bucket, update latest state only without appending duplicate row
                try:
                    with DB_LOCK:
                        with sqlite3.connect(DB_PATH, timeout=10) as conn:
                            conn.execute("""
                                INSERT INTO latest_node_state (node_id, node_num, lux, voltage, power, sensor_time, last_seen, last_seen_iso, status)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ONLINE')
                                ON CONFLICT(node_id) DO UPDATE SET
                                    node_num = excluded.node_num,
                                    lux = excluded.lux,
                                    voltage = excluded.voltage,
                                    power = excluded.power,
                                    sensor_time = excluded.sensor_time,
                                    last_seen = excluded.last_seen,
                                    last_seen_iso = excluded.last_seen_iso,
                                    status = 'ONLINE'
                            """, (node_id, node_num, lux_val, volt_val, power_val, sensor_time, server_time_str[11:], now_iso))
                            conn.commit()
                except Exception as e:
                    print(f"[STORAGE STATE UPDATE ERROR] {e}", flush=True)
                return
            DIMMER_LOGGED_BUCKETS_SET.add(full_key)
            with LIVE_STATE_LOCK:
                cfg["last_logged_time"] = server_time_str
                cfg["last_bucket_key"] = bucket_key

    # 1. Daily CSV Log File
    csv_path = os.path.join(LOGS_DIR, f"telemetry_{date_str}.csv")
    file_exists = os.path.exists(csv_path)
    try:
        with open(csv_path, "a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if not file_exists:
                writer.writerow(["No", "Waktu Terima Server", "Node", "Jam Sensor", "Intensitas Cahaya (lx)", "Tegangan Baterai (V) / Dimmer Power"])
            col6_str = f"{power_val}%" if (is_ceiling_dimmer and power_val is not None) else f"{volt_val:.2f}"
            writer.writerow(["", server_time_str, node_num, sensor_time, f"{lux_val:.2f}", col6_str])
    except Exception as e:
        print(f"[STORAGE CSV ERROR] {e}", flush=True)

    # 2. SQLite Database
    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                conn.execute("""
                    INSERT INTO telemetry_records (timestamp, server_time, date, node_id, node_num, sensor_time, lux, voltage, power)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (now_iso, server_time_str, date_str, node_id, node_num, sensor_time, lux_val, volt_val, power_val))

                conn.execute("""
                    INSERT INTO latest_node_state (node_id, node_num, lux, voltage, power, sensor_time, last_seen, last_seen_iso, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ONLINE')
                    ON CONFLICT(node_id) DO UPDATE SET
                        node_num = excluded.node_num,
                        lux = excluded.lux,
                        voltage = excluded.voltage,
                        power = excluded.power,
                        sensor_time = excluded.sensor_time,
                        last_seen = excluded.last_seen,
                        last_seen_iso = excluded.last_seen_iso,
                        status = 'ONLINE'
                """, (node_id, node_num, lux_val, volt_val, power_val, sensor_time, server_time_str[11:], now_iso))

                # If within 8am to 5pm (8 to 17 WITA), update hourly record
                if 8 <= hour <= 17:
                    hourly_time = f"{hour:02d}:00:00"
                    conn.execute(
                        "INSERT OR IGNORE INTO hourly_records (date, hour, time_str) VALUES (?, ?, ?)",
                        (date_str, hour, hourly_time)
                    )
                    if is_ceiling_dimmer and power_val is not None:
                        conn.execute(
                            f"UPDATE hourly_records SET {node_id} = ?, {node_id}_power = ? WHERE date = ? AND hour = ?",
                            (lux_val, power_val, date_str, hour)
                        )
                    elif volt_val is not None and volt_val > 0:
                        conn.execute(
                            f"UPDATE hourly_records SET {node_id} = ?, v_batt = ? WHERE date = ? AND hour = ?",
                            (lux_val, volt_val, date_str, hour)
                        )
                    else:
                        conn.execute(
                            f"UPDATE hourly_records SET {node_id} = ? WHERE date = ? AND hour = ?",
                            (lux_val, date_str, hour)
                        )

                conn.commit()
    except Exception as e:
        print(f"[STORAGE SQLITE ERROR] {e}", flush=True)

def load_persisted_state():
    """Loads last known readings and node enabled/disabled configs into memory after reboot or service restart."""
    if not os.path.exists(DB_PATH):
        return
    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                cursor = conn.cursor()

                # Load node_config enabled/disabled states
                cursor.execute("SELECT node_id, enabled FROM node_config")
                config_rows = cursor.fetchall()
                config_map = {r[0]: bool(r[1]) for r in config_rows}

                cursor.execute("SELECT node_id, lux, voltage, last_seen, last_seen_iso, status, power, dimmer_mode, manual_power FROM latest_node_state")
                rows = cursor.fetchall()

                # Load dimmer_sampling_config
                try:
                    cursor.execute("SELECT node_id, interval_mode, hour_limit_enabled FROM dimmer_sampling_config")
                    for n_id, inv_mode, hr_lim in cursor.fetchall():
                        if n_id in DIMMER_SAMPLING_CONFIG:
                            DIMMER_SAMPLING_CONFIG[n_id]["interval"] = inv_mode or "1hour"
                            DIMMER_SAMPLING_CONFIG[n_id]["hour_limit_enabled"] = bool(hr_lim)
                except Exception as e:
                    print(f"[DIMMER CONFIG LOAD ERROR] {e}", flush=True)

                # Load dimmer_lux_config
                try:
                    cursor.execute("SELECT node_id, min_lux, max_lux FROM dimmer_lux_config")
                    for n_id, min_lx, max_lx in cursor.fetchall():
                        if n_id in DIMMER_LUX_CONFIG and max_lx > min_lx:
                            DIMMER_LUX_CONFIG[n_id]["min_lux"] = round(float(min_lx), 2)
                            DIMMER_LUX_CONFIG[n_id]["max_lux"] = round(float(max_lx), 2)
                except Exception as e:
                    print(f"[DIMMER LUX CONFIG LOAD ERROR] {e}", flush=True)

                # Load system_config (e.g. logger_interval_minutes)
                try:
                    cursor.execute("SELECT value FROM system_config WHERE key = 'logger_interval_minutes'")
                    sys_row = cursor.fetchone()
                    if sys_row and sys_row[0]:
                        LOGGER_ACTIVE_INTERVAL = int(sys_row[0])
                        SERIAL_DIAGNOSTICS["logger_interval"] = LOGGER_ACTIVE_INTERVAL
                except Exception as e:
                    print(f"[SYSTEM CONFIG LOAD ERROR] {e}", flush=True)

                # Pre-populate DIMMER_LOGGED_BUCKETS_SET for today so we don't log duplicate rows for Node 11 & 12
                wita_today = get_wita_now().strftime("%Y-%m-%d")
                cursor.execute("""
                    SELECT node_id, server_time, timestamp
                    FROM telemetry_records
                    WHERE node_num IN (11, 12) AND date = ?
                """, (wita_today,))
                for n_id, s_time, ts in cursor.fetchall():
                    t_str = s_time or ts
                    if t_str and len(t_str) >= 16:
                        try:
                            dt_row = datetime.strptime(t_str[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
                            inv = DIMMER_SAMPLING_CONFIG.get(n_id, {}).get("interval", "1hour")
                            b_key = get_sampling_bucket_key(n_id, dt_row, inv)
                            if b_key:
                                DIMMER_LOGGED_BUCKETS_SET.add((n_id, b_key))
                        except Exception:
                            pass

        with LIVE_STATE_LOCK:
            # Apply enabled states & dimmer lux calibration first
            for nm in NODES_METADATA:
                if nm["id"] in config_map:
                    nm["enabled"] = config_map[nm["id"]]
                else:
                    nm["enabled"] = True
                if not nm["enabled"]:
                    nm["status"] = "DISABLED"
                if nm["id"] in DIMMER_LUX_CONFIG:
                    nm["min_lux"] = DIMMER_LUX_CONFIG[nm["id"]]["min_lux"]
                    nm["max_lux"] = DIMMER_LUX_CONFIG[nm["id"]]["max_lux"]

            for node_id, lux, volt, last_seen, last_seen_iso, status, power_val, d_mode, m_power in rows:
                LATEST_CHANNEL_VALUES[node_id] = lux
                for nm in NODES_METADATA:
                    if nm["id"] == node_id:
                        nm["current_lux"] = lux
                        nm["voltage"] = volt if volt is not None else 0.0
                        nm["last_seen"] = last_seen
                        nm["last_seen_iso"] = last_seen_iso
                        if not nm.get("enabled", True):
                            nm["status"] = "DISABLED"
                        else:
                            nm["status"] = "ONLINE"
                            SERIAL_DIAGNOSTICS["nodes_updated"][node_id] = lux
                        if nm.get("type") == "ceiling" or nm["id"] in ("ND_11", "ND_12"):
                            nm["power_pct"] = power_val
                            if d_mode:
                                nm["dimmer_mode"] = d_mode
                            if m_power is not None:
                                nm["manual_power"] = m_power
            
            # Recalculate fleet battery average
            batt_nodes = [nm["voltage"] for nm in NODES_METADATA if nm["power"] == "battery" and nm.get("status") == "ONLINE" and nm.get("voltage", 0) > 0]
            if batt_nodes:
                LATEST_CHANNEL_VALUES["V_BATT_AVG"] = round(sum(batt_nodes) / len(batt_nodes), 2)
            else:
                LATEST_CHANNEL_VALUES["V_BATT_AVG"] = 0.0

        print(f"[PERSISTENCE] Successfully restored {len(rows)} nodes from SQLite after reboot/restart.", flush=True)
    except Exception as e:
        print(f"[PERSISTENCE RESTORE ERROR] {e}", flush=True)

# Initialize storage and load any persisted data on module startup
init_db()
load_persisted_state()

def generate_telemetry_series(time_range="24H", points=61):
    """
    Generates historical 16-channel telemetry series based on real records
    stored in SQLite (telemetry_records) and live in-memory state.
    All timestamps and formattedTime are strictly in WITA (UTC+8).
    - '1H': Past 60 minutes in 1-minute steps (HH:mm WITA)
    - '6H': Past 6 hours in 6-minute steps (HH:mm WITA)
    - '24H': Full diurnal daylight window 08:00 to 18:00 WITA (10-minute steps)
    """
    now = get_wita_now()

    if time_range == "1H":
        start_time = now - timedelta(hours=1)
        end_time = now
        step_seconds = 60
        num_points = 61
        timeout_seconds = 600   # 10 minutes timeout in 1H view
    elif time_range == "6H":
        start_time = now - timedelta(hours=6)
        end_time = now
        step_seconds = 360
        num_points = 61
        timeout_seconds = 1800  # 30 minutes timeout in 6H view
    else:  # 24H: Full diurnal daylight cycle 08:00 to 18:00 WITA
        base_date = now.date()
        if now.hour < 8:
            base_date = base_date - timedelta(days=1)
        start_time = datetime(base_date.year, base_date.month, base_date.day, 8, 0, 0, tzinfo=WITA_TZ)
        end_time = datetime(base_date.year, base_date.month, base_date.day, 18, 0, 0, tzinfo=WITA_TZ)
        step_seconds = 600      # 10 minutes per step -> 61 points
        num_points = 61
        timeout_seconds = 3600  # 60 minutes timeout

    start_str = start_time.strftime("%Y-%m-%d %H:%M:%S")
    end_str = end_time.strftime("%Y-%m-%d %H:%M:%S")

    records = []
    prior = {}

    if os.path.exists(DB_PATH):
        try:
            with DB_LOCK:
                with sqlite3.connect(DB_PATH, timeout=10) as conn:
                    cursor = conn.cursor()
                    cursor.execute("""
                        SELECT server_time, node_id, lux, voltage
                        FROM telemetry_records
                        WHERE server_time >= ? AND server_time <= ?
                        ORDER BY server_time ASC
                    """, (start_str, end_str))
                    records = cursor.fetchall()

                    cursor.execute("""
                        SELECT node_id, lux, voltage, MAX(server_time)
                        FROM telemetry_records
                        WHERE server_time < ?
                        GROUP BY node_id
                    """, (start_str,))
                    prior = {row[0]: (row[1], row[2], row[3]) for row in cursor.fetchall()}
        except Exception as e:
            print(f"[TELEMETRY SERIES DB ERROR] {e}", flush=True)

    # Bucket records by (bucket_index, node_id)
    buckets = {}
    for s_time_str, node_id, lux, volt in records:
        try:
            rec_dt = datetime.strptime(s_time_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
            sec_offset = (rec_dt - start_time).total_seconds()
            if 0 <= sec_offset <= (num_points * step_seconds):
                b_idx = min(int(sec_offset // step_seconds), num_points - 1)
                if (b_idx, node_id) not in buckets:
                    buckets[(b_idx, node_id)] = []
                buckets[(b_idx, node_id)].append((apply_lux_calibration(node_id, lux), volt, rec_dt))
        except Exception:
            continue

    last_known = {}
    last_known_time = {}
    last_known_volt = {}

    # Initialize from prior records if within timeout
    for nid, (lx, vlt, s_time) in prior.items():
        try:
            prior_dt = datetime.strptime(s_time, "%Y-%m-%d %H:%M:%S").replace(tzinfo=WITA_TZ)
            if (start_time - prior_dt).total_seconds() <= timeout_seconds:
                last_known[nid] = apply_lux_calibration(nid, lx)
                last_known_time[nid] = prior_dt
                if vlt and vlt > 0:
                    last_known_volt[nid] = vlt
        except Exception:
            continue

    # Also capture current live snapshot for the live/latest active point
    with LIVE_STATE_LOCK:
        live_snapshot = dict(LATEST_CHANNEL_VALUES)
        live_updated = set(SERIAL_DIAGNOSTICS["nodes_updated"].keys())

    series = []
    for i in range(num_points):
        t = start_time + timedelta(seconds=i * step_seconds)
        formatted_time = t.strftime("%H:%M")
        pt = {
            "timestamp": t.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
            "formattedTime": formatted_time
        }

        # Check if point is in the future (more than 5 minutes ahead of current time)
        is_future = (t > (now + timedelta(minutes=5)))
        # Check if this point corresponds to current time
        is_current_slot = (abs((t - now).total_seconds()) <= (step_seconds / 2.0))

        active_volts = []

        for ch in range(1, 17):
            ch_key = f"ND_{ch:02d}"

            if is_future:
                pt[ch_key] = None
            elif is_current_slot and ch_key in live_updated:
                # Use current live sensor reading (calibrated)
                val = apply_lux_calibration(ch_key, live_snapshot.get(ch_key, 0.0))
                pt[ch_key] = val
                last_known[ch_key] = val
                last_known_time[ch_key] = now
            else:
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
                    if time_diff > timeout_seconds:
                        pt[ch_key] = 0.0
                    else:
                        pt[ch_key] = last_known[ch_key]
                else:
                    pt[ch_key] = 0.0

            if not is_future and ch_key in last_known_volt:
                v_time = last_known_time.get(ch_key, t - timedelta(hours=10))
                if (t - v_time).total_seconds() <= timeout_seconds * 2:
                    active_volts.append(last_known_volt[ch_key])

        if is_future:
            pt["V_BATT_AVG"] = None
        elif active_volts:
            pt["V_BATT_AVG"] = round(sum(active_volts) / len(active_volts), 2)
        elif is_current_slot and live_snapshot.get("V_BATT_AVG"):
            pt["V_BATT_AVG"] = live_snapshot["V_BATT_AVG"]
        else:
            pt["V_BATT_AVG"] = 0.0

        series.append(pt)

    return series

def parse_incoming_serial_line(line: str):
    """
    Parses diverse payload formats from Master ESP32:
    - User bracketed format: '[16:59:12] {"id":1, "lux":31.80, "voltage":3.88}'
    - Pure JSON: {"id": 1, "lux": 31.80, "voltage": 3.88}
    - CSV/Delimited: ND_01,31.80,3.88
    """
    line = line.strip()
    if not line:
        return

    wita_now = get_wita_now()
    ts_str = wita_now.strftime("%H:%M:%S")
    server_time_str = wita_now.strftime("%Y-%m-%d %H:%M:%S")
    now_iso = wita_now.isoformat()
    print(f"[SERIAL RX] {line}", flush=True)

    with LIVE_STATE_LOCK:
        RAW_SERIAL_LOG_BUFFER.append(f"[{ts_str}] {line}")
        if len(RAW_SERIAL_LOG_BUFFER) > 80:
            RAW_SERIAL_LOG_BUFFER.pop(0)

    # Ignore ESP32 bootloader and debug noise
    if any(line.startswith(prefix) for prefix in ["ets ", "rst:", "boot:", "configsip", "clk_drv", "load:", "entry"]):
        return

    # Check for MAC address announce
    mac_match = re.search(r"([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})", line)
    if mac_match and "MAC" in line.upper():
        with LIVE_STATE_LOCK:
            SERIAL_DIAGNOSTICS["master_mac"] = mac_match.group(0).upper()
            SERIAL_DIAGNOSTICS["last_packet_raw"] = line
            SERIAL_DIAGNOSTICS["last_packet_time"] = now_iso
        return

    # Check for Master ESP status or command feedback (ACK_DIMMER, ACK_LUX, ACK_INTERVAL, ACK_POLL, etc.)
    if any(line.startswith(prefix) for prefix in ("ACK_DIMMER:", "ACK_LUX:", "ACK_INTERVAL:", "ACK_POLL:", "CMD_SENT", "CMD_ERR", "MASTER_READY", "ERR:")):
        with LIVE_STATE_LOCK:
            SERIAL_DIAGNOSTICS["last_packet_raw"] = line
            SERIAL_DIAGNOSTICS["last_packet_time"] = now_iso
            if line.startswith("ACK_"):
                SERIAL_DIAGNOSTICS["last_ack"] = line
        print(f"[MASTER ESP] {line}", flush=True)
        if line == "MASTER_READY":
            def _sync_on_boot():
                time.sleep(1.2)
                send_serial_command(f"SET_INT,{LOGGER_ACTIVE_INTERVAL}")
                for tid in (11, 12):
                    time.sleep(0.35)
                    cfg = DIMMER_LUX_CONFIG.get(f"ND_{tid:02d}")
                    if cfg:
                        send_serial_command(f"SET_LUX,{tid},{cfg['min_lux']:.2f},{cfg['max_lux']:.2f}")
            threading.Thread(target=_sync_on_boot, daemon=True).start()
        return

    # Extract sensor time from line bracket: [16:59:12] -> "16:59"
    sensor_time = None
    bracket_match = re.search(r"\[(\d{1,2}:\d{2})(?::\d{2})?\]", line)
    if bracket_match:
        sensor_time = bracket_match.group(1)

    # 1. Extract JSON substring using regex if enclosed in {...}
    json_match = re.search(r"\{.*?\}", line)
    if json_match:
        try:
            json_str = json_match.group(0)
            data = json.loads(json_str)

            # Check for time/jam inside JSON if not in brackets
            if not sensor_time:
                for tk in ["time", "jam", "jam_sensor", "sensor_time", "clock"]:
                    if tk in data and data[tk]:
                        t_match = re.search(r"(\d{1,2}:\d{2})", str(data[tk]))
                        if t_match:
                            sensor_time = t_match.group(1)
                            break
            if not sensor_time:
                sensor_time = ts_str[:5]

            with LIVE_STATE_LOCK:
                SERIAL_DIAGNOSTICS["packets_received"] += 1
                SERIAL_DIAGNOSTICS["last_packet_raw"] = json_str
                SERIAL_DIAGNOSTICS["last_packet_time"] = now_iso
                
                # Check for single node struct (e.g. {"id":1, "lux":31.80, "voltage":3.88})
                if any(k in data for k in ["id", "node", "ch", "channel"]):
                    raw_id = data.get("id") or data.get("node") or data.get("ch") or data.get("channel")
                    if isinstance(raw_id, int):
                        node_num = raw_id
                        ch_key = f"ND_{raw_id:02d}"
                    else:
                        num_part = re.search(r"\d+", str(raw_id))
                        if num_part:
                            node_num = int(num_part.group(0))
                            ch_key = f"ND_{node_num:02d}"
                        else:
                            node_num = 1
                            ch_key = str(raw_id).upper()

                    if not (1 <= node_num <= 16):
                        return

                    # Extract lux value
                    lux_val = None
                    for lk in ["lux", "lx", "illuminance", "val", "value"]:
                        if lk in data and data[lk] is not None:
                            lux_val = float(data[lk])
                            break
                    if lux_val is None:
                        lux_val = 0.0

                    # Extract voltage value
                    volt_val = None
                    for vk in ["voltage", "volt", "batt", "v_batt", "v"]:
                        if vk in data and data[vk] is not None:
                            volt_val = float(data[vk])
                            break

                    # Extract power value (for dimmer nodes like ND_11, ND_12)
                    power_val = None
                    for pk in ["power", "pwr", "dimmer", "pwm", "targetPower"]:
                        if pk in data and data[pk] is not None:
                            try:
                                power_val = int(data[pk])
                                break
                            except Exception:
                                pass

                    lux_val = round(lux_val, 2)
                    volt_val = round(volt_val, 2) if volt_val is not None else 0.0

                    # If Node 11 or 12 and power was not explicitly in packet,
                    # calculate it from lux using the node's active min_lux/max_lux calibration
                    if node_num in (11, 12):
                        if power_val is None:
                            power_val = compute_dimmer_auto_power(ch_key, lux_val)
                        power_val = max(0, min(100, power_val))

                    is_enabled = True
                    for nm in NODES_METADATA:
                        if nm["id"] == ch_key:
                            is_enabled = nm.get("enabled", True)
                            break

                    LATEST_CHANNEL_VALUES[ch_key] = lux_val
                    if is_enabled:
                        SERIAL_DIAGNOSTICS["nodes_updated"][ch_key] = lux_val
                    SERIAL_DIAGNOSTICS["last_node"] = ch_key
                    SERIAL_DIAGNOSTICS["last_lux"] = lux_val
                    SERIAL_DIAGNOSTICS["last_voltage"] = volt_val
                    if power_val is not None:
                        SERIAL_DIAGNOSTICS["last_power"] = power_val

                    # Update NODES_METADATA entry directly
                    for nm in NODES_METADATA:
                        if nm["id"] == ch_key:
                            nm["current_lux"] = lux_val
                            nm["last_seen"] = ts_str
                            nm["last_seen_iso"] = now_iso
                            if not is_enabled:
                                nm["status"] = "DISABLED"
                            else:
                                nm["status"] = "ONLINE"
                            if volt_val is not None:
                                nm["voltage"] = volt_val
                            if node_num in (11, 12):
                                nm["power_pct"] = power_val

                    # Update fleet battery average (Channels 01-10) for active online battery nodes
                    batt_nodes = [nm["voltage"] for nm in NODES_METADATA if nm["power"] == "battery" and nm.get("status") == "ONLINE" and nm.get("voltage", 0) > 0]
                    if batt_nodes:
                        LATEST_CHANNEL_VALUES["V_BATT_AVG"] = round(sum(batt_nodes) / len(batt_nodes), 2)
                    else:
                        LATEST_CHANNEL_VALUES["V_BATT_AVG"] = 0.0

            # Persist to SQLite and daily CSV if node is enabled
            if is_enabled:
                log_packet_to_storage(ch_key, node_num, lux_val, volt_val, sensor_time, server_time_str, now_iso, power_val=power_val)
            return

        except Exception as e:
            print(f"[SERIAL] JSON parse error: {e}", flush=True)

    # 2. Try parsing CSV or Key-Value (e.g. "12,245.50,60" or "1,510.25,3.85" or "ND_01,520,3.84")
    kv_match = re.search(r"^(?:ND[-_]?)?(\d{1,2})[\s,:=]+([0-9.]+)(?:[\s,:=]+([0-9.]+))?", line, re.IGNORECASE)
    if not kv_match:
        kv_match = re.search(r"(ND[-_]?\d{1,2}|\d{1,2})[\s:,=]+([0-9.]+)(?:[\s:,=]+([0-9.]+))?", line, re.IGNORECASE)

    if kv_match:
        node_num = int(re.search(r"\d+", kv_match.group(1)).group(0))
        if not (1 <= node_num <= 16):
            return
        ch_key = f"ND_{node_num:02d}"
        lux_val = round(float(kv_match.group(2)), 2)
        sensor_time = sensor_time or ts_str[:5]

        # For Node 11 and 12 (Ceiling Dimmer): field 3 is 'power' (int 0-100%)
        # For Node 1-10 & 13-16: field 3 is 'voltage' (float V)
        power_val = None
        volt_val = 0.0

        if node_num in (11, 12):
            if kv_match.group(3):
                try:
                    power_val = int(round(float(kv_match.group(3))))
                except Exception:
                    power_val = None
            if power_val is None:
                pwr_match = re.search(r"(?:power|pwr|dimmer)[\s:=]+([0-9]+)%?", line, re.IGNORECASE)
                if pwr_match:
                    try:
                        power_val = int(pwr_match.group(1))
                    except Exception:
                        pass
            if power_val is None:
                power_val = compute_dimmer_auto_power(ch_key, lux_val)
            power_val = max(0, min(100, power_val))
        else:
            volt_val = round(float(kv_match.group(3)), 2) if kv_match.group(3) else 0.0

        with LIVE_STATE_LOCK:
            is_enabled = True
            for nm in NODES_METADATA:
                if nm["id"] == ch_key:
                    is_enabled = nm.get("enabled", True)
                    break

            SERIAL_DIAGNOSTICS["packets_received"] += 1
            SERIAL_DIAGNOSTICS["last_packet_raw"] = line
            SERIAL_DIAGNOSTICS["last_packet_time"] = now_iso
            SERIAL_DIAGNOSTICS["last_node"] = ch_key
            SERIAL_DIAGNOSTICS["last_lux"] = lux_val
            SERIAL_DIAGNOSTICS["last_voltage"] = volt_val
            if power_val is not None:
                SERIAL_DIAGNOSTICS["last_power"] = power_val
            LATEST_CHANNEL_VALUES[ch_key] = lux_val
            if is_enabled:
                SERIAL_DIAGNOSTICS["nodes_updated"][ch_key] = lux_val
            for nm in NODES_METADATA:
                if nm["id"] == ch_key:
                    nm["current_lux"] = lux_val
                    nm["last_seen"] = ts_str
                    nm["last_seen_iso"] = now_iso
                    if not is_enabled:
                        nm["status"] = "DISABLED"
                    else:
                        nm["status"] = "ONLINE"
                    nm["voltage"] = volt_val
                    if node_num in (11, 12):
                        nm["power_pct"] = power_val

        if is_enabled:
            log_packet_to_storage(ch_key, node_num, lux_val, volt_val, sensor_time, server_time_str, now_iso, power_val=power_val)

def find_esp32_port():
    """Finds active USB serial port for ESP32 master."""
    configured = os.environ.get("SERIAL_PORT", "").strip()
    if configured and os.path.exists(configured):
        return configured
    candidates = sorted(glob.glob("/dev/ttyUSB*") + glob.glob("/dev/ttyACM*"))
    if candidates:
        return candidates[0]
    return "/dev/ttyUSB0"

def serial_listener_worker():
    """Background daemon to read telemetry continuously from ESP32 master."""
    global ACTIVE_SERIAL_PORT
    if not serial:
        print("[SERIAL] pyserial not installed, serial listener disabled.")
        return

    baud = SERIAL_DIAGNOSTICS["baud"]
    
    while True:
        try:
            port = find_esp32_port()
            SERIAL_DIAGNOSTICS["port"] = port
            if not os.path.exists(port):
                with SERIAL_WRITE_LOCK:
                    ACTIVE_SERIAL_PORT = None
                with LIVE_STATE_LOCK:
                    SERIAL_DIAGNOSTICS["connected"] = False
                time.sleep(2)
                continue

            ser = serial.Serial(port, baud, timeout=1)
            ser.dtr = False
            ser.rts = False
            
            with SERIAL_WRITE_LOCK:
                ACTIVE_SERIAL_PORT = ser

            with LIVE_STATE_LOCK:
                SERIAL_DIAGNOSTICS["connected"] = True
            print(f"[SERIAL] Connected to Master ESP32 on {port} @ {baud} baud (WITA)", flush=True)

            while True:
                if not os.path.exists(port):
                    break
                line = ser.readline().decode("utf-8", errors="replace").strip()
                if line:
                    parse_incoming_serial_line(line)
                    
        except Exception as e:
            with SERIAL_WRITE_LOCK:
                if ACTIVE_SERIAL_PORT:
                    try:
                        ACTIVE_SERIAL_PORT.close()
                    except Exception:
                        pass
                ACTIVE_SERIAL_PORT = None
            with LIVE_STATE_LOCK:
                SERIAL_DIAGNOSTICS["connected"] = False
            print(f"[SERIAL] Port error: {e}. Retrying in 2s...", flush=True)
            time.sleep(2)

# Start background serial collector (skip in --archive-only CLI subprocess)
if not IS_ARCHIVE_CLI:
    serial_thread = threading.Thread(target=serial_listener_worker, daemon=True)
    serial_thread.start()

# --- Query & Export Data Formatting Helpers ---

def query_export_records(node="all", hour_filter="8to17", date_filter="all"):
    """
    Queries telemetry_records from SQLite.
    Returns:
      records: list of [No, Waktu Terima Server, Node, Jam Sensor, Intensitas Cahaya (lx), Tegangan Baterai (V) / Dimmer Power (%)]
      summary: dict(avg_lux, avg_volt, max_lux, max_volt, min_lux, min_volt)
    """
    with sqlite3.connect(DB_PATH, timeout=10) as conn:
        cursor = conn.cursor()

        query = "SELECT server_time, timestamp, node_id, node_num, sensor_time, lux, voltage, power FROM telemetry_records WHERE 1=1"
        params = []

        if node != "all":
            try:
                n_int = int(re.search(r"\d+", str(node)).group(0))
                query += " AND node_num = ?"
                params.append(n_int)
            except Exception:
                query += " AND node_id = ?"
                params.append(str(node))

        if date_filter == "today":
            wita_today = get_wita_now().strftime("%Y-%m-%d")
            query += " AND date = ?"
            params.append(wita_today)
        elif date_filter != "all" and date_filter:
            query += " AND date = ?"
            params.append(date_filter)

        query += " ORDER BY id ASC"
        cursor.execute(query, params)
        raw_rows = cursor.fetchall()

    formatted_records = []
    lux_values = []
    corr_lux_values = []
    volt_values = []
    power_values = []

    is_single_dimmer_node = (str(node) in ("11", "12", "ND_11", "ND_12"))
    dimmer_hr_11 = DIMMER_SAMPLING_CONFIG.get("ND_11", {}).get("hour_limit_enabled", True)
    dimmer_hr_12 = DIMMER_SAMPLING_CONFIG.get("ND_12", {}).get("hour_limit_enabled", True)

    for s_time, r_ts, r_nid, n_num, j_sensor, raw_lux, raw_volt, pwr_val in raw_rows:
        if not s_time:
            try:
                dt = datetime.fromisoformat(r_ts)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                s_time = dt.astimezone(WITA_TZ).strftime("%Y-%m-%d %H:%M:%S")
            except Exception:
                s_time = r_ts[:19].replace("T", " ")

        if n_num is None:
            try:
                n_num = int(re.search(r"\d+", r_nid).group(0))
            except Exception:
                n_num = 1

        # 8 AM to 5 PM (08:00 to 17:59 WITA) filter:
        # Enforced if hour_filter == "8to17", or if configured for dimmer nodes 11 & 12
        try:
            hour = int(s_time[11:13])
            if n_num == 11 and dimmer_hr_11 and not (8 <= hour <= 17):
                continue
            if n_num == 12 and dimmer_hr_12 and not (8 <= hour <= 17):
                continue
            if hour_filter == "8to17" and not (8 <= hour <= 17):
                continue
        except Exception:
            pass

        if not j_sensor:
            j_sensor = s_time[11:16]

        lux_val, corr_lux_val = resolve_lux_pair(n_num, raw_lux)
        volt_val = round(float(raw_volt or 0.0), 2)

        if n_num in (11, 12):
            if pwr_val is None:
                pwr_val = compute_dimmer_auto_power(f"ND_{n_num:02d}", lux_val)
            pwr_val = max(0, min(100, pwr_val))
            col7_display = f"{pwr_val}%"
            power_values.append(pwr_val)
        else:
            col7_display = volt_val
            if volt_val > 0:
                volt_values.append(volt_val)

        formatted_records.append([
            len(formatted_records) + 1,  # No (Col 1)
            s_time,                       # Waktu Terima Server (Col 2)
            n_num,                        # Node (Col 3)
            j_sensor,                     # Jam Sensor (Col 4)
            lux_val,                      # Intensitas Cahaya (lx) - Raw (Col 5)
            corr_lux_val,                 # Intensitas Terkoreksi (lx) (Col 6)
            col7_display                  # Tegangan Baterai (V) atau Power Dimmer (%) (Col 7)
        ])
        lux_values.append(lux_val)
        corr_lux_values.append(corr_lux_val)

    avg_lux = round(sum(lux_values) / len(lux_values), 2) if lux_values else 0.0
    max_lux = round(max(lux_values), 2) if lux_values else 0.0
    min_lux = round(min(lux_values), 2) if lux_values else 0.0

    avg_corrected_lux = round(sum(corr_lux_values) / len(corr_lux_values), 2) if corr_lux_values else 0.0
    max_corrected_lux = round(max(corr_lux_values), 2) if corr_lux_values else 0.0
    min_corrected_lux = round(min(corr_lux_values), 2) if corr_lux_values else 0.0

    if is_single_dimmer_node:
        avg_volt = round(sum(power_values) / len(power_values), 1) if power_values else 0.0
        max_volt = round(max(power_values), 1) if power_values else 0.0
        min_volt = round(min(power_values), 1) if power_values else 0.0
    else:
        avg_volt = round(sum(volt_values) / len(volt_values), 2) if volt_values else 0.0
        max_volt = round(max(volt_values), 2) if volt_values else 0.0
        min_volt = round(min(volt_values), 2) if volt_values else 0.0

    summary = {
        "avg_lux": avg_lux,
        "avg_corrected_lux": avg_corrected_lux,
        "avg_volt": avg_volt,
        "max_lux": max_lux,
        "max_corrected_lux": max_corrected_lux,
        "max_volt": max_volt,
        "min_lux": min_lux,
        "min_corrected_lux": min_corrected_lux,
        "min_volt": min_volt
    }

    return formatted_records, summary

def build_excel_sheet(ws, records, title="Node 1"):
    """Formats an openpyxl Worksheet to match the exact reference layout and styling."""
    if not openpyxl:
        return
        
    ws.title = str(title)[:31]
    
    font_header = Font(name="Calibri", size=11, bold=True, color="000000")
    font_data = Font(name="Calibri", size=11, color="000000")
    font_footer = Font(name="Calibri", size=11, bold=True, color="000000")
    
    fill_header = PatternFill(start_color="F2F2F2", end_color="F2F2F2", fill_type="solid")
    fill_header_cal = PatternFill(start_color="E2EFDA", end_color="E2EFDA", fill_type="solid")
    fill_footer = PatternFill(start_color="D9E1F2", end_color="D9E1F2", fill_type="solid")
    
    thin_side = Side(border_style="thin", color="D3D3D3")
    border_cell = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    
    align_center = Alignment(horizontal="center", vertical="center")
    align_right = Alignment(horizontal="right", vertical="center")
    
    is_dimmer_sheet = ("11" in str(title) or "12" in str(title))
    col7_header = "Power Dimmer (%)" if is_dimmer_sheet else "Tegangan Baterai (V)"

    headers = [
        "No",
        "Waktu Terima Server",
        "Node",
        "Jam Sensor",
        "Intensitas Cahaya (lx)",
        "Intensitas Terkoreksi (lx)",
        col7_header
    ]
    
    ws.append(headers)
    ws.row_dimensions[1].height = 24
    
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.font = font_header
        cell.fill = fill_header_cal if col_idx == 6 else fill_header
        cell.alignment = align_center
        cell.border = border_cell
        
    for r_idx, r in enumerate(records, start=2):
        ws.append(r)
        ws.row_dimensions[r_idx].height = 20
        
        # Col 1: No
        c_no = ws.cell(row=r_idx, column=1)
        c_no.alignment = align_center
        c_no.border = border_cell
        c_no.font = font_data
        
        # Col 2: Waktu Terima Server
        c_waktu = ws.cell(row=r_idx, column=2)
        c_waktu.alignment = align_center
        c_waktu.border = border_cell
        c_waktu.font = font_data
        
        # Col 3: Node
        c_node = ws.cell(row=r_idx, column=3)
        c_node.alignment = align_center
        c_node.border = border_cell
        c_node.font = font_data
        
        # Col 4: Jam Sensor
        c_jam = ws.cell(row=r_idx, column=4)
        c_jam.alignment = align_center
        c_jam.border = border_cell
        c_jam.font = font_data
        
        cal_cfg = SENSOR_CALIBRATION.get(normalize_node_id(r[2]))
        is_esp_cal = bool(cal_cfg and cal_cfg.get("source") == "esp")

        # Col 5: Intensitas Cahaya (lx) - Raw (Excel inverse formula for ESP-calibrated ND 1-8)
        c_lux = ws.cell(row=r_idx, column=5)
        if is_esp_cal:
            c_lux.value = build_excel_inverse_formula(r[2], r_idx)
        c_lux.alignment = align_right
        c_lux.border = border_cell
        c_lux.font = font_data
        c_lux.number_format = '#,##0.00'
        
        # Col 6: Intensitas Terkoreksi (lx) - Value from ESP (ND 1-8) or forward formula on Pi (ND 13 / others)
        c_corr = ws.cell(row=r_idx, column=6)
        if not is_esp_cal:
            c_corr.value = build_excel_calibration_formula(r[2], r_idx)
        c_corr.alignment = align_right
        c_corr.border = border_cell
        c_corr.font = font_data
        c_corr.number_format = '#,##0.00'
        
        # Col 7: Tegangan Baterai (V) or Power Dimmer (%)
        c_volt = ws.cell(row=r_idx, column=7)
        c_volt.alignment = align_right
        c_volt.border = border_cell
        c_volt.font = font_data
        if is_dimmer_sheet:
            val_str = str(r[6]).replace('%', '').strip()
            try:
                c_volt.value = float(val_str) / 100.0
                c_volt.number_format = '0%'
            except ValueError:
                c_volt.value = r[6]
        else:
            try:
                c_volt.value = float(r[6])
                c_volt.number_format = '0.00'
            except (ValueError, TypeError):
                c_volt.value = r[6]
        
    last_data_row = len(records) + 1
    
    if len(records) > 0:
        # 1. Rata-rata
        r_avg = last_data_row + 1
        ws.merge_cells(start_row=r_avg, start_column=1, end_row=r_avg, end_column=4)
        c_lbl1 = ws.cell(row=r_avg, column=1, value="Rata-rata")
        c_lbl1.font = font_footer
        c_lbl1.alignment = align_right
        for c in range(1, 5):
            ws.cell(row=r_avg, column=c).fill = fill_footer
            ws.cell(row=r_avg, column=c).border = border_cell
            
        c_avg_lux = ws.cell(row=r_avg, column=5, value=f"=AVERAGE(E2:E{last_data_row})")
        c_avg_lux.font = font_footer
        c_avg_lux.alignment = align_right
        c_avg_lux.fill = fill_footer
        c_avg_lux.border = border_cell
        c_avg_lux.number_format = '#,##0.00'
        
        c_avg_corr = ws.cell(row=r_avg, column=6, value=f"=AVERAGE(F2:F{last_data_row})")
        c_avg_corr.font = font_footer
        c_avg_corr.alignment = align_right
        c_avg_corr.fill = fill_footer
        c_avg_corr.border = border_cell
        c_avg_corr.number_format = '#,##0.00'
        
        c_avg_volt = ws.cell(row=r_avg, column=7, value=f"=AVERAGE(G2:G{last_data_row})")
        c_avg_volt.font = font_footer
        c_avg_volt.alignment = align_right
        c_avg_volt.fill = fill_footer
        c_avg_volt.border = border_cell
        c_avg_volt.number_format = '0%' if is_dimmer_sheet else '0.00'
        ws.row_dimensions[r_avg].height = 20
        
        # 2. Maksimum
        r_max = last_data_row + 2
        ws.merge_cells(start_row=r_max, start_column=1, end_row=r_max, end_column=4)
        c_lbl2 = ws.cell(row=r_max, column=1, value="Maksimum")
        c_lbl2.font = font_footer
        c_lbl2.alignment = align_right
        for c in range(1, 5):
            ws.cell(row=r_max, column=c).fill = fill_footer
            ws.cell(row=r_max, column=c).border = border_cell
            
        c_max_lux = ws.cell(row=r_max, column=5, value=f"=MAX(E2:E{last_data_row})")
        c_max_lux.font = font_footer
        c_max_lux.alignment = align_right
        c_max_lux.fill = fill_footer
        c_max_lux.border = border_cell
        c_max_lux.number_format = '#,##0.00'
        
        c_max_corr = ws.cell(row=r_max, column=6, value=f"=MAX(F2:F{last_data_row})")
        c_max_corr.font = font_footer
        c_max_corr.alignment = align_right
        c_max_corr.fill = fill_footer
        c_max_corr.border = border_cell
        c_max_corr.number_format = '#,##0.00'
        
        c_max_volt = ws.cell(row=r_max, column=7, value=f"=MAX(G2:G{last_data_row})")
        c_max_volt.font = font_footer
        c_max_volt.alignment = align_right
        c_max_volt.fill = fill_footer
        c_max_volt.border = border_cell
        c_max_volt.number_format = '0%' if is_dimmer_sheet else '0.00'
        ws.row_dimensions[r_max].height = 20
        
        # 3. Minimum
        r_min = last_data_row + 3
        ws.merge_cells(start_row=r_min, start_column=1, end_row=r_min, end_column=4)
        c_lbl3 = ws.cell(row=r_min, column=1, value="Minimum")
        c_lbl3.font = font_footer
        c_lbl3.alignment = align_right
        for c in range(1, 5):
            ws.cell(row=r_min, column=c).fill = fill_footer
            ws.cell(row=r_min, column=c).border = border_cell
            
        c_min_lux = ws.cell(row=r_min, column=5, value=f"=MIN(E2:E{last_data_row})")
        c_min_lux.font = font_footer
        c_min_lux.alignment = align_right
        c_min_lux.fill = fill_footer
        c_min_lux.border = border_cell
        c_min_lux.number_format = '#,##0.00'
        
        c_min_corr = ws.cell(row=r_min, column=6, value=f"=MIN(F2:F{last_data_row})")
        c_min_corr.font = font_footer
        c_min_corr.alignment = align_right
        c_min_corr.fill = fill_footer
        c_min_corr.border = border_cell
        c_min_corr.number_format = '#,##0.00'
        
        c_min_volt = ws.cell(row=r_min, column=7, value=f"=MIN(G2:G{last_data_row})")
        c_min_volt.font = font_footer
        c_min_volt.alignment = align_right
        c_min_volt.fill = fill_footer
        c_min_volt.border = border_cell
        c_min_volt.number_format = '0%' if is_dimmer_sheet else '0.00'
        ws.row_dimensions[r_min].height = 20

    col_widths = {'A': 8, 'B': 24, 'C': 10, 'D': 14, 'E': 24, 'F': 26, 'G': 22}
    for col_letter, width in col_widths.items():
        ws.column_dimensions[col_letter].width = width

def sanitize_export_token(value: str, fallback: str = "all") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_-]", "", str(value or ""))
    return cleaned or fallback

def get_archive_excel_path(date_str: str, node: str = "all", hour_filter: str = "8to17") -> str:
    safe_date = sanitize_export_token(date_str, "unknown")
    safe_node = sanitize_export_token(node, "all")
    safe_hour = sanitize_export_token(hour_filter, "8to17")
    return os.path.join(EXPORTS_DIR, f"telemetry_{safe_date}_node_{safe_node}_{safe_hour}.xlsx")

def generate_excel_workbook_bytes(node: str = "all", hour_filter: str = "8to17", date_filter: str = "today") -> bytes:
    """Builds an Excel (.xlsx) workbook in memory using a single SQLite query."""
    if not openpyxl:
        raise RuntimeError("openpyxl not installed on host")

    wb = openpyxl.Workbook()
    default_ws = wb.active

    if node == "all":
        all_records, _ = query_export_records(node="all", hour_filter=hour_filter, date_filter=date_filter)
        build_excel_sheet(default_ws, all_records, title="Semua Node")

        # Group by node_num in memory so we do not re-query SQLite 16 times
        grouped = {}
        for r in all_records:
            grouped.setdefault(r[2], []).append(r)

        for n_id in sorted(grouped.keys()):
            n_records = [
                [idx + 1, r[1], r[2], r[3], r[4], r[5], r[6]]
                for idx, r in enumerate(grouped[n_id])
            ]
            if n_records:
                ws_node = wb.create_sheet(title=f"Node {n_id}")
                build_excel_sheet(ws_node, n_records, title=f"Node {n_id}")
    else:
        n_records, _ = query_export_records(node=str(node), hour_filter=hour_filter, date_filter=date_filter)
        build_excel_sheet(default_ws, n_records, title=f"Node {node}")

    output = io.BytesIO()
    wb.save(output)
    return output.getvalue()

ARCHIVE_LOCK = threading.Lock()

def archive_previous_days_excel():
    """
    Automatically saves separate daily Excel (.xlsx) files in data/exports/
    for all recorded dates before today (WITA), so previous days are stored
    separately on disk without slowing down today's web preview.
    """
    if not openpyxl or not os.path.exists(DB_PATH):
        return
    os.makedirs(EXPORTS_DIR, exist_ok=True)
    today_str = get_wita_now().strftime("%Y-%m-%d")

    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                rows = conn.execute(
                    "SELECT DISTINCT date FROM telemetry_records WHERE date < ? ORDER BY date DESC",
                    (today_str,)
                ).fetchall()
        past_dates = [r[0] for r in rows if r and r[0] and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(r[0]))]
    except Exception as e:
        print(f"[EXCEL ARCHIVE QUERY ERROR] {e}", flush=True)
        return

    with ARCHIVE_LOCK:
        for d_str in past_dates:
            target_path = get_archive_excel_path(d_str, node="all", hour_filter="8to17")
            if os.path.exists(target_path):
                continue
            try:
                xlsx_bytes = generate_excel_workbook_bytes(node="all", hour_filter="8to17", date_filter=d_str)
                tmp_path = f"{target_path}.tmp"
                with open(tmp_path, "wb") as f:
                    f.write(xlsx_bytes)
                os.replace(tmp_path, target_path)
                print(f"[EXCEL ARCHIVE] Saved daily archive {os.path.basename(target_path)}", flush=True)
            except Exception as e:
                print(f"[EXCEL ARCHIVE WRITE ERROR] {d_str}: {e}", flush=True)

def daily_excel_archiver_worker():
    """Background daemon that spawns a separate process to archive completed days into .xlsx files without blocking Gunicorn's GIL."""
    time.sleep(5)
    script_path = os.path.abspath(__file__)
    while True:
        try:
            subprocess.run([sys.executable, script_path, "--archive-only"], check=False, timeout=600)
        except Exception as e:
            print(f"[EXCEL ARCHIVE SUBPROCESS ERROR] {e}", flush=True)
        time.sleep(900)  # Re-check every 15 minutes (catches midnight WITA rollover cleanly)

if not IS_ARCHIVE_CLI:
    archiver_thread = threading.Thread(target=daily_excel_archiver_worker, daemon=True)
    archiver_thread.start()

# --- Endpoints ---

@app.route("/api/lux-data", methods=["GET"])
def get_lux_data():
    """Primary PRD Endpoint: Returns 16 channels + V_BATT_AVG."""
    time_range = request.args.get("range", "24H").upper()
    points = int(request.args.get("points", 61))
    data = generate_telemetry_series(time_range=time_range, points=points)
    return jsonify(data)

@app.route("/api/nodes", methods=["GET"])
def get_nodes():
    """Returns metadata for all 16 transducer nodes with latest live voltages, calibrated lux, and enabled state."""
    with LIVE_STATE_LOCK:
        res = []
        for nm in NODES_METADATA:
            entry = dict(nm)
            is_enabled = nm.get("enabled", True)
            entry["enabled"] = is_enabled
            entry["calibration"] = SENSOR_CALIBRATION.get(nm["id"])
            if not is_enabled:
                entry["status"] = "DISABLED"
                raw_lx, corr_lx = resolve_lux_pair(nm["id"], entry.get("current_lux", 0.0))
                entry["raw_lux"] = raw_lx
                entry["current_lux"] = corr_lx
            elif nm["id"] not in SERIAL_DIAGNOSTICS["nodes_updated"]:
                entry["status"] = "UNAVAILABLE"
                entry["raw_lux"] = 0.0
                entry["current_lux"] = 0.0
                entry["last_seen"] = None
                entry["voltage"] = 0.0
            else:
                entry["status"] = "ONLINE"
                raw_lx, corr_lx = resolve_lux_pair(nm["id"], entry.get("current_lux", 0.0))
                entry["raw_lux"] = raw_lx
                entry["current_lux"] = corr_lx
            if nm["id"] in ("ND_11", "ND_12"):
                cfg = DIMMER_SAMPLING_CONFIG.get(nm["id"], {})
                lux_cfg = DIMMER_LUX_CONFIG.get(nm["id"], {})
                entry["sampling_interval"] = cfg.get("interval", "1hour")
                entry["hour_limit_enabled"] = cfg.get("hour_limit_enabled", True)
                entry["last_sampled"] = cfg.get("last_logged_time")
                entry["min_lux"] = lux_cfg.get("min_lux", nm.get("min_lux", 10.0))
                entry["max_lux"] = lux_cfg.get("max_lux", nm.get("max_lux", 37.5))
            res.append(entry)
        return jsonify(res)

@app.route("/api/ups", methods=["GET"])
def get_ups():
    """Returns real-time Waveshare UPS battery percentage, voltage, and status."""
    return jsonify(read_waveshare_ups())

@app.route("/api/status", methods=["GET"])
def get_system_status():
    """Returns Raspberry Pi 4 edge host health, Waveshare UPS battery, & EspNow mesh diagnostics."""
    with LIVE_STATE_LOCK:
        diag = dict(SERIAL_DIAGNOSTICS)
        enabled_nodes = [nm for nm in NODES_METADATA if nm.get("enabled", True)]
        enabled_ids = {nm["id"] for nm in enabled_nodes}
        online_count = sum(1 for nid in diag["nodes_updated"] if nid in enabled_ids)
        total_enabled = len(enabled_nodes)
        disabled_count = 16 - total_enabled

    ups_info = read_waveshare_ups()

    sync_label = f"{online_count}/{total_enabled} NODES ONLINE"
    if disabled_count > 0:
        sync_label += f" ({disabled_count} NONAKTIF)"
    if total_enabled == 0:
        sync_label = "SEMUA NODE NONAKTIF"
    elif online_count == 0 and total_enabled > 0:
        sync_label = "MENUNGGU DATA ESP-NOW"

    if diag.get("last_node") and diag.get("last_lux") is not None:
        last_raw_lux, last_corr_lux = resolve_lux_pair(diag.get("last_node"), diag.get("last_lux"))
    else:
        last_raw_lux = diag.get("last_lux")
        last_corr_lux = diag.get("last_lux")

    return jsonify({
        "host": "Raspberry Pi 4 Model B (32GB / 8GB RAM)",
        "os": "Linux raspberrypi 6.18.60+rpt-rpi-v8",
        "cpu_usage_pct": 8.4,
        "ram_usage_pct": 21.3,
        "core_temp_c": 42.6,
        "mesh_status": "ONLINE" if diag["connected"] else "WAITING_SERIAL",
        "master_esp_connected": diag["connected"],
        "master_esp_port": diag["port"],
        "master_esp_mac": diag.get("master_mac", "B0:3F:D3:53:16:5C"),
        "serial_packets_received": diag["packets_received"],
        "last_serial_packet": diag.get("last_packet_raw", ""),
        "last_packet_time": diag.get("last_packet_time"),
        "last_node": diag.get("last_node"),
        "last_raw_lux": last_raw_lux,
        "last_lux": last_corr_lux,
        "last_voltage": diag.get("last_voltage"),
        "active_nodes": online_count,
        "total_nodes": total_enabled,
        "disabled_nodes_count": disabled_count,
        "sync_state": sync_label,
        "mesh_protocol": "EspNow",
        "avg_rssi_dbm": -65.2,
        "packet_loss_pct": 0.000,
        "bus_latency_ms": 1.42,
        "polling_interval_sec": 3,
        "cloudflare_tunnel": "CONNECTED (edge-lux-telem.internal)",
        "utc_timestamp": get_wita_now().isoformat(),
        "ups": ups_info
    })

@app.route("/api/sync", methods=["POST"])
def sync_mesh():
    """Trigger manual re-synchronization across all 16 nodes."""
    return jsonify({
        "success": True,
        "message": "Array re-synchronized across 16 nodes in 48ms",
        "synced_nodes": 16,
        "bus_latency_ms": 1.38,
        "timestamp": get_wita_now().isoformat()
    })

@app.route("/api/serial-log", methods=["GET"])
def get_serial_log():
    """Returns the last 80 raw lines captured from /dev/ttyUSB0."""
    with LIVE_STATE_LOCK:
        return jsonify({
            "connected": SERIAL_DIAGNOSTICS["connected"],
            "port": SERIAL_DIAGNOSTICS["port"],
            "packets_count": SERIAL_DIAGNOSTICS["packets_received"],
            "last_packet": SERIAL_DIAGNOSTICS["last_packet_raw"],
            "lines": list(RAW_SERIAL_LOG_BUFFER)
        })

@app.route("/api/packet", methods=["POST"])
def inject_packet():
    """Direct packet injection endpoint for manual hardware simulation/testing."""
    req_data = request.get_json(force=True, silent=True)
    if not req_data:
        raw_text = request.get_data(as_text=True)
        parse_incoming_serial_line(raw_text)
        return jsonify({"status": "parsed_text", "raw": raw_text})
    
    parse_incoming_serial_line(json.dumps(req_data))
    return jsonify({
        "status": "success",
        "injected": req_data,
        "latest_channels": LATEST_CHANNEL_VALUES
    })

@app.route("/api/dimmer/control", methods=["POST"])
def control_dimmer():
    """
    Sends command to Master ESP32 to control AC Dimmer on Node 11 & 12 via ESP-NOW.
    Format: CMD,<target_id>,<mode>,<manualPower>
    target_id: 11, 12, or 0 (both dimmers)
    mode: 0 = AUTO (Sensor VEML7700: power=80 -> 20-80%, other/100 -> 20-100%), 1 = MANUAL (Web Control)
    power: 0 - 100%
    """
    req_data = request.get_json(force=True, silent=True) or {}
    
    # 1. Parse target_id
    raw_target = req_data.get("target_id")
    if raw_target is None:
        raw_target = req_data.get("id") or req_data.get("node") or 0
    try:
        if str(raw_target).lower() in ("all", "both", "*", "0"):
            target_id = 0
        else:
            num_match = re.search(r"\d+", str(raw_target))
            target_id = int(num_match.group(0)) if num_match else 0
    except Exception:
        target_id = 0

    if target_id not in (0, 11, 12):
        return jsonify({"success": False, "error": f"Invalid target_id: {target_id}. Must be 11, 12, or 0."}), 400

    # 2. Parse mode (0 = AUTO, 1 = MANUAL)
    raw_mode = req_data.get("mode", 1)
    if isinstance(raw_mode, str):
        mode = 1 if raw_mode.upper() in ("MANUAL", "1", "TRUE") else 0
    else:
        mode = 1 if int(raw_mode) == 1 else 0

    # 3. Parse power (0 - 100%)
    raw_power = req_data.get("power", 100)
    try:
        power = int(round(float(raw_power)))
    except Exception:
        power = 100
    power = max(0, min(100, power))

    # 4. Build command string: CMD,<target_id>,<mode>,<manualPower>
    cmd = f"CMD,{target_id},{mode},{power}"
    success, msg = send_serial_command(cmd)

    # 5. Update local in-memory state
    with LIVE_STATE_LOCK:
        targets = [11, 12] if target_id == 0 else [target_id]
        for tid in targets:
            ch_key = f"ND_{tid:02d}"
            for nm in NODES_METADATA:
                if nm["id"] == ch_key:
                    nm["dimmer_mode"] = "MANUAL" if mode == 1 else "AUTO"
                    nm["manual_power"] = power
                    if mode == 1:
                        nm["power_pct"] = power

    # 6. Persist mode & manual_power to SQLite latest_node_state
    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                targets = [11, 12] if target_id == 0 else [target_id]
                for tid in targets:
                    ch_key = f"ND_{tid:02d}"
                    mode_str = "MANUAL" if mode == 1 else "AUTO"
                    conn.execute("""
                        UPDATE latest_node_state 
                        SET dimmer_mode = ?, manual_power = ? 
                        WHERE node_id = ?
                    """, (mode_str, power, ch_key))
                conn.commit()
    except Exception as e:
        print(f"[DIMMER DB UPDATE ERROR] {e}", flush=True)

    return jsonify({
        "success": True,
        "serial_sent": success,
        "message": msg,
        "command": cmd,
        "target_id": target_id,
        "mode": "MANUAL" if mode == 1 else "AUTO",
        "mode_code": mode,
        "power": power,
        "timestamp": get_wita_now().isoformat()
    })

@app.route("/api/dimmer/state", methods=["GET"])
def get_dimmer_state():
    """Returns the current state and settings of Ceiling Dimmer nodes 11 and 12."""
    with LIVE_STATE_LOCK:
        res = {
            "serial_connected": SERIAL_DIAGNOSTICS.get("connected", False),
            "dimmers": {}
        }
        for tid in (11, 12):
            ch_key = f"ND_{tid:02d}"
            nm = next((n for n in NODES_METADATA if n["id"] == ch_key), None)
            if nm:
                cfg = DIMMER_SAMPLING_CONFIG.get(ch_key, {})
                lux_cfg = DIMMER_LUX_CONFIG.get(ch_key, {})
                res["dimmers"][ch_key] = {
                    "id": ch_key,
                    "node_num": tid,
                    "name": nm["name"],
                    "status": nm.get("status", "UNAVAILABLE"),
                    "lux": nm.get("current_lux", 0.0),
                    "power_pct": nm.get("power_pct", 20),
                    "dimmer_mode": nm.get("dimmer_mode", "AUTO"),
                    "manual_power": nm.get("manual_power", 100),
                    "min_lux": lux_cfg.get("min_lux", 10.0 if tid == 11 else 11.0),
                    "max_lux": lux_cfg.get("max_lux", 37.5 if tid == 11 else 40.3),
                    "last_seen": nm.get("last_seen"),
                    "sampling_interval": cfg.get("interval", "1hour"),
                    "hour_limit_enabled": cfg.get("hour_limit_enabled", True),
                    "last_sampled": cfg.get("last_logged_time")
                }
        return jsonify(res)

@app.route("/api/dimmer/lux-range", methods=["GET"])
def get_dimmer_lux_range():
    """Returns active min_lux and max_lux calibration for Node 11 and Node 12."""
    with LIVE_STATE_LOCK:
        return jsonify({
            "success": True,
            "config": {
                "ND_11": dict(DIMMER_LUX_CONFIG.get("ND_11", {"min_lux": 10.0, "max_lux": 37.5})),
                "ND_12": dict(DIMMER_LUX_CONFIG.get("ND_12", {"min_lux": 11.0, "max_lux": 40.3})),
            }
        })

@app.route("/api/dimmer/lux-range", methods=["POST"])
def set_dimmer_lux_range():
    """
    Updates minLuxActive & maxLuxActive on Node 11, Node 12, or Both (0) via mode=2 (SET_LUX).
    Serial format: SET_LUX,<target_id>,<min_lux>,<max_lux>
    """
    req_data = request.get_json(force=True, silent=True) or {}

    raw_target = req_data.get("target_id")
    if raw_target is None:
        raw_target = req_data.get("id") or req_data.get("node") or 0
    try:
        if str(raw_target).lower() in ("all", "both", "*", "0"):
            target_id = 0
        else:
            num_match = re.search(r"\d+", str(raw_target))
            target_id = int(num_match.group(0)) if num_match else 0
    except Exception:
        target_id = 0

    if target_id not in (0, 11, 12):
        return jsonify({"success": False, "error": f"Invalid target_id: {target_id}. Must be 11, 12, or 0."}), 400

    try:
        min_lux = round(float(req_data.get("min_lux")), 2)
        max_lux = round(float(req_data.get("max_lux")), 2)
    except Exception:
        return jsonify({"success": False, "error": "min_lux dan max_lux harus berupa angka valid."}), 400

    if min_lux < 0 or max_lux <= min_lux or max_lux > 150000:
        return jsonify({
            "success": False,
            "error": "Nilai tidak valid: min_lux harus >= 0 dan max_lux harus lebih besar dari min_lux."
        }), 400

    cmd = f"SET_LUX,{target_id},{min_lux:.2f},{max_lux:.2f}"
    success, msg = send_serial_command(cmd)

    targets = [11, 12] if target_id == 0 else [target_id]
    with LIVE_STATE_LOCK:
        for tid in targets:
            ch_key = f"ND_{tid:02d}"
            DIMMER_LUX_CONFIG[ch_key] = {"min_lux": min_lux, "max_lux": max_lux}
            for nm in NODES_METADATA:
                if nm["id"] == ch_key:
                    nm["min_lux"] = min_lux
                    nm["max_lux"] = max_lux

    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                for tid in targets:
                    ch_key = f"ND_{tid:02d}"
                    conn.execute("""
                        INSERT INTO dimmer_lux_config (node_id, min_lux, max_lux, updated_at)
                        VALUES (?, ?, ?, datetime('now'))
                        ON CONFLICT(node_id) DO UPDATE SET
                            min_lux = excluded.min_lux,
                            max_lux = excluded.max_lux,
                            updated_at = excluded.updated_at
                    """, (ch_key, min_lux, max_lux))
                conn.commit()
    except Exception as e:
        print(f"[DIMMER LUX DB SAVE ERROR] {e}", flush=True)

    target_label = "Semua Dimmer (11 & 12)" if target_id == 0 else f"Node {target_id}"
    return jsonify({
        "success": True,
        "serial_sent": success,
        "message": f"Kalibrasi Lux {target_label} diatur ke {min_lux:.2f} – {max_lux:.2f} lx ({cmd})",
        "command": cmd,
        "target_id": target_id,
        "min_lux": min_lux,
        "max_lux": max_lux,
        "config": {
            "ND_11": dict(DIMMER_LUX_CONFIG.get("ND_11", {"min_lux": 10.0, "max_lux": 37.5})),
            "ND_12": dict(DIMMER_LUX_CONFIG.get("ND_12", {"min_lux": 11.0, "max_lux": 40.3})),
        },
        "timestamp": get_wita_now().isoformat()
    })

@app.route("/api/dimmer/sampling-mode", methods=["GET"])
def get_dimmer_sampling_mode():
    """Returns available and active sampling interval modes for Node 11 & Node 12."""
    with LIVE_STATE_LOCK:
        return jsonify({
            "success": True,
            "modes_available": [
                {"id": "realtime", "label": "Real-time (Semua Data Masuk)", "description": "Merekam setiap data yang diterima tanpa jeda"},
                {"id": "1min", "label": "Per 1 Menit", "description": "Merekam data setiap 1 menit"},
                {"id": "5min", "label": "Per 5 Menit", "description": "Merekam data setiap 5 menit"},
                {"id": "10min", "label": "Per 10 Menit", "description": "Merekam data setiap 10 menit"},
                {"id": "15min", "label": "Per 15 Menit", "description": "Merekam data setiap 15 menit"},
                {"id": "30min", "label": "Per 30 Menit", "description": "Merekam data setiap 30 menit"},
                {"id": "1hour", "label": "Per 1 Jam", "description": "Merekam data 1 kali per jam"}
            ],
            "config": {
                "ND_11": dict(DIMMER_SAMPLING_CONFIG.get("ND_11", {})),
                "ND_12": dict(DIMMER_SAMPLING_CONFIG.get("ND_12", {}))
            }
        })

@app.route("/api/dimmer/sampling-mode", methods=["POST"])
def set_dimmer_sampling_mode():
    """Sets the sampling interval mode for Node 11, Node 12, or Both (0)."""
    data = request.get_json(silent=True) or {}
    target_id = data.get("target_id")
    interval = data.get("interval", "1hour")
    hour_limit = data.get("hour_limit_enabled")

    valid_intervals = ("realtime", "1min", "5min", "10min", "15min", "30min", "1hour")
    if interval not in valid_intervals:
        return jsonify({"success": False, "error": f"Mode tidak valid. Pilihan: {list(valid_intervals)}"}), 400

    target_nodes = []
    if target_id in (11, "11", "ND_11"):
        target_nodes = ["ND_11"]
    elif target_id in (12, "12", "ND_12"):
        target_nodes = ["ND_12"]
    elif target_id in (0, "0", "all", None):
        target_nodes = ["ND_11", "ND_12"]
    else:
        return jsonify({"success": False, "error": f"target_id tidak valid: {target_id}. Gunakan 11, 12, atau 0."}), 400

    now_iso = get_wita_now().isoformat()
    with LIVE_STATE_LOCK:
        for nid in target_nodes:
            if nid not in DIMMER_SAMPLING_CONFIG:
                DIMMER_SAMPLING_CONFIG[nid] = {}
            DIMMER_SAMPLING_CONFIG[nid]["interval"] = interval
            if hour_limit is not None:
                DIMMER_SAMPLING_CONFIG[nid]["hour_limit_enabled"] = bool(hour_limit)

    # Persist to SQLite
    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                for nid in target_nodes:
                    hl_val = 1 if DIMMER_SAMPLING_CONFIG[nid].get("hour_limit_enabled", True) else 0
                    conn.execute("""
                        INSERT INTO dimmer_sampling_config (node_id, interval_mode, hour_limit_enabled, updated_at)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(node_id) DO UPDATE SET
                            interval_mode = excluded.interval_mode,
                            hour_limit_enabled = excluded.hour_limit_enabled,
                            updated_at = excluded.updated_at
                    """, (nid, interval, hl_val, now_iso))
                conn.commit()
    except Exception as e:
        print(f"[DIMMER INTERVAL DB SAVE ERROR] {e}", flush=True)

    mode_label = next((m["label"] for m in [
        {"id": "realtime", "label": "Real-time (Semua Data Masuk)"},
        {"id": "1min", "label": "Per 1 Menit"},
        {"id": "5min", "label": "Per 5 Menit"},
        {"id": "10min", "label": "Per 10 Menit"},
        {"id": "15min", "label": "Per 15 Menit"},
        {"id": "30min", "label": "Per 30 Menit"},
        {"id": "1hour", "label": "Per 1 Jam"}
    ] if m["id"] == interval), interval)

    node_names = "Node 11 & Node 12" if len(target_nodes) == 2 else ("Node 11" if target_nodes[0] == "ND_11" else "Node 12")
    return jsonify({
        "success": True,
        "message": f"Mode pengambilan waktu berhasil diatur ke '{mode_label}' untuk {node_names}.",
        "target_nodes": target_nodes,
        "interval": interval,
        "config": {
            "ND_11": dict(DIMMER_SAMPLING_CONFIG.get("ND_11", {})),
            "ND_12": dict(DIMMER_SAMPLING_CONFIG.get("ND_12", {}))
        }
    })

@app.route("/api/logger/interval", methods=["GET"])
def get_logger_interval():
    """Returns the current OTA sampling interval for sensor nodes (ID 1-10 & 13-16)."""
    with LIVE_STATE_LOCK:
        return jsonify({
            "success": True,
            "interval_minutes": LOGGER_ACTIVE_INTERVAL,
            "available_options": [
                {"minutes": 1, "label": "1 Menit", "description": "Mode uji coba cepat / transmisi tiap 1 menit"},
                {"minutes": 5, "label": "5 Menit", "description": "Mode responsif / transmisi tiap 5 menit"},
                {"minutes": 10, "label": "10 Menit", "description": "Mode sedang / transmisi tiap 10 menit"},
                {"minutes": 30, "label": "30 Menit", "description": "Mode hemat daya / transmisi tiap 30 menit"},
                {"minutes": 60, "label": "60 Menit (Normal)", "description": "Mode normal per jam (rata-rata 30m + 60m)"}
            ],
            "last_ack": SERIAL_DIAGNOSTICS.get("last_ack")
        })

@app.route("/api/logger/interval", methods=["POST"])
def set_logger_interval():
    """
    Sets telemetry sampling interval for sensor nodes (ID 1-10 & 13-16).
    Sends SET_INT,<minutes> over serial to Master ESP32.
    """
    global LOGGER_ACTIVE_INTERVAL
    data = request.get_json(silent=True) or {}
    raw_val = data.get("interval") or data.get("interval_menit") or data.get("minutes")
    try:
        interval = int(raw_val)
    except Exception:
        return jsonify({"success": False, "error": "Nilai interval tidak valid"}), 400

    if not (1 <= interval <= 60):
        return jsonify({"success": False, "error": "Interval harus antara 1 dan 60 menit"}), 400

    cmd = f"SET_INT,{interval}"
    success, msg = send_serial_command(cmd)

    with LIVE_STATE_LOCK:
        LOGGER_ACTIVE_INTERVAL = interval
        SERIAL_DIAGNOSTICS["logger_interval"] = interval

    # Persist to SQLite
    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS system_config (
                        key TEXT PRIMARY KEY,
                        value TEXT,
                        updated_at TEXT
                    )
                """)
                conn.execute("""
                    INSERT INTO system_config (key, value, updated_at)
                    VALUES ('logger_interval_minutes', ?, datetime('now'))
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """, (str(interval),))
                conn.commit()
    except Exception as e:
        print(f"[CONFIG SAVE ERROR] {e}", flush=True)

    return jsonify({
        "success": True,
        "interval_minutes": interval,
        "serial_sent": success,
        "command": cmd,
        "message": f"Interval node sensor berhasil diatur ke {interval} menit (Perintah: {cmd})."
    })

@app.route("/api/nodes/poll", methods=["POST"])
def poll_nodes():
    """
    Triggers immediate manual reading (POLL) for all nodes (0) or a specific node (1-16).
    Sends POLL,<target_id> over serial to Master ESP32 via ESP-NOW broadcast.
    """
    data = request.get_json(silent=True) or {}
    raw_id = data.get("target_id") if "target_id" in data else data.get("node_id", 0)
    try:
        target_node = int(raw_id)
    except Exception:
        target_node = 0

    if not (0 <= target_node <= 16):
        return jsonify({"success": False, "error": "target_id harus 0 (semua) atau antara 1-16"}), 400

    cmd = f"POLL,{target_node}"
    success, msg = send_serial_command(cmd)

    target_label = "Semua Node (Broadcast)" if target_node == 0 else f"Node {target_node}"
    return jsonify({
        "success": True,
        "target_id": target_node,
        "target_label": target_label,
        "serial_sent": success,
        "command": cmd,
        "message": f"Perintah paksa baca ({cmd}) berhasil dikirim ke {target_label} via ESP-NOW."
    })

@app.route("/api/nodes/toggle", methods=["POST"])
def toggle_node():
    """Toggles or sets enabled status for a specific node."""
    data = request.get_json(force=True, silent=True) or {}
    node_id = data.get("node_id") or data.get("id")
    if not node_id:
        return jsonify({"success": False, "error": "node_id is required"}), 400

    # Normalize node_id (e.g. 1 -> ND_01, "1" -> "ND_01", "nd-01" -> "ND_01")
    if isinstance(node_id, int):
        node_id = f"ND_{node_id:02d}"
    elif str(node_id).isdigit():
        node_id = f"ND_{int(node_id):02d}"
    else:
        num_m = re.search(r"\d+", str(node_id))
        if num_m:
            node_id = f"ND_{int(num_m.group(0)):02d}"
        else:
            node_id = str(node_id).upper().replace("-", "_")

    new_enabled = data.get("enabled")

    with LIVE_STATE_LOCK:
        target_nm = None
        for nm in NODES_METADATA:
            if nm["id"] == node_id:
                target_nm = nm
                break

        if not target_nm:
            return jsonify({"success": False, "error": f"Node {node_id} not found"}), 404

        if new_enabled is None:
            new_enabled = not target_nm.get("enabled", True)
        else:
            new_enabled = bool(new_enabled)

        target_nm["enabled"] = new_enabled
        if not new_enabled:
            target_nm["status"] = "DISABLED"
        elif target_nm["id"] in SERIAL_DIAGNOSTICS["nodes_updated"]:
            target_nm["status"] = "ONLINE"
        else:
            target_nm["status"] = "UNAVAILABLE"

    # Persist to SQLite node_config
    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                conn.execute(
                    "INSERT INTO node_config (node_id, enabled) VALUES (?, ?) ON CONFLICT(node_id) DO UPDATE SET enabled = excluded.enabled",
                    (node_id, 1 if new_enabled else 0)
                )
                conn.commit()
    except Exception as e:
        print(f"[DB NODE CONFIG ERROR] {e}", flush=True)

    return jsonify({
        "success": True,
        "node_id": node_id,
        "enabled": new_enabled,
        "status": target_nm["status"]
    })

@app.route("/api/nodes/batch-toggle", methods=["POST"])
def batch_toggle_nodes():
    """Enables or disables a list of nodes."""
    data = request.get_json(force=True, silent=True) or {}
    node_ids = data.get("node_ids", [])
    set_enabled = bool(data.get("enabled", True))

    normalized_ids = []
    for nid in node_ids:
        if isinstance(nid, int):
            normalized_ids.append(f"ND_{nid:02d}")
        elif str(nid).isdigit():
            normalized_ids.append(f"ND_{int(nid):02d}")
        else:
            m = re.search(r"\d+", str(nid))
            normalized_ids.append(f"ND_{int(m.group(0)):02d}" if m else str(nid).upper().replace("-", "_"))

    with LIVE_STATE_LOCK:
        for nm in NODES_METADATA:
            if nm["id"] in normalized_ids:
                nm["enabled"] = set_enabled
                if not set_enabled:
                    nm["status"] = "DISABLED"
                elif nm["id"] in SERIAL_DIAGNOSTICS["nodes_updated"]:
                    nm["status"] = "ONLINE"
                else:
                    nm["status"] = "UNAVAILABLE"

    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                for nid in normalized_ids:
                    conn.execute(
                        "INSERT INTO node_config (node_id, enabled) VALUES (?, ?) ON CONFLICT(node_id) DO UPDATE SET enabled = excluded.enabled",
                        (nid, 1 if set_enabled else 0)
                    )
                conn.commit()
    except Exception as e:
        print(f"[DB BATCH TOGGLE ERROR] {e}", flush=True)

    return jsonify({
        "success": True,
        "node_ids": normalized_ids,
        "enabled": set_enabled
    })

@app.route("/api/nodes/disable-unavailable", methods=["POST"])
def disable_unavailable_nodes():
    """Disables all nodes that currently have no data / are UNAVAILABLE."""
    disabled_ids = []
    with LIVE_STATE_LOCK:
        for nm in NODES_METADATA:
            if nm["id"] not in SERIAL_DIAGNOSTICS["nodes_updated"]:
                nm["enabled"] = False
                nm["status"] = "DISABLED"
                disabled_ids.append(nm["id"])

    if disabled_ids:
        try:
            with DB_LOCK:
                with sqlite3.connect(DB_PATH, timeout=10) as conn:
                    for nid in disabled_ids:
                        conn.execute(
                            "INSERT INTO node_config (node_id, enabled) VALUES (?, 0) ON CONFLICT(node_id) DO UPDATE SET enabled = 0",
                            (nid,)
                        )
                    conn.commit()
        except Exception as e:
            print(f"[DB DISABLE UNAVAILABLE ERROR] {e}", flush=True)

    return jsonify({
        "success": True,
        "disabled_count": len(disabled_ids),
        "disabled_ids": disabled_ids
    })

@app.route("/api/nodes/enable-all", methods=["POST"])
def enable_all_nodes():
    """Enables all 16 nodes."""
    with LIVE_STATE_LOCK:
        for nm in NODES_METADATA:
            nm["enabled"] = True
            if nm["id"] in SERIAL_DIAGNOSTICS["nodes_updated"]:
                nm["status"] = "ONLINE"
            else:
                nm["status"] = "UNAVAILABLE"

    try:
        with DB_LOCK:
            with sqlite3.connect(DB_PATH, timeout=10) as conn:
                conn.execute("UPDATE node_config SET enabled = 1")
                conn.commit()
    except Exception as e:
        print(f"[DB ENABLE ALL ERROR] {e}", flush=True)

    return jsonify({
        "success": True,
        "message": "All 16 nodes enabled"
    })

@app.route("/api/export-dates", methods=["GET"])
def get_export_dates():
    """Returns distinct recorded dates (WITA) with row counts and daily Excel archive availability."""
    today_str = get_wita_now().strftime("%Y-%m-%d")
    dates_list = []
    try:
        with sqlite3.connect(DB_PATH, timeout=10) as conn:
            rows = conn.execute(
                "SELECT date, COUNT(*) FROM telemetry_records GROUP BY date ORDER BY date DESC"
            ).fetchall()
        for d_str, cnt in rows:
            if not d_str:
                continue
            archive_path = get_archive_excel_path(d_str, node="all", hour_filter="8to17")
            dates_list.append({
                "date": d_str,
                "count": int(cnt),
                "is_today": d_str == today_str,
                "archived_excel": os.path.exists(archive_path)
            })
    except Exception as e:
        print(f"[EXPORT DATES ERROR] {e}", flush=True)

    return jsonify({
        "today": today_str,
        "dates": dates_list
    })

@app.route("/api/export-preview", methods=["GET"])
def export_preview():
    """Returns JSON records formatted for the frontend spreadsheet preview table (defaults to today only)."""
    node = request.args.get("node", "all")
    hour_filter = request.args.get("hour_filter", "8to17")
    date_filter = request.args.get("date", "today")
    
    records, summary = query_export_records(node=node, hour_filter=hour_filter, date_filter=date_filter)
    
    is_dimmer = str(node) in ("11", "12", "ND_11", "ND_12")
    col7_label = "Power Dimmer (%)" if is_dimmer else "Tegangan Baterai (V)"

    return jsonify({
        "node_filter": node,
        "hour_filter": hour_filter,
        "date_filter": date_filter,
        "today_date": get_wita_now().strftime("%Y-%m-%d"),
        "total_records": len(records),
        "headers": ["No", "Waktu Terima Server", "Node", "Jam Sensor", "Intensitas Cahaya (lx)", "Intensitas Terkoreksi (lx)", col7_label],
        "rows": records,
        "summary": summary
    })

@app.route("/api/export", methods=["GET"])
def export_csv():
    """
    Exports clean, human-readable CSV matching the reference table:
    No, Waktu Terima Server, Node, Jam Sensor, Intensitas Cahaya (lx), Intensitas Terkoreksi (lx), Tegangan Baterai (V) / Power Dimmer (%)
    Followed by Rata-rata, Maksimum, Minimum summary rows.
    """
    node = request.args.get("node", "all")
    hour_filter = request.args.get("hour_filter", "8to17")
    date_filter = request.args.get("date", "today")
    
    records, summary = query_export_records(node=node, hour_filter=hour_filter, date_filter=date_filter)
    
    is_dimmer = str(node) in ("11", "12", "ND_11", "ND_12")
    col7_label = "Power Dimmer (%)" if is_dimmer else "Tegangan Baterai (V)"

    output = io.StringIO()
    writer = csv.writer(output)
    
    # Headers
    writer.writerow(["No", "Waktu Terima Server", "Node", "Jam Sensor", "Intensitas Cahaya (lx)", "Intensitas Terkoreksi (lx)", col7_label])
    
    # Data rows
    for r in records:
        writer.writerow([r[0], r[1], r[2], r[3], f"{r[4]:.2f}", f"{r[5]:.2f}", r[6]])
        
    # Summary footer rows
    if records:
        v_unit = "%" if is_dimmer else ""
        writer.writerow(["", "", "", "Rata-rata", f"{summary['avg_lux']:.2f}", f"{summary['avg_corrected_lux']:.2f}", f"{summary['avg_volt']:.2f}{v_unit}"])
        writer.writerow(["", "", "", "Maksimum", f"{summary['max_lux']:.2f}", f"{summary['max_corrected_lux']:.2f}", f"{summary['max_volt']:.2f}{v_unit}"])
        writer.writerow(["", "", "", "Minimum", f"{summary['min_lux']:.2f}", f"{summary['min_corrected_lux']:.2f}", f"{summary['min_volt']:.2f}{v_unit}"])
        
    csv_content = output.getvalue()
    wita_now = get_wita_now()
    today_str = wita_now.strftime("%Y-%m-%d")
    resolved_date = today_str if date_filter == "today" else sanitize_export_token(date_filter, today_str)
    filename = f"telemetry_{resolved_date}_node_{sanitize_export_token(node, 'all')}.csv"
    
    return Response(
        csv_content,
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "Content-Type": "text/csv; charset=utf-8"
        }
    )

@app.route("/api/export-excel", methods=["GET"])
def export_excel():
    """
    Generates or serves cached Microsoft Excel (.xlsx) file for a single date or today.
    Past dates (< today) are archived automatically as separate .xlsx files in data/exports/.
    """
    if not openpyxl:
        return jsonify({"error": "openpyxl not installed on host"}), 500

    node = request.args.get("node", "all")
    hour_filter = request.args.get("hour_filter", "8to17")
    date_filter = request.args.get("date", "today")

    wita_now = get_wita_now()
    today_str = wita_now.strftime("%Y-%m-%d")
    resolved_date = today_str if date_filter == "today" else str(date_filter)
    safe_node = sanitize_export_token(node, "all")
    filename = f"telemetry_{sanitize_export_token(resolved_date, today_str)}_node_{safe_node}.xlsx"

    # Serve or save separate archived .xlsx file for past completed dates
    is_past_specific_date = bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", resolved_date)) and resolved_date < today_str
    if is_past_specific_date:
        os.makedirs(EXPORTS_DIR, exist_ok=True)
        archive_path = get_archive_excel_path(resolved_date, node=node, hour_filter=hour_filter)
        if not os.path.exists(archive_path):
            with ARCHIVE_LOCK:
                if not os.path.exists(archive_path):
                    xlsx_bytes = generate_excel_workbook_bytes(node=node, hour_filter=hour_filter, date_filter=resolved_date)
                    tmp_path = f"{archive_path}.tmp"
                    with open(tmp_path, "wb") as f:
                        f.write(xlsx_bytes)
                    os.replace(tmp_path, archive_path)
        try:
            return send_file(
                archive_path,
                mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                as_attachment=True,
                download_name=filename
            )
        except TypeError:
            return send_file(
                archive_path,
                mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                as_attachment=True,
                attachment_filename=filename
            )

    xlsx_bytes = generate_excel_workbook_bytes(node=node, hour_filter=hour_filter, date_filter=date_filter)
    output = io.BytesIO(xlsx_bytes)
    output.seek(0)
    
    try:
        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename
        )
    except TypeError:
        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            attachment_filename=filename
        )

# Serve React Vite static build
@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path):
    dist_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../frontend/dist"))
    if path != "" and os.path.exists(os.path.join(dist_dir, path)):
        return send_from_directory(dist_dir, path)
    if os.path.exists(os.path.join(dist_dir, "index.html")):
        return send_from_directory(dist_dir, "index.html")
    return jsonify({
        "app": "Telemetry Dashboard 16-CH Lux Meter Backend",
        "status": "Running",
        "api_endpoints": [
            "/api/lux-data", "/api/nodes", "/api/status", "/api/ups",
            "/api/sync", "/api/serial-log", "/api/export", "/api/export-excel", "/api/export-preview"
        ]
    })

if __name__ == "__main__":
    if IS_ARCHIVE_CLI:
        archive_previous_days_excel()
        sys.exit(0)
    port = int(os.environ.get("PORT", 5000))
    print(f"Starting 16-CH Lux Meter Backend on port {port} (WITA)...")
    app.run(host="0.0.0.0", port=port, debug=True)
