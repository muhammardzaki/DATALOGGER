import React, { useState, useEffect, useRef } from 'react';
import type { NodeMeta, TelemetryPoint } from '../types/telemetry';
import { NODES_LIST } from '../data/nodesData';
import {
  Battery,
  Zap,
  Radio,
  ChevronRight,
  X,
  Sliders,
  Sun,
  Send,
  CheckCircle2,
  RefreshCw,
  Power,
  PowerOff,
  Eye,
  EyeOff,
} from 'lucide-react';
import { sendDimmerCommand, toggleNodeEnabled, setDimmerLuxRange } from '../services/api';

const MAX_DIMMER_POWER = 100;

interface SensorMatrixProps {
  latestPoint?: TelemetryPoint;
  nodesList?: NodeMeta[];
  onCommandSuccess?: () => void;
  skippedNodesMap?: Record<string, number | null>;
}

function formatSkipDelay(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return 'NO DATA';
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}d`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m${rem}d` : `${m}m`;
}

export const SensorMatrix: React.FC<SensorMatrixProps> = ({
  latestPoint,
  nodesList = NODES_LIST,
  onCommandSuccess,
  skippedNodesMap,
}) => {
  const [filter, setFilter] = useState<
    'all' | 'indoor' | 'ceiling' | 'outdoor' | 'battery' | 'mains' | 'active' | 'disabled'
  >('all');
  const [hideDisabled, setHideDisabled] = useState(false);
  const [togglingNodeId, setTogglingNodeId] = useState<string | null>(null);
  const [inspectedNode, setInspectedNode] = useState<NodeMeta | null>(null);
  const [modalMode, setModalMode] = useState<0 | 1>(1);
  const [modalAutoMax, setModalAutoMax] = useState<80 | 100>(100);
  const [modalPower, setModalPower] = useState<number>(MAX_DIMMER_POWER);
  const [modalMinLux, setModalMinLux] = useState<string>('10.0');
  const [modalMaxLux, setModalMaxLux] = useState<string>('37.5');
  const [modalSavingLux, setModalSavingLux] = useState(false);
  const [modalSending, setModalSending] = useState(false);
  const [modalFeedback, setModalFeedback] = useState<string | null>(null);
  const inspectDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = inspectDialogRef.current;
    if (!dialog) return;
    if (inspectedNode && !dialog.open) {
      dialog.showModal();
    } else if (!inspectedNode && dialog.open) {
      dialog.close();
    }
  }, [inspectedNode]);

  // Light-dismiss fallback for browsers without native closedby="any" (e.g. Safari)
  useEffect(() => {
    const dialog = inspectDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const updateModalPower = (val: number) => {
    const parsed = Number.isNaN(val) ? 0 : Math.round(val);
    setModalPower(Math.max(0, Math.min(MAX_DIMMER_POWER, parsed)));
  };

  const handleOpenInspect = (node: NodeMeta) => {
    setInspectedNode(node);
    setModalFeedback(null);
    if (node.id === 'ND_11' || node.id === 'ND_12') {
      setModalMode(node.dimmer_mode === 'AUTO' ? 0 : 1);
      setModalAutoMax(node.dimmer_mode === 'AUTO' && node.manual_power === 80 ? 80 : 100);
      setModalMinLux(String(node.min_lux ?? (node.id === 'ND_11' ? 10.0 : 11.0)));
      setModalMaxLux(String(node.max_lux ?? (node.id === 'ND_11' ? 37.5 : 40.3)));
      const initPwr = node.manual_power ?? node.power_pct ?? MAX_DIMMER_POWER;
      updateModalPower(initPwr);
    }
  };

  const handleSaveModalLuxRange = async () => {
    if (!inspectedNode) return;
    const minVal = parseFloat(modalMinLux);
    const maxVal = parseFloat(modalMaxLux);
    if (Number.isNaN(minVal) || Number.isNaN(maxVal) || minVal < 0 || maxVal <= minVal) {
      setModalFeedback('Error: Min Lux harus >= 0 dan Max Lux > Min Lux');
      return;
    }
    setModalSavingLux(true);
    setModalFeedback(null);
    try {
      const res = await setDimmerLuxRange(inspectedNode.channelNum, minVal, maxVal);
      if (res.success) {
        setModalFeedback(`Kalibrasi Lux terkirim: ${res.command}`);
        setInspectedNode((prev) =>
          prev ? { ...prev, min_lux: minVal, max_lux: maxVal } : null
        );
        if (onCommandSuccess) onCommandSuccess();
      } else {
        setModalFeedback(`Error: ${res.error || 'Gagal menyimpan kalibrasi Lux'}`);
      }
    } catch (err: any) {
      setModalFeedback(`Error: ${err?.message || 'Gagal menyimpan kalibrasi Lux'}`);
    } finally {
      setModalSavingLux(false);
      setTimeout(() => setModalFeedback(null), 4000);
    }
  };

  const handleToggleNode = async (nodeId: string, currentEnabled: boolean) => {
    setTogglingNodeId(nodeId);
    try {
      const res = await toggleNodeEnabled(nodeId, !currentEnabled);
      if (res.success && onCommandSuccess) {
        onCommandSuccess();
      }
      if (inspectedNode && inspectedNode.id === nodeId) {
        setInspectedNode((prev) =>
          prev
            ? {
                ...prev,
                enabled: !currentEnabled,
                status: !currentEnabled ? 'ONLINE' : 'DISABLED',
              }
            : null
        );
      }
    } finally {
      setTogglingNodeId(null);
    }
  };

  const handleSendModalDimmer = async () => {
    if (!inspectedNode) return;
    setModalSending(true);
    setModalFeedback(null);
    const targetId = inspectedNode.channelNum; // 11 or 12
    const pwrToSend = modalMode === 0 ? modalAutoMax : modalPower;
    try {
      const res = await sendDimmerCommand(targetId, modalMode, pwrToSend);
      if (res.success) {
        setModalFeedback(`Perintah terkirim: ${res.command || `CMD,${targetId},${modalMode},${pwrToSend}`}`);
        if (onCommandSuccess) onCommandSuccess();
      } else {
        setModalFeedback(`Error: ${res.error || 'Gagal mengirim'}`);
      }
    } catch (err: any) {
      setModalFeedback(`Error: ${err?.message || 'Gagal mengirim'}`);
    } finally {
      setModalSending(false);
      setTimeout(() => setModalFeedback(null), 4000);
    }
  };

  const enabledCount = nodesList.filter((n) => n.enabled !== false).length;
  const disabledCount = nodesList.filter((n) => n.enabled === false).length;

  const filteredNodes = nodesList.filter((node) => {
    const isEnabled = node.enabled !== false;
    if (hideDisabled && !isEnabled) return false;
    if (filter === 'active') return isEnabled;
    if (filter === 'disabled') return !isEnabled;
    if (filter === 'indoor') return node.type === 'indoor';
    if (filter === 'ceiling') return node.type === 'ceiling';
    if (filter === 'outdoor') return node.type === 'outdoor';
    if (filter === 'battery') return node.power === 'battery';
    if (filter === 'mains') return node.power === 'mains';
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Matrix Header & Filter Chips */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 bg-primary"></span>
          <h2 className="font-sans text-base font-bold text-on-surface">
            Node Sensor Fleet Matrix (16 Units)
          </h2>
          <span className="font-mono text-[10px] bg-surface-container-high px-2 py-0.5 rounded text-on-surface-variant font-semibold">
            REAL-TIME TELEMETRY
          </span>
        </div>

        {/* Filter Chips & Controls */}
        <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 font-mono text-[11px]">
          <button
            onClick={() => setFilter('all')}
            className={`px-2.5 py-1 rounded font-semibold transition-colors ${
              filter === 'all'
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
            }`}
          >
            ALL (16)
          </button>
          <button
            onClick={() => setFilter('active')}
            className={`px-2.5 py-1 rounded font-semibold transition-colors ${
              filter === 'active'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
            }`}
          >
            AKTIF ({enabledCount})
          </button>
          {disabledCount > 0 && (
            <button
              onClick={() => setFilter('disabled')}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                filter === 'disabled'
                  ? 'bg-slate-700 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
              }`}
            >
              NONAKTIF ({disabledCount})
            </button>
          )}
          <button
            onClick={() => setFilter('indoor')}
            className={`px-2.5 py-1 rounded font-semibold transition-colors ${
              filter === 'indoor'
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
            }`}
          >
            INDOOR (10)
          </button>
          <button
            onClick={() => setFilter('ceiling')}
            className={`px-2.5 py-1 rounded font-semibold transition-colors ${
              filter === 'ceiling'
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
            }`}
          >
            CEILING (2)
          </button>
          <button
            onClick={() => setFilter('outdoor')}
            className={`px-2.5 py-1 rounded font-semibold transition-colors ${
              filter === 'outdoor'
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
            }`}
          >
            OUTDOOR (4)
          </button>

          {/* Toggle Hide Disabled */}
          {disabledCount > 0 && (
            <button
              onClick={() => setHideDisabled(!hideDisabled)}
              className={`ml-1 px-2 py-1 rounded font-semibold transition-all border flex items-center gap-1 ${
                hideDisabled
                  ? 'bg-slate-800 text-white border-slate-700'
                  : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface border-outline-variant/30'
              }`}
              title={hideDisabled ? 'Tampilkan semua node termasuk yang nonaktif' : 'Sembunyikan node yang berstatus nonaktif'}
            >
              {hideDisabled ? <EyeOff className="w-3 h-3 text-amber-400" /> : <Eye className="w-3 h-3 text-slate-500" />}
              <span>{hideDisabled ? 'Nonaktif Tersembunyi' : 'Sembunyikan Nonaktif'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 16-Node Responsive Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-8 gap-3">
        {filteredNodes.map((node) => {
          const isEnabled = node.enabled !== false;
          const isOnline = isEnabled && node.status === 'ONLINE' && !!node.last_seen;
          const rawLux = isOnline
            ? (node.current_lux !== undefined
                ? node.current_lux
                : latestPoint
                ? Number(latestPoint[node.id] || 0)
                : 0)
            : 0;
          const isOutdoor = node.type === 'outdoor';

          // Format value: if outdoor and >= 1000, show e.g. 85.0k; if under 1000, show exact decimal
          let luxDisplay = '0.0';
          if (isOnline) {
            if (isOutdoor) {
              luxDisplay = rawLux >= 1000 ? (rawLux / 1000).toFixed(1) + 'k' : rawLux.toFixed(1);
            } else {
              luxDisplay = rawLux < 100 ? rawLux.toFixed(2) : rawLux.toFixed(1);
            }
          }

          const isSkipped =
            isEnabled &&
            skippedNodesMap !== undefined &&
            Object.prototype.hasOwnProperty.call(skippedNodesMap, node.id);
          const skipAgeSec = isSkipped ? skippedNodesMap[node.id] : undefined;

          return (
            <div
              key={node.id}
              className={`rounded shadow-xs p-3 flex flex-col justify-between relative border transition-all font-mono ${
                !isEnabled
                  ? 'bg-slate-100/70 border-dashed border-slate-300 opacity-65'
                  : isSkipped
                  ? 'bg-rose-50/75 border-rose-400 ring-1 ring-rose-300 hover:border-rose-500'
                  : isOnline
                  ? 'bg-surface-container-lowest border-outline-variant/30 hover:border-primary/60'
                  : 'bg-surface-container-lowest border-outline-variant/20 opacity-85'
              }`}
              style={{
                borderTop: `3px solid ${
                  !isEnabled ? '#94a3b8' : isSkipped ? '#e11d48' : isOnline ? node.color : '#cbd5e1'
                }`,
              }}
            >
              <div>
                {/* Node ID & Status Beacon */}
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-xs font-bold tracking-tight ${!isEnabled ? 'line-through text-slate-400' : ''}`}
                    style={{ color: !isEnabled ? '#94a3b8' : isSkipped ? '#be123c' : isOnline ? node.color : '#64748b' }}
                  >
                    {node.id.replace('_', ' ')}
                  </span>
                  <div className="flex items-center gap-1 font-mono text-[9px]">
                    {!isEnabled ? (
                      <span className="text-slate-600 bg-slate-200 px-1 py-0.2 rounded font-bold border border-slate-300 flex items-center gap-0.5">
                        <PowerOff className="w-2.5 h-2.5" /> NONAKTIF
                      </span>
                    ) : isSkipped ? (
                      <span className="text-rose-800 bg-rose-100 px-1.5 py-0.2 rounded font-bold border border-rose-300 animate-pulse">
                        TERSKIP {formatSkipDelay(skipAgeSec)}
                      </span>
                    ) : isOnline && node.last_seen ? (
                      <span className="text-emerald-700 bg-emerald-50 px-1 py-0.2 rounded font-bold border border-emerald-200">
                        RX {node.last_seen}
                      </span>
                    ) : (
                      <span className="text-slate-500 bg-slate-100 px-1 py-0.2 rounded font-semibold border border-slate-200">
                        NO DATA
                      </span>
                    )}
                  </div>
                </div>

                {/* Sensor and Location Name */}
                <div
                  className={`text-[11px] font-medium truncate ${!isEnabled ? 'text-slate-400' : 'text-on-surface'}`}
                  title={node.name}
                >
                  {node.name}
                </div>

                <div className="flex items-center gap-1 mt-1 text-[9px]">
                  <span className="bg-surface-container px-1 py-0.2 rounded text-on-surface-variant font-semibold">
                    {node.sensor}
                  </span>
                  <span className="text-outline-variant">•</span>
                  <span className="text-on-surface-variant uppercase">{node.type}</span>
                  {node.calibration && (
                    <span
                      className="ml-auto bg-emerald-50 text-emerald-700 border border-emerald-200 px-1 py-0.2 rounded font-bold"
                      title={`Koreksi linear: y = ${node.calibration.slope}x ${node.calibration.intercept < 0 ? '-' : '+'} ${Math.abs(node.calibration.intercept)}`}
                    >
                      CAL
                    </span>
                  )}
                </div>

                {/* Lux Readout */}
                <div className="mt-2.5 flex items-baseline justify-between">
                  <div>
                    <span className={`text-lg font-bold mono-num ${!isEnabled ? 'text-slate-400' : isOnline ? 'text-on-surface' : 'text-slate-400'}`}>
                      {!isEnabled ? '--' : luxDisplay}
                    </span>
                    <span className="text-[10px] text-on-surface-variant ml-1">lx</span>
                    {isEnabled && isOnline && node.calibration && node.raw_lux !== undefined && (
                      <div className="text-[9px] text-slate-500 mono-num leading-tight mt-0.5">
                        Raw: {node.raw_lux.toFixed(1)} lx
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[9px] px-1 py-0.2 rounded font-semibold ${
                      !isEnabled
                        ? 'bg-slate-200 text-slate-600 border border-slate-300'
                        : !isOnline
                        ? 'bg-slate-100 text-slate-500 border border-slate-200'
                        : isOutdoor
                        ? 'bg-amber-100 text-amber-800'
                        : rawLux >= 300 && rawLux <= 750
                        ? 'bg-tertiary-fixed/30 text-tertiary'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {!isEnabled
                      ? 'Nonaktif'
                      : !isOnline
                      ? 'Unavailable'
                      : isOutdoor
                      ? 'Outdoor Sun'
                      : rawLux >= 300 && rawLux <= 750
                      ? 'Target 500lx'
                      : rawLux < 300
                      ? 'Low Lux'
                      : 'High Lux'}
                  </span>
                </div>
              </div>

              {/* Bottom Card Footer: Power & RSSI & Inspect Button */}
              <div className="mt-3 pt-2 border-t border-outline-variant/20 flex items-center justify-between text-[10px]">
                <div className="flex items-center gap-1">
                  {node.id === 'ND_11' || node.id === 'ND_12' ? (
                    <>
                      <Sliders className={`w-3 h-3 ${isOnline ? 'text-teal-600' : 'text-slate-400'}`} />
                      <span className={`font-semibold mono-num ${isOnline ? 'text-on-surface' : 'text-slate-400'}`}>
                        {isOnline ? `PWR ${node.power_pct ?? 20}%` : 'PWR --%'}
                      </span>
                      <span className={`text-[8px] px-1 py-0.2 rounded font-bold uppercase ${
                        node.dimmer_mode === 'MANUAL'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-teal-100 text-teal-800'
                      }`}>
                        {node.dimmer_mode === 'MANUAL'
                          ? 'MANUAL'
                          : `AUTO ${node.manual_power === 80 ? '80%' : '100%'}`}
                      </span>
                    </>
                  ) : node.power === 'battery' ? (
                    <>
                      <Battery className={`w-3 h-3 ${isOnline ? 'text-tertiary' : 'text-slate-400'}`} />
                      <span className={`font-semibold mono-num ${isOnline ? 'text-on-surface' : 'text-slate-400'}`}>
                        {isOnline && node.voltage > 0 ? `${node.voltage.toFixed(2)}V` : '0.00V'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Zap className={`w-3 h-3 ${isOnline ? 'text-amber-600' : 'text-slate-400'}`} />
                      <span className={`font-semibold mono-num ${isOnline ? 'text-on-surface' : 'text-slate-400'}`}>
                        {isOnline && node.voltage > 0 ? `${node.voltage.toFixed(2)}V` : 'Mains 5V'}
                      </span>
                    </>
                  )}
                </div>

                {!isEnabled ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleToggleNode(node.id, false)}
                      disabled={togglingNodeId === node.id}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded font-bold transition-all text-[9px] flex items-center gap-1 shadow-2xs"
                      title="Aktifkan node ini"
                    >
                      {togglingNodeId === node.id ? <RefreshCw className="w-2.5 h-2.5 animate-spin" /> : <Power className="w-2.5 h-2.5" />}
                      <span>AKTIFKAN</span>
                    </button>
                    <button
                      onClick={() => handleOpenInspect(node)}
                      className="text-on-surface-variant hover:text-primary transition-colors flex items-center font-bold tracking-wider"
                    >
                      <span>INSPECT</span>
                      <ChevronRight className="w-3 h-3 ml-0.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => handleOpenInspect(node)}
                    className="text-on-surface-variant hover:text-primary transition-colors flex items-center font-bold tracking-wider"
                  >
                    <span>{node.id === 'ND_11' || node.id === 'ND_12' ? 'KONTROL' : 'INSPECT'}</span>
                    <ChevronRight className="w-3 h-3 ml-0.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Node Inspection Modal (Native accessible top-layer dialog with pinned X header & scrollable body) */}
      <dialog
        ref={inspectDialogRef}
        aria-labelledby="inspect-dialog-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => setInspectedNode(null)}
        className="node-inspect-dialog flex-col w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] m-auto p-0 overflow-hidden bg-surface-container-lowest rounded-lg shadow-2xl border border-outline-variant/40 font-mono text-xs text-on-surface"
      >
        {inspectedNode && (
          <>
            {/* Pinned Header with always-visible X button */}
            <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-outline-variant/30 bg-surface-container-lowest">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: inspectedNode.color }}
                ></span>
                <h1 id="inspect-dialog-title" className="font-bold text-sm text-on-surface m-0 truncate">
                  {inspectedNode.id.replace('_', '-')} ({inspectedNode.name}) INSPECTION
                </h1>
              </div>
              <button
                type="button"
                aria-label="Tutup modal inspeksi"
                onClick={() => setInspectedNode(null)}
                className="shrink-0 text-on-surface-variant hover:text-on-surface p-1.5 rounded-md hover:bg-surface-container border border-outline-variant/30 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3">
              <div className="bg-surface-container-low/70 p-3 rounded border border-outline-variant/20 flex flex-col gap-1.5">
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Location:</span>
                  <span className="font-bold text-on-surface">{inspectedNode.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Sensor IC:</span>
                  <span className="font-bold text-primary">{inspectedNode.sensor}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Measurement Range:</span>
                  <span className="text-on-surface">{inspectedNode.rangeLux}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">I2C Address:</span>
                  <span className="text-on-surface font-semibold">{inspectedNode.i2cAddr}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface-container-low/70 p-2.5 rounded border border-outline-variant/20">
                  <div className="text-[10px] text-on-surface-variant uppercase">
                    {inspectedNode.id === 'ND_11' || inspectedNode.id === 'ND_12' ? 'DIMMER OUTPUT' : 'POWER BUS'}
                  </div>
                  <div className="font-bold text-sm mt-0.5 flex items-center gap-1">
                    {inspectedNode.id === 'ND_11' || inspectedNode.id === 'ND_12' ? (
                      <>
                        <Sliders className="w-3.5 h-3.5 text-teal-600" />
                        <span>{inspectedNode.power_pct ?? 20}% Power</span>
                      </>
                    ) : inspectedNode.power === 'battery' ? (
                      <>
                        <Battery className="w-3.5 h-3.5 text-tertiary" />
                        <span>{inspectedNode.voltage.toFixed(2)} V (LiFePO4)</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-3.5 h-3.5 text-amber-600" />
                        <span>{inspectedNode.voltage > 0 ? `${inspectedNode.voltage.toFixed(2)} V` : '5.00 V Mains'}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="bg-surface-container-low/70 p-2.5 rounded border border-outline-variant/20">
                  <div className="text-[10px] text-on-surface-variant uppercase">ESP-NOW RSSI</div>
                  <div className="font-bold text-sm mt-0.5 flex items-center gap-1 text-tertiary">
                    <Radio className="w-3.5 h-3.5" />
                    <span>{inspectedNode.rssi} dBm (Optimal)</span>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low/70 p-3 rounded border border-outline-variant/20 flex flex-col gap-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">ESP32 Hardware MAC:</span>
                  <span className="text-on-surface">{inspectedNode.mac}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Last Serial Rx:</span>
                  <span className="text-emerald-700 font-bold">{inspectedNode.last_seen ? `${inspectedNode.last_seen} WITA` : 'Belum ada data'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">
                    {inspectedNode.calibration ? 'Live Lux (Terkoreksi):' : 'Live Lux Reading:'}
                  </span>
                  <span className="font-bold text-primary">
                    {inspectedNode.current_lux !== undefined
                      ? `${inspectedNode.current_lux.toFixed(2)} lx`
                      : (latestPoint ? `${latestPoint[inspectedNode.id]} lx` : '--')}
                  </span>
                </div>
                {inspectedNode.calibration && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">Raw Lux (Sensor):</span>
                      <span className="text-slate-700 font-semibold">
                        {inspectedNode.raw_lux !== undefined ? `${inspectedNode.raw_lux.toFixed(2)} lx` : '--'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">Rumus Koreksi:</span>
                      <span className="text-emerald-700 font-semibold">
                        y = {inspectedNode.calibration.slope}x {inspectedNode.calibration.intercept < 0 ? '-' : '+'} {Math.abs(inspectedNode.calibration.intercept)}
                      </span>
                    </div>
                  </>
                )}
                {(inspectedNode.id === 'ND_11' || inspectedNode.id === 'ND_12') && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">Output AC Dimmer Power:</span>
                      <span className="font-bold text-teal-700">{inspectedNode.power_pct ?? 20}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">Rentang Auto Lux:</span>
                      <span className="font-bold text-amber-700">
                        {(inspectedNode.min_lux ?? (inspectedNode.id === 'ND_11' ? 10.0 : 11.0)).toFixed(1)} – {(inspectedNode.max_lux ?? (inspectedNode.id === 'ND_11' ? 37.5 : 40.3)).toFixed(1)} lx
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Node Operational Status & Enable/Disable Toggle */}
              <div className="bg-surface-container-low/70 p-3 rounded border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-xs text-on-surface flex items-center gap-1.5">
                    {inspectedNode.enabled !== false ? (
                      <span className="text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Node Aktif Digunakan
                      </span>
                    ) : (
                      <span className="text-slate-600 flex items-center gap-1">
                        <PowerOff className="w-3.5 h-3.5 text-slate-500" /> Node Dinonaktifkan (Tidak Dipakai)
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-on-surface-variant mt-0.5">
                    {inspectedNode.enabled !== false
                      ? 'Node ini aktif dan dimasukkan dalam kalkulasi telemetri fleet.'
                      : 'Node ini tidak dipakai. Dinonaktifkan dari grafik dan metrik fleet.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleNode(inspectedNode.id, inspectedNode.enabled !== false)}
                  disabled={togglingNodeId === inspectedNode.id}
                  className={`px-3 py-1.5 rounded font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 text-xs shrink-0 ${
                    inspectedNode.enabled !== false
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {togglingNodeId === inspectedNode.id ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : inspectedNode.enabled !== false ? (
                    <PowerOff className="w-3 h-3" />
                  ) : (
                    <Power className="w-3 h-3" />
                  )}
                  <span>{inspectedNode.enabled !== false ? 'NONAKTIFKAN NODE' : 'AKTIFKAN NODE'}</span>
                </button>
              </div>

              {/* Interactive Dimmer Power Control Panel for Node 11 & Node 12 */}
              {(inspectedNode.id === 'ND_11' || inspectedNode.id === 'ND_12') && (
                <div className="bg-slate-900 text-slate-100 p-3.5 rounded border border-slate-700 space-y-3 font-sans">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-white flex items-center gap-1.5 font-mono">
                      <Sliders className="w-3.5 h-3.5 text-teal-400" />
                      KONTROL DAYA LAMPU (CMD)
                    </span>
                    <span className="font-mono text-[10px] text-teal-300 bg-teal-950 px-1.5 py-0.5 rounded border border-teal-800">
                      CMD,{inspectedNode.channelNum},{modalMode},{modalMode === 0 ? modalAutoMax : modalPower}
                    </span>
                  </div>

                  {/* Mode Toggle */}
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <button
                      type="button"
                      onClick={() => setModalMode(0)}
                      className={`py-1.5 px-2 rounded font-bold border transition-all flex items-center justify-center gap-1.5 ${
                        modalMode === 0
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                          : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>AUTO (Sensor)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalMode(1)}
                      className={`py-1.5 px-2 rounded font-bold border transition-all flex items-center justify-center gap-1.5 ${
                        modalMode === 1
                          ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                          : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>MANUAL (Web)</span>
                    </button>
                  </div>

                  {/* AUTO Mode Max Power Range Selection (20-100% vs 20-80%) */}
                  {modalMode === 0 && (
                    <div className="bg-slate-950/70 border border-emerald-800/60 rounded p-2.5 space-y-1.5">
                      <div className="text-[10px] font-mono text-emerald-300 font-bold uppercase">
                        Batas Maksimal Mode Otomatis ({modalMinLux || '10.0'}–{modalMaxLux || '37.5'} lx):
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={() => setModalAutoMax(100)}
                          className={`py-1.5 px-2 rounded border font-bold transition-all ${
                            modalAutoMax === 100
                              ? 'bg-emerald-600 text-white border-emerald-400'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          Maks 100% (20–100%)
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalAutoMax(80)}
                          className={`py-1.5 px-2 rounded border font-bold transition-all ${
                            modalAutoMax === 80
                              ? 'bg-teal-600 text-white border-teal-400'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          Maks 80% (20–80%)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Power Slider & Direct Input */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <label htmlFor="modal-dimmer-power-slider" className="text-slate-400">
                        Input Daya Lampu (0 - {MAX_DIMMER_POWER}%):
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={MAX_DIMMER_POWER}
                          step={1}
                          aria-label="Nilai daya lampu modal dalam persen"
                          value={modalPower}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            updateModalPower(isNaN(v) ? 0 : v);
                          }}
                          className="w-14 bg-slate-950 border border-slate-700 px-2 py-0.5 rounded text-right text-teal-300 font-bold font-mono text-xs focus:outline-hidden focus:border-teal-400"
                        />
                        <span className="text-slate-400 font-mono">%</span>
                      </div>
                    </div>
                    <input
                      id="modal-dimmer-power-slider"
                      type="range"
                      min={0}
                      max={MAX_DIMMER_POWER}
                      step={1}
                      value={modalPower}
                      aria-valuetext={`${modalPower}%`}
                      onChange={(e) => updateModalPower(parseInt(e.target.value, 10))}
                      className="dimmer-slider dimmer-slider-dark"
                      style={
                        {
                          '--attr-min': 0,
                          '--attr-max': MAX_DIMMER_POWER,
                          '--control-value': modalPower,
                        } as React.CSSProperties
                      }
                    />
                    <div className="flex justify-between text-[9px] font-mono text-slate-500">
                      <span>0% (OFF)</span>
                      <span>25%</span>
                      <span>50%</span>
                      <span>75%</span>
                      <span>{MAX_DIMMER_POWER}% (MAX)</span>
                    </div>
                  </div>

                  {/* Quick presets */}
                  <div className="flex items-center gap-1 pt-1 overflow-x-auto font-mono text-[10px]">
                    {[
                      { label: '0%', val: 0 },
                      { label: '20%', val: 20 },
                      { label: '40%', val: 40 },
                      { label: '60%', val: 60 },
                      { label: '80%', val: 80 },
                      { label: '100% (MAX)', val: 100 },
                    ].map((p) => (
                      <button
                        key={p.val}
                        type="button"
                        onClick={() => updateModalPower(p.val)}
                        className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                          modalPower === p.val
                            ? 'bg-teal-500 text-slate-950 font-bold'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {/* Per-node Min/Max Lux Calibration (Mode 2) */}
                  <div className="bg-slate-950/70 border border-slate-700/80 rounded p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-amber-300 font-bold uppercase">
                        Kalibrasi Min / Max Lux (Mode 2)
                      </span>
                      <span className="text-slate-400">
                        SET_LUX,{inspectedNode.channelNum}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                      <div>
                        <label htmlFor="modal-min-lux" className="block text-[10px] text-slate-400 mb-0.5">
                          Min Lux (lx)
                        </label>
                        <input
                          id="modal-min-lux"
                          type="number"
                          step="0.1"
                          min="0"
                          value={modalMinLux}
                          onChange={(e) => setModalMinLux(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-amber-300 font-bold text-xs focus:outline-hidden focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label htmlFor="modal-max-lux" className="block text-[10px] text-slate-400 mb-0.5">
                          Max Lux (lx)
                        </label>
                        <input
                          id="modal-max-lux"
                          type="number"
                          step="0.1"
                          min="0"
                          value={modalMaxLux}
                          onChange={(e) => setModalMaxLux(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-amber-300 font-bold text-xs focus:outline-hidden focus:border-amber-400"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveModalLuxRange}
                      disabled={modalSavingLux}
                      className="w-full bg-amber-600 hover:bg-amber-500 active:scale-98 text-white py-1 rounded font-bold text-[11px] font-mono transition-all disabled:opacity-50"
                    >
                      {modalSavingLux ? 'MENYIMPAN MIN/MAX LUX...' : 'SIMPAN MIN/MAX LUX (MODE 2)'}
                    </button>
                  </div>

                  {modalFeedback && (
                    <div className="p-2 bg-emerald-950/80 border border-emerald-700/60 text-emerald-300 rounded text-[11px] font-mono flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{modalFeedback}</span>
                    </div>
                  )}

                  {/* Send button */}
                  <button
                    type="button"
                    onClick={handleSendModalDimmer}
                    disabled={modalSending}
                    className="w-full bg-teal-600 hover:bg-teal-500 active:scale-98 text-white py-1.5 rounded font-bold text-xs font-mono flex items-center justify-center gap-1.5 transition-all shadow-xs disabled:opacity-50"
                  >
                    {modalSending ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>MENGIRIM PERINTAH...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>KIRIM PERINTAH KE DIMMER</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Pinned Footer */}
            <div className="shrink-0 px-5 py-3 border-t border-outline-variant/20 bg-surface-container-lowest flex justify-end">
              <button
                type="button"
                onClick={() => setInspectedNode(null)}
                className="bg-primary hover:bg-primary-container text-white px-4 py-1.5 rounded font-bold cursor-pointer"
              >
                CLOSE
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
};
