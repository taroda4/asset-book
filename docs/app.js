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
    { id: 'loan', label: '負債（ローン・未払い）', group: 'loan' },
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

  // ===== 状態 =====
  const state = {
    data: { accounts: [], balances: [], points: [], pointBalances: [] },
    homeMonth: null,
    trendRange: '12',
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

  function toast(msg, isError) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast' + (isError ? ' error' : '');
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, isError ? 5000 : 2500);
  }
  function busy(on, text) {
    $('#busy-text').textContent = text || '読み込み中…';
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

  function showLogin(message) {
    Auth.clear();
    lockData();
    $('#tabs').hidden = true;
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
    if (state.inFlight) return false; // 保存中の二重送信を防ぐ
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
    };
  }

  // ===== 集計 =====
  function months() {
    const set = new Set();
    state.data.balances.forEach((b) => set.add(b.month));
    state.data.pointBalances.forEach((p) => set.add(p.month));
    return [...set].sort();
  }
  function summary(month) {
    const groups = Object.fromEntries(GROUPS.map((g) => [g.id, 0]));
    let debt = 0;
    const accountMap = Object.fromEntries(state.data.accounts.map((a) => [a.id, a]));
    const pointMap = Object.fromEntries(state.data.points.map((p) => [p.id, p]));
    state.data.balances.forEach((b) => {
      if (b.month !== month || b.amount == null) return;
      const a = accountMap[b.accountId];
      if (!a) return;
      const g = TYPE[a.type] ? TYPE[a.type].group : 'other';
      if (g === 'loan') debt += b.amount; else groups[g] += b.amount;
    });
    state.data.pointBalances.forEach((p) => {
      if (p.month !== month || p.amount == null) return;
      const pt = pointMap[p.pointId];
      if (!pt || !pt.includeInTotal) return;
      groups.points += p.amount * (pt.rate ?? 1);
    });
    const assets = Object.values(groups).reduce((s, v) => s + v, 0);
    return { groups, assets, debt, net: assets - debt };
  }
  function prevMonthOf(month) {
    const ms = months().filter((m) => m < month);
    return ms.length ? ms[ms.length - 1] : null;
  }
  function balanceOf(month, accountId) {
    const b = state.data.balances.find((x) => x.month === month && x.accountId === accountId);
    return b ? b.amount : null;
  }
  function pointOf(month, pointId) {
    return state.data.pointBalances.find((x) => x.month === month && x.pointId === pointId) || null;
  }

  // ===== 画面切り替え =====
  function route() {
    const view = (location.hash || '#home').slice(1);
    const valid = ['home', 'input', 'settings'].includes(view) ? view : 'home';
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + valid; });
    document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.view === valid));
    if (valid === 'home') renderHome();
    if (valid === 'input') renderInput();
    if (valid === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }

  // ===== ホーム =====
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

    const deltaHtml = (curV, prevV) => {
      if (prevV == null) return '<span class="delta flat">—</span>';
      const d = curV - prevV;
      const cls = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
      const arrow = d > 0 ? '▲' : d < 0 ? '▼' : '';
      const p = prevV !== 0 ? `（${pct((d / Math.abs(prevV)) * 100)}）` : '';
      return `<span class="delta ${cls}">${arrow} ${signedYen(d)}${p}</span>`;
    };

    const rows = GROUPS.filter((g) => cur.groups[g.id] !== 0 || (prev && prev.groups[g.id] !== 0));

    root.innerHTML = `
      <div class="toolbar">
        <h1>${monthLabel(m)}末の資産</h1>
        <label class="muted">表示する月
          <select id="home-month" style="width:auto;margin-left:6px">
            ${ms.slice().reverse().map((x) => `<option value="${x}" ${x === m ? 'selected' : ''}>${monthLabel(x)}</option>`).join('')}
          </select>
        </label>
      </div>

      <div class="card hero">
        <div class="label">${cur.debt ? '純資産（資産 − 負債）' : '総資産'}</div>
        <div class="hero-num">${yen(cur.net)}</div>
        <div>${deltaHtml(cur.net, prev ? prev.net : null)} <span class="muted">${pm ? monthLabel(pm) + '末と比べて' : '比べる前の月のデータがありません'}</span></div>
        ${cur.debt ? `<div class="sub">資産 ${yen(cur.assets)} ／ 負債 ${yen(cur.debt)}</div>` : ''}
      </div>

      <div class="grid-2">
        <div class="card">
          <h2>総資産の推移
            <span class="seg" id="trend-range">
              <button type="button" data-v="12" class="${state.trendRange === '12' ? 'active' : ''}">1年</button>
              <button type="button" data-v="all" class="${state.trendRange === 'all' ? 'active' : ''}">全期間</button>
            </span>
          </h2>
          <div class="chart-box"><canvas id="chart-trend" aria-label="総資産の推移グラフ" role="img"></canvas></div>
        </div>

        <div class="card">
          <h2>資産の構成</h2>
          <div class="donut-wrap">
            <div class="chart-box"><canvas id="chart-donut" aria-label="資産の構成グラフ" role="img"></canvas></div>
            <table>
              <thead><tr><th>種類</th><th class="num">金額</th><th class="num">割合</th></tr></thead>
              <tbody>
                ${rows.map((g) => `
                  <tr>
                    <td><span class="swatch" style="background:var(${g.color})"></span>${g.label}</td>
                    <td class="num">${yen(cur.groups[g.id])}</td>
                    <td class="num">${cur.assets > 0 ? ((cur.groups[g.id] / cur.assets) * 100).toFixed(1) + '%' : '—'}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
          ${rows.some((g) => g.id === 'other') ? '<p class="muted" style="margin:8px 0 0">その他：保険・金・FX・暗号資産など</p>' : ''}
        </div>
      </div>

      <div class="card">
        <h2>前月との比較</h2>
        <table>
          <thead><tr><th>種類</th><th class="num">${monthLabel(m)}末</th><th class="num">増減</th></tr></thead>
          <tbody>
            ${rows.map((g) => `
              <tr>
                <td><span class="swatch" style="background:var(${g.color})"></span>${g.label}</td>
                <td class="num">${yen(cur.groups[g.id])}</td>
                <td class="num">${deltaHtml(cur.groups[g.id], prev ? prev.groups[g.id] : null)}</td>
              </tr>`).join('')}
            ${cur.debt || (prev && prev.debt) ? `
              <tr>
                <td><span class="swatch" style="background:var(--axis)"></span>負債</td>
                <td class="num">−${yen(cur.debt)}</td>
                <td class="num">${prev ? deltaHtml(-cur.debt, -prev.debt) : '—'}</td>
              </tr>` : ''}
          </tbody>
          <tfoot><tr><td>${cur.debt ? '純資産' : '合計'}</td><td class="num">${yen(cur.net)}</td><td class="num">${deltaHtml(cur.net, prev ? prev.net : null)}</td></tr></tfoot>
        </table>
        <details style="margin-top:12px">
          <summary>口座ごとの内訳を見る</summary>
          ${accountDetailTable(m, pm)}
        </details>
      </div>

      ${pointsCard(m)}
    `;

    $('#home-month').addEventListener('change', (e) => { state.homeMonth = e.target.value; renderHome(); });
    $('#trend-range').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      state.trendRange = b.dataset.v; renderHome();
    });
    drawTrend(ms, m);
    drawDonut(cur, rows);
  }

  function accountDetailTable(m, pm) {
    const list = state.data.accounts.filter((a) => balanceOf(m, a.id) != null || (pm && balanceOf(pm, a.id) != null));
    if (!list.length) return '<p class="muted">この月の口座データはありません。</p>';
    return `<table style="margin-top:8px">
      <thead><tr><th>口座</th><th class="num">残高</th><th class="num">増減</th></tr></thead>
      <tbody>${list.map((a) => {
        const v = balanceOf(m, a.id); const p = pm ? balanceOf(pm, a.id) : null;
        const sign = a.type === 'loan' ? -1 : 1;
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
        <table>
          <thead><tr><th>名前</th><th class="num">残高</th><th class="num">円換算</th><th>直近の有効期限</th></tr></thead>
          <tbody>${sorted.map(({ p, rec }) => {
            let badge = '';
            if (rec.expiry) {
              const d = daysUntil(rec.expiry);
              if (d < 0) badge = '<span class="badge neutral">期限切れ</span>';
              else if (d <= 30) badge = `<span class="badge critical">⚠ あと${d}日</span>`;
              else if (d <= 90) badge = `<span class="badge warning">⚠ あと${d}日</span>`;
            }
            const unit = p.kind === 'mile' ? 'マイル' : 'pt';
            return `<tr>
              <td>${esc(p.name)}</td>
              <td class="num">${num(rec.amount)} ${unit}</td>
              <td class="num">${p.includeInTotal ? yen(rec.amount * (p.rate ?? 1)) : '<span class="muted">含めない</span>'}</td>
              <td>${rec.expiry ? `${rec.expiry.replace(/-/g, '/')}${rec.expiryAmount ? `（${num(rec.expiryAmount)}${unit}）` : ''} ${badge}` : '<span class="muted">—</span>'}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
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
    const values = list.map((x) => summary(x).net);
    const color = cssVar('--s1');
    state.charts.trend = new Chart($('#chart-trend'), {
      type: 'line',
      data: {
        labels: list.map((x) => { const [y, mo] = x.split('-'); return `${y.slice(2)}/${Number(mo)}`; }),
        datasets: [{
          label: '総資産', data: values,
          borderColor: color, backgroundColor: color, borderWidth: 2,
          pointRadius: list.length > 24 ? 0 : 3, pointHoverRadius: 5,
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

  // ===== 月末入力 =====
  function renderInput() {
    const root = $('#view-input');
    if (!state.inputMonth) state.inputMonth = thisMonth();
    const m = state.inputMonth;
    const hasData = months().includes(m);
    const src = hasData ? m : prevMonthOf(m);
    const prev = prevMonthOf(m);

    const accounts = state.data.accounts.filter((a) => a.active || balanceOf(m, a.id) != null);
    const points = state.data.points.filter((p) => p.active || pointOf(m, p.id));

    const fmt = (v) => (v == null ? '' : num(v));
    const groupsHtml = ACCOUNT_TYPES.map((t) => {
      const list = accounts.filter((a) => a.type === t.id);
      if (!list.length) return '';
      return `<h3>${t.label}</h3>` + list.map((a) => {
        const p = prev ? balanceOf(prev, a.id) : null;
        return `<div class="field-row">
          <label class="name" for="acc-${a.id}">${esc(a.name)}${a.institution && a.institution !== a.name ? `<small>${esc(a.institution)}</small>` : ''}</label>
          <input id="acc-${a.id}" class="money" type="text" inputmode="numeric" autocomplete="off" data-account="${a.id}" data-loan="${a.type === 'loan' ? 1 : 0}" value="${fmt(src ? balanceOf(src, a.id) : null)}" placeholder="0">
          <div class="hint">${p != null ? '前回 ' + yen(p) : ''}</div>
        </div>`;
      }).join('');
    }).join('');

    const pointsHtml = points.map((p) => {
      const rec = src ? pointOf(src, p.id) : null;
      const prevRec = prev ? pointOf(prev, p.id) : null;
      const unit = p.kind === 'mile' ? 'マイル' : 'pt';
      return `<div class="field-row point-row">
        <div class="name">${esc(p.name)}<small>${POINT_KINDS[p.kind]}${p.includeInTotal ? `・1${unit}＝${p.rate}円で計算` : '・総資産に含めない'}</small></div>
        <label><span class="mini-label">残高（${unit}）</span><input class="money" type="text" inputmode="numeric" autocomplete="off" data-point="${p.id}" value="${fmt(rec ? rec.amount : null)}" placeholder="0"></label>
        <label><span class="mini-label">直近の有効期限</span><input type="date" data-point-expiry="${p.id}" value="${rec && rec.expiry ? rec.expiry : ''}"></label>
        <label><span class="mini-label">その日に失効する数</span><input class="money" type="text" inputmode="numeric" autocomplete="off" data-point-expamt="${p.id}" value="${fmt(rec ? rec.expiryAmount : null)}" placeholder="任意"></label>
        <div class="hint">${prevRec ? '前回 ' + num(prevRec.amount) + ' ' + unit : ''}</div>
      </div>`;
    }).join('');

    root.innerHTML = `
      <div class="toolbar">
        <h1>月末の残高を入力</h1>
        <label class="muted">入力する月 <input type="month" id="input-month" value="${m}" style="width:auto;margin-left:6px"></label>
      </div>
      ${hasData
        ? `<div class="notice">${monthLabel(m)}末のデータを修正しています。</div>`
        : src ? `<div class="notice">${monthLabel(src)}末の値を入れてあります。変わったところだけ直して保存してください。</div>`
          : `<div class="notice">${monthLabel(m)}末の残高を入力してください。空欄の口座は記録しません。</div>`}

      <div class="card">
        <h2>口座の残高 <a class="btn small" href="#settings">口座を追加・編集</a></h2>
        ${groupsHtml || '<p class="muted">口座が登録されていません。「設定」から追加してください。</p>'}
      </div>

      <div class="card">
        <h2>ポイント・マイル <a class="btn small" href="#settings">ポイントを追加・編集</a></h2>
        ${pointsHtml || '<p class="muted">ポイントが登録されていません。</p>'}
      </div>

      ${hasData ? `<div><button type="button" class="btn danger" id="delete-month">${monthLabel(m)}末のデータを削除</button></div>` : ''}

      <div class="savebar">
        <div><span class="muted">合計（純資産）</span> <span class="total" id="input-total"></span> <span id="input-delta" class="muted"></span></div>
        <button type="button" class="btn primary" id="save-month">${monthLabel(m)}末として保存</button>
      </div>
    `;

    $('#input-month').addEventListener('change', (e) => {
      if (!/^\d{4}-\d{2}$/.test(e.target.value)) return;
      state.inputMonth = e.target.value; renderInput();
    });
    root.querySelectorAll('input.money').forEach((inp) => {
      inp.addEventListener('input', updateInputTotal);
      inp.addEventListener('blur', () => {
        const v = parseMoney(inp.value);
        if (v != null && !Number.isNaN(v)) inp.value = num(v);
      });
    });
    $('#save-month').addEventListener('click', saveMonth);
    const del = $('#delete-month');
    if (del) del.addEventListener('click', async () => {
      if (!confirm(`${monthLabel(m)}末のデータをすべて削除します。よろしいですか？`)) return;
      await run('deleteMonth', { month: m }, '削除中…', '削除しました');
      renderInput();
    });
    updateInputTotal();
  }

  function collectInput() {
    const root = $('#view-input');
    const errors = [];
    const balances = [];
    root.querySelectorAll('input[data-account]').forEach((inp) => {
      const v = parseMoney(inp.value);
      if (Number.isNaN(v)) errors.push(inp);
      else if (v != null) balances.push({ accountId: inp.dataset.account, amount: v });
    });
    const pointBalances = [];
    root.querySelectorAll('input[data-point]').forEach((inp) => {
      const id = inp.dataset.point;
      const v = parseMoney(inp.value);
      const expAmtInp = root.querySelector(`input[data-point-expamt="${id}"]`);
      const ea = parseMoney(expAmtInp.value);
      if (Number.isNaN(v)) errors.push(inp);
      if (Number.isNaN(ea)) errors.push(expAmtInp);
      if (v != null && !Number.isNaN(v)) {
        pointBalances.push({
          pointId: id, amount: v,
          expiry: root.querySelector(`input[data-point-expiry="${id}"]`).value || '',
          expiryAmount: Number.isNaN(ea) ? null : ea,
        });
      }
    });
    return { balances, pointBalances, errors };
  }

  function updateInputTotal() {
    const { balances, pointBalances } = collectInput();
    const accMap = Object.fromEntries(state.data.accounts.map((a) => [a.id, a]));
    const ptMap = Object.fromEntries(state.data.points.map((p) => [p.id, p]));
    let total = 0;
    balances.forEach((b) => { const a = accMap[b.accountId]; total += a && a.type === 'loan' ? -b.amount : b.amount; });
    pointBalances.forEach((p) => { const pt = ptMap[p.pointId]; if (pt && pt.includeInTotal) total += p.amount * (pt.rate ?? 1); });
    $('#input-total').textContent = yen(total);
    const prev = prevMonthOf(state.inputMonth);
    $('#input-delta').textContent = prev ? `（${monthLabel(prev)}末比 ${signedYen(total - summary(prev).net)}）` : '';
  }

  async function saveMonth() {
    const { balances, pointBalances, errors } = collectInput();
    document.querySelectorAll('#view-input input').forEach((i) => i.style.borderColor = '');
    if (errors.length) {
      errors.forEach((i) => { i.style.borderColor = 'var(--critical)'; });
      errors[0].focus();
      toast('数字ではない入力があります（赤い枠の欄）', true);
      return;
    }
    if (!balances.length && !pointBalances.length) { toast('入力された値がありません', true); return; }
    const ok = await run('saveMonth', { month: state.inputMonth, balances, pointBalances }, '保存中…', `${monthLabel(state.inputMonth)}末の残高を保存しました`);
    if (ok) { state.homeMonth = state.inputMonth; location.hash = '#home'; }
  }

  // ===== 設定 =====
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

    root.innerHTML = `
      <div class="toolbar"><h1>設定</h1></div>
      <div class="card">
        <h2>口座 <button class="btn small primary" id="add-account">＋ 口座を追加</button></h2>
        ${accRows || '<p class="muted">口座がまだありません。</p>'}
        <p class="muted" style="margin-top:10px">使わなくなった口座は「非表示」にすると、過去のデータを残したまま入力画面から消せます。</p>
      </div>
      <div class="card">
        <h2>ポイント・マイル <button class="btn small primary" id="add-point">＋ ポイントを追加</button></h2>
        ${ptRows || '<p class="muted">ポイントがまだありません。</p>'}
      </div>
      <div class="card">
        <h2>アカウント</h2>
        ${DEMO
          ? `<p class="muted">デモモードで動いています。本番の設定（config.js）をすると、Google ログインとスプレッドシート保存に切り替わります。</p>
             <button class="btn danger" id="reset-demo">デモデータを最初の状態に戻す</button>`
          : `<p class="muted">ログイン中：${esc(Auth.email())}</p>
             <div style="display:flex;gap:8px;flex-wrap:wrap">
               <button class="btn" id="change-pin">暗証番号を変更</button>
               <button class="btn" id="logout">ログアウト</button>
             </div>
             <p class="muted" style="margin-top:10px">ログアウトすると、次回はアカウントの選択からやり直しになります。</p>`}
      </div>
    `;

    $('#add-account').addEventListener('click', () => editAccount(null));
    $('#add-point').addEventListener('click', () => editPoint(null));
    root.querySelectorAll('[data-edit-account]').forEach((b) => b.addEventListener('click', () => editAccount(state.data.accounts.find((a) => a.id === b.dataset.editAccount))));
    root.querySelectorAll('[data-edit-point]').forEach((b) => b.addEventListener('click', () => editPoint(state.data.points.find((p) => p.id === b.dataset.editPoint))));
    root.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => move(...b.dataset.move.split(':'))));
    if (DEMO) {
      $('#reset-demo').addEventListener('click', async () => {
        if (!confirm('デモデータを最初の状態に戻します。よろしいですか？')) return;
        Demo.reset();
        await run('getAll', {}, '読み込み中…', 'デモデータを戻しました');
        renderSettings();
      });
    } else {
      $('#logout').addEventListener('click', logout);
      $('#change-pin').addEventListener('click', changePin);
    }
  }

  async function move(kind, idx, dir) {
    const list = state.data[kind].slice();
    const i = Number(idx), j = i + Number(dir);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const items = list.map((x, k) => ({ ...x, sortOrder: k + 1 }));
    const ok = await run(kind === 'accounts' ? 'saveAccounts' : 'savePoints', { [kind]: items }, '保存中…');
    if (ok) renderSettings();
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
    a = a || { name: '', type: 'bank', institution: '', active: true, note: '' };
    openDialog(`
      <h2>${isNew ? '口座を追加' : '口座を編集'}</h2>
      <div class="form-grid">
        <label>口座の名前（例：SBI証券 NISA、楽天銀行）<input type="text" name="name" required value="${esc(a.name)}"></label>
        <label>種類
          <select name="type">${ACCOUNT_TYPES.map((t) => `<option value="${t.id}" ${t.id === a.type ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
        </label>
        <label>金融機関名（任意）<input type="text" name="institution" value="${esc(a.institution)}"></label>
        <label>メモ（任意）<input type="text" name="note" value="${esc(a.note)}"></label>
        <label class="check"><input type="checkbox" name="active" ${a.active ? 'checked' : ''}> 入力画面に表示する</label>
      </div>
      <p class="muted">負債（ローンなど）は残高をプラスの数字で入力すると、総資産から差し引かれます。</p>
      ${dialogActions(isNew)}
    `, async (fd) => {
      const item = {
        id: a.id || newId(), name: String(fd.get('name')).trim(), type: fd.get('type'),
        institution: String(fd.get('institution')).trim(), note: String(fd.get('note')),
        active: fd.get('active') === 'on',
        sortOrder: a.sortOrder || (Math.max(0, ...state.data.accounts.map((x) => x.sortOrder || 0)) + 1),
      };
      if (!item.name) { toast('口座の名前を入力してください', true); return false; }
      const ok = await run('saveAccounts', { accounts: [item] }, '保存中…', '保存しました');
      if (ok) renderSettings();
      return ok;
    }, async () => {
      const n = new Set(state.data.balances.filter((b) => b.accountId === a.id).map((b) => b.month)).size;
      const msg = `「${a.name}」を削除します。` + (n
        ? `\n\nこの口座の過去 ${n} か月分の残高の記録も削除され、過去の総資産の金額も変わります。\n過去の記録を残したい場合は「キャンセル」を押して、「入力画面に表示する」のチェックを外してください。`
        : '') + '\n\n削除してよろしいですか？';
      if (!confirm(msg)) return false;
      const ok = await run('deleteAccount', { id: a.id }, '削除中…', '削除しました');
      if (ok) renderSettings();
      return ok;
    });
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
      if (raw) { try { return JSON.parse(raw); } catch (e) { /* 作り直す */ } }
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
      return { accounts, balances, points, pointBalances };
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
    state.data = { accounts: [], balances: [], points: [], pointBalances: [] };
    destroyCharts();
    ['#view-home', '#view-input', '#view-settings'].forEach((id) => { $(id).innerHTML = ''; });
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
    $('#tabs').hidden = true;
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
    $('#tabs').hidden = false;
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

  window.addEventListener('hashchange', () => { if (!$('#tabs').hidden) route(); });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!$('#tabs').hidden) route(); });
  if (DEMO) $('#demo-banner').hidden = false;
  else Auth.load();
  start();
})();
