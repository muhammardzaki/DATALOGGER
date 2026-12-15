import React, { useState, useEffect } from 'react';
import { Sliders, Sun, Zap, Send, CheckCircle2, AlertCircle, RefreshCw, Clock, Save } from 'lucide-react';
import type { NodeMeta } from '../types/telemetry';
import { sendDimmerCommand, fetchDimmerSamplingMode, setDimmerSamplingMode, fetchDimmerLuxRange, setDimmerLuxRange } from '../services/api';

interface CeilingDimmerControlProps {
  nodesList: NodeMeta[];
  onCommandSuccess?: () => void;
}

const MAX_DIMMER_POWER = 100;

const INTERVAL_OPTIONS = [
  { id: '1min', label: 'Per 1 Menit', desc: 'Ambil 1 data setiap menit' },
  { id: '5min', label: 'Per 5 Menit', desc: 'Ambil data per 5 menit' },
  { id: '10min', label: 'Per 10 Menit', desc: 'Ambil data per 10 menit' },
  { id: '15min', label: 'Per 15 Menit', desc: 'Ambil data per 15 menit' },
  { id: '30min', label: 'Per 30 Menit', desc: 'Ambil data per 30 menit' },
  { id: '1hour', label: 'Per 1 Jam', desc: 'Ambil 1 data per jam' },
  { id: 'realtime', label: 'Real-time', desc: 'Rekam semua data masuk' },
];

export const CeilingDimmerControl: React.FC<CeilingDimmerControlProps> = ({
  nodesList,
  onCommandSuccess,
}) => {
  const [targetId, setTargetId] = useState<0 | 11 | 12>(11);
  const [mode, setMode] = useState<0 | 1>(1); // 0 = AUTO, 1 = MANUAL
  const [autoMaxPower, setAutoMaxPower] = useState<80 | 100>(100); // Saat AUTO: 100 (20-100%) atau 80 (20-80%)
  const [power, setPower] = useState<number>(MAX_DIMMER_POWER);
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    command?: string;
  } | null>(null);

  // Masukan daya lampu mendukung rentang penuh 0% - 100%
  const handlePowerChange = (val: number) => {
    const parsed = Number.isNaN(val) ? 0 : Math.round(val);
    setPower(Math.max(0, Math.min(MAX_DIMMER_POWER, parsed)));
  };

  // Sampling Interval States
  const [samplingInterval, setSamplingInterval] = useState<string>('1hour');
  const [hourLimitEnabled, setHourLimitEnabled] = useState<boolean>(true);
  const [isSavingInterval, setIsSavingInterval] = useState(false);
  const [intervalFeedback, setIntervalFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [dimmerConfig, setDimmerConfig] = useState<Record<string, { interval: string; hour_limit_enabled: boolean; last_logged_time?: string }>>({});

  // Per-Node Min/Max Lux Calibration States (mode=2 SET_LUX)
  const [n11MinLux, setN11MinLux] = useState<string>('10.0');
  const [n11MaxLux, setN11MaxLux] = useState<string>('37.5');
  const [n12MinLux, setN12MinLux] = useState<string>('11.0');
  const [n12MaxLux, setN12MaxLux] = useState<string>('40.3');
  const [savingLuxTarget, setSavingLuxTarget] = useState<null | 11 | 12>(null);
  const [luxFeedback, setLuxFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    command?: string;
  } | null>(null);

  // Retrieve current live node metadata for Node 11 and Node 12
  const node11 = nodesList.find((n) => n.id === 'ND_11');
  const node12 = nodesList.find((n) => n.id === 'ND_12');

  // Load initial sampling mode & lux range calibration from server
  useEffect(() => {
    let isMounted = true;
    fetchDimmerSamplingMode().then((res) => {
      if (isMounted && res.config) {
        setDimmerConfig(res.config);
        const currentTargetKey = targetId === 12 ? 'ND_12' : 'ND_11';
        if (res.config[currentTargetKey]) {
          setSamplingInterval(res.config[currentTargetKey].interval || '1hour');
          setHourLimitEnabled(res.config[currentTargetKey].hour_limit_enabled ?? true);
        }
      }
    });
    fetchDimmerLuxRange().then((res) => {
      if (isMounted && res.config) {
        if (res.config.ND_11) {
          setN11MinLux(String(res.config.ND_11.min_lux));
          setN11MaxLux(String(res.config.ND_11.max_lux));
        }
        if (res.config.ND_12) {
          setN12MinLux(String(res.config.ND_12.min_lux));
          setN12MaxLux(String(res.config.ND_12.max_lux));
        }
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSaveLuxRange = async (tid: 11 | 12) => {
    const rawMin = tid === 11 ? n11MinLux : n12MinLux;
    const rawMax = tid === 11 ? n11MaxLux : n12MaxLux;
    const minVal = parseFloat(rawMin);
    const maxVal = parseFloat(rawMax);

    if (Number.isNaN(minVal) || Number.isNaN(maxVal) || minVal < 0 || maxVal <= minVal) {
      setLuxFeedback({
        type: 'error',
        message: `Node ${tid}: Min Lux harus >= 0 dan Max Lux harus lebih besar dari Min Lux.`,
      });
      return;
    }

    setSavingLuxTarget(tid);
    setLuxFeedback(null);
    try {
      const res = await setDimmerLuxRange(tid, minVal, maxVal);
      if (res.success) {
        setLuxFeedback({
          type: 'success',
          message: res.message || `Kalibrasi Lux Node ${tid} disimpan dan dikirim ke ESP32!`,
          command: res.command,
        });
        if (res.config?.ND_11) {
          setN11MinLux(String(res.config.ND_11.min_lux));
          setN11MaxLux(String(res.config.ND_11.max_lux));
        }
        if (res.config?.ND_12) {
          setN12MinLux(String(res.config.ND_12.min_lux));
          setN12MaxLux(String(res.config.ND_12.max_lux));
        }
        if (onCommandSuccess) onCommandSuccess();
      } else {
        setLuxFeedback({
          type: 'error',
          message: res.error || `Gagal menyimpan kalibrasi Lux Node ${tid}.`,
        });
      }
    } catch (err: any) {
      setLuxFeedback({
        type: 'error',
        message: err?.message || 'Koneksi ke backend gateway gagal.',
      });
    } finally {
      setSavingLuxTarget(null);
      setTimeout(() => {
        setLuxFeedback((prev) => (prev?.type === 'success' ? null : prev));
      }, 5000);
    }
  };

  // Update sampling interval form when target changes
  const handleSelectTarget = (newTarget: 0 | 11 | 12) => {
    setTargetId(newTarget);
    const key = newTarget === 12 ? 'ND_12' : 'ND_11';
    if (dimmerConfig[key]) {
      setSamplingInterval(dimmerConfig[key].interval || '1hour');
      setHourLimitEnabled(dimmerConfig[key].hour_limit_enabled ?? true);
    }
  };

  const handleSend = async () => {
    setIsSending(true);
    setFeedback(null);
    const cmdPower = mode === 0 ? autoMaxPower : power;
    try {
      const res = await sendDimmerCommand(targetId, mode, cmdPower);
      if (res.success) {
        setFeedback({
          type: 'success',
          message: `Perintah berhasil dikirim ke Master ESP32 via ESP-NOW!`,
          command: res.command || `CMD,${targetId},${mode},${cmdPower}`,
        });
        if (onCommandSuccess) onCommandSuccess();
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Gagal mengirim perintah ke Master ESP32.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Koneksi ke backend gateway terputus.',
      });
    } finally {
      setIsSending(false);
      setTimeout(() => {
        setFeedback((prev) => (prev?.type === 'success' ? null : prev));
      }, 5000);
    }
  };

  const handleSaveInterval = async () => {
    setIsSavingInterval(true);
    setIntervalFeedback(null);
    try {
      const res = await setDimmerSamplingMode(targetId, samplingInterval, hourLimitEnabled);
      if (res.success) {
        setIntervalFeedback({
          type: 'success',
          message: res.message || `Mode pengambilan waktu berhasil disimpan!`,
        });
        if (res.config) {
          setDimmerConfig(res.config);
        }
        if (onCommandSuccess) onCommandSuccess();
      } else {
        setIntervalFeedback({
          type: 'error',
          message: res.error || 'Gagal menyimpan mode pengambilan waktu.',
        });
      }
    } catch (err: any) {
      setIntervalFeedback({
        type: 'error',
        message: err?.message || 'Koneksi ke backend gateway gagal.',
      });
    } finally {
      setIsSavingInterval(false);
      setTimeout(() => {
        setIntervalFeedback((prev) => (prev?.type === 'success' ? null : prev));
      }, 5000);
    }
  };

  const effectiveCommandPower = mode === 0 ? autoMaxPower : power;
  const commandPreview = `CMD,${targetId},${mode},${effectiveCommandPower}`;

  return (
    <div className="bg-surface-container-lowest rounded-lg shadow-sm border border-outline-variant/30 overflow-hidden font-sans">
      {/* Header Bar */}
      <div className="bg-slate-900 text-white px-3.5 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-md bg-teal-500/20 text-teal-300 border border-teal-500/30 shrink-0">
            <Sliders className="w-5 h-5 text-teal-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-sm tracking-tight text-white flex flex-wrap items-center gap-2">
              <span>Kontrol Daya Lampu Dimmer Plafon (Node 11 & Node 12)</span>
              <span className="font-mono text-[10px] bg-teal-950 text-teal-300 border border-teal-700/60 px-2 py-0.5 rounded font-semibold">
                ESP-NOW BROADCAST
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Atur persentase daya dimmer AC lampu plafon secara real-time dari website ke ESP32 Master.
            </p>
          </div>
        </div>

        {/* Command string preview badge */}
        <div className="font-mono text-[11px] bg-slate-950 px-3 py-1.5 rounded border border-slate-800 text-emerald-400 flex items-center gap-2 self-start sm:self-auto">
          <span className="text-slate-500">Payload:</span>
          <span className="font-bold">{commandPreview}</span>
        </div>
      </div>

      <div className="p-3.5 sm:p-5 space-y-5">
        {/* Step 1: Select Target Dimmer Node */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-2 font-mono uppercase tracking-wider">
            1. Pilih Target Dimmer
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Target Node 11 */}
            <button
              type="button"
              onClick={() => {
                handleSelectTarget(11);
                if (node11?.power_pct !== undefined) handlePowerChange(node11.power_pct);
                if (node11?.dimmer_mode === 'AUTO') {
                  setMode(0);
                  setAutoMaxPower(node11.manual_power === 80 ? 80 : 100);
                } else if (node11?.dimmer_mode === 'MANUAL') {
                  setMode(1);
                }
              }}
              className={`p-3 rounded-lg border text-left transition-all relative ${
                targetId === 11
                  ? 'border-teal-600 bg-teal-50/60 ring-2 ring-teal-500/20 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-xs text-slate-900">Node 11 (Ceiling Zone Back)</span>
                <div className="flex items-center gap-1.5">
                  <span className={`font-mono text-[9px] font-bold px-1.5 py-0.2 rounded ${
                    node11?.dimmer_mode === 'MANUAL'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {node11?.dimmer_mode === 'MANUAL'
                      ? 'MANUAL'
                      : `AUTO 20-${node11?.manual_power === 80 ? 80 : 100}%`}
                  </span>
                  <span className={`w-2 h-2 rounded-full ${node11?.status === 'ONLINE' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                </div>
              </div>
              <div className="mt-2 flex items-baseline justify-between font-mono text-[11px]">
                <span className="text-slate-500">
                  Lux: <strong className="text-slate-800">{node11?.current_lux?.toFixed(1) ?? '0.0'} lx</strong>
                </span>
                <span className="text-teal-700 font-bold bg-teal-100/70 px-1.5 py-0.5 rounded">
                  PWR {node11?.power_pct ?? 20}%
                </span>
              </div>
              <div className="mt-1.5 pt-1.5 border-t border-slate-200/60 flex items-center justify-between font-mono text-[10px] text-slate-500">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-teal-600" />
                  Interval:
                </span>
                <span className="font-bold text-teal-700 bg-teal-50 px-1 rounded border border-teal-200/60">
                  {INTERVAL_OPTIONS.find((o) => o.id === (dimmerConfig['ND_11']?.interval || '1hour'))?.label || 'Per 1 Jam'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-500">
                <span>Range Auto Lux:</span>
                <span className="font-bold text-slate-700">
                  {(node11?.min_lux ?? Number(n11MinLux)).toFixed(1)} – {(node11?.max_lux ?? Number(n11MaxLux)).toFixed(1)} lx
                </span>
              </div>
            </button>

            {/* Target Node 12 */}
            <button
              type="button"
              onClick={() => {
                handleSelectTarget(12);
                if (node12?.power_pct !== undefined) handlePowerChange(node12.power_pct);
                if (node12?.dimmer_mode === 'AUTO') {
                  setMode(0);
                  setAutoMaxPower(node12.manual_power === 80 ? 80 : 100);
                } else if (node12?.dimmer_mode === 'MANUAL') {
                  setMode(1);
                }
              }}
              className={`p-3 rounded-lg border text-left transition-all relative ${
                targetId === 12
                  ? 'border-teal-600 bg-teal-50/60 ring-2 ring-teal-500/20 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-xs text-slate-900">Node 12 (Ceiling Zone Front)</span>
                <div className="flex items-center gap-1.5">
                  <span className={`font-mono text-[9px] font-bold px-1.5 py-0.2 rounded ${
                    node12?.dimmer_mode === 'MANUAL'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {node12?.dimmer_mode === 'MANUAL'
                      ? 'MANUAL'
                      : `AUTO 20-${node12?.manual_power === 80 ? 80 : 100}%`}
                  </span>
                  <span className={`w-2 h-2 rounded-full ${node12?.status === 'ONLINE' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                </div>
              </div>
              <div className="mt-2 flex items-baseline justify-between font-mono text-[11px]">
                <span className="text-slate-500">
                  Lux: <strong className="text-slate-800">{node12?.current_lux?.toFixed(1) ?? '0.0'} lx</strong>
                </span>
                <span className="text-teal-700 font-bold bg-teal-100/70 px-1.5 py-0.5 rounded">
                  PWR {node12?.power_pct ?? 20}%
                </span>
              </div>
              <div className="mt-1.5 pt-1.5 border-t border-slate-200/60 flex items-center justify-between font-mono text-[10px] text-slate-500">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-teal-600" />
                  Interval:
                </span>
                <span className="font-bold text-teal-700 bg-teal-50 px-1 rounded border border-teal-200/60">
                  {INTERVAL_OPTIONS.find((o) => o.id === (dimmerConfig['ND_12']?.interval || '1hour'))?.label || 'Per 1 Jam'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-500">
                <span>Range Auto Lux:</span>
                <span className="font-bold text-slate-700">
                  {(node12?.min_lux ?? Number(n12MinLux)).toFixed(1)} – {(node12?.max_lux ?? Number(n12MaxLux)).toFixed(1)} lx
                </span>
              </div>
            </button>

            {/* Target All (Both) */}
            <button
              type="button"
              onClick={() => handleSelectTarget(0)}
              className={`p-3 rounded-lg border text-left transition-all relative ${
                targetId === 0
                  ? 'border-teal-600 bg-teal-50/60 ring-2 ring-teal-500/20 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-xs text-slate-900">Semua Dimmer (Keduanya)</span>
                <span className="font-mono text-[10px] text-teal-700 bg-teal-100 px-1 rounded font-bold">ID: 0</span>
              </div>
              <div className="mt-2 text-[11px] text-slate-500">
                Kirim perintah & konfigurasi ke Node 11 dan Node 12 sekaligus
              </div>
            </button>
          </div>
        </div>

        {/* Step 2: Choose Mode (AUTO vs MANUAL) */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-2 font-mono uppercase tracking-wider">
            2. Mode Operasi Dimmer
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Auto Mode Button */}
            <button
              type="button"
              onClick={() => setMode(0)}
              className={`p-3.5 rounded-lg border text-left flex items-start gap-3 transition-all ${
                mode === 0
                  ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className={`p-2 rounded-md ${mode === 0 ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                <Sun className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs text-slate-900">MODE OTOMATIS (SENSOR)</span>
                  <span className="font-mono text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">
                    MODE 0
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  Dimmer otomatis menyesuaikan daya berdasar sensor VEML7700 (
                  {targetId === 11
                    ? `${n11MinLux} lx → Maks ${autoMaxPower}%, ${n11MaxLux} lx → 20%`
                    : targetId === 12
                    ? `${n12MinLux} lx → Maks ${autoMaxPower}%, ${n12MaxLux} lx → 20%`
                    : `Node 11: ${n11MinLux}–${n11MaxLux} lx | Node 12: ${n12MinLux}–${n12MaxLux} lx`}
                  ).
                </p>
              </div>
            </button>

            {/* Manual Mode Button */}
            <button
              type="button"
              onClick={() => setMode(1)}
              className={`p-3.5 rounded-lg border text-left flex items-start gap-3 transition-all ${
                mode === 1
                  ? 'border-amber-600 bg-amber-50/70 ring-2 ring-amber-500/20 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className={`p-2 rounded-md ${mode === 1 ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs text-slate-900">MODE MANUAL (INPUT WEB)</span>
                  <span className="font-mono text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-bold">
                    MODE 1
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  Daya lampu dikunci sesuai nilai input di bawah ini (0% - {MAX_DIMMER_POWER}%) dan tidak berubah mengikuti sensor.
                </p>
              </div>
            </button>
          </div>

          {/* Sub-selection for AUTO Mode Max Power (100% vs 80%) */}
          <div className={`mt-3 p-3.5 rounded-lg border transition-all ${
            mode === 0
              ? 'bg-emerald-50/60 border-emerald-300'
              : 'bg-slate-50/60 border-slate-200 opacity-75'
          }`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
              <div>
                <span className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider">
                  Pilih Batas Maksimal Lampu Mode Otomatis (AUTO Range)
                </span>
                <p className="text-[11px] text-slate-500">
                  Sesuai firmware Dimmer ESP32: pilih batas atas 100% (20–100%) atau 80% (20–80%).
                </p>
              </div>
              <span className="font-mono text-[10px] bg-white px-2 py-0.5 rounded border border-emerald-200 text-emerald-800 font-bold self-start sm:self-auto">
                MIN_POWER: 20% | MAX: {autoMaxPower}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode(0);
                  setAutoMaxPower(100);
                }}
                className={`p-3 rounded-lg border text-left transition-all flex items-center justify-between gap-2 ${
                  mode === 0 && autoMaxPower === 100
                    ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/25 shadow-xs'
                    : 'border-slate-200 bg-white/80 hover:border-emerald-300'
                }`}
              >
                <div>
                  <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <span>Otomatis Maksimal 100%</span>
                    <span className="font-mono text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded">
                      20% – 100%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Saat gelap (Min Lux) daya naik hingga 100% • terang (Max Lux) turun ke 20%.
                  </p>
                </div>
                <span className="font-mono text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shrink-0">
                  CMD,...,0,100
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode(0);
                  setAutoMaxPower(80);
                }}
                className={`p-3 rounded-lg border text-left transition-all flex items-center justify-between gap-2 ${
                  mode === 0 && autoMaxPower === 80
                    ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/25 shadow-xs'
                    : 'border-slate-200 bg-white/80 hover:border-emerald-300'
                }`}
              >
                <div>
                  <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <span>Otomatis Maksimal 80%</span>
                    <span className="font-mono text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded">
                      20% – 80%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Saat gelap (Min Lux) daya dibatasi maksimal 80% • terang (Max Lux) turun ke 20%.
                  </p>
                </div>
                <span className="font-mono text-[10px] font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded shrink-0">
                  CMD,...,0,80
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Step 3: Power Slider & Presets (Always accessible, highlighted when Manual) */}
        <div className={`p-4 rounded-lg border transition-all ${mode === 1 ? 'bg-slate-50/80 border-slate-300' : 'bg-slate-50/40 border-slate-200 opacity-80'}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div>
              <label
                htmlFor="ceiling-dimmer-power-slider"
                className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider"
              >
                3. Input Nilai Daya Lampu (Manual Power 0 - {MAX_DIMMER_POWER}%)
              </label>
              <p className="text-[11px] text-slate-500">
                {mode === 1
                  ? `Pilih persentase daya yang akan dikirim ke AC Dimmer (maksimal ${MAX_DIMMER_POWER}%).`
                  : 'Nilai ini akan dikirim jika beralih ke Mode Manual.'}
              </p>
            </div>

            {/* Direct Number Input Box */}
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="text-xs text-slate-500 font-mono">Daya:</span>
              <div className="flex items-center bg-white border border-slate-300 rounded overflow-hidden focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500">
                <input
                  type="number"
                  min={0}
                  max={MAX_DIMMER_POWER}
                  step={1}
                  aria-label="Nilai daya lampu manual dalam persen"
                  value={power}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val)) {
                      handlePowerChange(val);
                    } else {
                      setPower(0);
                    }
                  }}
                  className="w-14 bg-transparent px-2 py-1 text-right font-mono font-bold text-sm text-slate-900 focus:outline-hidden"
                />
                <span className="px-2 py-1 bg-slate-100 border-l border-slate-200 text-xs text-slate-600 font-mono font-semibold select-none">
                  %
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Native Range Slider */}
          <div className="space-y-1 py-1">
            <input
              id="ceiling-dimmer-power-slider"
              type="range"
              min={0}
              max={MAX_DIMMER_POWER}
              step={1}
              value={power}
              aria-valuetext={`${power}%`}
              onChange={(e) => handlePowerChange(parseInt(e.target.value, 10))}
              className="dimmer-slider"
              style={
                {
                  '--attr-min': 0,
                  '--attr-max': MAX_DIMMER_POWER,
                  '--control-value': power,
                } as React.CSSProperties
              }
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>0% (Mati)</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span>{MAX_DIMMER_POWER}% (Maksimal)</span>
            </div>
          </div>

          {/* Quick Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-slate-200/80">
            <span className="text-[11px] font-mono text-slate-500 mr-1">Preset:</span>
            {[
              { label: '0% (OFF)', val: 0 },
              { label: '20% (Min Auto)', val: 20 },
              { label: '40%', val: 40 },
              { label: '60%', val: 60 },
              { label: '80%', val: 80 },
              { label: '100% (MAX)', val: 100 },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                onClick={() => handlePowerChange(p.val)}
                className={`px-2.5 py-1 rounded text-xs font-mono font-semibold transition-colors ${
                  power === p.val
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
            <div className="w-full text-[10px] text-teal-700 font-mono mt-1">
              * Rentang masukan daya lampu diatur penuh dari 0% hingga {MAX_DIMMER_POWER}%.
            </div>
          </div>
        </div>

        {/* Step 3B: Kalibrasi Min & Max Lux Masing-Masing Node (Node 11 & Node 12) */}
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-amber-100 text-amber-800">
                <Sun className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider flex items-center gap-2">
                  Kalibrasi Min &amp; Max Lux Mode Otomatis (Masing-Masing Node)
                  <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.2 rounded">
                    MODE 2 (SET_LUX)
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Atur batas bawah lux (gelap &rarr; daya maksimal) dan batas atas lux (terang &rarr; 20%) secara terpisah untuk Node 11 dan Node 12.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Node 11 Calibration Card */}
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono font-bold text-xs text-slate-900">Node 11 (Ceiling Zone Back)</div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    Aktif: {Number(n11MinLux || 0).toFixed(2)} – {Number(n11MaxLux || 0).toFixed(2)} lx
                  </div>
                </div>
                <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200 break-all">
                  SET_LUX,11,{Number(n11MinLux || 0).toFixed(2)},{Number(n11MaxLux || 0).toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="n11-min-lux" className="block text-[10px] font-mono font-bold text-slate-600 mb-1">
                    Min Lux (Gelap)
                  </label>
                  <div className="flex items-center border border-slate-300 rounded bg-slate-50 overflow-hidden focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500">
                    <input
                      id="n11-min-lux"
                      type="number"
                      step="0.1"
                      min="0"
                      value={n11MinLux}
                      onChange={(e) => setN11MinLux(e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 text-xs font-mono font-bold text-slate-900 focus:outline-hidden"
                    />
                    <span className="px-2 py-1.5 text-[10px] font-mono text-slate-500 bg-slate-100 border-l border-slate-200">
                      lx
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="n11-max-lux" className="block text-[10px] font-mono font-bold text-slate-600 mb-1">
                    Max Lux (Terang)
                  </label>
                  <div className="flex items-center border border-slate-300 rounded bg-slate-50 overflow-hidden focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500">
                    <input
                      id="n11-max-lux"
                      type="number"
                      step="0.1"
                      min="0"
                      value={n11MaxLux}
                      onChange={(e) => setN11MaxLux(e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 text-xs font-mono font-bold text-slate-900 focus:outline-hidden"
                    />
                    <span className="px-2 py-1.5 text-[10px] font-mono text-slate-500 bg-slate-100 border-l border-slate-200">
                      lx
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSaveLuxRange(11)}
                disabled={savingLuxTarget !== null}
                className="w-full bg-slate-800 hover:bg-slate-900 active:scale-98 disabled:opacity-50 text-white font-bold py-1.5 px-3 rounded text-xs font-mono flex items-center justify-center gap-1.5 transition-all"
              >
                {savingLuxTarget === 11 ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>MENGIRIM NODE 11...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5 text-amber-400" />
                    <span>SIMPAN &amp; KIRIM NODE 11</span>
                  </>
                )}
              </button>
            </div>

            {/* Node 12 Calibration Card */}
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono font-bold text-xs text-slate-900">Node 12 (Ceiling Zone Front)</div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    Aktif: {Number(n12MinLux || 0).toFixed(2)} – {Number(n12MaxLux || 0).toFixed(2)} lx
                  </div>
                </div>
                <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200 break-all">
                  SET_LUX,12,{Number(n12MinLux || 0).toFixed(2)},{Number(n12MaxLux || 0).toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="n12-min-lux" className="block text-[10px] font-mono font-bold text-slate-600 mb-1">
                    Min Lux (Gelap)
                  </label>
                  <div className="flex items-center border border-slate-300 rounded bg-slate-50 overflow-hidden focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500">
                    <input
                      id="n12-min-lux"
                      type="number"
                      step="0.1"
                      min="0"
                      value={n12MinLux}
                      onChange={(e) => setN12MinLux(e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 text-xs font-mono font-bold text-slate-900 focus:outline-hidden"
                    />
                    <span className="px-2 py-1.5 text-[10px] font-mono text-slate-500 bg-slate-100 border-l border-slate-200">
                      lx
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="n12-max-lux" className="block text-[10px] font-mono font-bold text-slate-600 mb-1">
                    Max Lux (Terang)
                  </label>
                  <div className="flex items-center border border-slate-300 rounded bg-slate-50 overflow-hidden focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500">
                    <input
                      id="n12-max-lux"
                      type="number"
                      step="0.1"
                      min="0"
                      value={n12MaxLux}
                      onChange={(e) => setN12MaxLux(e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 text-xs font-mono font-bold text-slate-900 focus:outline-hidden"
                    />
                    <span className="px-2 py-1.5 text-[10px] font-mono text-slate-500 bg-slate-100 border-l border-slate-200">
                      lx
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSaveLuxRange(12)}
                disabled={savingLuxTarget !== null}
                className="w-full bg-slate-800 hover:bg-slate-900 active:scale-98 disabled:opacity-50 text-white font-bold py-1.5 px-3 rounded text-xs font-mono flex items-center justify-center gap-1.5 transition-all"
              >
                {savingLuxTarget === 12 ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>MENGIRIM NODE 12...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5 text-amber-400" />
                    <span>SIMPAN &amp; KIRIM NODE 12</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {luxFeedback && (
            <div
              className={`p-2.5 rounded-md border flex items-center justify-between gap-2 text-xs ${
                luxFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {luxFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span className="font-medium">{luxFeedback.message}</span>
              </div>
              {luxFeedback.command && (
                <code className="font-mono text-[10px] bg-emerald-100 px-1.5 py-0.5 rounded">
                  {luxFeedback.command}
                </code>
              )}
            </div>
          )}
        </div>

        {/* Step 4: Mode & Interval Pengambilan Waktu (Sampling Interval) */}
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-teal-100 text-teal-800">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider flex flex-wrap items-center gap-2">
                  4. Mode & Interval Pengambilan Waktu
                  <span className="text-[10px] bg-teal-100 text-teal-800 font-bold px-1.5 py-0.2 rounded">
                    NODE 11 & 12
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Tentukan jeda waktu pencatatan data ke database & log CSV (misal: per menit, per 10 menit, per jam).
                </p>
              </div>
            </div>

            {/* Target indicator */}
            <div className="text-[11px] font-mono text-slate-600 bg-white px-2.5 py-1 rounded border border-slate-200 self-start sm:self-auto">
              Konfigurasi untuk:{' '}
              <strong className="text-teal-700">
                {targetId === 0 ? 'Semua Dimmer (11 & 12)' : `Node ${targetId}`}
              </strong>
            </div>
          </div>

          {/* Interval options grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {INTERVAL_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSamplingInterval(opt.id)}
                className={`p-2.5 rounded-lg border text-left transition-all relative flex flex-col justify-between ${
                  samplingInterval === opt.id
                    ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-500/20 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-mono text-xs font-bold ${samplingInterval === opt.id ? 'text-teal-900' : 'text-slate-800'}`}>
                    {opt.label}
                  </span>
                  {samplingInterval === opt.id && (
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-600" />
                  )}
                </div>
                <span className="text-[10px] text-slate-400 mt-1 leading-tight">
                  {opt.desc}
                </span>
              </button>
            ))}
          </div>

          {/* Operational Hours Restriction Checkbox */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-200/80">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hourLimitEnabled}
                onChange={(e) => setHourLimitEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-teal-600 border-slate-300 focus:ring-teal-500 accent-teal-600"
              />
              <span className="text-xs text-slate-700 font-medium">
                Batasi pencatatan hanya pada jam <strong>08:00 - 17:00 WITA</strong> (Data di luar jam ini diabaikan)
              </span>
            </label>

            {/* Save Interval Button */}
            <button
              type="button"
              onClick={handleSaveInterval}
              disabled={isSavingInterval}
              className="w-full sm:w-auto touch-target bg-slate-800 hover:bg-slate-900 active:scale-98 disabled:opacity-50 text-white font-bold px-4 py-1.5 rounded-lg text-xs font-mono tracking-wider transition-all flex items-center justify-center gap-2 shadow-xs shrink-0"
            >
              {isSavingInterval ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>MENYIMPAN...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 text-teal-400" />
                  <span>SIMPAN MODE INTERVAL</span>
                </>
              )}
            </button>
          </div>

          {/* Interval feedback message */}
          {intervalFeedback && (
            <div
              className={`p-2.5 rounded-md border flex items-center gap-2 text-xs transition-all ${
                intervalFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              {intervalFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span className="font-medium">{intervalFeedback.message}</span>
            </div>
          )}
        </div>

        {/* Feedback message banner for command */}
        {feedback && (
          <div
            className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs transition-all ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <p className="font-semibold">{feedback.message}</p>
              {feedback.command && (
                <p className="font-mono text-[11px] text-emerald-700 mt-0.5">
                  Terkirim: <code className="bg-emerald-100/70 px-1 rounded">{feedback.command}</code>
                </p>
              )}
            </div>
          </div>
        )}

        {/* Action Button: Send Command */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="text-xs text-slate-500 font-mono">
            Target: <strong className="text-slate-800">{targetId === 0 ? 'Semua Dimmer (11 & 12)' : `Node ${targetId}`}</strong> | Mode:{' '}
            <strong className={mode === 1 ? 'text-amber-700' : 'text-emerald-700'}>
              {mode === 1 ? 'MANUAL' : `AUTO (20%–${autoMaxPower}%)`}
            </strong>{' '}
            | {mode === 0 ? 'Batas Maks:' : 'Power:'}{' '}
            <strong className="text-teal-700">{mode === 0 ? `${autoMaxPower}%` : `${power}%`}</strong>
          </div>

          <button
            type="button"
            onClick={handleSend}
            disabled={isSending}
            className="w-full sm:w-auto touch-target bg-teal-600 hover:bg-teal-700 active:scale-98 disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-lg text-xs font-mono tracking-wider transition-all flex items-center justify-center gap-2 shadow-xs border border-teal-700"
          >
            {isSending ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>MENGIRIM PERINTAH...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>KIRIM PERINTAH (CMD)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
