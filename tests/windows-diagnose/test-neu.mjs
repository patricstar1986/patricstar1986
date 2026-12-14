// VORÜBERGEHEND (Fehlersuche): Kopie des korrigierten Tests aus windows-app/test/test.mjs, damit er
// auf einem Windows-Rechner von GitHub geprüft werden kann, bevor er den eigentlichen Test ersetzt.
// Tests der Windows-App (Electron) gegen den nachgebauten Home Assistant.
//   Voraussetzung: npm install hier und in ../tests/musik-app
//   Linux ohne Bildschirm: xvfb-run -a node test/test.mjs [--shots <ordner>]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock } from '../musik-app/mock-ha.mjs';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../windows-app');
const require = createRequire(path.join(APP_DIR, 'package.json'));
const { _electron: electron, chromium } = require('playwright');
const ELECTRON = require(path.join(APP_DIR, 'node_modules/electron'));
const shotsIdx = process.argv.indexOf('--shots');
const SHOTS = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null;

const mock = await startMock({ port: 0, quiet: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'musik-win-test-'));
const APP_URL = `${mock.url}/local/musik/index.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ', name); }
  catch (e) { console.log('  FEHLER', name); console.log(e); process.exitCode = 1; }
}
const launch = () => electron.launch({ executablePath: ELECTRON, args: [APP_DIR, '--no-sandbox', `--user-data-dir=${userData}`], timeout: 60000 });
const waitCall = async (page, pred) => {
  for (let i = 0; i < 60; i++) { const c = [...mock.state.calls].reverse().find(pred); if (c) return c; await page.waitForTimeout(50); }
  throw new Error('Aufruf nicht gesehen');
};
// Erst weiter, wenn der Prozess wirklich beendet ist: sonst trifft der nächste Start
// unter Windows noch auf die „nur eine Instanz“-Sperre der alten.
async function closeApp(a) {
  if (!a) return;
  const proc = a.process();
  const exited = proc.exitCode !== null ? Promise.resolve() : new Promise((r) => proc.once('exit', r));
  await a.close();
  await Promise.race([exited, sleep(10000)]);
  await sleep(1500);
}

// Start wie beim Anwender, also ohne Testwerkzeug; es verbindet sich erst, wenn die Seite geladen ist.
// Grund: Ist das Testwerkzeug schon beim Start dabei, hält es den Service Worker der Musik-App an und
// gibt ihn erst wieder frei, wenn die Seite geladen ist – die Seite lädt aber erst, wenn der Service
// Worker läuft. Der Start blieb dann stehen (auf den Windows-Rechnern von GitHub fast immer).
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
async function startLikeUser() {
  const port = await freePort();
  const proc = spawn(ELECTRON, [APP_DIR, '--no-sandbox', `--user-data-dir=${userData}`, `--remote-debugging-port=${port}`], { stdio: 'ignore' });
  let seen = 'Fernsteuer-Anschluss antwortet nicht';
  for (const end = Date.now() + 60000; ;) {
    if (proc.exitCode !== null) throw new Error(`Die App hat sich beim Start beendet (Code ${proc.exitCode}).`);
    if (Date.now() > end) { proc.kill(); throw new Error(`Die App hat nach 60 s keine Seite geladen (${seen}).`); }
    await sleep(100);
    try {
      const pages = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page');
      seen = pages.map((t) => `${t.url || 'leere Seite'} „${t.title}“`).join(', ') || 'noch kein Fenster';
      if (pages.some((t) => t.title)) break; // einen Titel gibt es erst, wenn eine Seite wirklich geladen ist
    } catch { /* Anschluss noch nicht offen */ }
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  return { proc, browser, page: browser.contexts()[0].pages()[0] };
}
async function stopLikeUser({ proc, browser, page }) {
  const exited = proc.exitCode !== null ? Promise.resolve(true) : new Promise((r) => proc.once('exit', () => r(true)));
  await page.close().catch(() => {}); // Fenster zu → die App beendet sich selbst
  await browser.close().catch(() => {});
  if (!await Promise.race([exited, sleep(10000).then(() => false)])) proc.kill();
  await sleep(1500);
}
const clickMenu = (app, top, index) => app.evaluate(({ Menu }, [t, i]) => Menu.getApplicationMenu().items[t].submenu.items[i].click(), [top, index]);

console.log('Musik für Windows – Tests');
let app = await launch();
let page = await app.firstWindow();

await test('Erster Start zeigt die Einrichtung', async () => {
  await page.waitForSelector('#home');
  assert.match(page.url(), /^file:.*setup\.html/);
  await page.waitForFunction(() => document.getElementById('home').value === 'http://homeassistant.local:8123');
  assert.match(await page.textContent('#version'), /Musik für Windows 1\./);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/windows-einrichtung.png` });
});

await test('Falsche Adresse wird verständlich abgelehnt', async () => {
  await page.fill('#home', 'http://127.0.0.1:9');
  await page.click('#save');
  await page.waitForSelector('#message:not([hidden])');
  assert.match(await page.textContent('#message'), /antwortet kein Home Assistant/);
  await page.fill('#home', 'kein gültiger name!');
  await page.click('#save');
  await page.waitForFunction(() => /ungültig/.test(document.getElementById('message').textContent));
});

await test('Richtige Adresse lädt die Musik-App aus Home Assistant', async () => {
  await page.fill('#home', mock.url.replace('http://', '') + '/');   // ohne http:// und mit Schrägstrich eingegeben
  await page.fill('#remote', 'https://beispiel.ui.nabu.casa');
  await page.click('#save');
  await page.waitForURL(APP_URL);
  await page.waitForSelector('#login:not([hidden])');
  await page.click('#loginBtn');
  await page.waitForSelector('#app:not([hidden])');
  await page.waitForFunction(() => document.getElementById('miniTitle').textContent === "I'm on Your Side");
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), 'Musik');
  assert.equal(await page.evaluate(() => typeof window.musikSetup), 'undefined', 'Seiten aus Home Assistant bekommen keinen Zugriff auf die Einstellungen');
  const saved = JSON.parse(fs.readFileSync(path.join(userData, 'einstellungen.json'), 'utf8'));
  assert.equal(saved.home, mock.url);
  assert.equal(saved.remote, 'https://beispiel.ui.nabu.casa');
  if (SHOTS) { await page.waitForFunction(() => !document.querySelector('#home .skeleton')); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/windows-start.png` }); }
});

await test('Wiedergabe-Befehle aus Windows (Menü, Medientasten, Taskleiste) steuern den Player', async () => {
  await clickMenu(app, 1, 0);
  const c = await waitCall(page, (x) => x.service === 'media_pause');
  assert.deepEqual(c.target, { entity_id: 'media_player.ambeo_soundbar_plus_cast' });
  await clickMenu(app, 1, 1);
  await waitCall(page, (x) => x.service === 'media_next_track');
  const keys = await app.evaluate(({ globalShortcut }) => ['MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack'].map((k) => globalShortcut.isRegistered(k)));
  console.log('        Medientasten registriert:', keys.join(', '), '(unter Linux/Xvfb evtl. nicht möglich)');
});

await test('Startseite kommt immer frisch aus Home Assistant (kein Zwischenspeicher)', async () => {
  const before = mock.state.indexRequests || 0;
  // Erst weiter, wenn die Seite wirklich neu geladen ist (die Markierung „alt“ ist dann weg).
  // Auf langsamen Rechnern lief der Test sonst der Seite davon.
  const reloadWith = async (index) => {
    await page.evaluate(() => { document.title = 'alt'; });
    await clickMenu(app, 0, index);
    await page.waitForFunction(() => document.title !== 'alt' && document.querySelector('#app') && !document.querySelector('#app').hidden, null, { timeout: 30000 });
  };
  await reloadWith(1); // F5
  await reloadWith(2); // Strg + F5
  for (let i = 0; i < 100 && (mock.state.indexRequests || 0) < before + 2; i++) await page.waitForTimeout(100);
  assert.ok((mock.state.indexRequests || 0) >= before + 2, `index.html neu geladen (${before} → ${mock.state.indexRequests})`);
});

await test('Fremde Adressen werden nicht im Fenster geöffnet', async () => {
  await app.evaluate(({ shell }) => { shell.openExternal = async (url) => { globalThis.__extern = url; }; });
  await page.evaluate(() => { location.href = 'https://example.com/irgendwo'; });
  await page.waitForTimeout(600);
  assert.equal(page.url(), APP_URL);
  assert.equal(await app.evaluate(() => globalThis.__extern), 'https://example.com/irgendwo');
});

await test('Nach Neustart direkt in der App, Anmeldung bleibt erhalten', async () => {
  await closeApp(app);
  app = null;
  const user = await startLikeUser();
  try {
    assert.equal(user.page.url(), APP_URL);
    await user.page.waitForSelector('#app:not([hidden])');
    assert.equal(await user.page.isHidden('#login'), true, 'keine erneute Anmeldung nötig');
    console.log('        Service Worker steuert die Seite:', await user.page.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller)));
  } finally {
    await stopLikeUser(user);
  }
});

await test('Home Assistant nicht erreichbar → Einrichtung mit Hinweis; Adressen ändern über das Menü', async () => {
  await closeApp(app);
  const cfgFile = path.join(userData, 'einstellungen.json');
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  fs.writeFileSync(cfgFile, JSON.stringify({ ...cfg, home: 'http://127.0.0.1:9', remote: '' }));
  app = await launch();
  page = await app.firstWindow();
  await page.waitForSelector('#message:not([hidden])');
  assert.match(await page.textContent('#message'), /nicht erreichbar/);
  await page.fill('#home', mock.url);
  await page.click('#save');
  await page.waitForURL(APP_URL);
  await clickMenu(app, 0, 0);
  await page.waitForURL(/setup\.html/);
  assert.equal(await page.inputValue('#home'), mock.url);
});

await closeApp(app);
await mock.close();
fs.rmSync(userData, { recursive: true, force: true });
console.log(`${passed} Tests bestanden${process.exitCode ? ', es gab Fehler' : ''}.`);
