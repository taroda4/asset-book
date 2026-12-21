/**
 * マイ資産帳 - データ保存用 API（Google Apps Script）
 *
 * このコードはスプレッドシートの「拡張機能 > Apps Script」に貼り付けて使います。
 * 画面（GitHub Pages）から送られてきた依頼を受け取り、スプレッドシートに読み書きします。
 *
 * 事前設定（プロジェクトの設定 > スクリプト プロパティ）:
 *   CLIENT_ID     … Google Cloud で発行した OAuth クライアント ID
 *   ALLOWED_EMAIL … このアプリを使ってよい Google アカウントのメールアドレス
 */

// ===== シートの定義 =====
const SHEETS = {
  accounts: ['id', 'name', 'type', 'institution', 'sortOrder', 'active', 'note'],
  balances: ['month', 'accountId', 'amount', 'updatedAt'],
  points: ['id', 'name', 'kind', 'rate', 'includeInTotal', 'sortOrder', 'active'],
  pointBalances: ['month', 'pointId', 'amount', 'expiry', 'expiryAmount', 'updatedAt'],
};

const NUMBER_FIELDS = ['amount', 'sortOrder', 'rate', 'expiryAmount'];
const BOOLEAN_FIELDS = ['active', 'includeInTotal'];

const ACCOUNT_TYPES = ['bank', 'securities', 'nisa', 'ideco', 'cash', 'emoney', 'crypto', 'insurance', 'realestate', 'other', 'mortgage', 'loan'];

// 暗証番号ロックの設定
const PIN_IDLE_SEC = 600;   // 10分間操作がなければロック
const PIN_MAX_FAILS = 5;    // 5回続けて間違えたら
const PIN_LOCK_SEC = 900;   // 15分間ロック
const POINT_KINDS = ['point', 'mile'];

const DEFAULT_POINTS = [
  ['楽天ポイント', 'point'],
  ['Vポイント', 'point'],
  ['dポイント', 'point'],
  ['Pontaポイント', 'point'],
  ['PayPayポイント', 'point'],
  ['ANAマイル', 'mile'],
  ['JALマイル', 'mile'],
];

const DEFAULT_ACCOUNTS = [
  ['SBI証券', 'securities', 'SBI証券'],
  ['楽天証券', 'securities', '楽天証券'],
];

// ===== 初期設定（最初に1回だけ実行） =====
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (name) {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const headers = SHEETS[name];
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });

  if (readTable_('points').length === 0) {
    writeTable_('points', DEFAULT_POINTS.map(function (p, i) {
      return { id: newId_(), name: p[0], kind: p[1], rate: 1, includeInTotal: true, sortOrder: i + 1, active: true };
    }));
  }
  if (readTable_('accounts').length === 0) {
    writeTable_('accounts', DEFAULT_ACCOUNTS.map(function (a, i) {
      return { id: newId_(), name: a[0], type: a[1], institution: a[2], sortOrder: i + 1, active: true, note: '' };
    }));
  }

  const props = PropertiesService.getScriptProperties();
  const missing = ['CLIENT_ID', 'ALLOWED_EMAIL'].filter(function (k) { return !props.getProperty(k); });
  if (missing.length) {
    Logger.log('シートの準備は完了しました。次に、スクリプト プロパティ ' + missing.join(' と ') + ' を設定してください。');
  } else {
    Logger.log('準備はすべて完了しています。');
  }
}

// ===== 設定の確認（うまくログインできないときに、Apps Script の画面で実行） =====
function checkSettings() {
  const props = PropertiesService.getScriptProperties();
  const rawClient = props.getProperty('CLIENT_ID');
  const rawEmail = props.getProperty('ALLOWED_EMAIL');
  const me = Session.getEffectiveUser().getEmail();
  const lines = [];
  lines.push('スクリプト プロパティの名前一覧: ' + JSON.stringify(props.getKeys()));
  lines.push('CLIENT_ID: ' + (rawClient ? (/\.apps\.googleusercontent\.com$/.test(cleanValue_(rawClient)) ? 'OK' : '形式が違う可能性があります → ' + JSON.stringify(rawClient)) : '未登録です'));
  if (!rawEmail) {
    lines.push('ALLOWED_EMAIL: 未登録です');
  } else {
    lines.push('ALLOWED_EMAIL（登録されている値そのまま）: ' + JSON.stringify(rawEmail));
    const odd = Array.from(rawEmail).filter(function (c) { return !/[A-Za-z0-9.@_+\-]/.test(c); });
    if (odd.length) lines.push('  → 半角英数字以外の文字が入っています: ' + JSON.stringify(odd.join('')) + '（自動で補正して比較します）');
    lines.push('このスクリプトの持ち主のアカウント: ' + me);
    lines.push(normalizeEmail_(rawEmail) === normalizeEmail_(me)
      ? '判定: 一致しています。このアカウントでログインすれば利用できます。'
      : '判定: 一致していません。ALLOWED_EMAIL を ' + me + ' に直してください。');
  }
  lines.push('暗証番号: ' + (props.getProperty('PIN_HASH') ? '設定済み' : '未設定（アプリを開くと設定画面になります）'));
  Logger.log(lines.join('\n'));
}

// ===== 入口 =====
function doGet() {
  return json_({ ok: true, message: 'マイ資産帳 API は動いています。' });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verifyToken_(req.token);
    const data = handleWithPin_(req.action, req.payload || {}, req.session);
    return json_({ ok: true, data: data });
  } catch (err) {
    const code = err && err.code ? err.code : 'ERROR';
    return json_({ ok: false, code: code, error: String(err && err.message ? err.message : err) });
  }
}

// ===== 暗証番号 =====
function handleWithPin_(action, payload, session) {
  if (action === 'pinStatus') return { pinSet: !!pinProps_().getProperty('PIN_HASH') };
  if (action === 'unlock') return withSession_(unlock_(payload.pin));
  if (action === 'setPin') return withSession_(setPin_(payload));
  requirePin_(session);
  return handle_(action, payload);
}

function pinProps_() { return PropertiesService.getScriptProperties(); }

function withSession_(session) {
  const data = getAll_();
  data.session = session;
  return data;
}

function newSession_() {
  const session = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('pin_' + hash_(session), '1', PIN_IDLE_SEC);
  return session;
}

function requirePin_(session) {
  if (!pinProps_().getProperty('PIN_HASH')) throw appError_('PIN_SETUP', '最初に暗証番号を設定してください。');
  const cache = CacheService.getScriptCache();
  const key = session ? 'pin_' + hash_(String(session)) : '';
  if (!key || !cache.get(key)) throw appError_('PIN_REQUIRED', '暗証番号を入力してください。');
  cache.put(key, '1', PIN_IDLE_SEC); // 操作するたびに10分延長
}

function pinHash_(pin, salt) {
  let h = salt + ':' + pin;
  for (let i = 0; i < 100; i++) h = hash_(h);
  return h;
}

// 暗証番号を照合する（間違いの回数を数え、上限を超えたらロック）
function checkPin_(pin) {
  const props = pinProps_();
  const now = Math.floor(Date.now() / 1000);
  const lockUntil = Number(props.getProperty('PIN_LOCK_UNTIL') || 0);
  if (lockUntil > now) {
    throw appError_('PIN_LOCKED', '暗証番号を続けて間違えたため、あと約' + Math.ceil((lockUntil - now) / 60) + '分間は入力できません。');
  }
  if (pinHash_(String(pin || ''), props.getProperty('PIN_SALT')) === props.getProperty('PIN_HASH')) {
    props.deleteProperty('PIN_FAILS');
    return;
  }
  const fails = Number(props.getProperty('PIN_FAILS') || 0) + 1;
  if (fails >= PIN_MAX_FAILS) {
    props.setProperty('PIN_LOCK_UNTIL', String(now + PIN_LOCK_SEC));
    props.deleteProperty('PIN_FAILS');
    throw appError_('PIN_LOCKED', '暗証番号を' + PIN_MAX_FAILS + '回間違えたため、15分間は入力できません。');
  }
  props.setProperty('PIN_FAILS', String(fails));
  throw appError_('PIN_WRONG', '暗証番号が違います（あと' + (PIN_MAX_FAILS - fails) + '回間違えると15分間ロックされます）。');
}

function unlock_(pin) {
  if (!pinProps_().getProperty('PIN_HASH')) throw appError_('PIN_SETUP', '最初に暗証番号を設定してください。');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { checkPin_(pin); } finally { lock.releaseLock(); }
  return newSession_();
}

function setPin_(payload) {
  const pin = String(payload.pin || '');
  if (!/^\d{6}$/.test(pin)) throw new Error('暗証番号は数字6桁で入力してください。');
  const props = pinProps_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (props.getProperty('PIN_HASH')) checkPin_(payload.currentPin); // 変更時は今の番号が必要
    const salt = Utilities.getUuid();
    props.setProperties({ PIN_SALT: salt, PIN_HASH: pinHash_(pin, salt) });
  } finally {
    lock.releaseLock();
  }
  return newSession_();
}

// 暗証番号を忘れたとき：Apps Script の画面でこの関数を実行すると、暗証番号が消えます。
// そのあとアプリを開くと、新しい暗証番号を設定する画面になります。
function resetPin() {
  const props = pinProps_();
  ['PIN_HASH', 'PIN_SALT', 'PIN_FAILS', 'PIN_LOCK_UNTIL'].forEach(function (k) { props.deleteProperty(k); });
  Logger.log('暗証番号をリセットしました。アプリを開いて、新しい暗証番号を設定してください。');
}

function handle_(action, payload) {
  switch (action) {
    case 'getAll':
      return getAll_();
    case 'saveAccounts':
      return withLock_(function () { upsert_('accounts', payload.accounts, sanitizeAccount_); });
    case 'savePoints':
      return withLock_(function () { upsert_('points', payload.points, sanitizePoint_); });
    case 'saveMonth':
      return withLock_(function () { saveMonth_(payload); });
    case 'upsertMonth':
      // 入力した項目だけを保存する（1件ずつの自動保存用。返事は小さく）
      withLock_(function () { upsertMonth_(payload); }, true);
      return { saved: true };
    case 'deleteMonth':
      return withLock_(function () { deleteMonth_(payload.month); });
    case 'deleteAccount':
      return withLock_(function () { deleteItem_('accounts', 'balances', 'accountId', payload.id); });
    case 'deletePoint':
      return withLock_(function () { deleteItem_('points', 'pointBalances', 'pointId', payload.id); });
    default:
      throw new Error('不明な操作です: ' + action);
  }
}

// ===== ログイン確認 =====
function verifyToken_(token) {
  const props = PropertiesService.getScriptProperties();
  const clientId = cleanValue_(props.getProperty('CLIENT_ID'));
  const allowed = normalizeEmail_(props.getProperty('ALLOWED_EMAIL'));
  if (!clientId || !allowed) {
    throw appError_('CONFIG', 'サーバーの設定が終わっていません（スクリプト プロパティを確認してください）。');
  }
  if (!token) throw appError_('AUTH', 'ログインしてください。');

  const cache = CacheService.getScriptCache();
  const key = 'tok_' + hash_(token);
  if (cache.get(key)) return;

  const res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
    { muteHttpExceptions: true }
  );
  if (res.getResponseCode() !== 200) throw appError_('AUTH', 'ログインの有効期限が切れました。もう一度ログインしてください。');

  const info = JSON.parse(res.getContentText());
  if (info.aud !== clientId) throw appError_('AUTH', 'ログイン情報が正しくありません。');
  if (String(info.email_verified) !== 'true') throw appError_('AUTH', 'メールアドレスが確認されていないアカウントです。');
  const email = String(info.email || '').toLowerCase();
  if (normalizeEmail_(email) !== allowed) {
    throw appError_('FORBIDDEN', 'このアカウント（' + email + '）では利用できません。スクリプト プロパティ ALLOWED_EMAIL と同じアカウントでログインしてください。');
  }
  const ttl = Math.min(600, Number(info.exp) - Math.floor(Date.now() / 1000));
  if (ttl > 0) cache.put(key, '1', ttl);
}

// ===== 各操作 =====
function getAll_() {
  return {
    accounts: readTable_('accounts'),
    balances: readTable_('balances'),
    points: readTable_('points'),
    pointBalances: readTable_('pointBalances'),
  };
}

function upsert_(sheet, items, sanitize) {
  if (!Array.isArray(items)) throw new Error('データの形式が正しくありません。');
  const rows = readTable_(sheet);
  items.forEach(function (raw) {
    const item = sanitize(raw);
    const idx = rows.findIndex(function (r) { return r.id === item.id; });
    if (idx >= 0) rows[idx] = item; else rows.push(item);
  });
  writeTable_(sheet, rows);
}

function sanitizeAccount_(a) {
  const name = String(a.name || '').trim();
  if (!name) throw new Error('口座名を入力してください。');
  if (ACCOUNT_TYPES.indexOf(a.type) < 0) throw new Error('口座の種類が正しくありません。');
  return {
    id: a.id ? String(a.id) : newId_(),
    name: name,
    type: a.type,
    institution: String(a.institution || '').trim(),
    sortOrder: Number(a.sortOrder) || 0,
    active: a.active !== false,
    note: String(a.note || ''),
  };
}

function sanitizePoint_(p) {
  const name = String(p.name || '').trim();
  if (!name) throw new Error('ポイント名を入力してください。');
  if (POINT_KINDS.indexOf(p.kind) < 0) throw new Error('ポイントの種類が正しくありません。');
  const rate = Number(p.rate);
  return {
    id: p.id ? String(p.id) : newId_(),
    name: name,
    kind: p.kind,
    rate: isFinite(rate) && rate >= 0 ? rate : 1,
    includeInTotal: p.includeInTotal !== false,
    sortOrder: Number(p.sortOrder) || 0,
    active: p.active !== false,
  };
}

function saveMonth_(payload) {
  const month = checkMonth_(payload.month);
  const now = new Date().toISOString();

  const balances = readTable_('balances').filter(function (r) { return r.month !== month; });
  (payload.balances || []).forEach(function (b) {
    const amount = toNumber_(b.amount);
    if (amount === null || !b.accountId) return;
    balances.push({ month: month, accountId: String(b.accountId), amount: amount, updatedAt: now });
  });
  writeTable_('balances', balances);

  const pbs = readTable_('pointBalances').filter(function (r) { return r.month !== month; });
  (payload.pointBalances || []).forEach(function (p) {
    const amount = toNumber_(p.amount);
    if (amount === null || !p.pointId) return;
    const expiry = /^\d{4}-\d{2}-\d{2}$/.test(String(p.expiry || '')) ? String(p.expiry) : '';
    pbs.push({
      month: month, pointId: String(p.pointId), amount: amount, expiry: expiry,
      expiryAmount: toNumber_(p.expiryAmount), updatedAt: now,
    });
  });
  writeTable_('pointBalances', pbs);
}

// 指定した項目の残高だけを書き換える（amount が空なら、その月の値を消す）
function upsertMonth_(payload) {
  const month = checkMonth_(payload.month);
  const now = new Date().toISOString();
  const bl = payload.balances || [];
  if (bl.length) {
    const ids = bl.map(function (b) { return String(b.accountId || ''); });
    const rows = readTable_('balances').filter(function (r) { return !(r.month === month && ids.indexOf(r.accountId) >= 0); });
    bl.forEach(function (b) {
      const amount = toNumber_(b.amount);
      if (amount === null || !b.accountId) return;
      rows.push({ month: month, accountId: String(b.accountId), amount: amount, updatedAt: now });
    });
    writeTable_('balances', rows);
  }
  const pl = payload.pointBalances || [];
  if (pl.length) {
    const pids = pl.map(function (p) { return String(p.pointId || ''); });
    const rows = readTable_('pointBalances').filter(function (r) { return !(r.month === month && pids.indexOf(r.pointId) >= 0); });
    pl.forEach(function (p) {
      const amount = toNumber_(p.amount);
      if (amount === null || !p.pointId) return;
      const expiry = /^\d{4}-\d{2}-\d{2}$/.test(String(p.expiry || '')) ? String(p.expiry) : '';
      rows.push({ month: month, pointId: String(p.pointId), amount: amount, expiry: expiry, expiryAmount: toNumber_(p.expiryAmount), updatedAt: now });
    });
    writeTable_('pointBalances', rows);
  }
}

// 口座（またはポイント）と、その残高の記録をまとめて削除する
function deleteItem_(sheet, balanceSheet, key, id) {
  id = String(id || '');
  if (!id) throw new Error('削除する対象が指定されていません。');
  writeTable_(sheet, readTable_(sheet).filter(function (r) { return r.id !== id; }));
  writeTable_(balanceSheet, readTable_(balanceSheet).filter(function (r) { return r[key] !== id; }));
}

function deleteMonth_(month) {
  month = checkMonth_(month);
  writeTable_('balances', readTable_('balances').filter(function (r) { return r.month !== month; }));
  writeTable_('pointBalances', readTable_('pointBalances').filter(function (r) { return r.month !== month; }));
}

// ===== シートの読み書き =====
function readTable_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('シート「' + name + '」がありません。setup を実行してください。');
  const headers = SHEETS[name];
  const last = sh.getLastRow();
  if (last < 2) return [];
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const values = sh.getRange(2, 1, last - 1, headers.length).getValues();
  return values
    .filter(function (row) { return row.some(function (v) { return v !== ''; }); })
    .map(function (row) {
      const obj = {};
      headers.forEach(function (h, i) {
        let v = row[i];
        // シートを直接編集して日付に変換されてしまった場合も、文字列に戻して扱う
        if (v instanceof Date) v = Utilities.formatDate(v, tz, h === 'month' ? 'yyyy-MM' : 'yyyy-MM-dd');
        if (NUMBER_FIELDS.indexOf(h) >= 0) obj[h] = toNumber_(v);
        else if (BOOLEAN_FIELDS.indexOf(h) >= 0) obj[h] = v === true || String(v).toUpperCase() === 'TRUE';
        else obj[h] = String(v);
      });
      return obj;
    });
}

function writeTable_(name, rows) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  const headers = SHEETS[name];
  const last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, headers.length).clearContent();
  if (!rows.length) return;
  if (sh.getMaxRows() < rows.length + 1) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 1 - sh.getMaxRows());
  const values = rows.map(function (r) {
    return headers.map(function (h) {
      const v = r[h];
      if (v === null || v === undefined) return '';
      if (BOOLEAN_FIELDS.indexOf(h) >= 0) return v ? 'TRUE' : 'FALSE';
      return NUMBER_FIELDS.indexOf(h) >= 0 ? v : String(v);
    });
  });
  const range = sh.getRange(2, 1, rows.length, headers.length);
  // 文字列（例: 2026-12）が日付に自動変換されないよう、文字列の列は書式を「書式なしテキスト」にする
  headers.forEach(function (h, i) {
    if (NUMBER_FIELDS.indexOf(h) < 0) sh.getRange(2, i + 1, rows.length, 1).setNumberFormat('@');
  });
  range.setValues(values);
}

// ===== 小さな道具 =====
function withLock_(fn, noResult) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    fn();
  } finally {
    lock.releaseLock();
  }
  return noResult ? null : getAll_();
}

function checkMonth_(m) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''))) throw new Error('月の形式が正しくありません（例: 2026-12）。');
  return String(m);
}

function toNumber_(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[,\s円¥]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return isFinite(n) ? n : null;
}

// 前後の空白・引用符や、見えない文字を取り除く
function cleanValue_(v) {
  return String(v || '')
    .normalize('NFKC')
    .replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/^['"“”‘’]+|['"“”‘’]+$/g, '');
}

// メールアドレスを比較しやすい形にそろえる（全角→半角、大文字→小文字、Gmail のドットや +以降は無視）
function normalizeEmail_(v) {
  const s = cleanValue_(v).replace(/^mailto:/i, '').toLowerCase();
  const at = s.lastIndexOf('@');
  if (at < 0) return s;
  let local = s.slice(0, at);
  let domain = s.slice(at + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.split('+')[0].replace(/\./g, '');
    domain = 'gmail.com';
  }
  return local + '@' + domain;
}

function newId_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 10);
}

function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); })
    .join('');
}

function appError_(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
