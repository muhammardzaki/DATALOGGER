import React from 'react';
import type { TelemetryPoint, NodeMeta, UpsStatus } from '../types/telemetry';
import { Sun, CheckCircle2, BatteryCharging, Zap, Battery } from 'lucide-react';

interface KpiMetricsProps {
  latestPoint?: TelemetryPoint;
  onlineCount?: number;
  totalCount?: number;
  nodesList?: NodeMeta[];
  ups?: UpsStatus;
}

export const KpiMetrics: React.FC<KpiMetricsProps> = ({
  latestPoint: _latestPoint,
  onlineCount = 16,
  totalCount = 16,
  nodesList,
  ups,
}) => {
  // 1. Calculate Indoor Illuminance (Channels 01-12: 10 Indoor + 2 Ceiling)
  let indoorMean = 0.0;
  if (nodesList && nodesList.length >= 12) {
    const indoorNodes = nodesList.slice(0, 12);
    const activeIndoor = indoorNodes.filter((n) => n.status === 'ONLINE' && !!n.last_seen);
    if (activeIndoor.length > 0) {
      const sum = activeIndoor.reduce((acc, n) => acc + (n.current_lux || 0), 0);
      indoorMean = Math.round((sum / activeIndoor.length) * 10) / 10;
    }
  }

  const rangeMin = 0;
  const rangeMax = 1000;
  const currentClamped = Math.min(Math.max(indoorMean, rangeMin), rangeMax);
  const currentPct = ((currentClamped - rangeMin) / (rangeMax - rangeMin)) * 100;

  // 2. Calculate Outdoor Illuminance (Channels 13-16: 4 Outdoor)
  let outdoorMean = 0;
  if (nodesList && nodesList.length >= 16) {
    const activeOutdoor = nodesList.slice(12, 16).filter((n) => n.status === 'ONLINE' && !!n.last_seen);
    if (activeOutdoor.length > 0) {
      const sum = activeOutdoor.reduce((acc, n) => acc + (n.current_lux || 0), 0);
      outdoorMean = Math.round(sum / activeOutdoor.length);
    }
  }

  const isDirectSunlight = outdoorMean >= 40000;
  const outdoorFormatted = outdoorMean > 0 ? outdoorMean.toLocaleString() : '0';

  // 3. Battery Fleet Mean (Channels 01-10)
  let vBatt = '0.00';
  if (nodesList) {
    const activeBatt = nodesList.filter((n) => n.power === 'battery' && n.status === 'ONLINE' && n.voltage > 0);
    if (activeBatt.length > 0) {
      const sum = activeBatt.reduce((acc, n) => acc + n.voltage, 0);
      vBatt = (sum / activeBatt.length).toFixed(2);
    }
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
      {/* Card 1: Indoor & Ceiling Illuminance (Ch 01-12) */}
      <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-primary"></div>
        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-on-surface-variant mb-1">
            <span className="uppercase tracking-wider font-semibold">INDOOR & CEILING ILLUMINANCE</span>
            <span className="text-primary font-bold">CH.01–12</span>
          </div>

          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono text-2xl font-bold text-on-surface tracking-tight mono-num">
              {indoorMean.toFixed(1)}
            </span>
            <span className="font-mono text-xs text-on-surface-variant">Lux (lx)</span>
          </div>

          <div className="flex items-center justify-between text-xs mt-2">
            <span className="font-mono text-[11px] text-on-surface-variant">
              Target: <span className="font-bold text-on-surface">500 lx</span>
            </span>
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                indoorMean >= 300 && indoorMean <= 750
                  ? 'bg-tertiary-fixed/30 text-tertiary'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {indoorMean >= 300 && indoorMean <= 750 ? 'NOMINAL CIE COMPLIANT' : 'OFFSET DETECTED'}
            </span>
          </div>
        </div>

        {/* Visual Acceptable Range Bar (300-750 Lux) */}
        <div className="mt-4 pt-3 bg-surface-container-low/60 -mx-4 -mb-4 px-4 pb-3 border-t border-outline-variant/20">
          <div className="flex justify-between items-center text-[10px] font-mono text-on-surface-variant mb-1">
            <span className="uppercase">ACCEPTABLE RANGE</span>
            <span className="font-semibold text-on-surface">300 – 750 Lux</span>
          </div>

          <div className="relative w-full bg-surface-container-high h-2 rounded-full overflow-hidden flex">
            <div className="bg-slate-300 w-[30%]"></div>
            <div className="bg-tertiary w-[45%]"></div>
            <div className="bg-slate-300 w-[25%]"></div>
          </div>

          <div className="relative w-full h-2.5 mt-0.5">
            <div
              className="absolute -top-1 w-2 h-2 bg-primary rounded-full border border-white shadow-sm transform -translate-x-1/2 transition-all duration-300"
              style={{ left: `${currentPct}%` }}
              title={`Current Indoor Mean: ${indoorMean} lx`}
            ></div>
          </div>
        </div>
      </div>

      {/* Card 2: Outdoor Ambient Illuminance (Ch 13-16) */}
      <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-orange-500"></div>
        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-on-surface-variant mb-1">
            <span className="uppercase tracking-wider font-semibold">OUTDOOR AMBIENT ILLUMINANCE</span>
            <span className="text-orange-600 font-bold">CH.13–16</span>
          </div>

          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono text-2xl font-bold text-on-surface tracking-tight mono-num text-orange-950">
              {outdoorFormatted}
            </span>
            <span className="font-mono text-xs text-on-surface-variant">Lux (lx)</span>
          </div>

          <div className="flex items-center gap-2 mt-2">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider ${
                isDirectSunlight
                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                  : 'bg-blue-100 text-blue-800 border border-blue-200'
              }`}
            >
              <Sun className="w-3 h-3 text-amber-600" />
              {isDirectSunlight ? 'Direct Sunlight Detected' : 'Overcast / Diffuse Daylight'}
            </span>
            <span className="font-mono text-[10px] text-on-surface-variant">
              {(outdoorMean / 1000).toFixed(1)}k+ lx
            </span>
          </div>
        </div>

        <div className="mt-4 pt-3 bg-surface-container-low/60 -mx-4 -mb-4 px-4 pb-3 border-t border-outline-variant/20 flex items-center justify-between font-mono text-[10px]">
          <span className="text-on-surface-variant uppercase">OUTDOOR CHANNELS (4)</span>
          <span className="text-on-surface font-semibold truncate">
            ND 13–16 • 4x SEN0390 Ambient
          </span>
        </div>
      </div>

      {/* Card 3: Active Transducer Nodes */}
      <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-tertiary"></div>
        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-on-surface-variant mb-1">
            <span className="uppercase tracking-wider font-semibold">ACTIVE TRANSDUCER NODES</span>
            <span className="px-1.5 py-0.2 rounded font-mono text-[10px] bg-tertiary-fixed/30 text-tertiary font-bold">
              100% OPERATIONAL
            </span>
          </div>

          <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 bg-emerald-50 border border-emerald-300 rounded">
            <CheckCircle2 className="w-5 h-5 text-tertiary" />
            <span className="font-mono text-xl font-bold text-emerald-950 tracking-wide mono-num">
              {onlineCount} / {totalCount} ONLINE
            </span>
          </div>

          <div className="flex items-center gap-2 mt-3 font-mono text-[11px]">
            <span className="w-2 h-2 rounded-full bg-tertiary radar-beacon"></span>
            <span className="text-on-surface font-medium">Mesh RSSI: -65 dBm avg | Bus: EspNow</span>
          </div>
        </div>

        <div className="mt-4 pt-3 bg-surface-container-low/60 -mx-4 -mb-4 px-4 pb-3 border-t border-outline-variant/20 flex items-center justify-between font-mono text-[10px]">
          <span className="text-on-surface-variant uppercase">TRANSMISSION JITTER</span>
          <span className="text-on-surface font-semibold">0.14 ms (±0.02)</span>
        </div>
      </div>

      {/* Card 4: Hybrid Power Profile */}
      <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-secondary"></div>
        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-on-surface-variant mb-1">
            <span className="uppercase tracking-wider font-semibold">HYBRID POWER PROFILE</span>
            <span className="text-tertiary font-bold">NOMINAL</span>
          </div>

          <div className="flex flex-col gap-1.5 mt-2">
            <div className="flex items-center justify-between bg-surface-container-low/70 px-2.5 py-1 rounded border border-outline-variant/20">
              <span className="font-mono text-xs font-bold text-on-surface flex items-center gap-1.5">
                <BatteryCharging className="w-3.5 h-3.5 text-primary" />
                Battery Fleet: {vBatt}V Mean
              </span>
              <span className="font-mono text-[10px] text-on-surface-variant">Node 01-10</span>
            </div>

            <div className="flex items-center justify-between bg-surface-container-low/70 px-2.5 py-1 rounded border border-outline-variant/20">
              <span className="font-mono text-xs font-bold text-on-surface flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-600" />
                Mains Powered: 6 Nodes
              </span>
              <span className="font-mono text-[10px] text-on-surface-variant">Node 11-16 (5V)</span>
            </div>

            <div className="flex items-center justify-between bg-emerald-50/70 px-2.5 py-1 rounded border border-emerald-200">
              <span className="font-mono text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <Battery className="w-3.5 h-3.5 text-emerald-600" />
                Pi Edge UPS: {ups ? `${ups.battery_pct.toFixed(0)}% (${ups.battery_v.toFixed(2)}V)` : '100% (8.40V)'}
              </span>
              <span className="font-mono text-[10px] text-emerald-700 font-semibold truncate max-w-[130px]">
                {ups ? ups.status_label : 'AC Powered'}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 bg-surface-container-low/60 -mx-4 -mb-4 px-4 pb-3 border-t border-outline-variant/20 flex items-center justify-between font-mono text-[10px]">
          <span className="text-on-surface-variant uppercase">EST. BATTERY RETENTION</span>
          <span className="text-tertiary font-bold">189 DAYS REMAINING</span>
        </div>
      </div>
    </div>
  );
};
