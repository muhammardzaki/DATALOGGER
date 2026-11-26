# Telemetry Dashboard: 16-Channel Distributed Lux Meter

Real-time telemetry data visualization and diurnal trend tracking dashboard for a **16-node ESP32 mesh network** hosted on a **Raspberry Pi 4 (32GB)** edge server running **Flask** and an ultra-lightweight **React + Tailwind CSS + Recharts** client.

---

## 1. System Architecture & Transducer Fleet

| Channel Range | Sensor IC | Optical Bandwidth | Power Profile | Color Palette | Deployment Area |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Node 01 – 10** | `VEML7700` | $0 - 1,000\text{ lx}$ | **Battery Fleet** (Mean: $3.82\text{V}$, LiFePO4) | Cool Colors (Blues/Purples) | Interior Workstations, Darkrooms, Optical Benches |
| **Node 11 – 13** | `VEML7700` | $0 - 1,000\text{ lx}$ | **Mains Powered** ($5.0\text{V}$ Regulated USB) | Neutral Colors (Teals/Grays) | Facility Ceiling Grid Arrays (Central & Perimeter) |
| **Node 14 – 16** | `SEN0390` | $0 - 120,000+\text{ lx}$ | **Mains Powered** ($5.0\text{V}$ Regulated USB) | Warm Colors (Oranges/Reds) | Rooftop Weather Mast & South Solar Irradiance Array |

---

## 2. Core Dashboard Features

### A. Dynamic Diurnal Lux Spectrum (16 Channels)
- **Log10 Scale (Default & Critical Requirement):** Because outdoor solar nodes (`SEN0390`) reach $>100,000\text{ Lux}$ during solar peak while indoor nodes (`VEML7700`) operate $<1,000\text{ Lux}$, the logarithmic $Y$-axis ensures indoor and outdoor trends are simultaneously legible without visual compression.
- **Linear Scale Toggle:** Quick switch to linear ($0 - 125,000\text{ lx}$) when evaluating raw absolute irradiance ratios.
- **Reference Threshold Lines:**
  - Red dashed line at **$300\text{ Lux}$** labeled `CIE LOWER THRESHOLD`.
  - Green dashed line at **$500\text{ Lux}$** labeled `TARGET NOMINAL`.
  - Blue dashed vertical line at **$12:00$** labeled `[SOLAR NOON]`.
- **Synchronized Multi-Column Tooltip:** Hovering anywhere on the timeline renders a high-density, 3-column breakdown of all 16 channels, battery health, and CIE thresholds.
- **16-Channel Legend Toggles:** Color-coded toggle buttons for all 16 nodes with quick-select shortcuts:
  - `[SELECT ALL]`
  - `[INDOOR ONLY]` (Nodes 01–13)
  - `[OUTDOOR ONLY]` (Nodes 14–16)
  - `[DESELECT ALL]`

### B. High-Density KPI Cards (4-Column Layout)
1. **Indoor & Ceiling Illuminance (Ch 01-13):** Mean indoor lux, $500\text{ lx}$ target, and acceptable range bar ($300 - 750\text{ Lux}$) with current level indicator pin.
2. **Outdoor Ambient Illuminance (Ch 14-16):** Large format lux readout with comma separators (`85,400 Lux`), status badge (`Direct Sunlight Detected` vs `Overcast`).
3. **Active Transducer Nodes:** `16 / 16 ONLINE` in green block, `Mesh RSSI: -65 dBm avg | Bus: EspNow`.
4. **Hybrid Power Profile:** Dual metrics displaying `Battery Fleet: 3.82V Mean` (Nodes 01-10) and `Mains Powered: 6 Nodes` (Nodes 11-16).

### C. 16-Node Sensor Fleet Matrix
- Responsive multi-column grid displaying all 16 nodes with live lux readouts, power mode (battery voltage vs 5.0V mains), RSSI signal strength, and one-click **INSPECT** modal for deep register and MAC address analysis.

### D. Data Exporter & Cloud Config
- **Export Data:** CSV and JSON download of 16-channel telemetry with channel filtering and payload size preview.
- **Cloud Config:** Raspberry Pi 4 CPU/RAM/Thermal stats, Cloudflare Zero Trust Tunnel routing, and 60-second polling interval controls.

---

## 3. Mock Data Structure (JSON)

The UI natively ingests and the Flask backend natively serves this exact JSON schema:

```json
[
  {
    "timestamp": "2026-11-18T10:00:00Z",
    "ND_01": 510,
    "ND_02": 495,
    "ND_03": 502,
    "ND_04": 480,
    "ND_05": 515,
    "ND_06": 490,
    "ND_07": 505,
    "ND_08": 485,
    "ND_09": 520,
    "ND_10": 498,
    "ND_11": 450,
    "ND_12": 460,
    "ND_13": 445,
    "ND_14": 85000,
    "ND_15": 86500,
    "ND_16": 84200,
    "V_BATT_AVG": 3.85
  }
]
```

---

## 4. Quick Start & Execution

### Prerequisites
- Python 3.10+ (with `Flask`)
- Node.js 18+ (with `npm`)

### Option A: Standalone Edge Server (Raspberry Pi Production Mode)
The Flask server automatically serves the compiled frontend static bundle from `frontend/dist` and provides the API endpoints on port `5000`:

```bash
# 1. Build the lightweight React client
cd frontend
npm install
npm run build

# 2. Launch the Flask Edge Server
cd ..
python backend/app.py
```
Open `http://localhost:5000` in any web browser.

### Option B: Local Development Mode (Hot-Reloading)
Run backend and frontend independently:

```bash
# Terminal 1: Backend API Provider
python backend/app.py

# Terminal 2: Vite Dev Server
cd frontend
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` directly to `http://localhost:5000`.

---

## 5. API Endpoints Reference

- `GET /api/lux-data?range=24H&points=61`: Returns the 16-channel telemetry array.
- `GET /api/nodes`: Returns hardware metadata, power type, color, and addresses for all 16 nodes.
- `GET /api/status`: Returns Raspberry Pi 4 edge host health, CPU usage, core temperature, and EspNow mesh state.
- `POST /api/sync`: Forces an immediate mesh scan and array resynchronization.
- `GET /api/export`: Generates and streams a CSV export of the latest telemetry.

---

## 6. Raspberry Pi 4 & Cloudflare Tunnel Deployment

To expose the dashboard securely through a Cloudflare Tunnel:
```bash
# Install and authenticate cloudflared on the Raspberry Pi
cloudflared tunnel create lux-meter-telemetry
cloudflared tunnel route dns lux-meter-telemetry telem.yourdomain.com

# In ~/.cloudflared/config.yml:
# ingress:
#   - hostname: telem.yourdomain.com
#     service: http://localhost:5000
#   - service: http_status:404

cloudflared tunnel run lux-meter-telemetry
```
