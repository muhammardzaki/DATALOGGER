import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Zap,
  RefreshCw,
  RotateCcw,
  Download,
  FileSpreadsheet,
  Wifi,
  Usb,
  Radio,
  CheckCircle2,
  AlertCircle,
  Activity,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Archive,
  Check,
  FileText,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type {
  PzemLiveData,
  PzemChannelReading,
  PzemHistoryResponse,
} from '../types/telemetry';
import {
  fetchPzemHistory,
  fetchPzemExportDates,
  resetPzemEnergy,
  type PzemExportDateInfo,
} from '../services/api';

interface PowerMonitorViewProps {
  liveData: PzemLiveData;
  onRefreshLive: () => Promise<void> | void;
}

type HistoryRange = '15M' | '1H' | '6H' | '24H';

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const WEEKDAY_HEADERS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function getWitaDateStr(offsetDays = 0, baseDateStr?: string): string {
  const baseMs = baseDateStr
    ? Date.parse(`${baseDateStr}T00:00:00Z`)
    : Date.now() + 8 * 3600 * 1000;
  return new Date(baseMs + offsetDays * 86400 * 1000).toISOString().slice(0, 10);
}

function formatDateIndonesian(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const dt = new Date(`${dateStr}T00:00:00Z`);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function formatInputDisplayDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-');
  return `${d} / ${m} / ${y}`;
}

function fmtMetric(val: number | null | undefined, decimals: number, fallback = '—'): string {
  if (val === null || val === undefined || Number.isNaN(val)) return fallback;
  return Number(val).toFixed(decimals);
}

function sourceLabel(source: string): string {
  switch (source) {
    case 'espnow':
      return 'ESP-NOW (MASTER)';
    case 'http':
      return 'HTTP API';
    case 'mqtt':
      return 'MQTT';
    case 'serial':
      return 'USB SERIAL';
    default:
      return 'STANDBY';
  }
}

export const PowerMonitorView: React.FC<PowerMonitorViewProps> = ({
  liveData,
  onRefreshLive,
}) => {
  const [historyRange, setHistoryRange] = useState<HistoryRange>('1H');
  const [history, setHistory] = useState<PzemHistoryResponse>({
    success: true,
    range: '1H',
    points: [],
    summary: { avg_power_w: 0, max_power_w: 0, min_power_w: 0, latest_energy_kwh: 0, count: 0 },
  });
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showSeries, setShowSeries] = useState<{ total: boolean; kiri: boolean; kanan: boolean }>({
    total: true,
    kiri: true,
    kanan: true,
  });
  const [confirmTarget, setConfirmTarget] = useState<'kiri' | 'kanan' | 'all' | null>(null);
  const [resettingTarget, setResettingTarget] = useState<'kiri' | 'kanan' | 'all' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Date-based export calendar picker states
  const initialToday = useMemo(() => getWitaDateStr(0), []);
  const [todayStr, setTodayStr] = useState<string>(initialToday);
  const [datesInfo, setDatesInfo] = useState<PzemExportDateInfo[]>([]);
  const [datesLoaded, setDatesLoaded] = useState(false);
  const [selectedExportDate, setSelectedExportDate] = useState<string>(initialToday);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = initialToday.split('-').map(Number);
    return { year: y, month: m - 1 };
  });
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [downloadingDateExcel, setDownloadingDateExcel] = useState(false);
  const [downloadingDateCsv, setDownloadingDateCsv] = useState(false);

  const supportsNativePopover = useMemo(
    () => typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover'),
    []
  );
  const calendarContainerRef = useRef<HTMLDivElement>(null);
  const calendarPopoverRef = useRef<HTMLDivElement>(null);
  const yesterdayStr = useMemo(() => getWitaDateStr(-1, todayStr), [todayStr]);

  const dateInfoMap = useMemo(() => {
    const map: Record<string, PzemExportDateInfo> = {};
    for (const item of datesInfo) {
      map[item.date] = item;
    }
    return map;
  }, [datesInfo]);

  const loadExportDates = useCallback(async () => {
    const res = await fetchPzemExportDates();
    const resolvedToday = res.today || getWitaDateStr(0);
    setTodayStr(resolvedToday);
    setDatesInfo(res.dates || []);
    setDatesLoaded(true);

    if (res.dates && res.dates.length > 0) {
      const hasToday = res.dates.some((d) => d.date === resolvedToday && d.count > 0);
      const defaultDate = hasToday ? resolvedToday : res.dates[0].date;
      setSelectedExportDate((prev) => {
        if (prev && res.dates.some((d) => d.date === prev)) {
          return prev;
        }
        return defaultDate;
      });
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await fetchPzemHistory(historyRange);
      setHistory(res);
    } finally {
      setLoadingHistory(false);
    }
  }, [historyRange]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, liveData.packets_received]);

  useEffect(() => {
    loadExportDates();
  }, [loadExportDates, liveData.packets_received]);

  // Sync open/closed state from native Popover API toggle events
  useEffect(() => {
    if (!supportsNativePopover) return;
    const popEl = calendarPopoverRef.current;
    if (!popEl) return;
    const onToggle = (e: Event) => {
      const toggleEvt = e as ToggleEvent;
      setIsCalendarOpen(toggleEvt.newState === 'open');
    };
    popEl.addEventListener('toggle', onToggle);
    return () => popEl.removeEventListener('toggle', onToggle);
  }, [supportsNativePopover]);

  // Fallback outside-click & Escape handling only when native Popover API is unavailable
  useEffect(() => {
    if (supportsNativePopover || !isCalendarOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (calendarContainerRef.current && !calendarContainerRef.current.contains(e.target as Node)) {
        setIsCalendarOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [supportsNativePopover, isCalendarOpen]);

  const closeCalendarPopover = () => {
    if (supportsNativePopover) {
      const popEl = calendarPopoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
      if (popEl?.matches(':popover-open')) {
        popEl.hidePopover?.();
      }
    } else {
      setIsCalendarOpen(false);
    }
  };

  const handleSelectExportDate = (dateStr: string) => {
    if (dateStr > todayStr) return;
    setSelectedExportDate(dateStr);
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m) {
      setCalendarMonth({ year: y, month: m - 1 });
    }
    closeCalendarPopover();
  };

  const shiftCalendarMonth = (delta: number) => {
    setCalendarMonth((prev) => {
      const next = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  };

  const monthOptions = useMemo(() => {
    const keys = new Set<string>();
    const [ty, tm] = todayStr.split('-').map(Number);
    for (let offset = -6; offset <= 0; offset++) {
      const d = new Date(Date.UTC(ty, tm - 1 + offset, 1));
      keys.add(`${d.getUTCFullYear()}-${String(d.getUTCMonth()).padStart(2, '0')}`);
    }
    for (const item of datesInfo) {
      const [iy, im] = item.date.split('-').map(Number);
      if (iy && im) {
        keys.add(`${iy}-${String(im - 1).padStart(2, '0')}`);
      }
    }
    keys.add(`${calendarMonth.year}-${String(calendarMonth.month).padStart(2, '0')}`);
    return Array.from(keys)
      .sort()
      .map((k) => {
        const [y, m] = k.split('-').map(Number);
        return { value: k, year: y, month: m, label: `${MONTH_NAMES_ID[m]} ${y}` };
      });
  }, [todayStr, datesInfo, calendarMonth]);

  const calendarCells = useMemo(() => {
    const year = calendarMonth.year;
    const month = calendarMonth.month;
    const firstDay = new Date(Date.UTC(year, month, 1));
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const startOffset = firstDay.getUTCDay();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const cells: Array<{
      dateStr: string;
      dayNum: number;
      isCurrentMonth: boolean;
      dayOfWeek: number;
    }> = [];

    for (let i = 0; i < totalCells; i++) {
      const dt = new Date(Date.UTC(year, month, 1 - startOffset + i));
      const dStr = dt.toISOString().slice(0, 10);
      cells.push({
        dateStr: dStr,
        dayNum: dt.getUTCDate(),
        isCurrentMonth: dt.getUTCMonth() === month && dt.getUTCFullYear() === year,
        dayOfWeek: dt.getUTCDay(),
      });
    }
    return cells;
  }, [calendarMonth]);

  const selectedDateInfo = dateInfoMap[selectedExportDate];

  const handleDownloadDateExcel = () => {
    if (!selectedExportDate) return;
    setDownloadingDateExcel(true);
    window.location.href = `/api/pzem/export-excel?date=${encodeURIComponent(selectedExportDate)}`;
    setTimeout(() => setDownloadingDateExcel(false), 2500);
  };

  const handleDownloadDateCsv = () => {
    if (!selectedExportDate) return;
    setDownloadingDateCsv(true);
    window.location.href = `/api/pzem/export?date=${encodeURIComponent(selectedExportDate)}`;
    setTimeout(() => setDownloadingDateCsv(false), 2500);
  };

  useEffect(() => {
    if (!confirmTarget) return;
    const timer = setTimeout(() => setConfirmTarget(null), 4000);
    return () => clearTimeout(timer);
  }, [confirmTarget]);

  const handleReset = async (target: 'kiri' | 'kanan' | 'all') => {
    if (confirmTarget !== target) {
      setConfirmTarget(target);
      return;
    }
    setConfirmTarget(null);
    setResettingTarget(target);
    setFeedback(null);
    try {
      const res = await resetPzemEnergy(target);
      if (res.success) {
        setFeedback({
          type: 'success',
          message: res.message || `Perintah reset ${target === 'kiri' ? 'Lampu Zona Depan' : target === 'kanan' ? 'Lampu Zona Belakang' : 'SEMUA'} dikirim.`,
        });
        await onRefreshLive();
        await loadHistory();
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Gagal mengirim perintah reset.',
        });
      }
    } finally {
      setResettingTarget(null);
    }
  };

  const renderChannelCard = (
    title: string,
    subtitle: string,
    target: 'kiri' | 'kanan',
    ch: PzemChannelReading,
    accentClass: string,
    badgeClass: string
  ) => {
    const isConfirm = confirmTarget === target;
    const isBusy = resettingTarget === target;

    return (
      <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between relative overflow-hidden">
        <div className={`absolute top-0 left-0 right-0 h-1 ${accentClass}`}></div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="font-mono text-xs font-bold text-on-surface uppercase tracking-wide">
                {title}
              </div>
              <div className="font-mono text-[10px] text-on-surface-variant">{subtitle}</div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                ch.ok ? badgeClass : 'bg-slate-100 text-slate-500'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  ch.ok ? 'bg-current' : 'bg-slate-400'
                }`}
              ></span>
              {ch.ok ? 'SENSOR OK' : 'NO DATA'}
            </span>
          </div>

          <div className="flex items-baseline justify-between mt-3 pb-3 border-b border-outline-variant/20">
            <div>
              <div className="font-mono text-[10px] text-on-surface-variant uppercase">Daya Aktif</div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-bold text-on-surface mono-num">
                  {fmtMetric(ch.p, 1, '0.0')}
                </span>
                <span className="font-mono text-xs text-on-surface-variant">W</span>
              </div>
            </div>

            <div className="text-right">
              <div className="font-mono text-[10px] text-on-surface-variant uppercase">Energi</div>
              <div className="font-mono text-base font-bold text-on-surface mono-num">
                {fmtMetric(ch.e, 3, '0.000')} <span className="text-[11px] font-normal">kWh</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-3 font-mono text-xs">
            <div className="bg-surface-container-low/70 p-2 rounded border border-outline-variant/20">
              <div className="text-[10px] text-on-surface-variant uppercase">Tegangan</div>
              <div className="font-bold text-on-surface mono-num">
                {fmtMetric(ch.v, 1)} <span className="text-[10px] font-normal">V</span>
              </div>
            </div>
            <div className="bg-surface-container-low/70 p-2 rounded border border-outline-variant/20">
              <div className="text-[10px] text-on-surface-variant uppercase">Arus</div>
              <div className="font-bold text-on-surface mono-num">
                {fmtMetric(ch.i, 3)} <span className="text-[10px] font-normal">A</span>
              </div>
            </div>
            <div className="bg-surface-container-low/70 p-2 rounded border border-outline-variant/20">
              <div className="text-[10px] text-on-surface-variant uppercase">Frekuensi</div>
              <div className="font-bold text-on-surface mono-num">
                {fmtMetric(ch.f, 1)} <span className="text-[10px] font-normal">Hz</span>
              </div>
            </div>
            <div className="bg-surface-container-low/70 p-2 rounded border border-outline-variant/20">
              <div className="text-[10px] text-on-surface-variant uppercase">Power Factor</div>
              <div className="font-bold text-on-surface mono-num">{fmtMetric(ch.pf, 2)}</div>
            </div>
          </div>
        </div>

        <button
          onClick={() => handleReset(target)}
          disabled={isBusy}
          className={`mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono font-semibold border transition-all ${
            isConfirm
              ? 'bg-error text-white border-error shadow-sm'
              : 'bg-surface-container-low hover:bg-surface-container text-on-surface border-outline-variant/40'
          } disabled:opacity-50`}
        >
          <RotateCcw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
          {isBusy
            ? 'Mengirim Reset...'
            : isConfirm
            ? `Klik lagi untuk konfirmasi Reset ${target === 'kiri' ? 'ZONA DEPAN' : 'ZONA BELAKANG'}`
            : `Reset kWh ${target === 'kiri' ? 'Zona Depan' : 'Zona Belakang'}`}
        </button>
      </div>
    );
  };

  const kiriPower = liveData.kiri.ok && liveData.kiri.p !== null ? liveData.kiri.p : 0;
  const kananPower = liveData.kanan.ok && liveData.kanan.p !== null ? liveData.kanan.p : 0;
  const sumShare = kiriPower + kananPower;
  const kiriSharePct = sumShare > 0 ? Math.round((kiriPower / sumShare) * 100) : 50;

  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;
    const pt = payload[0]?.payload;
    if (!pt) return null;
    return (
      <div className="bg-surface-container-lowest/98 backdrop-blur-md p-3 rounded shadow-xl border border-outline-variant/40 font-mono text-xs">
        <div className="font-bold text-primary pb-1 mb-1.5 border-b border-outline-variant/25">
          {pt.formattedTime || pt.server_time} WITA
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="text-amber-600 font-semibold">Total:</span>
            <span className="font-bold mono-num">{Number(pt.total_p || 0).toFixed(1)} W</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-blue-600 font-semibold">Lampu Zona Depan:</span>
            <span className="font-bold mono-num">{Number(pt.kiri_p || 0).toFixed(1)} W</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-teal-600 font-semibold">Lampu Zona Belakang:</span>
            <span className="font-bold mono-num">{Number(pt.kanan_p || 0).toFixed(1)} W</span>
          </div>
          <div className="pt-1 mt-1 border-t border-outline-variant/20 text-[10px] text-on-surface-variant">
            Arus Total: {Number(pt.total_i || 0).toFixed(3)} A • Energi: {Number(pt.total_e || 0).toFixed(3)} kWh
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-surface-container-lowest p-3.5 sm:p-4 rounded shadow-sm border border-outline-variant/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-600">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-mono text-sm font-bold text-on-surface uppercase tracking-wide">
                Monitor Daya AC — 2× PZEM-004T v3.0
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                  liveData.online
                    ? 'bg-tertiary-fixed/30 text-tertiary'
                    : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    liveData.online ? 'bg-tertiary radar-beacon' : 'bg-slate-400'
                  }`}
                ></span>
                {liveData.online ? 'ONLINE' : 'OFFLINE'}
              </span>
              <span className="px-2 py-0.5 rounded bg-surface-container font-mono text-[10px] font-semibold text-on-surface-variant border border-outline-variant/30">
                VIA {sourceLabel(liveData.source)}
              </span>
            </div>
            <p className="font-mono text-[11px] text-on-surface-variant mt-0.5">
              Update terakhir: <strong className="text-on-surface">{liveData.last_seen || 'Belum ada data'}</strong>{' '}
              • Paket diterima: <strong className="text-on-surface mono-num">{liveData.packets_received}</strong>
              {liveData.last_cmd && (
                <>
                  {' '}
                  • Perintah terakhir: <strong className="text-primary">{liveData.last_cmd}</strong> ({liveData.last_cmd_time})
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              onRefreshLive();
              loadHistory();
              loadExportDates();
            }}
            className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-xs font-mono font-semibold text-on-surface"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <a
            href="/api/pzem/export?date=today"
            className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-xs font-mono font-semibold text-on-surface"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            CSV Hari Ini
          </a>
          <a
            href="/api/pzem/export-excel?date=today"
            className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary-container hover:bg-primary text-white text-xs font-mono font-semibold shadow-sm"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Excel Hari Ini
          </a>
        </div>
      </div>

      {/* Compact Date Picker Export Bar */}
      <div className="bg-surface-container-lowest rounded shadow-sm border border-outline-variant/30 p-3.5 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left: Title + Calendar Popover Trigger + Quick Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-md bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                <Archive className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface flex flex-wrap items-center gap-2">
                  <span>Unduh Data Daya per Tanggal</span>
                  <span className="font-mono text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.2 rounded font-bold">
                    {datesInfo.length} Hari Tersimpan
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  Pilih tanggal di kalender. Titik <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 align-middle mx-0.5" /> menandakan tanggal memiliki data daya terekam.
                </p>
              </div>
            </div>

            <div ref={calendarContainerRef} className="relative flex flex-wrap items-center gap-2">
              <button
                id="pzem-calendar-trigger"
                type="button"
                aria-expanded={isCalendarOpen}
                aria-controls="pzem-calendar-popover"
                {...(supportsNativePopover ? ({ popovertarget: 'pzem-calendar-popover' } as any) : {})}
                onClick={() => {
                  if (!supportsNativePopover) {
                    setIsCalendarOpen((open) => !open);
                  }
                }}
                className={`touch-target flex items-center justify-between gap-3 px-3 py-2 rounded-md border text-xs font-mono font-bold transition-all min-w-[165px] ${
                  isCalendarOpen
                    ? 'border-blue-600 ring-2 ring-blue-500/20 bg-white text-slate-900'
                    : 'border-slate-300 hover:border-blue-400 bg-slate-50 text-slate-800'
                }`}
              >
                <span>{formatInputDisplayDate(selectedExportDate)}</span>
                <CalendarIcon className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => handleSelectExportDate(todayStr)}
                className={`touch-target px-2.5 py-2 rounded-md border font-mono text-[11px] font-bold transition-colors ${
                  selectedExportDate === todayStr
                    ? 'bg-blue-600 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Hari Ini
              </button>

              <button
                type="button"
                onClick={() => handleSelectExportDate(yesterdayStr)}
                className={`touch-target px-2.5 py-2 rounded-md border font-mono text-[11px] font-bold transition-colors ${
                  selectedExportDate === yesterdayStr
                    ? 'bg-blue-600 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Kemarin
              </button>

              {(supportsNativePopover || isCalendarOpen) && (
                <div
                  ref={calendarPopoverRef}
                  id="pzem-calendar-popover"
                  role="region"
                  aria-label="Kalender ekspor data daya PZEM"
                  {...(supportsNativePopover ? ({ popover: 'auto' } as any) : {})}
                  className={`${
                    supportsNativePopover
                      ? 'pzem-calendar-popover'
                      : 'absolute top-full left-0 mt-2 z-50'
                  } w-[308px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 p-3.5 select-none`}
                >
                  {/* Top Month Navigation */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => shiftCalendarMonth(-1)}
                      aria-label="Bulan sebelumnya"
                      className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <div className="relative flex items-center">
                      <select
                        aria-label="Pilih bulan dan tahun"
                        value={`${calendarMonth.year}-${String(calendarMonth.month).padStart(2, '0')}`}
                        onChange={(e) => {
                          const [y, m] = e.target.value.split('-').map(Number);
                          setCalendarMonth({ year: y, month: m });
                        }}
                        className="appearance-none bg-slate-100 hover:bg-slate-200/80 border border-slate-400/70 rounded-md pl-3 pr-7 py-1 text-xs font-bold text-slate-900 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {monthOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-700 pointer-events-none absolute right-2" aria-hidden="true" />
                    </div>

                    <button
                      type="button"
                      onClick={() => shiftCalendarMonth(1)}
                      aria-label="Bulan berikutnya"
                      className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Weekday Row */}
                  <div className="grid grid-cols-7 text-center text-[11px] font-medium mb-1.5">
                    {WEEKDAY_HEADERS_ID.map((w, idx) => (
                      <div
                        key={w}
                        className={idx === 0 || idx === 6 ? 'text-rose-500' : 'text-slate-500'}
                      >
                        {w}
                      </div>
                    ))}
                  </div>

                  {/* Day Cells Grid */}
                  <div className="grid grid-cols-7 gap-1 text-xs">
                    {calendarCells.map((cell) => {
                      const info = dateInfoMap[cell.dateStr];
                      const hasData = !!info && info.count > 0;
                      const isTodayCell = cell.dateStr === todayStr;
                      const isFutureCell = cell.dateStr > todayStr;
                      const isSelected = cell.dateStr === selectedExportDate;
                      const isWeekend = cell.dayOfWeek === 0 || cell.dayOfWeek === 6;

                      return (
                        <button
                          key={cell.dateStr}
                          type="button"
                          disabled={isFutureCell}
                          title={
                            isFutureCell
                              ? 'Tanggal mendatang'
                              : hasData
                              ? `${formatDateIndonesian(cell.dateStr)} • ${info.count.toLocaleString('id-ID')} baris data daya`
                              : `${formatDateIndonesian(cell.dateStr)} • Tidak ada data daya`
                          }
                          aria-label={`${formatDateIndonesian(cell.dateStr)}${
                            hasData ? `, ${info.count} baris data daya` : ', tidak ada data'
                          }`}
                          aria-pressed={isSelected}
                          onClick={() => !isFutureCell && handleSelectExportDate(cell.dateStr)}
                          className={`relative h-9 w-full rounded-md flex flex-col items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-blue-600 ${
                            isSelected
                              ? 'bg-blue-600 text-white font-bold ring-2 ring-blue-300 ring-offset-1'
                              : isFutureCell
                              ? `bg-slate-200/80 cursor-not-allowed ${
                                  isWeekend ? 'text-rose-300' : 'text-slate-400'
                                }`
                              : hasData
                              ? `bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 font-bold cursor-pointer ${
                                  !cell.isCurrentMonth
                                    ? 'opacity-70 text-emerald-700'
                                    : isWeekend
                                    ? 'text-rose-600'
                                    : 'text-slate-900'
                                }`
                              : `hover:bg-slate-100 cursor-pointer ${
                                  isTodayCell ? 'ring-1 ring-blue-400 ' : ''
                                }${
                                  !cell.isCurrentMonth
                                    ? isWeekend
                                      ? 'text-rose-300'
                                      : 'text-slate-300'
                                    : isWeekend
                                    ? 'text-rose-500'
                                    : 'text-slate-700'
                                }`
                          }`}
                        >
                          <span className="leading-none">{cell.dayNum}</span>
                          {hasData && (
                            <span
                              className={`mt-0.5 w-1.5 h-1.5 rounded-full ${
                                isSelected ? 'bg-white' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact Legend & Quick Footer */}
                  <div className="mt-3 pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                      <span>Terekam</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleSelectExportDate(todayStr)}
                        className="px-2 py-1 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                      >
                        Hari Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectExportDate(yesterdayStr)}
                        className="px-2 py-1 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                      >
                        Kemarin
                      </button>
                      <button
                        type="button"
                        onClick={closeCalendarPopover}
                        className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Selected Date Info & Export Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="font-mono text-[11px] bg-slate-50 border border-slate-200 rounded px-3 py-1.5 text-slate-700">
              <div className="font-bold text-slate-900">
                {formatDateIndonesian(selectedExportDate)}
              </div>
              <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                <span>
                  {selectedDateInfo
                    ? `${selectedDateInfo.count.toLocaleString('id-ID')} baris terekam`
                    : datesLoaded
                    ? '0 baris'
                    : 'Memuat...'}
                </span>
                {selectedDateInfo?.is_today && (
                  <span className="text-blue-700 font-bold">• Hari Ini</span>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={datesLoaded && (!selectedDateInfo || selectedDateInfo.count === 0)}
              onClick={handleDownloadDateExcel}
              className="w-full sm:w-auto touch-target bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:border-slate-300 disabled:cursor-not-allowed active:scale-95 text-white px-3.5 py-2 rounded-md font-bold text-xs tracking-wide transition-all shadow-sm flex items-center justify-center gap-1.5 border border-emerald-700"
            >
              {downloadingDateExcel ? (
                <>
                  <Check className="w-3.5 h-3.5 animate-bounce" aria-hidden="true" />
                  <span>MENGUNDUH...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>EXCEL ({selectedExportDate})</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={datesLoaded && (!selectedDateInfo || selectedDateInfo.count === 0)}
              onClick={handleDownloadDateCsv}
              className="w-full sm:w-auto touch-target bg-white hover:bg-slate-100 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed text-blue-700 px-3 py-2 rounded-md font-bold text-xs tracking-wide transition-all flex items-center justify-center gap-1.5 border border-blue-300"
            >
              {downloadingDateCsv ? (
                <>
                  <Check className="w-3.5 h-3.5 animate-bounce" aria-hidden="true" />
                  <span>MENGUNDUH...</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>CSV</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded border font-mono text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* 3 Live Cards: Lampu Zona Depan, Lampu Zona Belakang, Total */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {renderChannelCard(
          'Lampu Zona Depan (PZEM-1)',
          'Serial1 • GPIO18 (RX) / GPIO19 (TX)',
          'kiri',
          liveData.kiri,
          'bg-blue-600',
          'bg-blue-50 text-blue-700'
        )}

        {renderChannelCard(
          'Lampu Zona Belakang (PZEM-2)',
          'Serial2 • GPIO22 (RX) / GPIO23 (TX)',
          'kanan',
          liveData.kanan,
          'bg-teal-600',
          'bg-teal-50 text-teal-700'
        )}

        {/* Total Summary Card */}
        <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-amber-500"></div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="font-mono text-xs font-bold text-on-surface uppercase tracking-wide">
                  Total Beban (Depan + Belakang)
                </div>
                <div className="font-mono text-[10px] text-on-surface-variant">
                  Akumulasi Daya & Energi Gabungan
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-mono text-[10px] font-bold">
                SUM 2-CH
              </span>
            </div>

            <div className="flex items-baseline justify-between mt-3 pb-3 border-b border-outline-variant/20">
              <div>
                <div className="font-mono text-[10px] text-on-surface-variant uppercase">Total Daya</div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold text-on-surface mono-num">
                    {fmtMetric(liveData.total.p, 1, '0.0')}
                  </span>
                  <span className="font-mono text-xs text-on-surface-variant">W</span>
                </div>
              </div>

              <div className="text-right">
                <div className="font-mono text-[10px] text-on-surface-variant uppercase">Total Energi</div>
                <div className="font-mono text-base font-bold text-on-surface mono-num">
                  {fmtMetric(liveData.total.e, 3, '0.000')} <span className="text-[11px] font-normal">kWh</span>
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-2.5 font-mono text-xs">
              <div className="bg-surface-container-low/70 p-2 rounded border border-outline-variant/20 flex items-center justify-between">
                <span className="text-[10px] text-on-surface-variant uppercase">Total Arus</span>
                <span className="font-bold text-on-surface mono-num">
                  {fmtMetric(liveData.total.i, 3, '0.000')} <span className="text-[10px] font-normal">A</span>
                </span>
              </div>

              <div className="bg-surface-container-low/70 p-2.5 rounded border border-outline-variant/20">
                <div className="flex justify-between text-[10px] text-on-surface-variant mb-1">
                  <span>Zona Depan {sumShare > 0 ? `${kiriSharePct}%` : '—'}</span>
                  <span>Zona Belakang {sumShare > 0 ? `${100 - kiriSharePct}%` : '—'}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-teal-500/80 overflow-hidden flex">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${kiriSharePct}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={() => handleReset('all')}
            disabled={resettingTarget === 'all'}
            className={`mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono font-semibold border transition-all ${
              confirmTarget === 'all'
                ? 'bg-error text-white border-error shadow-sm'
                : 'bg-surface-container-low hover:bg-surface-container text-on-surface border-outline-variant/40'
            } disabled:opacity-50`}
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resettingTarget === 'all' ? 'animate-spin' : ''}`} />
            {resettingTarget === 'all'
              ? 'Mengirim Reset...'
              : confirmTarget === 'all'
              ? 'Klik lagi untuk konfirmasi Reset SEMUA'
              : 'Reset Semua kWh (Depan & Belakang)'}
          </button>
        </div>
      </div>

      {/* Power Trend Chart */}
      <div className="bg-surface-container-lowest p-3.5 sm:p-4 rounded shadow-sm border border-outline-variant/30">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-primary" />
            <div>
              <h3 className="font-mono text-xs font-bold text-on-surface uppercase tracking-wide">
                Grafik Konsumsi Daya (Watt)
              </h3>
              <p className="font-mono text-[10px] text-on-surface-variant">
                Rekaman database historis (interval simpan per 10 detik)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-surface-container-low p-0.5 rounded border border-outline-variant/30">
              {(['total', 'kiri', 'kanan'] as const).map((key) => {
                const active = showSeries[key];
                const labels = { total: 'Total', kiri: 'Zona Depan', kanan: 'Zona Belakang' };
                const dots = { total: 'bg-amber-500', kiri: 'bg-blue-600', kanan: 'bg-teal-600' };
                return (
                  <button
                    key={key}
                    onClick={() => setShowSeries((prev) => ({ ...prev, [key]: !prev[key] }))}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-semibold transition-all ${
                      active
                        ? 'bg-white text-on-surface shadow-xs'
                        : 'text-on-surface-variant opacity-50'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${dots[key]}`}></span>
                    {labels[key]}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 bg-surface-container-low p-0.5 rounded border border-outline-variant/30">
              {(['15M', '1H', '6H', '24H'] as HistoryRange[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setHistoryRange(r)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-bold transition-all ${
                    historyRange === r
                      ? 'bg-primary-container text-white shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {history.points.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center border border-dashed border-outline-variant/40 rounded bg-surface-container-low/40 font-mono text-xs text-on-surface-variant text-center px-4">
            <Zap className="w-7 h-7 text-amber-500/70 mb-2" />
            <div className="font-semibold text-on-surface">Belum ada histori daya PZEM pada rentang {historyRange}.</div>
            <div className="text-[11px] mt-1">
              Data akan otomatis muncul di grafik begitu ESP32 mengirim paket pertama via HTTP API, MQTT, atau USB Serial.
            </div>
          </div>
        ) : (
          <div className="h-60 sm:h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history.points} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="pzemTotalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="formattedTime"
                  tick={{ fontSize: 10, fill: '#434655', fontFamily: 'JetBrains Mono, monospace' }}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#434655', fontFamily: 'JetBrains Mono, monospace' }}
                  unit=" W"
                  width={52}
                />
                <Tooltip content={<CustomTooltip />} />
                {showSeries.total && (
                  <Area
                    type="monotone"
                    dataKey="total_p"
                    name="Total (W)"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#pzemTotalGrad)"
                  />
                )}
                {showSeries.kiri && (
                  <Area
                    type="monotone"
                    dataKey="kiri_p"
                    name="Lampu Zona Depan (W)"
                    stroke="#2563eb"
                    strokeWidth={1.8}
                    fillOpacity={0}
                  />
                )}
                {showSeries.kanan && (
                  <Area
                    type="monotone"
                    dataKey="kanan_p"
                    name="Lampu Zona Belakang (W)"
                    stroke="#0d9488"
                    strokeWidth={1.8}
                    fillOpacity={0}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-outline-variant/20 font-mono text-xs">
          <div className="bg-surface-container-low/60 px-3 py-2 rounded">
            <div className="text-[10px] text-on-surface-variant uppercase">Rata-rata Total</div>
            <div className="font-bold text-on-surface mono-num">{history.summary.avg_power_w.toFixed(1)} W</div>
          </div>
          <div className="bg-surface-container-low/60 px-3 py-2 rounded">
            <div className="text-[10px] text-on-surface-variant uppercase">Puncak Maksimum</div>
            <div className="font-bold text-on-surface mono-num">{history.summary.max_power_w.toFixed(1)} W</div>
          </div>
          <div className="bg-surface-container-low/60 px-3 py-2 rounded">
            <div className="text-[10px] text-on-surface-variant uppercase">Minimum</div>
            <div className="font-bold text-on-surface mono-num">{history.summary.min_power_w.toFixed(1)} W</div>
          </div>
          <div className="bg-surface-container-low/60 px-3 py-2 rounded">
            <div className="text-[10px] text-on-surface-variant uppercase">Jumlah Sampel</div>
            <div className="font-bold text-on-surface mono-num">{history.summary.count} titik</div>
          </div>
        </div>
      </div>

      {/* Transport Connection Status Guide */}
      <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30">
        <div className="font-mono text-xs font-bold text-on-surface uppercase tracking-wide mb-3">
          Status Jalur Koneksi ESP32 PZEM-004T ke Web
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-[11px]">
          <div className="p-3 rounded bg-surface-container-low/70 border border-outline-variant/25">
            <div className="flex items-center justify-between mb-1">
              <span className="inline-flex items-center gap-1.5 font-bold text-on-surface">
                <Radio className="w-3.5 h-3.5 text-emerald-600" /> ESP-NOW via Master (ID 20)
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  liveData.source === 'espnow' && liveData.online
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-sky-100 text-sky-800'
                }`}
              >
                {liveData.source === 'espnow' && liveData.online ? 'AKTIF' : 'SIAP'}
              </span>
            </div>
            <div className="text-on-surface-variant break-all">
              Jalur utama nirkabel <code>PZEM ESP32 &rarr; Master ESP32 &rarr; USB RPi</code>.
            </div>
            <div className="text-[10px] text-on-surface-variant mt-1">
              Bebas Wi-Fi / captive portal. Mendukung perintah Reset kWh bolak-balik lewat Master.
            </div>
          </div>

          <div className="p-3 rounded bg-surface-container-low/70 border border-outline-variant/25">
            <div className="flex items-center justify-between mb-1">
              <span className="inline-flex items-center gap-1.5 font-bold text-on-surface">
                <Wifi className="w-3.5 h-3.5 text-amber-600" /> HTTP / MQTT (Opsional)
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  liveData.mqtt_connected || liveData.source === 'http'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {liveData.mqtt_connected ? 'MQTT ON' : 'FALLBACK'}
              </span>
            </div>
            <div className="text-on-surface-variant">
              HTTP: <code>POST /api/pzem/ingest</code> • MQTT: <code>{liveData.mqtt_broker}</code>
            </div>
            <div className="text-[10px] text-on-surface-variant mt-1">
              Jalur cadangan bila suatu saat memakai jaringan Wi-Fi tanpa portal.
            </div>
          </div>

          <div className="p-3 rounded bg-surface-container-low/70 border border-outline-variant/25">
            <div className="flex items-center justify-between mb-1">
              <span className="inline-flex items-center gap-1.5 font-bold text-on-surface">
                <Usb className="w-3.5 h-3.5 text-teal-600" /> USB Serial (115200)
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  liveData.serial_connected
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {liveData.serial_connected ? liveData.serial_port || 'TERHUBUNG' : 'MENUNGGU KABEL'}
              </span>
            </div>
            <div className="text-on-surface-variant">
              Format JSON otomatis dikenali pada port USB kedua atau port utama.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
