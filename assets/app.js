/* HotRadar 正式站点 · 数据层 + 渲染层
   数据源：data/snapshot.json（榜单）与 data/trend.json（时序）
   所有列表、数字、曲线都来自这两份文件，页面内不内置任何手写榜单。 */

const HR = {
  snap: null, trend: null, series: {}, plats: {}, domains: {}, status: null,
  ok: false, error: null,

  async load() {
    try {
      const r = await fetch('data/snapshot.json', { cache: 'no-store' });
      if (!r.ok) throw new Error('snapshot.json HTTP ' + r.status);
      this.snap = await r.json();
      const t = await fetch('data/trend.json', { cache: 'no-store' }).catch(() => null);
      this.trend = t && t.ok ? await t.json() : { series: {} };
      this.series = this.trend.series || {};
      (this.snap.platforms || []).forEach((p) => { this.plats[p.id] = p; });
      (this.snap.domains || []).forEach((d) => { this.domains[d.id] = d; });
      this.status = this.snap.status || null;
      this.ok = Array.isArray(this.snap.clusters) && this.snap.clusters.length > 0;
      if (!this.ok) this.error = 'snapshot.json 中没有事件簇数据';
    } catch (e) {
      this.ok = false;
      this.error = String(e.message || e);
    }
    return this;
  },

  cluster(key) { return (this.snap.clusters || []).find((c) => c.trendKey === key || c.id === key); },
  points(key) { return (this.series[key] && this.series[key].points) || []; },
};

/* ---------------- 格式化 ---------------- */
const fmt = (n) => (n == null || !isFinite(n) ? '—' : Number(n).toLocaleString('zh-CN'));
const one = (n) => (n == null || !isFinite(n) ? '—' : (Math.round(n * 10) / 10).toFixed(1));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pname = (id) => (HR.plats[id] && HR.plats[id].name) || id;
const pcolor = (id) => (HR.plats[id] && HR.plats[id].color) || '#7c869b';
const pshort = (id) => (HR.plats[id] && HR.plats[id].short) || (HR.plats[id] && HR.plats[id].name) || id;

function hotText(p) {
  if (p.hotText) return p.hotText;
  if (p.rawHot) return p.rawHot >= 1e8 ? (p.rawHot / 1e8).toFixed(1) + ' 亿' : p.rawHot >= 1e4 ? (p.rawHot / 1e4).toFixed(1) + ' 万' : String(p.rawHot);
  return '';
}
function timeCN(ms) {
  const d = new Date(ms + 8 * 3600e3);
  return d.toISOString().slice(11, 16);
}

/* ---------------- 小图 ---------------- */
function sparkSVG(vals, color) {
  const v = (vals || []).filter((x) => isFinite(x));
  if (v.length < 2) return '<span style="color:var(--muted);font-size:10px">样本不足</span>';
  const W = 78, H = 26, max = Math.max(...v), min = Math.min(...v);
  const pts = v.map((y, i) => [i * W / (v.length - 1), H - 3 - ((y - min) / ((max - min) || 1)) * (H - 6)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const a = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" class="spark" preserveAspectRatio="none" aria-hidden="true">
    <path d="${d} L ${W} ${H} L 0 ${H} Z" fill="${color}" opacity=".10"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="2" fill="${color}"/></svg>`;
}

/* 折线图：yMode='rank' 时纵轴反向（1 名在顶部） */
function lineChart(el, o) {
  const W = o.w || 720, H = o.h || 200;
  const pad = { t: 16, r: 18, b: 24, l: 36 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const labels = o.labels || [];
  const n = labels.length;
  if (!n) { el.innerHTML = '<div class="empty" style="padding:26px"><p>暂无采样点</p></div>'; return; }
  const inv = o.yMode === 'rank';
  const all = o.series.flatMap((s) => s.v.filter((x) => isFinite(x)));
  if (!all.length) { el.innerHTML = '<div class="empty" style="padding:26px"><p>暂无可用数据</p></div>'; return; }
  const vmax = inv ? Math.max(...all) : 100, vmin = inv ? 1 : 0;
  const X = (i) => pad.l + (n === 1 ? iw / 2 : i * iw / (n - 1));
  const Y = (v) => {
    const t = (v - vmin) / ((vmax - vmin) || 1);
    return inv ? pad.t + t * ih : pad.t + ih - t * ih;
  };
  const ticks = inv
    ? Array.from({ length: 4 }, (_, i) => Math.round(1 + (vmax - 1) * i / 3))
    : [0, 25, 50, 75, 100];
  let g = '';
  ticks.forEach((t) => {
    const y = Y(t).toFixed(1);
    g += `<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="rgba(255,255,255,.06)"/>`;
    g += `<text x="${pad.l - 8}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#6b7487">${t}</text>`;
  });
  labels.forEach((lb, i) => {
    if (n > 8 && i % Math.ceil(n / 6) !== 0 && i !== n - 1) return;
    g += `<text x="${X(i).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="9.5" fill="#6b7487">${esc(lb)}</text>`;
  });
  let defs = '';
  o.series.forEach((s, si) => {
    const pts = [];
    s.v.forEach((v, i) => { if (isFinite(v)) pts.push([X(i), Y(v), i]); });
    if (!pts.length) return;
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    if (s.area) {
      defs += `<linearGradient id="hrg${si}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${s.c}" stop-opacity=".32"/>
        <stop offset="100%" stop-color="${s.c}" stop-opacity="0"/></linearGradient>`;
      g += `<path d="${d} L ${pts[pts.length - 1][0].toFixed(1)} ${pad.t + ih} L ${pts[0][0].toFixed(1)} ${pad.t + ih} Z" fill="url(#hrg${si})"/>`;
    }
    g += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${s.w || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    const last = pts[pts.length - 1];
    g += `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.8" fill="${s.c}"/>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="排名变化曲线"><defs>${defs}</defs>${g}</svg>`;
}

/* ---------------- 榜单行 ---------------- */
function tierTag(t) {
  const tier = t.tier || 'C';
  return `<span class="tag tier-${tier}">${tier}</span>`;
}
function deltaHTML(c) {
  const d = c.deltaPrev;
  if (c.samples < 2) return '<span class="delta na" title="采样不足，暂无基线">—</span>';
  if (d === 0) return '<span class="delta flat" title="与上一轮持平">0</span>';
  const up = d > 0;
  return `<span class="delta ${up ? 'up' : 'down'}">${up ? '▲' : '▼'}${Math.abs(d)}</span>`;
}
function platChips(plats, max) {
  const list = (plats || []).slice(0, max || 6);
  if (!list.length) return '<span class="pl">—</span>';
  return list.map((p) => `<span class="pl"><i style="background:${p.color || pcolor(p.id)}"></i>${pname(p.id).replace('哔哩哔哩', 'B站').replace('今日头条', '头条')}<b style="opacity:.75;margin-left:2px">#${p.rank}</b></span>`).join('');
}
/* 类名必须与 app.css 的定义一致：breakout / cross / solo
   历史上首页输出过 break / dom（无对应样式），已统一，CSS 侧保留别名兜底 */
function bucketTag(c) {
  if (c.platformCount >= 3) return '<span class="tag breakout">破圈</span>';
  if (c.platformCount === 2) return '<span class="tag cross">跨平台</span>';
  return '<span class="tag solo">平台独占</span>';
}

function boardRow(c, opt = {}) {
  const pts = HR.points(c.trendKey).map((p) => p.r);
  const spark = sparkSVG(pts, '#ff8a3d');
  const weak = c.platformCount === 1 && c.members <= 2;
  return `<a class="row ${opt.rank <= 3 ? 's' + opt.rank : ''}" href="topic.html?k=${encodeURIComponent(c.trendKey)}">
    <div class="rank">${opt.rank}</div>
    <div class="tk">
      <div class="t-title">${esc(c.title)} <span class="tier ${c.tier || 'C'}">${c.tier || 'C'}</span></div>
      <div class="t-meta">
        ${bucketTag(c)}
        <span>${esc(c.domainName || '')}</span>
        ${weak ? '<span class="tag weak">置信度低</span>' : ''}
        ${c.consensus != null ? `<span>σ ${one(c.consensus)}</span>` : ''}
        <span>${c.platformCount} 平台</span>
      </div>
    </div>
    <div class="plats">${platChips(c.platforms, 6)}</div>
    <div class="c-trend" title="${pts.length >= 2 ? pts.length + ' 个采样点' : '采样中'}">${spark}</div>
    <div class="score">${one(c.score)}</div>
    <div class="c-delta">${deltaHTML(c)}</div>
  </a>`;
}

function boardHead() {
  return `<div class="head-row">
    <div>#</div><div>主题簇</div><div class="h-plat">平台位次</div><div class="h-spark">位次走势</div><div class="c-score">Heat</div><div class="h-delta">Δ</div>
  </div>`;
}

function emptyState(title, msg) {
  return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(msg)}</p></div>`;
}

/* ---------------- 壳 ---------------- */
const NAV = [['index.html', '主榜'], ['changes.html', '变化'], ['cross.html', '跨平台'], ['domains.html', '领域'], ['search.html', '搜索']];

function statusLine() {
  if (!HR.status) return '';
  const ok = HR.status.okCount, total = HR.status.total;
  const cls = HR.status.stale ? 'bad' : ok < total ? 'warn' : '';
  const text = HR.status.stale ? '数据陈旧' : ok < total ? `降级 ${ok}/${total}` : '全部源正常';
  return `<div class="live"><span class="dot ${cls}"></span>${text}</div>`;
}

function topbar(active) {
  return `<header class="topbar"><div class="topbar-in">
    <a class="brand" href="index.html"><span class="dot"></span>HotRadar<small>跨平台破圈探测</small></a>
    <nav class="nav">${NAV.map(([h, l]) => `<a href="${h}" class="${l === active ? 'on' : ''}">${l}</a>`).join('')}</nav>
    <a class="searchbox" href="search.html">⌕ <span>搜主题 / 领域</span><kbd>/</kbd></a>
    ${statusLine()}
  </div></header>`;
}

function tabbar(active) {
  return `<nav class="tabbar">${NAV.map(([h, l]) => `<a href="${h}" class="${l === active ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
}

function mount(active) {
  const app = document.getElementById('app');
  if (!app) return;
  app.insertAdjacentHTML('afterbegin', topbar(active));
  document.body.insertAdjacentHTML('beforeend', tabbar(active));
  const meta = document.querySelector('[data-generated]');
  if (meta && HR.snap) meta.textContent = HR.snap.generatedAt;
}

function statusBanner() {
  const s = HR.snap && HR.snap.status;
  if (!s) return '';
  if (s.stale) return `<div class="banner bad"><div>⚠</div><div><b>数据陈旧：</b>最近一次采集可用平台仅 ${s.okCount}/${s.total}，当前展示的是上一份有效快照（${esc(HR.snap.generatedAt)}）。</div></div>`;
  if (s.degraded) return `<div class="banner warn"><div>⚠</div><div><b>降级运行：</b>${s.total - s.okCount} 个平台本轮采集失败，缺失平台不计入排名，榜单覆盖度低于正常水平。</div></div>`;
  return '';
}

function failBanner() {
  return `<div class="banner bad"><div>⚠</div><div><b>数据加载失败：</b>${esc(HR.error || '未知错误')}。请确认 data/snapshot.json 存在且通过 HTTP 访问（file:// 会被浏览器拦截）。</div></div>`;
}
