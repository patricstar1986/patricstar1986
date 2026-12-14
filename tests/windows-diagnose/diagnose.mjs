// VORÜBERGEHEND (Fehlersuche): Warum hängt der Neustart der Windows-App im Test auf den
// Windows-Rechnern von GitHub? Dieses Skript stellt den Ablauf in mehreren Varianten nach und
// schreibt mit, was dabei passiert. Es ist eine Untersuchung, kein Test: Es endet immer ohne Fehler.
// Wird wieder entfernt, sobald die Ursache gefunden ist.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const APP_DIR = path.join(ROOT, 'windows-app');
const OUT = path.join(ROOT, 'diagnose-out');
const DIAG_MAIN = path.join(HERE, 'diag-main.cjs');
fs.mkdirSync(OUT, { recursive: true });
const PW_LOG = path.join(OUT, 'playwright-protokoll.log');
const ONLY = (process.argv.find((a) => a.startsWith('--nur=')) || '').slice(6).split(',').filter(Boolean);

const isWin = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...a) => console.log(...a);
const short = (s, n = 300) => { s = String(s); return s.length > n ? s.slice(0, n) + '…' : s; };

setTimeout(() => { say('Zeit abgelaufen – Untersuchung wird beendet.'); process.exit(0); }, 17 * 60 * 1000).unref();
process.on('uncaughtException', (e) => say('Unerwarteter Fehler:', e));
process.on('unhandledRejection', (e) => say('Unerwartete Ablehnung:', e));

// ---------- Hilfen ----------
function killElectron() {
  if (!isWin) return;
  try { execSync('taskkill /F /T /IM electron.exe', { stdio: 'ignore' }); } catch { /* keiner mehr da */ }
}
function processList() {
  try {
    let lines;
    if (isWin) {
      const script = 'Get-CimInstance Win32_Process -Filter "name=\'electron.exe\'" | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }';
      const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 30000 });
      lines = (r.stdout || '').split(/\r?\n/).filter(Boolean);
    } else {
      lines = execSync('ps -eo pid,args', { encoding: 'utf8' }).split('\n').filter((l) => /electron/.test(l) && !/diagnose\.mjs|ps -eo/.test(l));
    }
    return lines.map((l) => {
      const pid = l.trim().split(/\s+/)[0];
      const type = (l.match(/--type=([\w-]+)/) || [])[1];
      const sub = (l.match(/--utility-sub-type=([\w.]+)/) || [])[1];
      return `${pid} ${type ? type + (sub ? ':' + sub : '') : 'Hauptprozess'}`;
    });
  } catch (e) { return ['Prozessliste nicht lesbar: ' + e.message]; }
}
/** Fragt die laufende App von außen: welche „Ziele“ gibt es, und antwortet die Seite noch? */
async function snapshot(userData) {
  const out = [];
  out.push('Prozesse: ' + processList().join(' | '));
  try {
    const [port] = fs.readFileSync(path.join(userData, 'DevToolsActivePort'), 'utf8').split('\n');
    const list = await (await fetch(`http://127.0.0.1:${port.trim()}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
    for (const t of list) out.push(`Ziel: ${t.type} url=${short(t.url, 90) || '(leer)'} titel=${short(t.title, 40)}`);
    if (!list.length) out.push('Ziele: keine');
    const pageTarget = list.find((t) => t.type === 'page');
    if (pageTarget && typeof WebSocket === 'function') {
      const answer = await new Promise((resolve) => {
        const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
        const timer = setTimeout(() => { try { ws.close(); } catch { /* egal */ } resolve('KEINE ANTWORT nach 4 s'); }, 4000);
        ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'document.readyState + " | " + location.href + " | sw=" + !!(navigator.serviceWorker && navigator.serviceWorker.controller)', returnByValue: true } }));
        ws.onmessage = (ev) => { clearTimeout(timer); try { ws.close(); } catch { /* egal */ } resolve(short(String(ev.data), 260)); };
        ws.onerror = () => { clearTimeout(timer); resolve('Verbindung nicht möglich'); };
      });
      out.push('Seite antwortet auf eine Frage von außen: ' + answer);
    }
  } catch (e) { out.push('Ziele nicht lesbar: ' + e.message); }
  return out;
}

/** Ablauf aus der Mitschrift des Testwerkzeugs: nur die Schritte, auf die es beim Start ankommt. */
const WATCH = new Set(['Browser.getVersion', 'Target.setAutoAttach', 'Page.enable', 'Page.getFrameTree', 'Runtime.enable', 'Runtime.runIfWaitingForDebugger', 'Target.detachFromTarget', 'Runtime.evaluate', 'Target.getTargetInfo']);
const EVENTS = new Set(['Page.frameStartedNavigating', 'Page.frameNavigated', 'Page.frameStartedLoading', 'Page.frameStoppedLoading', 'Inspector.workerScriptLoaded', 'Inspector.targetCrashed', 'Target.targetCrashed', 'Inspector.detached', 'Target.targetDestroyed']);
function protocolExcerpt(text, maxLines) {
  const lines = text.split('\n').filter(Boolean);
  const pending = new Map();
  const shown = [];
  const sid = (m) => (m.sessionId ? m.sessionId.slice(0, 6) : 'Browser');
  for (const l of lines) {
    const at = l.indexOf('{');
    if (at < 0) continue;
    let m = null;
    try { m = JSON.parse(l.slice(at)); } catch { continue; }
    const send = l.includes('SEND');
    const time = (l.match(/T(\d\d:\d\d:\d\d\.\d+)Z/) || [])[1] || '';
    const put = (t) => shown.push(`    ${time} ${t}`);
    if (send && m.id) {
      pending.set(`${m.sessionId || ''}#${m.id}`, { method: m.method, session: sid(m) });
      if (WATCH.has(m.method)) put(`→ ${m.method} (Nr. ${m.id}, an ${sid(m)})${m.method === 'Runtime.evaluate' ? ' ' + short(m.params && m.params.expression, 40) : ''}`);
    } else if (!send && m.id) {
      let key = `${m.sessionId || ''}#${m.id}`;
      if (!pending.has(key)) key = [...pending.keys()].find((k) => k.endsWith(`#${m.id}`)) || key;
      const p = pending.get(key);
      pending.delete(key);
      if (p && (WATCH.has(p.method) || m.error)) {
        let extra = '';
        if (m.error) extra = ' FEHLER: ' + short(m.error.message, 90);
        else if (m.result && m.result.frameTree) extra = ' Seite=' + (short(m.result.frameTree.frame.url, 70) || '(leer)');
        put(`← Antwort auf ${p.method} (Nr. ${m.id}, ${p.session})${extra}`);
      }
    } else if (!send && m.method === 'Target.attachedToTarget') {
      const ti = m.params.targetInfo;
      put(`◆ verbunden mit ${ti.type} [${m.params.sessionId.slice(0, 6)}] über ${sid(m)}, wartet auf Freigabe: ${m.params.waitingForDebugger ? 'JA' : 'nein'}, Adresse=${short(ti.url, 60) || '(leer)'}`);
    } else if (!send && m.method === 'Target.detachedFromTarget') {
      put(`◆ getrennt [${m.params.sessionId.slice(0, 6)}] über ${sid(m)}`);
    } else if (!send && m.method === 'Page.lifecycleEvent') {
      if (['commit', 'DOMContentLoaded', 'load'].includes(m.params.name)) put(`◆ Seite: ${m.params.name} (${sid(m)})`);
    } else if (!send && EVENTS.has(m.method)) {
      const u = m.params && (m.params.url || (m.params.frame && m.params.frame.url));
      put(`◆ ${m.method} (${sid(m)})${u ? ' ' + short(u, 70) : ''}`);
    }
  }
  const res = shown.slice(0, maxLines);
  if (shown.length > maxLines) res.push(`    … ${shown.length - maxLines} weitere Schritte`);
  res.push(`    Befehle ohne Antwort am Ende: ${pending.size ? [...pending.values()].map((p) => `${p.method} an ${p.session}`).join(', ') : 'keine'}`);
  return res;
}
function protocolSince(offset, maxLines) {
  try {
    const buf = fs.readFileSync(PW_LOG);
    return protocolExcerpt(buf.subarray(offset).toString('utf8'), maxLines);
  } catch (e) { return ['    Mitschrift nicht lesbar: ' + e.message]; }
}
const protocolSize = () => { try { return fs.statSync(PW_LOG).size; } catch { return 0; } };

// ---------- 0. Der echte Test, mit Mitschrift ----------
async function realTest() {
  say('\n=== 0. Der echte Test (windows-app/test/test.mjs), mit Mitschrift des Testwerkzeugs ===');
  const log = path.join(OUT, 'test-protokoll.log');
  const r = spawnSync(process.execPath, ['test/test.mjs'], {
    cwd: APP_DIR, encoding: 'utf8', timeout: 6 * 60 * 1000,
    env: { ...process.env, DEBUG: 'pw:protocol', DEBUG_FILE: log },
  });
  const outLines = ((r.stdout || '') + (r.stderr || '')).split(/\r?\n/).filter((l) => /^\s*(ok|FEHLER)|Start hing|Tests bestanden|Timeout|Medientasten/.test(l));
  for (const l of outLines) say('  ' + short(l, 200));
  say(`  Ende mit Code ${r.status}${r.error ? ' (' + r.error.message + ')' : ''}`);
  let text = '';
  try { text = fs.readFileSync(log, 'utf8'); } catch { say('  keine Mitschrift'); return; }
  // Jeder Start beginnt mit „Browser.getVersion“.
  const parts = text.split(/(?=^.*SEND.*"method":"Browser\.getVersion")/m).filter((p) => p.includes('Browser.getVersion'));
  parts.forEach((p, i) => {
    const n = p.split('\n').length;
    say(`  -- Start Nr. ${i + 1} im Test: ${n} Zeilen Mitschrift`);
    for (const l of protocolExcerpt(p, i === 0 ? 40 : 110)) say(l);
  });
}

// ---------- Nachgebauter Home Assistant, mit Liste der Anfragen ----------
process.env.DEBUG = 'pw:protocol';
process.env.DEBUG_FILE = PW_LOG;
const require = createRequire(path.join(APP_DIR, 'package.json'));
const { _electron: electron } = require('playwright');
const ELECTRON = require('electron');

const requests = [];
const origCreate = http.createServer;
http.createServer = (listener) => origCreate((req, res) => { requests.push({ t: Date.now(), line: `${req.method} ${req.url}` }); listener(req, res); });
const { startMock } = await import('../musik-app/mock-ha.mjs');
const mock = await startMock({ port: 0, quiet: true });
http.createServer = origCreate;
const APP_URL = `${mock.url}/local/musik/index.html`;

let diagNo = 0;
function launchOpts(userData, { loader = false, diag = 0, extra = [] } = {}) {
  const args = [];
  const env = { ...process.env };
  delete env.DEBUG; delete env.DEBUG_FILE;
  let appLog = null;
  if (diag) {
    appLog = path.join(OUT, `app-${++diagNo}.log`);
    args.push('-r', DIAG_MAIN);
    env.MUSIK_DIAG_LOG = appLog;
    env.MUSIK_DIAG_FULL = diag > 1 ? '1' : '';
  }
  args.push(APP_DIR, '--no-sandbox', `--user-data-dir=${userData}`, ...extra);
  const opts = { args, env, timeout: 40000 };
  if (!loader) opts.executablePath = ELECTRON;
  return { opts, appLog };
}
async function closeApp(a) {
  let proc = null;
  try { proc = a.process(); } catch { /* Start war fehlgeschlagen */ }
  const exited = !proc || proc.exitCode !== null ? Promise.resolve() : new Promise((r) => proc.once('exit', r));
  await a.close().catch(() => {});
  await Promise.race([exited, sleep(10000)]);
  await sleep(1500);
  killElectron();
}
const clickMenu = (app, top, index) => app.evaluate(({ Menu }, [t, i]) => Menu.getApplicationMenu().items[t].submenu.items[i].click(), [top, index]);
const printFile = (file) => { try { for (const l of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(0, 170)) say(l); } catch { say('    (keine Mitschrift aus der App)'); } };
function printRequests(mark, t0) {
  const list = requests.slice(mark);
  say(`    Anfragen beim nachgebauten Home Assistant: ${list.length}`);
  for (const r of list.slice(0, 14)) say(`      +${String(r.t - t0).padStart(6)} ms ${short(r.line, 110)}`);
  if (list.length > 14) say(`      … ${list.length - 14} weitere`);
}

/** Einrichtung wie im Test: Adresse eintragen, anmelden; wahlweise auch die übrigen Testschritte. */
async function setup(userData, { loader = false, steps = 'voll', noSw = false } = {}) {
  const app = await electron.launch(launchOpts(userData, { loader }).opts);
  const page = await app.firstWindow();
  await page.waitForSelector('#home');
  await page.fill('#home', mock.url.replace('http://', '') + '/');
  await page.fill('#remote', 'https://beispiel.ui.nabu.casa');
  await page.click('#save');
  await page.waitForURL(APP_URL);
  await page.waitForSelector('#login:not([hidden])');
  await page.click('#loginBtn');
  await page.waitForSelector('#app:not([hidden])');
  await page.waitForFunction(() => document.getElementById('miniTitle').textContent.trim() !== '');
  if (steps === 'voll') {
    await clickMenu(app, 1, 0); await page.waitForTimeout(150);
    await clickMenu(app, 1, 1); await page.waitForTimeout(150);
    const reloadWith = async (index) => {
      await page.evaluate(() => { document.title = 'alt'; });
      await clickMenu(app, 0, index);
      await page.waitForFunction(() => document.title !== 'alt' && document.querySelector('#app') && !document.querySelector('#app').hidden, null, { timeout: 30000 });
    };
    await reloadWith(1);
    await reloadWith(2);
    await app.evaluate(({ shell }) => { shell.openExternal = async (url) => { globalThis.__extern = url; }; });
    await page.evaluate(() => { location.href = 'https://example.com/irgendwo'; });
    await page.waitForTimeout(600);
  }
  const sw = await page.evaluate(async (off) => {
    if (!('serviceWorker' in navigator)) return 'nicht verfügbar';
    const regs = await navigator.serviceWorker.getRegistrations();
    const info = `${regs.length} registriert, steuert die Seite: ${!!navigator.serviceWorker.controller}`;
    if (!off) return info;
    for (const r of regs) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
    return info + ' → abgemeldet und Zwischenspeicher gelöscht';
  }, noSw).catch((e) => 'Abfrage fehlgeschlagen: ' + e.message);
  say(`    Einrichtung fertig (${steps}). Service Worker: ${sw}`);
  if (noSw) await page.waitForTimeout(500);
  await closeApp(app);
}

/** Neustart mit dem Testwerkzeug (so wie im Test) und Bericht. */
async function relaunch(userData, label, o = {}) {
  const reqMark = requests.length;
  const logMark = protocolSize();
  const t0 = Date.now();
  const { opts, appLog } = launchOpts(userData, o);
  let snap = null;
  const snapTimer = setTimeout(() => { snap = snapshot(userData); }, 12000);
  let app = null;
  let ok = false;
  try {
    app = await electron.launch(opts);
    const t1 = Date.now();
    const page = await app.firstWindow();
    await page.waitForURL(APP_URL, { timeout: 30000 });
    await page.waitForSelector('#app:not([hidden])', { timeout: 30000 });
    ok = true;
    say(`  ${label}: IN ORDNUNG – Start ${t1 - t0} ms, App sichtbar nach ${Date.now() - t0} ms`);
  } catch (e) {
    say(`  ${label}: HÄNGT – nach ${Date.now() - t0} ms: ${short(e.message.split('\n')[0], 160)}`);
    for (const l of e.message.split('\n').filter((x) => /\[(err|out)\]/.test(x) && !/Debugger listening|For help, see|Debugger attached|DevTools listening/.test(x) && x.replace(/.*\[(err|out)\]/, '').trim()).slice(0, 25)) say('    Ausgabe der App: ' + short(l.replace(/\u001b\[\d+m/g, '').trim(), 240));
  }
  clearTimeout(snapTimer);
  if (snap) for (const l of await snap) say('    Blick von außen nach 12 s – ' + l);
  printRequests(reqMark, t0);
  if (appLog) printFile(appLog);
  await sleep(400);
  say(`    Mitschrift des Testwerkzeugs (${ok ? 'gekürzt' : 'ausführlich'}):`);
  for (const l of protocolSince(logMark, ok ? 60 : 140)) say(l);
  if (app) await closeApp(app); else { killElectron(); await sleep(1500); }
  return ok;
}

/** Start ganz ohne Testwerkzeug: lädt die App von allein? */
async function plain(userData, label, { flags = [], seconds = 14 } = {}) {
  const appLog = path.join(OUT, `app-${++diagNo}.log`);
  const reqMark = requests.length;
  const t0 = Date.now();
  const env = { ...process.env, MUSIK_DIAG_LOG: appLog, MUSIK_DIAG_FULL: '1' };
  delete env.DEBUG; delete env.DEBUG_FILE;
  const proc = spawn(ELECTRON, [...flags, '-r', DIAG_MAIN, APP_DIR, '--no-sandbox', `--user-data-dir=${userData}`], { env, stdio: 'ignore' });
  await sleep(seconds * 1000);
  say(`  ${label}: nach ${seconds} s`);
  say('    Prozesse: ' + processList().join(' | '));
  if (flags.some((f) => f.startsWith('--remote-debugging-port'))) for (const l of (await snapshot(userData)).slice(1)) say('    ' + l);
  printRequests(reqMark, t0);
  printFile(appLog);
  try { if (isWin) execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); else proc.kill('SIGKILL'); } catch { /* schon weg */ }
  await sleep(1500);
  killElectron();
}

const newProfile = () => fs.mkdtempSync(path.join(os.tmpdir(), 'musik-diag-'));
const wanted = (n) => !ONLY.length || ONLY.includes(String(n));
async function scenario(n, title, fn) {
  if (!wanted(n)) return;
  say(`\n=== ${n}. ${title} ===`);
  const userData = newProfile();
  try { await fn(userData); } catch (e) { say('  Abbruch dieser Variante:', short(e && e.message ? e.message.split('\n')[0] : e, 200)); killElectron(); await sleep(1500); }
  try { fs.rmSync(userData, { recursive: true, force: true }); } catch { /* egal */ }
}

// ---------- Ablauf ----------
say('Untersuchung: hängender Neustart der Windows-App im Test');
say(`Rechner: ${os.type()} ${os.release()} (${os.version()}), ${os.cpus().length} Kerne, ${Math.round(os.totalmem() / 2 ** 30)} GB`);
say(`Node ${process.version}, Playwright ${require('playwright/package.json').version}, Electron ${require('electron/package.json').version}`);

if (wanted('N')) {
  say('\n=== N. Der korrigierte Test (App startet ohne Testwerkzeug, es verbindet sich erst danach), fünfmal ===');
  const env = { ...process.env };
  delete env.DEBUG; delete env.DEBUG_FILE;
  for (let i = 1; i <= 5; i++) {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [path.join(HERE, 'test-neu.mjs')], { cwd: ROOT, encoding: 'utf8', timeout: 5 * 60 * 1000, env });
    const lines = ((r.stdout || '') + (r.stderr || '')).split(/\r?\n/).filter((l) => /^\s*(ok|FEHLER)|Tests bestanden|Service Worker|Timeout|Error|geladen|beendet/.test(l));
    say(`  Lauf ${i}: Code ${r.status} nach ${Math.round((Date.now() - t0) / 1000)} s${r.error ? ' (' + r.error.message + ')' : ''}`);
    for (const l of lines.slice(0, 30)) say('    ' + short(l.trim(), 220));
    killElectron();
  }
}
if (wanted(0)) { try { await realTest(); } catch (e) { say('  Abbruch:', e.message); } killElectron(); }

await scenario(1, 'Wie im Test (alle Schritte), Neustart zweimal', async (ud) => {
  await setup(ud);
  await relaunch(ud, 'Neustart 1');
  await relaunch(ud, 'Neustart 2');
});
await scenario(2, 'Nur einrichten und anmelden (ohne Neuladen und ohne fremde Adresse), dann Neustart', async (ud) => {
  await setup(ud, { steps: 'kurz' });
  await relaunch(ud, 'Neustart');
});
await scenario(3, 'Wie im Test, aber Service Worker vor dem Beenden abgemeldet', async (ud) => {
  await setup(ud, { noSw: true });
  await relaunch(ud, 'Neustart');
});
await scenario(4, 'Wie im Test, aber mit dem Start-Helfer des Testwerkzeugs (App wartet, bis es verbunden ist)', async (ud) => {
  await setup(ud, { loader: true });
  await relaunch(ud, 'Neustart', { loader: true });
});
await scenario(5, 'Wie im Test, mit Mitschrift aus der App und Chromium-Meldungen', async (ud) => {
  await setup(ud);
  await relaunch(ud, 'Neustart', { diag: 2, extra: ['--enable-logging'] });
});
await scenario(6, 'Neustart ganz ohne Testwerkzeug', async (ud) => {
  await setup(ud);
  await plain(ud, 'Ohne Testwerkzeug');
});
await scenario(7, 'Neustart ohne Testwerkzeug, aber mit geöffneten Fernsteuer-Anschlüssen', async (ud) => {
  await setup(ud);
  await plain(ud, 'Nur Anschlüsse offen', { flags: ['--inspect=0', '--remote-debugging-port=0'] });
});
await scenario(8, 'Wie im Test, Wiederholung am Ende', async (ud) => {
  await setup(ud);
  await relaunch(ud, 'Neustart');
});

await mock.close().catch(() => {});
say('\nUntersuchung beendet.');
process.exit(0);
