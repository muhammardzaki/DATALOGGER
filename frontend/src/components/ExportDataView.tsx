import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { TelemetryPoint } from '../types/telemetry';
import {
  FileSpreadsheet,
  FileText,
  Check,
  Clock,
  Calendar as CalendarIcon,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Archive,
} from 'lucide-react';
import { fetchExportDates, type ExportDateInfo } from '../services/api';

interface ExportDataViewProps {
  data?: TelemetryPoint[];
}

interface SummaryStats {
  avg_lux: number;
  avg_corrected_lux?: number;
  avg_volt: number;
  max_lux: number;
  max_corrected_lux?: number;
  max_volt: number;
  min_lux: number;
  min_corrected_lux?: number;
  min_volt: number;
}

const EMPTY_SUMMARY: SummaryStats = {
  avg_lux: 0,
  avg_corrected_lux: 0,
  avg_volt: 0,
  max_lux: 0,
  max_corrected_lux: 0,
  max_volt: 0,
  min_lux: 0,
  min_corrected_lux: 0,
  min_volt: 0,
};

const PAGE_SIZE = 100;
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
// Sunday-first layout matching standard compact date picker popup
const WEEKDAY_HEADERS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function getWitaDateStr(offsetDays = 0, baseDateStr?: string): string {
  const baseMs = baseDateStr
    ? Date.parse(`${baseDateStr}T00:00:00Z`)
    : Date.now() + 8 * 3600 * 1000;
  const target = new Date(baseMs + offsetDays * 86400 * 1000);
  return target.toISOString().slice(0, 10);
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

export const ExportDataView: React.FC<ExportDataViewProps> = () => {
  const initialToday = useMemo(() => getWitaDateStr(0), []);
  const initialYesterday = useMemo(() => getWitaDateStr(-1, initialToday), [initialToday]);

  const [selectedNode, setSelectedNode] = useState<string>('all');
  const [hourFilter, setHourFilter] = useState<'8to17' | 'all'>('8to17');

  // Today-only spreadsheet preview states
  const [todayStr, setTodayStr] = useState<string>(initialToday);
  const [rows, setRows] = useState<(string | number)[][]>([]);
  const [summary, setSummary] = useState<SummaryStats>(EMPTY_SUMMARY);
  const [isLoading, setIsLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  // Download states
  const [downloadingTodayExcel, setDownloadingTodayExcel] = useState(false);
  const [downloadingTodayCsv, setDownloadingTodayCsv] = useState(false);
  const [downloadingArchiveExcel, setDownloadingArchiveExcel] = useState(false);
  const [downloadingArchiveCsv, setDownloadingArchiveCsv] = useState(false);

  // Compact Popup Calendar Archive States
  const [datesInfo, setDatesInfo] = useState<ExportDateInfo[]>([]);
  const [datesLoaded, setDatesLoaded] = useState(false);
  const [selectedArchiveDate, setSelectedArchiveDate] = useState<string>(initialYesterday);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = initialYesterday.split('-').map(Number);
    return { year: y, month: m - 1 };
  });

  const calendarContainerRef = useRef<HTMLDivElement>(null);
  const yesterdayStr = useMemo(() => getWitaDateStr(-1, todayStr), [todayStr]);

  const dateInfoMap = useMemo(() => {
    const map: Record<string, ExportDateInfo> = {};
    for (const item of datesInfo) {
      map[item.date] = item;
    }
    return map;
  }, [datesInfo]);

  // Close compact calendar popover on outside click or Escape
  useEffect(() => {
    if (!isCalendarOpen) return;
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
  }, [isCalendarOpen]);

  // Fetch available dates for calendar archive
  const loadArchiveDates = useCallback(async () => {
    const res = await fetchExportDates();
    if (res.today) {
      setTodayStr(res.today);
    }
    setDatesInfo(res.dates || []);
    setDatesLoaded(true);

    if (res.dates && res.dates.length > 0) {
      const yest = getWitaDateStr(-1, res.today);
      const pastWithData = res.dates.filter((d) => d.date < res.today);
      const hasYesterday = pastWithData.some((d) => d.date === yest);
      const defaultDate = hasYesterday ? yest : (pastWithData[0]?.date || yest);
      setSelectedArchiveDate((prev) => {
        if (prev && prev < res.today && res.dates.some((d) => d.date === prev)) {
          return prev;
        }
        return defaultDate;
      });
      const [y, m] = defaultDate.split('-').map(Number);
      if (y && m) {
        setCalendarMonth({ year: y, month: m - 1 });
      }
    }
  }, []);

  // Fetch live table preview strictly for TODAY only
  const fetchTodayPreview = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(
        `/api/export-preview?node=${encodeURIComponent(selectedNode)}&hour_filter=${encodeURIComponent(hourFilter)}&date=today&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const json = await res.json();
        if (json.today_date) {
          setTodayStr(json.today_date);
        }
        setRows(Array.isArray(json.rows) ? json.rows : []);
        setSummary(json.summary || EMPTY_SUMMARY);
        setCurrentPage(1);
      }
    } catch (err) {
      console.warn('Failed to fetch today preview from API:', err);
    } finally {
      setIsLoading(false);
    }
  }, [selectedNode, hourFilter]);

  useEffect(() => {
    loadArchiveDates();
  }, [loadArchiveDates]);

  useEffect(() => {
    fetchTodayPreview();
  }, [fetchTodayPreview]);

  const handleDownloadTodayExcel = () => {
    setDownloadingTodayExcel(true);
    window.location.href = `/api/export-excel?node=${encodeURIComponent(selectedNode)}&hour_filter=${encodeURIComponent(hourFilter)}&date=today`;
    setTimeout(() => setDownloadingTodayExcel(false), 2500);
  };

  const handleDownloadTodayCsv = () => {
    setDownloadingTodayCsv(true);
    window.location.href = `/api/export?node=${encodeURIComponent(selectedNode)}&hour_filter=${encodeURIComponent(hourFilter)}&date=today`;
    setTimeout(() => setDownloadingTodayCsv(false), 2500);
  };

  const handleDownloadArchiveExcel = () => {
    if (!selectedArchiveDate) return;
    setDownloadingArchiveExcel(true);
    window.location.href = `/api/export-excel?node=${encodeURIComponent(selectedNode)}&hour_filter=${encodeURIComponent(hourFilter)}&date=${encodeURIComponent(selectedArchiveDate)}`;
    setTimeout(() => setDownloadingArchiveExcel(false), 2500);
  };

  const handleDownloadArchiveCsv = () => {
    if (!selectedArchiveDate) return;
    setDownloadingArchiveCsv(true);
    window.location.href = `/api/export?node=${encodeURIComponent(selectedNode)}&hour_filter=${encodeURIComponent(hourFilter)}&date=${encodeURIComponent(selectedArchiveDate)}`;
    setTimeout(() => setDownloadingArchiveCsv(false), 2500);
  };

  const handleSelectArchiveDate = (dateStr: string) => {
    if (dateStr >= todayStr) return;
    setSelectedArchiveDate(dateStr);
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m) {
      setCalendarMonth({ year: y, month: m - 1 });
    }
    setIsCalendarOpen(false);
  };

  const shiftCalendarMonth = (delta: number) => {
    setCalendarMonth((prev) => {
      const next = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  };

  // Month-year dropdown options (covering all recorded months + current year surrounding months)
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

  // Build 6-week (or 5-week) Sunday-first calendar grid including leading/trailing month days (like native picker)
  const calendarCells = useMemo(() => {
    const year = calendarMonth.year;
    const month = calendarMonth.month;
    const firstDay = new Date(Date.UTC(year, month, 1));
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const startOffset = firstDay.getUTCDay(); // 0=Sun..6=Sat

    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const cells: Array<{
      dateStr: string;
      dayNum: number;
      isCurrentMonth: boolean;
      dayOfWeek: number; // 0=Sun..6=Sat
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

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startRowIdx = (safePage - 1) * PAGE_SIZE;
  const visibleRows = useMemo(
    () => rows.slice(startRowIdx, startRowIdx + PAGE_SIZE),
    [rows, startRowIdx]
  );

  const selectedArchiveInfo = dateInfoMap[selectedArchiveDate];
  const pastDatesCount = useMemo(
    () => datesInfo.filter((d) => d.date < todayStr).length,
    [datesInfo, todayStr]
  );

  return (
    <div className="space-y-6 font-sans">
      {/* 1. Header & Today's Export Actions */}
      <div className="bg-white p-3.5 sm:p-5 rounded-lg shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="text-xl font-bold text-slate-800 tracking-tight">
              Data Exporter &amp; Telemetry Logs (WITA)
            </h2>
            <span className="font-mono text-[11px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-bold">
              Hari Ini: {todayStr}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Pratinjau tabel di web hanya menampilkan data <strong>hari ini</strong> agar cepat. Data hari-hari sebelumnya tersimpan terpisah per file Excel di kalender arsip.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadTodayExcel}
            className="w-full sm:w-auto touch-target bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white px-4 py-2.5 rounded-md font-semibold text-xs tracking-wide transition-all shadow-sm flex items-center justify-center gap-2 border border-emerald-700"
          >
            {downloadingTodayExcel ? (
              <>
                <Check className="w-4 h-4 text-emerald-200 animate-bounce" />
                <span>MENGUNDUH EXCEL...</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-4 h-4 text-emerald-100" />
                <span>EXPORT EXCEL HARI INI (.XLSX)</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadTodayCsv}
            className="w-full sm:w-auto touch-target bg-blue-600 hover:bg-blue-700 active:scale-95 text-white px-4 py-2.5 rounded-md font-semibold text-xs tracking-wide transition-all shadow-sm flex items-center justify-center gap-2 border border-blue-700"
          >
            {downloadingTodayCsv ? (
              <>
                <Check className="w-4 h-4 text-blue-200 animate-bounce" />
                <span>MENGUNDUH CSV...</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4 text-blue-100" />
                <span>EXPORT CSV HARI INI (.CSV)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Filters Bar */}
      <div className="bg-white p-4 rounded-lg shadow-sm border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
        {/* Node Selection */}
        <div>
          <label
            htmlFor="export-node-select"
            className="block text-slate-500 font-bold mb-1.5 uppercase tracking-wider text-[11px]"
          >
            1. Transducer Node
          </label>
          <select
            id="export-node-select"
            value={selectedNode}
            onChange={(e) => setSelectedNode(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Semua Node (All 16 Nodes)</option>
            {Array.from({ length: 16 }, (_, i) => i + 1).map((num) => (
              <option key={num} value={String(num)}>
                Node {num < 10 ? `0${num}` : num} {num <= 10 ? '(Indoor)' : num === 11 ? '(Ceiling Zone Back)' : num === 12 ? '(Ceiling Zone Front)' : '(Outdoor)'}
              </option>
            ))}
          </select>
        </div>

        {/* Hour Filter */}
        <div>
          <span className="block text-slate-500 font-bold mb-1.5 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            2. Filter Jam Operasional
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setHourFilter('8to17')}
              className={`py-2 px-2 rounded border text-center font-bold text-[11px] transition-colors ${
                hourFilter === '8to17'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                  : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              08:00 – 17:00 WITA
            </button>
            <button
              type="button"
              onClick={() => setHourFilter('all')}
              className={`py-2 px-2 rounded border text-center font-bold text-[11px] transition-colors ${
                hourFilter === 'all'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                  : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Semua Jam (24H)
            </button>
          </div>
        </div>

        {/* Mode Info: Today Only */}
        <div>
          <span className="block text-slate-500 font-bold mb-1.5 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <CalendarIcon className="w-3.5 h-3.5 text-emerald-600" />
            3. Mode Pratinjau Tabel Web
          </span>
          <div className="bg-emerald-50/70 border border-emerald-200 rounded px-3 py-2 text-emerald-900 flex items-center justify-between">
            <div>
              <div className="font-bold text-[11px]">KHUSUS HARI INI ({todayStr})</div>
              <div className="text-[10px] text-emerald-700">Data kemarin dipisah ke file arsip</div>
            </div>
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
        </div>
      </div>

      {/* 3. Compact Calendar Archive Bar (Popup Date Picker with Recorded Data Markers) */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left: Label + Date Input Trigger + Compact Popup */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-md bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                <Archive className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                  <span>Unduh Arsip Hari Sebelumnya</span>
                  <span className="font-mono text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.2 rounded font-bold">
                    {pastDatesCount} Hari Tersimpan
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Klik tanggal untuk buka kalender. Tanggal bertanda <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 align-middle mx-0.5" /> memiliki data terekam.
                </p>
              </div>
            </div>

            {/* Compact Date Field Trigger + Floating Popover Calendar */}
            <div ref={calendarContainerRef} className="relative inline-flex items-center gap-2">
              <button
                id="archive-calendar-trigger"
                type="button"
                aria-expanded={isCalendarOpen}
                aria-controls="archive-calendar-popover"
                onClick={() => setIsCalendarOpen((open) => !open)}
                className={`flex items-center justify-between gap-3 px-3 py-2 rounded-md border text-xs font-mono font-bold transition-all min-w-[170px] ${
                  isCalendarOpen
                    ? 'border-blue-600 ring-2 ring-blue-500/20 bg-white text-slate-900'
                    : 'border-slate-300 hover:border-blue-400 bg-slate-50 text-slate-800'
                }`}
              >
                <span>{formatInputDisplayDate(selectedArchiveDate)}</span>
                <CalendarIcon className="w-4 h-4 text-slate-600 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleSelectArchiveDate(yesterdayStr)}
                className={`px-2.5 py-2 rounded-md border font-mono text-[11px] font-bold transition-colors ${
                  selectedArchiveDate === yesterdayStr
                    ? 'bg-blue-600 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Kemarin
              </button>

              {/* Compact Floating Calendar Popover (matching browser date-picker look + data markers) */}
              {isCalendarOpen && (
                <div
                  id="archive-calendar-popover"
                  role="region"
                  aria-label="Kalender arsip tanggal terekam"
                  className="absolute top-full left-0 mt-2 z-50 w-[308px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 p-3.5 select-none"
                >
                  {/* Top Month Navigation */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => shiftCalendarMonth(-1)}
                      aria-label="Bulan sebelumnya"
                      className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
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
                      <ChevronDown className="w-3.5 h-3.5 text-slate-700 pointer-events-none absolute right-2" />
                    </div>

                    <button
                      type="button"
                      onClick={() => shiftCalendarMonth(1)}
                      aria-label="Bulan berikutnya"
                      className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Weekday Row (Min .. Sab) */}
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

                  {/* Compact Day Cells Grid */}
                  <div className="grid grid-cols-7 gap-1 text-xs">
                    {calendarCells.map((cell) => {
                      const info = dateInfoMap[cell.dateStr];
                      const hasData = !!info && info.count > 0;
                      const isTodayCell = cell.dateStr === todayStr;
                      const isFutureCell = cell.dateStr > todayStr;
                      const isBlocked = isTodayCell || isFutureCell;
                      const isSelected = cell.dateStr === selectedArchiveDate;
                      const isWeekend = cell.dayOfWeek === 0 || cell.dayOfWeek === 6;

                      return (
                        <button
                          key={cell.dateStr}
                          type="button"
                          disabled={isBlocked}
                          title={
                            isTodayCell
                              ? 'Hari ini (sudah tampil di tabel bawah)'
                              : hasData
                              ? `${formatDateIndonesian(cell.dateStr)} • ${info.count.toLocaleString('id-ID')} baris data`
                              : isFutureCell
                              ? 'Tanggal mendatang'
                              : `${formatDateIndonesian(cell.dateStr)} • Tidak ada data`
                          }
                          aria-label={`${formatDateIndonesian(cell.dateStr)}${
                            hasData ? `, ${info.count} baris data terekam` : ', tidak ada data'
                          }`}
                          aria-pressed={isSelected}
                          onClick={() => !isBlocked && handleSelectArchiveDate(cell.dateStr)}
                          className={`relative h-9 w-full rounded-md flex flex-col items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-blue-600 ${
                            isSelected
                              ? 'bg-blue-600 text-white font-bold ring-2 ring-blue-300 ring-offset-1'
                              : isBlocked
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
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSelectArchiveDate(yesterdayStr)}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                      >
                        Kemarin
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCalendarOpen(false)}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Selected Archive Status & Direct Download Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="font-mono text-[11px] bg-slate-50 border border-slate-200 rounded px-3 py-1.5 text-slate-700">
              <div className="font-bold text-slate-900">
                {formatDateIndonesian(selectedArchiveDate)}
              </div>
              <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                <span>
                  {selectedArchiveInfo
                    ? `${selectedArchiveInfo.count.toLocaleString('id-ID')} baris`
                    : datesLoaded
                    ? '0 baris'
                    : 'Memuat...'}
                </span>
                {selectedArchiveInfo?.archived_excel && (
                  <span className="text-emerald-700 font-bold">• Tersimpan (.xlsx)</span>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={datesLoaded && (!selectedArchiveInfo || selectedArchiveInfo.count === 0)}
              onClick={handleDownloadArchiveExcel}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:border-slate-300 disabled:cursor-not-allowed active:scale-95 text-white px-3.5 py-2 rounded-md font-bold text-xs tracking-wide transition-all shadow-sm flex items-center gap-1.5 border border-emerald-700"
            >
              {downloadingArchiveExcel ? (
                <>
                  <Check className="w-3.5 h-3.5 animate-bounce" />
                  <span>MENGUNDUH...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>EXCEL ({selectedArchiveDate})</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={datesLoaded && (!selectedArchiveInfo || selectedArchiveInfo.count === 0)}
              onClick={handleDownloadArchiveCsv}
              className="bg-white hover:bg-slate-100 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed text-blue-700 px-3 py-2 rounded-md font-bold text-xs tracking-wide transition-all flex items-center gap-1.5 border border-blue-300"
            >
              {downloadingArchiveCsv ? (
                <>
                  <Check className="w-3.5 h-3.5 animate-bounce" />
                  <span>MENGUNDUH...</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 4. KPI Statistics Pill Strip (Today Only) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs font-mono">
        <div className="bg-white p-3 rounded border border-slate-200">
          <div className="text-slate-400 text-[10px] uppercase font-bold">Total Transmisi Hari Ini</div>
          <div className="text-lg font-bold text-slate-800 mt-0.5">{rows.length.toLocaleString('id-ID')} Baris</div>
        </div>
        <div className="bg-blue-50/60 p-3 rounded border border-blue-200">
          <div className="text-blue-600 text-[10px] uppercase font-bold">Rata-rata Terkoreksi</div>
          <div className="text-lg font-bold text-blue-900 mt-0.5">{(summary.avg_corrected_lux ?? summary.avg_lux).toFixed(2)} lx</div>
          <div className="text-[10px] text-slate-500">Raw: {summary.avg_lux.toFixed(2)} lx</div>
        </div>
        <div className="bg-emerald-50/60 p-3 rounded border border-emerald-200">
          <div className="text-emerald-700 text-[10px] uppercase font-bold">
            {selectedNode === '11' || selectedNode === '12' ? 'Rata-rata Dimmer' : 'Rata-rata Tegangan'}
          </div>
          <div className="text-lg font-bold text-emerald-900 mt-0.5">
            {summary.avg_volt.toFixed(selectedNode === '11' || selectedNode === '12' ? 1 : 2)} {selectedNode === '11' || selectedNode === '12' ? '%' : 'V'}
          </div>
        </div>
        <div className="bg-amber-50/60 p-3 rounded border border-amber-200">
          <div className="text-amber-700 text-[10px] uppercase font-bold">Maksimum Terkoreksi</div>
          <div className="text-lg font-bold text-amber-900 mt-0.5">{(summary.max_corrected_lux ?? summary.max_lux).toFixed(2)} lx</div>
          <div className="text-[10px] text-slate-500">Raw: {summary.max_lux.toFixed(2)} lx</div>
        </div>
        <div className="bg-purple-50/60 p-3 rounded border border-purple-200">
          <div className="text-purple-700 text-[10px] uppercase font-bold">Minimum Terkoreksi</div>
          <div className="text-lg font-bold text-purple-900 mt-0.5">{(summary.min_corrected_lux ?? summary.min_lux).toFixed(2)} lx</div>
          <div className="text-[10px] text-slate-500">Raw: {summary.min_lux.toFixed(2)} lx</div>
        </div>
      </div>

      {/* 5. Live Spreadsheet Preview Table (Today Only, Fast Paginated) */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-300 overflow-hidden font-sans">
        <div className="bg-slate-100/80 px-4 py-2.5 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-slate-700 font-mono text-xs">
          <span id="excel-preview-caption" className="font-bold flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Pratinjau Tabel Excel / CSV — Khusus Hari Ini ({todayStr} WITA)
          </span>

          <div className="flex items-center gap-3">
            {rows.length > 0 && (
              <span className="text-[11px] text-slate-500">
                Menampilkan {startRowIdx + 1}–{Math.min(startRowIdx + PAGE_SIZE, rows.length)} dari{' '}
                <strong className="text-slate-800">{rows.length.toLocaleString('id-ID')}</strong> baris
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                fetchTodayPreview();
                loadArchiveDates();
              }}
              className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 font-bold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="excel-preview-caption"
          className="overflow-x-auto max-h-[560px] overflow-y-auto"
        >
          <table className="w-full text-xs border-collapse border border-slate-300 font-sans">
            <caption className="sr-only">
              Pratinjau tabel Excel khusus data hari ini {todayStr} WITA
            </caption>
            <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#cbd5e1]">
              <tr className="border-b border-slate-300 text-slate-900 font-bold text-center">
                <th scope="col" className="border border-slate-300 px-3 py-2 w-14">No</th>
                <th scope="col" className="border border-slate-300 px-4 py-2">Waktu Terima Server</th>
                <th scope="col" className="border border-slate-300 px-3 py-2 w-16">Node</th>
                <th scope="col" className="border border-slate-300 px-3 py-2 w-24">Jam Sensor</th>
                <th scope="col" className="border border-slate-300 px-4 py-2 text-right">Intensitas Cahaya (lx)</th>
                <th scope="col" className="border border-slate-300 px-4 py-2 text-right bg-emerald-50 text-emerald-950">Intensitas Terkoreksi (lx)</th>
                <th scope="col" className="border border-slate-300 px-4 py-2 text-right">
                  {selectedNode === '11' || selectedNode === '12' ? 'Power Dimmer (%)' : 'Tegangan Baterai (V)'}
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-400 font-mono">
                    {isLoading
                      ? 'Memuat data hari ini...'
                      : `Belum ada data terekam untuk hari ini (${todayStr}) pada filter yang dipilih.`}
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, idx) => (
                  <tr
                    key={`${row[0]}-${idx}`}
                    className="hover:bg-slate-50 transition-colors border-b border-slate-200"
                  >
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono text-slate-600">
                      {row[0]}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-center font-mono text-slate-800">
                      {row[1]}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono text-slate-800">
                      {row[2]}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono text-slate-800">
                      {row[3]}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-medium text-slate-700">
                      {typeof row[4] === 'number' ? row[4].toFixed(2) : row[4]}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/35">
                      {typeof row[5] === 'number' ? row[5].toFixed(2) : row[5]}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-medium text-slate-900">
                      {typeof row[6] === 'number'
                        ? (selectedNode === '11' || selectedNode === '12' || row[2] === 11 || row[2] === 12
                            ? `${row[6]}%`
                            : row[6].toFixed(2))
                        : row[6]}
                    </td>
                  </tr>
                ))
              )}

              {/* Exact Styled Footer Rows in Light Blue (#D9E1F2) */}
              {rows.length > 0 && (
                <>
                  <tr className="bg-[#D9E1F2] border-t-2 border-slate-400 font-bold text-slate-900">
                    <td colSpan={4} className="border border-slate-300 px-4 py-1.5 text-right font-sans">
                      Rata-rata
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.avg_lux.toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold text-emerald-900">
                      {(summary.avg_corrected_lux ?? summary.avg_lux).toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.avg_volt.toFixed(selectedNode === '11' || selectedNode === '12' ? 1 : 2)}
                      {selectedNode === '11' || selectedNode === '12' ? '%' : ''}
                    </td>
                  </tr>

                  <tr className="bg-[#D9E1F2] border-t border-slate-300 font-bold text-slate-900">
                    <td colSpan={4} className="border border-slate-300 px-4 py-1.5 text-right font-sans">
                      Maksimum
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.max_lux.toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold text-emerald-900">
                      {(summary.max_corrected_lux ?? summary.max_lux).toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.max_volt.toFixed(selectedNode === '11' || selectedNode === '12' ? 1 : 2)}
                      {selectedNode === '11' || selectedNode === '12' ? '%' : ''}
                    </td>
                  </tr>

                  <tr className="bg-[#D9E1F2] border-t border-slate-300 font-bold text-slate-900">
                    <td colSpan={4} className="border border-slate-300 px-4 py-1.5 text-right font-sans">
                      Minimum
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.min_lux.toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold text-emerald-900">
                      {(summary.min_corrected_lux ?? summary.min_lux).toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.min_volt.toFixed(selectedNode === '11' || selectedNode === '12' ? 1 : 2)}
                      {selectedNode === '11' || selectedNode === '12' ? '%' : ''}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Fast Pagination Controls for Today's Rows */}
        {totalPages > 1 && (
          <div className="bg-slate-50 px-4 py-2.5 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <span className="text-slate-600">
              Halaman <strong>{safePage}</strong> dari <strong>{totalPages}</strong> ({PAGE_SIZE} baris/halaman)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage(1)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold"
              >
                Awal
              </button>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold"
              >
                Berikutnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold"
              >
                Terakhir
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
