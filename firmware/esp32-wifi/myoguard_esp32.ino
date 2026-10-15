// =============================================================================
// MyoGuard 12-channel sEMG patch — ESP32 + 2x ADS1298 (daisy-chained), Wi-Fi straight to the Java gateway.
//   heartbeat  POST {API_BASE}/devices/{id}/heartbeat   every 5 s   -> learns currentSessionId
//   data       POST {API_BASE}/emg/chunks               every 250 ms (250 samples x CH1..CH12, mV)
// Both carry X-Device-Secret. Electrodes: chip A IN1..IN6 -> CH1..CH6 (left), chip B IN1..IN6 -> CH7..CH12 (right).
// Reference implementation — not yet verified on real hardware.
// =============================================================================
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <SPI.h>
#include "config.h"

// ---- pins (ESP32 DevKit, VSPI) ----
constexpr int PIN_CS = 5, PIN_DRDY = 4, PIN_START = 16, PIN_RESET = 17;
constexpr int FS = 1000, CHUNK = 250, NCH = 12;
constexpr float VREF = 2.4f, GAIN = 12.0f;  // CHnSET gain 12, internal 2.4 V reference

// ---- ADS1298 commands / registers ----
constexpr uint8_t CMD_SDATAC = 0x11, CMD_RDATAC = 0x10, CMD_START = 0x08, CMD_RESET = 0x06;
constexpr uint8_t REG_CONFIG1 = 0x01, REG_CONFIG2 = 0x02, REG_CONFIG3 = 0x03, REG_CH1SET = 0x05;

// double buffer: ISR-side sampling fills one, loop() uploads the other
float buf[2][NCH][CHUNK];
volatile int fillBuf = 0, fillPos = 0, readyBuf = -1;
volatile bool drdy = false;
String sessionId = "";
uint32_t sequence = 0, lastBeat = 0;
WiFiClientSecure tls;

void IRAM_ATTR onDrdy() { drdy = true; }

void cmd(uint8_t c) { digitalWrite(PIN_CS, LOW); SPI.transfer(c); digitalWrite(PIN_CS, HIGH); delayMicroseconds(4); }

void wreg(uint8_t reg, uint8_t val) {  // written to both chips: in daisy-chain both see the same command stream
  digitalWrite(PIN_CS, LOW);
  SPI.transfer(0x40 | reg); SPI.transfer(0x00); SPI.transfer(val);
  digitalWrite(PIN_CS, HIGH);
  delayMicroseconds(4);
}

void adsInit() {
  pinMode(PIN_CS, OUTPUT); pinMode(PIN_START, OUTPUT); pinMode(PIN_RESET, OUTPUT); pinMode(PIN_DRDY, INPUT);
  digitalWrite(PIN_CS, HIGH); digitalWrite(PIN_START, LOW);
  SPI.begin(18, 19, 23, PIN_CS);
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE1));
  digitalWrite(PIN_RESET, LOW); delay(2); digitalWrite(PIN_RESET, HIGH); delay(100);
  cmd(CMD_SDATAC);
  wreg(REG_CONFIG1, 0x85);  // high-resolution, daisy-chain, 1 kSPS
  wreg(REG_CONFIG2, 0x10);
  wreg(REG_CONFIG3, 0xC0);  // internal reference on
  delay(150);
  for (int i = 0; i < 8; i++) wreg(REG_CH1SET + i, i < 6 ? 0x60 : 0x81);  // IN1..IN6 gain 12, IN7/IN8 powered down
  cmd(CMD_RDATAC);
  digitalWrite(PIN_START, HIGH);
  attachInterrupt(digitalPinToInterrupt(PIN_DRDY), onDrdy, FALLING);
}

float toMv(uint8_t* p) {
  int32_t v = ((int32_t)p[0] << 16) | ((int32_t)p[1] << 8) | p[2];
  if (v & 0x800000) v |= 0xFF000000;
  return v * (2.0f * VREF / GAIN) / 16777216.0f * 1000.0f;
}

void readFrame() {  // 2 chips x (3 status + 8 x 3 data) bytes
  uint8_t raw[54];
  digitalWrite(PIN_CS, LOW);
  for (int i = 0; i < 54; i++) raw[i] = SPI.transfer(0x00);
  digitalWrite(PIN_CS, HIGH);
  for (int chip = 0; chip < 2; chip++)
    for (int ch = 0; ch < 6; ch++) buf[fillBuf][chip * 6 + ch][fillPos] = toMv(raw + chip * 27 + 3 + ch * 3);
  if (++fillPos == CHUNK) { readyBuf = fillBuf; fillBuf ^= 1; fillPos = 0; }
}

int post(const String& path, const String& body, String* resp) {
  HTTPClient http;
  http.begin(tls, String(API_BASE) + path);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Secret", DEVICE_SECRET);
  http.setTimeout(3000);
  int code = http.POST(body);
  if (resp) *resp = http.getString();
  http.end();
  return code;
}

void heartbeat() {
  String resp;
  String body = String("{\"timestamp\":") + (uint64_t)time(nullptr) * 1000ULL + ",\"battery\":100,\"signal\":" + WiFi.RSSI() +
                ",\"firmwareVersion\":\"" FIRMWARE_VER "\"}";
  if (post(String("/devices/") + DEVICE_ID + "/heartbeat", body, &resp) != 200) return;
  int k = resp.indexOf("\"currentSessionId\":");          // "currentSessionId":"123" | null
  String sid = "";
  if (k >= 0) {
    int a = resp.indexOf('"', k + 19), b = a >= 0 ? resp.indexOf('"', a + 1) : -1;
    int nul = resp.indexOf("null", k + 19);
    if (a >= 0 && b > a && (nul < 0 || a < nul)) sid = resp.substring(a + 1, b);
  }
  if (sid != sessionId) { sessionId = sid; sequence = 0; Serial.printf("session -> %s\n", sid.c_str()); }
}

void upload(int which) {
  if (sessionId.isEmpty()) return;  // no running session for this device: drop the chunk
  String body;
  body.reserve(NCH * CHUNK * 9 + 256);
  body += "{\"sessionId\":\"" + sessionId + "\",\"deviceId\":\"" DEVICE_ID "\",\"samplingRate\":" + FS +
          ",\"timestamp\":" + String((uint64_t)time(nullptr) * 1000ULL) + ",\"sequence\":" + sequence++ + ",\"channels\":{";
  char num[16];
  for (int c = 0; c < NCH; c++) {
    body += "\"CH" + String(c + 1) + "\":[";
    for (int i = 0; i < CHUNK; i++) { snprintf(num, sizeof num, i ? ",%.5f" : "%.5f", buf[which][c][i]); body += num; }
    body += c < NCH - 1 ? "]," : "]";
  }
  body += "}}";
  int code = post("/emg/chunks", body, nullptr);
  if (code != 200) Serial.printf("chunk %u -> HTTP %d\n", sequence - 1, code);
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) { delay(300); Serial.print('.'); }
  Serial.printf("\nWi-Fi %s\n", WiFi.localIP().toString().c_str());
  configTime(8 * 3600, 0, "ntp.aliyun.com", "pool.ntp.org");
  tls.setInsecure();  // TODO: pin the server CA with tls.setCACert() for production
  adsInit();
  heartbeat();
}

void loop() {
  if (drdy) { drdy = false; readFrame(); }
  if (readyBuf >= 0) { int b = readyBuf; readyBuf = -1; upload(b); }
  if (millis() - lastBeat > 5000) { lastBeat = millis(); heartbeat(); }
  if (WiFi.status() != WL_CONNECTED) WiFi.reconnect();
}
