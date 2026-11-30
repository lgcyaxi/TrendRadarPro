// TrendRadarPro dashboard — browser client.
//
// This is compiled SEPARATELY from the node library (see packages/core/tsup.config.ts:
// a second `iife` target with DOM lib), then inlined into the HTML shell by
// getDashboardHtml(). It used to live as an escaped template-string inside
// dashboard.ts with zero type-checking; it's now a real module so the compiler
// (and the typed API contracts below) catch client/server drift.

// ---- Typed API response contracts (the server JSON shapes) ----
interface StatusInfo {
  totalItems: number;
  totalDates: number;
  dbSizeBytes: number;
}
interface CrawlRecord {
  crawlDate: string;
  crawlTime: string;
  totalItems: number;
}
interface StatusResponse {
  info: StatusInfo;
  crawlRecords: CrawlRecord[];
}
interface PlatformStat {
  platformName: string;
  itemCount: number;
}
interface KeywordStat {
  word: string;
  count: number;
  position: number;
}
interface NewsRow {
  title: string;
  url: string;
  platform: string;
  rank: number;
  crawlCount: number;
  isNew: boolean;
}
interface ArticleRow {
  title: string;
  url: string;
  platformName: string;
  rank: number;
  contentText: string;
  wordCount: number;
  status: string;
  errorMessage: string;
}
interface RaceItem {
  rank: number;
  title: string;
  platform: string;
}
interface RaceSnapshot {
  time: string;
  items: RaceItem[];
}
interface RaceData {
  platforms: string[];
  snapshots: RaceSnapshot[];
}
interface BreakoutItem {
  title: string;
  url: string;
  platform: string;
  latestRank: number;
  previousRank: number | null;
  change: number;
  returning: boolean;
}
interface BreakoutResponse {
  date: string;
  latestTime: string | null;
  previousTime: string | null;
  climbers: BreakoutItem[];
  newEntries: BreakoutItem[];
}
interface TrendSummary {
  period: 'day' | 'week' | 'month';
  startDate: string;
  endDate: string;
  newsItems: number;
  rssItems: number;
  totalItems: number;
  platforms: Array<{ platformName: string; itemCount: number }>;
  topNews: Array<{
    title: string;
    url: string;
    platformName: string;
    appearances: number;
    bestRank: number;
    averageRank: number;
  }>;
}
interface Capabilities {
  console: 'review' | 'admin';
  mode: 'review' | 'admin';
  configWrite: boolean;
  dbWrite: boolean;
  aiAnalysisEnabled: boolean;
  manualAiInsights: boolean;
}
interface AIInsightSnapshot {
  period: string;
  startDate: string;
  endDate: string;
  content: string;
  model: string;
  tokensUsed: number;
  generatedAt: string;
}
interface DbHealth {
  diagnostics: {
    files: { databaseBytes: number; walBytes: number; sharedMemoryBytes: number };
    journalMode: string;
    freeListPages: number;
    fragmentationPercent: number;
    indexCount: number;
    lastCheck: {
      quickCheck: string;
      checkedAt: string;
      durationMs: number;
      tables: Record<string, number>;
    } | null;
  };
}
interface SearchItem {
  title: string;
  url: string;
  source: string;
}
interface SearchResult {
  items: SearchItem[];
}
interface DuplicateGroup {
  count: number;
  items: Array<{ title: string; platformId: string }>;
}
type ConfigData = Record<string, Record<string, unknown>>;

// ---- DOM + error helpers ----
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const $input = (id: string): HTMLInputElement => document.getElementById(id) as HTMLInputElement;
const $select = (id: string): HTMLSelectElement => document.getElementById(id) as HTMLSelectElement;
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function escHtml(s: unknown): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function safeUrl(u: unknown): string {
  if (!u || typeof u !== 'string') return '#';
  const s = u.trim().toLowerCase();
  return s.indexOf('http://') === 0 || s.indexOf('https://') === 0 ? u : '#';
}

// --- Theme ---
const root = document.documentElement;
const savedTheme =
  localStorage.getItem('tr_theme') ||
  (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
root.dataset.theme = savedTheme;
$('theme-btn').addEventListener('click', () => {
  const t = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = t;
  localStorage.setItem('tr_theme', t);
});

// --- Toast ---
function toast(msg: string, type: 'ok' | 'err' = 'ok'): void {
  const el = $('toast');
  el.textContent = msg;
  el.className = `toast show ${type}`;
  setTimeout(() => {
    el.className = 'toast';
  }, 3000);
}

// --- API helpers ---
function getToken(): string {
  try {
    const url = new URL(window.location.href);
    const key = `tr-token:${url.pathname}`;
    const t = url.searchParams.get('token');
    if (t) {
      sessionStorage.setItem(key, t);
      url.searchParams.delete('token');
      history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      return t;
    }
    return sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
}
function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const h: Record<string, string> = extra ?? {};
  const t = getToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}
// Serving prefix injected by the shell when the dashboard is mounted under a
// reverse-proxy sub-path (see getDashboardHtml). Empty on a dedicated origin,
// so one bundle serves both. Every path below is root-absolute, so it must go
// through u() — an unprefixed call escapes the mount and hits whatever owns
// /api on that host.
const BASE: string = (window as unknown as { __TR_BASE__?: string }).__TR_BASE__ ?? '';
function u(path: string): string {
  return BASE + path;
}

// --- Routes ---
const ROUTES = ['overview', 'trends', 'news', 'settings', 'system'] as const;
type Route = (typeof ROUTES)[number];
const loadedRoutes = new Set<Route>();
let currentTrendPeriod: TrendSummary['period'] = 'day';
let capabilities: Capabilities = {
  console: 'review',
  mode: 'review',
  configWrite: false,
  dbWrite: false,
  aiAnalysisEnabled: false,
  manualAiInsights: false,
};

const SETTINGS_SECTIONS = [
  { id: 'app', slug: 'general', label: 'General', description: 'Timezone and logging.' },
  {
    id: 'platforms',
    slug: 'sources',
    label: 'Sources',
    description: 'Hot-list providers, platforms, and RSS feeds.',
  },
  {
    id: 'report',
    slug: 'reports',
    label: 'Reports',
    description: 'Report regions, ordering, and scoring.',
  },
  {
    id: 'ai',
    slug: 'ai',
    label: 'AI',
    description: 'OpenAI-compatible analysis endpoint and limits.',
  },
  {
    id: 'notification',
    slug: 'notifications',
    label: 'Notifications',
    description: 'Delivery channels and message batching.',
  },
  {
    id: 'timeline',
    slug: 'schedule',
    label: 'Schedule',
    description: 'Crawl, analyze, and push windows.',
  },
  {
    id: 'keywords',
    slug: 'keywords',
    label: 'Keywords',
    description: 'Keyword groups and filters.',
  },
  {
    id: 'maintenance',
    slug: 'maintenance',
    label: 'Maintenance',
    description: 'Permission-gated database maintenance operations.',
  },
] as const;
type SettingSection = (typeof SETTINGS_SECTIONS)[number];

function settingFromHash(): SettingSection {
  const slug = location.hash.match(/^#\/settings\/([a-z-]+)/)?.[1];
  return SETTINGS_SECTIONS.find((section) => section.slug === slug) ?? SETTINGS_SECTIONS[0];
}

function routeFromHash(): Route {
  const match = location.hash.match(/^#\/(overview|trends|news|settings|system)(?:\/[a-z-]+)?$/);
  const route = (match?.[1] as Route | undefined) ?? 'overview';
  const availableRoutes: Route[] =
    capabilities.console === 'admin'
      ? ['overview', 'trends', 'news', 'settings', 'system']
      : ['overview', 'trends', 'news'];
  return availableRoutes.includes(route) ? route : 'overview';
}

function normalizeRoute(): Route {
  const route = routeFromHash();
  const settingSuffix = route === 'settings' ? `/${settingFromHash().slug}` : '';
  const canonicalHash = `#/${route}${settingSuffix}`;
  if (location.hash !== canonicalHash) {
    history.replaceState(null, '', `${location.pathname}${location.search}${canonicalHash}`);
  }
  return route;
}

async function loadRouteData(route: Route, force = false): Promise<void> {
  if (!force && loadedRoutes.has(route)) return;
  loadedRoutes.add(route);

  if (route === 'overview') {
    await Promise.allSettled([
      loadStatus(),
      loadPlatforms(),
      loadKeywords(),
      loadOverviewAi(),
      loadBreakout(),
    ]);
  } else if (route === 'trends') {
    await Promise.allSettled([
      loadRace(),
      loadTrendSummary(currentTrendPeriod, force),
      loadBreakout(),
    ]);
  } else if (route === 'news') {
    await Promise.allSettled([loadNews(), loadArticles()]);
  } else if (route === 'settings') {
    await loadConfig();
  } else {
    await loadDbHealth();
  }
}

async function renderRoute(force = false): Promise<void> {
  const activeRoute = normalizeRoute();
  if (activeRoute !== 'trends') raceStop();

  for (const page of document.querySelectorAll<HTMLElement>('.page')) {
    page.classList.toggle('active', page.dataset.page === activeRoute);
  }
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.nav-link')) {
    if (link.dataset.route === activeRoute) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  const activePage = document.querySelector<HTMLElement>(`#page-${activeRoute}`);
  activePage?.focus({ preventScroll: true });

  try {
    await loadRouteData(activeRoute, force);
    if (activeRoute === 'settings') selectSettingSection(settingFromHash().slug);
  } catch (e) {
    toast(`Load error: ${errMsg(e)}`, 'err');
    console.error(e);
  }
}

async function api<T>(path: string): Promise<T> {
  const res = await fetch(u(path), { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}
async function apiPatch<T = unknown>(path: string, body: unknown): Promise<T> {
  const res = await fetch(u(path), {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}
async function apiPost<T = unknown>(path: string, body: unknown): Promise<T> {
  const res = await fetch(u(path), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}
async function apiPut<T = unknown>(path: string, body: unknown): Promise<T> {
  const res = await fetch(u(path), {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

async function loadCapabilities(): Promise<void> {
  capabilities = await api<Capabilities>('/api/capabilities');
  document.body.dataset.console = capabilities.console;
  $('settings-mode-note').classList.toggle(
    'show',
    capabilities.console === 'admin' && !capabilities.configWrite,
  );
  mountAdminAiControls();
}

function ensureAdminAiButton(
  contentId: string,
  action: 'overview',
  label: string,
): HTMLButtonElement | null {
  const header = $(contentId).closest('.card')?.querySelector('.section-hd');
  if (!header) return null;
  const existing = header.querySelector<HTMLButtonElement>(`[data-ai-action="${action}"]`);
  if (existing) return existing;

  const button = document.createElement('button');
  button.className = 'btn btn-accent btn-sm';
  button.type = 'button';
  button.dataset.aiAction = action;
  button.textContent = label;
  header.appendChild(button);
  return button;
}

function mountAdminAiControls(): void {
  const shouldMount = capabilities.console === 'admin' && capabilities.manualAiInsights;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-ai-action]')) {
    if (!shouldMount) button.remove();
  }
  if (!shouldMount) return;

  ensureAdminAiButton('overview-ai-content', 'overview', 'Generate summary');
}

function renderAiInline(value: string): string {
  const escaped = escHtml(value);
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      (_match, label: string, url: string) =>
        `<a href="${escHtml(safeUrl(url))}" target="_blank" rel="noopener">${label}</a>`,
    );
}

function renderAiMarkdown(content: string): string {
  const source = content
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .trim();
  const lines = source.split(/\r?\n/);
  const html: string[] = [];
  let paragraph: string[] = [];
  let unordered: string[] = [];
  let ordered: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    html.push(`<p>${renderAiInline(paragraph.join(' '))}</p>`);
    paragraph = [];
  };
  const flushLists = () => {
    if (unordered.length) {
      html.push(`<ul>${unordered.map((item) => `<li>${renderAiInline(item)}</li>`).join('')}</ul>`);
      unordered = [];
    }
    if (ordered.length) {
      html.push(`<ol>${ordered.map((item) => `<li>${renderAiInline(item)}</li>`).join('')}</ol>`);
      ordered = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushLists();
      continue;
    }

    const heading = line.match(/^(#{2,4})\s+(.+)$/);
    const bullet = line.match(/^[-*]\s+(.+)$/);
    const number = line.match(/^\d+[.)]\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushLists();
      html.push(`<h3>${renderAiInline(heading[2] ?? '')}</h3>`);
    } else if (bullet) {
      flushParagraph();
      unordered.push(bullet[1] ?? '');
    } else if (number) {
      flushParagraph();
      ordered.push(number[1] ?? '');
    } else {
      flushLists();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushLists();
  return html.join('');
}

function renderOverviewAi(snapshot: AIInsightSnapshot | null): void {
  const content = $('overview-ai-content');
  const meta = $('overview-ai-meta');
  if (!snapshot) {
    content.textContent = capabilities.aiAnalysisEnabled
      ? 'No AI overview has been generated yet.'
      : 'AI overview is unavailable because AI analysis is disabled.';
    meta.textContent = '—';
    return;
  }

  content.innerHTML = renderAiMarkdown(snapshot.content);
  meta.textContent = `${snapshot.period.toUpperCase()} · ${snapshot.startDate} → ${snapshot.endDate} · ${snapshot.model} · ${new Date(snapshot.generatedAt).toLocaleString()}`;
}

async function loadOverviewAi(): Promise<void> {
  const { snapshot } = await api<{ snapshot: AIInsightSnapshot | null }>('/api/ai/insights');
  renderOverviewAi(snapshot);
}

// --- Breakout movers (Rising Fast / New Entries) ---
function breakoutRow(item: BreakoutItem, kind: 'climber' | 'entry'): string {
  const badge =
    kind === 'climber'
      ? `<span class="badge badge-up">+${item.change}</span>`
      : item.returning
        ? '<span class="badge badge-return">BACK</span>'
        : '<span class="badge badge-entry">NEW</span>';
  return `<div class="trend-item">
    <a href="${escHtml(safeUrl(item.url))}" target="_blank" rel="noopener">${escHtml(item.title)}</a>
    <span class="trend-item-meta">${badge} #${item.latestRank} · ${escHtml(item.platform)}</span>
  </div>`;
}

async function loadBreakout(): Promise<void> {
  const data = await api<BreakoutResponse>(`/api/breakout?date=${encodeURIComponent(currentDate)}`);
  const waiting = !data.previousTime;
  const windowLabel = data.previousTime
    ? `${data.previousTime} → ${data.latestTime}`
    : 'Needs 2+ snapshots';
  $('breakout-window').textContent = windowLabel;
  $('breakout-window-new').textContent = windowLabel;
  $('movers-window').textContent = windowLabel;

  const emptyClimbers = waiting
    ? '<div class="empty">Waiting for the next crawl snapshot…</div>'
    : '<div class="empty">No climbers in this window.</div>';
  const emptyEntries = waiting
    ? '<div class="empty">Waiting for the next crawl snapshot…</div>'
    : '<div class="empty">No new entries in this window.</div>';
  $('breakout-climbers').innerHTML = data.climbers.length
    ? data.climbers.map((i) => breakoutRow(i, 'climber')).join('')
    : emptyClimbers;
  $('breakout-new').innerHTML = data.newEntries.length
    ? data.newEntries.map((i) => breakoutRow(i, 'entry')).join('')
    : emptyEntries;

  const merged: Array<BreakoutItem & { kind: 'climber' | 'entry' }> = [
    ...data.climbers.map((i) => ({ ...i, kind: 'climber' as const })),
    ...data.newEntries.map((i) => ({ ...i, kind: 'entry' as const })),
  ]
    .sort((a, b) => b.change - a.change || a.latestRank - b.latestRank)
    .slice(0, 3);
  $('overview-movers').innerHTML = merged.length
    ? merged.map((i) => breakoutRow(i, i.kind)).join('')
    : '<div class="empty">No movement detected yet today.</div>';
}

// Platform colors pool
const COLORS = [
  '#6366f1',
  '#22c55e',
  '#f59e0b',
  '#ef4444',
  '#06b6d4',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#84cc16',
  '#3b82f6',
  '#a855f7',
];
function platformColor(name: string, idx: number): string {
  const hash = Array.from(name).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
  return COLORS[Math.abs(hash) % COLORS.length] || COLORS[idx % COLORS.length];
}

// --- Date picker ---
let currentDate = '';
const datePicker = document.getElementById('date-picker') as HTMLSelectElement;

async function loadDates(): Promise<void> {
  const dates = await api<string[]>('/api/dates');
  datePicker.innerHTML = '';
  if (!dates.length) {
    const opt = document.createElement('option');
    opt.textContent = 'No data';
    datePicker.appendChild(opt);
    return;
  }
  for (const d of dates) {
    const opt = document.createElement('option');
    opt.value = d;
    opt.textContent = d;
    datePicker.appendChild(opt);
  }
  currentDate = dates[0];
  datePicker.value = currentDate;
}

datePicker.addEventListener('change', () => {
  currentDate = datePicker.value;
  loadDateData().catch((e) => {
    toast(`Load error: ${errMsg(e)}`, 'err');
  });
});

// --- Status / stats ---
async function loadStatus(): Promise<void> {
  const { info, crawlRecords } = await api<StatusResponse>('/api/status');
  $('stat-total').textContent = info.totalItems.toLocaleString();
  $('stat-dates').textContent = `${info.totalDates} dates`;
  $('stat-platforms').textContent = '—';
  $('stat-dbsize').textContent = `${(info.dbSizeBytes / 1024).toFixed(0)} KB db`;

  // Crawl timeline
  const ct = $('crawl-timeline');
  if (!crawlRecords.length) {
    ct.innerHTML = '<div class="empty">No crawl records</div>';
    return;
  }
  ct.innerHTML = crawlRecords
    .map((r) => {
      const latest = r.crawlDate === crawlRecords[0]?.crawlDate;
      return `<div class="crawl-item">
      <span class="crawl-dot" style="${latest ? '' : 'background:var(--text3)'}"></span>
      <span class="crawl-info"><strong>${r.crawlDate}</strong> ${r.crawlTime} — ${r.totalItems} items</span>
    </div>`;
    })
    .join('');

  // Update last crawl stat
  if (crawlRecords[0]) {
    $('stat-crawl-time').textContent = crawlRecords[0].crawlTime;
    $('stat-crawl-date').textContent = crawlRecords[0].crawlDate;
  }
}

// --- Platform bars ---
async function loadPlatforms(): Promise<void> {
  const stats = await api<PlatformStat[]>(`/api/platforms?date=${currentDate}`);
  const el = $('platform-bars');
  $('stat-platforms').textContent = String(stats.length);
  $('stat-today').textContent = stats
    .reduce((total, stat) => total + stat.itemCount, 0)
    .toLocaleString();
  if (!stats.length) {
    el.innerHTML = '<div class="empty">No platform data</div>';
    return;
  }
  const max = stats[0].itemCount;
  el.innerHTML = stats
    .map((s, i) => {
      const pct = max > 0 ? ((s.itemCount / max) * 100).toFixed(1) : '0';
      const color = platformColor(s.platformName, i);
      return `<div class="bar-row">
      <span class="bar-label" title="${escHtml(s.platformName)}">${escHtml(s.platformName)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${color}"></div></div>
      <span class="bar-val">${s.itemCount}</span>
    </div>`;
    })
    .join('');
}

// --- Keywords ---
async function loadKeywords(): Promise<void> {
  const el = $('keyword-bars');
  $('kw-date').textContent = currentDate;
  const stats = await api<KeywordStat[]>(`/api/keywords?date=${currentDate}`);
  if (!stats.length) {
    el.innerHTML =
      '<div class="empty">No keyword data. <a href="#/settings">Configure keywords</a></div>';
    return;
  }
  const max = stats[0].count;
  el.innerHTML = stats
    .slice(0, 20)
    .map((s) => {
      const pct = max > 0 ? ((s.count / max) * 100).toFixed(1) : '0';
      return `<div class="bar-row">
      <span class="bar-label" title="${escHtml(s.word)}">${s.position}. ${escHtml(s.word)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:var(--accent)"></div></div>
      <span class="bar-val">${s.count}</span>
    </div>`;
    })
    .join('');
}

// --- Top News table ---
async function loadNews(): Promise<void> {
  const items = await api<NewsRow[]>(`/api/news?date=${currentDate}&limit=30`);
  const el = $('news-table');
  $('news-count').textContent = `${items.length} items`;
  if (!items.length) {
    el.innerHTML = '<div class="empty">No news for this date</div>';
    return;
  }
  el.innerHTML = `<table class="tbl">
    <thead><tr><th>#</th><th>Title</th><th>Platform</th><th>Rank</th><th>Crawls</th></tr></thead>
    <tbody>${items
      .map((item, i) => {
        const rankClass =
          item.rank === 1 ? 'gold' : item.rank === 2 ? 'silver' : item.rank === 3 ? 'bronze' : '';
        const badges = item.isNew ? '<span class="badge badge-new">new</span> ' : '';
        const title = item.url
          ? `<a href="${escHtml(safeUrl(item.url))}" target="_blank" rel="noopener">${escHtml(item.title)}</a>`
          : escHtml(item.title);
        return `<tr>
        <td><span class="rank-badge ${rankClass}">${i + 1}</span></td>
        <td>${badges}${title}</td>
        <td>${escHtml(item.platform)}</td>
        <td>${item.rank}</td>
        <td>${item.crawlCount}</td>
      </tr>`;
      })
      .join('')}</tbody>
  </table>`;
}

async function loadArticles(): Promise<void> {
  const articles = await api<ArticleRow[]>(`/api/articles?date=${encodeURIComponent(currentDate)}`);
  $('article-count').textContent = `${articles.length} stored`;
  const container = $('article-list');
  container.innerHTML = articles.length
    ? articles
        .map((article) => {
          const body =
            article.status === 'success'
              ? article.contentText.slice(0, 360) + (article.contentText.length > 360 ? '…' : '')
              : `Fetch failed: ${article.errorMessage}`;
          return `<article class="article-item">
            <a href="${escHtml(safeUrl(article.url))}" target="_blank" rel="noopener">${escHtml(article.title)}</a>
            <div class="article-excerpt">${escHtml(body)}</div>
            <div class="article-meta">${escHtml(article.platformName)} · #${article.rank} · ${article.wordCount} words · ${article.status}</div>
          </article>`;
        })
        .join('')
    : '<div class="empty">No article bodies stored. Enable bounded article fetching in Settings → Reports.</div>';
}

// --- Racing bar chart ---
let raceData: RaceData | null = null;
let raceIdx = 0;
let raceTimer: ReturnType<typeof setInterval> | null = null;
let raceHasRendered = false;
const RACE_TOP = 12;
const RACE_EXIT_MS = 240;
const raceExitTimers = new WeakMap<HTMLElement, number>();

function raceDuration(): number {
  const speed = Number($select('race-speed').value);
  return Math.min(760, Math.max(260, Math.round(speed * 0.8)));
}

function raceKey(platform: string, title: string): string {
  return `${platform}::${title}`;
}

function raceStrength(rank: number): number {
  return Math.max(8, Math.round((1 / Math.max(rank, 1)) * 100));
}

function raceMovement(
  prevSnap: RaceSnapshot | null,
  prevRanks: Map<string, number>,
  key: string,
  rank: number,
): { moveClass: string; moveText: string } {
  const previousRank = prevRanks.get(key) ?? null;
  if (prevSnap && previousRank === null) return { moveClass: 'new', moveText: 'new entry' };
  if (previousRank !== null && previousRank > rank) {
    return { moveClass: 'up', moveText: `up ${previousRank - rank}` };
  }
  if (previousRank !== null && previousRank < rank) {
    return { moveClass: 'down', moveText: `down ${rank - previousRank}` };
  }
  return { moveClass: '', moveText: 'rank unchanged' };
}

function cancelRaceExit(row: HTMLElement): void {
  const timer = raceExitTimers.get(row);
  if (timer !== undefined) {
    clearTimeout(timer);
    raceExitTimers.delete(row);
  }
  row.classList.remove('exit');
  row.removeAttribute('aria-hidden');
}

function retireRaceRow(row: HTMLElement): void {
  cancelRaceExit(row);
  row.classList.add('exit');
  row.setAttribute('aria-hidden', 'true');
  raceExitTimers.set(
    row,
    window.setTimeout(() => {
      raceExitTimers.delete(row);
      row.remove();
    }, RACE_EXIT_MS),
  );
}

function createRaceRow(
  wrap: HTMLElement,
  key: string,
  targetIndex: number,
  instant: boolean,
): HTMLElement {
  const row = document.createElement('div');
  row.className = instant ? 'race-row instant' : 'race-row enter';
  row.dataset.key = key;
  row.setAttribute('role', 'listitem');
  row.style.setProperty('--race-index', String(targetIndex));
  row.innerHTML = `<span class="r-rank"></span><span class="r-label"></span><span class="r-meter"><span class="r-bar"></span></span><span class="r-strength"></span><span class="r-platform"><i class="r-dot" aria-hidden="true"></i><span></span></span>`;
  wrap.appendChild(row);
  void row.offsetWidth; // Commit the enter state before moving to the target.
  return row;
}

function renderRaceLegend(data: RaceData): void {
  const legend = $('race-legend');
  legend.innerHTML = data.platforms
    .map((platform) => {
      const color = platformColor(platform, 0);
      return `<span class="race-legend-item"><i style="background:${color}" aria-hidden="true"></i>${escHtml(platform)}</span>`;
    })
    .join('');
}

function raceStop(): void {
  if (raceTimer) {
    clearInterval(raceTimer);
    raceTimer = null;
  }
  $('race-play').textContent = '▶ Play';
}

function raceRender(): void {
  if (!raceData || !raceData.snapshots.length) return;
  const snap = raceData.snapshots[raceIdx];
  if (!snap) return;
  $('race-time').textContent = snap.time;

  const container = $('race-container');
  const topItems = [...snap.items].sort((a, b) => a.rank - b.rank).slice(0, RACE_TOP);
  const duration = raceDuration();

  let wrap = container.querySelector<HTMLElement>('.race-bar-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'race-bar-wrap';
    wrap.setAttribute('role', 'list');
    wrap.setAttribute('aria-label', 'Trending rank rows');
    container.innerHTML = '';
    container.appendChild(wrap);
  }
  container.style.setProperty('--race-duration', `${duration}ms`);

  wrap.style.setProperty('--race-count', String(topItems.length));
  const rowByKey = new Map(
    Array.from(wrap.querySelectorAll<HTMLElement>('.race-row')).map((row) => [
      row.dataset.key ?? '',
      row,
    ]),
  );
  const activeKeys = new Set(topItems.map((item) => raceKey(item.platform, item.title)));
  for (const [key, row] of rowByKey) {
    if (!activeKeys.has(key)) retireRaceRow(row);
  }
  const prevSnap = raceIdx > 0 ? raceData.snapshots[raceIdx - 1] : null;
  const prevRanks = new Map(
    (prevSnap?.items ?? []).map((item) => [raceKey(item.platform, item.title), item.rank]),
  );

  for (const [i, item] of topItems.entries()) {
    const key = raceKey(item.platform, item.title);
    const targetIndex = i;
    let row = rowByKey.get(key);
    const isNewRow = !row;
    if (!row) {
      row = createRaceRow(wrap, key, targetIndex, !raceHasRendered);
    } else {
      cancelRaceExit(row);
      row.style.setProperty('--race-index', String(targetIndex));
    }

    const strength = raceStrength(item.rank);
    const color = platformColor(item.platform, 0);
    const { moveClass, moveText } = raceMovement(prevSnap, prevRanks, key, item.rank);
    const description = `${item.title} — ${item.platform} — rank #${item.rank}, strength ${strength}, ${moveText}`;
    row.title = description;
    row.setAttribute('aria-label', description);
    const rankEl = row.querySelector('.r-rank') as HTMLElement;
    rankEl.textContent = String(item.rank);
    rankEl.className = moveClass ? `r-rank ${moveClass}` : 'r-rank';
    (row.querySelector('.r-label') as HTMLElement).textContent = item.title;
    (row.querySelector('.r-platform span') as HTMLElement).textContent = item.platform;
    (row.querySelector('.r-strength') as HTMLElement).textContent = String(strength);
    const bar = row.querySelector('.r-bar') as HTMLElement;
    bar.title = description;
    bar.style.setProperty('--race-strength', (strength / 100).toFixed(3));
    bar.style.background = color;
    (row.querySelector('.r-dot') as HTMLElement).style.background = color;

    if (isNewRow) {
      requestAnimationFrame(() => {
        row.classList.remove('enter', 'instant');
      });
    }
  }
  raceHasRendered = true;
}

async function loadRace(): Promise<void> {
  const container = $('race-container');
  container.innerHTML =
    '<div class="loading"><span class="spinner"></span> Loading race data…</div>';
  raceStop();
  raceHasRendered = false;
  $('race-legend').innerHTML = '';
  try {
    raceData = await api<RaceData>(`/api/race?date=${currentDate}`);
    renderRaceLegend(raceData);
    if (!raceData.snapshots.length) {
      container.innerHTML = '<div class="empty">No rank history for this date</div>';
      return;
    }
    raceIdx = 0;
    raceRender();
  } catch {
    container.innerHTML = '<div class="empty">Failed to load race data</div>';
  }
}

async function loadTrendSummary(period: TrendSummary['period'], force = false): Promise<void> {
  const summaryElement = $('trend-total');
  if (!force && currentTrendPeriod === period && summaryElement.textContent !== '—') return;
  currentTrendPeriod = period;

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-trend-period]')) {
    button.setAttribute('aria-selected', String(button.dataset.trendPeriod === period));
  }

  const trend = await api<TrendSummary>(
    `/api/trends?period=${period}&end=${encodeURIComponent(currentDate)}`,
  );
  summaryElement.textContent = trend.totalItems.toLocaleString();
  $('trend-range').textContent = `${trend.startDate} → ${trend.endDate}`;
  $('trend-platforms').textContent = trend.platforms.length.toLocaleString();
  $('trend-rss').textContent = trend.rssItems.toLocaleString();
  $('trend-top-name').textContent = trend.topNews[0]?.title ?? '—';
  $('trend-top-meta').textContent = trend.topNews[0]
    ? `${trend.topNews[0].appearances} appearances · best #${trend.topNews[0].bestRank}`
    : 'No ranked story yet';

  const container = $('trend-top-items');
  container.innerHTML = trend.topNews.length
    ? trend.topNews
        .map(
          (item) => `<div class="trend-item">
            <a href="${escHtml(safeUrl(item.url))}" target="_blank" rel="noopener">${escHtml(item.title)}</a>
            <span class="trend-item-meta">${escHtml(item.platformName)} · ${item.appearances}× · best #${item.bestRank} · avg #${item.averageRank}</span>
          </div>`,
        )
        .join('')
    : '<div class="empty">No persistent ranked story in this period.</div>';
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-trend-period]')) {
  button.addEventListener('click', () => {
    const period = button.dataset.trendPeriod;
    if (!period || period === currentTrendPeriod) return;
    loadTrendSummary(period as TrendSummary['period']).catch((e) => {
      toast(`Trend load failed: ${errMsg(e)}`, 'err');
    });
  });
}

function raceStart(): void {
  if (raceTimer) {
    raceStop();
    return;
  }
  if (!raceData || !raceData.snapshots.length) return;
  $('race-play').textContent = '⏸ Pause';
  const speed = Number($select('race-speed').value);
  raceTimer = setInterval(() => {
    if (!raceData) return;
    raceIdx = (raceIdx + 1) % raceData.snapshots.length;
    raceRender();
    if (raceIdx === raceData.snapshots.length - 1) raceStop();
  }, speed);
}

$('race-play').addEventListener('click', () => {
  if (raceTimer) {
    raceStop();
    return;
  }
  raceStart();
});
$select('race-speed').addEventListener('change', () => {
  if (!raceTimer) return;
  raceStop();
  raceStart();
});
$('race-prev').addEventListener('click', () => {
  if (!raceData) return;
  raceStop();
  raceIdx = Math.max(0, raceIdx - 1);
  raceRender();
});
$('race-next').addEventListener('click', () => {
  if (!raceData) return;
  raceStop();
  raceIdx = Math.min(raceData.snapshots.length - 1, raceIdx + 1);
  raceRender();
});

// --- Config editor ---
const EDITABLE_SECTIONS = ['app', 'report', 'notification', 'ai', 'platforms', 'timeline'];
// Keyed by full flattened key OR leaf — full key wins, so an ambiguous leaf like
// `mode` (report.mode = daily/… vs ai.analysis.mode = full/summary) stays distinct.
const CONFIG_ENUMS: Record<string, string[]> = {
  provider: ['deepseek', 'kimi', 'glm', 'minimax', 'custom'],
  logLevel: ['debug', 'info', 'warn', 'error'],
  mode: ['daily', 'current', 'incremental'],
  'analysis.mode': ['full', 'summary'],
  'analysis.scheduleCadence': ['once_daily', 'every_cycle'],
  displayMode: ['keyword', 'platform'],
};
// Number bounds keyed by leaf field name — the browser enforces them on the spinner;
// the server Zod-validates regardless, so this is a UX hint, not the guard.
const NUM_BOUNDS: Record<string, { min?: number; max?: number; step?: number }> = {
  sendIntervalMs: { min: 0 },
  rankThreshold: { min: 1 },
  maxNewsPerKeyword: { min: 1 },
  retentionDays: { min: 1 },
  port: { min: 1, max: 65535 },
  rank: { min: 0, max: 1, step: 0.1 },
  frequency: { min: 0, max: 1, step: 0.1 },
  hotness: { min: 0, max: 1, step: 0.1 },
};

function renderConfigVal(key: string, val: unknown): string {
  const leaf = key.split('.').pop() ?? '';
  const enumOpts = CONFIG_ENUMS[key] ?? CONFIG_ENUMS[leaf];
  if (enumOpts) {
    return `<select class="config-input" data-key="${key}">${enumOpts
      .map((o) => `<option value="${o}" ${o === val ? 'selected' : ''}>${o}</option>`)
      .join('')}</select>`;
  }
  if (typeof val === 'boolean') {
    return `<select class="config-input" data-key="${key}">
      <option value="true" ${val ? 'selected' : ''}>true</option>
      <option value="false" ${!val ? 'selected' : ''}>false</option>
    </select>`;
  }
  if (typeof val === 'number') {
    const b = NUM_BOUNDS[leaf] ?? {};
    const attrs =
      (b.min != null ? ` min="${b.min}"` : '') +
      (b.max != null ? ` max="${b.max}"` : '') +
      (b.step != null ? ` step="${b.step}"` : '');
    return `<input type="number" class="config-input" data-key="${key}"${attrs} value="${val}">`;
  }
  if (val === '***') {
    // Secret tri-state: leave blank to keep, type to set, or tick "clear" to wipe.
    return `<span class="secret-field">
      <input type="password" class="config-input" data-key="${key}" data-secret="1" placeholder="(unchanged)" value="">
      <label class="secret-clear"><input type="checkbox" data-clear="${key}"> clear</label>
    </span>`;
  }
  if (Array.isArray(val)) {
    return renderArrayEditor(key, val);
  }
  if (typeof val === 'string') {
    return `<input type="text" class="config-input" data-key="${key}" value="${escHtml(val)}">`;
  }
  return `<input type="text" class="config-input" data-key="${key}" value="${escHtml(JSON.stringify(val))}" readonly>`;
}

// Blank-row shapes for arrays that may be empty on disk (so "+ Add row" still works).
const ARRAY_TEMPLATES: Record<string, Record<string, unknown>> = {
  sources: { id: '', name: '', enabled: true },
  feeds: { id: '', name: '', url: '', maxAgeDays: 3, enabled: true },
};

function arrayFieldInput(field: string, v: unknown): string {
  if (Array.isArray(v)) {
    // Nested string array (e.g. a period's `actions`) → comma-separated text.
    return `<input type="text" data-af="${field}" data-af-arr="1" value="${escHtml(v.join(', '))}" placeholder="${field} (comma-sep)" title="${field}">`;
  }
  if (typeof v === 'boolean') {
    return `<select data-af="${field}" title="${field}"><option value="true" ${v ? 'selected' : ''}>on</option><option value="false" ${!v ? 'selected' : ''}>off</option></select>`;
  }
  if (typeof v === 'number') {
    return `<input type="number" data-af="${field}" value="${v}" title="${field}">`;
  }
  return `<input type="text" data-af="${field}" value="${escHtml(String(v ?? ''))}" placeholder="${field}" title="${field}">`;
}

function arrayRow(fields: string[], item: Record<string, unknown>): string {
  const cells = fields.map((f) => arrayFieldInput(f, item[f])).join('');
  return `<div class="array-row">${cells}<button type="button" class="array-del" title="remove">✕</button></div>`;
}

/** Editor for an array — of plain strings (comma input) or of like-shaped objects (rows). */
function renderArrayEditor(key: string, arr: unknown[]): string {
  const isObj = (x: unknown): x is Record<string, unknown> =>
    !!x && typeof x === 'object' && !Array.isArray(x);
  const leaf = key.split('.').pop() ?? '';
  // Array of plain strings (report.regionOrder, a preset's days, …) → one comma input.
  if (arr.length > 0 && arr.every((x) => typeof x === 'string')) {
    return `<input type="text" class="config-input" data-key="${key}" data-arr-str="1" value="${escHtml((arr as string[]).join(', '))}">`;
  }
  const sample = arr.find(isObj) ?? ARRAY_TEMPLATES[leaf];
  if (!sample) {
    // Unknown/empty array shape — keep the readonly JSON view rather than guess
    // (buildConfigBody skips readonly inputs, so the on-disk value is preserved).
    return `<input type="text" class="config-input" data-key="${key}" value="${escHtml(JSON.stringify(arr))}" readonly>`;
  }
  const fields = Object.keys(sample);
  const rows = arr
    .filter(isObj)
    .map((item) => arrayRow(fields, item))
    .join('');
  const blank: Record<string, unknown> = {};
  for (const f of fields) {
    const sv = sample[f];
    blank[f] = Array.isArray(sv)
      ? []
      : typeof sv === 'boolean'
        ? true
        : typeof sv === 'number'
          ? sv
          : '';
  }
  return `<div class="array-edit" data-array-key="${key}">
    <div class="array-rows">${rows}</div>
    <template class="array-tmpl">${arrayRow(fields, blank)}</template>
    <button type="button" class="btn btn-sm array-add">+ Add row</button>
  </div>`;
}

function flattenObj(obj: Record<string, unknown>, prefix = ''): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(result, flattenObj(v as Record<string, unknown>, full));
    } else {
      result[full] = v;
    }
  }
  return result;
}

function unflattenObj(flat: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [path, val] of Object.entries(flat)) {
    const parts = path.split('.');
    let cur = result;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!cur[p]) cur[p] = {};
      cur = cur[p] as Record<string, unknown>;
    }
    cur[parts[parts.length - 1]] = val;
  }
  return result;
}

/** Parse a comma-separated input into a trimmed, non-empty string array. */
function splitList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

/** Coerce one form input to its config value, or null to omit it from the patch. */
function readScalarInput(inp: HTMLInputElement, div: HTMLElement): [string, unknown] | null {
  const key = inp.dataset.key;
  if (!key) return null;
  // Readonly = display-only (unknown/complex value). Omit so the server's deepMerge
  // keeps the on-disk value — sending the JSON string would fail schema validation.
  if (inp.readOnly) return null;
  if (inp.dataset.arrStr === '1') return [key, splitList(inp.value)];
  if (inp.dataset.secret === '1') {
    const clearBox = div.querySelector(`input[data-clear="${key}"]`) as HTMLInputElement | null;
    if (clearBox?.checked) return [key, '']; // explicit clear
    if (inp.value !== '') return [key, inp.value]; // set new
    return null; // blank + not cleared → keep the stored secret
  }
  const val = inp.value;
  // Empty number → omit (unchanged); coercing '' to 0 silently wrote 0.
  if (inp.type === 'number') return val === '' ? null : [key, Number(val)];
  if (val === 'true') return [key, true];
  if (val === 'false') return [key, false];
  return [key, val]; // strings incl. '' so a cleared field actually clears
}

/** Rebuild an array editor's value from its rows, dropping fully-blank rows. */
function readArrayRows(container: HTMLElement): Array<Record<string, unknown>> {
  const arr: Array<Record<string, unknown>> = [];
  for (const row of container.querySelectorAll('.array-rows .array-row')) {
    const obj: Record<string, unknown> = {};
    for (const fi of row.querySelectorAll<HTMLInputElement>('[data-af]')) {
      const f = fi.dataset.af;
      if (!f) continue;
      if (fi.dataset.afArr === '1')
        obj[f] = splitList(fi.value); // nested string array
      else if (fi.type === 'number') obj[f] = Number(fi.value);
      else if (fi.value === 'true') obj[f] = true;
      else if (fi.value === 'false') obj[f] = false;
      else obj[f] = fi.value;
    }
    const strings = Object.values(obj).filter((x) => typeof x === 'string');
    if (strings.length === 0 || strings.some((x) => x !== '')) arr.push(obj);
  }
  return arr;
}

/** Collect the editor's inputs into a camelCase patch body, honoring secret tri-state. */
function buildConfigBody(div: HTMLElement): Record<string, unknown> {
  const flatBody: Record<string, unknown> = {};
  for (const inp of div.querySelectorAll<HTMLInputElement>('.config-input[data-key]')) {
    const entry = readScalarInput(inp, div);
    if (entry) flatBody[entry[0]] = entry[1];
  }
  // Array editors (sources / feeds / preset periods): rebuild each array from its rows.
  for (const container of div.querySelectorAll<HTMLElement>('.array-edit[data-array-key]')) {
    const arrKey = container.dataset.arrayKey;
    if (arrKey) flatBody[arrKey] = readArrayRows(container);
  }
  return unflattenObj(flatBody);
}

/** Turn an API error (possibly a JSON {issues}/{error} body) into a readable message. */
function formatConfigError(e: unknown): string {
  try {
    const parsed = JSON.parse(errMsg(e)) as {
      issues?: Array<{ path: string; message: string }>;
      error?: string;
    };
    if (parsed.issues?.length) {
      return `Invalid: ${parsed.issues.map((i) => `${i.path} — ${i.message}`).join('; ')}`;
    }
    if (parsed.error) return parsed.error;
  } catch {
    /* not JSON */
  }
  return errMsg(e);
}

function setConfigDirty(panel: HTMLElement, dirty: boolean): void {
  const save = panel.querySelector<HTMLButtonElement>('[data-section], #kw-save');
  const badge = panel.querySelector<HTMLElement>('.dirty-badge');
  if (save) save.disabled = !dirty;
  badge?.classList.toggle('show', dirty);
}

function selectSettingSection(slug: string): void {
  const section =
    SETTINGS_SECTIONS.find((candidate) => candidate.slug === slug) ?? SETTINGS_SECTIONS[0];
  if (!section) return;

  $('settings-section-title').textContent = section.label;
  $('settings-section-description').textContent = section.description;

  for (const button of document.querySelectorAll<HTMLButtonElement>('.tab-btn')) {
    const selected = button.dataset.slug === section.slug;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-selected', String(selected));
  }
  for (const panel of document.querySelectorAll<HTMLElement>('.config-section')) {
    panel.classList.toggle('active', panel.dataset.slug === section.slug);
  }

  if (section.id === 'keywords') void loadKeywordsText();
}

async function loadKeywordsText(): Promise<void> {
  const textarea = document.querySelector<HTMLTextAreaElement>('#kw-editor');
  if (!textarea || textarea.dataset.loaded === '1') return;
  try {
    const { text } = await api<{ text: string }>('/api/config/keywords');
    textarea.value = text;
    textarea.dataset.loaded = '1';
  } catch (e) {
    toast(`Load keywords failed: ${errMsg(e)}`, 'err');
  }
}

async function loadConfig(): Promise<void> {
  const config = await api<ConfigData>('/api/config');
  const tabsEl = $('config-tabs');
  const panelsEl = $('config-panels');
  tabsEl.innerHTML = '';
  panelsEl.innerHTML = '';

  const sections = SETTINGS_SECTIONS.filter(
    (section) =>
      section.id === 'keywords' ||
      section.id === 'maintenance' ||
      EDITABLE_SECTIONS.includes(section.id),
  );

  for (const section of sections) {
    if (section.id !== 'keywords' && section.id !== 'maintenance' && !(section.id in config))
      continue;
    const sec = section.id;
    const btn = document.createElement('button');
    btn.className = 'tab-btn';
    btn.id = `cfg-${sec}-tab`;
    btn.textContent = section.label;
    btn.dataset.slug = section.slug;
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-controls', `cfg-${sec}`);
    btn.addEventListener('click', () => {
      const target = `#/settings/${section.slug}`;
      if (location.hash === target) {
        selectSettingSection(section.slug);
      } else {
        location.hash = target;
      }
    });
    tabsEl.appendChild(btn);

    const div = document.createElement('div');
    div.className = 'config-section';
    div.id = `cfg-${sec}`;
    div.dataset.slug = section.slug;
    div.setAttribute('role', 'tabpanel');
    div.setAttribute('aria-labelledby', `cfg-${sec}-tab`);

    if (sec === 'keywords') {
      addKeywordsPanel(div);
    } else if (sec === 'maintenance') {
      addMaintenancePanel(div);
    } else {
      const flat = flattenObj(config[sec]);
      const rows = Object.entries(flat)
        .map(([k, v]) => `<div class="config-key">${k}</div><div>${renderConfigVal(k, v)}</div>`)
        .join('');

      div.innerHTML = `<div class="config-kv">${rows}</div>
        <div class="config-save">
          <button class="btn btn-sm" type="button" data-check="${sec}">Check</button>
          <span class="dirty-badge">Unsaved</span>
          <button class="btn btn-accent btn-sm" type="button" data-section="${sec}">
            Save ${section.label}
          </button>
        </div>`;
    }

    const checkButton = div.querySelector<HTMLElement>('[data-check]');
    checkButton?.addEventListener('click', async () => {
      try {
        await apiPost(`/api/config/${sec}/validate`, buildConfigBody(div));
        toast(`${section.label}: valid ✓`, 'ok');
      } catch (e) {
        toast(formatConfigError(e), 'err');
      }
    });

    const saveButton = div.querySelector<HTMLButtonElement>('[data-section], #kw-save');
    saveButton?.addEventListener('click', async () => {
      try {
        if (sec === 'keywords') {
          const textarea = div.querySelector<HTMLTextAreaElement>('#kw-editor');
          if (textarea) await apiPut('/api/config/keywords', { text: textarea.value });
        } else {
          await apiPatch(`/api/config/${sec}`, buildConfigBody(div));
        }
        setConfigDirty(div, false);
        $('config-restart-note').classList.add('show');
        toast(`Saved ${section.label}`, 'ok');
      } catch (e) {
        toast(formatConfigError(e), 'err');
      }
    });

    // Array editor add/remove (delegated — rows are dynamic).
    div.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const addBtn = target.closest('.array-add');
      if (addBtn) {
        const container = addBtn.closest('.array-edit');
        const tmpl = container?.querySelector('.array-tmpl') as HTMLTemplateElement | null;
        const rowsEl = container?.querySelector('.array-rows');
        if (tmpl && rowsEl) rowsEl.appendChild(tmpl.content.cloneNode(true));
        setConfigDirty(div, true);
        return;
      }
      if (target.closest('.array-del')) {
        target.closest('.array-row')?.remove();
        setConfigDirty(div, true);
      }
    });

    setConfigDirty(div, false);
    div.addEventListener('input', () => setConfigDirty(div, true));
    if (!capabilities.configWrite) {
      div.classList.add('viewer-mode');
      for (const input of div.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >('.config-input')) {
        if (input instanceof HTMLSelectElement) input.disabled = true;
        else input.readOnly = true;
      }
      for (const control of div.querySelectorAll<HTMLElement>('.array-add, .array-del')) {
        control.hidden = true;
      }
    }
    panelsEl.appendChild(div);
  }

  selectSettingSection(settingFromHash().slug);
}

/** Add the special raw keywords.txt editor panel. */
function addKeywordsPanel(panel: HTMLElement): void {
  panel.innerHTML = `<textarea class="kw-editor" id="kw-editor" spellcheck="false" aria-label="Keywords configuration" placeholder="Loading keywords.txt…"></textarea>
    <div class="config-save">
      <span class="dirty-badge">Unsaved</span>
      <button class="btn btn-accent btn-sm" type="button" id="kw-save">Save Keywords</button>
    </div>`;
}

function addMaintenancePanel(panel: HTMLElement): void {
  const actions = [
    {
      key: 'retention',
      title: 'Retention cleanup',
      description:
        'Preview, then permanently delete news and RSS rows older than the chosen number of days. This cannot be undone from the dashboard.',
      label: 'Preview and clean retention',
      danger: true,
    },
    {
      key: 'orphans',
      title: 'Remove orphaned rows',
      description:
        'Delete rank-history or source-status rows whose parent record no longer exists. Existing news rows are not selected.',
      label: 'Remove orphans',
      danger: true,
    },
    {
      key: 'trim',
      title: 'Trim rank history',
      description:
        'Keep only the most recent rank points per news item and delete older history. Current news rows remain.',
      label: 'Trim rank history',
      danger: true,
    },
    {
      key: 'checkpoint',
      title: 'Checkpoint WAL',
      description:
        'Fold the SQLite write-ahead log back into the main database. No logical records are deleted; writers can pause briefly.',
      label: 'Checkpoint WAL',
      danger: false,
    },
    {
      key: 'optimize',
      title: 'Optimize query plans',
      description:
        'Run SQLite ANALYZE and PRAGMA optimize to refresh planner statistics. No records are deleted and no VACUUM lock is taken.',
      label: 'Optimize query plans',
      danger: false,
    },
  ];

  panel.innerHTML = `
    <div class="maintenance-actions">
      ${actions
        .map(
          (action) => `<section class="maintenance-action${action.danger ? ' danger' : ''}">
            <h3>${action.title}</h3>
            <p>${action.description}</p>
            ${
              capabilities.dbWrite
                ? `<button class="btn btn-sm${action.danger ? '' : ' btn-accent'}" type="button" data-maintenance="${action.key}">${action.label}</button>`
                : ''
            }
          </section>`,
        )
        .join('')}
    </div>
    ${
      capabilities.dbWrite
        ? ''
        : '<div class="empty">Maintenance actions are disabled for this Admin service. Enable TRENDRADAR_ALLOW_DB_WRITE before running them.</div>'
    }
  `;
}

// --- Database management ---
async function loadDbHealth(): Promise<void> {
  const el = $('db-health');
  const diagnosticsEl = $('db-diagnostics');
  try {
    const h = await api<DbHealth>('/api/db/health');
    const d = h.diagnostics;
    const bytes = d.files.databaseBytes + d.files.walBytes + d.files.sharedMemoryBytes;
    $('db-size').textContent = `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    el.innerHTML = d.lastCheck
      ? Object.entries(d.lastCheck.tables)
          .map(([t, c]) => `<div class="db-stat"><span>${escHtml(t)}</span><b>${c}</b></div>`)
          .join('')
      : '<div class="empty">Run a full check to load table counts.</div>';
    diagnosticsEl.innerHTML = `
      <div class="diag-item">Journal<b>${escHtml(d.journalMode)}</b></div>
      <div class="diag-item">Free pages<b>${d.freeListPages}</b></div>
      <div class="diag-item">Fragmentation<b>${d.fragmentationPercent}%</b></div>
      <div class="diag-item">Indexes<b>${d.indexCount}</b></div>
      <div class="diag-item">Quick check<b>${escHtml(d.lastCheck?.quickCheck ?? 'Not run')}</b></div>
      <div class="diag-item">Last check<b>${escHtml(d.lastCheck ? new Date(d.lastCheck.checkedAt).toLocaleString() : 'Never')}</b></div>
    `;
  } catch {
    el.innerHTML = '<div class="empty">Failed to load</div>';
    diagnosticsEl.innerHTML = '<div class="empty">Failed to load diagnostics</div>';
  }
}
async function dbSearch(): Promise<void> {
  const q = $input('db-search').value.trim();
  const el = $('db-results');
  if (!q) {
    el.innerHTML = '';
    return;
  }
  try {
    const r = await api<SearchResult>(`/api/search?q=${encodeURIComponent(q)}`);
    el.innerHTML = r.items.length
      ? r.items
          .map(
            (i) =>
              `<div class="db-row"><a href="${escHtml(safeUrl(i.url))}" target="_blank" rel="noopener">${escHtml(i.title)}</a> <span class="src">${escHtml(i.source)}</span></div>`,
          )
          .join('')
      : '<div class="empty">No matches</div>';
  } catch (e) {
    toast(`Search failed: ${errMsg(e)}`, 'err');
  }
}
async function loadDuplicates(): Promise<void> {
  const el = $('db-results');
  try {
    const date = datePicker.value || '';
    const dups = await api<DuplicateGroup[]>(`/api/db/duplicates?date=${encodeURIComponent(date)}`);
    el.innerHTML = dups.length
      ? dups
          .map(
            (d) =>
              `<div class="db-row"><b>${d.count}×</b> ${escHtml(d.items[0].title)} <span class="src">(${d.items.map((i) => escHtml(i.platformId)).join(', ')})</span></div>`,
          )
          .join('')
      : '<div class="empty">No duplicates on this date</div>';
  } catch (e) {
    toast(`Failed: ${errMsg(e)}`, 'err');
  }
}
function pruneErr(e: unknown): string {
  return errMsg(e).indexOf('disabled') >= 0
    ? 'DB writes disabled (set TRENDRADAR_ALLOW_DB_WRITE=true)'
    : `Failed: ${errMsg(e)}`;
}
async function runPrune(action: string): Promise<void> {
  try {
    if (action === 'checkpoint') {
      if (
        !confirm(
          'Checkpoint the SQLite WAL?\n\nThis folds the write-ahead log into the main database and may briefly pause writers. No logical records are deleted.',
        )
      )
        return;
      await apiPost('/api/db/maintenance', { action: 'checkpoint' });
      toast('Checkpointed', 'ok');
      loadDbHealth();
    } else if (action === 'orphans') {
      if (
        !confirm(
          'Permanently remove orphaned rank-history and source-status rows?\n\nOnly rows whose parent news/crawl record is missing will be deleted. Existing news rows stay.',
        )
      )
        return;
      const r = await apiPost<{ rankHistory: number; sourceStatus: number }>('/api/db/prune', {
        action: 'orphans',
      });
      toast(`Removed ${r.rankHistory + r.sourceStatus} orphans`, 'ok');
      loadDbHealth();
    } else if (action === 'retention') {
      const days = prompt('Prune data older than how many days?', '30');
      if (!days) return;
      const p = await apiPost<{ newsItems: number; rssItems: number; cutoff: string }>(
        '/api/db/prune',
        { action: 'retention', days: Number(days), dryRun: true },
      );
      if (
        !confirm(
          `Will remove ${p.newsItems} news + ${p.rssItems} RSS items older than ${p.cutoff}. Proceed?`,
        )
      )
        return;
      const r = await apiPost<{ removed: number }>('/api/db/prune', {
        action: 'retention',
        days: Number(days),
      });
      toast(`Pruned ${r.removed} items`, 'ok');
      loadDbHealth();
    } else if (action === 'trim') {
      const max = prompt('Keep how many recent rank points per news item?', '50');
      const maxPerItem = Number(max);
      if (!max || !Number.isInteger(maxPerItem) || maxPerItem < 1) return;
      if (
        !confirm(
          `Trim rank history to the newest ${maxPerItem} point(s) per news item?\n\nOlder rank points are permanently deleted. News and RSS rows stay.`,
        )
      )
        return;
      const r = await apiPost<{ removed: number; maxPerItem: number }>('/api/db/prune', {
        action: 'trim',
        maxPerItem,
      });
      toast(`Trimmed ${r.removed} rank points`, 'ok');
      loadDbHealth();
    }
  } catch (e) {
    toast(pruneErr(e), 'err');
  }
}
$('db-search-btn').addEventListener('click', dbSearch);
$('db-search').addEventListener('keydown', (e) => {
  if ((e as KeyboardEvent).key === 'Enter') dbSearch();
});
$('db-dup-btn').addEventListener('click', loadDuplicates);
$('db-check-btn').addEventListener('click', async () => {
  const button = $('db-check-btn') as HTMLButtonElement;
  button.disabled = true;
  button.textContent = 'Checking…';
  try {
    const result = await apiPost<{ quickCheck: string; durationMs: number }>('/api/db/check', {});
    toast(`Quick check: ${result.quickCheck} (${result.durationMs} ms)`, 'ok');
    await loadDbHealth();
  } catch (e) {
    toast(`Database check failed: ${errMsg(e)}`, 'err');
  } finally {
    button.disabled = false;
    button.textContent = 'Run full check';
  }
});
for (const b of document.querySelectorAll<HTMLElement>('[data-prune]')) {
  b.addEventListener('click', () => runPrune(b.dataset.prune ?? ''));
}
document.addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-maintenance]');
  if (!button) return;
  const action = button.dataset.maintenance ?? '';
  if (action === 'optimize') {
    if (
      !confirm(
        'Update SQLite query-planner statistics?\n\nThis runs ANALYZE and PRAGMA optimize. No records are deleted and no VACUUM lock is taken.',
      )
    )
      return;
    try {
      await apiPost('/api/db/maintenance', { action });
      toast('Query plans optimized', 'ok');
      loadDbHealth();
    } catch (e) {
      toast(pruneErr(e), 'err');
    }
  } else {
    runPrune(action).catch((e) => {
      toast(`Maintenance failed: ${errMsg(e)}`, 'err');
    });
  }
});

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  const button = target?.closest<HTMLButtonElement>('[data-ai-action]');
  if (!button) return;
  if (button.dataset.aiAction !== 'overview') return;
  renderOverviewAi(null);
  $('overview-ai-content').textContent = 'Generating AI overview…';
  button.disabled = true;
  apiPost<AIInsightSnapshot>('/api/ai/insights', {
    period: 'day',
    end: currentDate,
  })
    .then(renderOverviewAi)
    .catch((e) => {
      $('overview-ai-content').textContent = 'AI overview is unavailable.';
      toast(`AI overview failed: ${errMsg(e)}`, 'err');
    })
    .finally(() => {
      button.disabled = false;
    });
});

// --- Load data relevant to the active date-dependent route ---
async function loadDateData(): Promise<void> {
  const route = routeFromHash();
  if (route === 'overview') {
    await Promise.allSettled([loadPlatforms(), loadKeywords(), loadBreakout()]);
  } else if (route === 'trends') {
    await Promise.allSettled([
      loadRace(),
      loadTrendSummary(currentTrendPeriod, true),
      loadBreakout(),
    ]);
  } else if (route === 'news') {
    await Promise.allSettled([loadNews(), loadArticles()]);
  }
}

// --- Refresh ---
$('refresh-btn').addEventListener('click', () => init(true));

window.addEventListener('hashchange', () => {
  renderRoute().catch((e) => {
    toast(`Navigation failed: ${errMsg(e)}`, 'err');
  });
});

// --- Init ---
async function init(force = false): Promise<void> {
  try {
    if (force) loadedRoutes.clear();
    await loadCapabilities();
    normalizeRoute();
    await loadDates();
    await renderRoute(force);
  } catch (e) {
    toast(`Load error: ${errMsg(e)}`, 'err');
    console.error(e);
  }
}

init();

export {};
