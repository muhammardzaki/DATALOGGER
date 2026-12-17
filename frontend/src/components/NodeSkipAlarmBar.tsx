import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Volume2,
  VolumeX,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Radio,
  History,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import type { NodeMeta, SystemStatus } from '../types/telemetry';
import { pollNodes } from '../services/api';

export type AlarmToleranceMode = 'strict_1m' | 'auto_1_5x' | 'auto_2x';
export type AlarmScheduleMode = 'workhours' | '24h';

export interface SkippedNodeInfo {
  id: string;
  name: string;
  ageSec: number | null;
  thresholdSec: number;
  lastSeen: string | null;
  reason: 'DELAY' | 'NO_DATA';
}

interface AlarmLogEntry {
  id: string;
  timeWita: string;
  nodeId: string;
  nodeName: string;
  event: 'TERSKIP' | 'PULIH';
  detail: string;
}

interface NodeSkipAlarmBarProps {
  nodesList: NodeMeta[];
  systemStatus: SystemStatus;
  onSkippedChange?: (skippedMap: Record<string, number | null>) => void;
}

const STORAGE_ENABLED = 'lux_skip_alarm_enabled';
const STORAGE_SOUND = 'lux_skip_alarm_sound';
const STORAGE_SCHEDULE = 'lux_skip_alarm_schedule';
const STORAGE_TOLERANCE = 'lux_skip_alarm_tolerance';
const STORAGE_LOGS = 'lux_skip_alarm_logs';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function formatDurationShort(sec: number | null): string {
  if (sec === null || Number.isNaN(sec)) return 'Belum ada data';
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}d`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}d` : `${m}m`;
}

function getWitaTimeString(serverTime?: string): string {
  if (serverTime && /^\d{2}:\d{2}:\d{2}$/.test(serverTime)) {
    return serverTime;
  }
  const wita = new Date(Date.now() + 8 * 3600 * 1000);
  return wita.toISOString().slice(11, 19);
}

export function getNodeThresholdSec(
  node: NodeMeta,
  loggerIntervalMin: number,
  mode: AlarmToleranceMode
): number {
  const safeInterval = Math.max(1, loggerIntervalMin || 1);
  const isDimmer = node.id === 'ND_11' || node.id === 'ND_12';
  if (mode === 'strict_1m') {
    return 65;
  }
  if (mode === 'auto_2x') {
    return isDimmer ? 120 : safeInterval * 60 * 2 + 30;
  }
  return isDimmer ? 90 : Math.round(safeInterval * 60 * 1.5) + 30;
}

export function evaluateSkippedNodes(
  nodesList: NodeMeta[],
  loggerIntervalMin: number,
  mode: AlarmToleranceMode
): SkippedNodeInfo[] {
  const skipped: SkippedNodeInfo[] = [];

  for (const node of nodesList) {
    if (node.enabled === false) continue;

    const thresholdSec = getNodeThresholdSec(node, loggerIntervalMin, mode);
    let ageSec: number | null = null;

    if (typeof node.age_sec === 'number' && !Number.isNaN(node.age_sec)) {
      ageSec = Math.max(0, Math.round(node.age_sec));
    } else if (node.last_seen_iso) {
      const parsedMs = Date.parse(node.last_seen_iso);
      if (!Number.isNaN(parsedMs)) {
        ageSec = Math.max(0, Math.round((Date.now() - parsedMs) / 1000));
      }
    }

    if (ageSec === null || node.status === 'UNAVAILABLE') {
      skipped.push({
        id: node.id,
        name: node.name,
        ageSec: null,
        thresholdSec,
        lastSeen: node.last_seen || null,
        reason: 'NO_DATA',
      });
    } else if (ageSec >= thresholdSec) {
      skipped.push({
        id: node.id,
        name: node.name,
        ageSec,
        thresholdSec,
        lastSeen: node.last_seen || null,
        reason: 'DELAY',
      });
    }
  }

  return skipped;
}

export const NodeSkipAlarmBar: React.FC<NodeSkipAlarmBarProps> = ({
  nodesList,
  systemStatus,
  onSkippedChange,
}) => {
  const [alarmEnabled, setAlarmEnabled] = useState<boolean>(() =>
    readStorage(STORAGE_ENABLED, true)
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    readStorage(STORAGE_SOUND, true)
  );
  const [scheduleMode, setScheduleMode] = useState<AlarmScheduleMode>(() =>
    readStorage<AlarmScheduleMode>(STORAGE_SCHEDULE, 'workhours')
  );
  const [toleranceMode, setToleranceMode] = useState<AlarmToleranceMode>(() =>
    readStorage<AlarmToleranceMode>(STORAGE_TOLERANCE, 'auto_1_5x')
  );
  const [alarmLogs, setAlarmLogs] = useState<AlarmLogEntry[]>(() =>
    readStorage<AlarmLogEntry[]>(STORAGE_LOGS, [])
  );

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [silencedKey, setSilencedKey] = useState<string | null>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [isPolling, setIsPolling] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const prevSkippedIdsRef = useRef<Set<string>>(new Set());
  const hasSeededRef = useRef(false);
  const lastEmittedMapSigRef = useRef<string>('');
  const onSkippedChangeRef = useRef(onSkippedChange);
  onSkippedChangeRef.current = onSkippedChange;

  useEffect(() => writeStorage(STORAGE_ENABLED, alarmEnabled), [alarmEnabled]);
  useEffect(() => writeStorage(STORAGE_SOUND, soundEnabled), [soundEnabled]);
  useEffect(() => writeStorage(STORAGE_SCHEDULE, scheduleMode), [scheduleMode]);
  useEffect(() => writeStorage(STORAGE_TOLERANCE, toleranceMode), [toleranceMode]);
  useEffect(() => writeStorage(STORAGE_LOGS, alarmLogs.slice(0, 30)), [alarmLogs]);

  const ensureAudioContext = useCallback(async (): Promise<AudioContext | null> => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return ctx;
      }
    }
    if (ctx.state === 'running') {
      setAudioUnlocked(true);
    }
    return ctx;
  }, []);

  // Unlock browser Web Audio cleanly on first user interaction
  useEffect(() => {
    const unlockOnGesture = () => {
      void ensureAudioContext();
    };
    document.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    document.addEventListener('keydown', unlockOnGesture, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', unlockOnGesture);
      document.removeEventListener('keydown', unlockOnGesture);
    };
  }, [ensureAudioContext]);

  const playAlarmTone = useCallback(
    async (pulses: 1 | 3 = 3) => {
      const ctx = await ensureAudioContext();
      if (!ctx || ctx.state !== 'running') return;

      const freqs = pulses === 1 ? [880] : [880, 660, 880];
      const now = ctx.currentTime;

      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.22);

        const start = now + idx * 0.22;
        const end = start + 0.16;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(end + 0.01);
      });
    },
    [ensureAudioContext]
  );

  const hasSyncedWithApi = useMemo(
    () => nodesList.some((n) => n.age_sec !== undefined),
    [nodesList]
  );

  const loggerIntervalMin = systemStatus.logger_interval_minutes ?? 1;
  const inOperationalHours = useMemo(() => {
    if (typeof systemStatus.in_operational_hours === 'boolean') {
      return systemStatus.in_operational_hours;
    }
    const hour = new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();
    return hour >= 8 && hour < 17;
  }, [systemStatus.in_operational_hours]);

  const isScheduleOpen = scheduleMode === '24h' || inOperationalHours;
  const isMonitoringActive = alarmEnabled && isScheduleOpen && hasSyncedWithApi;

  const enabledNodesCount = useMemo(
    () => nodesList.filter((n) => n.enabled !== false).length,
    [nodesList]
  );

  const skippedNodes = useMemo(() => {
    if (!hasSyncedWithApi) return [];
    return evaluateSkippedNodes(nodesList, loggerIntervalMin, toleranceMode);
  }, [nodesList, loggerIntervalMin, toleranceMode, hasSyncedWithApi]);

  const activeSkippedNodes = useMemo(
    () => (isMonitoringActive ? skippedNodes : []),
    [isMonitoringActive, skippedNodes]
  );

  const skippedSignature = useMemo(
    () => activeSkippedNodes.map((s) => s.id).sort().join(','),
    [activeSkippedNodes]
  );

  // Notify parent (e.g. SensorMatrix) only when active skipped map values change
  useEffect(() => {
    const map: Record<string, number | null> = {};
    for (const s of activeSkippedNodes) {
      map[s.id] = s.ageSec;
    }
    const sig = activeSkippedNodes.map((s) => `${s.id}:${s.ageSec ?? 'null'}`).join('|');
    if (sig !== lastEmittedMapSigRef.current) {
      lastEmittedMapSigRef.current = sig;
      onSkippedChangeRef.current?.(map);
    }
  }, [activeSkippedNodes]);

  // Clear silenced state once all skipped nodes recover
  useEffect(() => {
    if (activeSkippedNodes.length === 0 && silencedKey !== null) {
      setSilencedKey(null);
    }
  }, [activeSkippedNodes.length, silencedKey]);

  // Detect newly skipped / recovered nodes, write history log, and ring immediately
  useEffect(() => {
    if (!isMonitoringActive) {
      prevSkippedIdsRef.current = new Set();
      hasSeededRef.current = false;
      return;
    }

    const currentIds = new Set(activeSkippedNodes.map((s) => s.id));
    const prevIds = prevSkippedIdsRef.current;

    const newlySkipped = activeSkippedNodes.filter((s) => !prevIds.has(s.id));
    const recoveredIds = Array.from(prevIds).filter((id) => !currentIds.has(id));

    if (newlySkipped.length > 0 || (hasSeededRef.current && recoveredIds.length > 0)) {
      const timeStr = getWitaTimeString(systemStatus.server_time_wita);
      const newEntries: AlarmLogEntry[] = [];

      for (const s of newlySkipped) {
        newEntries.push({
          id: `${Date.now()}-${s.id}-skip`,
          timeWita: timeStr,
          nodeId: s.id,
          nodeName: s.name,
          event: 'TERSKIP',
          detail:
            s.reason === 'NO_DATA'
              ? 'Belum mengirim data (UNAVAILABLE)'
              : `Terlambat ${formatDurationShort(s.ageSec)} (batas ${formatDurationShort(s.thresholdSec)})`,
        });
      }

      for (const rid of recoveredIds) {
        const meta = nodesList.find((n) => n.id === rid);
        newEntries.push({
          id: `${Date.now()}-${rid}-ok`,
          timeWita: timeStr,
          nodeId: rid,
          nodeName: meta?.name || rid,
          event: 'PULIH',
          detail: 'Node kembali mengirim data tepat waktu',
        });
      }

      if (newEntries.length > 0) {
        setAlarmLogs((prev) => [...newEntries, ...prev].slice(0, 30));
      }

      if (newlySkipped.length > 0 && soundEnabled) {
        setSilencedKey(null);
        void playAlarmTone(3);
      }
    }

    prevSkippedIdsRef.current = currentIds;
    hasSeededRef.current = true;
  }, [
    isMonitoringActive,
    activeSkippedNodes,
    nodesList,
    soundEnabled,
    playAlarmTone,
    systemStatus.server_time_wita,
  ]);

  const isSilencedForCurrentSet =
    silencedKey !== null && silencedKey === skippedSignature;

  // Repeat alarm beep every 15s while skipped nodes remain unresolved and unmuted
  useEffect(() => {
    if (
      !isMonitoringActive ||
      !soundEnabled ||
      activeSkippedNodes.length === 0 ||
      isSilencedForCurrentSet
    ) {
      return;
    }

    const timer = setInterval(() => {
      void playAlarmTone(3);
    }, 15000);
    return () => clearInterval(timer);
  }, [
    isMonitoringActive,
    soundEnabled,
    activeSkippedNodes.length,
    isSilencedForCurrentSet,
    playAlarmTone,
  ]);

  const handleForcePoll = async () => {
    setIsPolling(true);
    try {
      await pollNodes(0);
    } finally {
      setTimeout(() => setIsPolling(false), 1000);
    }
  };

  const healthyCount = Math.max(0, enabledNodesCount - activeSkippedNodes.length);
  const currentThresholdSampleSec = getNodeThresholdSec(
    nodesList[0] || ({ id: 'ND_01' } as NodeMeta),
    loggerIntervalMin,
    toleranceMode
  );

  const alertSummaryText =
    isMonitoringActive && activeSkippedNodes.length > 0
      ? `Alarm node terskip: ${activeSkippedNodes
          .map((s) => s.id.replace('_', '-'))
          .join(', ')} melewati jadwal kirim.`
      : '';

  return (
    <section aria-label="Pemantau Alarm Node Terskip" className="px-3 sm:px-6 mb-4 sm:mb-6 space-y-2">
      {/* Compact Control & Status Strip */}
      <div
        className={`rounded-lg border px-3 sm:px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2.5 font-mono text-[11px] transition-colors ${
          !alarmEnabled
            ? 'bg-slate-100/80 border-slate-300 text-slate-600'
            : !isScheduleOpen
            ? 'bg-surface-container-lowest border-outline-variant/30 text-on-surface-variant'
            : activeSkippedNodes.length > 0
            ? 'bg-rose-50 border-rose-300 text-rose-950'
            : 'bg-surface-container-lowest border-emerald-300/70 text-on-surface'
        }`}
      >
        {/* Left: Status Summary */}
        <div className="flex items-center gap-2 min-w-0">
          {!alarmEnabled ? (
            <BellOff className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          ) : !isScheduleOpen ? (
            <Clock className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          ) : activeSkippedNodes.length > 0 ? (
            <BellRing className="w-4 h-4 text-rose-600 animate-bounce shrink-0" aria-hidden="true" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-bold">
              <span>ALARM NODE:</span>
              {!alarmEnabled ? (
                <span className="text-slate-600">DIMATIKAN</span>
              ) : !isScheduleOpen ? (
                <span className="text-slate-600">STANDBY (Di luar 08:00–17:00 WITA)</span>
              ) : activeSkippedNodes.length > 0 ? (
                <span className="text-rose-700">
                  {activeSkippedNodes.length} NODE TERSKIP!
                </span>
              ) : (
                <span className="text-emerald-700">
                  NORMAL ({healthyCount}/{enabledNodesCount} Lancar)
                </span>
              )}

              <span className="text-[10px] font-normal text-on-surface-variant bg-surface-container-low px-1.5 py-0.5 rounded border border-outline-variant/25">
                Batas: {formatDurationShort(currentThresholdSampleSec)} (Interval {loggerIntervalMin}m)
              </span>
            </div>
          </div>
        </div>

        {/* Right: Quick Controls */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Unlock audio prompt if browser still blocks autoplay */}
          {soundEnabled && !audioUnlocked && (
            <button
              type="button"
              onClick={() => void playAlarmTone(1)}
              className="touch-target px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-600 text-white font-bold text-[10px] flex items-center gap-1 shadow-xs"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Aktifkan Suara</span>
            </button>
          )}

          {/* Tolerance Mode Presets */}
          <div
            role="group"
            aria-label="Pilih batas toleransi alarm node"
            className="flex items-center bg-surface-container-low border border-outline-variant/30 rounded p-0.5 text-[10px]"
          >
            {(
              [
                { id: 'strict_1m', label: '1 Menit', title: 'Alarm berbunyi jika > 65 detik tanpa data' },
                { id: 'auto_1_5x', label: '1,5×+30d', title: 'Rekomendasi: 1,5× interval logger + 30 detik (~2 menit pada interval 1m)' },
                { id: 'auto_2x', label: '2×+30d', title: 'Longgar: 2× interval logger + 30 detik' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={toleranceMode === opt.id}
                title={opt.title}
                onClick={() => setToleranceMode(opt.id)}
                className={`px-2 py-1 sm:py-0.5 rounded font-semibold transition-colors ${
                  toleranceMode === opt.id
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Schedule Toggle (08-17 WITA vs 24 Jam) */}
          <div
            role="group"
            aria-label="Jadwal aktif alarm"
            className="flex items-center bg-surface-container-low border border-outline-variant/30 rounded p-0.5 text-[10px]"
          >
            <button
              type="button"
              aria-pressed={scheduleMode === 'workhours'}
              onClick={() => setScheduleMode('workhours')}
              className={`px-2 py-1 sm:py-0.5 rounded font-semibold transition-colors ${
                scheduleMode === 'workhours'
                  ? 'bg-slate-800 text-white'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              08–17 WITA
            </button>
            <button
              type="button"
              aria-pressed={scheduleMode === '24h'}
              onClick={() => setScheduleMode('24h')}
              className={`px-2 py-1 sm:py-0.5 rounded font-semibold transition-colors ${
                scheduleMode === '24h'
                  ? 'bg-slate-800 text-white'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              24 Jam
            </button>
          </div>

          {/* Sound Mute/Unmute */}
          <button
            type="button"
            aria-pressed={soundEnabled}
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) void playAlarmTone(1);
            }}
            className={`touch-target px-2.5 py-1 rounded border font-semibold text-[10px] flex items-center gap-1 transition-colors ${
              soundEnabled
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                : 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'Suara ON' : 'Mute'}</span>
          </button>

          {/* Test Beep */}
          <button
            type="button"
            onClick={() => void playAlarmTone(3)}
            className="touch-target px-2.5 py-1 rounded border border-outline-variant/40 bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold text-[10px]"
          >
            Tes Suara
          </button>

          {/* Alarm Master Toggle */}
          <button
            type="button"
            aria-pressed={alarmEnabled}
            onClick={() => setAlarmEnabled((v) => !v)}
            className={`touch-target px-2.5 py-1 rounded border font-semibold text-[10px] flex items-center gap-1 transition-colors ${
              alarmEnabled
                ? 'bg-blue-50 border-blue-300 text-blue-800 hover:bg-blue-100'
                : 'bg-slate-200 border-slate-300 text-slate-700 hover:bg-slate-300'
            }`}
          >
            {alarmEnabled ? (
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{alarmEnabled ? 'Aktif' : 'Nonaktif'}</span>
          </button>

          {/* History Log Drawer Button */}
          <button
            type="button"
            aria-expanded={showLogs}
            aria-controls="skip-alarm-history-panel"
            onClick={() => setShowLogs((v) => !v)}
            className="touch-target px-2.5 py-1 rounded border border-outline-variant/40 bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold text-[10px] flex items-center gap-1"
          >
            <History className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>Log ({alarmLogs.length})</span>
          </button>
        </div>
      </div>

      {/* Active Critical Alert Banner (only shown when monitoring active & >=1 node skipped) */}
      {isMonitoringActive && activeSkippedNodes.length > 0 && (
        <div className="rounded-lg border-2 border-rose-500 bg-rose-50 px-3.5 sm:px-4 py-3 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3 font-mono text-xs text-rose-950">
          {/* Screen-reader live alert text that only updates when skipped node IDs change */}
          <span role="alert" className="sr-only">
            {alertSummaryText}
          </span>

          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-bold text-rose-800">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <span>
                PERINGATAN: {activeSkippedNodes.length} Node Aktif Melewati Jadwal Pengiriman Data!
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeSkippedNodes.map((node) => (
                <span
                  key={node.id}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white border border-rose-300 text-rose-900 text-[11px] font-bold shadow-2xs"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-ping" aria-hidden="true" />
                  <span>{node.id.replace('_', '-')}</span>
                  <span className="font-normal text-rose-700">
                    {node.reason === 'NO_DATA'
                      ? '• Belum ada data'
                      : `• Telat ${formatDurationShort(node.ageSec)}`}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleForcePoll}
              disabled={isPolling}
              className="touch-target px-3 py-1.5 rounded bg-rose-700 hover:bg-rose-800 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              <Radio className={`w-3.5 h-3.5 ${isPolling ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span>{isPolling ? 'MEMANGGIL...' : 'PAKSA POLL SEMUA'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSilencedKey(skippedSignature)}
              disabled={isSilencedForCurrentSet}
              className="touch-target px-3 py-1.5 rounded bg-white hover:bg-rose-100 border border-rose-300 text-rose-900 font-bold text-[11px] flex items-center gap-1.5 disabled:opacity-60"
            >
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSilencedForCurrentSet ? 'Suara Disenyapkan' : 'Senyapkan Alarm'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Alarm History Panel */}
      {showLogs && (
        <div
          id="skip-alarm-history-panel"
          className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest p-3 sm:p-4 shadow-xs font-mono text-xs space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant/25">
            <span className="font-bold text-on-surface flex items-center gap-1.5">
              <History className="w-4 h-4 text-primary" aria-hidden="true" />
              Riwayat Alarm Node Terskip (30 Terakhir)
            </span>
            {alarmLogs.length > 0 && (
              <button
                type="button"
                onClick={() => setAlarmLogs([])}
                className="text-[11px] text-rose-600 hover:text-rose-800 font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Bersihkan Log
              </button>
            )}
          </div>

          {alarmLogs.length === 0 ? (
            <div className="text-[11px] text-on-surface-variant py-3 text-center">
              Belum ada kejadian node terskip yang tercatat.
            </div>
          ) : (
            <ul className="max-h-52 overflow-y-auto space-y-1.5">
              {alarmLogs.map((log) => (
                <li
                  key={log.id}
                  className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-[11px] ${
                    log.event === 'TERSKIP'
                      ? 'bg-rose-50/70 border-rose-200 text-rose-950'
                      : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {log.event === 'TERSKIP' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-bold">{log.timeWita} WITA</span>
                    <span className="px-1.5 py-0.2 rounded bg-white border border-outline-variant/30 font-bold">
                      {log.nodeId.replace('_', '-')}
                    </span>
                    <span className="text-on-surface-variant truncate">{log.detail}</span>
                  </div>
                  <span
                    className={`font-bold text-[10px] px-1.5 py-0.2 rounded ${
                      log.event === 'TERSKIP'
                        ? 'bg-rose-200/80 text-rose-900'
                        : 'bg-emerald-200/80 text-emerald-900'
                    }`}
                  >
                    {log.event}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
