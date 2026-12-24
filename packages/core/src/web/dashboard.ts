import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The dashboard's browser client is compiled separately (tsup iife target, DOM lib)
// to dist/web/dashboard.client.js and inlined into the HTML shell below — see
// tsup.config.ts. Read once and cached; empty string if the bundle is absent (e.g.
// running from src in a test), which degrades to a static, script-less shell.
let clientJsCache: string | null = null;
function clientJs(): string {
  if (clientJsCache !== null) return clientJsCache;
  try {
    const p = fileURLToPath(new URL('./web/dashboard.client.js', import.meta.url));
    clientJsCache = existsSync(p) ? readFileSync(p, 'utf-8') : '';
  } catch {
    clientJsCache = '';
  }
  return clientJsCache;
}

// HTML shell — static CSS + markup; the interactive client is injected at the end.
//
// basePath lets the dashboard live under a reverse-proxy sub-path (e.g. Caddy
// `handle_path /trendradar/*` with `X-Forwarded-Prefix: /trendradar`). The
// client reads it and prefixes its /api/* calls, so the same build serves both
// a dedicated origin (empty base) and a sub-path mount. Without it the client's
// root-absolute calls escape the mount and hit whatever owns /api on that host.
export function getDashboardHtml(basePath = ''): string {
  // The value arrives in a request header, so it is untrusted input to an
  // inline script: accept only a plain absolute path, never arbitrary text.
  const safeBase = /^\/[A-Za-z0-9._~/-]*$/.test(basePath) ? basePath.replace(/\/+$/, '') : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>TrendRadarPro — Dashboard</title>
<style>
:root {
  --bg: #0f1117;
  --bg2: #1a1d27;
  --bg3: #242736;
  --border: #2e3246;
  --text: #e2e8f0;
  --text2: #94a3b8;
  --text3: #64748b;
  --accent: #6366f1;
  --accent2: #818cf8;
  --green: #22c55e;
  --red: #ef4444;
  --gold: #f59e0b;
  --silver: #94a3b8;
  --bronze: #b45309;
  --radius: 10px;
  --shadow: 0 2px 12px rgba(0,0,0,.4);
  color-scheme: dark;
}
[data-theme="light"] {
  --bg: #f8fafc;
  --bg2: #ffffff;
  --bg3: #f1f5f9;
  --border: #e2e8f0;
  --text: #0f172a;
  --text2: #475569;
  --text3: #94a3b8;
  --accent: #4f46e5;
  --accent2: #6366f1;
  color-scheme: light;
}
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; }
a { color: var(--accent2); text-decoration: none; }
a:hover { text-decoration: underline; }
.skip-link { position: absolute; left: -9999px; top: 0; z-index: 200; padding: .65rem .9rem; background: var(--accent); color: #fff; border-radius: 0 0 6px 0; }
.skip-link:focus { left: 0; }

/* Layout */
.header { display: flex; align-items: center; justify-content: space-between; padding: 1rem 1.5rem; background: var(--bg2); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 100; }
.header-left { display: flex; align-items: center; gap: 0.75rem; }
.logo { font-size: 1.1rem; font-weight: 700; color: var(--accent2); }
.logo span { color: var(--text2); font-weight: 400; font-size: 0.85rem; }
.header-right { display: flex; align-items: center; gap: 0.75rem; }
body[data-console="review"] .nav-link[data-route="settings"],
body[data-console="review"] .nav-link[data-route="system"],
body[data-console="review"] #page-settings,
body[data-console="review"] #page-system { display: none; }
.app-nav { display: flex; align-items: center; gap: .25rem; flex-wrap: wrap; }
.nav-link { display: inline-flex; align-items: center; min-height: 44px; padding: .4rem .8rem; border-radius: 6px; color: var(--text2); font-size: .82rem; font-weight: 600; }
.nav-link:hover { background: var(--bg3); color: var(--text); text-decoration: none; }
.nav-link[aria-current="page"] { background: var(--accent); color: #fff; }
.main { max-width: 1200px; margin: 0 auto; padding: 1.5rem; }
.page { display: none; }
.page.active { display: block; }
.page:focus { outline: none; }
.page-header { margin-bottom: 1rem; }
.page-header h2 { font-size: 1.15rem; }
.page-header p { margin-top: .25rem; color: var(--text2); font-size: .85rem; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; }
@media (max-width: 900px) { .grid-4 { grid-template-columns: repeat(2, 1fr); } .grid-2 { grid-template-columns: 1fr; } }
@media (max-width: 500px) { .grid-4 { grid-template-columns: 1fr 1fr; } }

/* Cards */
.card { background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius); padding: 1.25rem; box-shadow: var(--shadow); }
.card-title { font-size: 0.7rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--text3); margin-bottom: 0.5rem; }
.stat-val { font-size: 1.9rem; font-weight: 700; color: var(--text); line-height: 1; }
.stat-sub { font-size: 0.75rem; color: var(--text2); margin-top: 0.3rem; }
.section-hd { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem; }
.section-hd h2 { font-size: 0.95rem; font-weight: 600; }
.section-gap { margin-top: 1.25rem; }

/* Buttons / Controls */
button, select { cursor: pointer; font-family: inherit; }
.btn { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 44px; padding: 0.4rem 0.85rem; border-radius: 6px; border: 1px solid var(--border); background: var(--bg3); color: var(--text); font-size: 0.8rem; font-weight: 500; transition: background .15s, border-color .15s; }
.btn:hover { background: var(--border); }
.btn:disabled { opacity: .45; cursor: not-allowed; }
.btn-accent { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn-accent:hover { opacity: .85; }
.btn-sm { padding: 0.25rem 0.6rem; font-size: 0.75rem; }
select.control, input.control { min-height: 44px; padding: 0.35rem 0.65rem; border-radius: 6px; border: 1px solid var(--border); background: var(--bg3); color: var(--text); font-size: 0.8rem; }

/* Tables */
.tbl { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
.tbl th { text-align: left; padding: 0.5rem 0.75rem; color: var(--text3); font-size: 0.7rem; text-transform: uppercase; letter-spacing: .06em; border-bottom: 1px solid var(--border); }
.tbl td { padding: 0.5rem 0.75rem; border-bottom: 1px solid var(--border); color: var(--text2); }
.tbl tr:last-child td { border-bottom: none; }
.tbl td:first-child { color: var(--text); }
.rank-badge { display: inline-block; width: 1.4rem; height: 1.4rem; border-radius: 4px; text-align: center; line-height: 1.4rem; font-size: 0.72rem; font-weight: 700; background: var(--bg3); color: var(--text2); }
.rank-badge.gold { background: rgba(245,158,11,.15); color: var(--gold); }
.rank-badge.silver { background: rgba(148,163,184,.12); color: var(--silver); }
.rank-badge.bronze { background: rgba(180,83,9,.15); color: var(--bronze); }

/* Bar chart */
.bar-row { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.55rem; font-size: 0.8rem; }
.bar-label { width: 130px; flex-shrink: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text2); }
.bar-track { flex: 1; height: 18px; background: var(--bg3); border-radius: 4px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 4px; background: var(--accent); transition: width .6s ease; }
.bar-val { width: 40px; text-align: right; color: var(--text3); font-size: 0.75rem; flex-shrink: 0; }

/* Racing chart */
#race-container { --race-pitch: 38px; position: relative; min-height: 340px; overflow: hidden; }
.race-bar-wrap { position: relative; min-height: calc(var(--race-count, 12) * var(--race-pitch) + 8px); padding: 0.5rem 0; }
.race-row { position: absolute; left: 0; right: 0; display: grid; grid-template-columns: 1.8rem minmax(0, 1fr) minmax(86px, 24%) 2.5rem 5.2rem; align-items: center; gap: .5rem; height: 32px; transform: translateY(calc(var(--race-index, 0) * var(--race-pitch))); transition: transform var(--race-duration, 640ms) cubic-bezier(.2,.86,.24,1.02), opacity 280ms ease; will-change: transform, opacity; }
.race-row.enter { opacity: 0; transform: translateY(calc(var(--race-index, 0) * var(--race-pitch) + 28px)); }
.race-row.exit { opacity: 0; transform: translateY(calc(var(--race-index, 0) * var(--race-pitch))) scale(.98); transition-duration: 220ms, 180ms; }
.race-row.instant, .race-row.instant .r-bar { transition: none; }
.race-row .r-rank { color: var(--text3); font-size: .7rem; font-weight: 700; text-align: center; }
.race-row .r-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text2); font-size: .78rem; line-height: 1.25; }
.race-row .r-meter { position: relative; height: 8px; overflow: hidden; border-radius: 999px; background: var(--bg3); }
.race-row .r-bar { position: absolute; inset: 0; border-radius: inherit; transform: scaleX(var(--race-strength, 0)); transform-origin: left center; transition: transform var(--race-duration, 640ms) cubic-bezier(.2,.86,.24,1.02); }
.race-row .r-strength { color: var(--text3); font-size: .72rem; font-weight: 600; text-align: right; }
.race-row .r-platform { display: inline-flex; align-items: center; gap: .3rem; min-width: 0; color: var(--text2); font-size: .7rem; }
.race-row .r-platform span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.race-row .r-dot { flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%; }
.race-controls { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.race-time { font-size: 1.1rem; font-weight: 700; color: var(--accent2); min-width: 3rem; }
.race-speed { display: flex; align-items: center; gap: 0.4rem; font-size: 0.78rem; color: var(--text2); }
.race-legend { display: flex; flex-wrap: wrap; gap: .35rem .65rem; margin-top: .65rem; }
.race-legend-item { display: inline-flex; align-items: center; gap: .3rem; color: var(--text3); font-size: .7rem; }
.race-legend-item i { width: 7px; height: 7px; border-radius: 50%; }
.race-note { margin-top: .6rem; color: var(--text3); font-size: .72rem; }
.ai-insight { color: var(--text2); font-size: .82rem; line-height: 1.55; white-space: pre-wrap; }
.ai-render h3 { margin: .85rem 0 .35rem; color: var(--text); font-size: .82rem; text-transform: uppercase; letter-spacing: .04em; }
.ai-render p { margin: .35rem 0; }
.ai-render ul { margin: .25rem 0 .55rem 1rem; padding: 0; display: flex; flex-direction: column; gap: .35rem; }
.ai-render li::marker { color: var(--accent2); }
.ai-render strong { color: var(--text); }
.ai-render code { background: var(--bg3); border-radius: 4px; padding: .05rem .25rem; font-size: .78rem; }
.overview-ai { min-height: 120px; }
.mode-note { display: none; margin-bottom: .8rem; padding: .6rem .75rem; border: 1px solid var(--gold); border-radius: 6px; color: var(--gold); font-size: .75rem; line-height: 1.45; }
.mode-note.show { display: block; }
.maintenance-actions { display: grid; gap: .7rem; }
.maintenance-action { padding: .75rem; border: 1px solid var(--border); border-radius: 6px; }
.maintenance-action h3 { margin-bottom: .25rem; font-size: .82rem; }
.maintenance-action p { margin-bottom: .6rem; color: var(--text2); font-size: .75rem; line-height: 1.45; }
.maintenance-action.danger { border-color: rgba(239,68,68,.45); }
.maintenance-action.danger h3 { color: var(--red); }
.period-tabs { display: flex; gap: .35rem; margin-bottom: 1rem; }
.period-btn { min-height: 44px; padding: .35rem .85rem; border: 1px solid var(--border); border-radius: 6px; background: var(--bg3); color: var(--text2); font-size: .78rem; font-weight: 600; }
.period-btn[aria-selected="true"] { background: var(--accent); border-color: var(--accent); color: #fff; }
.trend-insights { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; margin-bottom: 1rem; }
.trend-top { margin-top: 1rem; }
.trend-item { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .55rem 0; border-bottom: 1px solid var(--border); font-size: .82rem; }
.trend-item:last-child { border-bottom: none; }
.trend-item a { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trend-item-meta { color: var(--text3); font-size: .72rem; white-space: nowrap; }
.diag-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: .5rem; }
.diag-item { padding: .5rem .6rem; border: 1px solid var(--border); border-radius: 6px; font-size: .72rem; color: var(--text3); }
.diag-item b { display: block; margin-top: .15rem; color: var(--text); font-size: .85rem; }

/* Config panel */
.config-tabs { display: flex; gap: 0.4rem; flex-wrap: wrap; margin-bottom: 1rem; }
.tab-btn { padding: 0.3rem 0.8rem; border-radius: 6px; border: 1px solid var(--border); background: var(--bg3); color: var(--text2); font-size: 0.78rem; font-weight: 600; cursor: pointer; }
.tab-btn.active { background: var(--accent); border-color: var(--accent); color: #fff; }
.config-section { display: none; }
.config-section.active { display: block; }
.settings-summary { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: .75rem; }
.settings-summary p { color: var(--text2); font-size: .82rem; }
.restart-note { display: none; margin-bottom: .75rem; padding: .6rem .75rem; border: 1px solid var(--gold); border-radius: 6px; color: var(--gold); font-size: .78rem; }
.restart-note.show { display: block; }
.config-kv { display: grid; grid-template-columns: 200px 1fr; gap: 0.4rem 1rem; align-items: start; }
.config-key { font-size: 0.78rem; color: var(--text2); padding-top: 0.45rem; font-family: 'SFMono-Regular', monospace; }
.config-input { background: var(--bg3); border: 1px solid var(--border); color: var(--text); border-radius: 5px; padding: 0.35rem 0.6rem; font-size: 0.8rem; width: 100%; font-family: inherit; }
.config-input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.secret-field { display: flex; align-items: center; gap: 0.5rem; }
.secret-clear { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.7rem; color: var(--text3); white-space: nowrap; cursor: pointer; }
.secret-clear input { cursor: pointer; }
.array-edit { display: flex; flex-direction: column; gap: 0.35rem; }
.array-rows { display: flex; flex-direction: column; gap: 0.35rem; }
.array-row { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.array-row input, .array-row select { background: var(--bg3); border: 1px solid var(--border); color: var(--text); border-radius: 5px; padding: 0.3rem 0.5rem; font-size: 0.78rem; font-family: inherit; }
.array-row input[data-af="id"], .array-row input[data-af="name"] { flex: 1; min-width: 90px; }
.array-row input[data-af="url"] { flex: 2; min-width: 140px; }
.array-del { background: transparent; border: none; color: var(--text3); font-size: 0.9rem; padding: 0 0.3rem; cursor: pointer; }
.array-del:hover { color: var(--red); }
.array-add { align-self: flex-start; }
.kw-editor { width: 100%; min-height: 320px; background: var(--bg3); border: 1px solid var(--border); color: var(--text); border-radius: 6px; padding: 0.6rem 0.75rem; font-family: 'SFMono-Regular', ui-monospace, monospace; font-size: 0.78rem; line-height: 1.5; resize: vertical; }
.kw-editor:focus { outline: none; border-color: var(--accent); }
.config-save { margin-top: 1rem; display: flex; gap: 0.5rem; align-items: center; }
.config-section.viewer-mode .config-save,
.config-section.viewer-mode .array-add,
.config-section.viewer-mode .array-del { display: none; }
.config-section.viewer-mode .config-input { opacity: .82; }
.dirty-badge { display: none; padding: .15rem .45rem; border-radius: 4px; background: rgba(245,158,11,.15); color: var(--gold); font-size: .68rem; font-weight: 700; }
.dirty-badge.show { display: inline-block; }
.table-wrap { width: 100%; overflow-x: auto; }
.badge { display: inline-block; padding: 0.15rem 0.5rem; border-radius: 4px; font-size: 0.68rem; font-weight: 600; }
.badge-new { background: rgba(34,197,94,.15); color: var(--green); }
.badge-hot { background: rgba(239,68,68,.12); color: var(--red); }
.badge-up { background: rgba(34,197,94,.15); color: var(--green); }
.badge-entry { background: rgba(245,158,11,.15); color: var(--gold); }
.badge-return { background: rgba(99,102,241,.15); color: var(--accent2); }
.breakout-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; margin-bottom: 1rem; }
.race-row .r-rank.up { color: var(--green); }
.race-row .r-rank.down { color: var(--red); }
.race-row .r-rank.new { color: var(--gold); }

/* Progress ring */
.crawl-timeline { display: flex; flex-direction: column; gap: 0.5rem; }
.crawl-item { display: flex; align-items: center; gap: 0.75rem; font-size: 0.78rem; }
.crawl-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); flex-shrink: 0; }
.crawl-info { color: var(--text2); }
.crawl-info strong { color: var(--text); }

/* Notification */
.toast { position: fixed; bottom: 1.5rem; right: 1.5rem; background: var(--bg2); border: 1px solid var(--border); border-radius: 8px; padding: 0.75rem 1.1rem; font-size: 0.82rem; box-shadow: var(--shadow); z-index: 9999; transform: translateY(20px); opacity: 0; transition: all .25s; pointer-events: none; }
.toast.show { transform: translateY(0); opacity: 1; }
.toast.ok { border-color: var(--green); color: var(--green); }
.toast.err { border-color: var(--red); color: var(--red); }

/* Loading */
.spinner { display: inline-block; width: 16px; height: 16px; border: 2px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: spin .7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.loading { display: flex; align-items: center; gap: 0.5rem; color: var(--text3); font-size: 0.82rem; padding: 1.5rem 0; justify-content: center; }
.empty { color: var(--text3); font-size: 0.82rem; padding: 1.5rem 0; text-align: center; }
.db-health { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.9rem; }
.db-stat { background: var(--bg2); border: 1px solid var(--border); border-radius: 6px; padding: 0.35rem 0.7rem; font-size: 0.75rem; color: var(--text3); display: flex; gap: 0.4rem; align-items: baseline; }
.db-stat b { color: var(--text); font-size: 0.9rem; }
.db-tools { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.6rem; }
.db-row { padding: 0.35rem 0; border-bottom: 1px solid var(--border); font-size: 0.85rem; }
.db-row .src { color: var(--text3); font-size: 0.75rem; margin-left: 0.4rem; }
.article-item { padding: .7rem 0; border-bottom: 1px solid var(--border); }
.article-item:last-child { border-bottom: none; }
.article-item a { display: block; font-size: .84rem; font-weight: 600; margin-bottom: .25rem; }
.article-excerpt { color: var(--text2); font-size: .78rem; line-height: 1.5; }
.article-meta { margin-top: .25rem; color: var(--text3); font-size: .68rem; }
.db-prune { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.8rem; padding-top: 0.8rem; border-top: 1px solid var(--border); }
@media (pointer: coarse) {
  .config-input, .tab-btn, .secret-clear input { min-height: 44px; }
}
@media (max-width: 900px) {
  .header { align-items: flex-start; flex-direction: column; gap: .75rem; }
  .header-right { width: 100%; flex-wrap: wrap; }
  .app-nav { width: 100%; }
}
@media (max-width: 700px) {
  .trend-insights, .diag-grid { grid-template-columns: repeat(2, 1fr); }
  .breakout-grid { grid-template-columns: 1fr; }
  .trend-item { align-items: flex-start; flex-direction: column; gap: .2rem; }
  .trend-item a { white-space: normal; }
  #race-container { --race-pitch: 58px; }
  .race-row { grid-template-columns: 1.8rem minmax(0, 1fr) 2.4rem 4.8rem; grid-template-areas: "rank title title platform" "rank meter strength platform"; row-gap: .2rem; height: 48px; }
  .race-row .r-rank { grid-area: rank; align-self: start; margin-top: .25rem; }
  .race-row .r-label { grid-area: title; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; }
  .race-row .r-meter { grid-area: meter; }
  .race-row .r-strength { grid-area: strength; }
  .race-row .r-platform { grid-area: platform; align-self: start; justify-self: end; margin-top: .2rem; }
}
@media (prefers-reduced-motion: reduce) {
  .race-row, .race-row .r-bar { transition: none; }
  .race-row.enter { transform: translateY(calc(var(--race-index, 0) * var(--race-pitch))); }
}
@media (max-width: 700px) {
  .config-kv { grid-template-columns: 1fr; }
  .config-key { padding-top: 0; }
  .settings-summary { align-items: flex-start; flex-direction: column; }
}
</style>
</head>
<body data-console="review">
<a class="skip-link" href="#main">Skip to main content</a>
<header class="header">
  <div class="header-left">
    <span class="logo">TrendRadarPro <span>Dashboard</span></span>
  </div>
  <nav class="app-nav" aria-label="Dashboard sections">
    <a class="nav-link" href="#/overview" data-route="overview">Overview</a>
    <a class="nav-link" href="#/trends" data-route="trends">Trends</a>
    <a class="nav-link" href="#/news" data-route="news">News</a>
    <a class="nav-link" href="#/settings" data-route="settings">Settings</a>
    <a class="nav-link" href="#/system" data-route="system">System</a>
  </nav>
  <div class="header-right">
    <select class="control" id="date-picker" aria-label="Select report date"></select>
    <button class="btn" id="refresh-btn" title="Refresh data">&#8635; Refresh</button>
    <button class="btn" id="theme-btn" type="button" aria-label="Toggle light or dark theme">&#9680;</button>
  </div>
</header>

<main class="main" id="main">
  <h1 style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);">TrendRadarPro dashboard</h1>

  <section class="page active" id="page-overview" data-page="overview" aria-labelledby="overview-title" tabindex="-1">
    <div class="page-header">
      <h2 id="overview-title">Overview</h2>
      <p>Data freshness, source coverage, and keyword activity.</p>
    </div>

    <div class="grid-4">
      <div class="card">
        <div class="card-title">Total Items</div>
        <div class="stat-val" id="stat-total">—</div>
        <div class="stat-sub" id="stat-dates">— dates</div>
      </div>
      <div class="card">
        <div class="card-title">Platforms</div>
        <div class="stat-val" id="stat-platforms">—</div>
        <div class="stat-sub" id="stat-dbsize">— KB db</div>
      </div>
      <div class="card">
        <div class="card-title">Selected Day</div>
        <div class="stat-val" id="stat-today">—</div>
        <div class="stat-sub">items on selected date</div>
      </div>
      <div class="card">
        <div class="card-title">Last Crawl</div>
        <div class="stat-val" id="stat-crawl-time" style="font-size:1.3rem">—</div>
        <div class="stat-sub" id="stat-crawl-date">—</div>
      </div>
    </div>

    <div class="card section-gap overview-ai">
      <div class="section-hd">
        <h2>AI Overview</h2>
      </div>
      <div id="overview-ai-content" class="ai-insight">No AI overview has been generated yet.</div>
      <div id="overview-ai-meta" class="stat-sub" style="margin-top:.6rem">—</div>
    </div>

    <div class="card section-gap">
      <div class="section-hd">
        <h2>Latest Movers</h2>
        <span class="stat-sub" id="movers-window">—</span>
      </div>
      <div id="overview-movers"><div class="empty">Waiting for the next crawl snapshot…</div></div>
    </div>

    <div class="grid-2 section-gap">
    <div class="card">
      <div class="section-hd"><h2>Platform Breakdown</h2></div>
      <div id="platform-bars"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    </div>
    <div class="card">
      <div class="section-hd"><h2>Recent Crawls</h2></div>
      <div class="crawl-timeline" id="crawl-timeline"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    </div>
    </div>

    <div class="card section-gap">
    <div class="section-hd">
      <h2>Keyword Frequency</h2>
      <span id="kw-date" style="font-size:.75rem;color:var(--text3)"></span>
    </div>
    <div id="keyword-bars"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    </div>
  </section>

  <section class="page" id="page-trends" data-page="trends" aria-labelledby="trends-title" tabindex="-1">
    <div class="page-header">
      <h2 id="trends-title">Trends</h2>
      <p>Replay rank movement across the selected crawl date.</p>
    </div>
    <div class="period-tabs" role="tablist" aria-label="Trend period">
      <button class="period-btn" type="button" data-trend-period="day" aria-selected="true">Daily</button>
      <button class="period-btn" type="button" data-trend-period="week" aria-selected="false">Weekly</button>
      <button class="period-btn" type="button" data-trend-period="month" aria-selected="false">Monthly</button>
    </div>
    <div class="trend-insights">
      <div class="card"><div class="card-title">Items</div><div class="stat-val" id="trend-total">—</div><div class="stat-sub" id="trend-range">—</div></div>
      <div class="card"><div class="card-title">Platforms</div><div class="stat-val" id="trend-platforms">—</div><div class="stat-sub">active sources</div></div>
      <div class="card"><div class="card-title">RSS Items</div><div class="stat-val" id="trend-rss">—</div><div class="stat-sub">in selected period</div></div>
      <div class="card"><div class="card-title">Top Story</div><div class="stat-val" id="trend-top-name" style="font-size:.9rem">—</div><div class="stat-sub" id="trend-top-meta">—</div></div>
    </div>
    <div class="breakout-grid">
      <div class="card">
        <div class="section-hd"><h2>Rising Fast</h2><span class="stat-sub" id="breakout-window">—</span></div>
        <div id="breakout-climbers"><div class="empty">Waiting for the next crawl snapshot…</div></div>
      </div>
      <div class="card">
        <div class="section-hd"><h2>New Entries</h2><span class="stat-sub" id="breakout-window-new">—</span></div>
        <div id="breakout-new"><div class="empty">Waiting for the next crawl snapshot…</div></div>
      </div>
    </div>
    <div class="card trend-top">
      <div class="section-hd"><h2>Persistent Stories</h2></div>
      <div id="trend-top-items"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    </div>
    <div class="card">
    <div class="section-hd">
      <h2>Trending Race</h2>
      <div class="race-controls">
        <span class="race-time" id="race-time">—</span>
        <button class="btn btn-sm" id="race-play" type="button" aria-label="Play trending race">&#9654; Play</button>
        <button class="btn btn-sm" id="race-prev" type="button" aria-label="Previous trending race snapshot">&#8249;</button>
        <button class="btn btn-sm" id="race-next" type="button" aria-label="Next trending race snapshot">&#8250;</button>
        <span class="race-speed">
          Speed
          <select class="control" id="race-speed" style="padding:.2rem .4rem">
            <option value="800">Slow</option>
            <option value="400" selected>Normal</option>
            <option value="150">Fast</option>
          </select>
        </span>
      </div>
    </div>
    <div id="race-container">
      <div class="loading"><span class="spinner"></span> Loading race data…</div>
    </div>
    <div class="race-legend" id="race-legend"></div>
    <p class="race-note">Color identifies the platform. Bar length and the score show rank strength relative to #1 (100).</p>
    </div>
  </section>

  <section class="page" id="page-news" data-page="news" aria-labelledby="news-title" tabindex="-1">
    <div class="page-header">
      <h2 id="news-title">News</h2>
      <p>Inspect the stored news items for the selected date.</p>
    </div>
    <div class="card">
    <div class="section-hd">
      <h2>Top News</h2>
      <span id="news-count" style="font-size:.75rem;color:var(--text3)"></span>
    </div>
    <div id="news-table" class="table-wrap"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    </div>
    <div class="card section-gap">
      <div class="section-hd"><h2>Article Bodies</h2><span id="article-count" style="font-size:.75rem;color:var(--text3)"></span></div>
      <div id="article-list"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    </div>
  </section>

  <section class="page" id="page-system" data-page="system" aria-labelledby="system-title" tabindex="-1">
    <div class="page-header">
      <h2 id="system-title">System</h2>
      <p>Read-only database health, diagnostics, and search.</p>
    </div>
    <div class="card">
    <div class="section-hd"><h2>Health</h2><span id="db-size" style="font-size:.75rem;color:var(--text3)"></span></div>
    <div id="db-health" class="db-health"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    <div id="db-diagnostics" class="diag-grid"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    <div class="db-tools" style="margin-top:0.9rem">
      <button class="btn btn-sm" id="db-check-btn" type="button">Run full check</button>
      <span style="font-size:.75rem;color:var(--text3)">Read-only; runs in a background worker without blocking browsing.</span>
    </div>
    </div>

    <div class="card section-gap">
    <div class="section-hd"><h2>Search</h2></div>
    <div class="db-tools">
      <input class="control" id="db-search" placeholder="Search titles…" aria-label="Search news titles" style="flex:1;min-width:140px">
      <button class="btn btn-sm" id="db-search-btn">Search</button>
      <button class="btn btn-sm" id="db-dup-btn">Find duplicates</button>
    </div>
    <div id="db-results"></div>
    </div>
  </section>

  <section class="page" id="page-settings" data-page="settings" aria-labelledby="settings-title" tabindex="-1">
    <div class="page-header">
      <h2 id="settings-title">Settings</h2>
      <p>Edit configuration sections. Saved changes take effect after restart.</p>
    </div>
    <div class="card">
    <div class="settings-summary">
      <h2 id="settings-section-title">General</h2>
      <p id="settings-section-description">Timezone and logging.</p>
    </div>
    <div class="restart-note" id="config-restart-note">Saved. Restart the dashboard and daemon for this change to enter the running process.</div>
    <div class="mode-note" id="settings-mode-note">
      Admin configuration writes are disabled. Enable trusted write permissions for this Admin service before editing.
    </div>
    <div class="config-tabs" id="config-tabs" role="tablist" aria-label="Configuration areas"></div>
    <div id="config-panels"><div class="loading"><span class="spinner"></span> Loading…</div></div>
    </div>
  </section>

</main>
<div class="toast" id="toast"></div>

<script>window.__TR_BASE__=${JSON.stringify(safeBase)};</script>
<script>${clientJs()}</script>
</body>
</html>`;
}
