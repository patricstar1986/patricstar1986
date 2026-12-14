// VORÜBERGEHEND (Fehlersuche): wird mit „electron -r diag-main.cjs <App>“ vor der App geladen
// und schreibt mit, was der Hauptprozess beim Start sieht. Ändert nichts an der App selbst.
const { app } = require('electron');
const fs = require('node:fs');

const FILE = process.env.MUSIK_DIAG_LOG;
const FULL = process.env.MUSIK_DIAG_FULL === '1';
const t0 = Date.now();
function log(...parts) {
  const line = `    [app +${String(Date.now() - t0).padStart(6)} ms] ${parts.join(' ')}`;
  try { if (FILE) fs.appendFileSync(FILE, line + '\n'); } catch { /* egal */ }
}
const short = (s, n = 140) => { s = String(s); return s.length > n ? s.slice(0, n) + '…' : s; };
log('Prozess gestartet, pid', process.pid);

for (const ev of ['will-finish-launching', 'ready', 'window-all-closed', 'before-quit', 'will-quit', 'quit', 'second-instance']) {
  app.on(ev, () => log('app:', ev));
}
app.on('child-process-gone', (_e, d) => log('app: child-process-gone', JSON.stringify(d)));
app.on('render-process-gone', (_e, _wc, d) => log('app: render-process-gone', JSON.stringify(d)));
app.on('web-contents-created', (_e, wc) => {
  const id = `wc${wc.id}(${wc.getType()})`;
  log(id, 'erstellt');
  wc.on('did-start-loading', () => log(id, 'did-start-loading'));
  wc.on('did-stop-loading', () => log(id, 'did-stop-loading', short(wc.getURL())));
  wc.on('did-start-navigation', (e, url, inPlace, isMain) => {
    const main = e && typeof e.isMainFrame === 'boolean' ? e.isMainFrame : isMain;
    if (main) log(id, 'did-start-navigation', short((e && e.url) || url));
  });
  wc.on('did-navigate', (_e2, url, code) => log(id, 'did-navigate', code, short(url)));
  wc.on('did-fail-load', (_e2, code, desc, url, isMain) => log(id, 'did-fail-load', code, desc, short(url), isMain ? '(Hauptrahmen)' : ''));
  wc.on('did-fail-provisional-load', (_e2, code, desc, url, isMain) => log(id, 'did-fail-provisional-load', code, desc, short(url), isMain ? '(Hauptrahmen)' : ''));
  wc.on('did-finish-load', () => log(id, 'did-finish-load'));
  wc.on('dom-ready', () => log(id, 'dom-ready'));
  wc.on('render-process-gone', (_e2, d) => log(id, 'render-process-gone', JSON.stringify(d)));
  wc.on('unresponsive', () => log(id, 'UNRESPONSIVE'));
  wc.on('responsive', () => log(id, 'responsive'));
  wc.on('destroyed', () => log(id, 'destroyed'));
  wc.on('console-message', (e, level, message) => {
    const lvl = e && typeof e.level === 'string' ? e.level : level;
    const msg = e && typeof e.message === 'string' ? e.message : message;
    if (lvl === 'warning' || lvl === 'error' || lvl >= 2) log(id, 'konsole', lvl, short(msg, 200));
  });
});

app.whenReady().then(() => {
  const { session, webContents } = require('electron');
  if (FULL) {
    try {
      const sw = session.defaultSession.serviceWorkers;
      sw.on('running-status-changed', (d) => log('sw: status', d.versionId, d.runningStatus));
      sw.on('console-message', (_e, d) => log('sw: konsole', short(d.message, 200)));
      sw.on('registration-completed', (_e, d) => log('sw: registriert', d.scope));
      log('sw: laufend beim Start', JSON.stringify(sw.getAllRunning()));
    } catch (e) { log('sw: Mitschrift nicht möglich:', e.message); }
    try {
      let n = 0;
      const wr = session.defaultSession.webRequest;
      const from = (d) => (d.webContentsId ? `wc${d.webContentsId}` : 'ohne Fenster');
      wr.onSendHeaders((d) => { if (++n <= 90) log('netz →', d.method, short(d.url, 110), d.resourceType, from(d)); });
      wr.onCompleted((d) => { if (++n <= 90) log('netz ←', d.statusCode, short(d.url, 110), d.fromCache ? '(Zwischenspeicher)' : ''); });
      wr.onErrorOccurred((d) => { if (++n <= 90) log('netz FEHLER', d.error, short(d.url, 110)); });
    } catch (e) { log('netz: Mitschrift nicht möglich:', e.message); }
  }
  let beats = 0;
  const timer = setInterval(async () => {
    if (++beats > 20) { clearInterval(timer); return; }
    try {
      for (const wc of webContents.getAllWebContents()) {
        let state = `url=${short(wc.getURL(), 70) || '(leer)'} lädt=${wc.isLoading()} wartet=${wc.isWaitingForResponse()} abgestürzt=${wc.isCrashed()}`;
        if (FULL) {
          const answer = await Promise.race([
            wc.executeJavaScript('document.readyState + " | " + document.title + " | sw=" + !!(navigator.serviceWorker && navigator.serviceWorker.controller)', true).catch((e) => 'Fehler: ' + e.message),
            new Promise((r) => setTimeout(() => r('KEINE ANTWORT'), 1500)),
          ]);
          state += ` seite=[${answer}]`;
        }
        log(`puls ${beats}: wc${wc.id}`, state);
      }
      log(`puls ${beats}: prozesse`, app.getAppMetrics().map((m) => `${m.type}${m.serviceName ? ':' + m.serviceName : ''}`).join(', '));
    } catch (e) { log('puls: Fehler', e.message); }
  }, 2000);
  if (timer.unref) timer.unref();
});
