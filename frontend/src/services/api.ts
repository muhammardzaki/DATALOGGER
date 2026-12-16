import type {
  TelemetryPoint,
  SystemStatus,
  NodeMeta,
  PzemLiveData,
  PzemHistoryResponse,
} from '../types/telemetry';
import { NODES_LIST } from '../data/nodesData';

export function generateLocalMockData(range = '24H', points = 61): TelemetryPoint[] {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();

  let startTime: Date;
  let stepMinutes: number;

  if (range === '1H') {
    startTime = new Date(now.getTime() - 60 * 60 * 1000);
    stepMinutes = 1;
    points = 61;
  } else if (range === '6H') {
    startTime = new Date(now.getTime() - 6 * 60 * 60 * 1000);
    stepMinutes = 6;
    points = 61;
  } else {
    // 24H: 08:00 to 18:00 WITA diurnal timeframe
    startTime = new Date(year, month, day, 8, 0, 0);
    stepMinutes = 10;
    points = 61;
  }

  const series: TelemetryPoint[] = [];

  for (let i = 0; i < points; i++) {
    const time = new Date(startTime.getTime() + i * stepMinutes * 60 * 1000);
    const hourFrac = time.getHours() + time.getMinutes() / 60.0;
    const timeStr = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;

    let solarFactor = 0.002;
    if (hourFrac >= 6.0 && hourFrac <= 18.5) {
      solarFactor = Math.pow(Math.sin(((hourFrac - 6.0) / 12.5) * Math.PI), 1.8);
    }

    const cloudFactor = 0.95 + 0.08 * Math.sin(i * 0.4) + 0.03 * Math.cos(i * 1.1);

    const point: any = {
      timestamp: time.toISOString().replace('.000Z', '+08:00'),
      formattedTime: timeStr,
    };

    // Indoor Nodes 01-13 (VEML7700): Range 0-1,000 Lux
    for (let ch = 1; ch <= 13; ch++) {
      const key = `ND_${ch.toString().padStart(2, '0')}`;
      let luxVal = 500;

      if (ch === 1 || ch === 9) {
        luxVal = 370 + solarFactor * 390 * cloudFactor;
      } else if (ch === 3 || ch === 8) {
        luxVal = 22 + solarFactor * 12;
      } else if (ch >= 11 && ch <= 13) {
        luxVal = 475 + 30 * Math.sin(ch + i * 0.12);
      } else {
        luxVal = 490 + 25 * Math.sin(ch * 1.4 + i * 0.08);
      }

      const jitter = (Math.random() - 0.5) * 5;
      point[key] = Math.max(5, Math.round((luxVal + jitter) * 10) / 10);
    }

    // Outdoor Nodes 14-16 (SEN0390): Range 0-120,000+ Lux
    const out14 = solarFactor * 96000 * cloudFactor + (Math.random() - 0.5) * 400;
    const out15 = solarFactor * 102000 * cloudFactor + (Math.random() - 0.5) * 450;
    const out16 = solarFactor * 84000 * cloudFactor + (Math.random() - 0.5) * 350;

    point['ND_14'] = Math.max(80, Math.round(out14));
    point['ND_15'] = Math.max(100, Math.round(out15));
    point['ND_16'] = Math.max(70, Math.round(out16));

    // Fleet Battery Average (Node 01-10)
    point['V_BATT_AVG'] = Math.round((3.82 + 0.03 * Math.sin(i * 0.05)) * 100) / 100;

    series.push(point as TelemetryPoint);
  }

  return series;
}

export async function fetchLuxData(range = '24H'): Promise<{ data: TelemetryPoint[]; isLiveApi: boolean }> {
  try {
    const res = await fetch(`/api/lux-data?range=${encodeURIComponent(range)}&_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    const data: TelemetryPoint[] = await res.json();
    return { data, isLiveApi: true };
  } catch (err) {
    console.warn('API unreachable, using edge autonomous mock telemetry:', err);
    return { data: generateLocalMockData(range), isLiveApi: false };
  }
}

export async function fetchNodes(): Promise<NodeMeta[]> {
  try {
    const res = await fetch(`/api/nodes?_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    const apiNodes: Partial<NodeMeta>[] = await res.json();
    
    // Merge live readings from API into the complete metadata schema
    return NODES_LIST.map((localNode) => {
      const match = apiNodes.find((n) => n.id === localNode.id);
      if (match) {
        return {
          ...localNode,
          ...match,
          enabled: match.enabled !== undefined ? match.enabled : true,
          status: match.status || localNode.status,
          voltage: match.voltage !== undefined ? Number(match.voltage) : localNode.voltage,
          current_lux: match.current_lux !== undefined ? Number(match.current_lux) : localNode.current_lux,
          raw_lux: match.raw_lux !== undefined ? Number(match.raw_lux) : undefined,
          calibration: match.calibration ?? null,
          power_pct: match.power_pct !== undefined ? match.power_pct : localNode.power_pct,
          dimmer_mode: match.dimmer_mode || localNode.dimmer_mode,
          manual_power: match.manual_power !== undefined ? match.manual_power : localNode.manual_power,
          min_lux: match.min_lux !== undefined ? Number(match.min_lux) : localNode.min_lux,
          max_lux: match.max_lux !== undefined ? Number(match.max_lux) : localNode.max_lux,
          sampling_interval: (match as any).sampling_interval || localNode.sampling_interval,
          hour_limit_enabled: (match as any).hour_limit_enabled !== undefined ? (match as any).hour_limit_enabled : localNode.hour_limit_enabled,
          last_sampled: (match as any).last_sampled || localNode.last_sampled,
          last_seen: match.last_seen || localNode.last_seen,
        };
      }
      return localNode;
    });
  } catch {
    return NODES_LIST;
  }
}

export async function fetchSystemStatus(): Promise<SystemStatus> {
  try {
    const res = await fetch(`/api/status?_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return {
      host: 'Raspberry Pi 4 Model B (32GB / 8GB RAM)',
      os: 'Linux raspberrypi 6.18.60+rpt-rpi-v8',
      cpu_usage_pct: 7.8,
      ram_usage_pct: 20.4,
      core_temp_c: 42.8,
      mesh_status: 'ONLINE',
      active_nodes: 16,
      total_nodes: 16,
      sync_state: '16/16 NODES MESH-SYNCED',
      mesh_protocol: 'EspNow',
      avg_rssi_dbm: -65.2,
      packet_loss_pct: 0.000,
      bus_latency_ms: 1.42,
      polling_interval_sec: 3,
      cloudflare_tunnel: 'CONNECTED (edge-lux-telem.internal)',
      utc_timestamp: new Date().toISOString(),
    };
  }
}

export async function fetchSerialLogs(): Promise<{
  connected: boolean;
  port: string;
  packets_count: number;
  last_packet: string;
  lines: string[];
}> {
  try {
    const res = await fetch(`/api/serial-log?_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return {
      connected: false,
      port: '/dev/ttyUSB0',
      packets_count: 0,
      last_packet: '',
      lines: [],
    };
  }
}

export async function triggerMeshSync(): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch('/api/sync', { method: 'POST' });
    if (!res.ok) throw new Error('Sync failed');
    return await res.json();
  } catch {
    return {
      success: true,
      message: 'Local Mesh Resync simulated (16 channels locked)',
    };
  }
}

export async function sendDimmerCommand(
  target_id: number,
  mode: number,
  power: number
): Promise<{ success: boolean; message?: string; command?: string; error?: string }> {
  try {
    const res = await fetch('/api/dimmer/control', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ target_id, mode, power }),
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error('Failed to send dimmer command:', err);
    return {
      success: false,
      error: err?.message || 'Network error reaching /api/dimmer/control',
    };
  }
}

export async function fetchDimmerLuxRange(): Promise<{
  success: boolean;
  config: Record<string, { min_lux: number; max_lux: number }>;
}> {
  try {
    const res = await fetch(`/api/dimmer/lux-range?_t=${Date.now()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return {
      success: false,
      config: {
        ND_11: { min_lux: 10.0, max_lux: 37.5 },
        ND_12: { min_lux: 11.0, max_lux: 40.3 },
      },
    };
  }
}

export async function setDimmerLuxRange(
  target_id: number,
  min_lux: number,
  max_lux: number
): Promise<{
  success: boolean;
  message?: string;
  command?: string;
  config?: Record<string, { min_lux: number; max_lux: number }>;
  error?: string;
}> {
  try {
    const res = await fetch('/api/dimmer/lux-range', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ target_id, min_lux, max_lux }),
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to set dimmer lux range:', err);
    return { success: false, error: err?.message || 'Gagal mengirim kalibrasi Min/Max Lux' };
  }
}

export async function fetchDimmerState(): Promise<{
  serial_connected: boolean;
  dimmers: Record<string, any>;
}> {
  try {
    const res = await fetch(`/api/dimmer/state?_t=${Date.now()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return {
      serial_connected: false,
      dimmers: {},
    };
  }
}

export async function toggleNodeEnabled(
  nodeId: string,
  enabled?: boolean
): Promise<{ success: boolean; node_id?: string; enabled?: boolean; status?: string; error?: string }> {
  try {
    const res = await fetch('/api/nodes/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ node_id: nodeId, enabled }),
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to toggle node:', err);
    return { success: false, error: err?.message || 'Network error toggling node' };
  }
}

export async function disableUnavailableNodes(): Promise<{
  success: boolean;
  disabled_count?: number;
  disabled_ids?: string[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/nodes/disable-unavailable', {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to disable unavailable nodes:', err);
    return { success: false, error: err?.message || 'Network error disabling unavailable nodes' };
  }
}

export async function enableAllNodes(): Promise<{
  success: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/nodes/enable-all', {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to enable all nodes:', err);
    return { success: false, error: err?.message || 'Network error enabling all nodes' };
  }
}

export async function batchToggleNodes(
  nodeIds: string[],
  enabled: boolean
): Promise<{ success: boolean; node_ids?: string[]; enabled?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/nodes/batch-toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ node_ids: nodeIds, enabled }),
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to batch toggle nodes:', err);
    return { success: false, error: err?.message || 'Network error batch toggling nodes' };
  }
}

export async function fetchDimmerSamplingMode(): Promise<{
  success: boolean;
  modes_available: { id: string; label: string; description: string }[];
  config: Record<string, { interval: string; hour_limit_enabled: boolean; last_logged_time?: string }>;
}> {
  try {
    const res = await fetch(`/api/dimmer/sampling-mode?_t=${Date.now()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch (err) {
    return {
      success: false,
      modes_available: [
        { id: 'realtime', label: 'Real-time (Semua Data Masuk)', description: 'Merekam setiap data yang diterima tanpa jeda' },
        { id: '1min', label: 'Per 1 Menit', description: 'Merekam data setiap 1 menit' },
        { id: '5min', label: 'Per 5 Menit', description: 'Merekam data setiap 5 menit' },
        { id: '10min', label: 'Per 10 Menit', description: 'Merekam data setiap 10 menit' },
        { id: '15min', label: 'Per 15 Menit', description: 'Merekam data setiap 15 menit' },
        { id: '30min', label: 'Per 30 Menit', description: 'Merekam data setiap 30 menit' },
        { id: '1hour', label: 'Per 1 Jam', description: 'Merekam data 1 kali per jam (08:00 - 17:00 WITA)' },
      ],
      config: {
        ND_11: { interval: '1hour', hour_limit_enabled: true },
        ND_12: { interval: '1hour', hour_limit_enabled: true },
      },
    };
  }
}

export async function setDimmerSamplingMode(
  target_id: number,
  interval: string,
  hour_limit_enabled: boolean
): Promise<{ success: boolean; message?: string; config?: Record<string, any>; error?: string }> {
  try {
    const res = await fetch('/api/dimmer/sampling-mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ target_id, interval, hour_limit_enabled }),
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to set dimmer sampling mode:', err);
    return { success: false, error: err?.message || 'Gagal menyimpan mode pengambilan waktu' };
  }
}

export async function fetchLoggerInterval(): Promise<{
  success: boolean;
  interval_minutes: number;
  available_options: { minutes: number; label: string; description: string }[];
  last_ack?: string;
}> {
  try {
    const res = await fetch(`/api/logger/interval?_t=${Date.now()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch (err) {
    return {
      success: false,
      interval_minutes: 1,
      available_options: [
        { minutes: 1, label: '1 Menit (Default)', description: 'Default reset Pi / transmisi tiap 1 menit' },
        { minutes: 5, label: '5 Menit', description: 'Mode responsif' },
        { minutes: 10, label: '10 Menit', description: 'Mode sedang' },
        { minutes: 30, label: '30 Menit', description: 'Mode hemat daya' },
        { minutes: 60, label: '60 Menit', description: 'Mode normal per jam' },
      ],
    };
  }
}

export async function setLoggerInterval(
  minutes: number
): Promise<{ success: boolean; message?: string; command?: string; error?: string }> {
  try {
    const res = await fetch('/api/logger/interval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ interval: minutes }),
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to set logger interval:', err);
    return { success: false, error: err?.message || 'Gagal mengubah interval logger' };
  }
}

export interface ExportDateInfo {
  date: string;
  count: number;
  is_today: boolean;
  archived_excel: boolean;
}

export async function fetchExportDates(): Promise<{
  today: string;
  dates: ExportDateInfo[];
}> {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const fallbackToday = now.toISOString().slice(0, 10);
  try {
    const res = await fetch(`/api/export-dates?_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return {
      today: fallbackToday,
      dates: [],
    };
  }
}

export async function pollNodes(
  targetId: number = 0
): Promise<{ success: boolean; message?: string; command?: string; target_id?: number; error?: string }> {
  try {
    const res = await fetch('/api/nodes/poll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ target_id: targetId }),
    });
    return await res.json();
  } catch (err: any) {
    console.error('Failed to trigger poll:', err);
    return { success: false, error: err?.message || 'Gagal mengirim perintah paksa baca' };
  }
}

export const DEFAULT_PZEM_LIVE: PzemLiveData = {
  online: false,
  age_sec: null,
  source: 'none',
  last_seen: null,
  last_seen_iso: null,
  packets_received: 0,
  kiri: { ok: false, v: null, i: null, p: null, e: null, f: null, pf: null },
  kanan: { ok: false, v: null, i: null, p: null, e: null, f: null, pf: null },
  total: { i: 0, p: 0, e: 0 },
  mqtt_enabled: false,
  mqtt_connected: false,
  mqtt_broker: '127.0.0.1:1883',
  serial_connected: false,
  serial_port: null,
  pending_cmd: null,
  last_cmd: null,
  last_cmd_time: null,
  last_event: null,
};

export async function fetchPzemLive(): Promise<PzemLiveData> {
  try {
    const res = await fetch(`/api/pzem/live?_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return DEFAULT_PZEM_LIVE;
  }
}

export async function fetchPzemHistory(
  range: '15M' | '1H' | '6H' | '24H' = '1H'
): Promise<PzemHistoryResponse> {
  try {
    const res = await fetch(`/api/pzem/history?range=${encodeURIComponent(range)}&_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return {
      success: false,
      range,
      points: [],
      summary: {
        avg_power_w: 0,
        max_power_w: 0,
        min_power_w: 0,
        latest_energy_kwh: 0,
        count: 0,
      },
    };
  }
}

export interface PzemExportDateInfo {
  date: string;
  count: number;
  is_today: boolean;
}

export async function fetchPzemExportDates(): Promise<{
  today: string;
  dates: PzemExportDateInfo[];
}> {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const fallbackToday = now.toISOString().slice(0, 10);
  try {
    const res = await fetch(`/api/pzem/dates?_t=${Date.now()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    return await res.json();
  } catch {
    return {
      today: fallbackToday,
      dates: [],
    };
  }
}

export async function resetPzemEnergy(
  target: 'kiri' | 'kanan' | 'all'
): Promise<{
  success: boolean;
  command?: string;
  channels?: string[];
  message?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/pzem/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ target }),
    });
    return await res.json();
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Gagal mengirim perintah reset energi PZEM',
    };
  }
}

