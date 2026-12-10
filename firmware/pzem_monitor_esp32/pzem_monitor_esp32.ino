/*
 * Monitor Daya 2x PZEM-004T v3.0 (Lampu Kiri & Lampu Kanan) — ESP32 (ESP-NOW Slave ID = 20)
 * Terhubung ke Master ESP32 secara nirkabel via ESP-NOW (bebas Wi-Fi / captive portal):
 *   1. Mengirim struct_pzem (56 byte, ID = 20) setiap 2 detik ke Master ESP32 (Broadcast / MAC Master)
 *   2. Master ESP32 meneruskan data sebagai 1 baris JSON ke Raspberry Pi via USB Serial
 *   3. Menerima perintah Reset kWh (RESET_KIRI / RESET_KANAN / RESET_ALL) dari Web Dashboard via Master ESP32
 *   4. USB Serial (115200 baud) tetap mencetak JSON & menerima perintah RESET_* secara lokal untuk debug
 *
 * Wiring langsung ESP32 <-> PZEM-004T v4.0 (tanpa Level Converter MH):
 *   Daya (aman 3.3V): 3V3 ESP32 -> 5V/VCC kedua PZEM, GND -> GND kedua PZEM
 *   PZEM-1 (Kiri)  -> Serial1: RX1 = GPIO18 (<- TX PZEM-1),  TX1 = GPIO19 (-> RX PZEM-1)
 *   PZEM-2 (Kanan) -> Serial2: RX2 = GPIO16 (<- TX PZEM-2),  TX2 = GPIO17 (-> RX PZEM-2)
 *
 * Library Arduino IDE yang perlu diinstall (Library Manager):
 *   - "PZEM004Tv30" by Jakub Mandula
 *   (WiFi.h dan esp_now.h sudah bawaan board package ESP32)
 */

#include <WiFi.h>
#include <esp_now.h>
#include <PZEM004Tv30.h>

// ===================== KONFIGURASI PENGGUNA =====================
// ID khusus node PZEM agar dikenali oleh Master ESP32 (jangan ubah kecuali mengubah master_esp32.ino)
constexpr int32_t PZEM_NODE_ID = 20;

// Broadcast ke Master ESP32 agar plug-and-play tanpa perlu ganti MAC bila Master diganti.
// (Catatan: MAC Master ESP32 saat ini adalah B0:3F:D3:53:16:5C — boleh diisi langsung jika diinginkan)
uint8_t masterAddress[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

// Pin UART ESP32 (sesuai wiring Level Converter MH)
constexpr uint8_t PIN_KIRI_RX  = 18;
constexpr uint8_t PIN_KIRI_TX  = 19;
constexpr uint8_t PIN_KANAN_RX = 16;
constexpr uint8_t PIN_KANAN_TX = 17;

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

PZEM004Tv30 pzemKiri(Serial1, PIN_KIRI_RX, PIN_KIRI_TX);
PZEM004Tv30 pzemKanan(Serial2, PIN_KANAN_RX, PIN_KANAN_TX);

esp_now_peer_info_t peerInfo;
struct_pzem txPacket;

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

PzemReading readPzem(PZEM004Tv30& pzem) {
  PzemReading r;
  r.voltage   = pzem.voltage();
  r.current   = pzem.current();
  r.power     = pzem.power();
  r.energy    = pzem.energy();
  r.frequency = pzem.frequency();
  r.pf        = pzem.pf();
  r.ok = !isnan(r.voltage) && !isnan(r.current) && !isnan(r.power);
  return r;
}

String fmtFloat(float val, int decimals) {
  if (isnan(val)) return "null";
  return String(val, decimals);
}

void executeResetCode(int32_t cmdCode) {
  if (cmdCode == 1) {
    bool ok = pzemKiri.resetEnergy();
    Serial.printf("{\"event\":\"reset_kiri\",\"ok\":%s}\n", ok ? "true" : "false");
  } else if (cmdCode == 2) {
    bool ok = pzemKanan.resetEnergy();
    Serial.printf("{\"event\":\"reset_kanan\",\"ok\":%s}\n", ok ? "true" : "false");
  } else if (cmdCode == 3) {
    bool ok1 = pzemKiri.resetEnergy();
    bool ok2 = pzemKanan.resetEnergy();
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

  // Inisialisasi eksplisit UART1 & UART2 (menghindari bug remapping pin pada ESP32 Core)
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

  Serial.print("{\"event\":\"boot\",\"device\":\"esp32-pzem-kiri-kanan\",\"mode\":\"espnow\",\"id\":20,\"mac\":\"");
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

  // 3. Baca kedua PZEM-004T dan kirim ke Master ESP32 via ESP-NOW setiap 2 detik
  unsigned long now = millis();
  if (now - lastReadMs >= READ_INTERVAL_MS) {
    lastReadMs = now;

    PzemReading kiri  = readPzem(pzemKiri);
    PzemReading kanan = readPzem(pzemKanan);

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
