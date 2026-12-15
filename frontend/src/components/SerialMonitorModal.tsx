import React, { useState, useEffect } from 'react';
import { Terminal, X, Send } from 'lucide-react';
import { fetchSerialLogs } from '../services/api';

interface SerialMonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SerialMonitorModal: React.FC<SerialMonitorModalProps> = ({ isOpen, onClose }) => {
  const [logs, setLogs] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [port, setPort] = useState('/dev/ttyUSB0');
  const [packetsCount, setPacketsCount] = useState(0);
  const [testPayload, setTestPayload] = useState('{"id": 7, "lux": 55.58, "voltage": 3.74}');
  const [injectStatus, setInjectStatus] = useState<string | null>(null);

  const loadLogs = async () => {
    try {
      const data = await fetchSerialLogs();
      setLogs(data.lines || []);
      setConnected(data.connected);
      setPort(data.port || '/dev/ttyUSB0');
      setPacketsCount(data.packets_count || 0);
    } catch (e) {
      console.error('Failed to load serial logs:', e);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadLogs();
    const interval = setInterval(loadLogs, 1500);
    return () => clearInterval(interval);
  }, [isOpen]);

  const handleInject = async () => {
    try {
      setInjectStatus('Sending...');
      const res = await fetch('/api/packet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: testPayload,
      });
      if (res.ok) {
        setInjectStatus('Packet Injected Successfully!');
        loadLogs();
      } else {
        setInjectStatus('Injection Failed: ' + res.status);
      }
    } catch (err: any) {
      setInjectStatus('Error: ' + err.message);
    }
    setTimeout(() => setInjectStatus(null), 3000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-slate-950 text-slate-100 rounded-lg shadow-2xl border border-slate-800 w-full max-w-3xl flex flex-col max-h-[90dvh] font-mono text-xs overflow-hidden">
        {/* Terminal Header */}
        <div className="bg-slate-900 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Terminal className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="font-bold text-xs sm:text-sm text-slate-100 truncate">
              Hardware Serial Monitor ({port})
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                connected
                  ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800'
                  : 'bg-amber-950/80 text-amber-400 border border-amber-800'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}></span>
              {connected ? 'ONLINE @ 115200' : 'WAITING PORT'}
            </span>
          </div>

          <div className="flex items-center gap-3 ml-auto">
            <span className="text-[10px] text-slate-400">
              RX Packets: <strong className="text-emerald-400">{packetsCount}</strong>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup serial monitor"
              className="touch-target inline-flex items-center justify-center text-slate-400 hover:text-white p-1.5 rounded hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Terminal Output Area */}
        <div className="flex-1 p-3 sm:p-4 overflow-y-auto bg-slate-950/90 font-mono text-[11px] leading-relaxed space-y-1 select-text">
          {logs.length === 0 ? (
            <div className="text-slate-500 py-6 text-center">
              Listening for incoming serial stream on {port}...
            </div>
          ) : (
            logs.map((line, idx) => {
              const isRx = line.includes('[SERIAL RX]') || line.includes('{"');
              return (
                <div
                  key={idx}
                  className={`py-0.5 px-1.5 rounded break-all ${
                    isRx
                      ? 'bg-slate-900 text-emerald-300 font-medium border-l-2 border-emerald-500'
                      : 'text-slate-400'
                  }`}
                >
                  {line}
                </div>
              );
            })
          )}
        </div>

        {/* Injection / Test Strip */}
        <div className="bg-slate-900 p-3 border-t border-slate-800 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400">
            <span>Direct Packet Injection (Test Simulation):</span>
            {injectStatus && (
              <span className="text-emerald-400 font-bold">{injectStatus}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={testPayload}
              onChange={(e) => setTestPayload(e.target.value)}
              className="min-w-0 flex-1 bg-slate-950 border border-slate-700 px-3 py-1.5 rounded text-slate-200 text-xs font-mono focus:outline-hidden focus:border-emerald-500"
              placeholder='{"id": 7, "lux": 55.58, "voltage": 3.74}'
            />
            <button
              type="button"
              onClick={handleInject}
              className="touch-target bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>SEND</span>
            </button>
          </div>

          {/* Quick Command Shortcuts */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 font-mono text-[10px]">
            <span className="text-slate-400">Perintah Cepat:</span>
            {[
              { label: 'POLL,0 (Semua)', val: 'POLL,0' },
              { label: 'SET_INT,1 (1m)', val: 'SET_INT,1' },
              { label: 'SET_INT,10 (10m)', val: 'SET_INT,10' },
              { label: 'SET_INT,60 (60m)', val: 'SET_INT,60' },
              { label: 'CMD,11,1,100', val: 'CMD,11,1,100' },
              { label: 'CMD,11,0,100 (Auto 100%)', val: 'CMD,11,0,100' },
              { label: 'CMD,11,0,80 (Auto 80%)', val: 'CMD,11,0,80' },
              { label: 'SET_LUX,11,10.00,37.50', val: 'SET_LUX,11,10.00,37.50' },
              { label: 'SET_LUX,12,11.00,40.30', val: 'SET_LUX,12,11.00,40.30' },
            ].map((cmd) => (
              <button
                key={cmd.val}
                type="button"
                onClick={() => setTestPayload(cmd.val)}
                className="bg-slate-800 hover:bg-slate-700 text-teal-300 px-2 py-0.5 rounded border border-slate-700 transition-colors"
              >
                {cmd.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
