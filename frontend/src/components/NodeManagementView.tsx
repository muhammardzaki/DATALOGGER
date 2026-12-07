import React, { useState, useEffect } from 'react';
import { NODES_LIST } from '../data/nodesData';
import type { TelemetryPoint, NodeMeta } from '../types/telemetry';
import {
  Search,
  Filter,
  CheckCircle2,
  Battery,
  Zap,
  Clock,
  Power,
  PowerOff,
  CheckCheck,
  RefreshCw,
  Radio,
  Send,
} from 'lucide-react';
import {
  toggleNodeEnabled,
  disableUnavailableNodes,
  enableAllNodes,
  fetchLoggerInterval,
  setLoggerInterval,
  pollNodes,
} from '../services/api';

interface NodeManagementViewProps {
  latestPoint?: TelemetryPoint;
  nodesList?: NodeMeta[];
  onRefreshNodes?: () => void;
}

export const NodeManagementView: React.FC<NodeManagementViewProps> = ({
  latestPoint,
  nodesList = NODES_LIST,
  onRefreshNodes,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'indoor' | 'ceiling' | 'outdoor'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'disabled'>('all');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // ESP-NOW OTA Logger Interval & Polling States
  const [loggerInterval, setLoggerIntervalState] = useState<number>(60);
  const [isUpdatingInterval, setIsUpdatingInterval] = useState(false);
  const [pollTarget, setPollTarget] = useState<number>(0);
  const [isPolling, setIsPolling] = useState(false);

  useEffect(() => {
    let isMounted = true;
    fetchLoggerInterval().then((res) => {
      if (isMounted && res.success) {
        setLoggerIntervalState(res.interval_minutes);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSetInterval = async (val: number) => {
    setIsUpdatingInterval(true);
    try {
      const res = await setLoggerInterval(val);
      if (res.success) {
        setLoggerIntervalState(val);
        showNotification(res.message || `Interval node sensor berhasil diatur ke ${val} menit`);
      } else {
        showNotification(res.error || 'Gagal mengubah interval logger', 'error');
      }
    } catch (err: any) {
      showNotification(`Error: ${err?.message || 'Gagal'}`, 'error');
    } finally {
      setIsUpdatingInterval(false);
    }
  };

  const handleManualPoll = async () => {
    setIsPolling(true);
    try {
      const res = await pollNodes(pollTarget);
      if (res.success) {
        showNotification(res.message || `Perintah POLL berhasil dikirim ke Node ${pollTarget}`);
      } else {
        showNotification(res.error || 'Gagal mengirim perintah POLL', 'error');
      }
    } catch (err: any) {
      showNotification(`Error: ${err?.message || 'Gagal'}`, 'error');
    } finally {
      setIsPolling(false);
    }
  };

  const enabledNodes = nodesList.filter((n) => n.enabled !== false);
  const disabledNodes = nodesList.filter((n) => n.enabled === false);
  const onlineNodesCount = enabledNodes.filter((n) => n.status === 'ONLINE' && !!n.last_seen).length;

  const showNotification = (msg: string, type: 'success' | 'error' = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const handleToggle = async (nodeId: string, currentEnabled: boolean) => {
    setActionLoading(nodeId);
    try {
      const res = await toggleNodeEnabled(nodeId, !currentEnabled);
      if (res.success) {
        showNotification(`Node ${nodeId.replace('_', '-')} berhasil di-${!currentEnabled ? 'aktifkan' : 'nonaktifkan'}`);
        if (onRefreshNodes) onRefreshNodes();
      } else {
        showNotification(`Gagal mengubah status: ${res.error || 'Terjadi kesalahan'}`, 'error');
      }
    } catch (err: any) {
      showNotification(`Error: ${err?.message || 'Gagal'}`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDisableUnavailable = async () => {
    setActionLoading('bulk');
    try {
      const res = await disableUnavailableNodes();
      if (res.success) {
        showNotification(`${res.disabled_count || 0} node tanpa data berhasil dinonaktifkan`);
        if (onRefreshNodes) onRefreshNodes();
      } else {
        showNotification(`Gagal: ${res.error || 'Terjadi kesalahan'}`, 'error');
      }
    } catch (err: any) {
      showNotification(`Error: ${err?.message || 'Gagal'}`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleEnableAll = async () => {
    setActionLoading('bulk');
    try {
      const res = await enableAllNodes();
      if (res.success) {
        showNotification('Semua 16 node berhasil diaktifkan kembali');
        if (onRefreshNodes) onRefreshNodes();
      } else {
        showNotification(`Gagal: ${res.error || 'Terjadi kesalahan'}`, 'error');
      }
    } catch (err: any) {
      showNotification(`Error: ${err?.message || 'Gagal'}`);
    } finally {
      setActionLoading(null);
    }
  };

  const filtered = nodesList.filter((node) => {
    const isEnabled = node.enabled !== false;
    const matchesSearch =
      node.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      node.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      node.sensor.toLowerCase().includes(searchTerm.toLowerCase()) ||
      node.mac.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesType = filterType === 'all' || node.type === filterType;
    const matchesStatus =
      filterStatus === 'all' ||
      (filterStatus === 'active' && isEnabled) ||
      (filterStatus === 'disabled' && !isEnabled);

    return matchesSearch && matchesType && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Title & Fleet Health Summary */}
      <div className="bg-surface-container-lowest p-5 rounded shadow-sm border border-outline-variant/30 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-primary"></span>
            <h2 className="font-sans text-lg font-bold text-on-surface">
              ESP32 Transducer Fleet & Node Configuration
            </h2>
          </div>
          <p className="font-mono text-xs text-on-surface-variant mt-0.5">
            Manajemen Status Node • Nonaktifkan node yang tidak terpasang untuk menjaga akurasi metrik fleet
          </p>
        </div>

        {/* Status Pills & Quick Actions */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <div className="bg-surface-container-low px-3 py-1.5 rounded border border-outline-variant/20 flex items-center gap-1.5">
            <span className="text-on-surface-variant">TOTAL:</span>
            <span className="font-bold text-on-surface">{nodesList.length}</span>
          </div>

          <div className="bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded border border-emerald-200 flex items-center gap-1.5 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
            <span>{enabledNodes.length} AKTIF</span>
          </div>

          {disabledNodes.length > 0 && (
            <div className="bg-slate-100 text-slate-700 px-3 py-1.5 rounded border border-slate-300 flex items-center gap-1.5 font-semibold">
              <PowerOff className="w-3.5 h-3.5 text-slate-500" />
              <span>{disabledNodes.length} NONAKTIF</span>
            </div>
          )}

          <div
            className={`px-3 py-1.5 rounded font-bold border flex items-center gap-1.5 ${
              onlineNodesCount === enabledNodes.length && enabledNodes.length > 0
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-amber-50 text-amber-800 border-amber-300'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              {onlineNodesCount} / {enabledNodes.length} ONLINE
            </span>
          </div>

          {/* Quick Bulk Action Buttons */}
          <div className="flex items-center gap-1.5 ml-0 sm:ml-2">
            <button
              onClick={handleDisableUnavailable}
              disabled={actionLoading !== null}
              className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-3 py-1.5 rounded font-bold transition-all shadow-xs flex items-center gap-1.5"
              title="Nonaktifkan semua node yang berstatus UNAVAILABLE / belum mengirim data"
            >
              <PowerOff className="w-3.5 h-3.5" />
              <span>DISABLE UNAVAILABLE</span>
            </button>

            <button
              onClick={handleEnableAll}
              disabled={actionLoading !== null}
              className="bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface px-3 py-1.5 rounded font-semibold transition-all flex items-center gap-1.5"
              title="Aktifkan kembali seluruh 16 node"
            >
              <CheckCheck className="w-3.5 h-3.5 text-primary" />
              <span>AKTIFKAN SEMUA</span>
            </button>
          </div>
        </div>
      </div>

      {/* Notification Banner */}
      {notification && (
        <div
          className={`p-3 rounded border font-mono text-xs flex items-center gap-2 animate-fadeIn transition-all ${
            notification.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-semibold">{notification.msg}</span>
        </div>
      )}

      {/* ESP-NOW Wireless Node Management (Interval & Manual Poll) */}
      <div className="bg-surface-container-lowest rounded-lg border border-outline-variant/30 shadow-xs p-4 flex flex-col md:flex-row gap-5 items-stretch justify-between font-sans">
        {/* Left column: Interval Setting */}
        <div className="flex-1 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded bg-teal-500/20 text-teal-700">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-xs font-mono uppercase tracking-wider text-slate-800 flex items-center gap-2">
                Interval Transmisi Node Logger (ESP-NOW OTA)
                <span className="font-mono text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded font-bold">
                  SET_INT
                </span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Atur frekuensi bangun & lapor node sensor (ID 1-10 & 13-16). Dibalaskan otomatis ke node saat melapor (piggyback).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {[
              { val: 1, label: '1 Menit', desc: 'Fast Test' },
              { val: 5, label: '5 Menit', desc: 'Responsif' },
              { val: 10, label: '10 Menit', desc: 'Sedang' },
              { val: 30, label: '30 Menit', desc: 'Hemat Baterai' },
              { val: 60, label: '60 Menit (Normal)', desc: 'Rata-rata 30m+60m' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => handleSetInterval(opt.val)}
                disabled={isUpdatingInterval}
                className={`px-3 py-1.5 rounded-lg border text-left font-mono transition-all flex flex-col ${
                  loggerInterval === opt.val
                    ? 'bg-teal-600 border-teal-700 text-white shadow-xs font-bold'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <span className="text-xs">{opt.label}</span>
                <span className={`text-[9px] ${loggerInterval === opt.val ? 'text-teal-100' : 'text-slate-400'}`}>
                  {opt.desc}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Divider */}
        <div className="hidden md:block w-px bg-slate-200/80 my-1" />

        {/* Right column: Manual Poll / Force Read */}
        <div className="w-full md:w-80 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded bg-blue-500/20 text-blue-700">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-xs font-mono uppercase tracking-wider text-slate-800 flex items-center gap-2">
                Paksa Baca Sensor (POLL)
                <span className="font-mono text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded font-bold">
                  force_read
                </span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Picu sensor langsung mengambil & mengirimkan data saat ini via ESP-NOW.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <select
              value={pollTarget}
              onChange={(e) => setPollTarget(parseInt(e.target.value, 10))}
              className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs font-mono font-medium text-slate-800 focus:outline-hidden focus:border-blue-500 flex-1"
            >
              <option value={0}>Semua Node (Broadcast 0)</option>
              {nodesList.map((n) => (
                <option key={n.id} value={n.channelNum}>
                  {n.id.replace('_', '-')} ({n.name})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleManualPoll}
              disabled={isPolling}
              className="bg-blue-600 hover:bg-blue-700 active:scale-95 disabled:opacity-50 text-white font-mono font-bold px-3 py-1.5 rounded text-xs tracking-wider transition-all flex items-center gap-1.5 shrink-0 shadow-xs border border-blue-700"
            >
              {isPolling ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>POLL...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>KIRIM POLL</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 transform -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by ID, name, sensor, MAC..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-surface-container-low border border-outline-variant/30 rounded font-mono text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:outline-hidden focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs w-full md:w-auto">
          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-surface-container-low p-0.5 rounded border border-outline-variant/20">
            <button
              onClick={() => setFilterStatus('all')}
              className={`px-2.5 py-1 rounded transition-colors ${
                filterStatus === 'all'
                  ? 'bg-surface-container-lowest font-bold text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Semua ({nodesList.length})
            </button>
            <button
              onClick={() => setFilterStatus('active')}
              className={`px-2.5 py-1 rounded transition-colors ${
                filterStatus === 'active'
                  ? 'bg-emerald-600 font-bold text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Aktif ({enabledNodes.length})
            </button>
            <button
              onClick={() => setFilterStatus('disabled')}
              className={`px-2.5 py-1 rounded transition-colors ${
                filterStatus === 'disabled'
                  ? 'bg-slate-700 font-bold text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Nonaktif ({disabledNodes.length})
            </button>
          </div>

          {/* Type Filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-on-surface-variant" />
            {(['all', 'indoor', 'ceiling', 'outdoor'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={`px-2.5 py-1 rounded capitalize font-semibold transition-colors ${
                  filterType === t
                    ? 'bg-primary text-white shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table of Nodes */}
      <div className="bg-surface-container-lowest rounded shadow-sm border border-outline-variant/30 overflow-x-auto">
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-surface-container-low/70 border-b border-outline-variant/30 text-on-surface-variant text-[11px] uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4">Channel ID</th>
              <th className="py-3 px-4">Tag / Nama</th>
              <th className="py-3 px-4">Sensor IC</th>
              <th className="py-3 px-4">Power</th>
              <th className="py-3 px-4">MAC Address</th>
              <th className="py-3 px-4">RSSI</th>
              <th className="py-3 px-4">Last Rx</th>
              <th className="py-3 px-4 text-right">Live Lux</th>
              <th className="py-3 px-4 text-center">Status</th>
              <th className="py-3 px-4 text-center">Kontrol Node</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/20">
            {filtered.map((node) => {
              const isEnabled = node.enabled !== false;
              const isOnline = isEnabled && node.status === 'ONLINE' && !!node.last_seen;
              const rawLux =
                isOnline
                  ? node.current_lux !== undefined
                    ? node.current_lux
                    : latestPoint
                    ? Number(latestPoint[node.id] || 0)
                    : 0
                  : 0;
              const isOutdoor = node.type === 'outdoor';

              let luxDisplay = '0.0 lx';
              if (isOnline) {
                if (isOutdoor) {
                  luxDisplay = `${rawLux.toLocaleString()} lx`;
                } else {
                  luxDisplay = rawLux < 100 ? `${rawLux.toFixed(2)} lx` : `${rawLux.toFixed(1)} lx`;
                }
              }

              const isLoadingThis = actionLoading === node.id;

              return (
                <tr
                  key={node.id}
                  className={`transition-colors ${
                    !isEnabled
                      ? 'bg-slate-100/60 opacity-65 hover:bg-slate-100'
                      : isOnline
                      ? 'hover:bg-surface-container-low/40'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  {/* Channel ID */}
                  <td className="py-2.5 px-4 font-bold flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: !isEnabled ? '#94a3b8' : isOnline ? node.color : '#cbd5e1' }}
                    ></span>
                    <span
                      className={!isEnabled ? 'line-through text-slate-400' : ''}
                      style={{ color: !isEnabled ? '#94a3b8' : isOnline ? node.color : '#64748b' }}
                    >
                      {node.id.replace('_', '-')}
                    </span>
                  </td>

                  {/* Name */}
                  <td className="py-2.5 px-4 text-on-surface font-sans font-medium text-xs max-w-xs truncate">
                    <span className={!isEnabled ? 'text-slate-400' : ''}>{node.name}</span>
                  </td>

                  {/* Sensor IC */}
                  <td className="py-2.5 px-4">
                    <span className="bg-surface-container px-2 py-0.5 rounded font-semibold text-[10px]">
                      {node.sensor}
                    </span>
                  </td>

                  {/* Power Source */}
                  <td className="py-2.5 px-4">
                    {node.power === 'battery' ? (
                      <span className={`flex items-center gap-1 ${isOnline ? 'text-tertiary' : 'text-slate-400'}`}>
                        <Battery className="w-3.5 h-3.5" />
                        <span>{isOnline && node.voltage > 0 ? `${node.voltage.toFixed(2)}V LiFePO4` : '0.00V'}</span>
                      </span>
                    ) : (
                      <span className={`flex items-center gap-1 ${isOnline ? 'text-amber-600' : 'text-slate-400'}`}>
                        <Zap className="w-3.5 h-3.5" />
                        <span>{isOnline && node.voltage > 0 ? `${node.voltage.toFixed(2)}V Mains` : '0.00V'}</span>
                      </span>
                    )}
                  </td>

                  {/* MAC */}
                  <td className="py-2.5 px-4 text-on-surface-variant text-[11px]">
                    {node.mac}
                  </td>

                  {/* RSSI */}
                  <td className={`py-2.5 px-4 font-semibold ${isOnline ? 'text-tertiary' : 'text-slate-400'}`}>
                    {isOnline ? `${node.rssi} dBm` : '—'}
                  </td>

                  {/* Last Seen */}
                  <td className="py-2.5 px-4">
                    {isOnline && node.last_seen ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[10px] font-bold border border-emerald-200">
                        <Clock className="w-3 h-3 text-emerald-600" />
                        {node.last_seen}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-[10px] font-sans">—</span>
                    )}
                  </td>

                  {/* Live Lux */}
                  <td className="py-2.5 px-4 text-right font-bold text-on-surface mono-num">
                    {isOnline ? (
                      <div className="flex flex-col items-end">
                        <div className="flex items-center gap-1.5">
                          {node.calibration && (
                            <span
                              className={`text-[9px] px-1 py-0.2 rounded font-bold border ${
                                node.calibration.source === 'esp'
                                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                              title={
                                node.calibration.source === 'esp'
                                  ? `Terkoreksi di ESP; Raw = (y ${node.calibration.intercept < 0 ? '+' : '-'} ${Math.abs(node.calibration.intercept)}) / ${node.calibration.slope}`
                                  : `y = ${node.calibration.slope}x ${node.calibration.intercept < 0 ? '-' : '+'} ${Math.abs(node.calibration.intercept)}`
                              }
                            >
                              {node.calibration.source === 'esp' ? 'CAL ESP' : 'CAL'}
                            </span>
                          )}
                          <span>{luxDisplay}</span>
                        </div>
                        {node.calibration && node.raw_lux !== undefined && (
                          <span className="text-[10px] font-normal text-slate-500">
                            Raw: {node.raw_lux.toFixed(1)} lx
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400 font-normal">0.0 lx</span>
                    )}
                  </td>

                  {/* Status Badge */}
                  <td className="py-2.5 px-4 text-center">
                    {!isEnabled ? (
                      <span className="inline-flex items-center gap-1 bg-slate-200 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded border border-slate-300">
                        <PowerOff className="w-3 h-3 text-slate-500" />
                        NONAKTIF
                      </span>
                    ) : isOnline ? (
                      <span className="inline-flex items-center gap-1 bg-tertiary-fixed/30 text-tertiary text-[10px] font-bold px-2 py-0.5 rounded">
                        <CheckCircle2 className="w-3 h-3" />
                        ONLINE
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 text-[10px] font-semibold px-2 py-0.5 rounded border border-amber-200">
                        UNAVAILABLE
                      </span>
                    )}
                  </td>

                  {/* Enable / Disable Interactive Control Switch */}
                  <td className="py-2.5 px-4 text-center">
                    <button
                      onClick={() => handleToggle(node.id, isEnabled)}
                      disabled={isLoadingThis || actionLoading === 'bulk'}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold transition-all shadow-2xs border ${
                        isLoadingThis
                          ? 'bg-slate-200 text-slate-500 border-slate-300 animate-pulse'
                          : isEnabled
                          ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border-emerald-300 hover:shadow-xs'
                          : 'bg-slate-200 hover:bg-slate-300 text-slate-700 border-slate-400 hover:shadow-xs'
                      }`}
                      title={isEnabled ? 'Klik untuk NONAKTIFKAN node ini' : 'Klik untuk AKTIFKAN node ini'}
                    >
                      {isLoadingThis ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : isEnabled ? (
                        <Power className="w-3 h-3 text-emerald-700 fill-emerald-600" />
                      ) : (
                        <PowerOff className="w-3 h-3 text-slate-600" />
                      )}
                      <span>{isEnabled ? 'AKTIF' : 'NONAKTIF'}</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};