import React, { useState } from 'react';
import type { SystemStatus } from '../types/telemetry';
import { Cpu, HardDrive, Cloud, Battery, Zap } from 'lucide-react';

interface CloudConfigViewProps {
  status: SystemStatus;
  pollingInterval: number;
  setPollingInterval: (sec: number) => void;
  isLiveApi: boolean;
}

export const CloudConfigView: React.FC<CloudConfigViewProps> = ({
  status,
  pollingInterval,
  setPollingInterval,
  isLiveApi,
}) => {
  const [testResult, setTestResult] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  const testApiEndpoint = async () => {
    setIsTesting(true);
    setTestResult(null);
    const start = performance.now();
    try {
      const res = await fetch('/api/lux-data?range=1H&points=5');
      const timeMs = Math.round(performance.now() - start);
      if (res.ok) {
        const json = await res.json();
        setTestResult(`SUCCESS (200 OK): ${json.length} records in ${timeMs}ms`);
      } else {
        setTestResult(`HTTP ${res.status} returned in ${timeMs}ms`);
      }
    } catch (err: any) {
      setTestResult(`API Offline/Simulated: ${err.message}`);
    } finally {
      setIsTesting(false);
    }
  };

  const ups = status.ups;
  const batteryPct = ups?.battery_pct ?? 100;

  return (
    <div className="space-y-6 font-mono text-xs">
      {/* Title */}
      <div className="bg-surface-container-lowest p-5 rounded shadow-sm border border-outline-variant/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-sans text-lg font-bold text-on-surface">
            Edge Host & Cloud Tunnel Configuration
          </h2>
          <p className="text-on-surface-variant mt-0.5">
            Raspberry Pi 4 (32GB) Gateway • Waveshare UPS Power • Flask API • Cloudflare Zero Trust
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-tertiary radar-beacon"></span>
          <span className="font-bold text-tertiary uppercase">
            {isLiveApi ? 'EDGE HOST ONLINE' : 'AUTONOMOUS STANDBY'}
          </span>
        </div>
      </div>

      {/* Grid of Diagnostics (4 Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Raspberry Pi 4 Hardware */}
        <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between font-bold text-primary mb-3">
              <span className="flex items-center gap-1.5 uppercase">
                <Cpu className="w-4 h-4" /> RASPBERRY PI 4 (32GB)
              </span>
              <span className="text-tertiary bg-tertiary-fixed/30 px-1.5 py-0.2 rounded text-[10px]">
                OPTIMAL
              </span>
            </div>

            <div className="space-y-2 text-[11px] text-on-surface-variant">
              <div className="flex justify-between">
                <span>SoC Architecture:</span>
                <span className="text-on-surface font-semibold">Broadcom BCM2711 4-Core</span>
              </div>
              <div className="flex justify-between">
                <span>CPU Core Load:</span>
                <span className="text-on-surface font-semibold mono-num">{status.cpu_usage_pct}%</span>
              </div>
              <div className="flex justify-between">
                <span>RAM Utilization:</span>
                <span className="text-on-surface font-semibold mono-num">{status.ram_usage_pct}% (1.7 / 8 GB)</span>
              </div>
              <div className="flex justify-between">
                <span>SoC Core Temp:</span>
                <span className="text-tertiary font-bold mono-num">{status.core_temp_c}°C (Cool)</span>
              </div>
              <div className="flex justify-between">
                <span>Storage (SanDisk 32GB):</span>
                <span className="text-on-surface font-semibold">4.8 GB used / 29.2 GB free</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-outline-variant/20 flex justify-between items-center text-[10px] text-on-surface-variant">
            <span>KERNEL: Linux 6.18</span>
            <span className="text-primary font-bold">STATUS: STABLE</span>
          </div>
        </div>

        {/* Card 2: Waveshare UPS HAT (B) */}
        <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between font-bold text-emerald-700 mb-2">
              <span className="flex items-center gap-1.5 uppercase">
                <Battery className="w-4 h-4 text-emerald-600" /> WAVESHARE UPS HAT
              </span>
              <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded text-[10px] font-bold">
                {ups?.is_charging ? 'CHARGING' : ups?.status === 'PLUGGED_FULL' ? 'AC FULL' : 'ONLINE'}
              </span>
            </div>

            {/* Battery percentage large & bar */}
            <div className="mb-3 bg-emerald-50/50 p-2.5 rounded border border-emerald-100">
              <div className="flex items-baseline justify-between mb-1">
                <span className="text-slate-500 text-[10px] uppercase font-bold">Daya Baterai:</span>
                <span className="text-lg font-bold text-emerald-900 mono-num flex items-center gap-1">
                  {ups?.is_charging || ups?.status === 'PLUGGED_FULL' ? (
                    <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                  ) : null}
                  {batteryPct.toFixed(1)}%
                </span>
              </div>
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    batteryPct > 50
                      ? 'bg-emerald-500'
                      : batteryPct > 20
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, batteryPct))}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5 text-[11px] text-on-surface-variant">
              <div className="flex justify-between">
                <span>Tegangan Pack (2S):</span>
                <span className="text-on-surface font-semibold mono-num">{ups?.battery_v ? `${ups.battery_v.toFixed(2)} V` : '8.40 V'}</span>
              </div>
              <div className="flex justify-between">
                <span>Arus Shunt:</span>
                <span className="text-on-surface font-semibold mono-num">{ups?.current_ma ?? 0.0} mA</span>
              </div>
              <div className="flex justify-between">
                <span>Daya Konsumsi:</span>
                <span className="text-on-surface font-semibold mono-num">{ups?.power_w ?? 0.0} W</span>
              </div>
              <div className="flex justify-between">
                <span>Antarmuka Sensor:</span>
                <span className="text-on-surface font-semibold">INA219 @ 0x42 (I2C-1)</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-outline-variant/20 flex justify-between items-center text-[10px] text-on-surface-variant">
            <span>STATUS:</span>
            <span className="text-emerald-700 font-bold truncate max-w-[140px]">
              {ups?.status_label ?? 'Tersambung Listrik'}
            </span>
          </div>
        </div>

        {/* Card 3: Flask API & Polling Interval */}
        <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between font-bold text-primary mb-3">
              <span className="flex items-center gap-1.5 uppercase">
                <HardDrive className="w-4 h-4" /> FLASK TELEMETRY API
              </span>
              <span className="text-on-surface font-semibold text-[10px]">
                PORT: 5000
              </span>
            </div>

            <div className="space-y-2 text-[11px] text-on-surface-variant">
              <div className="flex justify-between">
                <span>Primary Endpoint:</span>
                <span className="text-primary font-bold">GET /api/lux-data</span>
              </div>
              <div className="flex justify-between">
                <span>Data Ingestion:</span>
                <span className="text-on-surface font-semibold">16-CH Aggregated JSON</span>
              </div>

              {/* Polling Interval Config */}
              <div className="pt-2 border-t border-outline-variant/20">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-on-surface font-bold">Frontend Polling Interval:</span>
                  <span className="text-primary font-bold">{pollingInterval}s</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[10, 30, 60, 300].map((sec) => (
                    <button
                      key={sec}
                      onClick={() => setPollingInterval(sec)}
                      className={`py-1 rounded text-center text-[10px] font-bold ${
                        pollingInterval === sec
                          ? 'bg-primary text-white'
                          : 'bg-surface-container-low border border-outline-variant/30 text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-outline-variant/20">
            <button
              onClick={testApiEndpoint}
              disabled={isTesting}
              className="w-full py-1.5 bg-surface-container-high hover:bg-surface-container-highest text-on-surface rounded font-bold transition-colors text-[10px] text-center"
            >
              {isTesting ? 'TESTING LATENCY...' : 'TEST API LATENCY (PING)'}
            </button>
            {testResult && (
              <div className="mt-2 text-[10px] text-center text-primary font-bold">
                {testResult}
              </div>
            )}
          </div>
        </div>

        {/* Card 4: Cloudflare Tunnel & Edge Security */}
        <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between font-bold text-primary mb-3">
              <span className="flex items-center gap-1.5 uppercase">
                <Cloud className="w-4 h-4 text-orange-500" /> CLOUDFLARE TUNNEL
              </span>
              <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded text-[10px] font-bold">
                CONNECTED
              </span>
            </div>

            <div className="space-y-2 text-[11px] text-on-surface-variant">
              <div className="flex justify-between">
                <span>Tunnel Ingress:</span>
                <span className="text-on-surface font-semibold truncate max-w-[140px]">
                  edge-lux-telem.internal
                </span>
              </div>
              <div className="flex justify-between">
                <span>Forwarding Target:</span>
                <span className="text-on-surface font-semibold">http://localhost:5000</span>
              </div>
              <div className="flex justify-between">
                <span>TLS / SSL:</span>
                <span className="text-tertiary font-bold">TLS 1.3 (Zero Trust)</span>
              </div>
              <div className="flex justify-between">
                <span>Bandwidth Footprint:</span>
                <span className="text-on-surface font-semibold">~14.2 KB/min</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-outline-variant/20 flex items-center justify-between text-[10px] text-on-surface-variant">
            <span>CONNECTIONS: 4 EDGES</span>
            <span className="text-tertiary font-bold">STATUS: STABLE</span>
          </div>
        </div>
      </div>

      {/* Deployment & Hardware Wiring Architecture */}
      <div className="bg-surface-container-lowest p-5 rounded shadow-sm border border-outline-variant/30">
        <h3 className="font-sans text-sm font-bold text-on-surface mb-3 flex items-center gap-2">
          <span>ESP-NOW Transducer Topology & Edge Pipeline</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
          <div className="p-3 bg-surface-container-low/50 rounded border border-outline-variant/20">
            <div className="font-bold text-primary mb-1">1. Transducer Nodes (ESP32)</div>
            <p className="text-on-surface-variant">
              16 independent ESP32 modules sample VEML7700 (0-1,000 lx) and SEN0390 (0-120,000 lx) via I2C every 1000ms. Nodes 01-10 run on LiFePO4 batteries; Nodes 11-16 operate on 5V mains.
            </p>
          </div>

          <div className="p-3 bg-surface-container-low/50 rounded border border-outline-variant/20">
            <div className="font-bold text-primary mb-1">2. Raspberry Pi 4 Edge Gateway & UPS</div>
            <p className="text-on-surface-variant">
              Pi 4 acts as the local master via ESP-NOW receiver, powered by Waveshare UPS HAT (B) with dual 18650 Li-ion cells for uninterrupted 24/7 logging even during power outages.
            </p>
          </div>

          <div className="p-3 bg-surface-container-low/50 rounded border border-outline-variant/20">
            <div className="font-bold text-primary mb-1">3. Ultra-Lightweight Client Delivery</div>
            <p className="text-on-surface-variant">
              React + Tailwind + Recharts client builds to a tiny static bundle served directly from Pi 4 or exposed globally via Cloudflare Tunnels with sub-second telemetry polling.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
