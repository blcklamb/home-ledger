import { createApi } from './api.ts';
import type { GoogleClaims } from './auth.ts';
import { backupMonthly } from './backup.ts';
import { koreanDate } from '../shared/date.ts';
import { createTabs, sheetStore } from './sheet-store.ts';

function setting(name: string): string {
  const value = PropertiesService.getScriptProperties().getProperty(name)?.trim();
  if (!value) throw new Error(`스크립트 속성 ${name}을 입력해 주세요`);
  return value;
}

function sha256(value: string): string {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8)
    .map((byte) => (byte & 0xff).toString(16).padStart(2, '0')).join('');
}

function fetchClaims(idToken: string): GoogleClaims | null {
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  return response.getResponseCode() === 200 ? JSON.parse(response.getContentText()) as GoogleClaims : null;
}

function respond(result: unknown) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

/** 편집기에서 처음 한 번 실행한다. 상대방 이메일을 추가한 뒤 다시 실행해도 기존 자료는 유지된다. */
export function setup(): void {
  const properties = PropertiesService.getScriptProperties();
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) properties.setProperty('SPREADSHEET_ID', active.getId());
  const book = SpreadsheetApp.openById(setting('SPREADSHEET_ID'));
  setting('GOOGLE_CLIENT_ID');
  createTabs(book);
  const { members } = sheetStore(book);
  const existing = members.all();
  if (!existing.some((row) => row.id === 'owner')) {
    members.append({ id: 'owner', role: 'owner', email: setting('OWNER_EMAIL'), sub: '' });
  }
  const partnerEmail = properties.getProperty('PARTNER_EMAIL')?.trim();
  if (partnerEmail && !existing.some((row) => row.id === 'partner')) {
    members.append({ id: 'partner', role: 'partner', email: partnerEmail, sub: '' });
  }
}

/** 백업에 실패해도 이미 저장한 요청은 성공으로 응답한다. */
function backup(book: GoogleAppsScript.Spreadsheet.Spreadsheet): void {
  const properties = PropertiesService.getScriptProperties();
  try {
    backupMonthly({
      today: koreanDate(new Date()),
      get: (key) => properties.getProperty(key),
      set: (key, value) => { properties.setProperty(key, value); },
      copy: (name) => { book.copy(name); },
    });
  } catch (error) {
    console.error('월 백업 실패', error instanceof Error ? error.stack : error);
  }
}

export function doPost(event: GoogleAppsScript.Events.DoPost) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20_000);
    const book = SpreadsheetApp.openById(setting('SPREADSHEET_ID'));
    const api = createApi({
      store: sheetStore(book),
      clientId: setting('GOOGLE_CLIENT_ID'),
      now: () => new Date(),
      randomToken: () => (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''),
      hash: sha256,
      fetchClaims,
    });
    const result = api(event.postData?.contents ?? '');
    SpreadsheetApp.flush();
    backup(book);
    return respond(result);
  } catch (error) {
    console.error(error instanceof Error ? error.stack : error);
    return respond({ ok: false, error: { code: 'SERVER_ERROR', message: '저장소에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요' } });
  } finally {
    lock.releaseLock();
  }
}
