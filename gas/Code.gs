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
  accounts: ['id', 'name', 'type', 'institution', 'sortOrder', 'active', 'note', 'branchName', 'branchNo', 'accountKind', 'accountNo'],
  balances: ['month', 'accountId', 'amount', 'updatedAt', 'cost', 'quantity'],
  points: ['id', 'name', 'kind', 'rate', 'includeInTotal', 'sortOrder', 'active'],
  pointBalances: ['month', 'pointId', 'amount', 'expiry', 'expiryAmount', 'updatedAt'],
  // 家計の収支
  categories: ['id', 'name', 'section', 'budget', 'sortOrder', 'active', 'link', 'note'],
  plEntries: ['month', 'categoryId', 'amount', 'updatedAt'],
  plBudgets: ['month', 'categoryId', 'amount', 'updatedAt'],
  recurring: ['id', 'name', 'amount', 'cycle', 'startMonth', 'categoryId', 'sortOrder', 'active', 'note', 'email', 'payFrom', 'payDay'],
  // 契約（カード・電子マネーと、チャージのルート）。カード番号の全桁・暗証番号は保存しない
  cards: ['id', 'name', 'kind', 'accountId', 'payDay', 'annualFee', 'reward', 'last4', 'expiryMonth', 'lostPhone', 'email', 'note', 'sortOrder', 'active'],
  charges: ['id', 'fromKey', 'toId', 'toName', 'point', 'reward', 'note', 'sortOrder'],
  // 事業の帳簿
  bizEntries: ['id', 'date', 'kind', 'title', 'account', 'amount', 'ratio', 'payment', 'source', 'student', 'memo', 'groupId', 'updatedAt'],
  bizPresets: ['id', 'name', 'kind', 'account', 'ratio', 'payment', 'sortOrder', 'active'],
  settings: ['key', 'value'],
  // 証券会社の CSV の銘柄と、アプリの口座の対応
  csvMap: ['key', 'accountId'],
};

const NUMBER_FIELDS = ['amount', 'sortOrder', 'rate', 'expiryAmount', 'budget', 'ratio', 'cycle', 'cost', 'quantity', 'annualFee'];
const MONTH_FIELDS = ['month', 'startMonth', 'expiryMonth'];
const PL_SECTIONS = ['income', 'fixed', 'variable', 'invest'];
const BIZ_KINDS = ['income', 'expense'];
const SETTING_KEYS = ['incomeAccountName'];

// シートが無いときに最初に入れておく内容
const DEFAULT_ROWS = {
  categories: [
    ['給料', 'income', 345000], ['事業所得', 'income', null, 'biz'], ['児童手当・その他', 'income', 0],
    ['住居費', 'fixed', 0], ['水道光熱費', 'fixed', 0], ['通信費', 'fixed', 0], ['保険料', 'fixed', 0], ['サブスク・定額サービス', 'fixed', 0],
    ['食費・日用品', 'variable', 0], ['外食・レジャー', 'variable', 0], ['教育費・子供関連', 'variable', 0], ['交通費', 'variable', 0], ['医療費・美容', 'variable', 0], ['雑費・特別費', 'variable', 0],
    ['つみたてNISA', 'invest', 0], ['iDeCo', 'invest', 0],
  ].map(function (c, i) { return { id: 'c' + (i + 1), name: c[0], section: c[1], budget: c[2], sortOrder: i + 1, active: true, link: c[3] || '', note: '' }; }),
  bizPresets: [
    ['売上（保護者から個別）', 'income', '売上高', 100], ['ロイヤリティ', 'expense', '支払手数料', 100],
    ['スマホ代', 'expense', '通信費', 50], ['インターネット代', 'expense', '通信費', 50],
    ['事業所の家賃（電気代込み）', 'expense', '地代家賃', 100], ['自宅の電気代', 'expense', '水道光熱費', 10],
    ['パソコン関連', 'expense', '消耗品費', 100], ['備品', 'expense', '消耗品費', 100], ['広告費', 'expense', '広告宣伝費', 100],
    ['交通費', 'expense', '旅費交通費', 100], ['講師への業務委託', 'expense', '外注費', 100],
    ['保護者面談のカフェ', 'expense', '会議費', 100], ['飲食代', 'expense', '接待交際費', 100],
    ['住宅ローン利息（自宅分・年1回）', 'expense', '利子割引料', 10], ['建物の減価償却費（自宅分・年1回）', 'expense', '減価償却費', 10],
  ].map(function (b, i) { return { id: 'p' + (i + 1), name: b[0], kind: b[1], account: b[2], ratio: b[3], payment: 'personal', sortOrder: i + 1, active: true }; }),
  settings: [{ key: 'incomeAccountName', value: '個人の口座' }],
};
const BOOLEAN_FIELDS = ['active', 'includeInTotal'];

const ACCOUNT_TYPES = ['bank', 'securities', 'nisa', 'ideco', 'cash', 'emoney', 'crypto', 'insurance', 'realestate', 'other', 'mortgage', 'loan'];

// 暗証番号ロックの設定
const PIN_IDLE_SEC = 600;   // 10分間操作がなければロック
const PIN_MAX_FAILS = 5;    // 5回続けて間違えたら
const PIN_LOCK_SEC = 900;   // 15分間ロック
const POINT_KINDS = ['point', 'mile'];
const CARD_KINDS = ['credit', 'debit', 'prepaid', 'emoney'];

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
    const sh = sheet_(name);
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
    // ----- 家計の収支 -----
    case 'saveCategories':
      return withLock_(function () { upsert_('categories', payload.categories, sanitizeCategory_); });
    case 'deleteCategory':
      return withLock_(function () {
        deleteItem_('categories', 'plEntries', 'categoryId', payload.id);
        writeTable_('plBudgets', readTable_('plBudgets').filter(function (r) { return r.categoryId !== String(payload.id); }));
      });
    case 'saveRecurring':
      return withLock_(function () { upsert_('recurring', payload.recurring, sanitizeRecurring_); });
    case 'deleteRecurring':
      return withLock_(function () { writeTable_('recurring', readTable_('recurring').filter(function (r) { return r.id !== String(payload.id); })); });
    // ----- 契約 -----
    case 'saveCards':
      return withLock_(function () { upsert_('cards', payload.cards, sanitizeCard_); });
    case 'deleteCard':
      return withLock_(function () {
        const id = String(payload.id || '');
        writeTable_('charges', readTable_('charges').filter(function (r) { return r.fromKey !== 'card:' + id; }));
        writeTable_('cards', readTable_('cards').filter(function (r) { return r.id !== id; }));
      });
    case 'saveCharges':
      return withLock_(function () { upsert_('charges', payload.charges, sanitizeCharge_); });
    case 'deleteCharge':
      return withLock_(function () { writeTable_('charges', readTable_('charges').filter(function (r) { return r.id !== String(payload.id); })); });
    case 'upsertPl':
      withLock_(function () { upsertPl_(payload); }, true);
      return { saved: true };
    // ----- 事業の帳簿 -----
    case 'saveBizEntries':
      withLock_(function () { upsert_('bizEntries', payload.entries, sanitizeBizEntry_); }, true);
      return { saved: true };
    case 'deleteBizEntries':
      withLock_(function () {
        const ids = (payload.ids || []).map(String);
        writeTable_('bizEntries', readTable_('bizEntries').filter(function (r) { return ids.indexOf(r.id) < 0; }));
      }, true);
      return { saved: true };
    case 'saveBizPresets':
      return withLock_(function () { upsert_('bizPresets', payload.bizPresets, sanitizePreset_); });
    case 'deleteBizPreset':
      return withLock_(function () { writeTable_('bizPresets', readTable_('bizPresets').filter(function (r) { return r.id !== String(payload.id); })); });
    case 'saveCsvMap':
      withLock_(function () {
        const rows = readTable_('csvMap');
        (payload.items || []).forEach(function (x) {
          const key = String(x.key || '');
          if (!key) return;
          const i = rows.findIndex(function (r) { return r.key === key; });
          const item = { key: key, accountId: String(x.accountId || '') };
          if (i >= 0) rows[i] = item; else rows.push(item);
        });
        writeTable_('csvMap', rows);
      }, true);
      return { saved: true };
    case 'saveSettings':
      return withLock_(function () { saveSettings_(payload.settings); });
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
    categories: readTable_('categories'),
    plEntries: readTable_('plEntries'),
    plBudgets: readTable_('plBudgets'),
    recurring: readTable_('recurring'),
    cards: readTable_('cards'),
    charges: readTable_('charges'),
    bizEntries: readTable_('bizEntries'),
    bizPresets: readTable_('bizPresets'),
    settings: readTable_('settings'),
    csvMap: readTable_('csvMap'),
  };
}

function sanitizeCategory_(c) {
  const name = String(c.name || '').trim();
  if (!name) throw new Error('科目の名前を入力してください。');
  if (PL_SECTIONS.indexOf(c.section) < 0) throw new Error('科目の区分が正しくありません。');
  return {
    id: c.id ? String(c.id) : newId_(), name: name, section: c.section,
    budget: toNumber_(c.budget), sortOrder: Number(c.sortOrder) || 0, active: c.active !== false,
    link: c.link === 'biz' ? 'biz' : '', note: String(c.note || ''),
  };
}

function sanitizeRecurring_(r) {
  const name = String(r.name || '').trim();
  if (!name) throw new Error('名前を入力してください。');
  const amount = toNumber_(r.amount);
  if (amount === null) throw new Error('金額を入力してください。');
  const cycle = Math.round(Number(r.cycle));
  return {
    id: r.id ? String(r.id) : newId_(), name: name, amount: amount,
    cycle: cycle >= 1 && cycle <= 12 ? cycle : 1,
    startMonth: r.startMonth ? checkMonth_(r.startMonth) : '',
    categoryId: String(r.categoryId || ''), sortOrder: Number(r.sortOrder) || 0,
    active: r.active !== false, note: noCardNo_(r.note),
    email: String(r.email || '').trim(), payFrom: checkKey_(r.payFrom), payDay: checkDay_(r.payDay),
  };
}

function sanitizeCard_(c) {
  const name = noCardNo_(c.name);
  if (!name) throw new Error('カードの名前を入力してください。');
  if (CARD_KINDS.indexOf(c.kind) < 0) throw new Error('カードの種類が正しくありません。');
  const last4 = String(c.last4 || '').trim();
  if (last4 && !/^\d{4}$/.test(last4)) throw new Error('カード番号は下4桁だけを入力してください。');
  return {
    id: c.id ? String(c.id) : newId_(), name: name, kind: c.kind, accountId: String(c.accountId || ''),
    payDay: checkDay_(c.payDay), annualFee: toNumber_(c.annualFee), reward: noCardNo_(c.reward), last4: last4,
    expiryMonth: c.expiryMonth ? checkMonth_(c.expiryMonth) : '', lostPhone: noCardNo_(c.lostPhone),
    email: String(c.email || '').trim(), note: noCardNo_(c.note),
    sortOrder: Number(c.sortOrder) || 0, active: c.active !== false,
  };
}

function sanitizeCharge_(c) {
  const toName = noCardNo_(c.toName);
  const fromKey = checkKey_(c.fromKey);
  if (!fromKey) throw new Error('チャージ元を選んでください。');
  if (!toName) throw new Error('チャージ先を入力してください。');
  return {
    id: c.id ? String(c.id) : newId_(), fromKey: fromKey, toId: String(c.toId || ''), toName: toName,
    point: noCardNo_(c.point), reward: noCardNo_(c.reward), note: noCardNo_(c.note), sortOrder: Number(c.sortOrder) || 0,
  };
}

// 支払い元は「card:ID」か「account:ID」の形
function checkKey_(v) {
  const s = String(v || '');
  if (s && !/^(card|account):[0-9A-Za-z]+$/.test(s)) throw new Error('支払い元の形式が正しくありません。');
  return s;
}

// 1〜31（31 は月末として扱う）
function checkDay_(v) {
  const s = String(v || '').trim();
  if (s && !(/^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= 31)) throw new Error('日は 1〜31 の数字で入力してください。');
  return s;
}

// カード番号の全桁らしい数字が入っていたら保存しない
function noCardNo_(v) {
  const s = String(v || '').trim();
  const hits = s.normalize('NFKC').match(/\d(?:[ \-]?\d){13,15}/g) || [];
  hits.forEach(function (h) {
    const d = h.replace(/\D/g, '').split('').reverse().map(Number);
    const sum = d.reduce(function (t, n, i) { const x = i % 2 ? n * 2 : n; return t + (x > 9 ? x - 9 : x); }, 0);
    if (sum % 10 === 0) throw new Error('カード番号の全桁は保存できません。下4桁だけにしてください。');
  });
  return s;
}

function ratio_(v) {
  const n = toNumber_(v);
  if (n === null) return 100;
  if (n < 0 || n > 100) throw new Error('按分率は 0〜100 の数字で入力してください。');
  return n;
}

function sanitizePreset_(p) {
  const name = String(p.name || '').trim();
  if (!name) throw new Error('名前を入力してください。');
  if (BIZ_KINDS.indexOf(p.kind) < 0) throw new Error('種類が正しくありません。');
  const account = String(p.account || '').trim();
  if (!account) throw new Error('勘定科目を選んでください。');
  return {
    id: p.id ? String(p.id) : newId_(), name: name, kind: p.kind, account: account,
    ratio: ratio_(p.ratio), payment: String(p.payment || 'personal'),
    sortOrder: Number(p.sortOrder) || 0, active: p.active !== false,
  };
}

function sanitizeBizEntry_(e) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(e.date || ''))) throw new Error('日付が正しくありません。');
  if (BIZ_KINDS.indexOf(e.kind) < 0) throw new Error('種類が正しくありません。');
  const account = String(e.account || '').trim();
  if (!account) throw new Error('勘定科目を選んでください。');
  const amount = toNumber_(e.amount);
  if (amount === null) throw new Error('金額を入力してください。');
  return {
    id: e.id ? String(e.id) : newId_(), date: String(e.date), kind: e.kind, title: String(e.title || '').trim(), account: account,
    amount: amount, ratio: e.kind === 'income' ? 100 : ratio_(e.ratio),
    payment: String(e.payment || 'personal'), source: String(e.source || ''),
    student: String(e.student || '').trim(), memo: String(e.memo || ''),
    groupId: String(e.groupId || ''), updatedAt: new Date().toISOString(),
  };
}

// 指定した科目の実績・予算だけを書き換える（amount が空なら消す）
function upsertPl_(payload) {
  const month = checkMonth_(payload.month);
  const now = new Date().toISOString();
  [['plEntries', payload.entries || []], ['plBudgets', payload.budgets || []]].forEach(function (pair) {
    const list = pair[1];
    if (!list.length) return;
    const ids = list.map(function (x) { return String(x.categoryId || ''); });
    const rows = readTable_(pair[0]).filter(function (r) { return !(r.month === month && ids.indexOf(r.categoryId) >= 0); });
    list.forEach(function (x) {
      const amount = toNumber_(x.amount);
      if (amount === null || !x.categoryId) return;
      rows.push({ month: month, categoryId: String(x.categoryId), amount: amount, updatedAt: now });
    });
    writeTable_(pair[0], rows);
  });
}

function saveSettings_(list) {
  const rows = readTable_('settings');
  (list || []).forEach(function (x) {
    // 確定申告の設定は年ごとに tax.2026 のようなキーで保存する
    if (SETTING_KEYS.indexOf(x.key) < 0 && !/^tax\.\d{4}$/.test(String(x.key))) return;
    const v = String(x.value || '').trim().slice(0, 40000);
    const i = rows.findIndex(function (r) { return r.key === x.key; });
    if (i >= 0) rows[i].value = v; else rows.push({ key: x.key, value: v });
  });
  writeTable_('settings', rows);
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
    branchName: String(a.branchName || '').trim(),
    branchNo: String(a.branchNo || '').trim(),
    accountKind: String(a.accountKind || '').trim(),
    accountNo: String(a.accountNo || '').trim(),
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
    balances.push({ month: month, accountId: String(b.accountId), amount: amount, updatedAt: now, cost: toNumber_(b.cost), quantity: toNumber_(b.quantity) });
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
      rows.push({ month: month, accountId: String(b.accountId), amount: amount, updatedAt: now, cost: toNumber_(b.cost), quantity: toNumber_(b.quantity) });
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
// シートを取り出す。新しく増えたシートが無ければ、その場で作る（setup のやり直しは不要）
function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (sh) return sh;
  if (!SHEETS[name]) throw new Error('シート「' + name + '」がありません。');
  sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
  sh.setFrozenRows(1);
  if (DEFAULT_ROWS[name]) writeTable_(name, DEFAULT_ROWS[name]);
  return sh;
}

function readTable_(name) {
  const sh = sheet_(name);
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
        if (v instanceof Date) v = Utilities.formatDate(v, tz, MONTH_FIELDS.indexOf(h) >= 0 ? 'yyyy-MM' : 'yyyy-MM-dd');
        if (NUMBER_FIELDS.indexOf(h) >= 0) obj[h] = toNumber_(v);
        else if (BOOLEAN_FIELDS.indexOf(h) >= 0) obj[h] = v === true || String(v).toUpperCase() === 'TRUE';
        else obj[h] = String(v);
      });
      return obj;
    });
}

function writeTable_(name, rows) {
  const sh = sheet_(name);
  const headers = SHEETS[name];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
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
