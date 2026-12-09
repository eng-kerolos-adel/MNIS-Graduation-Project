/*
 * MNIS National Medical Identity System — Hardware Reader/Writer Firmware v2.0
 * Board  : Arduino Nano (ATmega328P)
 * Reader : HW-147C (NXP PN512) over SPI
 * Library: MFRC522_PN512 (PN512.h / MFRC522.h)
 *
 * Confirmed SPI Wiring (DO NOT CHANGE):
 *   RST  -> D9
 *   SS   -> D10
 *   MOSI -> D11  (NOTE: PN512.h defines LED_BUILTIN as 11; never use LED_BUILTIN!)
 *   MISO -> D12
 *   SCK  -> D13
 *
 * Serial Protocol (115200 baud, Newline '\n'):
 *   PING
 *   INFO
 *   READ                                              (Classic Default Key A or Ultralight)
 *   READ <12_HEX_KEYA>                                (Classic Custom Key A or Ultralight)
 *   WRITE <UID_HEX> <64_HEX_TOKEN>                    (Ultralight or Unlocked Classic + ReadBack)
 *   LOCKWRITE <UID_HEX> <64_HEX_TOKEN> <KEYA> <KEYB>  (Classic 1KB: Write + ReadBack + Lock Sector 1 + Proof)
 *   UNLOCK <UID_HEX> <12_HEX_KEYB>                    (Classic 1KB: Erase + Restore Factory Key/Access)
 *   AUTO ON / AUTO OFF                                (Emits {"event":"TAP",...} on card tap)
 *
 * Memory & Security Map:
 *   MIFARE Classic 1KB : Sector 1 -> Block 4 (bytes 0..15) & Block 5 (bytes 16..31)
 *                        Sector 1 Trailer -> Block 7: [KeyA 6B][78 77 88 69][KeyB 6B]
 *                        Block 0 is NEVER touched.
 *   MIFARE Ultralight  : User Pages 4..11 (8 pages x 4 bytes = 32 bytes)
 *                        Pages 0..3 (UID/Lock/OTP) and >= 12 are NEVER touched.
 */

#include <SPI.h>
#include <PN512.h>
#include <string.h>

#define SS_PIN  10
#define RST_PIN 9

#define SERIAL_BAUD        115200UL
#define CMD_BUF_SIZE       160
#define CARD_WAIT_MS       5000UL
#define TOKEN_BYTES        32
#define KEY_BYTES          6
#define CLASSIC_BLOCK_1    4
#define CLASSIC_BLOCK_2    5
#define CLASSIC_TRAILER    7
#define UL_START_PAGE      4
#define UL_PAGE_COUNT      8

PN512 nfc(SS_PIN, RST_PIN);

static char cmdBuf[CMD_BUF_SIZE];
static uint8_t cmdLen = 0;
static bool cmdOverflow = false;
static bool autoScanEnabled = false;
static unsigned long lastAutoScanMs = 0;

// ---------------------------------------------------------------------------
// Low-level HEX helpers (zero dynamic String allocation)
// ---------------------------------------------------------------------------

int8_t hexNibble(char c) {
  if (c >= '0' && c <= '9') return (int8_t)(c - '0');
  if (c >= 'A' && c <= 'F') return (int8_t)(c - 'A' + 10);
  if (c >= 'a' && c <= 'f') return (int8_t)(c - 'a' + 10);
  return -1;
}

bool hexToBytes(const char* hex, byte* out, uint8_t byteLen) {
  if (!hex) return false;
  if (strlen(hex) != (size_t)(byteLen * 2)) return false;
  for (uint8_t i = 0; i < byteLen; i++) {
    int8_t hi = hexNibble(hex[i * 2]);
    int8_t lo = hexNibble(hex[i * 2 + 1]);
    if (hi < 0 || lo < 0) return false;
    out[i] = (byte)((hi << 4) | lo);
  }
  return true;
}

void printHexByte(byte b) {
  if (b < 0x10) Serial.print('0');
  Serial.print(b, HEX);
}

void printHexUpper(const byte* data, uint8_t len) {
  static const char HEX_CHARS[] = "0123456789ABCDEF";
  for (uint8_t i = 0; i < len; i++) {
    Serial.print(HEX_CHARS[(data[i] >> 4) & 0x0F]);
    Serial.print(HEX_CHARS[data[i] & 0x0F]);
  }
}

bool uidEqualsHex(const char* expectedHex) {
  if (!expectedHex) return false;
  if (strlen(expectedHex) != (size_t)(nfc.uid.size * 2)) return false;
  for (byte i = 0; i < nfc.uid.size; i++) {
    int8_t hi = hexNibble(expectedHex[i * 2]);
    int8_t lo = hexNibble(expectedHex[i * 2 + 1]);
    if (hi < 0 || lo < 0) return false;
    byte expectedByte = (byte)((hi << 4) | lo);
    if (nfc.uid.uidByte[i] != expectedByte) return false;
  }
  return true;
}

void printCardTypeTag(MFRC522::PICC_Type piccType) {
  if (piccType == MFRC522::PICC_TYPE_MIFARE_1K) {
    Serial.print(F("MIFARE_1K"));
  } else if (piccType == MFRC522::PICC_TYPE_MIFARE_UL) {
    Serial.print(F("MIFARE_UL"));
  } else {
    Serial.print(F("UNSUPPORTED"));
  }
}

void printErrorJson(const __FlashStringHelper* cmd,
                    const __FlashStringHelper* err,
                    int statusCode) {
  Serial.print(F("{\"ok\":false,\"cmd\":\""));
  Serial.print(cmd);
  Serial.print(F("\",\"err\":\""));
  Serial.print(err);
  Serial.print(F("\",\"code\":"));
  Serial.print(statusCode);
  Serial.println(F("}"));
}

void endCardSession() {
  nfc.PICC_HaltA();
  nfc.PCD_StopCrypto1();
}

// Re-initializes RF field so a stationary card resting on the reader wakes
// cleanly from HALT state back to IDLE without lifting it.
bool waitForCard(unsigned long timeoutMs) {
  nfc.PCD_Init();
  delay(20);

  unsigned long startMs = millis();
  while ((millis() - startMs) < timeoutMs) {
    if (nfc.PICC_IsNewCardPresent() && nfc.PICC_ReadCardSerial()) {
      return true;
    }
    delay(25);
  }
  return false;
}

void fillDefaultKey(MFRC522::MIFARE_Key* key) {
  for (byte i = 0; i < KEY_BYTES; i++) {
    key->keyByte[i] = 0xFF;
  }
}

MFRC522::StatusCode readClassicBlocks4And5(byte outToken[TOKEN_BYTES]) {
  byte buf[18];
  byte size = sizeof(buf);
  MFRC522::StatusCode status = nfc.MIFARE_Read(CLASSIC_BLOCK_1, buf, &size);
  if (status != MFRC522::STATUS_OK) return status;
  memcpy(outToken, buf, 16);

  size = sizeof(buf);
  status = nfc.MIFARE_Read(CLASSIC_BLOCK_2, buf, &size);
  if (status != MFRC522::STATUS_OK) return status;
  memcpy(outToken + 16, buf, 16);

  return MFRC522::STATUS_OK;
}

// ---------------------------------------------------------------------------
// MIFARE Classic 1KB Operations
// ---------------------------------------------------------------------------

MFRC522::StatusCode readClassicTokenWithKey(const MFRC522::MIFARE_Key* keyA,
                                            byte outToken[TOKEN_BYTES]) {
  MFRC522::StatusCode status = nfc.PCD_Authenticate(
      MFRC522::PICC_CMD_MF_AUTH_KEY_A, CLASSIC_BLOCK_1,
      (MFRC522::MIFARE_Key*)keyA, &(nfc.uid));
  if (status != MFRC522::STATUS_OK) return status;

  return readClassicBlocks4And5(outToken);
}

bool writeClassicTokenUnlocked(const byte token[TOKEN_BYTES],
                               MFRC522::StatusCode* outStatus,
                               bool* outVerifyFailed) {
  *outVerifyFailed = false;
  MFRC522::MIFARE_Key key;
  fillDefaultKey(&key);

  MFRC522::StatusCode status = nfc.PCD_Authenticate(
      MFRC522::PICC_CMD_MF_AUTH_KEY_A, CLASSIC_BLOCK_1, &key, &(nfc.uid));
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  status = nfc.MIFARE_Write(CLASSIC_BLOCK_1, (byte*)token, 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  status = nfc.MIFARE_Write(CLASSIC_BLOCK_2, (byte*)(token + 16), 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  byte verifyBuf[TOKEN_BYTES];
  status = readClassicBlocks4And5(verifyBuf);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  if (memcmp(verifyBuf, token, TOKEN_BYTES) != 0) {
    *outVerifyFailed = true;
    *outStatus = MFRC522::STATUS_ERROR;
    return false;
  }

  *outStatus = MFRC522::STATUS_OK;
  return true;
}

// Writes 32-byte token to Blocks 4 & 5, verifies them, locks Sector 1 Trailer
// (Block 7) with [KeyA][78 77 88 69][KeyB], then re-authenticates with the NEW
// Key A and re-reads Blocks 4 & 5 as final proof.
bool lockWriteClassicToken(const char* uidHex,
                           const byte token[TOKEN_BYTES],
                           const MFRC522::MIFARE_Key* keyA,
                           const MFRC522::MIFARE_Key* keyB,
                           MFRC522::StatusCode* outStatus,
                           const __FlashStringHelper** outErrTag) {
  *outErrTag = F("WRITE_FAILED");

  // 1) Try authenticating with Key B first (re-issuing an already locked MNIS card)
  MFRC522::StatusCode status = nfc.PCD_Authenticate(
      MFRC522::PICC_CMD_MF_AUTH_KEY_B, CLASSIC_BLOCK_1,
      (MFRC522::MIFARE_Key*)keyB, &(nfc.uid));

  if (status != MFRC522::STATUS_OK) {
    // Re-wake stationary card and try Factory Default Key A (0xFF x 6)
    endCardSession();
    if (!waitForCard(1500UL)) {
      *outStatus = MFRC522::STATUS_TIMEOUT;
      *outErrTag = F("CARD_LOST_DURING_AUTH");
      return false;
    }
    if (!uidEqualsHex(uidHex)) {
      *outStatus = MFRC522::STATUS_ERROR;
      *outErrTag = F("UID_MISMATCH");
      return false;
    }

    MFRC522::MIFARE_Key defaultKey;
    fillDefaultKey(&defaultKey);
    status = nfc.PCD_Authenticate(
        MFRC522::PICC_CMD_MF_AUTH_KEY_A, CLASSIC_BLOCK_1,
        &defaultKey, &(nfc.uid));
    if (status != MFRC522::STATUS_OK) {
      *outStatus = status;
      *outErrTag = F("AUTH_FAILED_WITH_KEYB_AND_DEFAULT");
      return false;
    }
  }

  // 2) Write 32-byte opaque token to Blocks 4 & 5
  status = nfc.MIFARE_Write(CLASSIC_BLOCK_1, (byte*)token, 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  status = nfc.MIFARE_Write(CLASSIC_BLOCK_2, (byte*)(token + 16), 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  // 3) Mandatory pre-lock Read-Back Verification
  byte verifyBuf[TOKEN_BYTES];
  status = readClassicBlocks4And5(verifyBuf);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }
  if (memcmp(verifyBuf, token, TOKEN_BYTES) != 0) {
    *outStatus = MFRC522::STATUS_ERROR;
    *outErrTag = F("READBACK_VERIFY_MISMATCH");
    return false;
  }

  // 4) Write Sector 1 Trailer (Block 7): [KeyA 6B][78 77 88 69][KeyB 6B]
  //    Blocks 4..6: Read KeyA|KeyB, Write KeyB only
  //    Block  7   : Access Bits Read KeyA|KeyB / Write KeyB, Keys Write KeyB only
  byte trailer[16];
  memcpy(trailer, keyA->keyByte, KEY_BYTES);
  trailer[6] = 0x78;
  trailer[7] = 0x77;
  trailer[8] = 0x88;
  trailer[9] = 0x69;
  memcpy(trailer + 10, keyB->keyByte, KEY_BYTES);

  status = nfc.MIFARE_Write(CLASSIC_TRAILER, trailer, 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    *outErrTag = F("TRAILER_LOCK_FAILED");
    return false;
  }

  // 5) Post-Lock Proof: Halt, re-select, authenticate with NEW Key A, and verify 32B
  endCardSession();
  if (!waitForCard(1500UL)) {
    *outStatus = MFRC522::STATUS_TIMEOUT;
    *outErrTag = F("POSTLOCK_VERIFY_TIMEOUT");
    return false;
  }
  if (!uidEqualsHex(uidHex)) {
    *outStatus = MFRC522::STATUS_ERROR;
    *outErrTag = F("UID_MISMATCH");
    return false;
  }

  status = nfc.PCD_Authenticate(
      MFRC522::PICC_CMD_MF_AUTH_KEY_A, CLASSIC_BLOCK_1,
      (MFRC522::MIFARE_Key*)keyA, &(nfc.uid));
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    *outErrTag = F("POSTLOCK_KEYA_AUTH_FAILED");
    return false;
  }

  memset(verifyBuf, 0, TOKEN_BYTES);
  status = readClassicBlocks4And5(verifyBuf);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    *outErrTag = F("POSTLOCK_READ_FAILED");
    return false;
  }
  if (memcmp(verifyBuf, token, TOKEN_BYTES) != 0) {
    *outStatus = MFRC522::STATUS_ERROR;
    *outErrTag = F("POSTLOCK_VERIFY_MISMATCH");
    return false;
  }

  *outStatus = MFRC522::STATUS_OK;
  return true;
}

bool unlockClassicSector1(const char* uidHex,
                          const MFRC522::MIFARE_Key* keyB,
                          MFRC522::StatusCode* outStatus,
                          const __FlashStringHelper** outErrTag) {
  *outErrTag = F("UNLOCK_FAILED");

  MFRC522::StatusCode status = nfc.PCD_Authenticate(
      MFRC522::PICC_CMD_MF_AUTH_KEY_B, CLASSIC_BLOCK_1,
      (MFRC522::MIFARE_Key*)keyB, &(nfc.uid));
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    *outErrTag = F("AUTH_KEYB_FAILED");
    return false;
  }

  byte zeros[16];
  memset(zeros, 0, sizeof(zeros));
  status = nfc.MIFARE_Write(CLASSIC_BLOCK_1, zeros, 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }
  status = nfc.MIFARE_Write(CLASSIC_BLOCK_2, zeros, 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  // Restore factory Sector 1 Trailer: [FF..FF][FF 07 80 69][FF..FF]
  byte factoryTrailer[16];
  memset(factoryTrailer, 0xFF, 6);
  factoryTrailer[6] = 0xFF;
  factoryTrailer[7] = 0x07;
  factoryTrailer[8] = 0x80;
  factoryTrailer[9] = 0x69;
  memset(factoryTrailer + 10, 0xFF, 6);

  status = nfc.MIFARE_Write(CLASSIC_TRAILER, factoryTrailer, 16);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  endCardSession();
  if (!waitForCard(1500UL) || !uidEqualsHex(uidHex)) {
    *outStatus = MFRC522::STATUS_TIMEOUT;
    *outErrTag = F("POSTUNLOCK_VERIFY_TIMEOUT");
    return false;
  }

  MFRC522::MIFARE_Key defaultKey;
  fillDefaultKey(&defaultKey);
  status = nfc.PCD_Authenticate(
      MFRC522::PICC_CMD_MF_AUTH_KEY_A, CLASSIC_BLOCK_1,
      &defaultKey, &(nfc.uid));
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    *outErrTag = F("POSTUNLOCK_AUTH_FAILED");
    return false;
  }

  *outStatus = MFRC522::STATUS_OK;
  return true;
}

// ---------------------------------------------------------------------------
// MIFARE Ultralight Operations (NO authentication)
// ---------------------------------------------------------------------------

MFRC522::StatusCode readUltralightToken(byte outToken[TOKEN_BYTES]) {
  byte buf[18];
  byte size = sizeof(buf);

  MFRC522::StatusCode status = nfc.MIFARE_Read(UL_START_PAGE, buf, &size);
  if (status != MFRC522::STATUS_OK) return status;
  memcpy(outToken, buf, 16);

  size = sizeof(buf);
  status = nfc.MIFARE_Read(UL_START_PAGE + 4, buf, &size);
  if (status != MFRC522::STATUS_OK) return status;
  memcpy(outToken + 16, buf, 16);

  return MFRC522::STATUS_OK;
}

bool writeUltralightToken(const byte token[TOKEN_BYTES],
                          MFRC522::StatusCode* outStatus,
                          bool* outVerifyFailed) {
  *outVerifyFailed = false;
  MFRC522::StatusCode status = MFRC522::STATUS_OK;

  for (byte i = 0; i < UL_PAGE_COUNT; i++) {
    byte pageAddr = (byte)(UL_START_PAGE + i);
    status = nfc.MIFARE_Ultralight_Write(pageAddr, (byte*)(token + (i * 4)), 4);
    if (status != MFRC522::STATUS_OK) {
      *outStatus = status;
      return false;
    }
  }

  byte verifyBuf[TOKEN_BYTES];
  status = readUltralightToken(verifyBuf);
  if (status != MFRC522::STATUS_OK) {
    *outStatus = status;
    return false;
  }

  if (memcmp(verifyBuf, token, TOKEN_BYTES) != 0) {
    *outVerifyFailed = true;
    *outStatus = MFRC522::STATUS_ERROR;
    return false;
  }

  *outStatus = MFRC522::STATUS_OK;
  return true;
}

// ---------------------------------------------------------------------------
// Command Handlers
// ---------------------------------------------------------------------------

void handlePing() {
  byte fw = nfc.PCD_ReadRegister(MFRC522::VersionReg);
  bool alive = (fw != 0x00 && fw != 0xFF);
  Serial.print(F("{\"ok\":"));
  Serial.print(alive ? F("true") : F("false"));
  Serial.print(F(",\"cmd\":\"PING\",\"chip\":\"PN512\",\"fw\":\"0x"));
  printHexByte(fw);
  Serial.print(F("\",\"proto\":\"MNIS-NFC-2\",\"auto\":"));
  Serial.print(autoScanEnabled ? F("true") : F("false"));
  Serial.println(F("}"));
}

void handleInfo() {
  if (!waitForCard(CARD_WAIT_MS)) {
    printErrorJson(F("INFO"), F("NO_CARD_DETECTED"), 0);
    return;
  }

  MFRC522::PICC_Type piccType = nfc.PICC_GetType(nfc.uid.sak);

  Serial.print(F("{\"ok\":true,\"cmd\":\"INFO\",\"uid\":\""));
  printHexUpper(nfc.uid.uidByte, nfc.uid.size);
  Serial.print(F("\",\"uidLen\":"));
  Serial.print(nfc.uid.size);
  Serial.print(F(",\"sak\":\"0x"));
  printHexByte(nfc.uid.sak);
  Serial.print(F("\",\"type\":\""));
  printCardTypeTag(piccType);
  Serial.print(F("\",\"typeName\":\""));
  Serial.print(nfc.PICC_GetTypeName(piccType));
  Serial.println(F("\"}"));

  endCardSession();
}

void handleRead(char* args) {
  MFRC522::MIFARE_Key keyA;
  fillDefaultKey(&keyA);

  if (args) {
    char* keyArg = strtok(args, " ");
    if (keyArg && strlen(keyArg) > 0) {
      if (!hexToBytes(keyArg, keyA.keyByte, KEY_BYTES)) {
        printErrorJson(F("READ"), F("INVALID_KEYA_HEX_6B"), 0);
        return;
      }
    }
  }

  if (!waitForCard(CARD_WAIT_MS)) {
    printErrorJson(F("READ"), F("NO_CARD_DETECTED"), 0);
    return;
  }

  MFRC522::PICC_Type piccType = nfc.PICC_GetType(nfc.uid.sak);
  byte token[TOKEN_BYTES];
  MFRC522::StatusCode status = MFRC522::STATUS_ERROR;

  if (piccType == MFRC522::PICC_TYPE_MIFARE_1K) {
    status = readClassicTokenWithKey(&keyA, token);
  } else if (piccType == MFRC522::PICC_TYPE_MIFARE_UL) {
    status = readUltralightToken(token);
  } else {
    endCardSession();
    printErrorJson(F("READ"), F("UNSUPPORTED_CARD_TYPE"), (int)piccType);
    return;
  }

  endCardSession();

  if (status != MFRC522::STATUS_OK) {
    printErrorJson(F("READ"), F("READ_FAILED"), (int)status);
    return;
  }

  Serial.print(F("{\"ok\":true,\"cmd\":\"READ\",\"uid\":\""));
  printHexUpper(nfc.uid.uidByte, nfc.uid.size);
  Serial.print(F("\",\"sak\":\"0x"));
  printHexByte(nfc.uid.sak);
  Serial.print(F("\",\"type\":\""));
  printCardTypeTag(piccType);
  Serial.print(F("\",\"mem\":\""));
  Serial.print(piccType == MFRC522::PICC_TYPE_MIFARE_1K ? F("BLOCKS_4_5") : F("PAGES_4_11"));
  Serial.print(F("\",\"token\":\""));
  printHexUpper(token, TOKEN_BYTES);
  Serial.println(F("\"}"));
}

void handleWrite(char* args) {
  if (!args) {
    printErrorJson(F("WRITE"), F("MISSING_ARGS"), 0);
    return;
  }

  char* uidArg = strtok(args, " ");
  char* tokenArg = strtok(NULL, " ");
  if (!uidArg || !tokenArg) {
    printErrorJson(F("WRITE"), F("INVALID_SYNTAX"), 0);
    return;
  }

  byte tokenBytes[TOKEN_BYTES];
  if (!hexToBytes(tokenArg, tokenBytes, TOKEN_BYTES)) {
    printErrorJson(F("WRITE"), F("INVALID_TOKEN_HEX_32B"), 0);
    return;
  }

  if (!waitForCard(CARD_WAIT_MS)) {
    printErrorJson(F("WRITE"), F("NO_CARD_DETECTED"), 0);
    return;
  }

  if (!uidEqualsHex(uidArg)) {
    Serial.print(F("{\"ok\":false,\"cmd\":\"WRITE\",\"err\":\"UID_MISMATCH\",\"actualUid\":\""));
    printHexUpper(nfc.uid.uidByte, nfc.uid.size);
    Serial.println(F("\"}"));
    endCardSession();
    return;
  }

  MFRC522::PICC_Type piccType = nfc.PICC_GetType(nfc.uid.sak);
  MFRC522::StatusCode status = MFRC522::STATUS_ERROR;
  bool verifyFailed = false;
  bool success = false;

  if (piccType == MFRC522::PICC_TYPE_MIFARE_1K) {
    success = writeClassicTokenUnlocked(tokenBytes, &status, &verifyFailed);
  } else if (piccType == MFRC522::PICC_TYPE_MIFARE_UL) {
    success = writeUltralightToken(tokenBytes, &status, &verifyFailed);
  } else {
    endCardSession();
    printErrorJson(F("WRITE"), F("UNSUPPORTED_CARD_TYPE"), (int)piccType);
    return;
  }

  endCardSession();

  if (!success) {
    printErrorJson(
        F("WRITE"),
        verifyFailed ? F("READBACK_VERIFY_MISMATCH") : F("WRITE_FAILED"),
        (int)status);
    return;
  }

  Serial.print(F("{\"ok\":true,\"cmd\":\"WRITE\",\"verified\":true,\"locked\":false,\"uid\":\""));
  printHexUpper(nfc.uid.uidByte, nfc.uid.size);
  Serial.print(F("\",\"type\":\""));
  printCardTypeTag(piccType);
  Serial.print(F("\",\"mem\":\""));
  Serial.print(piccType == MFRC522::PICC_TYPE_MIFARE_1K ? F("BLOCKS_4_5") : F("PAGES_4_11"));
  Serial.print(F("\",\"token\":\""));
  printHexUpper(tokenBytes, TOKEN_BYTES);
  Serial.println(F("\"}"));
}

void handleLockWrite(char* args) {
  if (!args) {
    printErrorJson(F("LOCKWRITE"), F("MISSING_ARGS"), 0);
    return;
  }

  char* uidArg = strtok(args, " ");
  char* tokenArg = strtok(NULL, " ");
  char* keyAArg = strtok(NULL, " ");
  char* keyBArg = strtok(NULL, " ");
  if (!uidArg || !tokenArg || !keyAArg || !keyBArg) {
    printErrorJson(F("LOCKWRITE"), F("INVALID_SYNTAX"), 0);
    return;
  }

  byte tokenBytes[TOKEN_BYTES];
  MFRC522::MIFARE_Key keyA;
  MFRC522::MIFARE_Key keyB;
  if (!hexToBytes(tokenArg, tokenBytes, TOKEN_BYTES)) {
    printErrorJson(F("LOCKWRITE"), F("INVALID_TOKEN_HEX_32B"), 0);
    return;
  }
  if (!hexToBytes(keyAArg, keyA.keyByte, KEY_BYTES) ||
      !hexToBytes(keyBArg, keyB.keyByte, KEY_BYTES)) {
    printErrorJson(F("LOCKWRITE"), F("INVALID_KEY_HEX_6B"), 0);
    return;
  }

  if (!waitForCard(CARD_WAIT_MS)) {
    printErrorJson(F("LOCKWRITE"), F("NO_CARD_DETECTED"), 0);
    return;
  }

  if (!uidEqualsHex(uidArg)) {
    Serial.print(F("{\"ok\":false,\"cmd\":\"LOCKWRITE\",\"err\":\"UID_MISMATCH\",\"actualUid\":\""));
    printHexUpper(nfc.uid.uidByte, nfc.uid.size);
    Serial.println(F("\"}"));
    endCardSession();
    return;
  }

  MFRC522::PICC_Type piccType = nfc.PICC_GetType(nfc.uid.sak);
  if (piccType != MFRC522::PICC_TYPE_MIFARE_1K) {
    endCardSession();
    printErrorJson(F("LOCKWRITE"), F("LOCK_REQUIRES_MIFARE_1K"), (int)piccType);
    return;
  }

  MFRC522::StatusCode status = MFRC522::STATUS_ERROR;
  const __FlashStringHelper* errTag = F("WRITE_FAILED");
  bool success = lockWriteClassicToken(uidArg, tokenBytes, &keyA, &keyB, &status, &errTag);
  endCardSession();

  if (!success) {
    printErrorJson(F("LOCKWRITE"), errTag, (int)status);
    return;
  }

  Serial.print(F("{\"ok\":true,\"cmd\":\"LOCKWRITE\",\"verified\":true,\"locked\":true,\"keyVersion\":1,\"uid\":\""));
  printHexUpper(nfc.uid.uidByte, nfc.uid.size);
  Serial.print(F("\",\"type\":\"MIFARE_1K\",\"mem\":\"BLOCKS_4_5\",\"token\":\""));
  printHexUpper(tokenBytes, TOKEN_BYTES);
  Serial.println(F("\"}"));
}

void handleUnlock(char* args) {
  if (!args) {
    printErrorJson(F("UNLOCK"), F("MISSING_ARGS"), 0);
    return;
  }

  char* uidArg = strtok(args, " ");
  char* keyBArg = strtok(NULL, " ");
  if (!uidArg || !keyBArg) {
    printErrorJson(F("UNLOCK"), F("INVALID_SYNTAX"), 0);
    return;
  }

  MFRC522::MIFARE_Key keyB;
  if (!hexToBytes(keyBArg, keyB.keyByte, KEY_BYTES)) {
    printErrorJson(F("UNLOCK"), F("INVALID_KEY_HEX_6B"), 0);
    return;
  }

  if (!waitForCard(CARD_WAIT_MS)) {
    printErrorJson(F("UNLOCK"), F("NO_CARD_DETECTED"), 0);
    return;
  }

  if (!uidEqualsHex(uidArg)) {
    endCardSession();
    printErrorJson(F("UNLOCK"), F("UID_MISMATCH"), 0);
    return;
  }

  MFRC522::PICC_Type piccType = nfc.PICC_GetType(nfc.uid.sak);
  if (piccType != MFRC522::PICC_TYPE_MIFARE_1K) {
    endCardSession();
    printErrorJson(F("UNLOCK"), F("LOCK_REQUIRES_MIFARE_1K"), (int)piccType);
    return;
  }

  MFRC522::StatusCode status = MFRC522::STATUS_ERROR;
  const __FlashStringHelper* errTag = F("UNLOCK_FAILED");
  bool success = unlockClassicSector1(uidArg, &keyB, &status, &errTag);
  endCardSession();

  if (!success) {
    printErrorJson(F("UNLOCK"), errTag, (int)status);
    return;
  }

  Serial.print(F("{\"ok\":true,\"cmd\":\"UNLOCK\",\"unlocked\":true,\"uid\":\""));
  printHexUpper(nfc.uid.uidByte, nfc.uid.size);
  Serial.println(F("\"}"));
}

void processLine(char* line) {
  while (*line == ' ') line++;
  size_t len = strlen(line);
  while (len > 0 && (line[len - 1] == ' ' || line[len - 1] == '\r')) {
    line[--len] = '\0';
  }
  if (len == 0) return;

  if (strcmp(line, "PING") == 0) {
    handlePing();
  } else if (strcmp(line, "INFO") == 0) {
    handleInfo();
  } else if (strcmp(line, "READ") == 0) {
    handleRead(NULL);
  } else if (strncmp(line, "READ ", 5) == 0) {
    handleRead(line + 5);
  } else if (strncmp(line, "WRITE ", 6) == 0) {
    handleWrite(line + 6);
  } else if (strncmp(line, "LOCKWRITE ", 10) == 0) {
    handleLockWrite(line + 10);
  } else if (strncmp(line, "UNLOCK ", 7) == 0) {
    handleUnlock(line + 7);
  } else if (strcmp(line, "AUTO ON") == 0) {
    autoScanEnabled = true;
    nfc.PCD_Init();
    Serial.println(F("{\"ok\":true,\"cmd\":\"AUTO\",\"auto\":true}"));
  } else if (strcmp(line, "AUTO OFF") == 0) {
    autoScanEnabled = false;
    Serial.println(F("{\"ok\":true,\"cmd\":\"AUTO\",\"auto\":false}"));
  } else {
    printErrorJson(F("UNKNOWN"), F("UNKNOWN_COMMAND"), 0);
  }
}

// ---------------------------------------------------------------------------
// Arduino Setup & Main Loop
// ---------------------------------------------------------------------------

void setup() {
  Serial.begin(SERIAL_BAUD);
  while (!Serial) {
    ;
  }
  SPI.begin();
  nfc.PCD_Init();
  delay(30);

  byte fw = nfc.PCD_ReadRegister(MFRC522::VersionReg);
  Serial.print(F("{\"event\":\"READY\",\"chip\":\"PN512\",\"fw\":\"0x"));
  printHexByte(fw);
  Serial.println(F("\",\"proto\":\"MNIS-NFC-2\"}"));
}

void loop() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      if (cmdOverflow) {
        cmdOverflow = false;
        cmdLen = 0;
        printErrorJson(F("LINE"), F("LINE_TOO_LONG"), 0);
      } else {
        cmdBuf[cmdLen] = '\0';
        cmdLen = 0;
        processLine(cmdBuf);
      }
    } else if (c != '\r') {
      if (cmdLen < CMD_BUF_SIZE - 1) {
        cmdBuf[cmdLen++] = c;
      } else {
        cmdOverflow = true;
      }
    }
  }

  // In AUTO mode, emit TAP with UID & type so the Portal fetches Read-Only Key A
  // for locked MIFARE Classic 1KB cards before reading Sector 1.
  if (autoScanEnabled && (millis() - lastAutoScanMs) >= 600UL) {
    if (nfc.PICC_IsNewCardPresent() && nfc.PICC_ReadCardSerial()) {
      lastAutoScanMs = millis();
      MFRC522::PICC_Type piccType = nfc.PICC_GetType(nfc.uid.sak);
      Serial.print(F("{\"event\":\"TAP\",\"ok\":true,\"uid\":\""));
      printHexUpper(nfc.uid.uidByte, nfc.uid.size);
      Serial.print(F("\",\"sak\":\"0x"));
      printHexByte(nfc.uid.sak);
      Serial.print(F("\",\"type\":\""));
      printCardTypeTag(piccType);
      Serial.println(F("\"}"));
      endCardSession();
    }
  }
}
