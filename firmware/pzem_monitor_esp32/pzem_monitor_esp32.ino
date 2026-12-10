/*
 * Monitor Daya 2x PZEM-004T v3.0 / v4.0 (Lampu Kiri & Lampu Kanan) — ESP32 (ESP-NOW Slave ID = 20)
 * Driver Modbus-RTU Native (TANPA library eksternal PZEM004Tv30 — cukup WiFi.h & esp_now.h bawaan ESP32).
 * Mendukung auto-detect alamat Modbus (0xF8 dan 0x01) + CRC-16 + inisialisasi eksplisit Serial1/Serial2.
 *
 * Wiring ESP32 <-> PZEM-004T:
 *   - PZEM V3.0 (seperti foto 2x optocoupler 817C): pakai Level Converter MH (3V3->LV, VIN->HV->5V PZEM)
 *   - PZEM V4.0 (label VCC=3.3-5.0V): langsung 3V3->VCC tanpa MH
 *   - PZEM-1 (Kiri)  -> Serial1: RX1 = GPIO18 (D18 <- TX PZEM-1), TX1 = GPIO19 (D19 -> RX PZEM-1)
 *   - PZEM-2 (Kanan) -> Serial2: RX2 = GPIO22 (D22 <- TX PZEM-2), TX2 = GPIO23 (D23 -> RX PZEM-2)
 */

#include <WiFi.h>
#include <esp_now.h>
#include <math.h>

// ===================== KONFIGURASI PENGGUNA =====================
// ID khusus node PZEM agar dikenali oleh Master ESP32 (jangan ubah kecuali mengubah master_esp32.ino)
constexpr int32_t PZEM_NODE_ID = 20;

// Broadcast ke Master ESP32 agar plug-and-play tanpa perlu ganti MAC bila Master diganti.
// (Catatan: MAC Master ESP32 saat ini adalah B0:3F:D3:53:16:5C)
uint8_t masterAddress[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

// Pin UART ESP32 (D18/D19 untuk Kiri, D22/D23 untuk Kanan — bebas konflik PSRAM/GPIO16-17)
constexpr uint8_t PIN_KIRI_RX  = 18;
constexpr uint8_t PIN_KIRI_TX  = 19;
constexpr uint8_t PIN_KANAN_RX = 22;
constexpr uint8_t PIN_KANAN_TX = 23;

// Interval baca & kirim data via ESP-NOW (ms)
constexpr unsigned long READ_INTERVAL_MS = 2000;
// ================================================================

// Paket Data 2x PZEM ke Master ESP32 (harus identik dengan struct_pzem di master_esp32.ino)
typedef struct __attribute__((packed)) struct_pzem {
  int32_t id;           // 20 = Monitor Daya 2x PZEM
  uint8_t kiri_ok;      // 1 = terbaca valid, 0 = gagal baca
  uint8_t kanan_ok;     // 1 = terbaca valid, 0 = gagal baca
  uint8_t reserved[2];  // Alignment 4-byte
  float kiri_v;
  float kiri_i;
  float kiri_p;
  float kiri_e;
  float kiri_f;
  float kiri_pf;
  float kanan_v;
  float kanan_i;
  float kanan_p;
  float kanan_e;
  float kanan_f;
  float kanan_pf;
} struct_pzem;

// Paket Perintah Reset kWh dari Master ESP32 -> Node PZEM (harus identik dengan master_esp32.ino)
typedef struct __attribute__((packed)) struct_cmd_pzem {
  int32_t target_id;    // 20 = Node PZEM
  int32_t cmd_code;     // 1 = RESET_KIRI, 2 = RESET_KANAN, 3 = RESET_ALL
} struct_cmd_pzem;

esp_now_peer_info_t peerInfo;
struct_pzem txPacket;

uint8_t addrKiri  = 0xF8;
uint8_t addrKanan = 0xF8;

unsigned long lastReadMs = 0;
volatile int32_t pendingResetCmd = 0;
volatile bool lastSendSuccess = false;

struct PzemReading {
  bool ok;
  float voltage;
  float current;
  float power;
  float energy;
  float frequency;
  float pf;
};

static PzemReading emptyReading() {
  PzemReading r;
  r.ok        = false;
  r.voltage   = NAN;
  r.current   = NAN;
  r.power     = NAN;
  r.energy    = NAN;
  r.frequency = NAN;
  r.pf        = NAN;
  return r;
}

static uint16_t modbusCRC16(const uint8_t* data, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (int b = 0; b < 8; b++) {
      crc = (crc & 0x0001) ? ((crc >> 1) ^ 0xA001) : (crc >> 1);
    }
  }
  return crc;
}

static bool queryPzemOnce(HardwareSerial& port, uint8_t reqAddr, PzemReading& out, uint8_t& respAddr, uint8_t* dbgBuf, int& dbgLen) {
  uint8_t req[8] = {reqAddr, 0x04, 0x00, 0x00, 0x00, 0x0A, 0x00, 0x00};
  uint16_t crc = modbusCRC16(req, 6);
  req[6] = crc & 0xFF;
  req[7] = (crc >> 8) & 0xFF;

  while (port.available()) port.read();
  port.write(req, 8);
  port.flush();

  uint8_t buf[64];
  int len = 0;
  unsigned long t0 = millis();
  unsigned long lastRx = t0;

  while (millis() - t0 < 350 && len < (int)sizeof(buf)) {
    if (port.available()) {
      buf[len++] = (uint8_t)port.read();
      lastRx = millis();
      if (len >= 25 && (reqAddr == 0xF8 || buf[0] == reqAddr) && buf[1] == 0x04 && buf[2] == 0x14) {
        break;
      }
    } else if (len >= 25 && (millis() - lastRx > 45)) {
      break;
    }
  }

  dbgLen = (len > 32) ? 32 : len;
  if (dbgBuf && dbgLen > 0) memcpy(dbgBuf, buf, dbgLen);

  if (len < 25) return false;

  // Cari frame 25 byte valid dengan header [addr/any-on-0xF8, 0x04, 0x14] dan CRC-16 cocok
  for (int off = 0; off <= len - 25; off++) {
    const uint8_t* f = &buf[off];
    if (reqAddr != 0xF8 && f[0] != reqAddr) continue;
    if (f[1] != 0x04 || f[2] != 0x14) continue;
    uint16_t rxCrc = (uint16_t)f[23] | ((uint16_t)f[24] << 8);
    if (rxCrc != modbusCRC16(f, 23)) continue;

    respAddr      = f[0];
    out.voltage   = ((uint16_t)f[3] << 8 | f[4]) / 10.0f;
    out.current   = (((uint32_t)f[7] << 24) | ((uint32_t)f[8] << 16) | ((uint32_t)f[5] << 8) | f[6]) / 1000.0f;
    out.power     = (((uint32_t)f[11] << 24) | ((uint32_t)f[12] << 16) | ((uint32_t)f[9] << 8) | f[10]) / 10.0f;
    out.energy    = (((uint32_t)f[15] << 24) | ((uint32_t)f[16] << 16) | ((uint32_t)f[13] << 8) | f[14]) / 1000.0f;
    out.frequency = ((uint16_t)f[17] << 8 | f[18]) / 10.0f;
    out.pf        = ((uint16_t)f[19] << 8 | f[20]) / 100.0f;
    out.ok        = true;
    return true;
  }
  return false;
}

static PzemReading readPzemModbus(HardwareSerial& port, const char* label, uint8_t& cachedAddr) {
  PzemReading r = emptyReading();
  uint8_t dbgBuf[32];
  int dbgLen = 0;
  uint8_t respAddr = cachedAddr;

  if (queryPzemOnce(port, cachedAddr, r, respAddr, dbgBuf, dbgLen)) {
    cachedAddr = respAddr;
    return r;
  }
  uint8_t altAddr = (cachedAddr == 0xF8) ? 0x01 : 0xF8;
  uint8_t altDbg[32];
  int altLen = 0;
  if (queryPzemOnce(port, altAddr, r, respAddr, altDbg, altLen)) {
    cachedAddr = respAddr;
    return r;
  }

  // Log diagnostik ringkas di Serial USB lokal bila gagal baca
  Serial.printf("[DBG %s] addr=0x%02X rx=%d", label, cachedAddr, dbgLen);
  if (dbgLen > 0) {
    Serial.print(" hex=");
    for (int i = 0; i < dbgLen; i++) Serial.printf("%02X ", dbgBuf[i]);
  }
  Serial.printf(" | alt=0x%02X rx=%d", altAddr, altLen);
  if (altLen > 0) {
    Serial.print(" hex=");
    for (int i = 0; i < altLen; i++) Serial.printf("%02X ", altDbg[i]);
  }
  Serial.println();
  return emptyReading();
}

static bool resetPzemModbus(HardwareSerial& port, uint8_t addr) {
  uint8_t req[4] = {addr, 0x42, 0x00, 0x00};
  uint16_t crc = modbusCRC16(req, 2);
  req[2] = crc & 0xFF;
  req[3] = (crc >> 8) & 0xFF;

  while (port.available()) port.read();
  port.write(req, 4);
  port.flush();

  uint8_t buf[16];
  int len = 0;
  unsigned long t0 = millis();
  while (millis() - t0 < 350 && len < (int)sizeof(buf)) {
    if (port.available()) {
      buf[len++] = (uint8_t)port.read();
      if (len >= 4) break;
    }
  }
  if (len < 4) return false;
  uint16_t rxCrc = (uint16_t)buf[2] | ((uint16_t)buf[3] << 8);
  return (buf[0] == addr && buf[1] == 0x42 && rxCrc == modbusCRC16(buf, 2));
}

String fmtFloat(float val, int decimals) {
  if (isnan(val)) return "null";
  return String(val, decimals);
}

void executeResetCode(int32_t cmdCode) {
  if (cmdCode == 1) {
    bool ok = resetPzemModbus(Serial1, addrKiri);
    Serial.printf("{\"event\":\"reset_kiri\",\"ok\":%s}\n", ok ? "true" : "false");
  } else if (cmdCode == 2) {
    bool ok = resetPzemModbus(Serial2, addrKanan);
    Serial.printf("{\"event\":\"reset_kanan\",\"ok\":%s}\n", ok ? "true" : "false");
  } else if (cmdCode == 3) {
    bool ok1 = resetPzemModbus(Serial1, addrKiri);
    bool ok2 = resetPzemModbus(Serial2, addrKanan);
    Serial.printf("{\"event\":\"reset_all\",\"kiri\":%s,\"kanan\":%s}\n",
                  ok1 ? "true" : "false", ok2 ? "true" : "false");
  }
}

void handleSerialCommand(const String& cmdRaw) {
  String cmd = cmdRaw;
  cmd.trim();
  cmd.toUpperCase();

  if (cmd == "RESET_KIRI") {
    executeResetCode(1);
  } else if (cmd == "RESET_KANAN") {
    executeResetCode(2);
  } else if (cmd == "RESET_ALL") {
    executeResetCode(3);
  }
}

void handleIncomingEspNowPacket(const uint8_t* incomingData, int len) {
  if (len == (int)sizeof(struct_cmd_pzem)) {
    struct_cmd_pzem cmd;
    memcpy(&cmd, incomingData, sizeof(cmd));
    if (cmd.target_id == PZEM_NODE_ID && cmd.cmd_code >= 1 && cmd.cmd_code <= 3) {
      pendingResetCmd = cmd.cmd_code;
    }
  }
}

#if defined(ESP_IDF_VERSION_MAJOR) && (ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0))
void OnDataRecv(const esp_now_recv_info_t* info, const uint8_t* incomingData, int len) {
  (void)info;
  handleIncomingEspNowPacket(incomingData, len);
}

void OnDataSent(const wifi_tx_info_t* tx_info, esp_now_send_status_t status) {
  (void)tx_info;
  lastSendSuccess = (status == ESP_NOW_SEND_SUCCESS);
}
#else
void OnDataRecv(const uint8_t* mac, const uint8_t* incomingData, int len) {
  (void)mac;
  handleIncomingEspNowPacket(incomingData, len);
}

void OnDataSent(const uint8_t* mac_addr, esp_now_send_status_t status) {
  (void)mac_addr;
  lastSendSuccess = (status == ESP_NOW_SEND_SUCCESS);
}
#endif

String buildLocalDebugJson(const PzemReading& kiri, const PzemReading& kanan) {
  float totalCurrent = (kiri.ok ? kiri.current : 0.0f) + (kanan.ok ? kanan.current : 0.0f);
  float totalPower   = (kiri.ok ? kiri.power   : 0.0f) + (kanan.ok ? kanan.power   : 0.0f);
  float totalEnergy  = (!isnan(kiri.energy) ? kiri.energy : 0.0f) +
                       (!isnan(kanan.energy) ? kanan.energy : 0.0f);

  String json = "{";
  json += "\"via\":\"espnow\",";
  json += "\"kiri\":{\"ok\":" + String(kiri.ok ? "true" : "false") +
          ",\"v\":" + fmtFloat(kiri.voltage, 1) +
          ",\"i\":" + fmtFloat(kiri.current, 3) +
          ",\"p\":" + fmtFloat(kiri.power, 1) +
          ",\"e\":" + fmtFloat(kiri.energy, 3) +
          ",\"f\":" + fmtFloat(kiri.frequency, 1) +
          ",\"pf\":" + fmtFloat(kiri.pf, 2) + "},";
  json += "\"kanan\":{\"ok\":" + String(kanan.ok ? "true" : "false") +
          ",\"v\":" + fmtFloat(kanan.voltage, 1) +
          ",\"i\":" + fmtFloat(kanan.current, 3) +
          ",\"p\":" + fmtFloat(kanan.power, 1) +
          ",\"e\":" + fmtFloat(kanan.energy, 3) +
          ",\"f\":" + fmtFloat(kanan.frequency, 1) +
          ",\"pf\":" + fmtFloat(kanan.pf, 2) + "},";
  json += "\"total\":{\"i\":" + String(totalCurrent, 3) +
          ",\"p\":" + String(totalPower, 1) +
          ",\"e\":" + String(totalEnergy, 3) + "}";
  json += "}";
  return json;
}

void setup() {
  Serial.begin(115200);
  delay(400);

  // Inisialisasi UART1 (Kiri: 18/19) & UART2 (Kanan: 22/23) pada 9600 bps 8N1
  Serial1.begin(9600, SERIAL_8N1, PIN_KIRI_RX, PIN_KIRI_TX);
  Serial2.begin(9600, SERIAL_8N1, PIN_KANAN_RX, PIN_KANAN_TX);

  WiFi.mode(WIFI_STA);
  WiFi.disconnect();

  if (esp_now_init() != ESP_OK) {
    Serial.println("{\"event\":\"esp_now_init_failed\",\"device\":\"esp32-pzem-kiri-kanan\"}");
    return;
  }

  esp_now_register_recv_cb(OnDataRecv);
  esp_now_register_send_cb(OnDataSent);

  memset(&peerInfo, 0, sizeof(peerInfo));
  memcpy(peerInfo.peer_addr, masterAddress, 6);
  peerInfo.channel = 0;
  peerInfo.encrypt = false;
  if (esp_now_add_peer(&peerInfo) != ESP_OK) {
    Serial.println("{\"event\":\"esp_now_add_peer_failed\",\"device\":\"esp32-pzem-kiri-kanan\"}");
  }

  Serial.print("{\"event\":\"boot\",\"device\":\"esp32-pzem-kiri-kanan\",\"mode\":\"espnow\",\"driver\":\"native-modbus\",\"id\":20,\"mac\":\"");
  Serial.print(WiFi.macAddress());
  Serial.println("\"}");
}

void loop() {
  // 1. Jalankan perintah reset kWh dari ESP-NOW di luar interrupt callback
  if (pendingResetCmd != 0) {
    int32_t code = pendingResetCmd;
    pendingResetCmd = 0;
    executeResetCode(code);
  }

  // 2. Cek perintah reset lokal dari USB Serial Monitor (opsional)
  if (Serial.available() > 0) {
    String line = Serial.readStringUntil('\n');
    handleSerialCommand(line);
  }

  // 3. Baca kedua PZEM-004T via Modbus-RTU native dan kirim ke Master ESP32 via ESP-NOW
  unsigned long now = millis();
  if (now - lastReadMs >= READ_INTERVAL_MS) {
    lastReadMs = now;

    PzemReading kiri  = readPzemModbus(Serial1, "KIRI_18_19", addrKiri);
    PzemReading kanan = readPzemModbus(Serial2, "KANAN_22_23", addrKanan);

    txPacket.id          = PZEM_NODE_ID;
    txPacket.kiri_ok     = kiri.ok ? 1 : 0;
    txPacket.kanan_ok    = kanan.ok ? 1 : 0;
    txPacket.reserved[0] = 0;
    txPacket.reserved[1] = 0;
    txPacket.kiri_v      = kiri.voltage;
    txPacket.kiri_i      = kiri.current;
    txPacket.kiri_p      = kiri.power;
    txPacket.kiri_e      = kiri.energy;
    txPacket.kiri_f      = kiri.frequency;
    txPacket.kiri_pf     = kiri.pf;
    txPacket.kanan_v     = kanan.voltage;
    txPacket.kanan_i     = kanan.current;
    txPacket.kanan_p     = kanan.power;
    txPacket.kanan_e     = kanan.energy;
    txPacket.kanan_f     = kanan.frequency;
    txPacket.kanan_pf    = kanan.pf;

    esp_err_t res = esp_now_send(masterAddress, (uint8_t*)&txPacket, sizeof(txPacket));
    if (res != ESP_OK) {
      Serial.printf("{\"event\":\"espnow_send_err\",\"code\":%d}\n", (int)res);
    }

    // Cetak juga ke USB Serial untuk monitoring lokal / fallback kabel USB
    Serial.println(buildLocalDebugJson(kiri, kanan));
  }
}
