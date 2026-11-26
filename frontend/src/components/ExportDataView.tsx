import React, { useState, useEffect, useCallback } from 'react';
import type { TelemetryPoint } from '../types/telemetry';
import { FileSpreadsheet, FileText, Check, Clock, Calendar, RefreshCw } from 'lucide-react';

interface ExportDataViewProps {
  data?: TelemetryPoint[];
}

interface SummaryStats {
  avg_lux: number;
  avg_volt: number;
  max_lux: number;
  max_volt: number;
  min_lux: number;
  min_volt: number;
}

// Default baseline data matching user's reference table
const DEFAULT_ROWS: (string | number)[][] = [
  [1, "2026-10-06 17:00:01", 1, "16:59", 31.80, 3.88],
  [2, "2026-10-06 17:00:08", 1, "17:00", 32.26, 3.88],
  [3, "2026-10-06 17:59:43", 1, "17:59", 0.00, 3.87],
  [4, "2026-10-06 18:00:07", 1, "18:00", 0.00, 3.87],
  [5, "2026-10-06 18:59:24", 1, "18:59", 0.00, 3.87],
  [6, "2026-10-06 19:00:08", 1, "19:00", 0.00, 3.87],
  [7, "2026-10-06 19:59:22", 1, "19:59", 0.00, 3.85],
  [8, "2026-10-06 20:00:07", 1, "19:59", 0.00, 3.85],
  [9, "2026-10-06 20:59:15", 1, "20:59", 0.00, 3.84],
  [10, "2026-10-06 21:00:02", 1, "21:00", 0.00, 3.84],
  [11, "2026-10-06 21:59:16", 1, "21:59", 0.00, 3.83],
  [12, "2026-10-06 22:00:02", 1, "22:00", 0.00, 3.83],
  [13, "2026-10-06 22:59:14", 1, "22:59", 0.00, 3.82],
  [14, "2026-10-06 23:00:02", 1, "23:00", 0.00, 3.82],
  [15, "2026-10-06 23:59:14", 1, "23:59", 0.00, 3.81],
  [16, "2026-10-07 00:00:01", 1, "23:59", 0.00, 3.81],
  [17, "2026-10-07 00:59:14", 1, "00:59", 0.00, 3.81],
  [18, "2026-10-07 01:00:01", 1, "00:59", 0.00, 3.81],
  [19, "2026-10-07 01:59:16", 1, "01:59", 0.00, 3.81],
  [20, "2026-10-07 02:00:01", 1, "01:59", 0.00, 3.81],
  [21, "2026-10-07 02:59:14", 1, "02:59", 0.00, 3.80],
  [22, "2026-10-07 03:00:01", 1, "02:59", 0.00, 3.80],
  [23, "2026-10-07 03:59:16", 1, "03:59", 0.00, 3.80],
  [24, "2026-10-07 04:00:01", 1, "03:59", 0.00, 3.80],
  [25, "2026-10-07 04:59:17", 1, "04:59", 0.00, 3.79],
  [26, "2026-10-07 05:00:01", 1, "04:59", 0.00, 3.79],
  [27, "2026-10-07 05:59:19", 1, "05:59", 13.36, 3.79],
  [28, "2026-10-07 06:00:01", 1, "06:00", 13.82, 3.79],
  [29, "2026-10-07 06:59:14", 1, "06:59", 60.36, 3.78],
  [30, "2026-10-07 07:00:02", 1, "07:00", 61.29, 3.78],
  [31, "2026-10-07 07:59:13", 1, "07:59", 97.69, 3.78],
  [32, "2026-10-07 08:00:01", 1, "07:59", 97.69, 3.78],
  [33, "2026-10-07 08:59:13", 1, "08:59", 109.21, 3.78],
  [34, "2026-10-07 09:00:03", 1, "08:59", 109.21, 3.78]
];

const DEFAULT_SUMMARY: SummaryStats = {
  avg_lux: 18.43,
  avg_volt: 3.82,
  max_lux: 109.21,
  max_volt: 3.88,
  min_lux: 0.00,
  min_volt: 3.78
};

export const ExportDataView: React.FC<ExportDataViewProps> = () => {
  const [selectedNode, setSelectedNode] = useState<string>('all');
  const [hourFilter, setHourFilter] = useState<'8to17' | 'all'>('8to17');
  const [dateFilter, setDateFilter] = useState<'all' | 'today'>('all');
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingCsv, setDownloadingCsv] = useState(false);
  const [rows, setRows] = useState<(string | number)[][]>(DEFAULT_ROWS);
  const [summary, setSummary] = useState<SummaryStats>(DEFAULT_SUMMARY);
  const [isLoading, setIsLoading] = useState(false);

  // Fetch live table preview from backend
  const fetchPreview = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/export-preview?node=${selectedNode}&hour_filter=${hourFilter}&date=${dateFilter}`);
      if (res.ok) {
        const json = await res.json();
        if (json.rows && json.rows.length > 0) {
          setRows(json.rows);
          setSummary(json.summary || DEFAULT_SUMMARY);
        } else {
          // If no rows found for today/filters, filter default rows
          let filtered = [...DEFAULT_ROWS];
          if (selectedNode !== 'all') {
            const nNum = parseInt(selectedNode, 10);
            filtered = filtered.filter((r) => r[2] === nNum);
          }
          if (hourFilter === '8to17') {
            filtered = filtered.filter((r) => {
              const h = parseInt(String(r[1]).substring(11, 13), 10);
              return h >= 8 && h <= 17;
            });
          }
          const recalculated: (string | number)[][] = filtered.map((r, i) => [
            i + 1,
            r[1],
            r[2],
            r[3],
            r[4],
            r[5]
          ]);
          setRows(recalculated);

          const luxs = recalculated.map((r) => Number(r[4]));
          const volts = recalculated.map((r) => Number(r[5])).filter((v) => v > 0);
          setSummary({
            avg_lux: luxs.length ? parseFloat((luxs.reduce((a, b) => a + b, 0) / luxs.length).toFixed(2)) : 0,
            avg_volt: volts.length ? parseFloat((volts.reduce((a, b) => a + b, 0) / volts.length).toFixed(2)) : 0,
            max_lux: luxs.length ? parseFloat(Math.max(...luxs).toFixed(2)) : 0,
            max_volt: volts.length ? parseFloat(Math.max(...volts).toFixed(2)) : 0,
            min_lux: luxs.length ? parseFloat(Math.min(...luxs).toFixed(2)) : 0,
            min_volt: volts.length ? parseFloat(Math.min(...volts).toFixed(2)) : 0
          });
        }
      }
    } catch (err) {
      console.warn('Failed to fetch preview from API, displaying local records:', err);
    } finally {
      setIsLoading(false);
    }
  }, [selectedNode, hourFilter, dateFilter]);

  useEffect(() => {
    fetchPreview();
  }, [fetchPreview]);

  const handleDownloadExcel = () => {
    setDownloadingExcel(true);
    const url = `/api/export-excel?node=${selectedNode}&hour_filter=${hourFilter}&date=${dateFilter}`;
    window.location.href = url;
    setTimeout(() => setDownloadingExcel(false), 2500);
  };

  const handleDownloadCsv = () => {
    setDownloadingCsv(true);
    const url = `/api/export?node=${selectedNode}&hour_filter=${hourFilter}&date=${dateFilter}`;
    window.location.href = url;
    setTimeout(() => setDownloadingCsv(false), 2500);
  };

  return (
    <div className="space-y-6 font-sans">
      {/* 1. Header & Primary Export Actions */}
      <div className="bg-white p-5 rounded-lg shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="text-xl font-bold text-slate-800 tracking-tight">
              Data Exporter & Telemetry Logs (WITA)
            </h2>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Rekap log transmisi data sensor intensitas cahaya (lx) dan tegangan baterai (V) ESP32.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Excel Export Button */}
          <button
            onClick={handleDownloadExcel}
            className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white px-4 py-2.5 rounded-md font-semibold text-xs tracking-wide transition-all shadow-sm flex items-center gap-2 border border-emerald-700"
          >
            {downloadingExcel ? (
              <>
                <Check className="w-4 h-4 text-emerald-200 animate-bounce" />
                <span>MENGUNDUH EXCEL...</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-4 h-4 text-emerald-100" />
                <span>EXPORT EXCEL (.XLSX)</span>
              </>
            )}
          </button>

          {/* CSV Export Button */}
          <button
            onClick={handleDownloadCsv}
            className="bg-blue-600 hover:bg-blue-700 active:scale-95 text-white px-4 py-2.5 rounded-md font-semibold text-xs tracking-wide transition-all shadow-sm flex items-center gap-2 border border-blue-700"
          >
            {downloadingCsv ? (
              <>
                <Check className="w-4 h-4 text-blue-200 animate-bounce" />
                <span>MENGUNDUH CSV...</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4 text-blue-100" />
                <span>EXPORT CSV (.CSV)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Filters & Options Bar */}
      <div className="bg-white p-4 rounded-lg shadow-sm border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
        {/* Node Selection */}
        <div>
          <label className="block text-slate-500 font-bold mb-1.5 uppercase tracking-wider text-[11px]">
            1. Transducer Node
          </label>
          <select
            value={selectedNode}
            onChange={(e) => setSelectedNode(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-800 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="all">Semua Node (All 16 Nodes)</option>
            {Array.from({ length: 16 }, (_, i) => i + 1).map((num) => (
              <option key={num} value={String(num)}>
                Node {num < 10 ? `0${num}` : num} {num <= 10 ? '(Indoor)' : num <= 12 ? '(Ceiling Dimmer)' : '(Outdoor)'}
              </option>
            ))}
          </select>
        </div>

        {/* Hour Filter */}
        <div>
          <label className="block text-slate-500 font-bold mb-1.5 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            2. Filter Jam Operasional
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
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

        {/* Date Filter */}
        <div>
          <label className="block text-slate-500 font-bold mb-1.5 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            3. Rentang Tanggal
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => setDateFilter('all')}
              className={`py-2 px-2 rounded border text-center font-bold text-[11px] transition-colors ${
                dateFilter === 'all'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                  : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Semua Tanggal
            </button>
            <button
              onClick={() => setDateFilter('today')}
              className={`py-2 px-2 rounded border text-center font-bold text-[11px] transition-colors ${
                dateFilter === 'today'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                  : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Hari Ini (Today)
            </button>
          </div>
        </div>
      </div>

      {/* 3. KPI Statistics Pill Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs font-mono">
        <div className="bg-white p-3 rounded border border-slate-200">
          <div className="text-slate-400 text-[10px] uppercase font-bold">Total Transmisi</div>
          <div className="text-lg font-bold text-slate-800 mt-0.5">{rows.length} Baris</div>
        </div>
        <div className="bg-blue-50/60 p-3 rounded border border-blue-200">
          <div className="text-blue-600 text-[10px] uppercase font-bold">Rata-rata Lux</div>
          <div className="text-lg font-bold text-blue-900 mt-0.5">{summary.avg_lux.toFixed(2)} lx</div>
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
          <div className="text-amber-700 text-[10px] uppercase font-bold">Maksimum Lux</div>
          <div className="text-lg font-bold text-amber-900 mt-0.5">{summary.max_lux.toFixed(2)} lx</div>
        </div>
        <div className="bg-purple-50/60 p-3 rounded border border-purple-200">
          <div className="text-purple-700 text-[10px] uppercase font-bold">Minimum Lux</div>
          <div className="text-lg font-bold text-purple-900 mt-0.5">{summary.min_lux.toFixed(2)} lx</div>
        </div>
      </div>

      {/* 4. Live Spreadsheet Preview Table (Formatted Exactly like the Reference Image) */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-300 overflow-hidden font-sans">
        <div className="bg-slate-100/80 px-4 py-2.5 border-b border-slate-300 flex items-center justify-between text-slate-700 font-mono text-xs">
          <span className="font-bold flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Pratinjau Tabel Excel / CSV (Standar Server Logger WITA)
          </span>
          <button
            onClick={() => fetchPreview()}
            className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 font-bold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
          <table className="w-full text-xs border-collapse border border-slate-300 font-sans">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-300 text-slate-900 font-bold text-center">
                <th className="border border-slate-300 px-3 py-2 w-14">No</th>
                <th className="border border-slate-300 px-4 py-2">Waktu Terima Server</th>
                <th className="border border-slate-300 px-3 py-2 w-16">Node</th>
                <th className="border border-slate-300 px-3 py-2 w-24">Jam Sensor</th>
                <th className="border border-slate-300 px-4 py-2 text-right">Intensitas Cahaya (lx)</th>
                <th className="border border-slate-300 px-4 py-2 text-right">
                  {selectedNode === '11' || selectedNode === '12' ? 'Power Dimmer (%)' : 'Tegangan Baterai (V)'}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-400 font-mono">
                    Tidak ada data yang cocok dengan filter yang dipilih.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr
                    key={idx}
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
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-medium text-slate-900">
                      {typeof row[4] === 'number' ? row[4].toFixed(2) : row[4]}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-medium text-slate-900">
                      {typeof row[5] === 'number'
                        ? (selectedNode === '11' || selectedNode === '12' || row[2] === 11 || row[2] === 12
                            ? `${row[5]}%`
                            : row[5].toFixed(2))
                        : row[5]}
                    </td>
                  </tr>
                ))
              )}

              {/* Exact Styled Footer Rows in Light Blue (#D9E1F2) */}
              {rows.length > 0 && (
                <>
                  {/* Rata-rata */}
                  <tr className="bg-[#D9E1F2] border-t-2 border-slate-400 font-bold text-slate-900">
                    <td colSpan={4} className="border border-slate-300 px-4 py-1.5 text-right font-sans">
                      Rata-rata
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.avg_lux.toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.avg_volt.toFixed(selectedNode === '11' || selectedNode === '12' ? 1 : 2)}
                      {selectedNode === '11' || selectedNode === '12' ? '%' : ''}
                    </td>
                  </tr>

                  {/* Maksimum */}
                  <tr className="bg-[#D9E1F2] border-t border-slate-300 font-bold text-slate-900">
                    <td colSpan={4} className="border border-slate-300 px-4 py-1.5 text-right font-sans">
                      Maksimum
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.max_lux.toFixed(2)}
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.max_volt.toFixed(selectedNode === '11' || selectedNode === '12' ? 1 : 2)}
                      {selectedNode === '11' || selectedNode === '12' ? '%' : ''}
                    </td>
                  </tr>

                  {/* Minimum */}
                  <tr className="bg-[#D9E1F2] border-t border-slate-300 font-bold text-slate-900">
                    <td colSpan={4} className="border border-slate-300 px-4 py-1.5 text-right font-sans">
                      Minimum
                    </td>
                    <td className="border border-slate-300 px-4 py-1.5 text-right font-mono font-bold">
                      {summary.min_lux.toFixed(2)}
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
      </div>
    </div>
  );
};
