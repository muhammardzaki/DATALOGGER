export interface TelemetryPoint {
  timestamp: string;
  ND_01: number;
  ND_02: number;
  ND_03: number;
  ND_04: number;
  ND_05: number;
  ND_06: number;
  ND_07: number;
  ND_08: number;
  ND_09: number;
  ND_10: number;
  ND_11: number;
  ND_12: number;
  ND_13: number;
  ND_14: number;
  ND_15: number;
  ND_16: number;
  V_BATT_AVG: number;
  [key: string]: string | number;
}

export type SensorType = 'VEML7700' | 'SEN0390';
export type NodeCategory = 'indoor' | 'ceiling' | 'outdoor';
export type PowerType = 'battery' | 'mains';
export type ColorGroup = 'cool' | 'neutral' | 'warm';

export interface NodeMeta {
  id: string; // 'ND_01'
  channelNum: number; // 1-16
  name: string;
  sensor: SensorType;
  type: NodeCategory;
  power: PowerType;
  voltage: number;
  rssi: number;
  status: 'ONLINE' | 'STANDBY' | 'WARNING' | 'UNAVAILABLE' | 'OFFLINE' | 'DISABLED';
  enabled?: boolean;
  color: string;
  group: ColorGroup;
  mac: string;
  i2cAddr: string;
  rangeLux: string;
  calibratedOffset: number;
  current_lux?: number;
  raw_lux?: number;
  calibration?: { slope: number; intercept: number } | null;
  power_pct?: number;
  dimmer_mode?: 'AUTO' | 'MANUAL';
  manual_power?: number;
  min_lux?: number;
  max_lux?: number;
  sampling_interval?: string;
  hour_limit_enabled?: boolean;
  last_sampled?: string;
  last_seen?: string;
  last_seen_iso?: string;
  age_sec?: number | null;
}

export interface DimmerSamplingConfig {
  interval: string;
  hour_limit_enabled: boolean;
  last_logged_time?: string;
}

export interface SamplingIntervalOption {
  id: string;
  label: string;
  description: string;
}

export interface DimmerControlPayload {
  target_id: number; // 11, 12, or 0 (both)
  mode: number;      // 0 = AUTO, 1 = MANUAL
  power: number;     // 0 - 100%
}

export interface DimmerNodeState {
  id: string;
  node_num: number;
  name: string;
  status: string;
  lux: number;
  power_pct: number;
  dimmer_mode: 'AUTO' | 'MANUAL';
  manual_power: number;
  min_lux?: number;
  max_lux?: number;
  last_seen?: string;
}

export interface UpsStatus {
  present: boolean;
  model: string;
  battery_pct: number;
  battery_v: number;
  current_ma: number;
  power_w: number;
  status: 'PLUGGED_FULL' | 'CHARGING' | 'DISCHARGING' | 'PLUGGED_IDLE' | 'UNAVAILABLE';
  status_label: string;
  is_charging: boolean;
  last_read?: string;
}

export interface SystemStatus {
  host: string;
  os: string;
  cpu_usage_pct: number;
  ram_usage_pct: number;
  core_temp_c: number;
  mesh_status: string;
  active_nodes: number;
  total_nodes: number;
  sync_state: string;
  mesh_protocol: string;
  avg_rssi_dbm: number;
  packet_loss_pct: number;
  bus_latency_ms: number;
  polling_interval_sec: number;
  logger_interval_minutes?: number;
  wita_hour?: number;
  in_operational_hours?: boolean;
  server_time_wita?: string;
  cloudflare_tunnel: string;
  utc_timestamp: string;
  master_esp_connected?: boolean;
  master_esp_port?: string;
  master_esp_mac?: string;
  serial_packets_received?: number;
  last_serial_packet?: string;
  last_packet_time?: string;
  last_node?: string;
  last_lux?: number;
  last_raw_lux?: number;
  last_voltage?: number;
  ups?: UpsStatus;
  pzem_online?: boolean;
  pzem_total_power_w?: number;
}

export interface PzemChannelReading {
  ok: boolean;
  v: number | null;
  i: number | null;
  p: number | null;
  e: number | null;
  f: number | null;
  pf: number | null;
}

export interface PzemTotalReading {
  i: number;
  p: number;
  e: number;
}

export interface PzemLiveData {
  online: boolean;
  age_sec: number | null;
  source: 'espnow' | 'http' | 'mqtt' | 'serial' | 'none' | string;
  last_seen: string | null;
  last_seen_iso: string | null;
  packets_received: number;
  kiri: PzemChannelReading;
  kanan: PzemChannelReading;
  total: PzemTotalReading;
  mqtt_enabled: boolean;
  mqtt_connected: boolean;
  mqtt_broker: string;
  serial_connected: boolean;
  serial_port: string | null;
  pending_cmd: string | null;
  last_cmd: string | null;
  last_cmd_time: string | null;
  last_event: string | null;
}

export interface PzemHistoryPoint {
  timestamp: string;
  server_time: string;
  formattedTime: string;
  kiri_v: number | null;
  kiri_i: number | null;
  kiri_p: number;
  kiri_e: number | null;
  kiri_pf: number | null;
  kanan_v: number | null;
  kanan_i: number | null;
  kanan_p: number;
  kanan_e: number | null;
  kanan_pf: number | null;
  total_i: number;
  total_p: number;
  total_e: number;
}

export interface PzemHistoryResponse {
  success: boolean;
  range: '15M' | '1H' | '6H' | '24H';
  points: PzemHistoryPoint[];
  summary: {
    avg_power_w: number;
    max_power_w: number;
    min_power_w: number;
    latest_energy_kwh: number;
    count: number;
  };
}
