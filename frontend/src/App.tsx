import { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import type { NavTab } from './components/Sidebar';
import { Header } from './components/Header';
import { Subheader } from './components/Subheader';
import { KpiMetrics } from './components/KpiMetrics';
import { DiurnalChart } from './components/DiurnalChart';
import { SensorMatrix } from './components/SensorMatrix';
import { CeilingDimmerControl } from './components/CeilingDimmerControl';
import { NodeManagementView } from './components/NodeManagementView';
import { ExportDataView } from './components/ExportDataView';
import { CloudConfigView } from './components/CloudConfigView';
import { SerialMonitorModal } from './components/SerialMonitorModal';
import type { TelemetryPoint, SystemStatus, NodeMeta } from './types/telemetry';
import { NODES_LIST } from './data/nodesData';
import { fetchLuxData, fetchNodes, fetchSystemStatus, triggerMeshSync } from './services/api';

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

  // Load telemetry data & nodes list concurrently
  const loadData = useCallback(async () => {
    try {
      const [luxRes, nodesRes] = await Promise.all([
        fetchLuxData(timeRange),
        fetchNodes(),
      ]);
      setTelemetryData(luxRes.data);
      setIsLiveApi(luxRes.isLiveApi);
      setNodesList(nodesRes);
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
      {/* Left Sidebar (fixed 64 = 16rem) */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onlineNodesCount={systemStatus.active_nodes}
        totalNodesCount={systemStatus.total_nodes}
      />

      {/* Main Content Area (offset by pl-64) */}
      <div className="pl-64 flex-1 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <Header
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          onlineCount={systemStatus.active_nodes}
          totalCount={systemStatus.total_nodes}
          ups={systemStatus.ups}
        />

        {/* View Content Area */}
        <main className="w-full pt-14 bg-surface min-h-screen pb-12">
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

          {/* Primary View Container */}
          <div className="px-6 space-y-6">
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

                {/* 4. Node Sensor Fleet Matrix (16 Units) */}
                <SensorMatrix
                  latestPoint={latestPoint}
                  nodesList={nodesList}
                  onCommandSuccess={loadData}
                />
              </>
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

      {/* Hardware Serial Monitor Modal */}
      <SerialMonitorModal
        isOpen={isTerminalOpen}
        onClose={() => setIsTerminalOpen(false)}
      />
    </div>
  );
}

export default App;
