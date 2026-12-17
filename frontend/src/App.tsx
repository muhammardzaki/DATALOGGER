import { useState, useEffect, useCallback } from 'react';
import { Zap, ArrowRight } from 'lucide-react';
import { Sidebar, MobileBottomNav } from './components/Sidebar';
import type { NavTab } from './components/Sidebar';
import { Header } from './components/Header';
import { Subheader } from './components/Subheader';
import { KpiMetrics } from './components/KpiMetrics';
import { DiurnalChart } from './components/DiurnalChart';
import { SensorMatrix } from './components/SensorMatrix';
import { CeilingDimmerControl } from './components/CeilingDimmerControl';
import { PowerMonitorView } from './components/PowerMonitorView';
import { NodeManagementView } from './components/NodeManagementView';
import { ExportDataView } from './components/ExportDataView';
import { CloudConfigView } from './components/CloudConfigView';
import { SerialMonitorModal } from './components/SerialMonitorModal';
import { NodeSkipAlarmBar } from './components/NodeSkipAlarmBar';
import type { TelemetryPoint, SystemStatus, NodeMeta, PzemLiveData } from './types/telemetry';
import { NODES_LIST } from './data/nodesData';
import {
  DEFAULT_PZEM_LIVE,
  fetchLuxData,
  fetchNodes,
  fetchSystemStatus,
  fetchPzemLive,
  triggerMeshSync,
} from './services/api';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [timeRange, setTimeRange] = useState<'1H' | '6H' | '24H'>('24H');
  const [telemetryData, setTelemetryData] = useState<TelemetryPoint[]>([]);
  const [nodesList, setNodesList] = useState<NodeMeta[]>(NODES_LIST);
  const [isTerminalOpen, setIsTerminalOpen] = useState(false);
  const [systemStatus, setSystemStatus] = useState<SystemStatus>({
    host: 'Raspberry Pi 4 Model B (32GB)',
    os: 'Linux raspberrypi 6.18.60+rpt-rpi-v8',
    cpu_usage_pct: 8.4,
    ram_usage_pct: 21.3,
    core_temp_c: 42.6,
    mesh_status: 'ONLINE',
    active_nodes: 16,
    total_nodes: 16,
    sync_state: '16/16 NODES MESH-SYNCED',
    mesh_protocol: 'EspNow',
    avg_rssi_dbm: -65.2,
    packet_loss_pct: 0.000,
    bus_latency_ms: 1.42,
    polling_interval_sec: 3,
    cloudflare_tunnel: 'CONNECTED',
    utc_timestamp: new Date().toISOString(),
  });

  const [isLiveApi, setIsLiveApi] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pollingInterval, setPollingInterval] = useState(3); // 3s for fast live updates during sensor testing
  const [secondsUntilPoll, setSecondsUntilPoll] = useState(3);
  const [pzemLive, setPzemLive] = useState<PzemLiveData>(DEFAULT_PZEM_LIVE);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [skippedNodesMap, setSkippedNodesMap] = useState<Record<string, number | null>>({});

  const loadPzem = useCallback(async () => {
    try {
      const pz = await fetchPzemLive();
      setPzemLive(pz);
    } catch (err) {
      console.error('Failed to load PZEM live data:', err);
    }
  }, []);

  // Load telemetry data & nodes list concurrently
  const loadData = useCallback(async () => {
    try {
      const [luxRes, nodesRes, pzRes] = await Promise.all([
        fetchLuxData(timeRange),
        fetchNodes(),
        fetchPzemLive(),
      ]);
      setTelemetryData(luxRes.data);
      setIsLiveApi(luxRes.isLiveApi);
      setNodesList(nodesRes);
      setPzemLive(pzRes);
    } catch (err) {
      console.error('Failed to load telemetry & nodes:', err);
    }
  }, [timeRange]);

  // Load system status
  const loadStatus = useCallback(async () => {
    try {
      const st = await fetchSystemStatus();
      setSystemStatus(st);
    } catch (err) {
      console.error('Failed to load system status:', err);
    }
  }, []);

  // Initial load
  useEffect(() => {
    loadData();
    loadStatus();
  }, [loadData, loadStatus]);

  // Polling timer: 3 seconds default (or 60s user choice)
  useEffect(() => {
    setSecondsUntilPoll(pollingInterval);
    const interval = setInterval(() => {
      setSecondsUntilPoll((prev) => {
        if (prev <= 1) {
          loadData();
          loadStatus();
          return pollingInterval;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [pollingInterval, loadData, loadStatus]);

  // Handle manual sync button
  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await triggerMeshSync();
      await loadData();
      await loadStatus();
      setSecondsUntilPoll(pollingInterval);
    } finally {
      setTimeout(() => setIsSyncing(false), 600);
    }
  };

  const latestPoint = telemetryData.length > 0 ? telemetryData[telemetryData.length - 1] : undefined;

  return (
    <div className="min-h-screen bg-surface flex text-on-surface">
      {/* Left Sidebar (desktop fixed) + Mobile Drawer */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onlineNodesCount={systemStatus.active_nodes}
        totalNodesCount={systemStatus.total_nodes}
        pzemOnline={pzemLive.online}
        pzemPowerW={pzemLive.total.p}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* Main Content Area (offset by lg:pl-64) */}
      <div className="pl-0 lg:pl-64 flex-1 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <Header
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          onlineCount={systemStatus.active_nodes}
          totalCount={systemStatus.total_nodes}
          ups={systemStatus.ups}
          isMenuOpen={isMobileMenuOpen}
          onOpenMenu={() => setIsMobileMenuOpen(true)}
        />

        {/* View Content Area */}
        <main className="w-full pt-14 bg-surface min-h-dvh pb-24 lg:pb-12">
          {/* Subheader / Control Strip */}
          <Subheader
            onSync={handleManualSync}
            isSyncing={isSyncing}
            secondsUntilPoll={secondsUntilPoll}
            isLiveApi={isLiveApi}
            pollingInterval={pollingInterval}
            setPollingInterval={setPollingInterval}
            lastPacketRaw={systemStatus.last_serial_packet}
            lastNode={systemStatus.last_node}
            lastLux={systemStatus.last_lux}
            lastVoltage={systemStatus.last_voltage}
            packetsReceived={systemStatus.serial_packets_received}
            onOpenTerminal={() => setIsTerminalOpen(true)}
          />

          {/* Skipped-Node Audio & Visual Alarm Strip */}
          <NodeSkipAlarmBar
            nodesList={nodesList}
            systemStatus={systemStatus}
            onSkippedChange={setSkippedNodesMap}
          />

          {/* Primary View Container */}
          <div className="px-3 sm:px-6 space-y-4 sm:space-y-6">
            {activeTab === 'dashboard' && (
              <>
                {/* 1. Global KPI Metrics (4 Cards) */}
                <KpiMetrics
                  latestPoint={latestPoint}
                  onlineCount={systemStatus.active_nodes}
                  totalCount={systemStatus.total_nodes}
                  nodesList={nodesList}
                  ups={systemStatus.ups}
                />

                {/* 2. Main Diurnal Chart (16 Channels with Log10 Switch) */}
                <DiurnalChart
                  data={telemetryData}
                  timeRange={timeRange}
                  setTimeRange={setTimeRange}
                  onExportCsv={() => setActiveTab('export')}
                  nodesList={nodesList}
                />

                {/* 3. Ceiling Grid Dimmer Lighting Control (Node 11 & Node 12) */}
                <CeilingDimmerControl
                  nodesList={nodesList}
                  onCommandSuccess={loadData}
                />

                {/* 3b. Live AC Power Monitor Strip (2x PZEM-004T v3.0) */}
                <div className="bg-surface-container-lowest p-4 rounded shadow-sm border border-outline-variant/30 relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-1 bg-amber-500"></div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-600">
                        <Zap className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-on-surface uppercase tracking-wide">
                            Monitor Daya AC Lampu (2× PZEM-004T)
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                              pzemLive.online
                                ? 'bg-tertiary-fixed/30 text-tertiary'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                pzemLive.online ? 'bg-tertiary radar-beacon' : 'bg-slate-400'
                              }`}
                            ></span>
                            {pzemLive.online ? 'ONLINE' : 'OFFLINE'}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-on-surface-variant">
                          {pzemLive.last_seen
                            ? `Update: ${pzemLive.last_seen} WITA (${pzemLive.source.toUpperCase()})`
                            : 'Menunggu data dari ESP32 PZEM-004T'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-4 w-full lg:w-auto font-mono text-xs">
                      <div className="px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant/25">
                        <span className="text-[10px] text-on-surface-variant block">LAMPU ZONA DEPAN</span>
                        <span className="font-bold text-blue-700 mono-num">
                          {pzemLive.kiri.p !== null ? `${pzemLive.kiri.p.toFixed(1)} W` : '— W'}
                        </span>
                        <span className="text-[10px] text-on-surface-variant block sm:inline sm:ml-1.5 mono-num">
                          ({pzemLive.kiri.i !== null ? `${pzemLive.kiri.i.toFixed(2)} A` : '—'} •{' '}
                          {pzemLive.kiri.e !== null ? `${pzemLive.kiri.e.toFixed(3)} kWh` : '—'})
                        </span>
                      </div>

                      <div className="px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant/25">
                        <span className="text-[10px] text-on-surface-variant block">LAMPU ZONA BELAKANG</span>
                        <span className="font-bold text-teal-700 mono-num">
                          {pzemLive.kanan.p !== null ? `${pzemLive.kanan.p.toFixed(1)} W` : '— W'}
                        </span>
                        <span className="text-[10px] text-on-surface-variant block sm:inline sm:ml-1.5 mono-num">
                          ({pzemLive.kanan.i !== null ? `${pzemLive.kanan.i.toFixed(2)} A` : '—'} •{' '}
                          {pzemLive.kanan.e !== null ? `${pzemLive.kanan.e.toFixed(3)} kWh` : '—'})
                        </span>
                      </div>

                      <div className="col-span-2 sm:col-span-1 px-3 py-1.5 rounded bg-amber-50 border border-amber-200 flex items-center justify-between sm:block">
                        <span className="text-[10px] text-amber-800 block font-semibold">TOTAL DAYA</span>
                        <div>
                          <span className="font-bold text-amber-900 mono-num">
                            {pzemLive.total.p.toFixed(1)} W
                          </span>
                          <span className="text-[10px] text-amber-800 ml-1.5 mono-num">
                            • {pzemLive.total.e.toFixed(3)} kWh
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setActiveTab('power')}
                        className="col-span-2 sm:w-auto touch-target inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-primary-container hover:bg-primary text-white font-mono text-xs font-semibold shadow-xs transition-all"
                      >
                        Buka Power Monitor
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4. Node Sensor Fleet Matrix (16 Units) */}
                <SensorMatrix
                  latestPoint={latestPoint}
                  nodesList={nodesList}
                  onCommandSuccess={loadData}
                  skippedNodesMap={skippedNodesMap}
                />
              </>
            )}

            {activeTab === 'power' && (
              <PowerMonitorView liveData={pzemLive} onRefreshLive={loadPzem} />
            )}

            {activeTab === 'nodes' && (
              <NodeManagementView
                latestPoint={latestPoint}
                nodesList={nodesList}
                onRefreshNodes={loadData}
              />
            )}

            {activeTab === 'export' && (
              <ExportDataView data={telemetryData} />
            )}

            {activeTab === 'config' && (
              <CloudConfigView
                status={systemStatus}
                pollingInterval={pollingInterval}
                setPollingInterval={setPollingInterval}
                isLiveApi={isLiveApi}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile Persistent Bottom Navigation Bar (< 1024px) */}
      <MobileBottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        pzemOnline={pzemLive.online}
        pzemPowerW={pzemLive.total.p}
      />

      {/* Hardware Serial Monitor Modal */}
      <SerialMonitorModal
        isOpen={isTerminalOpen}
        onClose={() => setIsTerminalOpen(false)}
      />
    </div>
  );
}

export default App;
