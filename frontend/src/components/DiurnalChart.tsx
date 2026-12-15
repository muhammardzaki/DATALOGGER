import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import type { TelemetryPoint, NodeMeta } from '../types/telemetry';
import { NODES_LIST } from '../data/nodesData';
import { Download, SlidersHorizontal, Sun, Eye } from 'lucide-react';

interface DiurnalChartProps {
  data: TelemetryPoint[];
  timeRange: '1H' | '6H' | '24H';
  setTimeRange: (range: '1H' | '6H' | '24H') => void;
  onExportCsv?: () => void;
  nodesList?: NodeMeta[];
}

export const DiurnalChart: React.FC<DiurnalChartProps> = ({
  data,
  timeRange,
  setTimeRange,
  onExportCsv,
  nodesList = NODES_LIST,
}) => {
  // Default scale: Log10 as required in PRD
  const [scaleMode, setScaleMode] = useState<'log' | 'linear'>('log');

  // Channel visibility states for all 16 channels
  const [visibleChannels, setVisibleChannels] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    NODES_LIST.forEach((node) => {
      initial[node.id] = true;
    });
    return initial;
  });

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const latestPoint = data.length > 0 ? data[data.length - 1] : undefined;

  const toggleChannel = (id: string) => {
    setVisibleChannels((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleSelectAll = () => {
    const updated: Record<string, boolean> = {};
    nodesList.forEach((n) => {
      if (n.enabled !== false) updated[n.id] = true;
    });
    setVisibleChannels(updated);
  };

  const handleIndoorOnly = () => {
    const updated: Record<string, boolean> = {};
    nodesList.forEach((n) => {
      updated[n.id] = n.enabled !== false && (n.type === 'indoor' || n.type === 'ceiling');
    });
    setVisibleChannels(updated);
  };

  const handleOutdoorOnly = () => {
    const updated: Record<string, boolean> = {};
    nodesList.forEach((n) => {
      updated[n.id] = n.enabled !== false && n.type === 'outdoor';
    });
    setVisibleChannels(updated);
  };

  const handleDeselectAll = () => {
    const updated: Record<string, boolean> = {};
    NODES_LIST.forEach((n) => (updated[n.id] = false));
    setVisibleChannels(updated);
  };

  const chartData = useMemo(() => {
    return data.map((pt) => {
      let timeStr = (pt as any).formattedTime;
      if (!timeStr) {
        if (pt.timestamp && pt.timestamp.includes('T')) {
          timeStr = pt.timestamp.split('T')[1].substring(0, 5);
        } else {
          const d = new Date(pt.timestamp);
          timeStr = d.toLocaleTimeString('id-ID', {
            timeZone: 'Asia/Makassar',
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
          });
        }
      }

      const transformed: Record<string, any> = {
        ...pt,
        formattedTime: timeStr,
      };

      for (let i = 1; i <= 16; i++) {
        const key = `ND_${i.toString().padStart(2, '0')}`;
        const val = pt[key];
        if (val === null || val === undefined) {
          transformed[key] = null;
        } else {
          transformed[key] = Math.max(0, Number(val));
        }
      }

      return transformed;
    });
  }, [data]);

  const hasSolarNoon = useMemo(() => {
    return chartData.some((p) => p.formattedTime === '12:00');
  }, [chartData]);

  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;

    const currentPoint = payload[0]?.payload;
    if (!currentPoint) return null;

    return (
      <div className="bg-surface-container-lowest/98 backdrop-blur-md p-3.5 rounded shadow-xl border border-outline-variant/40 text-left z-50 max-w-[88vw] sm:max-w-2xl max-h-[55svh] overflow-y-auto font-mono">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-outline-variant/30 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-primary text-sm mono-num">
              T = {currentPoint.formattedTime} WITA
            </span>
            <span className="text-[10px] text-on-surface-variant">
              ({currentPoint.timestamp ? currentPoint.timestamp.substring(0, 10) : ''})
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <span className="px-1.5 py-0.5 rounded bg-tertiary-fixed/30 text-tertiary font-bold">
              16 CHANNELS STREAM
            </span>
            <span className="text-on-surface-variant font-medium">
              V_BATT: {Number(currentPoint.V_BATT_AVG || 3.82).toFixed(2)}V
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-1 text-[11px]">
          {/* Column 1: Indoor Node 01-07 */}
          <div className="flex flex-col gap-1 md:border-r md:border-outline-variant/20 md:pr-2">
            <div className="text-[10px] uppercase font-bold text-primary pb-0.5 border-b border-outline-variant/20 mb-0.5">
              Workstations & Labs (01-07)
            </div>
            {NODES_LIST.slice(0, 7).map((node) => {
              const val = Number(currentPoint[node.id] || 0);
              const isVisible = visibleChannels[node.id];
              return (
                <div
                  key={node.id}
                  className={`flex items-center justify-between gap-1 py-0.2 ${
                    !isVisible ? 'opacity-40' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: node.color }}
                    ></span>
                    <span className="text-on-surface-variant font-medium text-[10px]">
                      {node.id}:
                    </span>
                  </div>
                  <span className="font-bold text-on-surface mono-num">
                    {val.toFixed(1)} <span className="font-normal text-[9px] text-on-surface-variant">lx</span>
                  </span>
                </div>
              );
            })}
          </div>

          {/* Column 2: Indoor Node 08-10 & Ceiling 11-13 */}
          <div className="flex flex-col gap-1 md:border-r md:border-outline-variant/20 md:pr-2">
            <div className="text-[10px] uppercase font-bold text-teal-700 pb-0.5 border-b border-outline-variant/20 mb-0.5">
              Wells & Ceiling (08-13)
            </div>
            {NODES_LIST.slice(7, 13).map((node) => {
              const val = Number(currentPoint[node.id] || 0);
              const isVisible = visibleChannels[node.id];
              return (
                <div
                  key={node.id}
                  className={`flex items-center justify-between gap-1 py-0.2 ${
                    !isVisible ? 'opacity-40' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: node.color }}
                    ></span>
                    <span className="text-on-surface-variant font-medium text-[10px]">
                      {node.id}:
                    </span>
                  </div>
                  <span className="font-bold text-on-surface mono-num">
                    {val.toFixed(1)} <span className="font-normal text-[9px] text-on-surface-variant">lx</span>
                  </span>
                </div>
              );
            })}
          </div>

          {/* Column 3: Outdoor SEN0390 14-16 */}
          <div className="flex flex-col gap-1">
            <div className="text-[10px] uppercase font-bold text-orange-600 pb-0.5 border-b border-outline-variant/20 mb-0.5 flex items-center justify-between">
              <span>Outdoor Ambient (14-16)</span>
              <Sun className="w-3 h-3 text-orange-500" />
            </div>
            {NODES_LIST.slice(13, 16).map((node) => {
              const val = Number(currentPoint[node.id] || 0);
              const isVisible = visibleChannels[node.id];
              return (
                <div
                  key={node.id}
                  className={`flex items-center justify-between gap-1 py-1 px-1.5 bg-orange-50/60 rounded border border-orange-200/50 ${
                    !isVisible ? 'opacity-40' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: node.color }}
                    ></span>
                    <span className="text-orange-900 font-bold text-[10px]">
                      {node.id}
                    </span>
                  </div>
                  <span className="font-bold text-orange-950 mono-num text-xs">
                    {val.toLocaleString()} <span className="font-normal text-[9px] text-orange-700">lx</span>
                  </span>
                </div>
              );
            })}

            <div className="mt-auto pt-2 border-t border-outline-variant/20 flex items-center justify-between text-[10px] text-on-surface-variant">
              <span>CIE THRESHOLD:</span>
              <span className="font-bold text-red-600">300 lx</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-surface-container-lowest rounded shadow-sm border border-outline-variant/30 overflow-hidden mb-6">
      {/* Chart Header Bar */}
      <div className="p-4 bg-surface-container-lowest flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-outline-variant/20">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-primary"></span>
            <h2 className="font-sans text-base font-bold text-on-surface tracking-tight">
              Multi-Node Diurnal Lux Spectrum (16 Channels)
            </h2>
          </div>
          <p className="font-mono text-[11px] text-on-surface-variant uppercase tracking-wider mt-0.5">
            Calibrated Photopic V(λ) Response • 16 Simultaneous Continuous Data Streams • WITA Chrono Scale (UTC+8)
          </p>
        </div>

        {/* Controls: Scale switcher, Time Horizon, Export */}
        <div className="flex flex-wrap items-center gap-3">
          {/* CRITICAL PRD REQUIREMENT: Log10 vs Linear Scale Toggle */}
          <div className="flex items-center bg-surface-container-low border border-outline-variant/30 rounded p-0.5 font-mono text-[11px]">
            <button
              onClick={() => setScaleMode('log')}
              className={`px-3 py-1 rounded font-semibold transition-all flex items-center gap-1 ${
                scaleMode === 'log'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              title="Log10 scale allows simultaneous visualization of 100k lx outdoor sun and 500 lx indoor benches"
            >
              <span>Log10 Scale</span>
              <span className="text-[9px] bg-white/20 px-1 rounded ml-0.5">DEFAULT</span>
            </button>

            <button
              onClick={() => setScaleMode('linear')}
              className={`px-3 py-1 rounded font-semibold transition-all ${
                scaleMode === 'linear'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Linear (lx)
            </button>
          </div>

          {/* Time Horizon */}
          <div className="flex items-center bg-surface-container-low border border-outline-variant/30 rounded p-0.5 font-mono text-[11px]">
            {(['1H', '6H', '24H'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setTimeRange(r)}
                className={`px-2 py-1 rounded ${
                  timeRange === r
                    ? 'bg-surface-container-lowest text-primary font-bold shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {/* CSV Export Tool */}
          <button
            onClick={onExportCsv}
            className="bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 px-3 py-1 rounded text-on-surface font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-primary" />
            <span>CSV EXPORT</span>
          </button>
        </div>
      </div>

      {/* Main Chart Area */}
      <div className="p-2 sm:p-4 relative bg-surface-container-lowest">
        <div className="w-full h-[280px] sm:h-[360px] lg:h-[420px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 20, right: 16, left: 0, bottom: 16 }}
            >
              <CartesianGrid strokeDasharray="2 2" stroke="#E5EEFF" vertical={true} />

              <XAxis
                dataKey="formattedTime"
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                stroke="#C4C5D7"
                dy={8}
                interval="preserveStartEnd"
              />

              {scaleMode === 'log' ? (
                <YAxis
                  scale="symlog"
                  domain={[0, 150000]}
                  ticks={[0, 10, 50, 100, 300, 500, 1000, 5000, 20000, 80000, 150000]}
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  stroke="#C4C5D7"
                  tickFormatter={(val) => {
                    if (val >= 1000) return `${Math.round(val / 1000)}k lx`;
                    return `${val} lx`;
                  }}
                  allowDataOverflow={true}
                />
              ) : (
                <YAxis
                  scale="auto"
                  domain={[0, 150000]}
                  ticks={[0, 25000, 50000, 75000, 100000, 125000, 150000]}
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  stroke="#C4C5D7"
                  tickFormatter={(val) => (val >= 1000 ? `${val / 1000}k lx` : `${val} lx`)}
                  allowDataOverflow={true}
                />
              )}

              {/* Threshold Line: Red dashed horizontal line at 300 Lux labeled "CIE LOWER THRESHOLD" */}
              <ReferenceLine
                y={300}
                stroke="#DC2626"
                strokeDasharray="4 3"
                strokeWidth={1.5}
                label={{
                  value: 'CIE LOWER THRESHOLD (300 lx)',
                  fill: '#DC2626',
                  fontSize: 10,
                  fontFamily: 'JetBrains Mono',
                  fontWeight: 600,
                  position: 'insideBottomRight',
                }}
              />

              <ReferenceLine
                y={500}
                stroke="#059669"
                strokeDasharray="2 2"
                strokeWidth={1}
                label={{
                  value: 'TARGET NOMINAL (500 lx)',
                  fill: '#059669',
                  fontSize: 9,
                  fontFamily: 'JetBrains Mono',
                  position: 'insideTopLeft',
                }}
              />

              {/* Vertical dashed line labeled "[SOLAR NOON]" at 12:00 WITA */}
              {hasSolarNoon && (
                <ReferenceLine
                  x="12:00"
                  stroke="#1D4ED8"
                  strokeDasharray="3 3"
                  strokeWidth={1.5}
                  label={{
                    value: '[SOLAR NOON]',
                    fill: '#1D4ED8',
                    fontSize: 10,
                    fontFamily: 'JetBrains Mono',
                    fontWeight: 700,
                    position: 'top',
                  }}
                />
              )}

              <Tooltip content={<CustomTooltip />} />

              {nodesList.map((node) => {
                if (node.enabled === false) return null;
                if (!visibleChannels[node.id]) return null;

                const isHovered = hoveredNodeId === node.id;
                const isOutdoor = node.type === 'outdoor';
                const strokeWidth = isHovered ? 3.0 : isOutdoor ? 2.2 : 1.6;

                return (
                  <Line
                    key={node.id}
                    type="monotone"
                    dataKey={node.id}
                    name={node.name}
                    stroke={node.color}
                    strokeWidth={strokeWidth}
                    dot={false}
                    activeDot={{ r: 5, stroke: '#FFFFFF', strokeWidth: 1.5, fill: node.color }}
                    isAnimationActive={false}
                  />
                );
              })}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Interactive 16-Channel Legend / Toggles Bar (Bottom) */}
      <div className="bg-surface-container-low/60 p-4 border-t border-outline-variant/20">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 font-mono text-[11px] text-on-surface-variant uppercase">
            <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
            <span className="font-bold text-on-surface">16 CHANNELS SELECTOR (CLICK TO TOGGLE TRACE):</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <button
              onClick={handleSelectAll}
              className="text-primary hover:underline font-bold"
            >
              SELECT ALL
            </button>
            <span className="text-outline-variant">|</span>
            <button
              onClick={handleIndoorOnly}
              className="text-blue-700 hover:underline font-bold"
            >
              INDOOR ONLY (1-12)
            </button>
            <span className="text-outline-variant">|</span>
            <button
              onClick={handleOutdoorOnly}
              className="text-orange-600 hover:underline font-bold"
            >
              OUTDOOR ONLY (13-16)
            </button>
            <span className="text-outline-variant">|</span>
            <button
              onClick={handleDeselectAll}
              className="text-on-surface-variant hover:text-on-surface font-medium"
            >
              DESELECT ALL
            </button>
          </div>
        </div>

        {/* 16 Independent Toggleable Legend Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 xl:grid-cols-16 gap-1.5">
          {nodesList.map((node) => {
            const isEnabled = node.enabled !== false;
            const isVisible = isEnabled && visibleChannels[node.id];
            const rawVal =
              isEnabled && node.current_lux !== undefined
                ? node.current_lux
                : isEnabled && latestPoint
                ? Number(latestPoint[node.id] || 0)
                : 0;
            const formattedVal = !isEnabled
              ? '--'
              : rawVal >= 1000
              ? `${(rawVal / 1000).toFixed(1)}k`
              : rawVal < 100
              ? rawVal.toFixed(1)
              : Math.round(rawVal).toString();

            return (
              <button
                key={node.id}
                onClick={() => {
                  if (isEnabled) toggleChannel(node.id);
                }}
                disabled={!isEnabled}
                onMouseEnter={() => isEnabled && setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                className={`flex flex-col justify-between p-1.5 rounded border text-left transition-all font-mono select-none ${
                  !isEnabled
                    ? 'bg-slate-100/50 border-slate-200 opacity-40 cursor-not-allowed'
                    : isVisible
                    ? 'bg-surface-container-lowest border-outline-variant/40 shadow-xs hover:border-primary'
                    : 'bg-surface-container-low/40 border-outline-variant/20 opacity-50'
                }`}
                title={!isEnabled ? `${node.name} (Nonaktif)` : `${node.name} (${node.sensor}) - Click to toggle trace`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 truncate">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: isEnabled ? node.color : '#94a3b8' }}
                    ></span>
                    <span
                      className={`text-[10px] font-bold truncate ${
                        !isEnabled
                          ? 'text-slate-400 line-through'
                          : isVisible
                          ? 'text-on-surface'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      {node.id.replace('_', '-')}
                    </span>
                  </div>
                  {isVisible && <Eye className="w-2.5 h-2.5 text-primary" />}
                </div>

                <div className="mt-1 flex items-baseline justify-between text-[11px]">
                  <span className={`font-bold mono-num ${!isEnabled ? 'text-slate-400' : 'text-on-surface'}`}>
                    {formattedVal}
                  </span>
                  <span className="text-[9px] text-on-surface-variant">lx</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
