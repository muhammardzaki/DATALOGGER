import React from 'react';
import { LayoutGrid, Network, DownloadCloud, Sliders, Radio, Cpu, Zap } from 'lucide-react';

export type NavTab = 'dashboard' | 'power' | 'nodes' | 'export' | 'config';

interface SidebarProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  onlineNodesCount?: number;
  totalNodesCount?: number;
  pzemOnline?: boolean;
  pzemPowerW?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  onlineNodesCount = 16,
  totalNodesCount = 16,
  pzemOnline = false,
  pzemPowerW = 0,
}) => {
  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'power', label: 'Power Monitor', icon: <Zap className="w-4 h-4" /> },
    { id: 'nodes', label: 'Node Management', icon: <Network className="w-4 h-4" /> },
    { id: 'export', label: 'Export Data', icon: <DownloadCloud className="w-4 h-4" /> },
    { id: 'config', label: 'Cloud Config', icon: <Sliders className="w-4 h-4" /> },
  ];

  return (
    <aside className="fixed left-0 top-0 h-full w-64 bg-surface-container-lowest z-50 flex flex-col justify-between border-r border-outline-variant/30 select-none">
      <div className="flex flex-col">
        {/* Brand Header */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-outline-variant/30 bg-surface-container-lowest">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 bg-primary-container rounded-none"></div>
            <span className="font-mono text-xs tracking-wider font-bold text-on-surface uppercase">
              LUX-METER
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-tertiary bg-tertiary-fixed/30 px-1.5 py-0.5 rounded font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-tertiary radar-beacon"></span>
            ONLINE
          </span>
        </div>

        {/* Section Title */}
        <div className="px-4 py-2 bg-surface-container-low/50 border-b border-outline-variant/20">
          <div className="font-mono text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold">
            INSTRUMENTATION CORE
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex flex-col gap-1 p-2">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-3 px-3 py-2 text-left rounded text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-primary-container text-white font-semibold shadow-sm'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                }`}
              >
                <span className={isActive ? 'text-white' : 'text-on-surface-variant'}>
                  {item.icon}
                </span>
                <span className="font-sans text-xs tracking-tight">{item.label}</span>
                {item.id === 'nodes' && (
                  <span className="ml-auto font-mono text-[10px] bg-surface-container/60 px-1.5 py-0.2 rounded text-on-surface-variant">
                    {onlineNodesCount}/{totalNodesCount}
                  </span>
                )}
                {item.id === 'power' && (
                  <span
                    className={`ml-auto font-mono text-[10px] px-1.5 py-0.2 rounded ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : pzemOnline
                        ? 'bg-amber-100 text-amber-800 font-semibold'
                        : 'bg-surface-container/60 text-on-surface-variant'
                    }`}
                  >
                    {pzemOnline ? `${pzemPowerW.toFixed(0)}W` : 'PZEM'}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Hardware / Chassis Status Footer */}
      <div className="p-3 border-t border-outline-variant/30 bg-surface-container-lowest">
        <div className="flex flex-col gap-1.5 p-2.5 bg-surface-container-low/70 rounded border border-outline-variant/25 font-mono text-[10px]">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="flex items-center gap-1 uppercase">
              <Radio className="w-3 h-3 text-primary" /> BUS LATENCY
            </span>
            <span className="text-tertiary font-bold">1.42 ms</span>
          </div>

          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="uppercase">PROTOCOL</span>
            <span className="text-on-surface font-semibold">EspNow Mesh</span>
          </div>

          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="uppercase">SENSORS</span>
            <span className="text-on-surface font-semibold">12x VEML • 4x SEN</span>
          </div>

          <div className="h-px bg-outline-variant/30 my-0.5"></div>

          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="flex items-center gap-1 uppercase">
              <Cpu className="w-3 h-3 text-secondary" /> EDGE HOST
            </span>
            <span className="text-on-surface font-semibold">RPi 4 (32GB)</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
