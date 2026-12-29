/* マイ資産帳 - 画面のプログラム */
(function () {
  'use strict';

  const CONFIG = window.APP_CONFIG || {};
  const DEMO = !CONFIG.GAS_URL;

  // ===== 定義 =====
  const ACCOUNT_TYPES = [
    { id: 'bank', label: '銀行預金', group: 'bank' },
    { id: 'securities', label: '証券（特定・一般）', group: 'securities' },
    { id: 'nisa', label: 'NISA', group: 'nisa' },
    { id: 'ideco', label: 'iDeCo', group: 'ideco' },
    { id: 'cash', label: '現金', group: 'cash' },
    { id: 'emoney', label: '電子マネー・残高', group: 'cash' },
    { id: 'crypto', label: '暗号資産', group: 'other' },
    { id: 'insurance', label: '保険（貯蓄型）', group: 'other' },
    { id: 'realestate', label: '不動産', group: 'realestate' },
    { id: 'other', label: 'その他の資産（金・FXなど）', group: 'other' },
    { id: 'mortgage', label: '住宅ローン', group: 'mortgage' },
    { id: 'loan', label: 'その他のローン・未払い', group: 'loan' },
  ];
  const TYPE = Object.fromEntries(ACCOUNT_TYPES.map((t) => [t.id, t]));

  // 資産構成のグループ（色はグループごとに固定。順番も固定）
  const GROUPS = [
    { id: 'bank', label: '預金', color: '--s1' },
    { id: 'securities', label: '証券', color: '--s2' },
    { id: 'nisa', label: 'NISA', color: '--s3' },
    { id: 'ideco', label: 'iDeCo', color: '--s4' },
    { id: 'cash', label: '現金・電子マネー', color: '--s5' },
    { id: 'points', label: 'ポイント・マイル', color: '--s6' },
    { id: 'realestate', label: '不動産', color: '--s7' },
    { id: 'other', label: 'その他', color: '--s8' },
  ];
  const POINT_KINDS = { point: 'ポイント', mile: 'マイル' };

  // 家計の収支の区分
  const PL_SECTIONS = [
    { id: 'income', label: '収入', icon: '💴' },
    { id: 'fixed', label: '固定費', icon: '🏠' },
    { id: 'variable', label: '変動費', icon: '🛒' },
    { id: 'invest', label: '資産形成（投資・積立）', icon: '🌱' },
  ];
  const SECTION = Object.fromEntries(PL_SECTIONS.map((x) => [x.id, x]));

  // 事業の勘定科目
  const BIZ_ACCOUNTS = {
    income: ['売上高', '雑収入'],
    expense: ['開業費', '加盟金（繰延資産）', '支払手数料', '通信費', '消耗品費', '工具器具備品', '広告宣伝費', '旅費交通費', '地代家賃', '外注費', '会議費', '接待交際費', '水道光熱費', '利子割引料', '減価償却費', '新聞図書費', '研修費', '雑費'],
  };
  // 支払い方法（経費）と、帳簿での相手科目
  const PAYMENTS = {
    personal: { label: '個人のお金・個人のカード', contra: '事業主借' },
    bizcash: { label: '事業用の現金', contra: '現金' },
    bizbank: { label: '事業用の口座', contra: '普通預金' },
    bizcard: { label: '事業用のカード', contra: '未払金' },
    offset: { label: '売上の入金から差し引き（本部・Square）', contra: '事業主借' },
    unpaid: { label: '未払い（翌年に支払う・12/31付けで入力）', contra: '未払金' },
  };
  const DEPOSITS = {
    personal: { contra: '事業主貸' },
    bizbank: { label: '事業用の口座', contra: '普通預金' },
  };
  const emptyData = () => ({ accounts: [], balances: [], points: [], pointBalances: [], categories: [], plEntries: [], plBudgets: [], recurring: [], cards: [], charges: [], bizEntries: [], bizPresets: [], settings: [], csvMap: [] });

  // ===== 状態 =====
  const state = {
    data: emptyData(),
    homeMonth: null,
    plMonth: null,
    bizYear: null,
    bizMonth: 'all',
    trendRange: '12',
    view: localStorage.getItem('assetbook_view') === 'all' ? 'all' : 'fin', // fin=金融資産 / all=すべて
    inputMonth: null,
    charts: {},
  };

  // ===== 小さな道具 =====
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const yen = (n) => (n < 0 ? '−' : '') + '¥' + Math.round(Math.abs(n)).toLocaleString('ja-JP');
  const num = (n) => Math.round(n).toLocaleString('ja-JP');
  const signedYen = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + '¥' + Math.round(Math.abs(n)).toLocaleString('ja-JP');
  const pct = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n).toFixed(1) + '%';
  const monthLabel = (m) => { const [y, mo] = m.split('-'); return `${y}年${Number(mo)}月`; };
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const parseMoney = (s) => {
    const t = String(s ?? '').replace(/[,，\s円¥￥]/g, '').replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/[−ー－]/g, '-');
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  };
  const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const daysUntil = (ymd) => {
    const [y, m, d] = ymd.split('-').map(Number);
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((new Date(y, m - 1, d) - t) / 86400000);
  };
  // 新しく作る口座・ポイントの ID は画面側で決める（2回送られても同じものの上書きになる）
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()) + Date.now()).replace(/[^0-9a-z]/gi, '').slice(0, 10);
  const bySort = (a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name, 'ja');

  // 入力画面（dialog）が開いている間は、その中に置かないとメッセージが裏に隠れて見えない
  function toFront(el) {
    const dlg = $('#edit-dialog');
    const host = dlg.open ? dlg : document.body;
    if (el.parentNode !== host) host.appendChild(el);
  }
  $('#edit-dialog').addEventListener('close', () => { toFront($('#toast')); toFront($('#busy')); });

  function toast(msg, isError) {
    const el = $('#toast');
    toFront(el);
    el.textContent = msg;
    el.className = 'toast' + (isError ? ' error' : '');
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, isError ? 7000 : 2500);
  }
  function busy(on, text) {
    $('#busy-text').textContent = text || '読み込み中…';
    toFront($('#busy'));
    $('#busy').hidden = !on;
  }

  // ===== ログイン =====
  const Auth = {
    key: 'assetbook_token',
    token: null,
    payloadOf(t) {
      try {
        return JSON.parse(decodeURIComponent(escape(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
      } catch (e) { return {}; }
    },
    expOf(t) { return this.payloadOf(t).exp || 0; },
    email() { return this.token ? this.payloadOf(this.token).email || '' : ''; },
    load() {
      const t = localStorage.getItem(this.key);
      if (t && this.expOf(t) > Date.now() / 1000 + 60) this.token = t;
      else localStorage.removeItem(this.key);
      return !!this.token;
    },
    set(t) { this.token = t; localStorage.setItem(this.key, t); },
    clear() { this.token = null; localStorage.removeItem(this.key); },
  };

  // メニュー（PC は上のタブ、スマホ・iPad は右上の ☰）
  function setNav(on) {
    state.inApp = on;
    $('#tabs').hidden = !on;
    $('#burger').hidden = !on;
    closeDrawer();
  }
  function openDrawer() {
    $('#drawer').hidden = false; $('#drawer-overlay').hidden = false;
    requestAnimationFrame(() => document.body.classList.add('drawer-open'));
    $('#burger').setAttribute('aria-expanded', 'true');
    $('#drawer-close').focus();
  }
  function closeDrawer() {
    if ($('#drawer').hidden) return;
    document.body.classList.remove('drawer-open');
    $('#burger').setAttribute('aria-expanded', 'false');
    setTimeout(() => { $('#drawer').hidden = true; $('#drawer-overlay').hidden = true; }, 200);
  }
  $('#burger').addEventListener('click', openDrawer);
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#drawer-overlay').addEventListener('click', closeDrawer);
  $('#drawer').addEventListener('click', (e) => { if (e.target.closest('a')) closeDrawer(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  $('#drawer-lock').addEventListener('click', () => { closeDrawer(); showPin('unlock', 'ロックしました。'); });
  $('#drawer-logout').addEventListener('click', () => { closeDrawer(); logout(); });

  function showLogin(message) {
    Auth.clear();
    lockData();
    setNav(false);
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-login'; });
    $('#login-message').textContent = message || '';
    if (!CONFIG.GOOGLE_CLIENT_ID) {
      $('#login-message').textContent = 'config.js に GOOGLE_CLIENT_ID が設定されていません。';
      return;
    }
    loadGsi().then(() => {
      google.accounts.id.initialize({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        callback: (res) => { Auth.set(res.credential); start(); },
        auto_select: true,
      });
      google.accounts.id.renderButton($('#gsi-button'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'ja' });
      if (!message) google.accounts.id.prompt();
    }).catch(() => { $('#login-message').textContent = 'Google のログイン画面を読み込めませんでした。通信状態を確認してください。'; });
  }
  function loadGsi() {
    if (window.google && google.accounts) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // ===== データのやりとり =====
  const Api = {
    async call(action, payload) {
      if (DEMO) return Demo.handle(action, payload || {});
      const res = await fetch(CONFIG.GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: Auth.token, session: state.pinSession, action, payload: payload || {} }),
      });
      if (!res.ok) throw new Error('サーバーとの通信に失敗しました（' + res.status + '）');
      const json = await res.json();
      if (!json.ok) {
        const err = new Error(json.error || 'エラーが発生しました');
        err.code = json.code;
        throw err;
      }
      return json.data;
    },
  };

  async function run(action, payload, busyText, okText) {
    if (state.inFlight) { toast('前の処理が終わっていません。少し待ってからもう一度押してください', true); return false; } // 二重送信を防ぐ
    state.inFlight = true;
    busy(true, busyText);
    try {
      const data = await Api.call(action, payload);
      if (data && data.session) state.pinSession = data.session;
      if (data) state.data = normalize(data);
      if (okText) toast(okText);
      return true;
    } catch (e) {
      if (e.code === 'AUTH') { showLogin(e.message); return false; }
      if (e.code === 'PIN_SETUP') { showPin('setup'); return false; }
      if (e.code === 'PIN_REQUIRED') { showPin('unlock', state.pinSession ? '10分間操作がなかったため、ロックしました。' : ''); return false; }
      if (e.code === 'FORBIDDEN') {
        if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
        showLogin(e.message);
        return false;
      }
      toast(e.message || String(e), true);
      return false;
    } finally {
      state.inFlight = false;
      busy(false);
    }
  }

  function normalize(d) {
    return {
      accounts: (d.accounts || []).slice().sort(bySort),
      balances: d.balances || [],
      points: (d.points || []).slice().sort(bySort),
      pointBalances: d.pointBalances || [],
      categories: (d.categories || []).slice().sort(bySort),
      plEntries: d.plEntries || [],
      plBudgets: d.plBudgets || [],
      recurring: (d.recurring || []).slice().sort(bySort),
      cards: (d.cards || []).slice().sort(bySort),
      charges: (d.charges || []).slice().sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
      gasOld: !d.cards, // GAS がまだ古い（契約の保存に対応していない）
      bizEntries: (d.bizEntries || []).slice(),
      bizPresets: (d.bizPresets || []).slice().sort(bySort),
      settings: d.settings || [],
      csvMap: d.csvMap || [],
    };
  }

  // ===== 集計 =====
  function months() {
    const set = new Set();
    state.data.balances.forEach((b) => set.add(b.month));
    state.data.pointBalances.forEach((p) => set.add(p.month));
    return [...set].sort();
  }
  function summary(month, view = state.view) {
    const groups = Object.fromEntries(GROUPS.map((g) => [g.id, 0]));
    let debt = 0, estate = 0, mortgage = 0;
    const accountMap = Object.fromEntries(state.data.accounts.map((a) => [a.id, a]));
    const pointMap = Object.fromEntries(state.data.points.map((p) => [p.id, p]));
    state.data.balances.forEach((b) => {
      if (b.month !== month || b.amount == null) return;
      const a = accountMap[b.accountId];
      if (!a) return;
      const g = TYPE[a.type] ? TYPE[a.type].group : 'other';
      if (g === 'loan') debt += b.amount;
      else if (g === 'mortgage') mortgage += b.amount;
      else if (g === 'realestate') estate += b.amount;
      else groups[g] += b.amount;
    });
    state.data.pointBalances.forEach((p) => {
      if (p.month !== month || p.amount == null) return;
      const pt = pointMap[p.pointId];
      if (!pt || !pt.includeInTotal) return;
      groups.points += p.amount * (pt.rate ?? 1);
    });
    if (view === 'all') { groups.realestate = estate; debt += mortgage; }
    const assets = Object.values(groups).reduce((s, v) => s + v, 0);
    return { groups, assets, debt, net: assets - debt, estate, mortgage };
  }
  function prevMonthOf(month) {
    const ms = months().filter((m) => m < month);
    return ms.length ? ms[ms.length - 1] : null;
  }
  function balanceOf(month, accountId) {
    const b = state.data.balances.find((x) => x.month === month && x.accountId === accountId);
    return b ? b.amount : null;
  }
  function costOf(month, accountId) {
    const b = state.data.balances.find((x) => x.month === month && x.accountId === accountId);
    return b && b.cost != null ? b.cost : null;
  }
  function pointOf(month, pointId) {
    return state.data.pointBalances.find((x) => x.month === month && x.pointId === pointId) || null;
  }

  // ----- 家計の収支 -----
  const addMonths = (m, k) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const monthDiff = (a, b) => { const [y1, m1] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
  const setting = (key, def = '') => { const r = state.data.settings.find((x) => x.key === key); return r && r.value ? r.value : def; };
  const catById = (id) => state.data.categories.find((c) => c.id === id);
  function plManual(m, catId) {
    const e = state.data.plEntries.find((x) => x.month === m && x.categoryId === catId);
    return e ? e.amount : null;
  }
  // 実績（「事業所得」は手入力があればそれを、無ければ事業の帳簿の利益を使う）
  function plActual(m, cat) {
    const v = plManual(m, cat.id);
    if (v != null || cat.link !== 'biz') return v;
    return bizEntriesOf(m).length ? bizTotals(bizEntriesOf(m)).profit : null;
  }
  function budgetOf(m, cat) {
    const o = state.data.plBudgets.find((x) => x.month === m && x.categoryId === cat.id);
    return o ? o.amount : cat.budget;
  }
  function budgetOverridden(m, cat) { return state.data.plBudgets.some((x) => x.month === m && x.categoryId === cat.id); }
  // 毎月決まって出ていくもの：その月にかかる分
  function recurringApplies(r, m) {
    if (!r.active) return false;
    const cycle = Math.max(1, Number(r.cycle) || 1);
    if (cycle === 1 || !r.startMonth) return true;
    return ((monthDiff(r.startMonth, m) % cycle) + cycle) % cycle === 0;
  }
  function recurringFor(m, catId) { return state.data.recurring.filter((r) => r.categoryId === catId && recurringApplies(r, m)); }
  function draftOf(m, catId) {
    const list = recurringFor(m, catId);
    return list.length ? list.reduce((s, r) => s + (r.amount || 0), 0) : null;
  }
  function plSummary(m) {
    const sec = Object.fromEntries(PL_SECTIONS.map((x) => [x.id, { actual: 0, budget: 0, has: false }]));
    state.data.categories.forEach((c) => {
      const t = sec[c.section]; if (!t) return;
      const a = plActual(m, c);
      if (a != null) { t.actual += a; t.has = true; }
      const b = budgetOf(m, c);
      if (b != null && (c.active || a != null)) t.budget += b;
    });
    const A = sec.income, B = { actual: sec.fixed.actual + sec.variable.actual, budget: sec.fixed.budget + sec.variable.budget }, C = sec.invest;
    return { sec, A, B, C, life: { actual: A.actual - B.actual, budget: A.budget - B.budget }, rest: { actual: A.actual - B.actual - C.actual, budget: A.budget - B.budget - C.budget } };
  }
  function plMonths() {
    const set = new Set(state.data.plEntries.map((e) => e.month));
    state.data.bizEntries.forEach((e) => { if (state.data.categories.some((c) => c.link === 'biz')) set.add(e.date.slice(0, 7)); });
    return [...set].sort();
  }

  // ----- 事業 -----
  // 開業費・加盟金は「繰延資産」：毎月の経費には入れず、確定申告のときに経費にする額を決める
  const DEFERRED = ['開業費', '加盟金（繰延資産）'];
  const isDeferred = (e) => e.kind === 'expense' && DEFERRED.includes(e.account);
  // 源泉徴収された所得税：経費ではなく税金の前払い（確定申告で精算）。仕訳は不要（売上の総額が事業主貸に入っているため）
  const WITHHELD = '源泉所得税';
  const isWithheld = (e) => e.kind === 'expense' && e.account === WITHHELD;
  const bizShare = (e) => (e.kind === 'income' ? e.amount : Math.round((e.amount * (e.ratio ?? 100)) / 100));
  function bizEntriesOf(prefix) { return state.data.bizEntries.filter((e) => e.date.startsWith(prefix)); }
  function bizTotals(list) {
    let sales = 0, cost = 0, deferred = 0, withheld = 0;
    list.forEach((e) => {
      if (e.kind === 'income') sales += e.amount;
      else if (isDeferred(e)) deferred += e.amount;
      else if (isWithheld(e)) withheld += e.amount;
      else cost += bizShare(e);
    });
    return { sales, cost, profit: sales - cost, deferred, withheld };
  }

  // ===== 画面切り替え =====
  function route() {
    const [view, sub] = (location.hash || '#home').slice(1).split('/');
    state.settingsSection = view === 'settings' ? sub || null : null;
    const valid = ['home', 'input', 'pl', 'biz', 'tax', 'contracts', 'settings'].includes(view) ? view : 'home';
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + valid; });
    document.querySelectorAll('#tabs a, #drawer a').forEach((a) => { const on = a.dataset.view === valid; a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (valid === 'home') renderHome();
    if (valid === 'input') { state.inputCat = null; renderInput(); }
    if (valid === 'pl') renderPl();
    if (valid === 'biz') renderBiz();
    if (valid === 'tax') renderTax();
    if (valid === 'contracts') { state.contractTab = CONTRACT_TABS.some((t) => t.id === sub) ? sub : 'links'; renderContracts(); }
    if (valid === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }

  // ===== ホーム =====
  // 目盛り用の金額（幅が狭いところでは「万」で表す。値の差が小さいときは小数も出す）
  function axisYen(v, range) {
    if (Math.abs(v) < 10000) return Math.round(v).toLocaleString('ja-JP') + '円';
    if (Math.abs(v) >= 100000000) return manYen(v);
    return (v / 10000).toLocaleString('ja-JP', { maximumFractionDigits: range < 50000 ? 1 : 0 }) + '万';
  }
  // 小さな推移グラフ。左に最高・最低の金額、下に最初と最後の月を出す。色は CSS の変数なのでダークモードでも切り替わる
  function miniChart(labels, values, color, opt = {}) {
    if (values.length < 2) return '<span class="mini-none">2か月分たまるとグラフが出ます</span>';
    const mn = Math.min(...values), mx = Math.max(...values), range = mx - mn;
    const y = (v) => (range ? 6 + ((mx - v) / range) * 88 : 50); // 上からの位置（%）
    const pts = values.map((v, i) => `${((i * 100) / (values.length - 1)).toFixed(2)} ${y(v).toFixed(2)}`);
    const line = 'M' + pts.join(' L'), ticks = range ? [mx, mn] : [mx];
    const mid = opt.mid && labels.length > 4 ? labels[Math.floor((labels.length - 1) / 2)] : null;
    return `<span class="mini ${opt.cls || ''}" aria-hidden="true">
      <span class="mini-y">${ticks.map((v) => `<i style="top:${y(v)}%">${axisYen(v, range)}</i>`).join('')}<b>${ticks.map((v) => axisYen(v, range)).sort((a, b) => b.length - a.length)[0]}</b></span>
      <span class="mini-plot">${ticks.map((v) => `<i class="mini-grid" style="top:${y(v)}%"></i>`).join('')}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">${opt.fill ? `<path d="${line} L100 100 L0 100Z" style="fill:${color};opacity:0.14"/>` : ''}<path d="${line}" style="fill:none;stroke:${color};stroke-width:2;stroke-linejoin:round" vector-effect="non-scaling-stroke"/></svg>
        <i class="mini-dot" style="top:${y(values[values.length - 1])}%;background:${color}"></i></span>
      <span class="mini-x"><i>${labels[0]}</i>${mid ? `<i>${mid}</i>` : ''}<i>${labels[labels.length - 1]}</i></span>
    </span>`;
  }

  function renderHome() {
    const root = $('#view-home');
    destroyCharts();
    const ms = months();
    if (!ms.length) {
      root.innerHTML = `
        <div class="card empty">
          <h2 style="justify-content:center">まだデータがありません</h2>
          <p>まず「設定」で口座を登録し、「月末入力」で今月末の残高を入れてください。</p>
          <p><a class="btn primary" href="#input">月末の残高を入力する</a> <a class="btn" href="#settings">口座を登録する</a></p>
        </div>`;
      return;
    }
    if (!state.homeMonth || !ms.includes(state.homeMonth)) state.homeMonth = ms[ms.length - 1];
    const m = state.homeMonth;
    const cur = summary(m);
    const pm = prevMonthOf(m);
    const prev = pm ? summary(pm) : null;
    const upTo = ms.filter((x) => x <= m);
    const recent = upTo.slice(-12), recentLabels = recent.map(shortMonth);
    const dCls = (d) => (d > 0 ? 'up' : d < 0 ? 'down' : 'flat');
    const arrow = (d) => (d > 0 ? '▲' : d < 0 ? '▼' : '±');

    // 合計
    const netD = prev ? cur.net - prev.net : null;
    const netP = prev && prev.net ? (netD / Math.abs(prev.net)) * 100 : null;

    // 入力ボタン：最後に入力した月が今月より前なら、今月を入力
    const lastM = ms[ms.length - 1], target = lastM < thisMonth() ? thisMonth() : lastM;

    // 今月の収支・今年の事業
    const plM = m;
    const P = plSummary(plM);
    const hasPl = Object.values(P.sec).some((s) => s.has);
    const year = m.slice(0, 4);
    const T = bizTotals(bizEntriesOf(year + '-'));
    const bizCum = []; let cum = 0;
    for (let i = 1; i <= Number(m.slice(5)); i++) { cum += bizTotals(bizEntriesOf(`${year}-${String(i).padStart(2, '0')}`)).profit; bizCum.push(cum); }
    const hasBiz = state.data.bizEntries.some((e) => e.date.startsWith(year));

    const rows = GROUPS.filter((g) => cur.groups[g.id] !== 0 || (prev && prev.groups[g.id] !== 0));
    const total = rows.reduce((s, g) => s + Math.max(0, cur.groups[g.id]), 0);
    const tile = (g) => {
      const v = cur.groups[g.id], d = prev ? v - prev.groups[g.id] : null;
      return `<button type="button" class="tile ${state.homeGroup === g.id ? 'selected' : ''}" data-group="${g.id}" aria-expanded="${state.homeGroup === g.id}">
        <span class="tile-h"><span class="dot" style="background:var(${g.color})"></span>${g.label}<span class="chev" aria-hidden="true">›</span></span>
        <span class="tile-v">${yen(v)}</span>
        <span class="tile-d ${d == null ? 'flat' : dCls(d)}">${d == null ? '—' : `${arrow(d)} ${yen(Math.abs(d))}`}</span>
        ${miniChart(recentLabels, recent.map((x) => summary(x).groups[g.id]), `var(${g.color})`)}
      </button>`;
    };
    const selGroup = GROUPS.find((g) => g.id === state.homeGroup && rows.includes(g));

    root.innerHTML = `
      <div class="asof">
        <span>${monthLabel(m)}末の時点</span>
        <label class="chip-select"><span class="sr-only">表示する月</span>
          <select id="home-month">${ms.slice().reverse().map((x) => `<option value="${x}" ${x === m ? 'selected' : ''}>${monthLabel(x)}</option>`).join('')}</select>
        </label>
      </div>

      <section class="hero-card">
        <div class="hero-seg" id="view-switch" role="group" aria-label="表示の切り替え">
          <button type="button" data-v="fin" class="${state.view === 'fin' ? 'on' : ''}">金融資産</button>
          <button type="button" data-v="all" class="${state.view === 'all' ? 'on' : ''}">不動産も含む</button>
        </div>
        <div class="hero-label">${heroLabel(cur)}</div>
        <div class="hero-big">${yen(cur.net)}</div>
        <span class="hero-pill">${netD == null ? '前の月のデータがありません' : `${arrow(netD)} ${yen(Math.abs(netD))}${netP != null ? `　${pct(netP)}` : ''}　<span class="soft">前月比</span>`}</span>
        ${cur.debt ? `<div class="hero-sub">資産 ${yen(cur.assets)} ／ ${state.view === 'fin' ? 'ローン' : '負債'} −${yen(cur.debt)}</div>` : ''}
        ${miniChart(recentLabels, recent.map((x) => summary(x).net), '#ffffff', { fill: true, mid: true, cls: 'on-hero' })}
      </section>

      <a class="cta" href="#input">
        <span class="cta-ic" aria-hidden="true">✎</span>
        <span class="cta-txt"><b>${monthLabel(target)}末の残高を入力</b><small>前回の入力：${monthLabel(lastM)}末</small></span>
        <span class="cta-go">入力 ›</span>
      </a>

      <div class="tile-grid two">
        <a class="tile" href="#pl">
          <span class="tile-h">${monthLabel(plM).replace(/^\d+年/, '')}の収支<span class="chev" aria-hidden="true">›</span></span>
          ${hasPl ? `<span class="tile-v ${dCls(P.rest.actual)}">${signedYen(P.rest.actual)}</span>
          <span class="tile-s">収入 ${yen(P.A.actual)} ／ 支出 ${yen(P.B.actual + P.C.actual)}</span>
          <span class="pl-bars" aria-hidden="true">${(() => { const mx = Math.max(P.A.actual, P.B.actual + P.C.actual, 1); return `<i style="width:${(P.A.actual / mx) * 100}%;background:var(--up)"></i><i style="width:${((P.B.actual + P.C.actual) / mx) * 100}%;background:var(--down)"></i>`; })()}</span>`
          : '<span class="tile-v flat">—</span><span class="tile-s">この月の収支はまだ入力されていません</span>'}
        </a>
        <a class="tile" href="#biz">
          <span class="tile-h">事業 ${year}年の利益<span class="chev" aria-hidden="true">›</span></span>
          ${hasBiz ? `<span class="tile-v ${T.profit < 0 ? 'down' : ''}">${yen(T.profit)}</span>
          <span class="tile-s">売上 ${yen(T.sales)} ／ 経費 ${yen(T.cost)}</span>
          ${miniChart(bizCum.map((_, i) => `${i + 1}月`), bizCum, 'var(--accent)', { fill: true })}` : '<span class="tile-v flat">—</span><span class="tile-s">この年の記録はまだありません</span>'}
        </a>
      </div>

      <div class="sec-head"><h2>資産の内訳</h2><button type="button" class="link-btn" id="show-accounts">${state.homeGroup === 'all' ? '閉じる' : '口座ごとに見る'}</button></div>
      <p class="muted" style="margin:-8px 2px 0">増減は前の月との差。グラフは縦が金額、横が年/月です。タップすると大きく見られます。</p>
      <div class="tile-grid groups">${rows.map(tile).join('')}
        ${cur.debt ? `<div class="tile static"><span class="tile-h"><span class="dot" style="background:var(--axis)"></span>${state.view === 'fin' ? 'ローン' : '負債'}</span><span class="tile-v">−${yen(cur.debt)}</span><span class="tile-d ${prev ? dCls(prev.debt - cur.debt) : 'flat'}">${prev ? `${arrow(prev.debt - cur.debt)} ${yen(Math.abs(cur.debt - prev.debt))}` : '—'}</span>${state.view === 'fin' ? miniChart(recentLabels, recent.map((x) => summary(x).debt), 'var(--text-2)') : ''}</div>` : ''}
      </div>
      ${selGroup || state.homeGroup === 'all' ? `<div class="card">
        <h2>${selGroup ? `<span><span class="swatch" style="background:var(${selGroup.color})"></span>${selGroup.label}の口座</span>` : '口座ごとの内訳'}<button type="button" class="icon-btn" id="close-group" aria-label="閉じる">✕</button></h2>
        ${selGroup && recent.length > 1 ? `<div class="chart-box" style="height:200px;margin-bottom:12px"><canvas id="chart-group" role="img" aria-label="${selGroup.label}の推移グラフ"></canvas></div>` : ''}
        ${accountDetailTable(m, pm, selGroup ? selGroup.id : null)}
      </div>` : ''}

      <div class="two-col">
        <section class="card">
          <h2>${state.view === 'fin' ? '金融資産の推移' : '純資産の推移'}</h2>
          <div class="period-chips" id="trend-range" role="group" aria-label="期間">
            ${[['6', '6か月'], ['12', '1年'], ['all', 'すべて']].map(([v, l]) => `<button type="button" data-v="${v}" class="${state.trendRange === v ? 'on' : ''}">${l}</button>`).join('')}
          </div>
          <div class="chart-box" style="height:220px"><canvas id="chart-trend" aria-label="資産の推移グラフ" role="img"></canvas></div>
        </section>
        <section class="card">
          <h2>資産の構成</h2>
          <div class="stack-bar" aria-hidden="true">${rows.filter((g) => cur.groups[g.id] > 0).map((g) => `<span style="flex:${cur.groups[g.id]};background:var(${g.color})"></span>`).join('')}</div>
          <div class="legend-rows">${rows.map((g) => `<div class="lr"><span class="dot" style="background:var(${g.color})"></span><span>${g.label}</span><span class="amt">${yen(cur.groups[g.id])}</span><span class="pc">${total > 0 ? ((Math.max(0, cur.groups[g.id]) / total) * 100).toFixed(1) + '%' : '—'}</span></div>`).join('')}</div>
          ${rows.some((g) => g.id === 'other') ? '<p class="muted" style="margin:10px 0 0">その他：保険・金・FX・暗号資産など</p>' : ''}
        </section>
      </div>

      ${securitiesCard(m)}

      ${estateCard(m, pm)}

      ${pointsCard(m)}
    `;

    $('#home-month').addEventListener('change', (e) => { state.homeMonth = e.target.value; renderHome(); });
    $('#view-switch').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      state.view = b.dataset.v;
      localStorage.setItem('assetbook_view', state.view);
      renderHome();
    });
    $('#trend-range').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      state.trendRange = b.dataset.v; renderHome();
    });
    root.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => {
      state.homeGroup = state.homeGroup === b.dataset.group ? null : b.dataset.group; renderHome();
    }));
    $('#show-accounts').addEventListener('click', () => { state.homeGroup = state.homeGroup === 'all' ? null : 'all'; renderHome(); });
    const cg = $('#close-group'); if (cg) cg.addEventListener('click', () => { state.homeGroup = null; renderHome(); });
    drawTrend(ms, m);
    if (selGroup) drawGroup(recent, selGroup);
    drawSecurities(ms, m);
  }

  // 証券の元手（取得額）と評価額
  function secSummary(m) {
    let value = 0, cost = 0, n = 0;
    state.data.accounts.forEach((a) => {
      if (!SEC_TYPES.includes(a.type)) return;
      const v = balanceOf(m, a.id), c = costOf(m, a.id);
      if (v == null || c == null) return;
      value += v; cost += c; n++;
    });
    return { value, cost, gain: value - cost, n };
  }
  const man = (v) => (v / 10000).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const signedMan = (v) => { const t = man(Math.abs(v)); return (t === '0.0' ? '±' : v > 0 ? '+' : '−') + t; };
  const deltaCls = (g) => (g > 0 ? 'up' : g < 0 ? 'down' : 'flat');
  // 前の月からの変化を「買い足し・売却」と「値動き」に分ける（両方の月に記録がある口座だけで比べる）
  function secChange(m, pm) {
    if (!pm) return null;
    const has = (x, a) => balanceOf(x, a.id) != null && costOf(x, a.id) != null;
    const now = state.data.accounts.filter((a) => SEC_TYPES.includes(a.type) && has(m, a));
    const both = now.filter((a) => has(pm, a));
    if (!both.length) return null;
    const sum = (f, x) => both.reduce((t, a) => t + f(x, a.id), 0);
    const total = sum(balanceOf, m) - sum(balanceOf, pm), bought = sum(costOf, m) - sum(costOf, pm);
    return { total, bought, move: total - bought, skipped: now.length - both.length };
  }
  const secMonths = (ms, m) => ms.filter((x) => x <= m && secSummary(x).n).slice(-12);
  function securitiesCard(m) {
    const S = secSummary(m);
    if (!S.n) return '';
    const list = state.data.accounts.filter((a) => SEC_TYPES.includes(a.type) && balanceOf(m, a.id) != null && costOf(m, a.id) != null)
      .map((a) => ({ a, v: balanceOf(m, a.id), c: costOf(m, a.id) })).sort((x, y) => y.v - x.v);
    const unknown = state.data.accounts.filter((a) => SEC_TYPES.includes(a.type) && balanceOf(m, a.id) != null && costOf(m, a.id) == null).length;
    const gainCell = (g, c) => `<span class="delta ${deltaCls(g)}">${signedMan(g)}</span>${c ? `<br><span class="muted">${pct((g / c) * 100)}</span>` : ''}`;
    const pm = prevMonthOf(m), D = secChange(m, pm);
    const hist = secMonths(months(), m);
    return `
      <div class="card">
        <h2>証券・NISA・iDeCoの損益 <span class="muted">${monthLabel(m)}末</span></h2>
        <p style="margin:0 0 12px">買った金額 <b>${yen(S.cost)}</b> が、今は <b>${yen(S.value)}</b> です。<br>${S.gain === 0 ? '増減はありません。' : `<span class="delta ${deltaCls(S.gain)}">${yen(Math.abs(S.gain))}${S.cost ? `（${pct((S.gain / S.cost) * 100)}）` : ''} ${S.gain > 0 ? '増えています' : '減っています'}</span>（まだ売っていない分の損益）。`}</p>
        ${D ? `<div class="prev-box" style="margin-bottom:12px">${monthLabel(pm)}末からの変化：<b>${signedYen(D.total)}</b><br>
          <span class="muted">買い足し・売却：${signedYen(D.bought)}<br>値動き：${signedYen(D.move)}${D.skipped ? `（前の月に記録がない ${D.skipped} 件は含みません）` : ''}</span></div>` : ''}
        <h3>口座・銘柄ごと（単位：万円）</h3>
        <table class="sec-table">
          <thead><tr><th>口座・銘柄</th><th class="num">買った金額</th><th class="num">今の価値</th><th class="num">損益</th></tr></thead>
          <tbody>${list.map(({ a, v, c }) => `<tr><td>${esc(a.name)}</td><td class="num">${man(c)}</td><td class="num">${man(v)}</td><td class="num">${gainCell(v - c, c)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td>合計</td><td class="num">${man(S.cost)}</td><td class="num">${man(S.value)}</td><td class="num">${gainCell(S.gain, S.cost)}</td></tr></tfoot>
        </table>
        ${unknown ? `<p class="muted" style="margin:8px 0 0">買った金額（取得額）が未入力の ${unknown} 件は含みません。</p>` : ''}
        ${hist.length > 1 ? `<h3>月ごとの損益（万円）</h3>
        <div class="chart-box" style="height:180px"><canvas id="chart-sec" role="img" aria-label="証券の月ごとの損益のグラフ"></canvas></div>
        <details style="margin-top:12px"><summary>月ごとの数字を表で見る</summary>
          <table class="sec-table" style="margin-top:8px">
            <thead><tr><th>月末（万円）</th><th class="num">買った金額</th><th class="num">今の価値</th><th class="num">損益</th></tr></thead>
            <tbody>${hist.slice().reverse().map((x) => { const t = secSummary(x); return `<tr><td>${monthLabel(x)}</td><td class="num">${man(t.cost)}</td><td class="num">${man(t.value)}</td><td class="num">${gainCell(t.gain, t.cost)}</td></tr>`; }).join('')}</tbody>
          </table></details>` : ''}
      </div>`;
  }
  function drawSecurities(ms, selected) {
    const el = $('#chart-sec');
    if (!el) return;
    const list = secMonths(ms, selected), sums = list.map(secSummary);
    state.charts.sec = new Chart(el, {
      type: 'bar',
      data: { labels: list.map(shortMonth), datasets: [{ label: '損益', data: sums.map((t) => t.gain), backgroundColor: sums.map((t) => cssVar(t.gain < 0 ? '--down' : '--up')), borderRadius: 4, maxBarThickness: 24 }] },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: (i) => monthLabel(list[i[0].dataIndex]) + '末', label: (c) => { const t = sums[c.dataIndex]; return [` 損益: ${signedYen(t.gain)}`, ` 買った金額: ${yen(t.cost)}`, ` 今の価値: ${yen(t.value)}`]; } } } },
        scales: { x: { grid: { display: false }, border: { color: cssVar('--axis') } }, y: { beginAtZero: true, grid: { color: cssVar('--grid') }, border: { display: false }, ticks: { maxTicksLimit: 5, callback: (v) => manYen(v) } } },
      },
    });
  }
  // 「資産の内訳」でタップした種類の推移
  function drawGroup(list, g) {
    const el = $('#chart-group');
    if (!el) return;
    const color = cssVar(g.color);
    state.charts.group = new Chart(el, {
      type: 'line',
      data: { labels: list.map(shortMonth), datasets: [{ label: g.label, data: list.map((x) => summary(x).groups[g.id]), borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, pointBorderColor: cssVar('--surface'), pointBorderWidth: 2, tension: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: (i) => monthLabel(list[i[0].dataIndex]) + '末', label: (c) => ` ${g.label}: ${yen(c.parsed.y)}` } } },
        scales: { x: { grid: { display: false }, border: { color: cssVar('--axis') } }, y: { grid: { color: cssVar('--grid') }, border: { display: false }, ticks: { maxTicksLimit: 5, callback: (v, i, t) => axisYen(v, t.length > 1 ? Math.abs(t[t.length - 1].value - t[0].value) : 0) } } },
      },
    });
  }

  function heroLabel(cur) {
    if (state.view === 'fin') return cur.debt ? '金融資産（ローン差し引き後）' : '金融資産';
    return cur.debt ? '純資産（資産 − 負債）' : '総資産';
  }

  // 不動産・住宅ローンのカード（どちらの表示でも出す）
  function estateCard(m, pm) {
    const cur = summary(m, 'all'), prev = pm ? summary(pm, 'all') : null;
    const has = (x) => x && (x.estate || x.mortgage);
    if (!has(cur) && !has(prev)) return '';
    const d = (a, b, sign = 1) => {
      if (b == null) return '—';
      const v = (a - b) * sign;
      return `<span class="delta ${v > 0 ? 'up' : v < 0 ? 'down' : 'flat'}">${signedYen(v)}</span>`;
    };
    return `
      <div class="card">
        <h2>不動産・住宅ローン <span class="muted">${monthLabel(m)}末</span></h2>
          <table>
            <thead><tr><th>項目</th><th class="num">金額</th><th class="num">前月比</th></tr></thead>
            <tbody>
              <tr><td>不動産の評価額</td><td class="num">${yen(cur.estate)}</td><td class="num">${d(cur.estate, prev && prev.estate)}</td></tr>
              <tr><td>住宅ローン残高</td><td class="num">−${yen(cur.mortgage)}</td><td class="num">${d(cur.mortgage, prev && prev.mortgage, -1)}</td></tr>
            </tbody>
            <tfoot><tr><td>差額（持ち分）</td><td class="num">${yen(cur.estate - cur.mortgage)}</td><td class="num">${d(cur.estate - cur.mortgage, prev ? prev.estate - prev.mortgage : null)}</td></tr></tfoot>
          </table>
      </div>`;
  }

  function accountDetailTable(m, pm, groupId) {
    if (groupId === 'points') {
      const pts = state.data.points.filter((p) => pointOf(m, p.id));
      if (!pts.length) return '<p class="muted">この月のポイントはありません。</p>';
      return `<table><thead><tr><th>名前</th><th class="num">円換算</th></tr></thead><tbody>${pts.map((p) => { const r = pointOf(m, p.id); return `<tr><td>${esc(p.name)}</td><td class="num">${p.includeInTotal ? yen(r.amount * (p.rate ?? 1)) : '<span class="muted">含めない</span>'}</td></tr>`; }).join('')}</tbody></table>`;
    }
    const list = state.data.accounts
      .filter((a) => state.view === 'all' || !['realestate', 'mortgage'].includes(a.type))
      .filter((a) => !groupId || (TYPE[a.type] ? TYPE[a.type].group : 'other') === groupId)
      .filter((a) => balanceOf(m, a.id) != null || (pm && balanceOf(pm, a.id) != null));
    if (!list.length) return '<p class="muted">この月の口座データはありません。</p>';
    return `<table>
      <thead><tr><th>口座</th><th class="num">残高</th><th class="num">増減</th></tr></thead>
      <tbody>${list.map((a) => {
        const v = balanceOf(m, a.id); const p = pm ? balanceOf(pm, a.id) : null;
        const sign = a.type === 'loan' || a.type === 'mortgage' ? -1 : 1;
        const d = v != null && p != null ? (v - p) * sign : null;
        return `<tr>
          <td>${esc(a.name)}<br><span class="muted">${esc(TYPE[a.type] ? TYPE[a.type].label : a.type)}</span></td>
          <td class="num">${v == null ? '—' : (sign < 0 ? '−' : '') + yen(v)}</td>
          <td class="num">${d == null ? '—' : `<span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}">${signedYen(d)}</span>`}</td>
        </tr>`;
      }).join('')}</tbody></table>`;
  }

  function pointsCard(m) {
    const list = state.data.points.filter((p) => pointOf(m, p.id));
    if (!list.length) return '';
    const sorted = list.map((p) => ({ p, rec: pointOf(m, p.id) }));
    const soon = sorted.filter((x) => x.rec.expiry && daysUntil(x.rec.expiry) <= 90);
    return `
      <div class="card">
        <h2>ポイント・マイル <span class="muted">${monthLabel(m)}末</span></h2>
        ${soon.length ? `<div class="notice" style="margin-bottom:10px">⚠ 有効期限が90日以内のものが ${soon.length} 件あります。</div>` : ''}
        <div class="pt-list">${sorted.map(({ p, rec }) => {
          let badge = '';
          if (rec.expiry) {
            const d = daysUntil(rec.expiry);
            if (d < 0) badge = '<span class="badge neutral">期限切れ</span>';
            else if (d <= 30) badge = `<span class="badge critical">⚠ あと${d}日</span>`;
            else if (d <= 90) badge = `<span class="badge warning">⚠ あと${d}日</span>`;
          }
          const unit = p.kind === 'mile' ? 'マイル' : 'pt';
          return `<div class="pt-row">
            <div class="pt-main"><b>${esc(p.name)}</b>
              <small>${rec.expiry ? `期限 ${rec.expiry.replace(/-/g, '/')}${rec.expiryAmount ? `（${num(rec.expiryAmount)}${unit}）` : ''} ${badge}` : '期限の記録なし'}</small></div>
            <div class="pt-val"><b>${num(rec.amount)} ${unit}</b><small>${p.includeInTotal ? yen(rec.amount * (p.rate ?? 1)) : '総資産に含めない'}</small></div>
          </div>`;
        }).join('')}</div>
      </div>`;
  }

  // ===== グラフ =====
  function destroyCharts() {
    Object.values(state.charts).forEach((c) => c.destroy());
    state.charts = {};
  }
  function baseChartDefaults() {
    Chart.defaults.font.family = getComputedStyle(document.documentElement).fontFamily;
    Chart.defaults.color = cssVar('--text-2');
    Chart.defaults.borderColor = cssVar('--grid');
  }
  function manYen(v) {
    const abs = Math.abs(v);
    if (abs >= 100000000) return (v / 100000000).toLocaleString('ja-JP', { maximumFractionDigits: 2 }) + '億';
    if (abs >= 10000) return (v / 10000).toLocaleString('ja-JP', { maximumFractionDigits: 0 }) + '万';
    return v.toLocaleString('ja-JP');
  }
  function drawTrend(ms, selected) {
    baseChartDefaults();
    let list = ms.filter((x) => x <= selected);
    if (state.trendRange === '12') list = list.slice(-12);
    if (state.trendRange === '6') list = list.slice(-6);
    const values = list.map((x) => summary(x).net);
    const seriesName = state.view === 'fin' ? '金融資産' : '純資産';
    const color = cssVar('--accent');
    const el = $('#chart-trend');
    const grad = el.getContext('2d').createLinearGradient(0, 0, 0, 220);
    grad.addColorStop(0, color + '33'); grad.addColorStop(1, color + '00');
    state.charts.trend = new Chart(el, {
      type: 'line',
      data: {
        labels: list.map((x) => { const [y, mo] = x.split('-'); return `${y.slice(2)}/${Number(mo)}`; }),
        datasets: [{
          label: seriesName, data: values,
          borderColor: color, backgroundColor: grad, fill: 'start', borderWidth: 2.5,
          pointRadius: (c) => (c.dataIndex === list.length - 1 ? 5 : 0), pointHoverRadius: 5,
          pointBackgroundColor: color, pointBorderColor: cssVar('--surface'), pointBorderWidth: 2,
          tension: 0, // 実際の値をそのまま線でつなぐ（はみ出し防止）
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { title: (items) => monthLabel(list[items[0].dataIndex]) + '末', label: (ctx) => ' ' + yen(ctx.parsed.y) } },
        },
        scales: {
          x: { grid: { display: false }, border: { color: cssVar('--axis') } },
          y: { grid: { color: cssVar('--grid') }, border: { display: false }, ticks: { callback: (v) => manYen(v) } },
        },
      },
    });
  }
  function drawDonut(cur, rows) {
    baseChartDefaults();
    const shown = rows.filter((g) => cur.groups[g.id] > 0);
    state.charts.donut = new Chart($('#chart-donut'), {
      type: 'doughnut',
      data: {
        labels: shown.map((g) => g.label),
        datasets: [{
          data: shown.map((g) => cur.groups[g.id]),
          backgroundColor: shown.map((g) => cssVar(g.color)),
          borderColor: cssVar('--surface'), borderWidth: 2, hoverOffset: 4,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${yen(ctx.parsed)}（${((ctx.parsed / cur.assets) * 100).toFixed(1)}%）` } },
        },
      },
    });
  }

  // ===== 証券会社の CSV 取り込み =====
  // CSV を表（行×列）に分ける
  function parseCsv(text) {
    const rows = [];
    let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); rows.push(row); row = []; cur = '';
      } else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.map((r) => r.map((x) => x.trim()));
  }
  const csvNum = (s) => {
    const t = String(s ?? '').replace(/[,\s円口株]/g, '').replace(/^\+/, '');
    if (t === '' || t === '-') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  // 口座の種類（特定／NISA成長／NISAつみたて／旧つみたてNISA）
  function kindOf(text) {
    const t = String(text || '').normalize('NFKC');
    if (/つみたて投資枠/.test(t)) return 'tsumitate';
    if (/成長投資枠/.test(t)) return 'growth';
    if (/つみたてNISA|旧NISA|一般NISA/.test(t)) return 'oldnisa';
    if (/NISA/.test(t)) return 'nisa';
    if (/特定|一般/.test(t)) return 'tokutei';
    return '';
  }
  const KIND_LABEL = { tsumitate: 'NISAつみたて投資枠', growth: 'NISA成長投資枠', oldnisa: 'つみたてNISA（旧）', nisa: 'NISA', tokutei: '特定・一般', '': '' };

  // 楽天証券「資産合計」CSV
  function parseRakuten(rows) {
    const out = [];
    const sum = rows.find((r) => r[0] === '預り金');
    if (sum && csvNum(sum[1])) out.push({ broker: '楽天証券', group: '預り金', code: '', name: '預り金', account: '-', kind: '', value: csvNum(sum[1]), cost: csvNum(sum[1]), quantity: null });
    const hi = rows.findIndex((r) => r[0] === '種別' && r.includes('時価評価額[円]'));
    if (hi < 0) return out;
    const h = rows[hi];
    const col = (n) => h.indexOf(n);
    const cValue = col('時価評価額[円]'), cGain = col('評価損益[円]'), cQty = col('保有数量');
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r[0] || r.length < h.length - 2) break;
      const value = csvNum(r[cValue]);
      if (value == null) continue;
      const gain = csvNum(r[cGain]);
      out.push({
        broker: '楽天証券', group: r[0], code: r[1] === '-' ? '' : r[1], name: r[2], account: r[3], kind: kindOf(r[3]),
        value, cost: gain == null ? value : value - gain, quantity: csvNum(r[cQty]),
      });
    }
    return out;
  }

  // SBI証券「保有証券一覧」CSV（区分ごとに表が分かれている）
  function parseSbi(rows) {
    const out = [];
    let section = '';
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.length === 1 && r[0] && !/合計/.test(r[0]) && r[0] !== '保有証券一覧') { section = r[0]; continue; }
      const cCost = r.indexOf('取得金額'), cValue = r.indexOf('評価額');
      if (cCost < 0 || cValue < 0) continue;
      const cName = r.findIndex((x) => /銘柄名|ファンド名/.test(x));
      const cCode = r.indexOf('銘柄コード');
      const cQty = r.findIndex((x) => /保有株数|保有口数|保有数/.test(x));
      for (i = i + 1; i < rows.length; i++) {
        const d = rows[i];
        if (!d[0] && d.length <= 1) break;
        const value = csvNum(d[cValue]);
        if (value == null) continue;
        out.push({
          broker: 'SBI証券', group: section.replace(/（.*$/, ''), code: cCode >= 0 ? d[cCode] : '', name: (d[cName] || '').normalize('NFKC'),
          account: (section.match(/（(.*)）/) || [, section])[1], kind: kindOf(section) || 'tokutei',
          value, cost: csvNum(d[cCost]), quantity: cQty >= 0 ? csvNum(d[cQty]) : null,
        });
      }
    }
    return out;
  }

  async function readBrokerFile(file) {
    const buf = await file.arrayBuffer();
    let text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    if (!/保有|資産合計/.test(text)) text = new TextDecoder('shift_jis').decode(buf);
    const rows = parseCsv(text);
    if (rows.some((r) => /保有商品詳細/.test(r[0] || ''))) return parseRakuten(rows);
    if (rows.some((r) => r[0] === '保有証券一覧')) return parseSbi(rows);
    throw new Error(`「${file.name}」は、楽天証券・SBI証券の保有一覧の CSV として読めませんでした。`);
  }

  const csvKey = (r) => `${r.broker}|${r.code || r.name}|${r.account}`;
  const normName = (s) => String(s || '').normalize('NFKC').replace(/[（(][^）)]*[）)]/g, '').replace(/[\s・･\-－ー_/.,、。&＆％%]/g, '').replace(/インデックス/g, 'INDEX').toUpperCase();
  const bigrams = (s) => { const out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };
  const SEC_TYPES = ['securities', 'nisa', 'ideco'];

  // CSV の1行に合いそうな口座を探す（初回だけ。保存した対応があればそれを使う）
  function guessAccount(r) {
    const saved = state.data.csvMap.find((m) => m.key === csvKey(r));
    if (saved) return saved.accountId && state.data.accounts.some((a) => a.id === saved.accountId) ? saved.accountId : (saved.accountId === '' ? '' : null);
    // 円の預り金は新しい口座に、外貨預り金は同じ名前の口座に
    if (r.name === '預り金') return null;
    if (r.group === '外貨預り金') { const a = state.data.accounts.find((x) => normName(x.name).includes('外貨預り金')); return a ? a.id : null; }
    const target = normName(r.name.replace(/[（）()]/g, ' ')), tb = bigrams(target);
    // 銘柄名のかっこ内の愛称（オルカン、楽天・VTI など）
    const aliases = [...r.name.normalize('NFKC').matchAll(/[（(]([^）)]+)[）)]/g)].map((x) => normName(x[1])).filter((x) => x.length >= 2);
    const ticker = String(r.code || '').toUpperCase();
    const preferred = r.group === '金・プラチナ' ? ['other'] : SEC_TYPES;
    let best = null;
    state.data.accounts.forEach((a) => {
      const ak = a.type === 'securities' ? 'tokutei' : kindOf(a.name);
      const compatible = !r.kind || !ak || ak === r.kind || (ak === 'nisa' && ['growth', 'tsumitate', 'nisa'].includes(r.kind)) || (r.kind === 'nisa' && ['growth', 'tsumitate'].includes(ak));
      if (!compatible) return;
      const core = normName(a.name);
      if (!core) return;
      let score = 0;
      if (ticker && core === ticker) score = 1;
      else if (core.length <= 2 || target.length <= 2) score = target.includes(core) || core.includes(target) ? 0.9 : 0;
      else { const cb = bigrams(core); let hit = 0; cb.forEach((g) => { if (tb.has(g)) hit++; }); score = hit / cb.size; }
      if (aliases.some((al) => core.includes(al))) score += 0.3;
      if (preferred.includes(a.type)) score += 0.1;
      if (score >= 0.55 && (!best || score > best.score || (score === best.score && core.length > best.len))) best = { id: a.id, score, len: core.length };
    });
    if (best) return best.id;
    // 証券会社ごとにまとめた口座（例：SBI 証券（特定口座））
    const lump = state.data.accounts.find((a) => {
      const core = normName(a.name).replace(/SBI|楽天|証券|口座/g, '');
      const ak = a.type === 'securities' ? 'tokutei' : kindOf(a.name);
      return !core && normName(a.name).includes(normName(r.broker).replace(/証券/, '')) && (!r.kind || ak === r.kind);
    });
    return lump ? lump.id : null;
  }

  function renderCsvImport(root) {
    const st = state.csv || (state.csv = { rows: [], month: state.inputMonth, choice: {}, newNames: {} });
    root.innerHTML = `
      <div class="toolbar">
        <button type="button" class="btn small" id="csv-back">← 項目の選択に戻る</button>
      </div>
      <div class="card">
        <h2>📄 証券会社の CSV を取り込む</h2>
        <p class="muted" style="margin-top:0">楽天証券の「資産合計（保有商品一覧）」と、SBI証券の「保有証券一覧」の CSV に対応しています。2つ同時に選べます。</p>
        <div class="form-grid" style="max-width:520px">
          <label>どの月末の残高として保存するか<input type="month" id="csv-month" value="${st.month}"></label>
          <label>CSV ファイル<input type="file" id="csv-file" accept=".csv,text/csv" multiple></label>
        </div>
      </div>
      <div id="csv-result"></div>
      ${saveStatusHtml()}
    `;
    $('#csv-back').addEventListener('click', () => { state.inputCat = null; state.csv = null; renderInput(); });
    $('#csv-month').addEventListener('change', (e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { st.month = e.target.value; drawCsvResult(); } });
    $('#csv-file').addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      try {
        const lists = await Promise.all(files.map(readBrokerFile));
        st.rows = lists.flat();
        st.choice = {}; st.newNames = {};
        st.rows.forEach((r, i) => {
          const g = guessAccount(r);
          st.choice[i] = g == null ? 'new' : g === '' ? 'skip' : g;
          st.newNames[i] = r.name === '預り金' ? `${r.broker} 預り金` : `${r.name}（${r.account && r.account !== '-' ? r.account : r.broker}）`;
        });
        drawCsvResult();
      } catch (err) { toast(err.message || String(err), true); }
    });
    drawCsvResult();
  }

  function drawCsvResult() {
    const st = state.csv, box = $('#csv-result');
    if (!box) return;
    if (!st.rows.length) { box.innerHTML = ''; return; }
    const accOptions = (sel) => state.data.accounts.filter((a) => a.type !== 'loan' && a.type !== 'mortgage' && a.type !== 'realestate')
      .map((a) => `<option value="${a.id}" ${sel === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
    const totals = { value: 0, cost: 0 };
    st.rows.forEach((r, i) => { if (st.choice[i] !== 'skip') { totals.value += r.value; totals.cost += r.cost ?? r.value; } });
    const unknown = st.rows.filter((r, i) => st.choice[i] === 'new').length;
    box.innerHTML = `
      <div class="card">
        <h2>読み取った内容（${st.rows.length} 件）</h2>
        <p class="muted" style="margin-top:0">「入れる口座」で、どの口座に入れるかを確認してください。同じ口座を選んだ行は合計されます。次回からは、ここで選んだ対応が自動で使われます。</p>
        <div class="table-scroll"><table class="csv-table">
          <thead><tr><th>銘柄</th><th class="num">評価額</th><th class="num">取得額</th><th class="num">含み益</th><th>入れる口座</th></tr></thead>
          <tbody>${st.rows.map((r, i) => {
            const g = r.value - (r.cost ?? r.value);
            return `<tr>
              <td><strong>${esc(r.name)}</strong><br><span class="muted">${esc(r.broker)}・${esc(r.account === '-' ? r.group : r.account)}${r.code ? '・' + esc(r.code) : ''}</span></td>
              <td class="num" data-label="評価額">${yen(r.value)}</td>
              <td class="num" data-label="取得額">${r.cost == null ? '—' : yen(r.cost)}</td>
              <td class="num" data-label="含み益"><span class="delta ${g > 0 ? 'up' : g < 0 ? 'down' : 'flat'}">${signedYen(g)}</span></td>
              <td class="csv-pick">
                <select data-choice="${i}">
                  <option value="new" ${st.choice[i] === 'new' ? 'selected' : ''}>＋ 新しい口座を作る</option>
                  <option value="skip" ${st.choice[i] === 'skip' ? 'selected' : ''}>（取り込まない）</option>
                  ${accOptions(st.choice[i])}
                </select>
                ${st.choice[i] === 'new' ? `<input type="text" data-newname="${i}" value="${esc(st.newNames[i])}" style="margin-top:4px" aria-label="新しい口座の名前">` : ''}
              </td>
            </tr>`;
          }).join('')}</tbody>
          <tfoot><tr><td>合計（取り込む分）</td><td class="num" data-label="評価額">${yen(totals.value)}</td><td class="num" data-label="取得額">${yen(totals.cost)}</td><td class="num" data-label="含み益">${signedYen(totals.value - totals.cost)}</td><td class="csv-pick"></td></tr></tfoot>
        </table></div>
        <div class="form-actions">
          <button type="button" class="btn primary" id="csv-save">${monthLabel(st.month)}末の残高として保存${unknown ? `（新しい口座 ${unknown} 件を作成）` : ''}</button>
        </div>
      </div>`;
    box.querySelectorAll('[data-choice]').forEach((s) => s.addEventListener('change', () => { st.choice[s.dataset.choice] = s.value; drawCsvResult(); }));
    box.querySelectorAll('[data-newname]').forEach((t) => t.addEventListener('input', () => { st.newNames[t.dataset.newname] = t.value; }));
    $('#csv-save').addEventListener('click', saveCsvImport);
  }

  async function saveCsvImport() {
    const st = state.csv;
    const m = st.month;
    // 1) 新しい口座を作る
    const newAccounts = [];
    let sort = nextSort(state.data.accounts);
    st.rows.forEach((r, i) => {
      if (st.choice[i] !== 'new') return;
      const name = String(st.newNames[i] || r.name).trim();
      const existing = newAccounts.find((a) => a.name === name);
      if (existing) { st.choice[i] = existing.id; return; }
      const type = r.group === '金・プラチナ' ? 'other' : ['growth', 'tsumitate', 'oldnisa', 'nisa'].includes(r.kind) ? 'nisa' : 'securities';
      const a = { id: newId(), name, type, institution: r.broker, sortOrder: sort++, active: true, note: 'CSVから追加' };
      newAccounts.push(a);
      st.choice[i] = a.id;
    });
    if (newAccounts.length) {
      const ok = await run('saveAccounts', { accounts: newAccounts }, '口座を作成中…');
      if (!ok) return;
    }
    // 2) 口座ごとに合計して保存
    const byAcc = {};
    st.rows.forEach((r, i) => {
      const id = st.choice[i];
      if (id === 'skip') return;
      const t = byAcc[id] || (byAcc[id] = { accountId: id, amount: 0, cost: 0, quantity: 0, n: 0 });
      t.amount += r.value; t.cost += r.cost ?? r.value; t.quantity += r.quantity || 0; t.n++;
    });
    const balances = Object.values(byAcc).map((t) => ({ accountId: t.accountId, amount: Math.round(t.amount), cost: Math.round(t.cost), quantity: t.n === 1 && t.quantity ? t.quantity : null }));
    saveEntries(m, { balances });
    // 3) 対応を覚える
    SaveQueue.push('saveCsvMap', { items: st.rows.map((r, i) => ({ key: csvKey(r), accountId: st.choice[i] === 'skip' ? '' : st.choice[i] })) });
    st.rows.forEach((r, i) => {
      const key = csvKey(r);
      state.data.csvMap = state.data.csvMap.filter((x) => x.key !== key).concat([{ key, accountId: st.choice[i] === 'skip' ? '' : st.choice[i] }]);
    });
    toast(`${balances.length} 口座の${monthLabel(m)}末の残高を保存しました`);
    state.csv = null;
    state.inputMonth = m;
    state.inputCat = 'invest';
    renderInput();
  }

  // ===== 月末入力（大項目 → 一覧 → 1件ずつ入力） =====
  const INPUT_CATS = [
    { id: 'deposit', label: '預金・電子マネー', icon: '🏦', types: ['bank', 'cash', 'emoney'] },
    { id: 'invest', label: '証券・NISA・iDeCo', icon: '📈', types: ['securities', 'nisa', 'ideco'] },
    { id: 'points', label: 'ポイント・マイル', icon: '🎁', points: true },
    { id: 'other', label: '保険・金・FXなど', icon: '📦', types: ['insurance', 'crypto', 'other'] },
    { id: 'estate', label: '不動産・ローン', icon: '🏠', types: ['realestate', 'mortgage', 'loan'] },
  ].concat(PL_SECTIONS.map((x) => ({ id: 'pl-' + x.id, label: x.label, icon: x.icon, pl: x.id })));

  // 前月：資産は「データがある直前の月」、収支は「カレンダーの前の月」
  const prevFor = (cat, m) => (cat.pl ? addMonths(m, -1) : prevMonthOf(m));

  // 大項目に入る項目の一覧（口座・ポイント・収支の科目）
  function catItems(cat, m) {
    if (cat.pl) {
      return state.data.categories
        .filter((c) => c.section === cat.pl && (c.active || plManual(m, c.id) != null))
        .map((c) => {
          const b = budgetOf(m, c);
          return { kind: 'pl', id: c.id, name: c.name, sub: [b != null ? `予算 ${yen(b)}` : '', c.link === 'biz' ? '事業の利益から自動' : ''].filter(Boolean).join('・'), unit: '円', obj: c };
        });
    }
    if (cat.points) {
      return state.data.points
        .filter((p) => p.active || pointOf(m, p.id))
        .map((p) => ({ kind: 'point', id: p.id, name: p.name, sub: POINT_KINDS[p.kind], unit: p.kind === 'mile' ? 'マイル' : 'pt', obj: p }));
    }
    return state.data.accounts
      .filter((a) => cat.types.includes(a.type) && (a.active || balanceOf(m, a.id) != null))
      .map((a) => ({ kind: 'account', id: a.id, name: a.name, sub: [TYPE[a.type] ? TYPE[a.type].label : a.type, a.institution, a.note].filter(Boolean).join('・'), unit: '円', obj: a }));
  }
  function itemValue(item, m) {
    if (!m) return null;
    if (item.kind === 'pl') return plActual(m, item.obj);
    if (item.kind === 'point') { const r = pointOf(m, item.id); return r ? r.amount : null; }
    return balanceOf(m, item.id);
  }
  const isAuto = (item, m) => item.kind === 'pl' && item.obj.link === 'biz' && plManual(m, item.id) == null && plActual(m, item.obj) != null;
  const fmtVal = (item, v) => (v == null ? '' : item.kind === 'point' ? `${num(v)} ${item.unit}` : yen(v));

  function renderInput() {
    const root = $('#view-input');
    if (!state.inputMonth) state.inputMonth = thisMonth();
    if (state.inputCat === '__csv') { renderCsvImport(root); return; }
    const cat = INPUT_CATS.find((c) => c.id === state.inputCat);
    if (cat) renderInputList(root, cat); else renderInputCats(root);
  }

  function catTile(c, m) {
    const items = catItems(c, m);
    const done = items.filter((it) => itemValue(it, m) != null).length;
    const complete = items.length && done === items.length;
    return `<button type="button" class="cat-tile ${complete ? 'complete' : ''}" data-cat="${c.id}">
      <span class="cat-icon" aria-hidden="true">${c.icon}</span>
      <span class="cat-name">${c.label}</span>
      <span class="cat-progress">${complete ? '✓ すべて入力済み' : `${done} / ${items.length} 件 入力済み`}</span>
      <span class="cat-bar"><span style="width:${items.length ? (done / items.length) * 100 : 0}%"></span></span>
    </button>`;
  }

  // ステップ1：何月分か と 大項目を選ぶ
  function renderInputCats(root) {
    const m = state.inputMonth;
    const hasData = months().includes(m);
    const assetCats = INPUT_CATS.filter((c) => !c.pl && (c.id === 'deposit' || catItems(c, m).length));
    const plCats = INPUT_CATS.filter((c) => c.pl && catItems(c, m).length);
    root.innerHTML = `
      <div class="toolbar">
        <h1>${monthLabel(m)}の入力</h1>
        <label class="muted">月を変更 <input type="month" id="input-month" value="${m}" style="width:auto;margin-left:6px"></label>
      </div>
      <p class="muted" style="margin:0">入力する項目を選んでください。前月の値を見ながら入力できます。</p>
      <h2 class="section-title">資産（${monthLabel(m)}末の残高）</h2>
      <div class="cat-grid">${assetCats.map((c) => catTile(c, m)).join('')}</div>
      <div><button type="button" class="btn" id="csv-import">📄 証券会社の CSV を取り込む（楽天・SBI）</button></div>
      ${plCats.length ? `<h2 class="section-title">家計の収支（${monthLabel(m)}の合計）</h2>
      <div class="cat-grid">${plCats.map((c) => catTile(c, m)).join('')}</div>` : ''}
      ${saveStatusHtml()}
      ${hasData ? `<div style="margin-top:8px"><button type="button" class="btn danger small" id="delete-month">${monthLabel(m)}末の資産データをすべて削除</button></div>` : ''}
    `;
    $('#input-month').addEventListener('change', (e) => {
      if (!/^\d{4}-\d{2}$/.test(e.target.value)) return;
      state.inputMonth = e.target.value; renderInput();
    });
    root.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { state.inputCat = b.dataset.cat; renderInput(); window.scrollTo(0, 0); }));
    $('#csv-import').addEventListener('click', () => { state.inputCat = '__csv'; state.csv = null; renderInput(); window.scrollTo(0, 0); });
    const del = $('#delete-month');
    if (del) del.addEventListener('click', async () => {
      if (SaveQueue.items.length) { toast('保存中です。少し待ってからもう一度押してください', true); return; }
      if (!confirm(`${monthLabel(m)}末の資産（口座・ポイント）の残高を、すべて削除します。\n収支のデータは消えません。元に戻せません。よろしいですか？`)) return;
      await run('deleteMonth', { month: m }, '削除中…', '削除しました');
      renderInput();
    });
  }

  // ステップ2：大項目の中の一覧（見るだけ。タップで1件ずつ入力）
  function renderInputList(root, cat) {
    const m = state.inputMonth;
    const prev = prevFor(cat, m);
    const items = catItems(cat, m);
    const fillable = (it) => itemValue(it, m) == null && !(it.kind === 'pl' && it.obj.link === 'biz');
    const missing = items.filter((it) => fillable(it) && itemValue(it, prev) != null);
    const drafts = cat.pl ? items.filter((it) => fillable(it) && draftOf(m, it.id) != null) : [];
    root.innerHTML = `
      <div class="toolbar">
        <button type="button" class="btn small" id="back-cats">← 項目の選択に戻る</button>
        <span class="muted">${cat.pl ? monthLabel(m) + 'の合計' : monthLabel(m) + '末'}</span>
      </div>
      <div class="card">
        <h2>${cat.icon} ${cat.label}</h2>
        <p class="muted" style="margin:-6px 0 8px">金額を変えたい項目をタップしてください。</p>
        ${items.length ? `<div class="item-list">${items.map((it, i) => {
          const v = itemValue(it, m), p = itemValue(it, prev);
          let diff = '';
          if (v != null && p != null && v !== p) {
            const d = v - p;
            diff = `<span class="delta ${d > 0 ? 'up' : 'down'}">${it.kind === 'point' ? (d > 0 ? '+' : '−') + num(Math.abs(d)) : signedYen(d)}</span>`;
          }
          const rec = it.kind === 'point' ? pointOf(m, it.id) : null;
          const draft = it.kind === 'pl' && v == null ? draftOf(m, it.id) : null;
          return `<button type="button" class="item-row" data-idx="${i}">
            <span class="item-main"><span class="item-name">${esc(it.name)}</span><span class="muted item-sub">${esc(it.sub || '')}</span></span>
            <span class="item-val">
              ${v == null ? '<span class="badge neutral">未入力</span>' : `<strong>${fmtVal(it, v)}</strong>`}
              ${isAuto(it, m) ? '<span class="muted item-prev">事業から自動</span>' : ''}
              ${it.kind === 'account' && v != null && costOf(m, it.id) != null ? `<span class="muted item-prev">元手 ${yen(costOf(m, it.id))}（含み益 ${signedYen(v - costOf(m, it.id))}）</span>` : ''}
              ${draft != null ? `<span class="muted item-prev">下書き ${yen(draft)}</span>` : ''}
              <span class="muted item-prev">${p != null ? `前月 ${fmtVal(it, p)}` : ''} ${diff}</span>
              ${rec && rec.expiry ? `<span class="muted item-prev">期限 ${rec.expiry.replace(/-/g, '/')}</span>` : ''}
            </span>
            <span class="item-chevron" aria-hidden="true">›</span>
          </button>`;
        }).join('')}</div>` : '<p class="muted">この項目に登録されたものはありません。「設定」から追加できます。</p>'}
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
          ${drafts.length ? `<button type="button" class="btn" id="fill-draft">未入力の ${drafts.length} 件に下書き（決まった支出）を入れる</button>` : ''}
          ${missing.length ? `<button type="button" class="btn" id="copy-prev">未入力の ${missing.length} 件を前月と同じにする</button>` : ''}
        </div>
      </div>
      ${saveStatusHtml()}
    `;
    $('#back-cats').addEventListener('click', () => { state.inputCat = null; renderInput(); window.scrollTo(0, 0); });
    root.querySelectorAll('[data-idx]').forEach((b) => b.addEventListener('click', () => openItemEditor(cat, Number(b.dataset.idx))));
    const bulk = (list, valueOf, label) => {
      if (!confirm(label)) return;
      const out = { balances: [], pointBalances: [], pl: [] };
      list.forEach((it) => {
        if (it.kind === 'point') {
          const r = pointOf(prev, it.id);
          out.pointBalances.push({ pointId: it.id, amount: r.amount, expiry: r.expiry || '', expiryAmount: r.expiryAmount });
        } else if (it.kind === 'pl') out.pl.push({ categoryId: it.id, amount: valueOf(it) });
        else out.balances.push({ accountId: it.id, amount: valueOf(it), cost: costOf(prev, it.id) });
      });
      saveEntries(m, out);
      renderInput();
      toast(`${list.length} 件を入力しました`);
    };
    const cp = $('#copy-prev');
    if (cp) cp.addEventListener('click', () => bulk(missing, (it) => itemValue(it, prev), `未入力の ${missing.length} 件に、前月（${monthLabel(prev)}${cat.pl ? '' : '末'}）と同じ値を入れて保存します。よろしいですか？`));
    const fd = $('#fill-draft');
    if (fd) fd.addEventListener('click', () => bulk(drafts, (it) => draftOf(m, it.id), `未入力の ${drafts.length} 件に、「毎月決まって出ていくもの」の合計を入れて保存します。あとから1件ずつ直せます。よろしいですか？`));
  }

  // ステップ3：1件だけの入力画面
  function openItemEditor(cat, idx) {
    const m = state.inputMonth;
    const prev = prevFor(cat, m);
    const items = catItems(cat, m);
    const it = items[idx];
    if (!it) return;
    const isPl = it.kind === 'pl';
    const linked = isPl && it.obj.link === 'biz';
    const manual = isPl ? plManual(m, it.id) : null;
    const v = isPl ? manual : itemValue(it, m);
    const p = itemValue(it, prev);
    const draft = isPl ? draftOf(m, it.id) : null;
    const rec = it.kind === 'point' ? pointOf(m, it.id) : null;
    const prevRec = it.kind === 'point' && prev ? pointOf(prev, it.id) : null;
    const hasNext = idx < items.length - 1;
    const hasCost = it.kind === 'account' && SEC_TYPES.includes(it.obj.type);
    const initial = v != null ? num(v) : draft != null ? num(draft) : '';
    let label = '残高（円）';
    if (it.kind === 'point') label = `残高（${it.unit}）`;
    else if (isPl) label = `${monthLabel(m)}の合計（円）`;
    else if (['loan', 'mortgage'].includes(it.obj.type)) label = '残高（円・借りている金額）';
    const dlg = $('#edit-dialog');
    const form = $('#edit-form');
    form.innerHTML = `
      <h2>${esc(it.name)}</h2>
      <p class="muted" style="margin:-8px 0 12px">${isPl ? monthLabel(m) : monthLabel(m) + '末'} ・ ${idx + 1} / ${items.length} 件目</p>
      <div class="form-grid">
        <div class="prev-box">前月（${prev ? monthLabel(prev) + (isPl ? '' : '末') : 'なし'}）：<strong>${p != null ? fmtVal(it, p) : '—'}</strong>
          ${isPl && budgetOf(m, it.obj) != null ? `<br>予算：<strong>${yen(budgetOf(m, it.obj))}</strong>` : ''}</div>
        ${linked ? `<div class="notice">事業の帳簿から計算した利益：<strong>${bizEntriesOf(m).length ? yen(bizTotals(bizEntriesOf(m)).profit) : 'この月の記録なし'}</strong><br>空のまま保存すると、この自動の値を使います。手で入れた値があるときは、そちらが優先されます。</div>` : ''}
        ${draft != null && v == null ? `<div class="notice">決まった支出の下書きを入れています：${recurringFor(m, it.id).map((r) => `${esc(r.name)} ${yen(r.amount)}`).join('、')}</div>` : ''}
        <label>${label}
          <input type="text" inputmode="numeric" autocomplete="off" class="money big-input" name="amount" value="${initial}" placeholder="${p != null ? num(p) : '0'}">
        </label>
        ${hasCost ? `<label>取得額（元手・円）<span class="muted">任意。CSV を取り込むと自動で入ります</span>
          <input type="text" inputmode="numeric" autocomplete="off" class="money" name="cost" value="${costOf(m, it.id) != null ? num(costOf(m, it.id)) : prev && costOf(prev, it.id) != null ? num(costOf(prev, it.id)) : ''}"></label>` : ''}
        ${it.kind === 'point' ? `
          <label>直近の有効期限（任意）<input type="date" name="expiry" value="${rec && rec.expiry ? rec.expiry : prevRec && prevRec.expiry ? prevRec.expiry : ''}"></label>
          <label>その日に失効する数（任意）<input type="text" inputmode="numeric" autocomplete="off" class="money" name="expiryAmount" value="${rec && rec.expiryAmount != null ? num(rec.expiryAmount) : prevRec && prevRec.expiryAmount != null ? num(prevRec.expiryAmount) : ''}"></label>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${p != null && !isAuto(it, prev) ? '<button type="button" class="btn small" data-same>前月と同じ</button>' : ''}
          ${v != null ? '<button type="button" class="btn small danger" data-clear>この月の値を消す</button>' : ''}
        </div>
      </div>
      <div class="form-actions">
        <button type="button" class="btn" data-cancel>キャンセル</button>
        <button type="button" class="btn" data-save>保存</button>
        ${hasNext ? '<button type="submit" class="btn primary" data-next>保存して次へ ▶</button>' : ''}
      </div>`;
    const amountInput = form.querySelector('[name=amount]');
    const close = () => dlg.close();
    const commit = (goNext) => {
      const a = parseMoney(amountInput.value);
      if (a == null && linked) {
        if (manual != null) saveEntries(m, { pl: [{ categoryId: it.id, amount: null }] });
      } else if (a == null) { toast('金額を入力してください（消す場合は「この月の値を消す」）', true); amountInput.focus(); return; }
      else if (Number.isNaN(a)) { toast('数字で入力してください', true); amountInput.focus(); return; }
      else if (it.kind === 'point') {
        const ea = parseMoney(form.querySelector('[name=expiryAmount]').value);
        if (Number.isNaN(ea)) { toast('失効する数は数字で入力してください', true); return; }
        saveEntries(m, { pointBalances: [{ pointId: it.id, amount: a, expiry: form.querySelector('[name=expiry]').value || '', expiryAmount: ea }] });
      } else if (isPl) saveEntries(m, { pl: [{ categoryId: it.id, amount: a }] });
      else {
        const c = hasCost ? parseMoney(form.querySelector('[name=cost]').value) : null;
        if (Number.isNaN(c)) { toast('取得額は数字で入力してください', true); return; }
        const q = state.data.balances.find((x) => x.month === m && x.accountId === it.id);
        saveEntries(m, { balances: [{ accountId: it.id, amount: a, cost: c, quantity: q ? q.quantity : null }] });
      }
      close();
      renderInput();
      if (goNext) openItemEditor(cat, idx + 1);
    };
    form.onsubmit = (e) => { e.preventDefault(); commit(hasNext); };
    form.querySelector('[data-cancel]').addEventListener('click', close);
    form.querySelector('[data-save]').addEventListener('click', () => commit(false));
    const same = form.querySelector('[data-same]');
    if (same) same.addEventListener('click', () => { amountInput.value = num(p); amountInput.focus(); });
    const clr = form.querySelector('[data-clear]');
    if (clr) clr.addEventListener('click', () => {
      if (!confirm(`「${it.name}」の${monthLabel(m)}${isPl ? '' : '末'}の値を消します。よろしいですか？`)) return;
      if (it.kind === 'point') saveEntries(m, { pointBalances: [{ pointId: it.id, amount: null }] });
      else if (isPl) saveEntries(m, { pl: [{ categoryId: it.id, amount: null }] });
      else saveEntries(m, { balances: [{ accountId: it.id, amount: null }] });
      close();
      renderInput();
    });
    form.querySelectorAll('input.money').forEach((inp) => inp.addEventListener('blur', () => { const x = parseMoney(inp.value); if (x != null && !Number.isNaN(x)) inp.value = num(x); }));
    dlg.oncancel = null;
    dlg.showModal();
    amountInput.focus();
    amountInput.select();
  }

  // 画面のデータをすぐ書き換え、サーバーへの保存は裏で順番に行う
  function saveEntries(month, { balances = [], pointBalances = [], pl = [] }) {
    const now = new Date().toISOString();
    balances.forEach((b) => {
      state.data.balances = state.data.balances.filter((x) => !(x.month === month && x.accountId === b.accountId));
      if (b.amount != null) state.data.balances.push({ month, accountId: b.accountId, amount: b.amount, cost: b.cost ?? null, quantity: b.quantity ?? null, updatedAt: now });
    });
    pointBalances.forEach((pb) => {
      state.data.pointBalances = state.data.pointBalances.filter((x) => !(x.month === month && x.pointId === pb.pointId));
      if (pb.amount != null) state.data.pointBalances.push({ month, pointId: pb.pointId, amount: pb.amount, expiry: pb.expiry || '', expiryAmount: pb.expiryAmount ?? null, updatedAt: now });
    });
    if (balances.length || pointBalances.length) SaveQueue.push('upsertMonth', { month, balances, pointBalances });
    if (pl.length) savePl(month, pl, []);
  }
  function savePl(month, entries, budgets) {
    const now = new Date().toISOString();
    [['plEntries', entries], ['plBudgets', budgets]].forEach(([key, list]) => {
      list.forEach((x) => {
        state.data[key] = state.data[key].filter((r) => !(r.month === month && r.categoryId === x.categoryId));
        if (x.amount != null) state.data[key].push({ month, categoryId: x.categoryId, amount: x.amount, updatedAt: now });
      });
    });
    SaveQueue.push('upsertPl', { month, entries, budgets });
  }

  const SaveQueue = {
    items: [],
    running: false,
    push(action, payload) { this.items.push({ action, payload }); updateSaveStatus(); this.run(); },
    async run() {
      if (this.running) return;
      this.running = true;
      while (this.items.length) {
        try {
          await Api.call(this.items[0].action, this.items[0].payload);
          this.items.shift();
        } catch (e) {
          const lost = this.items.length;
          this.items = [];
          this.running = false;
          updateSaveStatus();
          if (['AUTH', 'FORBIDDEN', 'PIN_REQUIRED', 'PIN_SETUP'].includes(e.code)) {
            alert(`保存できなかった入力が ${lost} 件あります（ロックまたはログアウトのため）。\nもう一度ログインしてから入力し直してください。`);
            if (e.code === 'PIN_REQUIRED') showPin('unlock', '一定時間操作がなかったため、ロックしました。');
            else if (e.code === 'PIN_SETUP') showPin('setup');
            else showLogin(e.message);
          } else {
            alert(`保存に失敗しました：${e.message}\n最新のデータを読み込み直します。`);
            await run('getAll', {}, '読み込み中…');
            route();
          }
          return;
        }
        updateSaveStatus();
      }
      this.running = false;
      updateSaveStatus();
    },
  };
  function saveStatusHtml() {
    return `<div id="save-status" class="save-status" aria-live="polite">${saveStatusText()}</div>`;
  }
  function saveStatusText() {
    return SaveQueue.items.length ? `<span class="spinner small" aria-hidden="true"></span> 保存中…（残り ${SaveQueue.items.length} 件）` : '✓ 入力した内容はすべて保存されています';
  }
  function updateSaveStatus() {
    document.querySelectorAll('.save-status').forEach((el) => { el.innerHTML = saveStatusText(); });
  }
  window.addEventListener('beforeunload', (e) => { if (SaveQueue.items.length) { e.preventDefault(); e.returnValue = ''; } });

  // ===== 収支（家計） =====
  function renderPl() {
    const root = $('#view-pl');
    destroyCharts();
    const ms = plMonths();
    if (!ms.includes(thisMonth())) ms.push(thisMonth());
    ms.sort();
    const withData = plMonths();
    if (!state.plMonth || !ms.includes(state.plMonth)) state.plMonth = withData.length ? withData[withData.length - 1] : thisMonth();
    const m = state.plMonth;
    const S = plSummary(m);
    const good = (v) => `<span class="delta ${v > 0 ? 'up' : v < 0 ? 'down' : 'flat'}">${signedYen(v)}</span>`;
    const diffOf = (sec, actual, budget) => {
      if (actual == null || budget == null) return '<span class="muted">—</span>';
      const d = sec === 'income' ? actual - budget : budget - actual;
      return sec === 'invest' ? `<span class="delta flat">${signedYen(d)}</span>` : good(d);
    };
    const secRows = (sec) => state.data.categories
      .filter((c) => c.section === sec && (c.active || plActual(m, c) != null))
      .map((c) => {
        const a = plActual(m, c), b = budgetOf(m, c);
        return `<tr>
          <td><button type="button" class="link-btn" data-budget="${c.id}">${esc(c.name)}</button>${c.link === 'biz' && plManual(m, c.id) == null && a != null ? ' <span class="badge neutral">事業から自動</span>' : ''}${budgetOverridden(m, c) ? ' <span class="badge neutral">この月だけの予算</span>' : ''}</td>
          <td class="num">${b == null ? '<span class="muted">—</span>' : yen(b)}</td>
          <td class="num">${a == null ? '<span class="badge neutral">未入力</span>' : yen(a)}</td>
          <td class="num">${diffOf(sec, a, b)}</td>
        </tr>`;
      }).join('');
    const totalRow = (label, t, sec, strong) => `<tr class="${strong ? 'total-row strong' : 'total-row'}"><td>${label}</td><td class="num">${yen(t.budget)}</td><td class="num">${yen(t.actual)}</td><td class="num">${diffOf(sec, t.actual, t.budget)}</td></tr>`;
    const head = (label) => `<tr class="sec-row"><td colspan="4">${label}</td></tr>`;

    root.innerHTML = `
      <div class="toolbar">
        <h1>${monthLabel(m)}の収支</h1>
        <label class="muted">表示する月
          <select id="pl-month" style="width:auto;margin-left:6px">
            ${ms.slice().reverse().map((x) => `<option value="${x}" ${x === m ? 'selected' : ''}>${monthLabel(x)}${withData.includes(x) ? '' : '（未入力）'}</option>`).join('')}
          </select>
        </label>
        <button type="button" class="btn small primary" id="pl-input">この月の収支を入力</button>
      </div>

      <div class="grid-2">
        <div class="card hero">
          <div class="label">今月の生活収支（収入 − 支出）</div>
          <div class="hero-num ${S.life.actual < 0 ? 'neg' : ''}">${yen(S.life.actual)}</div>
          <div class="muted">予算 ${yen(S.life.budget)} ／ 予算との差 ${good(S.life.actual - S.life.budget)}</div>
        </div>
        <div class="card hero">
          <div class="label">最終手元残金（収入 − 支出 − 資産形成）</div>
          <div class="hero-num ${S.rest.actual < 0 ? 'neg' : ''}">${yen(S.rest.actual)}</div>
          <div class="muted">予算 ${yen(S.rest.budget)} ／ 予算との差 ${good(S.rest.actual - S.rest.budget)}</div>
        </div>
      </div>

      <div class="card">
        <h2>予算と実績 <span class="muted" style="font-size:12px;font-weight:400">科目名をタップすると、この月の予算を変えられます</span></h2>
        <div class="table-scroll"><table class="pl-table">
          <thead><tr><th>科目</th><th class="num">予算</th><th class="num">実績</th><th class="num">差額</th></tr></thead>
          <tbody>
            ${head('収入')}${secRows('income')}${totalRow('収入合計（A）', S.A, 'income')}
            ${head('固定費')}${secRows('fixed')}${totalRow('固定費 小計', S.sec.fixed, 'fixed')}
            ${head('変動費')}${secRows('variable')}${totalRow('変動費 小計', S.sec.variable, 'variable')}
            ${totalRow('支出合計（B）', S.B, 'fixed', true)}
            ${totalRow('生活収支（A − B）', S.life, 'income', true)}
            ${head('資産形成（投資・積立）')}${secRows('invest')}${totalRow('資産形成 合計（C）', S.C, 'invest')}
            ${totalRow('最終手元残金（A − B − C）', S.rest, 'income', true)}
          </tbody>
        </table></div>
        <p class="muted" style="margin:8px 0 0">差額は、収入は「実績 − 予算」、支出は「予算 − 実績」です（プラスが良い方向）。</p>
      </div>

      <div class="grid-2">
        <div class="card">
          <h2>月ごとの収入と支出</h2>
          <div class="chart-box"><canvas id="chart-pl-trend" role="img" aria-label="月ごとの収入と支出のグラフ"></canvas></div>
          <div class="legend"><span><span class="swatch" style="background:var(--s1)"></span>収入</span><span><span class="swatch" style="background:var(--s2)"></span>支出（固定費＋変動費）</span></div>
        </div>
        <div class="card">
          <h2>支出の内訳 <span class="muted">${monthLabel(m)}</span></h2>
          <div class="chart-box" id="pl-bars-box"><canvas id="chart-pl-bars" role="img" aria-label="支出の内訳のグラフ"></canvas></div>
        </div>
      </div>
    `;
    $('#pl-month').addEventListener('change', (e) => { state.plMonth = e.target.value; renderPl(); });
    $('#pl-input').addEventListener('click', () => { state.inputMonth = m; location.hash = '#input'; });
    root.querySelectorAll('[data-budget]').forEach((b) => b.addEventListener('click', () => editMonthBudget(m, catById(b.dataset.budget))));
    drawPlTrend(withData.filter((x) => x <= m).slice(-12));
    drawPlBars(m);
  }

  function editMonthBudget(m, cat) {
    if (!cat) return;
    const over = budgetOverridden(m, cat);
    openDialog(`
      <h2>${esc(cat.name)} の予算</h2>
      <div class="form-grid">
        <div class="prev-box">毎月の予算：<strong>${cat.budget == null ? '未設定' : yen(cat.budget)}</strong><br><span class="muted">毎月の予算は「設定 → 収支の科目」で変えられます。</span></div>
        <label>${monthLabel(m)}だけの予算（円）
          <input type="text" inputmode="numeric" class="money" name="budget" value="${over ? num(budgetOf(m, cat)) : ''}" placeholder="${cat.budget == null ? '' : num(cat.budget)}">
        </label>
        <p class="muted" style="margin:0">空にして保存すると、毎月の予算に戻ります。</p>
      </div>
      ${dialogActions(true)}
    `, async (fd) => {
      const v = parseMoney(fd.get('budget'));
      if (Number.isNaN(v)) { toast('数字で入力してください', true); return false; }
      savePl(m, [], [{ categoryId: cat.id, amount: v }]);
      renderPl();
      return true;
    });
  }

  function barOptions(extra) {
    return Object.assign({
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, border: { color: cssVar('--axis') } },
        y: { grid: { color: cssVar('--grid') }, border: { display: false }, ticks: { callback: (v) => manYen(v) } },
      },
    }, extra || {});
  }
  const shortMonth = (x) => { const [y, mo] = x.split('-'); return `${y.slice(2)}/${Number(mo)}`; };

  function drawPlTrend(list) {
    baseChartDefaults();
    const sums = list.map((x) => plSummary(x));
    state.charts.plTrend = new Chart($('#chart-pl-trend'), {
      type: 'bar',
      data: {
        labels: list.map(shortMonth),
        datasets: [
          { label: '収入', data: sums.map((t) => t.A.actual), backgroundColor: cssVar('--s1'), borderRadius: 4, maxBarThickness: 28 },
          { label: '支出', data: sums.map((t) => t.B.actual), backgroundColor: cssVar('--s2'), borderRadius: 4, maxBarThickness: 28 },
        ],
      },
      options: barOptions({
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: (i) => monthLabel(list[i[0].dataIndex]), label: (c) => ` ${c.dataset.label}: ${yen(c.parsed.y)}` } } },
      }),
    });
  }

  function drawPlBars(m) {
    baseChartDefaults();
    const rows = state.data.categories
      .filter((c) => (c.section === 'fixed' || c.section === 'variable'))
      .map((c) => ({ c, v: plActual(m, c) || 0 }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v);
    $('#pl-bars-box').style.height = Math.max(160, rows.length * 30 + 40) + 'px';
    if (!rows.length) { $('#pl-bars-box').innerHTML = '<p class="muted">この月の支出はまだ入力されていません。</p>'; return; }
    state.charts.plBars = new Chart($('#chart-pl-bars'), {
      type: 'bar',
      data: { labels: rows.map((x) => x.c.name), datasets: [{ label: '支出', data: rows.map((x) => x.v), backgroundColor: cssVar('--s2'), borderRadius: 4, maxBarThickness: 22 }] },
      options: barOptions({
        indexAxis: 'y',
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ' ' + yen(c.parsed.x) } } },
        scales: {
          x: { grid: { color: cssVar('--grid') }, border: { display: false }, ticks: { callback: (v) => manYen(v) } },
          y: { grid: { display: false }, border: { color: cssVar('--axis') } },
        },
      }),
    });
  }

  // ===== 事業 =====
  function bizYears() {
    const set = new Set(state.data.bizEntries.map((e) => e.date.slice(0, 4)));
    set.add(String(new Date().getFullYear()));
    return [...set].sort();
  }
  const depositLabel = () => `${setting('incomeAccountName', '個人の口座')}（個人の口座）`;
  const payLabel = (e) => (e.kind === 'income' ? (e.payment === 'bizbank' ? DEPOSITS.bizbank.label : depositLabel()) : (PAYMENTS[e.payment] || PAYMENTS.personal).label);
  const contraOf = (e) => (e.kind === 'income' ? (DEPOSITS[e.payment] || DEPOSITS.personal).contra : (PAYMENTS[e.payment] || PAYMENTS.personal).contra);
  const sortEntries = (list) => list.slice().sort((a, b) => b.date.localeCompare(a.date) || (a.kind === b.kind ? 0 : a.kind === 'income' ? -1 : 1));

  function renderBiz() {
    const root = $('#view-biz');
    destroyCharts();
    const years = bizYears();
    if (!state.bizYear || !years.includes(state.bizYear)) state.bizYear = years[years.length - 1];
    const y = state.bizYear;
    const yearList = bizEntriesOf(y + '-');
    const T = bizTotals(yearList);
    const monthsOfYear = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
    const lastMonth = y === String(new Date().getFullYear()) ? thisMonth() : `${y}-12`;
    const firstMonth = yearList.length ? yearList.map((e) => e.date.slice(0, 7)).sort()[0] : lastMonth;
    const shownMonths = monthsOfYear.filter((x) => (x >= firstMonth && x <= lastMonth) || bizEntriesOf(x).length);
    const filtered = state.bizMonth === 'all' ? yearList : bizEntriesOf(state.bizMonth);

    // 科目別
    const byAcc = {};
    yearList.filter((e) => !isWithheld(e)).forEach((e) => {
      const k = e.kind + ':' + e.account;
      byAcc[k] = byAcc[k] || { kind: e.kind, account: e.account, total: 0, share: 0, n: 0 };
      byAcc[k].total += e.amount; byAcc[k].share += bizShare(e); byAcc[k].n += 1;
    });
    const accRows = Object.values(byAcc).sort((a, b) => (a.kind === b.kind ? b.share - a.share : a.kind === 'income' ? -1 : 1));
    // 保護者からの入金（生徒別）
    const students = {};
    yearList.filter((e) => e.kind === 'income' && e.source === 'parent').forEach((e) => {
      const n = e.student || '（名前なし）';
      students[n] = students[n] || { total: 0, months: new Set() };
      students[n].total += e.amount; students[n].months.add(Number(e.date.slice(5, 7)));
    });

    root.innerHTML = `
      <div class="toolbar">
        <h1>事業の帳簿</h1>
        <label class="muted">年
          <select id="biz-year" style="width:auto;margin-left:6px">${years.slice().reverse().map((x) => `<option value="${x}" ${x === y ? 'selected' : ''}>${x}年</option>`).join('')}</select>
        </label>
      </div>
      <div class="biz-actions">
        <button type="button" class="btn primary" id="add-hq">＋ 売上（本部から一括）</button>
        <button type="button" class="btn primary" id="add-parent">＋ 売上（保護者から個別）</button>
        <button type="button" class="btn primary" id="add-expense">＋ 経費</button>
        <a class="btn" href="#tax">📋 確定申告用の数字</a>
      </div>

      <div class="card">
        <div class="stat-row">
          <div class="stat"><div class="label">${y}年の売上</div><div class="stat-num">${yen(T.sales)}</div></div>
          <div class="stat"><div class="label">経費（事業分）</div><div class="stat-num">${yen(T.cost)}</div></div>
          <div class="stat"><div class="label">利益</div><div class="stat-num ${T.profit < 0 ? 'neg' : ''}">${yen(T.profit)}</div></div>
        </div>
        <p class="muted" style="margin:8px 0 0">利益＝売上 − 経費。青色申告特別控除（65万円）を引く前の金額です。</p>
        ${T.withheld ? `<div class="notice" style="margin-top:10px">本部の入金から源泉徴収された所得税 ${yen(T.withheld)} は経費ではありません（税金の前払い）。確定申告書の「源泉徴収税額」に書く金額で、所得税の計算で差し引かれます。</div>` : ''}
        ${T.deferred ? `<div class="notice" style="margin-top:10px">開業費・加盟金（繰延資産）${yen(T.deferred)} は、上の経費に入れていません。今年いくら経費にするかは、確定申告の画面で決めます。</div>` : ''}
      </div>

      <div class="grid-2">
        <div class="card">
          <h2>月ごとの売上と経費</h2>
          <div class="chart-box"><canvas id="chart-biz" role="img" aria-label="月ごとの売上と経費のグラフ"></canvas></div>
          <div class="legend"><span><span class="swatch" style="background:var(--s1)"></span>売上</span><span><span class="swatch" style="background:var(--s2)"></span>経費（事業分）</span></div>
        </div>
        <div class="card">
          <h2>月ごとの集計</h2>
          <table>
            <thead><tr><th>月</th><th class="num">売上</th><th class="num">経費</th><th class="num">利益</th></tr></thead>
            <tbody>${shownMonths.map((x) => { const t = bizTotals(bizEntriesOf(x)); return `<tr><td>${Number(x.slice(5))}月</td><td class="num">${yen(t.sales)}</td><td class="num">${yen(t.cost)}</td><td class="num">${yen(t.profit)}</td></tr>`; }).join('')}</tbody>
            <tfoot><tr><td>合計</td><td class="num">${yen(T.sales)}</td><td class="num">${yen(T.cost)}</td><td class="num">${yen(T.profit)}</td></tr></tfoot>
          </table>
        </div>
      </div>

      <div class="card">
        <h2>明細
          <select id="biz-month" style="width:auto">
            <option value="all">${y}年すべて</option>
            ${monthsOfYear.map((x) => `<option value="${x}" ${x === state.bizMonth ? 'selected' : ''}>${Number(x.slice(5))}月</option>`).join('')}
          </select>
        </h2>
        ${filtered.length ? `<div class="item-list">${sortEntries(filtered).map((e) => `
          <button type="button" class="item-row" data-entry="${e.id}">
            <span class="item-main">
              <span class="item-name">${e.kind === 'income' ? '<span class="badge up-badge">売上</span> ' : ''}${esc(e.title || e.account)}${e.student ? `（${esc(e.student)}）` : ''}</span>
              <span class="muted item-sub">${e.date.replace(/-/g, '/')}・${esc(e.account)}${e.memo ? '・' + esc(e.memo) : ''}</span>
            </span>
            <span class="item-val">
              <strong>${e.kind === 'income' ? '' : '−'}${yen(bizShare(e))}</strong>
              ${isDeferred(e) ? '<span class="muted item-prev">繰延資産</span>' : ''}
              ${isWithheld(e) ? '<span class="muted item-prev">経費ではありません</span>' : ''}
              ${e.kind === 'expense' && (e.ratio ?? 100) !== 100 ? `<span class="muted item-prev">${yen(e.amount)} × ${e.ratio}%</span>` : ''}
            </span>
            <span class="item-chevron" aria-hidden="true">›</span>
          </button>`).join('')}</div>` : '<p class="muted">この期間の記録はまだありません。上のボタンから入力してください。</p>'}
        ${saveStatusHtml()}
      </div>

      <div class="grid-2">
        <div class="card">
          <h2>科目別の集計 <span class="muted">${y}年</span></h2>
          ${accRows.length ? `<table>
            <thead><tr><th>勘定科目</th><th class="num">支払総額</th><th class="num">事業分</th></tr></thead>
            <tbody>${accRows.map((r) => `<tr><td>${r.kind === 'income' ? '（収入）' : ''}${esc(r.account)} <span class="muted">${r.n}件</span></td><td class="num">${yen(r.total)}</td><td class="num">${yen(r.share)}</td></tr>`).join('')}</tbody>
          </table>` : '<p class="muted">まだ記録がありません。</p>'}
        </div>
        <div class="card">
          <h2>保護者からの入金（生徒別） <span class="muted">${y}年</span></h2>
          ${Object.keys(students).length ? `<table>
            <thead><tr><th>生徒</th><th>入金があった月</th><th class="num">合計</th></tr></thead>
            <tbody>${Object.entries(students).sort((a, b) => a[0].localeCompare(b[0], 'ja')).map(([n, v]) => `<tr><td>${esc(n)}</td><td>${[...v.months].sort((a, b) => a - b).map((x) => x + '月').join(' ')}</td><td class="num">${yen(v.total)}</td></tr>`).join('')}</tbody>
          </table>` : '<p class="muted">まだ記録がありません。</p>'}
        </div>
      </div>

      <div class="card">
        <h2>書き出し</h2>
        <p class="muted" style="margin-top:0">${y}年の明細を CSV（Excel・スプレッドシートで開けます）で保存します。会計ソフト用の形式は、ソフトが決まったら合わせます。</p>
        <button type="button" class="btn" id="biz-csv" ${yearList.length ? '' : 'disabled'}>${y}年の明細を CSV で保存</button>
      </div>
    `;
    $('#biz-year').addEventListener('change', (e) => { state.bizYear = e.target.value; state.bizMonth = 'all'; renderBiz(); });
    $('#biz-month').addEventListener('change', (e) => { state.bizMonth = e.target.value; renderBiz(); });
    $('#add-hq').addEventListener('click', () => editHq(null));
    $('#add-parent').addEventListener('click', () => editIncome(null));
    $('#add-expense').addEventListener('click', () => editExpense(null));
    root.querySelectorAll('[data-entry]').forEach((b) => b.addEventListener('click', () => openEntry(state.data.bizEntries.find((e) => e.id === b.dataset.entry))));
    $('#biz-csv').addEventListener('click', () => exportBizCsv(y, yearList));
    drawBiz(shownMonths);
  }

  function drawBiz(list) {
    baseChartDefaults();
    const t = list.map((x) => bizTotals(bizEntriesOf(x)));
    state.charts.biz = new Chart($('#chart-biz'), {
      type: 'bar',
      data: {
        labels: list.map((x) => Number(x.slice(5)) + '月'),
        datasets: [
          { label: '売上', data: t.map((v) => v.sales), backgroundColor: cssVar('--s1'), borderRadius: 4, maxBarThickness: 24 },
          { label: '経費', data: t.map((v) => v.cost), backgroundColor: cssVar('--s2'), borderRadius: 4, maxBarThickness: 24 },
        ],
      },
      options: barOptions({
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${yen(c.parsed.y)}` } } },
      }),
    });
  }

  function openEntry(e) {
    if (!e) return;
    if (e.groupId && state.data.bizEntries.some((x) => x.groupId === e.groupId && x.source === 'hq')) editHq(e.groupId);
    else if (e.kind === 'income') editIncome(e);
    else editExpense(e);
  }

  // 帳簿の保存（画面はすぐ更新し、サーバーへは裏で保存）
  function saveBiz(entries, deleteIds) {
    const now = new Date().toISOString();
    if (deleteIds && deleteIds.length) {
      state.data.bizEntries = state.data.bizEntries.filter((x) => !deleteIds.includes(x.id));
      SaveQueue.push('deleteBizEntries', { ids: deleteIds });
    }
    if (entries.length) {
      entries.forEach((e) => {
        const i = state.data.bizEntries.findIndex((x) => x.id === e.id);
        const item = { ...e, updatedAt: now };
        if (i >= 0) state.data.bizEntries[i] = item; else state.data.bizEntries.push(item);
      });
      SaveQueue.push('saveBizEntries', { entries });
    }
  }

  // 事業の入力画面（「保存して続けて入力」つき）
  function bizDialog(title, body, isNew, onSave, onDelete) {
    const dlg = $('#edit-dialog');
    const form = $('#edit-form');
    form.innerHTML = `
      <h2>${title}</h2>
      <div class="form-grid">${body}</div>
      <div class="form-actions">
        ${isNew ? '' : '<button type="button" class="btn danger" data-delete style="margin-right:auto">削除</button>'}
        <button type="button" class="btn" data-cancel>キャンセル</button>
        ${isNew ? '<button type="button" class="btn" data-again>保存して続けて入力</button>' : ''}
        <button type="submit" class="btn primary">保存</button>
      </div>`;
    const doSave = (again) => {
      const ok = onSave(new FormData(form), again);
      if (!ok) return;
      dlg.close();
      renderBiz();
      toast('保存しました');
    };
    form.onsubmit = (e) => { e.preventDefault(); doSave(null); };
    form.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());
    const ag = form.querySelector('[data-again]');
    if (ag) ag.addEventListener('click', () => doSave(true));
    const del = form.querySelector('[data-delete]');
    if (del) del.addEventListener('click', () => { if (onDelete()) { dlg.close(); renderBiz(); toast('削除しました'); } });
    form.querySelectorAll('input.money').forEach((i) => i.addEventListener('blur', () => { const x = parseMoney(i.value); if (x != null && !Number.isNaN(x)) i.value = num(x); }));
    dlg.oncancel = null;
    dlg.showModal();
    return form;
  }
  const moneyField = (name, label, v) => `<label>${label}<input type="text" inputmode="numeric" autocomplete="off" class="money" name="${name}" value="${v != null && v !== '' ? num(v) : ''}"></label>`;
  const needMoney = (fd, name, label) => {
    const v = parseMoney(fd.get(name));
    if (v == null || Number.isNaN(v)) { toast(`${label}を数字で入力してください`, true); return null; }
    return v;
  };
  const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : (toast('日付を入力してください', true), null);

  // 売上（本部から一括）：売上（差し引き前）とロイヤリティをまとめて入れる
  function editHq(groupId, preset) {
    const list = groupId ? state.data.bizEntries.filter((x) => x.groupId === groupId) : [];
    const inc = list.find((x) => x.kind === 'income');
    const roy = list.find((x) => x.kind === 'expense' && !isWithheld(x));
    const wh = list.find(isWithheld);
    const d = (inc && inc.date) || (preset && preset.date) || todayStr();
    const form = bizDialog('売上（本部から一括）', `
      <label>入金日<input type="date" name="date" value="${d}" required></label>
      <label>何月分か・メモ（任意）<input type="text" name="memo" value="${esc(inc ? inc.memo : '')}" placeholder="例：12月分"></label>
      ${moneyField('gross', '売上（請求書の売上の合計・消費税込み）', inc ? inc.amount : '')}
      ${moneyField('royalty', '差し引かれたシステム広告サポート費（消費税込み）', roy ? roy.amount : '')}
      ${moneyField('withheld', '差し引かれた源泉徴収税額（なければ空欄）', wh ? wh.amount : '')}
      <div class="prev-box">実際の入金額（通帳と照らし合わせてください）：<strong id="hq-net">—</strong><br><span class="muted">入金先：${esc(depositLabel())}</span></div>
    `, !groupId, (fd, again) => {
      const date = validDate(fd.get('date')); if (!date) return false;
      const gross = needMoney(fd, 'gross', '売上'); if (gross == null) return false;
      const r = parseMoney(fd.get('royalty'));
      if (Number.isNaN(r)) { toast('システム広告サポート費は数字で入力してください', true); return false; }
      const w = parseMoney(fd.get('withheld'));
      if (Number.isNaN(w)) { toast('源泉徴収税額は数字で入力してください', true); return false; }
      const g = groupId || newId();
      const memo = String(fd.get('memo') || '').trim();
      const entries = [{ id: inc ? inc.id : newId(), date, kind: 'income', title: '月謝（本部から一括）', account: '売上高', amount: gross, ratio: 100, payment: 'personal', source: 'hq', student: '', memo, groupId: g }];
      const del = [];
      if (r) entries.push({ id: roy ? roy.id : newId(), date, kind: 'expense', title: roy ? roy.title : 'システム広告サポート費（本部入金から差し引き）', account: roy ? roy.account : '広告宣伝費', amount: r, ratio: 100, payment: 'offset', source: 'hq', student: '', memo, groupId: g });
      else if (roy) del.push(roy.id);
      if (w) entries.push({ id: wh ? wh.id : newId(), date, kind: 'expense', title: '源泉徴収税額（本部入金から差し引き）', account: WITHHELD, amount: w, ratio: 100, payment: 'offset', source: 'hq', student: '', memo, groupId: g });
      else if (wh) del.push(wh.id);
      saveBiz(entries, del);
      return true;
    }, () => {
      if (!confirm('この本部からの入金（売上・差し引き分）を削除します。よろしいですか？')) return false;
      saveBiz([], list.map((x) => x.id));
      return true;
    });
    const upd = () => {
      const g = parseMoney(form.querySelector('[name=gross]').value), r = parseMoney(form.querySelector('[name=royalty]').value) || 0, w = parseMoney(form.querySelector('[name=withheld]').value) || 0;
      form.querySelector('#hq-net').textContent = g != null && !Number.isNaN(g) && !Number.isNaN(r) && !Number.isNaN(w) ? yen(g - r - w) : '—';
    };
    form.querySelectorAll('input.money').forEach((i) => i.addEventListener('input', upd));
    upd();
    const ag = form.querySelector('[data-again]');
    if (ag) ag.remove();
  }

  // 売上（保護者から個別）
  function editIncome(e, keep) {
    const isNew = !e;
    e = e || { date: (keep && keep.date) || todayStr(), amount: '', student: '', memo: (keep && keep.memo) || '', payment: 'personal' };
    const names = [...new Set(state.data.bizEntries.filter((x) => x.student).map((x) => x.student))].sort((a, b) => a.localeCompare(b, 'ja'));
    bizDialog(isNew ? '売上（保護者から個別）' : '売上を編集', `
      <label>入金日<input type="date" name="date" value="${e.date}" required></label>
      <label>生徒の名前<input type="text" name="student" list="student-list" value="${esc(e.student)}" autocomplete="off"></label>
      <datalist id="student-list">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      ${moneyField('amount', '入金額（円）', e.amount)}
      <label>何月分か・メモ（任意）<input type="text" name="memo" value="${esc(e.memo)}" placeholder="例：12月分"></label>
      <label>入金先
        <select name="payment"><option value="personal" ${e.payment !== 'bizbank' ? 'selected' : ''}>${esc(depositLabel())}</option><option value="bizbank" ${e.payment === 'bizbank' ? 'selected' : ''}>事業用の口座</option></select>
      </label>
    `, isNew, (fd, again) => {
      const date = validDate(fd.get('date')); if (!date) return false;
      const amount = needMoney(fd, 'amount', '入金額'); if (amount == null) return false;
      const student = String(fd.get('student') || '').trim();
      if (!student) { toast('生徒の名前を入力してください', true); return false; }
      const memo = String(fd.get('memo') || '').trim();
      saveBiz([{ id: e.id || newId(), date, kind: 'income', title: '月謝', account: e.account || '売上高', amount, ratio: 100, payment: fd.get('payment'), source: 'parent', student, memo, groupId: '' }]);
      if (again) setTimeout(() => editIncome(null, { date, memo }), 0);
      return true;
    }, () => {
      if (!confirm('この売上を削除します。よろしいですか？')) return false;
      saveBiz([], [e.id]);
      return true;
    });
  }

  // 経費
  function editExpense(e, keep) {
    const isNew = !e;
    const presets = state.data.bizPresets.filter((p) => p.active && p.kind === 'expense');
    e = e || { date: (keep && keep.date) || todayStr(), title: '', account: '消耗品費', amount: '', ratio: 100, payment: 'personal', memo: '' };
    const accounts = BIZ_ACCOUNTS.expense.includes(e.account) ? BIZ_ACCOUNTS.expense : BIZ_ACCOUNTS.expense.concat([e.account]);
    const form = bizDialog(isNew ? '経費を入力' : '経費を編集', `
      ${isNew ? `<label>よく使う内容から選ぶ
        <select name="preset"><option value="">（選ばずに入力する）</option>${presets.map((p) => `<option value="${p.id}">${esc(p.name)}（${esc(p.account)}${p.ratio !== 100 ? `・${p.ratio}%` : ''}）</option>`).join('')}</select>
      </label>` : ''}
      <label>日付<input type="date" name="date" value="${e.date}" required></label>
      <label>内容<input type="text" name="title" value="${esc(e.title)}" placeholder="例：プリンターのインク"></label>
      <label>勘定科目<select name="account">${accounts.map((a) => `<option ${a === e.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
      ${moneyField('amount', '支払った金額（総額・円）', e.amount)}
      <label>事業で使う割合（%）<input type="number" name="ratio" min="0" max="100" step="1" value="${e.ratio ?? 100}"></label>
      <div class="prev-box">経費になる金額（事業分）：<strong id="exp-share">—</strong></div>
      <label>支払い方法
        <select name="payment">${Object.entries(PAYMENTS).filter(([k]) => k !== 'offset' || e.payment === 'offset').map(([k, v]) => `<option value="${k}" ${k === e.payment ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      </label>
      <label>メモ（任意）<input type="text" name="memo" value="${esc(e.memo)}"></label>
      <p class="muted" style="margin:0">10万円以上のパソコンなどは「工具器具備品」を選んでください（会計ソフトで減価償却します）。</p>
    `, isNew, (fd, again) => {
      const date = validDate(fd.get('date')); if (!date) return false;
      const amount = needMoney(fd, 'amount', '金額'); if (amount == null) return false;
      const ratio = Number(fd.get('ratio'));
      if (!(ratio >= 0 && ratio <= 100)) { toast('割合は 0〜100 で入力してください', true); return false; }
      const title = String(fd.get('title') || '').trim();
      saveBiz([{ id: e.id || newId(), date, kind: 'expense', title, account: fd.get('account'), amount, ratio, payment: fd.get('payment'), source: e.source || '', student: '', memo: String(fd.get('memo') || '').trim(), groupId: e.groupId || '' }]);
      if (again) setTimeout(() => editExpense(null, { date }), 0);
      return true;
    }, () => {
      if (!confirm('この経費を削除します。よろしいですか？')) return false;
      saveBiz([], [e.id]);
      return true;
    });
    const upd = () => {
      const a = parseMoney(form.querySelector('[name=amount]').value), r = Number(form.querySelector('[name=ratio]').value);
      form.querySelector('#exp-share').textContent = a != null && !Number.isNaN(a) && r >= 0 && r <= 100 ? yen(Math.round((a * r) / 100)) : '—';
    };
    form.querySelectorAll('[name=amount],[name=ratio]').forEach((i) => i.addEventListener('input', upd));
    const ps = form.querySelector('[name=preset]');
    if (ps) ps.addEventListener('change', () => {
      const p = presets.find((x) => x.id === ps.value);
      if (!p) return;
      form.querySelector('[name=title]').value = p.name;
      const acc = form.querySelector('[name=account]');
      if (![...acc.options].some((o) => o.value === p.account)) acc.add(new Option(p.account, p.account));
      acc.value = p.account;
      form.querySelector('[name=ratio]').value = p.ratio;
      form.querySelector('[name=payment]').value = PAYMENTS[p.payment] ? p.payment : 'personal';
      upd();
      form.querySelector('[name=amount]').focus();
    });
    upd();
  }

  function exportBizCsv(y, list) {
    const head = ['日付', '区分', '内容', '勘定科目', '金額（総額）', '事業の割合（%）', '事業分の金額', '支払い・入金', '相手の科目', '生徒', 'メモ'];
    const rows = list.slice().sort((a, b) => a.date.localeCompare(b.date)).map((e) => [
      e.date, e.kind === 'income' ? '売上' : isWithheld(e) ? '源泉徴収' : '経費', e.title || '', e.account, e.amount, e.kind === 'income' ? 100 : (e.ratio ?? 100), isWithheld(e) ? 0 : bizShare(e), payLabel(e), isWithheld(e) ? '（仕訳なし：確定申告の源泉徴収税額）' : contraOf(e), e.student || '', e.memo || '',
    ]);
    const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const csv = '\ufeff' + [head].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `business_${y}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ===== 確定申告（青色申告決算書・仕訳帳・総勘定元帳） =====
  const ASSET_ACCS = ['現金', '普通預金', '売掛金', '開業費', '加盟金（繰延資産）', '事業主貸'];
  const LIAB_ACCS = ['未払金', '前受金', '事業主借'];
  const REVENUE_ACCS = ['売上高', '雑収入'];
  // 決算書の経費の行（この順番で並ぶ）。科目名が違うものは右の名前で集計
  const PL_ROWS = ['租税公課', '荷造運賃', '水道光熱費', '旅費交通費', '通信費', '広告宣伝費', '接待交際費', '損害保険料', '修繕費', '消耗品費', '減価償却費', '福利厚生費', '給料賃金', '外注工賃', '利子割引料', '地代家賃', '貸倒金'];
  const PL_ALIAS = { '外注費': '外注工賃' };
  const KAMEI = '加盟金（繰延資産）', KAIGYO = '開業費';
  const KAMEI_YEARS = 5;

  function taxSettings(y) {
    try { return JSON.parse(setting('tax.' + y, '{}')) || {}; } catch (e) { return {}; }
  }
  function saveTaxSettings(y, patch) {
    const v = JSON.stringify({ ...taxSettings(y), ...patch });
    const key = 'tax.' + y;
    const r = state.data.settings.find((x) => x.key === key);
    if (r) r.value = v; else state.data.settings.push({ key, value: v });
    SaveQueue.push('saveSettings', { settings: [{ key, value: v }] });
  }
  const bizStartYear = () => { const ds = state.data.bizEntries.map((e) => e.date).sort(); return ds.length ? Number(ds[0].slice(0, 4)) : new Date().getFullYear(); };

  // 繰延資産の償却（その年の分）。加盟金：支出した月から5年で月割りの均等償却。開業費：任意償却（初期値は残り全額）
  function amortization(y) {
    const lines = [];
    state.data.bizEntries.filter((e) => e.kind === 'expense' && e.account === KAMEI && Number(e.date.slice(0, 4)) <= y).forEach((e) => {
      const start = Number(e.date.slice(0, 4)) * 12 + Number(e.date.slice(5, 7)) - 1;
      const total = KAMEI_YEARS * 12;
      const done = Math.max(0, Math.min(total, y * 12 - start));
      const now = Math.max(0, Math.min(total, (y + 1) * 12 - start)) - done;
      const before = done >= total ? e.amount : Math.floor((e.amount * done) / total);
      const upto = done + now >= total ? e.amount : Math.floor((e.amount * (done + now)) / total);
      lines.push({ entry: e, account: KAMEI, name: e.title || '加盟金', acquired: e.date.slice(0, 7), cost: e.amount, method: '均等償却', years: KAMEI_YEARS, rate: '0.200', months: now, amount: upto - before, rest: e.amount - upto });
    });
    const kTotal = state.data.bizEntries.filter((e) => e.kind === 'expense' && e.account === KAIGYO && Number(e.date.slice(0, 4)) <= y).reduce((s, e) => s + e.amount, 0);
    if (kTotal) {
      let used = 0;
      for (let yy = bizStartYear(); yy < y; yy++) used += kaigyoOf(yy, kTotal - used, yy);
      const rest = kTotal - used;
      const amt = kaigyoOf(y, rest, y);
      const first = state.data.bizEntries.filter((e) => e.account === KAIGYO).map((e) => e.date).sort()[0];
      lines.push({ account: KAIGYO, name: '開業費', acquired: first.slice(0, 7), cost: kTotal, method: '任意償却', years: '—', rate: '—', months: '—', amount: amt, rest: rest - amt, max: rest });
    }
    return lines;
  }
  function kaigyoOf(yy, rest) {
    const v = taxSettings(yy).kaigyohi;
    const n = v == null || v === '' ? rest : Number(v);
    return Math.max(0, Math.min(rest, Number.isFinite(n) ? n : rest));
  }

  // 仕訳を作る（年ごと）。按分した経費は事業分だけ。源泉徴収税額は仕訳なし（売上の総額が事業主貸に入っているため）
  function journalOf(y) {
    const J = [];
    const add = (date, dr, cr, amount, memo) => { if (amount) J.push({ date, dr, cr, amount, memo }); };
    const prev = String(y - 1);
    // 前年末の前受金・未払金を振り戻す
    const pts = taxSettings(y - 1);
    bizEntriesOf(prev + '-').forEach((e) => {
      if (e.kind === 'income' && (pts.maeuke || []).includes(e.id)) add(`${y}-01-01`, '前受金', e.account, e.amount, `前年に受け取った分を今年の売上に（${e.title || ''}${e.memo ? '・' + e.memo : ''}）`);
      if (e.kind === 'expense' && e.payment === 'unpaid' && !isWithheld(e)) add(`${y}-01-01`, '未払金', '事業主借', isDeferred(e) ? e.amount : bizShare(e), `前年末の未払金を個人のお金で支払い（${e.title || e.account}）`);
    });
    const ts = taxSettings(y);
    bizEntriesOf(y + '-').slice().sort((a, b) => a.date.localeCompare(b.date)).forEach((e) => {
      const memo = [e.title, e.student, e.memo].filter(Boolean).join('・');
      if (e.kind === 'income') add(e.date, (DEPOSITS[e.payment] || DEPOSITS.personal).contra, e.account, e.amount, memo);
      else if (isWithheld(e)) return;
      else add(e.date, e.account, (PAYMENTS[e.payment] || PAYMENTS.personal).contra, isDeferred(e) ? e.amount : bizShare(e), memo);
    });
    bizEntriesOf(y + '-').filter((e) => e.kind === 'income' && (ts.maeuke || []).includes(e.id)).forEach((e) => add(`${y}-12-31`, e.account, '前受金', e.amount, `来年分の月謝を前受金に（${e.title || ''}${e.memo ? '・' + e.memo : ''}）`));
    amortization(y).forEach((a) => add(`${y}-12-31`, '減価償却費', a.account, a.amount, `繰延資産の償却（${a.name}）`));
    return J;
  }

  // 貸借対照表の残高（借方をプラス）。前の年からの資産・負債を引き継ぐ
  function balancesAt(y) {
    const open = {};
    const real = ASSET_ACCS.concat(LIAB_ACCS).filter((a) => a !== '事業主貸' && a !== '事業主借');
    for (let yy = bizStartYear(); yy < y; yy++) journalOf(yy).forEach((j) => {
      if (real.includes(j.dr)) open[j.dr] = (open[j.dr] || 0) + j.amount;
      if (real.includes(j.cr)) open[j.cr] = (open[j.cr] || 0) - j.amount;
    });
    const end = { ...open };
    journalOf(y).forEach((j) => { end[j.dr] = (end[j.dr] || 0) + j.amount; end[j.cr] = (end[j.cr] || 0) - j.amount; });
    return { open, end };
  }

  function taxReport(y) {
    const J = journalOf(y);
    const sum = (acc) => J.reduce((s, j) => s + (j.dr === acc ? j.amount : 0) - (j.cr === acc ? j.amount : 0), 0);
    const sales = -sum('売上高'), misc = -sum('雑収入');
    const expAccs = [...new Set(J.flatMap((j) => [j.dr, j.cr]))].filter((a) => !ASSET_ACCS.includes(a) && !LIAB_ACCS.includes(a) && !REVENUE_ACCS.includes(a));
    const rows = Object.fromEntries(PL_ROWS.map((r) => [r, 0]));
    const blanks = {};
    let zatsuBase = 0;
    expAccs.forEach((a) => {
      const v = sum(a), k = PL_ALIAS[a] || a;
      if (k === '雑費') zatsuBase += v; else if (k in rows) rows[k] += v; else blanks[k] = (blanks[k] || 0) + v;
    });
    // 決算書の空欄の行は6つまで。入りきらない科目は雑費に含める
    const blankList = Object.entries(blanks).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
    const overflow = blankList.slice(6);
    const zatsu = zatsuBase + overflow.reduce((s, [, v]) => s + v, 0);
    const expense = Object.values(rows).reduce((s, v) => s + v, 0) + blankList.reduce((s, [, v]) => s + v, 0) + zatsuBase;
    const revenue = sales + misc;
    const before = revenue - expense;
    const blue = before > 0 ? Math.min(650000, before) : 0;
    const monthly = Array.from({ length: 12 }, (_, i) => {
      const m = `${y}-${String(i + 1).padStart(2, '0')}`;
      return J.filter((j) => j.date.startsWith(m)).reduce((s, j) => s + (j.cr === '売上高' ? j.amount : 0) - (j.dr === '売上高' ? j.amount : 0), 0);
    });
    const list = bizEntriesOf(y + '-');
    const rentList = list.filter((e) => e.kind === 'expense' && e.account === '地代家賃');
    const withheld = list.filter(isWithheld);
    const hqIncome = list.filter((e) => e.kind === 'income' && e.source === 'hq').reduce((s, e) => s + e.amount, 0);
    return {
      J, sales, misc, revenue, rows, blanks: blankList.slice(0, 6), overflow, zatsu, expense, before, blue, income: before - blue, monthly,
      rentTotal: rentList.reduce((s, e) => s + e.amount, 0), rentShare: rentList.reduce((s, e) => s + bizShare(e), 0),
      withheld: withheld.reduce((s, e) => s + e.amount, 0), hqIncome, amort: amortization(y), bs: balancesAt(y),
    };
  }

  function renderTax() {
    const root = $('#view-tax');
    destroyCharts();
    const years = bizYears();
    if (!years.length) { root.innerHTML = '<div class="card empty"><p>事業の帳簿にまだ記録がありません。</p><p><a class="btn" href="#biz">事業の帳簿へ</a></p></div>'; return; }
    // 1〜3月は前の年の申告をする時期なので、前の年を最初に表示
    const lastYear = String(new Date().getFullYear() - 1);
    if (!state.taxYear || !years.includes(state.taxYear)) state.taxYear = new Date().getMonth() < 3 && years.includes(lastYear) ? lastYear : years[years.length - 1];
    const y = state.taxYear, Y = Number(y);
    const R = taxReport(Y);
    const ts = taxSettings(Y);
    const c = (n) => `<button type="button" class="copy-btn" data-copy="${Math.round(n)}" aria-label="${Math.round(n)} をコピー">コピー</button>`;
    const ct = (t) => (t ? `<button type="button" class="copy-btn" data-copy="${esc(t)}">コピー</button>` : '');
    const line = (label, n, opt = {}) => `<tr class="${opt.cls || ''}"><td>${label}</td><td class="num">${yen(n)}</td><td class="copy-cell">${opt.nocopy ? '' : c(n)}</td></tr>`;
    const tline = (label, t) => `<tr><td>${label}</td><td>${esc(t || '（未入力）')}</td><td class="copy-cell">${ct(t)}</td></tr>`;
    const decIncome = bizEntriesOf(y + '-12').filter((e) => e.kind === 'income');
    const bsRow = (a, label) => `<tr><td>${label || a}</td><td class="num">${yen(Math.abs(R.bs.open[a] || 0))}</td><td class="copy-cell">${c(Math.abs(R.bs.open[a] || 0))}</td><td class="num">${yen(Math.abs(R.bs.end[a] || 0))}</td><td class="copy-cell">${c(Math.abs(R.bs.end[a] || 0))}</td></tr>`;
    const openAsset = ASSET_ACCS.reduce((s, a) => s + (R.bs.open[a] || 0), 0), openLiab = -LIAB_ACCS.reduce((s, a) => s + (R.bs.open[a] || 0), 0);
    const motoire = openAsset - openLiab;
    const endAsset = ASSET_ACCS.reduce((s, a) => s + (R.bs.end[a] || 0), 0), endLiab = -LIAB_ACCS.reduce((s, a) => s + (R.bs.end[a] || 0), 0);
    const balanced = Math.round(endAsset) === Math.round(endLiab + motoire + R.before);
    const shownAssets = ASSET_ACCS.filter((a) => a === '事業主貸' || R.bs.open[a] || R.bs.end[a]);
    const shownLiabs = LIAB_ACCS.filter((a) => a === '事業主借' || R.bs.open[a] || R.bs.end[a]);
    const kaigyo = R.amort.find((a) => a.account === KAIGYO);
    const accs = [...new Set(R.J.flatMap((j) => [j.dr, j.cr]))].sort((a, b) => order(a) - order(b));
    if (!state.ledgerAcc || !accs.includes(state.ledgerAcc)) state.ledgerAcc = accs[0];

    root.innerHTML = `
      <div class="toolbar">
        <h1>確定申告用の数字</h1>
        <label class="muted">年
          <select id="tax-year" style="width:auto;margin-left:6px">${years.slice().reverse().map((x) => `<option value="${x}" ${x === y ? 'selected' : ''}>${x}年分</option>`).join('')}</select>
        </label>
      </div>
      <p><a href="#biz" class="link-btn">← 事業の帳簿に戻る</a></p>
      <div class="notice">国税庁の「確定申告書等作成コーナー」で「青色申告決算書」を作るときに、上から順に入力してください。「コピー」で、カンマなしの数字をコピーできます。65万円の控除は e-Tax で提出したときだけ受けられます。</div>

      <div class="card">
        <h2>年末の確認</h2>
        <h3 class="sub-title">開業費をいくら今年の経費にするか（任意償却）</h3>
        ${kaigyo ? `<form id="kaigyo-form" class="inline-form">
          <p class="muted" style="margin-top:0">まだ経費にしていない開業費：${yen(kaigyo.max)}。好きな額を経費にでき、残りは来年以降に回せます。給与など、ほかの所得と相殺したいときは全額にします。</p>
          ${moneyField('kaigyohi', '今年経費にする額', kaigyo.amount)}
          <div class="form-actions"><button type="button" class="btn" id="kaigyo-all">全額にする</button><button type="submit" class="btn primary">決定</button></div>
        </form>` : '<p class="muted">開業費はありません。</p>'}
        <h3 class="sub-title">12月に受け取った「来年分」の売上</h3>
        <p class="muted" style="margin-top:0">12月中に受け取った1月分以降の月謝にチェックを入れると「前受金」になり、来年の売上になります。</p>
        ${decIncome.length ? `<div class="check-list">${decIncome.map((e) => `<label class="check-row"><input type="checkbox" data-maeuke="${e.id}" ${(ts.maeuke || []).includes(e.id) ? 'checked' : ''}> <span>${e.date.slice(5).replace('-', '/')}・${esc(e.title || '')}${e.student ? `（${esc(e.student)}）` : ''}${e.memo ? `<br><span class="muted">${esc(e.memo)}</span>` : ''}</span><strong class="num">${yen(e.amount)}</strong></label>`).join('')}</div>` : '<p class="muted">12月の売上はまだありません。</p>'}
        <p class="muted">12月分の経費を来年1月に払うもの（家賃など）は、「事業」→「＋ 経費」で日付を 12/31、支払い方法を「未払い（翌年に支払う）」にして入れてください。</p>
      </div>

      <div class="card">
        <h2>決算書 1ページ目：損益計算書</h2>
        <div class="table-scroll"><table class="tax-table">
          <tbody>
            ${line('売上（収入）金額（雑収入を含む）', R.revenue, { cls: 'strong' })}
            ${line('差引原価（仕入れはないので 0）', 0, { nocopy: true })}
            ${line('差引金額', R.revenue)}
            <tr class="group"><td colspan="3">経費</td></tr>
            ${PL_ROWS.filter((r) => R.rows[r]).map((r) => line(r, R.rows[r])).join('')}
            ${R.blanks.map(([k, v]) => `<tr><td>${esc(k)} <span class="muted">（空欄の行に科目名を書く）</span> ${ct(k)}</td><td class="num">${yen(v)}</td><td class="copy-cell">${c(v)}</td></tr>`).join('')}
            ${R.zatsu ? line('雑費' + (R.overflow.length ? `（${R.overflow.map(([k]) => esc(k)).join('・')} を含む）` : ''), R.zatsu) : ''}
            ${line('経費の計', R.expense, { cls: 'strong' })}
            ${line('差引金額', R.before)}
            ${line('青色申告特別控除前の所得金額', R.before, { cls: 'strong' })}
            ${line('青色申告特別控除額', R.blue)}
            ${line('所得金額', R.income, { cls: 'strong' })}
          </tbody>
        </table></div>
        <p class="muted">入力していない経費の行は 0（空欄）のままにします。${R.before < 0 ? '今年は赤字のため、青色申告特別控除は 0 円です。赤字は給与などほかの所得と自動で相殺されます。' : R.blue < 650000 ? '青色申告特別控除は、控除前の所得金額までしか引けません。' : ''}</p>
      </div>

      <div class="card">
        <h2>決算書 2ページ目</h2>
        <h3 class="sub-title">月別売上（収入）金額</h3>
        <div class="table-scroll"><table class="tax-table">
          <tbody>${R.monthly.map((v, i) => line(`${i + 1}月`, v)).join('')}
            ${R.misc ? line('雑収入', R.misc) : ''}
            ${line('計', R.sales + R.misc, { cls: 'strong' })}</tbody>
        </table></div>
        ${R.rentTotal ? `<h3 class="sub-title">地代家賃の内訳</h3>
        <form id="rent-form" class="inline-form">
          <label>支払先の住所<input type="text" name="address" value="${esc((ts.landlord || {}).address || '')}"></label>
          <label>支払先の氏名・名称<input type="text" name="name" value="${esc((ts.landlord || {}).name || '')}"></label>
          <label>賃借物件<input type="text" name="property" value="${esc((ts.landlord || {}).property || '教室')}"></label>
          <div class="form-actions"><button type="submit" class="btn">保存</button></div>
        </form>
        <div class="table-scroll"><table class="tax-table"><tbody>
          ${tline('支払先の住所', (ts.landlord || {}).address)}
          ${tline('支払先の氏名', (ts.landlord || {}).name)}
          ${tline('賃借物件', (ts.landlord || {}).property || '教室')}
          ${line('本年中の賃借料', R.rentTotal)}
          ${line('左の賃借料のうち必要経費算入額', R.rentShare)}
        </tbody></table></div>` : ''}
      </div>

      <div class="card">
        <h2>決算書 3ページ目：減価償却費の計算</h2>
        ${R.amort.length ? R.amort.map((a) => `
          <h3 class="sub-title">${esc(a.name)}（繰延資産）</h3>
          <div class="table-scroll"><table class="tax-table"><tbody>
            ${tline('減価償却資産の名称等', a.name)}
            ${tline('取得年月', `${a.acquired.slice(0, 4)}年${Number(a.acquired.slice(5))}月`)}
            ${line('取得価額（償却保証額）', a.cost)}
            ${line('償却の基礎になる金額', a.cost)}
            ${tline('償却方法', a.method)}
            ${a.method === '均等償却' ? `${tline('耐用年数', a.years + '年')}${tline('償却率', a.rate)}${tline('本年中の償却期間', `${a.months}/12`)}` : ''}
            ${line('本年分の普通償却費', a.amount)}
            ${line('本年分の償却費合計', a.amount)}
            ${tline('事業専用割合', '100%')}
            ${line('本年分の必要経費算入額', a.amount, { cls: 'strong' })}
            ${line('未償却残高（期末残高）', a.rest)}
          </tbody></table></div>`).join('') : '<p class="muted">償却するものはありません。</p>'}
        <p class="muted">繰延資産の償却費は、1ページ目の「減価償却費」に入っています。</p>
      </div>

      <div class="card">
        <h2>決算書 4ページ目：貸借対照表</h2>
        <p class="muted" style="margin-top:0">期首は「1月1日（その年に開業したときは開業日）」、期末は「12月31日」の金額です。</p>
        <div class="table-scroll"><table class="tax-table bs-table">
          <thead><tr><th>資産の部</th><th class="num">期首</th><th></th><th class="num">期末</th><th></th></tr></thead>
          <tbody>${shownAssets.map((a) => bsRow(a, a === KAMEI ? '加盟金（繰延資産）' : a === KAIGYO ? '開業費（繰延資産）' : a)).join('')}
            <tr class="strong"><td>合計</td><td class="num">${yen(openAsset)}</td><td></td><td class="num">${yen(endAsset)}</td><td></td></tr></tbody>
          <thead><tr><th>負債・資本の部</th><th class="num">期首</th><th></th><th class="num">期末</th><th></th></tr></thead>
          <tbody>${shownLiabs.map((a) => bsRow(a)).join('')}
            <tr><td>元入金</td><td class="num">${yen(motoire)}</td><td class="copy-cell">${c(motoire)}</td><td class="num">${yen(motoire)}</td><td class="copy-cell">${c(motoire)}</td></tr>
            <tr><td>青色申告特別控除前の所得金額</td><td class="num"></td><td></td><td class="num">${yen(R.before)}</td><td class="copy-cell">${c(R.before)}</td></tr>
            <tr class="strong"><td>合計</td><td class="num">${yen(openLiab + motoire)}</td><td></td><td class="num">${yen(endLiab + motoire + R.before)}</td><td></td></tr></tbody>
        </table></div>
        <p class="${balanced ? 'muted' : 'neg-text'}">${balanced ? '✓ 資産の合計と、負債・資本の合計が一致しています。' : '⚠ 合計が一致していません。入力を確認してください。'}</p>
      </div>

      <div class="card">
        <h2>確定申告書に書く数字</h2>
        <div class="table-scroll"><table class="tax-table"><tbody>
          ${line('第一表 収入金額等「事業（営業等）」', R.revenue)}
          ${line('第一表 所得金額等「事業（営業等）」', R.income)}
          ${line('第一表「源泉徴収税額」（事業の分。給与の分は源泉徴収票から別に入力）', R.withheld)}
        </tbody></table></div>
        ${R.withheld ? `<h3 class="sub-title">第二表「所得の内訳（所得税及び復興特別所得税の源泉徴収税額）」</h3>
        <form id="payer-form" class="inline-form">
          <label>種目<input type="text" name="kind" value="${esc((ts.payer || {}).kind || '授業委託料')}"></label>
          <label>支払者の名称<input type="text" name="name" value="${esc((ts.payer || {}).name || '')}"></label>
          <label>支払者の所在地<input type="text" name="address" value="${esc((ts.payer || {}).address || '')}"></label>
          <div class="form-actions"><button type="submit" class="btn">保存</button></div>
        </form>
        <div class="table-scroll"><table class="tax-table"><tbody>
          ${tline('所得の種類', '事業（営業等）')}
          ${tline('種目', (ts.payer || {}).kind || '授業委託料')}
          ${tline('支払者の名称', (ts.payer || {}).name)}
          ${tline('支払者の所在地', (ts.payer || {}).address)}
          ${line('収入金額（消費税込み）', R.hqIncome)}
          ${line('源泉徴収税額', R.withheld)}
        </tbody></table></div>` : ''}
      </div>

      <div class="card">
        <h2>仕訳帳 <span class="muted" style="font-weight:400;font-size:13px">${R.J.length}件</span></h2>
        <p class="muted" style="margin-top:0">65万円控除のために7年間保存する帳簿です。CSV で保存しておけます。</p>
        <div class="form-actions" style="justify-content:flex-start"><button type="button" class="btn" id="journal-csv">仕訳帳を CSV で保存</button><button type="button" class="btn" id="ledger-csv">総勘定元帳を CSV で保存</button></div>
        <details><summary>仕訳帳を見る</summary>
        <div class="table-scroll"><table class="journal-table">
          <thead><tr><th>日付</th><th>借方</th><th class="num">金額</th><th>貸方</th><th class="num">金額</th><th>摘要</th></tr></thead>
          <tbody>${R.J.map((j) => `<tr><td>${j.date.slice(5).replace('-', '/')}</td><td>${esc(j.dr)}</td><td class="num">${yen(j.amount)}</td><td>${esc(j.cr)}</td><td class="num">${yen(j.amount)}</td><td class="muted">${esc(j.memo)}</td></tr>`).join('')}</tbody>
        </table></div></details>
      </div>

      <div class="card">
        <h2>総勘定元帳
          <select id="ledger-acc" style="width:auto">${accs.map((a) => `<option ${a === state.ledgerAcc ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
        </h2>
        <div class="table-scroll">${ledgerTable(Y, state.ledgerAcc, R)}</div>
      </div>`;

    $('#tax-year').addEventListener('change', (e) => { state.taxYear = e.target.value; renderTax(); });
    $('#ledger-acc').addEventListener('change', (e) => { state.ledgerAcc = e.target.value; renderTax(); });
    root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copy)));
    root.querySelectorAll('[data-maeuke]').forEach((b) => b.addEventListener('change', () => {
      const ids = [...root.querySelectorAll('[data-maeuke]:checked')].map((x) => x.dataset.maeuke);
      saveTaxSettings(Y, { maeuke: ids }); renderTax();
    }));
    const kf = $('#kaigyo-form');
    if (kf) {
      kf.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = parseMoney(kf.kaigyohi.value);
        if (v == null || Number.isNaN(v) || v < 0) { toast('金額を数字で入力してください', true); return; }
        if (v > kaigyo.max) { toast(`まだ経費にしていない額（${yen(kaigyo.max)}）までです`, true); return; }
        saveTaxSettings(Y, { kaigyohi: v }); toast('保存しました'); renderTax();
      });
      $('#kaigyo-all').addEventListener('click', () => { saveTaxSettings(Y, { kaigyohi: null }); toast('全額にしました'); renderTax(); });
    }
    const textForm = (id, key) => { const f = $(id); if (f) f.addEventListener('submit', (e) => { e.preventDefault(); saveTaxSettings(Y, { [key]: Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()])) }); toast('保存しました'); renderTax(); }); };
    textForm('#rent-form', 'landlord');
    textForm('#payer-form', 'payer');
    $('#journal-csv').addEventListener('click', () => downloadCsv(`journal_${y}.csv`, [['日付', '借方科目', '借方金額', '貸方科目', '貸方金額', '摘要']].concat(R.J.map((j) => [j.date, j.dr, j.amount, j.cr, j.amount, j.memo]))));
    $('#ledger-csv').addEventListener('click', () => downloadCsv(`ledger_${y}.csv`, [['勘定科目', '日付', '相手科目', '摘要', '借方', '貸方', '残高']].concat(accs.flatMap((a) => ledgerRows(Y, a, R).map((r) => [a, r.date, r.other, r.memo, r.dr || '', r.cr || '', r.bal])))));
  }
  const order = (a) => { const all = ASSET_ACCS.concat(LIAB_ACCS, REVENUE_ACCS, PL_ROWS); const i = all.indexOf(PL_ALIAS[a] || a); return i < 0 ? 999 : i; };
  // 元帳の行。資産・費用は借方がプラス、負債・収益は貸方がプラス
  function ledgerRows(y, acc, R) {
    const debitSide = ASSET_ACCS.includes(acc) || !(LIAB_ACCS.includes(acc) || REVENUE_ACCS.includes(acc));
    const realOpen = acc === '事業主貸' || acc === '事業主借' ? 0 : (R.bs.open[acc] || 0);
    let bal = debitSide ? realOpen : -realOpen;
    const rows = realOpen ? [{ date: `${y}-01-01`, other: '', memo: '前期繰越', dr: 0, cr: 0, bal }] : [];
    R.J.filter((j) => j.dr === acc || j.cr === acc).forEach((j) => {
      const dr = j.dr === acc ? j.amount : 0, cr = j.cr === acc ? j.amount : 0;
      bal += debitSide ? dr - cr : cr - dr;
      rows.push({ date: j.date, other: j.dr === acc ? j.cr : j.dr, memo: j.memo, dr, cr, bal });
    });
    return rows;
  }
  function ledgerTable(y, acc, R) {
    const rows = ledgerRows(y, acc, R);
    return `<table class="journal-table">
      <thead><tr><th>日付</th><th>相手科目</th><th>摘要</th><th class="num">借方</th><th class="num">貸方</th><th class="num">残高</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${r.date.slice(5).replace('-', '/')}</td><td>${esc(r.other)}</td><td class="muted">${esc(r.memo)}</td><td class="num">${r.dr ? yen(r.dr) : ''}</td><td class="num">${r.cr ? yen(r.cr) : ''}</td><td class="num">${yen(r.bal)}</td></tr>`).join('')}</tbody>
    </table>`;
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); toast(`コピーしました：${t}`); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(`コピーしました：${t}`); } catch (e2) { toast('コピーできませんでした', true); }
      ta.remove();
    }
  }
  function downloadCsv(name, rows) {
    const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const csv = '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ===== 設定 =====
  // ===== 契約（銀行・カード・サブスク・チャージのつながり） =====
  const CONTRACT_TABS = [{ id: 'links', label: 'つながり' }, { id: 'cards', label: 'カード' }, { id: 'subs', label: '固定費<wbr>（サブスク）' }, { id: 'banks', label: '口座' }];
  const CARD_KINDS = { credit: { label: 'クレジットカード', icon: '💳' }, debit: { label: 'デビットカード', icon: '💳' }, prepaid: { label: 'プリペイドカード', icon: '👛' }, emoney: { label: '電子マネー・スマホ決済', icon: '📱' } };
  const cardKind = (c) => CARD_KINDS[c.kind] || CARD_KINDS.credit;
  const refreshView = () => (location.hash.startsWith('#contracts') ? renderContracts() : renderSettings());
  const toHalf = (v) => String(v ?? '').normalize('NFKC').trim();
  const toDay = (v) => toHalf(v).replace(/日$/, '');
  const dayLabel = (d) => (Number(d) === 31 ? '月末' : `${Number(d)}日`);

  // カード番号の全桁らしい数字（14〜16桁で、カード番号の検算に合うもの）
  function hasCardNo(text) {
    return (toHalf(text).match(/\d(?:[ -]?\d){13,15}/g) || []).some((h) => {
      const d = h.replace(/\D/g, '').split('').reverse().map(Number);
      return d.reduce((t, n, i) => { const x = i % 2 ? n * 2 : n; return t + (x > 9 ? x - 9 : x); }, 0) % 10 === 0;
    });
  }
  function textOk(day, texts) {
    if (day && !(/^\d{1,2}$/.test(day) && Number(day) >= 1 && Number(day) <= 31)) { toast('引き落とし日・支払日は 1〜31 の数字だけで入力してください', true); return false; }
    if (texts.some(hasCardNo)) { toast('カード番号の全桁は保存できません。下4桁だけにしてください', true); return false; }
    return true;
  }

  // GAS が古いままだと新しい欄は黙って捨てられるので、入力があれば止める
  function gasReady(values) {
    if (!state.data.gasOld || !values.some(Boolean)) return true;
    toast('新しい欄を保存するには、先に GAS の更新が必要です', true);
    return false;
  }

  // 支払い元（card:ID / account:ID）から相手を探す。削除済みなら null
  function payer(key) {
    const [kind, id] = String(key || '').split(':');
    const x = kind === 'card' ? state.data.cards.find((c) => c.id === id) : kind === 'account' ? state.data.accounts.find((a) => a.id === id) : null;
    return x ? { kind, id, name: x.name } : null;
  }
  const bankOf = (c) => state.data.accounts.find((a) => a.id === c.accountId) || null;
  function payOptions(selected) {
    const opt = (key, x) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${esc(x.name)}</option>`;
    const keep = (key, x) => x.active || key === selected;
    const cards = state.data.cards.filter((c) => keep('card:' + c.id, c)).map((c) => opt('card:' + c.id, c)).join('');
    const accs = state.data.accounts.filter((a) => ['bank', 'emoney'].includes(a.type) && keep('account:' + a.id, a)).map((a) => opt('account:' + a.id, a)).join('');
    return `<option value="">（未設定）</option>${cards ? `<optgroup label="カード・電子マネー">${cards}</optgroup>` : ''}${accs ? `<optgroup label="口座">${accs}</optgroup>` : ''}`;
  }
  const chargeToCard = (g) => state.data.cards.find((c) => c.id === g.toId);
  const chargeTo = (g) => (chargeToCard(g) || { name: g.toName }).name;
  const gain = (g) => [g.point, g.reward].filter(Boolean).join(' ') || 'ポイントの記録なし';

  const perYear = (r) => ((r.amount || 0) * 12) / Math.max(1, Number(r.cycle) || 1);
  const perMonth = (list) => list.reduce((t, r) => t + perYear(r), 0) / 12;
  const cycleLabel = (r) => (Number(r.cycle) === 12 ? '年1回' : Number(r.cycle) > 1 ? `${r.cycle}か月ごと` : '毎月');
  // 次の支払日（日が未入力なら「◯月」まで。毎月払いで日が無ければ空）
  function nextPay(r) {
    const day = Number(r.payDay) || 0;
    if (!day && !(Number(r.cycle) > 1 && r.startMonth)) return '';
    const today = new Date().getDate();
    for (let k = 0; k <= 12; k++) {
      const m = addMonths(thisMonth(), k);
      if (!recurringApplies(r, m)) continue;
      const [y, mo] = m.split('-').map(Number);
      if (!day) return `次回 ${y}年${mo}月`;
      const d = Math.min(day, new Date(y, mo, 0).getDate());
      if (k === 0 && d < today) continue;
      return `次回 ${y}/${mo}/${d}`;
    }
    return '';
  }

  function renderContracts() {
    const root = $('#view-contracts');
    const tab = state.contractTab;
    const subs = state.data.recurring.filter((r) => r.active);
    const fees = state.data.cards.filter((c) => c.active).reduce((t, c) => t + (c.annualFee || 0), 0);
    const body = { links: linksTab, cards: cardsTab, subs: subsTab, banks: banksTab }[tab]();
    root.innerHTML = `
      <h1 class="page-title">固定費</h1>
      ${state.data.gasOld ? '<div class="notice">⚠ この画面を使うには、GAS（Apps Script）のプログラムの更新が必要です。更新するまでは入力しても保存されません。</div>' : ''}
      <div class="mini-stats card">
        <div><small>固定費（月平均）</small><b>${yen(perMonth(subs))}</b></div>
        <div><small>固定費（年間）</small><b>${yen(perMonth(subs) * 12)}</b></div>
        <div><small>カード年会費（年間）</small><b>${yen(fees)}</b></div>
      </div>
      <nav class="ct-tabs" aria-label="固定費の表示">${CONTRACT_TABS.map((t) => `<a href="#contracts/${t.id}" class="${t.id === tab ? 'on' : ''}" ${t.id === tab ? 'aria-current="page"' : ''}>${t.label}</a>`).join('')}</nav>
      ${body}`;
    const byId = (list, id) => list.find((x) => x.id === id);
    const act = {
      card: (id) => editCard(byId(state.data.cards, id)), sub: (id) => editRecurring(byId(state.data.recurring, id)),
      acc: (id) => editAccount(byId(state.data.accounts, id)), charge: (id) => editCharge(byId(state.data.charges, id)),
      newcard: () => editCard(null), newsub: () => editRecurring(null), newacc: () => editAccount(null), newcharge: (key) => editCharge(null, key),
      show: (id, b) => { const el = root.querySelector(`[data-no="${id}"]`); const hide = el.dataset.open === '1'; el.dataset.open = hide ? '' : '1'; el.textContent = hide ? maskNo(byId(state.data.accounts, id).accountNo) : byId(state.data.accounts, id).accountNo; b.textContent = hide ? '表示' : '隠す'; },
      copy: (id) => copyText(byId(state.data.accounts, id).accountNo),
    };
    root.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
      const [k, ...rest] = b.dataset.act.split('/');
      if (state.data.gasOld && !['show', 'copy'].includes(k)) { toast('先に GAS の更新が必要です', true); return; }
      act[k](rest.join('/'), b);
    }));
  }
  const maskNo = (no) => '•'.repeat(Math.max(0, no.length - 3)) + (no.length > 3 ? no.slice(-3) : '•••');
  const node = (cls, act, icon, name, sub, amt) => `<button type="button" class="ct-node ${cls}" data-act="${act}"><span aria-hidden="true">${icon}</span><span class="grow">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${amt ? `<span class="amt">${amt}</span>` : ''}</button>`;

  const subNode = (r) => node('leaf', 'sub/' + r.id, '🔁', r.name, [cycleLabel(r), nextPay(r)].filter(Boolean).join('・'), yen(r.amount));
  const chargeNode = (g) => node('leaf', 'charge/' + g.id, '⚡', `${chargeTo(g)} へチャージ`, [gain(g), g.note].filter(Boolean).join('・'));
  const subsBy = (key) => state.data.recurring.filter((r) => r.active && r.payFrom === key);
  const chargesBy = (key) => state.data.charges.filter((g) => g.fromKey === key);
  function cardNode(c) {
    const key = 'card:' + c.id, list = subsBy(key);
    const from = state.data.charges.filter((g) => g.toId === c.id && payer(g.fromKey));
    const inner = from.map((g) => node('leaf', 'charge/' + g.id, '⚡', `${payer(g.fromKey).name} からチャージ`, [gain(g), g.note].filter(Boolean).join('・'))).join('') + list.map(subNode).join('') + chargesBy(key).map(chargeNode).join('');
    return node('mid', 'card/' + c.id, cardKind(c).icon, c.name, [c.payDay && c.accountId ? `引き落とし ${dayLabel(c.payDay)}` : '', c.reward, c.note].filter(Boolean).join('・'), list.length ? `月 ${yen(perMonth(list))}` : '')
      + (inner ? `<div class="ct-branch">${inner}</div>` : '');
  }

  function linksTab() {
    const cards = state.data.cards.filter((c) => c.active);
    const blocks = state.data.accounts.map((a) => {
      const key = 'account:' + a.id;
      const cs = cards.filter((c) => c.accountId === a.id), direct = subsBy(key), ch = chargesBy(key);
      if (!cs.length && !direct.length && !ch.length) return '';
      const all = direct.concat(...cs.map((c) => subsBy('card:' + c.id)));
      return `<div class="card">${node('top', 'acc/' + a.id, '🏦', a.name, '', all.length ? `月 ${yen(perMonth(all))}` : '')}
        <div class="ct-branch">${cs.map(cardNode).join('')}${direct.map(subNode).join('')}${ch.map(chargeNode).join('')}</div></div>`;
    }).join('');
    const loose = cards.filter((c) => !bankOf(c));
    const charged = loose.filter((c) => ['prepaid', 'emoney'].includes(c.kind)), unset = loose.filter((c) => !charged.includes(c));
    const activeKeys = new Set(cards.map((c) => 'card:' + c.id));
    const noPay = state.data.recurring.filter((r) => { const p = payer(r.payFrom); return r.active && (!p || (p.kind === 'card' && !activeKeys.has(r.payFrom))); });
    const group = (title, html, note) => (html ? `<div class="card"><h2>${title}</h2>${note ? `<p class="muted" style="margin:0 0 8px">${note}</p>` : ''}${html}</div>` : '');
    const html = blocks
      + group('チャージして使うもの', charged.map(cardNode).join(''))
      + group('引き落とし銀行が未設定のカード', unset.map(cardNode).join(''), 'タップして銀行を選ぶと、上につながって表示されます。')
      + group('支払い方法が未設定、または使っていないカードの固定費', noPay.map(subNode).join(''), 'タップしてカードか口座を選んでください。');
    return `${html || '<div class="card empty"><p>まだ登録がありません。「カード」から登録してください。</p></div>'}
      <p class="muted">銀行 → カード → 固定費（サブスク）・チャージ先 の順に並んでいます。金額は登録した固定費の月平均で、普段の買い物、カードの年会費、プリペイドで払っている分は含みません。</p>`;
  }

  function cardsTab() {
    const soon = (c) => { if (!c.expiryMonth) return ''; const k = monthDiff(thisMonth(), c.expiryMonth); return k < 0 ? ' <span class="badge critical">期限切れ</span>' : k <= 3 ? ' <span class="badge warning">⚠ 期限が近い</span>' : ''; };
    const rows = state.data.cards.map((c) => {
      const bank = bankOf(c), key = 'card:' + c.id;
      const from = state.data.charges.filter((g) => g.toId === c.id && payer(g.fromKey));
      const line = (k, v) => (v ? `<tr><td class="muted">${k}</td><td>${v}</td></tr>` : '');
      return `<div class="card ${c.active ? '' : 'inactive'}">
        <h2><span>${cardKind(c).icon} ${esc(c.name)}${c.active ? '' : ' <span class="badge neutral">使っていない</span>'}${soon(c)}</span><button type="button" class="btn small" data-act="card/${c.id}">編集</button></h2>
        <table><tbody>
          ${line('種類', cardKind(c).label)}
          ${line('引き落とし銀行', bank ? `${esc(bank.name)}${c.payDay ? `（${dayLabel(c.payDay)}）` : ''}` : ['credit', 'debit'].includes(c.kind) ? '未設定' : '')}
          ${line('貯まるポイント', esc(c.reward))}
          ${line('下4桁・期限', [c.last4 && '•••• ' + esc(c.last4), c.expiryMonth && monthLabel(c.expiryMonth)].filter(Boolean).join('／'))}
          ${line('年会費', c.annualFee ? yen(c.annualFee) : '')}
          ${line('紛失時の電話', c.lostPhone ? `<a href="tel:${esc(toHalf(c.lostPhone).replace(/[^\d+]/g, ''))}">${esc(c.lostPhone)}</a>` : '')}
          ${line('登録メール', esc(c.email))}
          ${line('メモ', esc(c.note))}
        </tbody></table>
        ${from.length ? `<h3>チャージ元</h3>${from.map((g) => node('leaf', 'charge/' + g.id, '⚡', payer(g.fromKey).name, [gain(g), g.note].filter(Boolean).join('・'))).join('')}` : ''}
        <h3>チャージ先と貯まるポイント</h3>${chargesBy(key).map((g) => node('leaf', 'charge/' + g.id, '⚡', chargeTo(g), [gain(g), g.note].filter(Boolean).join('・'))).join('')}
        <button type="button" class="btn small" data-act="newcharge/${key}">＋ チャージ先を追加</button>
      </div>`;
    }).join('');
    return `<div class="sec-actions"><button class="btn primary" data-act="newcard">＋ カードを追加</button></div>${rows || '<div class="card empty"><p>カードがまだありません。</p></div>'}`;
  }

  function subsTab() {
    const rows = state.data.recurring.map((r) => {
      const p = payer(r.payFrom);
      return `<div class="list-row ${r.active ? '' : 'inactive'}"><div class="grow"><strong>${esc(r.name)}</strong>${r.active ? '' : ' <span class="badge neutral">停止中</span>'}<br>
        <span class="muted">${[`${yen(r.amount)}・${cycleLabel(r)}`, nextPay(r), p ? esc(p.name) : '支払い方法が未設定', esc(r.email), esc(r.note)].filter(Boolean).join('<br>')}</span></div>
        <button type="button" class="btn small" data-act="sub/${r.id}">編集</button></div>`;
    }).join('');
    return `<div class="sec-actions"><button class="btn primary" data-act="newsub">＋ 固定費を追加</button></div>
      <div class="card">${rows || '<p class="muted">まだありません。</p>'}</div>
      <p class="muted">「設定」の「毎月決まって出ていくもの」と同じ一覧です。どちらで直しても両方に反映されます。</p>`;
  }

  function banksTab() {
    const rows = state.data.accounts.filter((a) => a.type === 'bank' || a.accountNo).map((a) => `
      <div class="list-row ${a.active ? '' : 'inactive'}"><div class="grow"><strong>${esc(a.name)}</strong><br>
        <span class="muted">${[a.branchName, a.branchNo && `支店番号 ${a.branchNo}`, a.accountKind].filter(Boolean).map(esc).join('・') || '支店の記録なし'}</span>
        ${a.accountNo ? `<div class="ct-acc"><span data-no="${a.id}">${esc(maskNo(a.accountNo))}</span><button type="button" class="btn small" data-act="show/${a.id}">表示</button><button type="button" class="btn small" data-act="copy/${a.id}">コピー</button></div>` : ''}</div>
        <button type="button" class="btn small" data-act="acc/${a.id}">編集</button></div>`).join('');
    return `<div class="sec-actions"><button class="btn primary" data-act="newacc">＋ 口座を追加</button></div>
      <div class="card">${rows || '<p class="muted">銀行の口座がまだありません。</p>'}</div>
      <p class="muted">「設定」の「口座」と同じ一覧です。口座番号は普段は隠しています。</p>`;
  }

  function editCard(c) {
    const isNew = !c;
    c = c || { name: '', kind: 'credit', accountId: '', payDay: '', annualFee: null, reward: '', last4: '', expiryMonth: '', lostPhone: '', email: '', note: '', active: true };
    const banks = state.data.accounts.filter((a) => a.type === 'bank' && (a.active || a.id === c.accountId));
    // 欄の名前や説明が「カード番号」「有効期限」だと、Chrome が支払い用のカード自動入力を出してしまうので避けている
    openDialog(`
      <h2>${isNew ? 'カードを追加' : 'カードを編集'}</h2>
      <div class="form-grid">
        <label>名前（例：エポス、楽天）<input type="text" name="title" required autocomplete="off" value="${esc(c.name)}"></label>
        <label>種類<select name="kind">${Object.entries(CARD_KINDS).map(([k, v]) => `<option value="${k}" ${k === c.kind ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label>引き落とし銀行（プリペイドなどは未設定でOK）<select name="accountId"><option value="">（未設定）</option>${banks.map((a) => `<option value="${a.id}" ${a.id === c.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <label>引き落とし日（1〜31、任意。31は月末）<input type="text" inputmode="numeric" maxlength="2" name="payDay" value="${esc(c.payDay)}"></label>
        <label>貯まるポイント（例：楽天ポイント 1%）<input type="text" autocomplete="off" name="reward" value="${esc(c.reward)}"></label>
        <label>番号の下4桁だけ（任意）<input type="text" inputmode="numeric" maxlength="4" autocomplete="off" name="tail" value="${esc(c.last4)}"></label>
        <label>いつまで使えるか（任意）<input type="month" autocomplete="off" name="until" value="${esc(c.expiryMonth)}"></label>
        <label>年会費（円・任意）<input type="text" inputmode="numeric" class="money" name="annualFee" value="${c.annualFee != null ? num(c.annualFee) : ''}"></label>
        <label>紛失時の電話番号（任意）<input type="text" inputmode="tel" autocomplete="off" name="lostPhone" value="${esc(c.lostPhone)}"></label>
        <label>登録メール（任意）<input type="text" inputmode="email" autocomplete="off" name="email" value="${esc(c.email)}"></label>
        <label>メモ（任意）<input type="text" name="note" value="${esc(c.note)}"></label>
        <label class="check"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}> 使っている</label>
      </div>
      <p class="muted">カード番号の全桁、暗証番号、セキュリティコードは書かないでください。</p>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const t = (k) => String(fd.get(k) ?? '').trim();
      const annualFee = parseMoney(fd.get('annualFee'));
      if (Number.isNaN(annualFee)) { toast('年会費は数字で入力してください', true); return false; }
      const item = {
        id: c.id || newId(), name: t('title'), kind: t('kind'), accountId: t('accountId'), payDay: toDay(t('payDay')), annualFee, reward: t('reward'),
        last4: toHalf(t('tail')), expiryMonth: t('until'), lostPhone: t('lostPhone'), email: t('email'), note: t('note'),
        active: fd.get('active') === 'on', sortOrder: c.sortOrder || nextSort(state.data.cards),
      };
      if (!item.name) { toast('カードの名前を入力してください', true); return false; }
      if (item.last4 && !/^\d{4}$/.test(item.last4)) { toast('「番号の下4桁」は数字4つで入力してください', true); return false; }
      if (!textOk(item.payDay, [item.name, item.reward, item.lostPhone, item.email, item.note])) return false;
      const ok = await run('saveCards', { cards: [item] }, '保存中…', '保存しました');
      if (ok) refreshView();
      return ok;
    }, async () => {
      if (!confirm(`「${c.name}」と、このカードからのチャージの記録を削除します。\nこのカードで払っている固定費（サブスク）は残り、支払い方法が未設定になります。\n\n削除してよろしいですか？`)) return false;
      const ok = await run('deleteCard', { id: c.id }, '削除中…', '削除しました');
      if (ok) refreshView();
      return ok;
    });
  }

  function editCharge(g, fromKey) {
    const isNew = !g;
    g = g || { fromKey: fromKey || '', toId: '', toName: '', point: '', reward: '', note: '' };
    const names = state.data.cards.filter((c) => c.active && ['prepaid', 'emoney'].includes(c.kind)).map((c) => c.name);
    openDialog(`
      <h2>${isNew ? 'チャージ先を追加' : 'チャージの記録を編集'}</h2>
      <div class="form-grid">
        <label>チャージ元<select name="fromKey">${payOptions(g.fromKey)}</select></label>
        <label>チャージ先（一覧から選ぶか、名前を入力）<input type="text" name="toName" list="charge-to" required autocomplete="off" value="${esc(g.toName && chargeTo(g))}"></label>
        <label>貯まるポイント（例：楽天ポイント。付かないなら「なし」）<input type="text" name="point" list="charge-point" autocomplete="off" value="${esc(g.point)}"></label>
        <label>どれだけ貯まるか（例：0.5%、200円で1ポイント）<input type="text" name="reward" autocomplete="off" value="${esc(g.reward)}"></label>
        <label>メモ（例：月5万円まで）<input type="text" name="note" value="${esc(g.note)}"></label>
      </div>
      <datalist id="charge-to">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <datalist id="charge-point">${state.data.points.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const t = (k) => String(fd.get(k) ?? '').trim();
      const toName = t('toName');
      const same = state.data.cards.find((c) => c.id === g.toId && c.name === toName) || state.data.cards.find((c) => c.name === toName);
      const item = { id: g.id || newId(), fromKey: t('fromKey'), toId: same ? same.id : '', toName, point: t('point'), reward: t('reward'), note: t('note'), sortOrder: g.sortOrder || nextSort(state.data.charges) };
      if (!item.fromKey) { toast('チャージ元を選んでください', true); return false; }
      if (!toName) { toast('チャージ先を入力してください', true); return false; }
      if (same && item.fromKey === 'card:' + same.id) { toast('チャージ元とチャージ先が同じです', true); return false; }
      if (!textOk('', [toName, item.point, item.reward, item.note])) return false;
      const ok = await run('saveCharges', { charges: [item] }, '保存中…', '保存しました');
      if (ok) refreshView();
      return ok;
    }, async () => {
      if (!confirm('このチャージの記録を削除します。よろしいですか？')) return false;
      const ok = await run('deleteCharge', { id: g.id }, '削除中…', '削除しました');
      if (ok) refreshView();
      return ok;
    });
  }

  function renderSettings() {
    const root = $('#view-settings');
    const accRows = state.data.accounts.map((a, i, arr) => `
      <div class="list-row ${a.active ? '' : 'inactive'}">
        <div class="grow"><strong>${esc(a.name)}</strong> ${a.active ? '' : '<span class="badge neutral">非表示</span>'}<br>
          <span class="muted">${esc(TYPE[a.type] ? TYPE[a.type].label : a.type)}${a.institution ? '・' + esc(a.institution) : ''}</span></div>
        <button class="icon-btn" title="上へ" aria-label="${esc(a.name)}を上へ" data-move="accounts:${i}:-1" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" title="下へ" aria-label="${esc(a.name)}を下へ" data-move="accounts:${i}:1" ${i === arr.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn small" data-edit-account="${a.id}">編集</button>
      </div>`).join('');
    const ptRows = state.data.points.map((p, i, arr) => `
      <div class="list-row ${p.active ? '' : 'inactive'}">
        <div class="grow"><strong>${esc(p.name)}</strong> ${p.active ? '' : '<span class="badge neutral">非表示</span>'}<br>
          <span class="muted">${POINT_KINDS[p.kind]}・${p.includeInTotal ? `1${p.kind === 'mile' ? 'マイル' : 'pt'}＝${p.rate}円で総資産に含める` : '総資産に含めない'}</span></div>
        <button class="icon-btn" title="上へ" aria-label="${esc(p.name)}を上へ" data-move="points:${i}:-1" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" title="下へ" aria-label="${esc(p.name)}を下へ" data-move="points:${i}:1" ${i === arr.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn small" data-edit-point="${p.id}">編集</button>
      </div>`).join('');

    const SECTIONS = [
      { id: 'accounts', group: '家計・資産', icon: '🏦', color: 'var(--s1)', label: '口座', sub: `${state.data.accounts.length}件`, body: `
        <div class="sec-actions"><button class="btn primary" id="add-account">＋ 口座を追加</button></div>
        <div class="card">${accRows || '<p class="muted">口座がまだありません。</p>'}</div>
        <p class="muted">使わなくなった口座は「非表示」にすると、過去のデータを残したまま入力画面から消せます。</p>` },
      { id: 'points', group: '家計・資産', icon: '🎁', color: 'var(--s4)', label: 'ポイント・マイル', sub: `${state.data.points.length}件`, body: `
        <div class="sec-actions"><button class="btn primary" id="add-point">＋ ポイントを追加</button></div>
        <div class="card">${ptRows || '<p class="muted">ポイントがまだありません。</p>'}</div>` },
      { id: 'categories', group: '家計・資産', icon: '🗂', color: 'var(--s3)', label: '収支の科目', sub: `${state.data.categories.length}件`, body: `
        <div class="sec-actions"><button class="btn primary" id="add-category">＋ 科目を追加</button></div>
        ${PL_SECTIONS.map((sec) => {
          const list = state.data.categories.filter((c) => c.section === sec.id);
          return `<div class="card"><h2>${sec.label}</h2>${list.map((c) => listRow('categories', c, `${c.budget != null ? '毎月の予算 ' + yen(c.budget) : '予算なし'}${c.link === 'biz' ? '・事業の利益を自動で入れる' : ''}`, 'data-edit-category')).join('') || '<p class="muted">なし</p>'}</div>`;
        }).join('')}` },
      { id: 'recurring', group: '家計・資産', icon: '🔁', color: 'var(--s5)', label: '毎月決まって出ていくもの', sub: `${state.data.recurring.length}件`, body: `
        <p class="muted" style="margin:0">収支を入力するとき、ここの合計が科目ごとの「下書き」になります。</p>
        <div class="sec-actions"><button class="btn primary" id="add-recurring">＋ 追加</button></div>
        <div class="card">${state.data.recurring.map((r) => listRow('recurring', r, `${yen(r.amount)}・${Number(r.cycle) > 1 ? `${r.cycle}か月ごと` : '毎月'}・${esc(catById(r.categoryId) ? catById(r.categoryId).name : '科目なし')}`, 'data-edit-recurring')).join('') || '<p class="muted">まだありません。</p>'}</div>` },
      { id: 'presets', group: '事業', icon: '▤', color: 'var(--s2)', label: '事業：よく使う内容', sub: `${state.data.bizPresets.length}件`, body: `
        <p class="muted" style="margin:0">経費を入力するとき、ここから選ぶと勘定科目と按分の割合が自動で入ります。</p>
        <div class="sec-actions"><button class="btn primary" id="add-preset">＋ 追加</button></div>
        <div class="card">${state.data.bizPresets.map((p) => listRow('bizPresets', p, `${p.kind === 'income' ? '売上・' : ''}${esc(p.account)}・事業で使う割合 ${p.ratio}%`, 'data-edit-preset')).join('') || '<p class="muted">まだありません。</p>'}</div>
        <div class="card">
          <h2>月謝の入金先</h2>
          <form id="income-account-form" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input type="text" name="v" value="${esc(setting('incomeAccountName', ''))}" placeholder="例：SBI新生銀行" style="max-width:260px">
            <span class="muted">（個人の口座）</span>
            <button class="btn small">保存</button>
          </form>
        </div>` },
      { id: 'account', group: 'その他', icon: '👤', color: '#8e8e93', label: 'アカウント', sub: DEMO ? 'デモモード' : '暗証番号・ログアウト', body: `
        <div class="card">
        ${DEMO
          ? `<p class="muted">デモモードで動いています。本番の設定（config.js）をすると、Google ログインとスプレッドシート保存に切り替わります。</p>
             <button class="btn danger" id="reset-demo">デモデータを最初の状態に戻す</button>`
          : `<p class="muted">ログイン中：${esc(Auth.email())}</p>
             <div style="display:flex;gap:8px;flex-wrap:wrap">
               <button class="btn" id="change-pin">暗証番号を変更</button>
               <button class="btn" id="logout">ログアウト</button>
             </div>
             <p class="muted" style="margin-top:10px">ログアウトすると、次回はアカウントの選択からやり直しになります。</p>`}
        </div>` },
    ];
    const sec = SECTIONS.find((x) => x.id === state.settingsSection);
    if (sec) {
      root.innerHTML = `
        <a class="back-link" href="#settings">‹ 設定</a>
        <h1 class="page-title">${sec.label}</h1>
        ${sec.body}`;
    } else {
      const groups = [...new Set(SECTIONS.map((x) => x.group))];
      root.innerHTML = `
        <h1 class="page-title">設定</h1>
        ${groups.map((g) => `
          <div class="group-label">${g}</div>
          <div class="ios-group">${SECTIONS.filter((x) => x.group === g).map((x) => `
            <a class="ios-row" href="#settings/${x.id}">
              <span class="ios-ic" style="background:${x.color}" aria-hidden="true">${x.icon}</span>
              <span class="ios-label">${x.label}</span>
              <span class="ios-sub">${esc(x.sub)}</span>
              <span class="ios-chev" aria-hidden="true">›</span>
            </a>`).join('')}</div>`).join('')}`;
      return;
    }
    const on = (sel, fn, ev = 'click') => { const el = $(sel); if (el) el.addEventListener(ev, fn); };

    on('#add-account', () => editAccount(null));
    on('#add-point', () => editPoint(null));
    root.querySelectorAll('[data-edit-account]').forEach((b) => b.addEventListener('click', () => editAccount(state.data.accounts.find((a) => a.id === b.dataset.editAccount))));
    root.querySelectorAll('[data-edit-point]').forEach((b) => b.addEventListener('click', () => editPoint(state.data.points.find((p) => p.id === b.dataset.editPoint))));
    root.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => move(...b.dataset.move.split(':'))));
    on('#add-category', () => editCategory(null));
    on('#add-recurring', () => editRecurring(null));
    on('#add-preset', () => editPreset(null));
    root.querySelectorAll('[data-edit-category]').forEach((b) => b.addEventListener('click', () => editCategory(catById(b.dataset.editCategory))));
    root.querySelectorAll('[data-edit-recurring]').forEach((b) => b.addEventListener('click', () => editRecurring(state.data.recurring.find((x) => x.id === b.dataset.editRecurring))));
    root.querySelectorAll('[data-edit-preset]').forEach((b) => b.addEventListener('click', () => editPreset(state.data.bizPresets.find((x) => x.id === b.dataset.editPreset))));
    on('#income-account-form', async (e) => {
      e.preventDefault();
      const ok = await run('saveSettings', { settings: [{ key: 'incomeAccountName', value: e.target.v.value }] }, '保存中…', '保存しました');
      if (ok) renderSettings();
    }, 'submit');
    if (DEMO) {
      on('#reset-demo', async () => {
        if (!confirm('デモデータを最初の状態に戻します。よろしいですか？')) return;
        Demo.reset();
        await run('getAll', {}, '読み込み中…', 'デモデータを戻しました');
        renderSettings();
      });
    } else {
      on('#logout', logout);
      on('#change-pin', changePin);
    }
  }

  const SAVE_ACTIONS = { accounts: 'saveAccounts', points: 'savePoints', categories: 'saveCategories', recurring: 'saveRecurring', bizPresets: 'saveBizPresets' };

  // 設定の一覧の1行（並び替えボタンつき）。科目は同じ区分の中だけで並び替える
  function listRow(kind, x, sub, editAttr) {
    const peers = kind === 'categories' ? state.data.categories.filter((c) => c.section === x.section) : state.data[kind];
    const i = peers.indexOf(x);
    return `<div class="list-row ${x.active ? '' : 'inactive'}">
      <div class="grow"><strong>${esc(x.name)}</strong> ${x.active ? '' : '<span class="badge neutral">非表示</span>'}<br><span class="muted">${sub}</span></div>
      <button class="icon-btn" title="上へ" aria-label="${esc(x.name)}を上へ" data-move="${kind}:${x.id}:-1" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="icon-btn" title="下へ" aria-label="${esc(x.name)}を下へ" data-move="${kind}:${x.id}:1" ${i === peers.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="btn small" ${editAttr}="${x.id}">編集</button>
    </div>`;
  }

  async function move(kind, key, dir) {
    const all = state.data[kind];
    const byId = all.find((x) => x.id === key);
    const idx = byId ? null : Number(key);
    const cur = byId || all[idx];
    const list = kind === 'categories' ? all.filter((c) => c.section === cur.section) : all.slice();
    const i = list.indexOf(cur), j = i + Number(dir);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const base = kind === 'categories' ? PL_SECTIONS.findIndex((x) => x.id === cur.section) * 100 : 0;
    const items = list.map((x, k) => ({ ...x, sortOrder: base + k + 1 }));
    const ok = await run(SAVE_ACTIONS[kind], { [kind]: items }, '保存中…');
    if (ok) renderSettings();
  }

  const nextSort = (list) => Math.max(0, ...list.map((x) => x.sortOrder || 0)) + 1;

  function editCategory(c) {
    const isNew = !c;
    c = c || { name: '', section: 'variable', budget: null, active: true, link: '' };
    openDialog(`
      <h2>${isNew ? '収支の科目を追加' : '収支の科目を編集'}</h2>
      <div class="form-grid">
        <label>科目の名前<input type="text" name="name" required value="${esc(c.name)}"></label>
        <label>区分<select name="section">${PL_SECTIONS.map((x) => `<option value="${x.id}" ${x.id === c.section ? 'selected' : ''}>${x.label}</option>`).join('')}</select></label>
        <label>毎月の予算（円・空なら予算なし）<input type="text" inputmode="numeric" class="money" name="budget" value="${c.budget != null ? num(c.budget) : ''}"></label>
        <label class="check"><input type="checkbox" name="link" ${c.link === 'biz' ? 'checked' : ''}> 事業の帳簿の利益を、この科目に自動で入れる</label>
        <label class="check"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}> 入力画面に表示する</label>
      </div>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const budget = parseMoney(fd.get('budget'));
      if (Number.isNaN(budget)) { toast('予算は数字で入力してください', true); return false; }
      const section = fd.get('section');
      const item = {
        id: c.id || newId(), name: String(fd.get('name')).trim(), section, budget,
        active: fd.get('active') === 'on', link: fd.get('link') === 'on' ? 'biz' : '', note: c.note || '',
        sortOrder: c.section === section && c.sortOrder ? c.sortOrder : PL_SECTIONS.findIndex((x) => x.id === section) * 100 + nextSort(state.data.categories.filter((x) => x.section === section).map((x) => ({ sortOrder: (x.sortOrder || 0) % 100 }))),
      };
      if (!item.name) { toast('科目の名前を入力してください', true); return false; }
      const ok = await run('saveCategories', { categories: [item] }, '保存中…', '保存しました');
      if (ok) renderSettings();
      return ok;
    }, async () => {
      const n = new Set(state.data.plEntries.filter((e) => e.categoryId === c.id).map((e) => e.month)).size;
      if (!confirm(`「${c.name}」を削除します。` + (n ? `\n\nこの科目の ${n} か月分の実績も削除されます。残したい場合は「入力画面に表示する」のチェックを外してください。` : '') + '\n\n削除してよろしいですか？')) return false;
      const ok = await run('deleteCategory', { id: c.id }, '削除中…', '削除しました');
      if (ok) renderSettings();
      return ok;
    });
  }

  function editRecurring(r) {
    const isNew = !r;
    r = r || { name: '', amount: '', cycle: 1, startMonth: thisMonth(), categoryId: '', active: true, note: '', email: '', payFrom: '', payDay: '' };
    const cats = state.data.categories.filter((c) => c.section !== 'income');
    openDialog(`
      <h2>${isNew ? '毎月決まって出ていくものを追加' : '毎月決まって出ていくものを編集'}</h2>
      <div class="form-grid">
        <label>名前（例：Amazon Prime、習い事）<input type="text" name="name" required value="${esc(r.name)}"></label>
        <label>1回の金額（円）<input type="text" inputmode="numeric" class="money" name="amount" value="${r.amount !== '' ? num(r.amount) : ''}"></label>
        <label>支払いの間隔<select name="cycle">${[1, 2, 3, 6, 12].map((k) => `<option value="${k}" ${Number(r.cycle) === k ? 'selected' : ''}>${k === 1 ? '毎月' : k + 'か月ごと'}</option>`).join('')}</select></label>
        <label>支払いがある月（2か月ごと などのとき、どれか1つの月）<input type="month" name="startMonth" value="${r.startMonth || thisMonth()}"></label>
        <label>支払日・更新日（1〜31、任意。31は月末）<input type="text" inputmode="numeric" name="payDay" maxlength="2" value="${esc(r.payDay)}"></label>
        <label>支払い方法（どのカード・口座から）<select name="payFrom">${payOptions(r.payFrom)}</select></label>
        <label>登録メール（任意）<input type="text" inputmode="email" autocomplete="off" name="email" value="${esc(r.email)}"></label>
        <label>入れる科目<select name="categoryId">${cats.map((c) => `<option value="${c.id}" ${c.id === r.categoryId ? 'selected' : ''}>${SECTION[c.section].label}：${esc(c.name)}</option>`).join('')}</select></label>
        <label>メモ（任意）<input type="text" name="note" value="${esc(r.note)}"></label>
        <label class="check"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}> 使う（チェックを外すと下書きに入りません）</label>
      </div>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const amount = parseMoney(fd.get('amount'));
      if (amount == null || Number.isNaN(amount)) { toast('金額を数字で入力してください', true); return false; }
      const item = {
        id: r.id || newId(), name: String(fd.get('name')).trim(), amount, cycle: Number(fd.get('cycle')),
        startMonth: fd.get('startMonth') || '', categoryId: fd.get('categoryId'), note: String(fd.get('note') || ''),
        active: fd.get('active') === 'on', sortOrder: r.sortOrder || nextSort(state.data.recurring),
        email: String(fd.get('email')).trim(), payFrom: fd.get('payFrom'), payDay: toDay(fd.get('payDay')),
      };
      if (!textOk(item.payDay, [item.name, item.note, item.email])) return false;
      if (!gasReady([item.email, item.payFrom, item.payDay])) return false;
      if (!item.name) { toast('名前を入力してください', true); return false; }
      const ok = await run('saveRecurring', { recurring: [item] }, '保存中…', '保存しました');
      if (ok) refreshView();
      return ok;
    }, async () => {
      if (!confirm(`「${r.name}」を削除します。よろしいですか？（入力済みの収支は消えません）`)) return false;
      const ok = await run('deleteRecurring', { id: r.id }, '削除中…', '削除しました');
      if (ok) refreshView();
      return ok;
    });
  }

  function editPreset(p) {
    const isNew = !p;
    p = p || { name: '', kind: 'expense', account: '消耗品費', ratio: 100, payment: 'personal', active: true };
    const allAcc = BIZ_ACCOUNTS.expense.concat(BIZ_ACCOUNTS.income);
    openDialog(`
      <h2>${isNew ? 'よく使う内容を追加' : 'よく使う内容を編集'}</h2>
      <div class="form-grid">
        <label>名前（例：スマホ代）<input type="text" name="name" required value="${esc(p.name)}"></label>
        <label>種類<select name="kind"><option value="expense" ${p.kind === 'expense' ? 'selected' : ''}>経費</option><option value="income" ${p.kind === 'income' ? 'selected' : ''}>売上</option></select></label>
        <label>勘定科目<select name="account">${(allAcc.includes(p.account) ? allAcc : allAcc.concat([p.account])).map((a) => `<option ${a === p.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
        <label>事業で使う割合（%）<input type="number" name="ratio" min="0" max="100" step="1" value="${p.ratio}"></label>
        <label>いつもの支払い方法<select name="payment">${Object.entries(PAYMENTS).filter(([k]) => k !== 'offset').map(([k, v]) => `<option value="${k}" ${k === p.payment ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> 入力画面に表示する</label>
      </div>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const ratio = Number(fd.get('ratio'));
      if (!(ratio >= 0 && ratio <= 100)) { toast('割合は 0〜100 で入力してください', true); return false; }
      const item = {
        id: p.id || newId(), name: String(fd.get('name')).trim(), kind: fd.get('kind'), account: fd.get('account'),
        ratio, payment: fd.get('payment'), active: fd.get('active') === 'on', sortOrder: p.sortOrder || nextSort(state.data.bizPresets),
      };
      if (!item.name) { toast('名前を入力してください', true); return false; }
      const ok = await run('saveBizPresets', { bizPresets: [item] }, '保存中…', '保存しました');
      if (ok) renderSettings();
      return ok;
    }, async () => {
      if (!confirm(`「${p.name}」を削除します。よろしいですか？（入力済みの明細は消えません）`)) return false;
      const ok = await run('deleteBizPreset', { id: p.id }, '削除中…', '削除しました');
      if (ok) renderSettings();
      return ok;
    });
  }

  function openDialog(html, onSubmit, onDelete) {
    const dlg = $('#edit-dialog');
    const form = $('#edit-form');
    form.innerHTML = html;
    let working = false;
    const lock = async (btn, label, fn) => {
      if (working) return;
      working = true;
      const buttons = form.querySelectorAll('button');
      const original = btn.textContent;
      buttons.forEach((b) => { b.disabled = true; });
      btn.textContent = label;
      try {
        if (await fn()) dlg.close();
      } finally {
        working = false;
        buttons.forEach((b) => { b.disabled = false; });
        btn.textContent = original;
      }
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      lock(form.querySelector('button.primary'), '保存中…', () => onSubmit(new FormData(form)));
    };
    form.querySelector('[data-cancel]').addEventListener('click', () => { if (!working) dlg.close(); });
    dlg.oncancel = (e) => { if (working) e.preventDefault(); };
    const del = form.querySelector('[data-delete]');
    if (del) del.addEventListener('click', () => lock(del, '削除中…', onDelete));
    dlg.showModal();
    const first = form.querySelector('input[type="text"]');
    if (first) first.focus();
  }

  function editAccount(a) {
    const isNew = !a;
    a = a || { name: '', type: 'bank', institution: '', active: true, note: '', branchName: '', branchNo: '', accountKind: '', accountNo: '' };
    openDialog(`
      <h2>${isNew ? '口座を追加' : '口座を編集'}</h2>
      <div class="form-grid">
        <label>口座の名前（例：SBI証券 NISA、楽天銀行）<input type="text" name="name" required value="${esc(a.name)}"></label>
        <label>種類
          <select name="type">${ACCOUNT_TYPES.map((t) => `<option value="${t.id}" ${t.id === a.type ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
        </label>
        <label>金融機関名（任意）<input type="text" name="institution" value="${esc(a.institution)}"></label>
        <div class="form-grid" id="branch-fields">
          <label>支店名（任意）<input type="text" name="branchName" autocomplete="off" value="${esc(a.branchName)}"></label>
          <label>支店番号（任意）<input type="text" inputmode="numeric" autocomplete="off" name="branchNo" value="${esc(a.branchNo)}"></label>
          <label>預金の種類<select name="accountKind">${['', '普通', '当座', '貯蓄'].map((k) => `<option value="${k}" ${k === (a.accountKind || '') ? 'selected' : ''}>${k || '（未設定）'}</option>`).join('')}</select></label>
          <label>口座番号（任意）<input type="text" inputmode="numeric" autocomplete="off" name="accountNo" value="${esc(a.accountNo)}"></label>
          <p class="muted" style="margin:0">暗証番号やログインのパスワードは書かないでください。</p>
        </div>
        <label>メモ（任意）<input type="text" name="note" value="${esc(a.note)}"></label>
        <label class="check"><input type="checkbox" name="active" ${a.active ? 'checked' : ''}> 入力画面に表示する</label>
      </div>
      <p class="muted">負債（ローンなど）は残高をプラスの数字で入力すると、総資産から差し引かれます。</p>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const item = {
        id: a.id || newId(), name: String(fd.get('name')).trim(), type: fd.get('type'),
        institution: String(fd.get('institution')).trim(), note: String(fd.get('note')),
        branchName: String(fd.get('branchName')).trim(), branchNo: toHalf(fd.get('branchNo')), accountKind: fd.get('accountKind'), accountNo: toHalf(fd.get('accountNo')),
        active: fd.get('active') === 'on',
        sortOrder: a.sortOrder || (Math.max(0, ...state.data.accounts.map((x) => x.sortOrder || 0)) + 1),
      };
      if (!item.name) { toast('口座の名前を入力してください', true); return false; }
      if (!gasReady([item.branchName, item.branchNo, item.accountKind, item.accountNo])) return false;
      const ok = await run('saveAccounts', { accounts: [item] }, '保存中…', '保存しました');
      if (ok) refreshView();
      return ok;
    }, async () => {
      const n = new Set(state.data.balances.filter((b) => b.accountId === a.id).map((b) => b.month)).size;
      const msg = `「${a.name}」を削除します。` + (n
        ? `\n\nこの口座の過去 ${n} か月分の残高の記録も削除され、過去の総資産の金額も変わります。\n過去の記録を残したい場合は「キャンセル」を押して、「入力画面に表示する」のチェックを外してください。`
        : '') + '\n\n削除してよろしいですか？';
      if (!confirm(msg)) return false;
      const ok = await run('deleteAccount', { id: a.id }, '削除中…', '削除しました');
      if (ok) refreshView();
      return ok;
    });
    // 支店・口座番号の欄は、銀行と証券のときだけ出す
    const type = $('#edit-form [name="type"]');
    const toggle = () => { $('#branch-fields').hidden = !['bank', 'securities', 'nisa'].includes(type.value); };
    type.addEventListener('change', toggle);
    toggle();
  }

  function editPoint(p) {
    const isNew = !p;
    p = p || { name: '', kind: 'point', rate: 1, includeInTotal: true, active: true };
    openDialog(`
      <h2>${isNew ? 'ポイント・マイルを追加' : 'ポイント・マイルを編集'}</h2>
      <div class="form-grid">
        <label>名前（例：楽天ポイント、ANAマイル）<input type="text" name="name" required value="${esc(p.name)}"></label>
        <label>種類
          <select name="kind">${Object.entries(POINT_KINDS).map(([k, v]) => `<option value="${k}" ${k === p.kind ? 'selected' : ''}>${v}</option>`).join('')}</select>
        </label>
        <label>1ポイント（1マイル）あたりの円換算<input type="number" name="rate" step="0.01" min="0" value="${p.rate}"></label>
        <label class="check"><input type="checkbox" name="includeInTotal" ${p.includeInTotal ? 'checked' : ''}> 総資産に含める</label>
        <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> 入力画面に表示する</label>
      </div>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const rate = Number(fd.get('rate'));
      const item = {
        id: p.id || newId(), name: String(fd.get('name')).trim(), kind: fd.get('kind'),
        rate: Number.isFinite(rate) && rate >= 0 ? rate : 1,
        includeInTotal: fd.get('includeInTotal') === 'on', active: fd.get('active') === 'on',
        sortOrder: p.sortOrder || (Math.max(0, ...state.data.points.map((x) => x.sortOrder || 0)) + 1),
      };
      if (!item.name) { toast('名前を入力してください', true); return false; }
      const ok = await run('savePoints', { points: [item] }, '保存中…', '保存しました');
      if (ok) renderSettings();
      return ok;
    }, async () => {
      const n = new Set(state.data.pointBalances.filter((b) => b.pointId === p.id).map((b) => b.month)).size;
      const msg = `「${p.name}」を削除します。` + (n
        ? `\n\n過去 ${n} か月分の残高の記録も削除され、過去の総資産の金額も変わります。\n過去の記録を残したい場合は「キャンセル」を押して、「入力画面に表示する」のチェックを外してください。`
        : '') + '\n\n削除してよろしいですか？';
      if (!confirm(msg)) return false;
      const ok = await run('deletePoint', { id: p.id }, '削除中…', '削除しました');
      if (ok) renderSettings();
      return ok;
    });
  }

  function dialogActions(isNew) {
    return `<div class="form-actions">
      ${isNew ? '' : '<button type="button" class="btn danger" data-delete style="margin-right:auto">削除</button>'}
      <button type="button" class="btn" data-cancel>キャンセル</button>
      <button class="btn primary">保存</button>
    </div>`;
  }

  // ===== デモモード（この端末のブラウザにだけ保存） =====
  const Demo = {
    key: 'assetbook_demo_db',
    load() {
      const raw = localStorage.getItem(this.key);
      if (raw) {
        try {
          const db = JSON.parse(raw);
          // 以前のデモデータには収支・事業の表が無いので、足しておく
          if (!db.categories) { const add = this.samplePl(); Object.assign(db, add); this.save(db); }
          if (!db.cards) { Object.assign(db, this.sampleContracts(db)); this.save(db); }
          return db;
        } catch (e) { /* 作り直す */ }
      }
      const db = this.sample();
      this.save(db);
      return db;
    },
    save(db) { localStorage.setItem(this.key, JSON.stringify(db)); },
    reset() { localStorage.removeItem(this.key); },
    id() { return Math.random().toString(36).slice(2, 12); },
    sample() {
      const accounts = [
        ['住信SBIネット銀行', 'bank', '住信SBIネット銀行', 1800000, 25000],
        ['楽天銀行', 'bank', '楽天銀行', 650000, -8000],
        ['SBI証券（特定）', 'securities', 'SBI証券', 2400000, 32000],
        ['SBI証券（NISA）', 'nisa', 'SBI証券', 1500000, 95000],
        ['楽天証券（NISA）', 'nisa', '楽天証券', 900000, 60000],
        ['iDeCo', 'ideco', 'SBI証券', 1100000, 28000],
        ['PayPay残高', 'emoney', 'PayPay', 30000, 0],
        ['ビットコイン', 'crypto', '', 200000, 6000],
        ['自動車ローン', 'loan', '', 1200000, -30000],
      ].map((a, i) => ({ id: this.id(), name: a[0], type: a[1], institution: a[2], sortOrder: i + 1, active: true, note: '', _base: a[3], _step: a[4] }));
      const points = [
        ['楽天ポイント', 'point', 12000, 800], ['Vポイント', 'point', 3500, 200], ['dポイント', 'point', 2200, 100],
        ['Pontaポイント', 'point', 900, 50], ['PayPayポイント', 'point', 4100, 150],
        ['ANAマイル', 'mile', 38000, 1500], ['JALマイル', 'mile', 15000, 600],
      ].map((p, i) => ({ id: this.id(), name: p[0], kind: p[1], rate: 1, includeInTotal: true, sortOrder: i + 1, active: true, _base: p[2], _step: p[3] }));

      const ms = [];
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
      for (let k = 0; k < 14; k++) { ms.unshift(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); d.setMonth(d.getMonth() - 1); }
      const balances = [], pointBalances = [];
      ms.forEach((m, k) => {
        accounts.forEach((a, i) => {
          const wiggle = Math.round(Math.sin(k * 1.3 + i) * Math.abs(a._step) * 1.5);
          balances.push({ month: m, accountId: a.id, amount: Math.max(0, a._base + a._step * k + wiggle), updatedAt: '' });
        });
        points.forEach((p, i) => {
          const [y, mo] = m.split('-').map(Number);
          const exp = new Date(y, mo - 1 + 2 + (i * 5) % 22, 0);
          const expiry = `${exp.getFullYear()}-${String(exp.getMonth() + 1).padStart(2, '0')}-${String(exp.getDate()).padStart(2, '0')}`;
          pointBalances.push({ month: m, pointId: p.id, amount: p._base + p._step * k, expiry, expiryAmount: Math.round(p._base * 0.1), updatedAt: '' });
        });
      });
      accounts.forEach((a) => { delete a._base; delete a._step; });
      points.forEach((p) => { delete p._base; delete p._step; });
      const db = { accounts, balances, points, pointBalances, ...this.samplePl() };
      return Object.assign(db, this.sampleContracts(db));
    },
    // 契約のサンプル（番号などはすべて架空）
    sampleContracts(db) {
      const banks = db.accounts.filter((a) => a.type === 'bank');
      const bank = (i) => (banks[i] || banks[0] || { id: '' }).id;
      const accounts = db.accounts.map((a) => (a.id === bank(0) ? { ...a, branchName: 'サンプル支店', branchNo: '001', accountKind: '普通', accountNo: '0123456' } : a));
      const base = { annualFee: null, reward: '', last4: '', expiryMonth: '', lostPhone: '', email: '', note: '', payDay: '', accountId: '', active: true };
      const cards = [
        { id: 'dk0', name: 'サンプルカードA', kind: 'credit', accountId: bank(0), payDay: '27', reward: '楽天ポイント 1%', last4: '1234', expiryMonth: addMonths(thisMonth(), 2), lostPhone: '0120-000-000', email: 'sample@example.com' },
        { id: 'dk1', name: 'サンプルカードB（ゴールド）', kind: 'credit', accountId: bank(1), payDay: '10', annualFee: 5500, reward: 'Vポイント 0.5%', last4: '5678', expiryMonth: addMonths(thisMonth(), 30) },
        { id: 'dk2', name: 'サンプルプリペイド', kind: 'prepaid', reward: '0.5%', note: 'チャージ上限は月5万円' },
      ].map((c, i) => ({ ...base, ...c, sortOrder: i + 1 }));
      const charges = [
        { id: 'dg0', fromKey: 'card:dk0', toId: 'dk2', toName: 'サンプルプリペイド', point: '楽天ポイント', reward: '0.5%', note: '' },
        { id: 'dg1', fromKey: 'card:dk1', toId: '', toName: '交通系IC', point: 'Vポイント', reward: '200円で1ポイント', note: '月3万円まで' },
      ].map((c, i) => ({ ...c, sortOrder: i + 1 }));
      const from = ['card:dk0', 'card:dk1', 'account:' + bank(0), ''];
      const recurring = db.recurring.map((r, i) => ({ ...r, payFrom: r.payFrom || from[i] || '', payDay: r.payDay || (i < 2 ? '15' : ''), email: r.email || (i === 0 ? 'sample@example.com' : '') }));
      return { accounts, cards, charges, recurring };
    },
    samplePl() {
      const cats = [
        ['給料', 'income', 320000, 320000], ['事業所得', 'income', null, null, 'biz'], ['児童手当', 'income', 20000, 20000],
        ['住居費', 'fixed', 110000, 110000], ['水道光熱費', 'fixed', 15000, 16000], ['通信費', 'fixed', 12000, 11500], ['サブスク', 'fixed', 3000, 2400],
        ['食費・日用品', 'variable', 60000, 64000], ['外食・レジャー', 'variable', 20000, 18000], ['教育費', 'variable', 30000, 31000], ['交通費', 'variable', 7000, 6500],
        ['つみたてNISA', 'invest', 50000, 50000], ['iDeCo', 'invest', 23000, 23000],
      ];
      const categories = cats.map((c, i) => ({ id: 'dc' + i, name: c[0], section: c[1], budget: c[2], sortOrder: i + 1, active: true, link: c[4] || '', note: '' }));
      const plEntries = [];
      const ms = [];
      const d = new Date(); d.setDate(1);
      for (let k = 0; k < 6; k++) { d.setMonth(d.getMonth() - 1); ms.unshift(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
      ms.forEach((m, k) => cats.forEach((c, i) => {
        if (c[3] == null) return;
        plEntries.push({ month: m, categoryId: 'dc' + i, amount: Math.round(c[3] * (1 + Math.sin(k * 1.7 + i) * (c[1] === 'variable' ? 0.15 : 0.02))), updatedAt: '' });
      }));
      const recurring = [['動画配信', 1490, 6], ['クラウド保存', 250, 6], ['スイミング', 8000, 9], ['化粧品の定期便', 3300, 7, 2]]
        .map((r, i) => ({ id: 'dr' + i, name: r[0], amount: r[1], cycle: r[3] || 1, startMonth: ms[0], categoryId: 'dc' + r[2], sortOrder: i + 1, active: true, note: '' }));
      const presets = [['売上（保護者から個別）', 'income', '売上高', 100], ['ロイヤリティ', 'expense', '支払手数料', 100], ['スマホ代', 'expense', '通信費', 50], ['インターネット代', 'expense', '通信費', 50], ['事業所の家賃', 'expense', '地代家賃', 100], ['自宅の電気代', 'expense', '水道光熱費', 10], ['備品', 'expense', '消耗品費', 100], ['交通費', 'expense', '旅費交通費', 100], ['講師への業務委託', 'expense', '外注費', 100]]
        .map((b, i) => ({ id: 'dp' + i, name: b[0], kind: b[1], account: b[2], ratio: b[3], payment: 'personal', sortOrder: i + 1, active: true }));
      const bizEntries = [];
      ms.forEach((m, k) => {
        const g = 'dg' + k;
        bizEntries.push({ id: 'dbh' + k, date: m + '-25', kind: 'income', title: '月謝（本部から一括）', account: '売上高', amount: 240000 + k * 8000, ratio: 100, payment: 'personal', source: 'hq', student: '', memo: '', groupId: g });
        bizEntries.push({ id: 'dbr' + k, date: m + '-25', kind: 'expense', title: 'ロイヤリティ（本部入金から差し引き）', account: '支払手数料', amount: 36000 + k * 1200, ratio: 100, payment: 'offset', source: 'hq', student: '', memo: '', groupId: g });
        ['山田さん', '佐藤さん'].forEach((n, j) => bizEntries.push({ id: `dbp${k}${j}`, date: m + '-0' + (5 + j), kind: 'income', title: '月謝', account: '売上高', amount: 12000, ratio: 100, payment: 'personal', source: 'parent', student: n, memo: '', groupId: '' }));
        bizEntries.push({ id: 'dbx' + k, date: m + '-27', kind: 'expense', title: '事業所の家賃', account: '地代家賃', amount: 80000, ratio: 100, payment: 'personal', source: '', student: '', memo: '', groupId: '' });
        bizEntries.push({ id: 'dbs' + k, date: m + '-15', kind: 'expense', title: 'スマホ代', account: '通信費', amount: 6000, ratio: 50, payment: 'personal', source: '', student: '', memo: '', groupId: '' });
        bizEntries.push({ id: 'dbo' + k, date: m + '-28', kind: 'expense', title: '講師への業務委託', account: '外注費', amount: 60000, ratio: 100, payment: 'personal', source: '', student: '', memo: '', groupId: '' });
      });
      return { categories, plEntries, plBudgets: [], recurring, bizEntries, bizPresets: presets, settings: [{ key: 'incomeAccountName', value: 'デモ銀行' }] };
    },
    upsert(list, items) {
      items.forEach((it) => {
        const item = { ...it, id: it.id || this.id() };
        const i = list.findIndex((x) => x.id === item.id);
        if (i >= 0) list[i] = item; else list.push(item);
      });
    },
    handle(action, p) {
      const db = this.load();
      switch (action) {
        case 'getAll': break;
        case 'saveAccounts': this.upsert(db.accounts, p.accounts); break;
        case 'savePoints': this.upsert(db.points, p.points); break;
        case 'saveMonth':
          db.balances = db.balances.filter((b) => b.month !== p.month).concat(p.balances.map((b) => ({ ...b, month: p.month })));
          db.pointBalances = db.pointBalances.filter((b) => b.month !== p.month).concat(p.pointBalances.map((b) => ({ ...b, month: p.month })));
          break;
        case 'deleteAccount':
          db.accounts = db.accounts.filter((a) => a.id !== p.id);
          db.balances = db.balances.filter((b) => b.accountId !== p.id);
          break;
        case 'deletePoint':
          db.points = db.points.filter((x) => x.id !== p.id);
          db.pointBalances = db.pointBalances.filter((b) => b.pointId !== p.id);
          break;
        case 'upsertMonth':
          (p.balances || []).forEach((b) => {
            db.balances = db.balances.filter((x) => !(x.month === p.month && x.accountId === b.accountId));
            if (b.amount != null) db.balances.push({ ...b, month: p.month });
          });
          (p.pointBalances || []).forEach((b) => {
            db.pointBalances = db.pointBalances.filter((x) => !(x.month === p.month && x.pointId === b.pointId));
            if (b.amount != null) db.pointBalances.push({ ...b, month: p.month });
          });
          this.save(db);
          return new Promise((r) => setTimeout(() => r({ saved: true }), 400));
        case 'saveCategories': this.upsert(db.categories, p.categories); break;
        case 'deleteCategory':
          db.categories = db.categories.filter((x) => x.id !== p.id);
          db.plEntries = db.plEntries.filter((x) => x.categoryId !== p.id);
          db.plBudgets = db.plBudgets.filter((x) => x.categoryId !== p.id);
          break;
        case 'saveRecurring': this.upsert(db.recurring, p.recurring); break;
        case 'deleteRecurring': db.recurring = db.recurring.filter((x) => x.id !== p.id); break;
        case 'saveCards': this.upsert(db.cards, p.cards); break;
        case 'deleteCard':
          db.cards = db.cards.filter((x) => x.id !== p.id);
          db.charges = db.charges.filter((x) => x.fromKey !== 'card:' + p.id);
          break;
        case 'saveCharges': this.upsert(db.charges, p.charges); break;
        case 'deleteCharge': db.charges = db.charges.filter((x) => x.id !== p.id); break;
        case 'saveBizPresets': this.upsert(db.bizPresets, p.bizPresets); break;
        case 'deleteBizPreset': db.bizPresets = db.bizPresets.filter((x) => x.id !== p.id); break;
        case 'saveSettings':
          p.settings.forEach((x) => { const r = db.settings.find((y) => y.key === x.key); if (r) r.value = x.value; else db.settings.push({ ...x }); });
          break;
        case 'upsertPl':
          [['plEntries', p.entries || []], ['plBudgets', p.budgets || []]].forEach(([k, list]) => list.forEach((x) => {
            db[k] = db[k].filter((r) => !(r.month === p.month && r.categoryId === x.categoryId));
            if (x.amount != null) db[k].push({ month: p.month, categoryId: x.categoryId, amount: x.amount });
          }));
          this.save(db);
          return new Promise((r) => setTimeout(() => r({ saved: true }), 300));
        case 'saveBizEntries':
          this.upsert(db.bizEntries, p.entries);
          this.save(db);
          return new Promise((r) => setTimeout(() => r({ saved: true }), 300));
        case 'saveCsvMap':
          db.csvMap = db.csvMap || [];
          p.items.forEach((x) => { db.csvMap = db.csvMap.filter((y) => y.key !== x.key).concat([x]); });
          this.save(db);
          return new Promise((r) => setTimeout(() => r({ saved: true }), 200));
        case 'deleteBizEntries':
          db.bizEntries = db.bizEntries.filter((x) => !p.ids.includes(x.id));
          this.save(db);
          return new Promise((r) => setTimeout(() => r({ saved: true }), 300));
        case 'deleteMonth':
          db.balances = db.balances.filter((b) => b.month !== p.month);
          db.pointBalances = db.pointBalances.filter((b) => b.month !== p.month);
          break;
        default: throw new Error('不明な操作です: ' + action);
      }
      this.save(db);
      return new Promise((r) => setTimeout(() => r(JSON.parse(JSON.stringify(db))), 150));
    },
  };

  // ===== 暗証番号ロック =====
  const IDLE_MS = 10 * 60 * 1000; // 10分間操作がなければロック
  let lastActive = Date.now();

  // 画面とメモリから資産データを消す
  function lockData() {
    state.pinSession = null;
    state.data = emptyData();
    destroyCharts();
    ['#view-home', '#view-input', '#view-pl', '#view-biz', '#view-tax', '#view-contracts', '#view-settings'].forEach((id) => { $(id).innerHTML = ''; });
    const dlg = $('#edit-dialog');
    if (dlg.open) dlg.close();
  }

  function logout() {
    const email = Auth.email();
    showLogin('ログアウトしました。');
    // Google の部品を読み込んでから、このアプリへのログイン許可を取り消す（次回は自動ログインしない）
    loadGsi().then(() => {
      google.accounts.id.disableAutoSelect();
      if (email) google.accounts.id.revoke(email, () => {});
    }).catch(() => {});
  }

  function showPin(mode, message) {
    lockData();
    setNav(false);
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-pin'; });
    const setup = mode === 'setup';
    const root = $('#view-pin');
    const pinInput = (id, label) => `<input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" class="pin-input" id="${id}" aria-label="${label}" placeholder="${label}">`;
    root.innerHTML = `
      <div class="card login-card">
        <h1>${setup ? '暗証番号の設定' : '🔒 ロック中'}</h1>
        <p>${setup ? '他の人に見られないよう、<strong>数字6桁</strong>の暗証番号を設定してください。<br>次回から、アプリを開くときに入力します。' : '数字6桁の暗証番号を入力してください。'}</p>
        <form id="pin-form" class="form-grid" style="margin:16px 0">
          ${pinInput('pin1', setup ? '新しい暗証番号' : '暗証番号')}
          ${setup ? pinInput('pin2', 'もう一度入力') : ''}
          <button class="btn primary">${setup ? '設定する' : 'ロックを解除'}</button>
        </form>
        <p id="pin-message" class="login-message" role="alert">${esc(message || '')}</p>
        <button type="button" class="btn small" id="pin-logout">ログアウト</button>
      </div>`;
    const p1 = $('#pin1'), p2 = $('#pin2');
    p1.focus();
    const submit = () => {
      const a = p1.value, b = p2 ? p2.value : a;
      if (!/^\d{6}$/.test(a)) { $('#pin-message').textContent = '数字6桁で入力してください。'; p1.focus(); return; }
      if (a !== b) { $('#pin-message').textContent = '2回の入力が一致しません。'; p2.value = ''; p2.focus(); return; }
      submitPin(setup ? 'setPin' : 'unlock', { pin: a });
    };
    $('#pin-form').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    if (!setup) p1.addEventListener('input', () => { if (/^\d{6}$/.test(p1.value)) submit(); });
    $('#pin-logout').addEventListener('click', logout);
  }

  async function submitPin(action, payload) {
    if (state.inFlight) return;
    state.inFlight = true;
    busy(true, '確認中…');
    try {
      const data = await Api.call(action, payload);
      state.pinSession = data.session;
      state.data = normalize(data);
      enterApp();
    } catch (e) {
      if (e.code === 'AUTH' || e.code === 'FORBIDDEN') { showLogin(e.message); return; }
      $('#pin-message').textContent = e.message || String(e);
      document.querySelectorAll('.pin-input').forEach((i) => { i.value = ''; });
      $('#pin1').focus();
    } finally {
      state.inFlight = false;
      busy(false);
    }
  }

  function changePin() {
    const pinInput = (name, label) => `<label>${label}<input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" name="${name}" class="pin-input"></label>`;
    openDialog(`
      <h2>暗証番号を変更</h2>
      <div class="form-grid">
        ${pinInput('current', '今の暗証番号')}
        ${pinInput('pin1', '新しい暗証番号（数字6桁）')}
        ${pinInput('pin2', '新しい暗証番号（もう一度）')}
      </div>
      ${dialogActions(true)}
    `, async (fd) => {
      const cur = String(fd.get('current')), a = String(fd.get('pin1')), b = String(fd.get('pin2'));
      if (!/^\d{6}$/.test(a)) { toast('新しい暗証番号は数字6桁で入力してください', true); return false; }
      if (a !== b) { toast('新しい暗証番号が一致しません', true); return false; }
      return run('setPin', { currentPin: cur, pin: a }, '変更中…', '暗証番号を変更しました');
    });
  }

  function enterApp() {
    lastActive = Date.now();
    setNav(true);
    route();
  }

  function checkIdle() {
    if (DEMO || !state.pinSession) return;
    if (Date.now() - lastActive > IDLE_MS) showPin('unlock', '10分間操作がなかったため、ロックしました。');
  }
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((ev) => window.addEventListener(ev, () => { checkIdle(); lastActive = Date.now(); }, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });
  setInterval(checkIdle, 15000);

  // ===== 起動 =====
  async function start() {
    if (!DEMO && !Auth.token) { showLogin(); return; }
    $('#login-message').textContent = '';
    const ok = await run('getAll', {}, '読み込み中…');
    if (!ok) return;
    enterApp();
  }

  window.addEventListener('hashchange', () => { if (state.inApp) route(); });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.inApp) route(); });
  if (DEMO) { $('#demo-banner').hidden = false; $('#drawer-sub').hidden = true; }
  else Auth.load();
  start();
})();
