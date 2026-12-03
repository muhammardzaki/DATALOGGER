#include <esp_now.h>
#include <WiFi.h>

uint8_t broadcastAddress[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

// --- STRUKTUR DATA ---
typedef struct struct_sensor {
  int id;
  float lux;
  float voltage;
} struct_sensor;

typedef struct struct_dimmer {
  int id;
  float lux;
  int power;
} struct_dimmer;

// Paket Perintah ke Dimmer (ID 11 & 12) - 20 byte
// mode = 0: AUTO (manualPower 80 -> range 20-80%, lainnya -> range 20-100%)
// mode = 1: MANUAL (manualPower 0-100%)
// mode = 2: Update minLux & maxLux secara dinamis dari Raspberry Pi
typedef struct struct_cmd_dimmer {
  int target_id;
  int mode;
  int manualPower;
  float minLux;
  float maxLux;
} struct_cmd_dimmer;

// Paket Konfigurasi ke Node Logger (ID 1 - 10 & 13 - 16)
typedef struct struct_cfg_logger {
  int target_id;        // 0 = Semua Logger, atau ID spesifik (1-10)
  int interval_menit;   // 1, 5, 10, 30, atau 60 (60 = mode rata-rata 30m+60m)
  int force_read;       // 1 = Paksa kirim data langsung saat bangun, 0 = Normal
} struct_cfg_logger;

struct_sensor sensorData;
struct_dimmer dimmerData;
struct_cmd_dimmer cmdDimmer = {0, 0, 100, 10.0f, 37.5f};
struct_cfg_logger cfgLogger = {0, 60, 0}; // Default: Semua node, interval 60 menit

esp_now_peer_info_t peerInfo;

// Variabel flag untuk membalas konfigurasi ke Slave yang baru saja lapor
volatile bool perluKirimConfig = false;
uint8_t lastSenderMac[6];
int lastSenderID = 0;

void OnDataRecv(const uint8_t * mac, const uint8_t *incomingData, int len) {
  int incomingID = 0;
  if (len >= (int)sizeof(int)) {
    memcpy(&incomingID, incomingData, sizeof(int));
  }

  // 1. Jika dari Node Dimmer (ID 11 & 12)
  if ((incomingID == 11 || incomingID == 12) && len == sizeof(struct_dimmer)) {
    memcpy(&dimmerData, incomingData, sizeof(dimmerData));
    Serial.printf("%d,%.2f,%d\n", dimmerData.id, dimmerData.lux, dimmerData.power);
  }
  // 2. Jika dari Node Logger (ID 1 - 10 & 13 - 16)
  else if (len == sizeof(struct_sensor)) {
    memcpy(&sensorData, incomingData, sizeof(sensorData));
    Serial.printf("%d,%.2f,%.2f\n", sensorData.id, sensorData.lux, sensorData.voltage);

    // Simpan MAC pengirim untuk langsung dikirimi balasan konfigurasi terbaru
    memcpy(lastSenderMac, mac, 6);
    lastSenderID = incomingID;
    perluKirimConfig = true;
  }
}

void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status) {
  // Callback kosong agar tidak memenuhi Serial CSV
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);

  if (esp_now_init() != ESP_OK) {
    Serial.println("ERR:ESP_NOW_INIT");
    return;
  }

  esp_now_register_recv_cb(OnDataRecv);
  esp_now_register_send_cb(OnDataSent);

  // Daftarkan Peer Broadcast
  memcpy(peerInfo.peer_addr, broadcastAddress, 6);
  peerInfo.channel = 0;
  peerInfo.encrypt = false;
  esp_now_add_peer(&peerInfo);

  Serial.println("MASTER_READY");
}

void loop() {
  // 1. BALASAN OTOMATIS (PIGGYBACK) KE SLAVE LOGGER YANG BARU SAJA MENGIRIM DATA
  if (perluKirimConfig) {
    perluKirimConfig = false;

    if (!esp_now_is_peer_exist(lastSenderMac)) {
      esp_now_peer_info_t tempPeer = {};
      memcpy(tempPeer.peer_addr, lastSenderMac, 6);
      tempPeer.channel = 0;
      tempPeer.encrypt = false;
      esp_now_add_peer(&tempPeer);
    }

    cfgLogger.target_id = lastSenderID;
    cfgLogger.force_read = 0;
    esp_now_send(lastSenderMac, (uint8_t *) &cfgLogger, sizeof(cfgLogger));

    esp_now_del_peer(lastSenderMac);
  }

  // 2. DENGARKAN PERINTAH DARI RASPBERRY PI VIA SERIAL
  if (Serial.available() > 0) {
    String input = Serial.readStringUntil('\n');
    input.trim();

    // A. PERINTAH KONTROL DIMMER:
    //    CMD,<ID>,<MODE>,<POWER>
    //    atau CMD,<ID>,<MODE>,<POWER>,<MIN_LUX>,<MAX_LUX>
    if (input.startsWith("CMD,")) {
      int c1 = input.indexOf(',');
      int c2 = input.indexOf(',', c1 + 1);
      int c3 = input.indexOf(',', c2 + 1);
      int c4 = input.indexOf(',', c3 + 1);
      int c5 = (c4 > 0) ? input.indexOf(',', c4 + 1) : -1;

      if (c1 > 0 && c2 > 0 && c3 > 0) {
        cmdDimmer.target_id   = input.substring(c1 + 1, c2).toInt();
        cmdDimmer.mode        = input.substring(c2 + 1, c3).toInt();
        cmdDimmer.manualPower = (c4 > 0)
          ? input.substring(c3 + 1, c4).toInt()
          : input.substring(c3 + 1).toInt();

        if (c4 > 0 && c5 > 0) {
          cmdDimmer.minLux = input.substring(c4 + 1, c5).toFloat();
          cmdDimmer.maxLux = input.substring(c5 + 1).toFloat();
        }

        esp_now_send(broadcastAddress, (uint8_t *) &cmdDimmer, sizeof(cmdDimmer));
        Serial.printf("ACK_DIMMER:ID=%d,MODE=%d,PWR=%d\n",
                      cmdDimmer.target_id, cmdDimmer.mode, cmdDimmer.manualPower);
      }
    }

    // B. PERINTAH KALIBRASI MIN/MAX LUX DIMMER (mode = 2):
    //    SET_LUX,<ID>,<MIN_LUX>,<MAX_LUX>
    //    Contoh: SET_LUX,11,10.00,37.50
    //    Contoh: SET_LUX,12,11.00,40.30
    else if (input.startsWith("SET_LUX,")) {
      int c1 = input.indexOf(',');
      int c2 = input.indexOf(',', c1 + 1);
      int c3 = input.indexOf(',', c2 + 1);

      if (c1 > 0 && c2 > 0 && c3 > 0) {
        int targetId = input.substring(c1 + 1, c2).toInt();
        float minLx  = input.substring(c2 + 1, c3).toFloat();
        float maxLx  = input.substring(c3 + 1).toFloat();

        if ((targetId == 0 || targetId == 11 || targetId == 12) && maxLx > minLx && minLx >= 0.0f) {
          cmdDimmer.target_id   = targetId;
          cmdDimmer.mode        = 2;
          cmdDimmer.manualPower = 0;
          cmdDimmer.minLux      = minLx;
          cmdDimmer.maxLux      = maxLx;

          esp_now_send(broadcastAddress, (uint8_t *) &cmdDimmer, sizeof(cmdDimmer));
          Serial.printf("ACK_LUX:ID=%d,MIN=%.2f,MAX=%.2f\n",
                        cmdDimmer.target_id, cmdDimmer.minLux, cmdDimmer.maxLux);
        } else {
          Serial.println("CMD_ERR:SET_LUX parameter tidak valid");
        }
      }
    }

    // C. PERINTAH ATUR INTERVAL LOGGER: SET_INT,<INTERVAL_MENIT>
    else if (input.startsWith("SET_INT,")) {
      int intervalBaru = input.substring(8).toInt();
      if (intervalBaru >= 1 && intervalBaru <= 60) {
        cfgLogger.interval_menit = intervalBaru;
        cfgLogger.force_read = 0;
        cfgLogger.target_id = 0;
        esp_now_send(broadcastAddress, (uint8_t *) &cfgLogger, sizeof(cfgLogger));
        Serial.printf("ACK_INTERVAL:Set ke %d menit (akan diterapkan ke setiap node saat lapor)\n", intervalBaru);
      }
    }

    // D. PERINTAH AMBIL DATA PAKSA: POLL,<ID>
    else if (input.startsWith("POLL,")) {
      int targetNode = input.substring(5).toInt();
      cfgLogger.target_id = targetNode;
      cfgLogger.force_read = 1;
      esp_now_send(broadcastAddress, (uint8_t *) &cfgLogger, sizeof(cfgLogger));
      cfgLogger.force_read = 0;
      Serial.printf("ACK_POLL:ID=%d\n", targetNode);
    }
  }
}
