import React, { useState } from 'react';
import { RefreshCw, CheckCircle2, Terminal, Radio } from 'lucide-react';
import { pollNodes } from '../services/api';

interface SubheaderProps {
  onSync: () => void;
  isSyncing: boolean;
  secondsUntilPoll: number;
  isLiveApi: boolean;
  pollingInterval: number;
  setPollingInterval: (sec: number) => void;
  lastPacketRaw?: string;
  lastNode?: string;
  lastLux?: number;
  lastVoltage?: number;
  packetsReceived?: number;
  onOpenTerminal?: () => void;
}

export const Subheader: React.FC<SubheaderProps> = ({
  onSync,
  isSyncing,
  secondsUntilPoll,
  isLiveApi,
  pollingInterval,
  setPollingInterval,
  lastPacketRaw,
  lastNode,
  lastLux,
  lastVoltage,
  packetsReceived = 0,
  onOpenTerminal,
}) => {
  const [isPolling, setIsPolling] = useState(false);
  const [pollFeedback, setPollFeedback] = useState<string | null>(null);

  const handlePollAll = async () => {
    setIsPolling(true);
    setPollFeedback(null);
    try {
      const res = await pollNodes(0);
      if (res.success) {
        setPollFeedback(res.message || 'POLL_SENT');
        setTimeout(() => setPollFeedback(null), 3500);
      }
    } catch (err) {
      console.error('Failed to trigger poll:', err);
    } finally {
      setIsPolling(false);
    }
  };

  return (
    <div className="bg-surface-container-lowest px-3 sm:px-6 py-3 shadow-sm border-b border-outline-variant/20 mb-4 sm:mb-6 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        {/* Title & Hardware Badges */}
        <div className="flex items-center gap-2.5 sm:gap-4 flex-wrap min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 bg-primary-container shrink-0"></span>
            <h1 className="font-sans text-sm sm:text-lg font-bold text-on-surface tracking-tight">
              ARRAY MONITOR: 16-CH HYBRID LUX METER
            </h1>
          </div>

          {/* Hardware Badges */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 font-mono text-[10px] sm:text-[11px]">
            <span className="bg-surface-container-high/80 text-primary font-semibold px-2 py-0.5 rounded border border-outline-variant/30 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              Indoor: VEML7700
            </span>
            <span className="bg-surface-container-high/80 text-orange-700 font-semibold px-2 py-0.5 rounded border border-outline-variant/30 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-600"></span>
              Outdoor: SEN0390
            </span>
            <span className="text-outline-variant hidden sm:inline">•</span>
            <span className="text-tertiary font-semibold hidden md:inline">
              IES-RP-1-20 COMPLIANT
            </span>
          </div>
        </div>

        {/* Sampling telemetry & Sync action */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 font-mono text-[11px] w-full xl:w-auto">
          {/* Live / Simulated Source Pill */}
          <div className="hidden sm:flex items-center gap-1.5 bg-surface-container-low px-2 py-1 rounded border border-outline-variant/20">
            <CheckCircle2
              className={`w-3.5 h-3.5 ${isLiveApi ? 'text-tertiary' : 'text-blue-600'}`}
            />
            <span className="text-on-surface font-medium">
              {isLiveApi ? 'EDGE API (RPi 4)' : 'STANDALONE STREAM'}
            </span>
          </div>

          {/* Polling Interval Switcher */}
          <div className="flex items-center bg-surface-container-low border border-outline-variant/30 rounded p-0.5">
            <button
              type="button"
              onClick={() => setPollingInterval(3)}
              className={`px-2 py-1 sm:py-0.5 rounded font-mono text-[10px] font-bold transition-all ${
                pollingInterval === 3
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              title="Fast 3-second live polling"
            >
              3s LIVE
            </button>
            <button
              type="button"
              onClick={() => setPollingInterval(60)}
              className={`px-2 py-1 sm:py-0.5 rounded font-mono text-[10px] font-bold transition-all ${
                pollingInterval === 60
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              title="Standard 60-second polling"
            >
              60s
            </button>
          </div>

          {/* Countdown */}
          <div className="flex items-center gap-1.5 bg-surface-container-low px-2 py-1 rounded border border-outline-variant/20">
            <span className="text-on-surface-variant uppercase">POLL:</span>
            <span className="text-primary font-bold mono-num">{secondsUntilPoll}s</span>
          </div>

          {/* Serial Monitor Toggle */}
          {onOpenTerminal && (
            <button
              type="button"
              onClick={onOpenTerminal}
              className="bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 px-2.5 py-1.5 sm:py-1 rounded text-on-surface font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
              title="Open raw hardware serial console log"
            >
              <Terminal className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>SERIAL LOG</span>
            </button>
          )}

          {/* Force Poll Sensor Button */}
          <button
            type="button"
            onClick={handlePollAll}
            disabled={isPolling}
            className="bg-teal-700 hover:bg-teal-800 active:scale-95 text-white px-2.5 py-1.5 sm:py-1 rounded font-mono text-[11px] font-semibold tracking-wider transition-all flex items-center gap-1.5 disabled:opacity-50 shadow-xs border border-teal-800"
            title="Kirim perintah POLL,0 via ESP-NOW untuk memicu semua node sensor membaca dan mengirim data sekarang"
          >
            <Radio className={`w-3.5 h-3.5 ${isPolling ? 'animate-pulse text-amber-300' : 'text-teal-200'}`} aria-hidden="true" />
            <span>{isPolling ? 'MEMANGGIL...' : pollFeedback ? 'POLL TERKIRIM!' : 'POLL (PAKSA BACA)'}</span>
          </button>

          {/* Manual Sync Button */}
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="bg-primary hover:bg-primary-container text-white px-3 py-1.5 sm:py-1 rounded font-mono text-[11px] font-semibold tracking-wider transition-colors flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>SYNC ARRAY</span>
          </button>
        </div>
      </div>

      {/* Live Hardware Packet Bar: Visual proof of live RX */}
      {lastPacketRaw && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/80 border border-emerald-300/80 px-3 py-1.5 rounded font-mono text-xs text-emerald-950">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0"></span>
            <span className="font-bold text-[10px] sm:text-[11px] uppercase tracking-wider text-emerald-800">
              LIVE ESP-NOW RX:
            </span>
            {lastNode && (
              <span className="bg-emerald-600 text-white font-bold px-1.5 py-0.2 rounded text-[10px]">
                {lastNode}
              </span>
            )}
            {lastLux !== undefined && lastLux !== null && (
              <span className="font-bold">
                {lastLux < 100 ? lastLux.toFixed(2) : lastLux.toFixed(1)} lx
              </span>
            )}
            {lastVoltage !== undefined && lastVoltage !== null && (
              <span className="text-emerald-700 font-semibold">
                • {lastVoltage.toFixed(2)}V
              </span>
            )}
            <span className="text-emerald-600/70 text-[10px] hidden md:inline">
              (Raw: {lastPacketRaw})
            </span>
          </div>

          <div className="flex items-center gap-2 text-[10px] text-emerald-700 font-semibold">
            <span>PACKETS: {packetsReceived}</span>
            <span className="text-emerald-400">•</span>
            <span className="text-emerald-600">SERIAL BUS ACTIVE</span>
          </div>
        </div>
      )}
    </div>
  );
};
