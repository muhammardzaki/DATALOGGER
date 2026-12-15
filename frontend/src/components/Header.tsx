import React, { useState, useEffect } from 'react';
import type { UpsStatus } from '../types/telemetry';
import { Clock, User, Battery, Zap, Menu } from 'lucide-react';

interface HeaderProps {
  timeRange: '1H' | '6H' | '24H';
  setTimeRange: (range: '1H' | '6H' | '24H') => void;
  onlineCount?: number;
  totalCount?: number;
  ups?: UpsStatus;
  isMenuOpen?: boolean;
  onOpenMenu?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  timeRange,
  setTimeRange,
  onlineCount = 16,
  totalCount = 16,
  ups,
  isMenuOpen = false,
  onOpenMenu,
}) => {
  const [witaTimeStr, setWitaTimeStr] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      // WITA is UTC+8
      const wita = new Date(now.getTime() + 8 * 60 * 60 * 1000);
      const hours = String(wita.getUTCHours()).padStart(2, '0');
      const minutes = String(wita.getUTCMinutes()).padStart(2, '0');
      const seconds = String(wita.getUTCSeconds()).padStart(2, '0');
      setWitaTimeStr(`WITA ${hours}:${minutes}:${seconds}`);
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="fixed top-0 left-0 lg:left-64 right-0 min-h-14 bg-surface-container-lowest/95 backdrop-blur-md z-40 border-b border-outline-variant/30 mobile-safe-header lg:px-6 flex items-center justify-between gap-2 select-none">
      {/* Left: Mobile Drawer Trigger + Subtitle & Breadcrumbs */}
      <div className="flex items-center gap-2 sm:gap-4 min-w-0">
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Buka menu navigasi"
            aria-expanded={Boolean(isMenuOpen)}
            aria-controls="mobile-nav-drawer"
            className="lg:hidden touch-target inline-flex items-center justify-center rounded-md text-on-surface hover:bg-surface-container transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        )}

        <div className="flex flex-col min-w-0">
          <span className="font-sans text-xs font-semibold tracking-tight text-on-surface truncate">
            <span className="sm:hidden">LUX-METER</span>
            <span className="hidden sm:inline">Rooftop &amp; Facility</span>
          </span>
          <span className="hidden sm:block font-mono text-[10px] text-on-surface-variant uppercase tracking-wider truncate">
            Distributed Lux Network
          </span>
        </div>

        <div className="h-6 w-px bg-outline-variant/40 hidden sm:block"></div>

        {/* Breadcrumbs */}
        <div className="hidden md:flex items-center gap-1.5 font-mono text-[11px] text-on-surface-variant">
          <span className="hover:text-on-surface cursor-pointer">ROOT</span>
          <span>/</span>
          <span className="hover:text-on-surface cursor-pointer">TELEM-LOGGER</span>
          <span>/</span>
          <span className="text-primary font-bold">16-CH-STREAM</span>
        </div>
      </div>

      {/* Right: UPS Battery, Sync Status, Live WITA Clock, Range Filters, Profile */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* Waveshare UPS Battery Pill */}
        {ups && (
          <div
            className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded font-mono text-[10px] sm:text-[11px] border shadow-sm transition-all ${
              ups.battery_pct > 50
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : ups.battery_pct > 20
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-rose-50 text-rose-800 border-rose-300 animate-pulse'
            }`}
            title={`Waveshare UPS: ${ups.battery_v.toFixed(2)}V, ${ups.current_ma}mA • ${ups.status_label}`}
          >
            {ups.is_charging || ups.status === 'PLUGGED_FULL' || ups.status === 'PLUGGED_IDLE' ? (
              <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-500 fill-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <Battery className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            )}
            <span className="font-bold tracking-tight">
              <span className="sm:hidden">UPS {ups.battery_pct.toFixed(0)}%</span>
              <span className="hidden sm:inline">Pi UPS: {ups.battery_pct.toFixed(0)}%</span>
            </span>
            <span className="text-[10px] text-slate-500 hidden md:inline">({ups.battery_v.toFixed(2)}V)</span>
          </div>
        )}

        {/* Sync Status Badge */}
        <div className="hidden xl:flex items-center gap-2 px-2.5 py-1 bg-tertiary-fixed/20 border border-tertiary/25 rounded">
          <span className="w-2 h-2 rounded-full bg-tertiary radar-beacon"></span>
          <span className="font-mono text-[10px] text-tertiary font-bold uppercase tracking-wider">
            {onlineCount}/{totalCount} NODES MESH-SYNCED
          </span>
        </div>

        {/* Live WITA Clock */}
        <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-surface-container-low border border-outline-variant/25 rounded font-mono text-[11px] text-on-surface-variant">
          <Clock className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
          <span className="text-on-surface font-semibold mono-num">{witaTimeStr}</span>
        </div>

        {/* Time-Range Filters (1H, 6H, 24H) */}
        <div className="flex items-center bg-surface-container-low border border-outline-variant/30 rounded p-0.5 font-mono text-[10px] sm:text-[11px]">
          {(['1H', '6H', '24H'] as const).map((range) => (
            <button
              key={range}
              type="button"
              onClick={() => setTimeRange(range)}
              className={`px-2 sm:px-2.5 py-1 sm:py-0.5 rounded transition-colors ${
                timeRange === range
                  ? 'bg-surface-container-lowest shadow-sm text-primary font-bold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {range}
            </button>
          ))}
        </div>

        <div className="h-6 w-px bg-outline-variant/40 hidden sm:block"></div>

        {/* Operator Profile */}
        <div className="hidden sm:flex items-center pl-1">
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-white shadow-sm" title="Operator">
            <User className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>
      </div>
    </header>
  );
};
