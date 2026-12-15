// Browser-Tests der Musik-App gegen den nachgebauten Home Assistant.
//   cd tests/musik-app && npm install && node test.mjs [--shots <ordner>]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startMock } from './mock-ha.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const shotsIdx = process.argv.indexOf('--shots');
const SHOTS = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null;

const mock = await startMock({ port: 0, quiet: true });
mock.state.admin = false; // zunächst ohne Admin-Rechte: „Dieses Gerät“ kann sich nicht von selbst verbinden
const APP = `${mock.url}/local/musik/index.html`;
const browser = await chromium.launch();
const errors = [];
let passed = 0;

// Attrappe für die Sendspin-Bibliothek: meldet sich beim Test-Server nur mit ihrem Namen an.
// (Die echte Bibliothek wurde getrennt gegen einen echten Sendspin-Server geprüft.)
const SENDSPIN_STUB = `
export class SendspinPlayer {
  constructor(cfg) { this.cfg = cfg; this.unlocked = 0; this.isConnected = false; window.__sendspin = this; }
  async unlock() { this.unlocked++; }
  async connect() {
    const u = new URL(this.cfg.baseUrl);
    const ws = new WebSocket((u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host + u.pathname.replace(/\\/$/, '') + '/sendspin');
    this.ws = ws;
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('Sendspin-Attrappe: keine Verbindung')); });
    ws.send(JSON.stringify({ type: 'hello', name: this.cfg.clientName, product: this.cfg.productName }));
    this.isConnected = true;
  }
  disconnect() { if (this.ws) this.ws.close(); this.isConnected = false; }
  get isPlaying() { return false; }
}`;

async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ', name); }
  catch (e) { console.log('  FEHLER', name); console.log(e); process.exitCode = 1; }
}
const lastCall = (pred) => [...mock.state.calls].reverse().find(pred);
const waitCall = async (page, pred) => {
  for (let i = 0; i < 60; i++) { const c = lastCall(pred); if (c) return c; await page.waitForTimeout(50); }
  throw new Error('Aufruf nicht gesehen');
};
/** Wiedergabe-Anfragen an Music Assistant; lange Listen schickt die App in Portionen – warten, bis alle Titel da sind */
const playList = () => mock.state.calls.filter((c) => c.ma === 'player_queues/play_media');
const mediaCount = (calls) => calls.reduce((n, c) => n + [].concat(c.args.media).length, 0);
const playCalls = async (page, total) => {
  for (let i = 0; i < 160 && mediaCount(playList()) < total; i++) await page.waitForTimeout(50);
  assert.equal(mediaCount(playList()), total, 'alle Titel sind bei Music Assistant angekommen');
  return playList();
};
const IGNORED = /broken\.jpg|ERR_CONNECTION_REFUSED|ERR_UNSAFE_PORT|ERR_TUNNEL_CONNECTION_FAILED|ERR_NAME_NOT_RESOLVED|example\.invalid|:8927\/sendspin/;

async function newPage(opts = { viewport: { width: 1280, height: 860 } }) {
  const ctx = await browser.newContext(opts);
  await ctx.route('**/vendor/sendspin.js', (r) => r.fulfill({ contentType: 'text/javascript', body: SENDSPIN_STUB }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORED.test(m.text() + ' ' + (m.location()?.url || ''))) errors.push(m.text()); });
  return page;
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const sheetNames = (page) => page.$$eval('#sheetBody .sheet-item .name', (els) => els.map((e) => e.textContent));

console.log('Musik-App – Browser-Tests');
const page = await newPage();

await test('Anmeldung über die Home-Assistant-Anmeldeseite', async () => {
  await page.goto(APP);
  await page.waitForSelector('#login:not([hidden])');
  assert.equal(await page.inputValue('#hassUrl'), mock.url, 'Adresse vorausgefüllt');
  await page.click('#loginBtn');
  await page.waitForSelector('#app:not([hidden])');
  assert.ok(mock.state.calls.some((c) => c.auth === 'authorization_code'));
  assert.ok(!page.url().includes('code='), 'Code aus der Adresse entfernt');
});

await test('Startseite: große Kacheln, Reihen und Mini-Player', async () => {
  await page.waitForFunction(() => document.querySelectorAll('#home .hero:not(.skeleton)').length === 8);
  await page.waitForFunction(() => !document.querySelector('#home .skeleton'));
  const titles = await page.$$eval('#home .shelf-title', (h) => h.map((x) => x.textContent));
  assert.deepEqual(titles, ['Deine Playlists', 'Zuletzt gehört', 'Neu in deiner Mediathek', 'Künstler aus deiner Mediathek', 'Radiosender', 'Wiederentdecken', 'Neueste Alben']);
  assert.equal(await page.textContent('#home .hero .hero-over'), 'Playlist');
  assert.equal(await page.textContent('#pageTitle'), 'Startseite');
  assert.equal(await page.textContent('#deviceName'), 'AMBEO Soundbar Plus', 'spielender Player automatisch gewählt');
  await page.waitForSelector('#mini:not([hidden])');
  assert.equal(await page.textContent('#miniTitle'), "I'm on Your Side");
  assert.match(await page.textContent('#miniSub'), /The Glorious Sons · AMBEO/);
  const recent = lastCall((c) => c.service === 'get_library' && c.data.order_by === 'last_played_desc' && c.data.media_type === 'album');
  assert.equal(recent.data.config_entry_id, '01TESTENTRY');
  await shot(page, 'desktop-start');
});

await test('Reihen lassen sich mit Pfeilen durchblättern', async () => {
  const wrap = '#home [data-shelf=recent] .shelf-wrap';
  await page.hover(wrap);
  await page.waitForSelector(`${wrap} .shelf-arrow.right:not([hidden])`);
  assert.equal(await page.isVisible(`${wrap} .shelf-arrow.left`), false, 'am Anfang kein Pfeil nach links');
  await page.click(`${wrap} .shelf-arrow.right`);
  await page.waitForFunction((w) => document.querySelector(`${w} .shelf`).scrollLeft > 100, wrap);
  await page.waitForSelector(`${wrap} .shelf-arrow.left:not([hidden])`);
  await page.click(`${wrap} .shelf-arrow.left`);
  await page.waitForFunction((w) => document.querySelector(`${w} .shelf`).scrollLeft < 8, wrap);
});

await test('Wiedergabe-Ansicht öffnen und steuern', async () => {
  assert.equal(await page.isVisible('#now'), false);
  await page.click('#miniOpen');
  await page.waitForSelector('#now:not([hidden])');
  assert.equal(await page.textContent('#nowTitle'), "I'm on Your Side");
  assert.equal(await page.textContent('#nowArtist'), 'The Glorious Sons');
  assert.equal(await page.textContent('#nowDevice'), 'AMBEO Soundbar Plus');
  await page.waitForSelector('#nowArt:not([hidden])');
  assert.match(await page.getAttribute('#nowArt', 'src'), /\/api\/media_player_proxy\//);
  assert.equal(await page.textContent('#durTime'), '3:45');
  assert.equal(await page.isVisible('#powerBtn'), false, 'kein Ein/Aus bei Playern, die das nicht können');
  assert.equal(await page.isVisible('#autoplayBtn'), false, 'Autoplay nur mit direktem Draht zu Music Assistant');
  await shot(page, 'desktop-wiedergabe');

  await page.click('#playBtn');
  const c = await waitCall(page, (x) => x.service === 'media_pause');
  assert.deepEqual(c.target, { entity_id: 'media_player.ambeo_soundbar_plus_cast' });
  await page.waitForFunction(() => document.querySelector('#playBtn').getAttribute('aria-label') === 'Wiedergabe');
  await page.click('#playBtn');
  await waitCall(page, (x) => x.service === 'media_play');

  await page.$eval('#volume', (v) => { v.value = '42'; v.dispatchEvent(new Event('input')); v.dispatchEvent(new Event('change')); });
  await waitCall(page, (x) => x.service === 'volume_set' && x.data.volume_level === 0.42);
  await page.click('#shuffleBtn');
  assert.equal((await waitCall(page, (x) => x.service === 'shuffle_set')).data.shuffle, false);
  await page.click('#repeatBtn');
  assert.equal((await waitCall(page, (x) => x.service === 'repeat_set')).data.repeat, 'all');
  const box = await page.locator('#progressBar').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const seek = await waitCall(page, (x) => x.service === 'media_seek');
  assert.ok(Math.abs(seek.data.seek_position - 112) <= 2, `Position ${seek.data.seek_position}`);
});

await test('Warteschlange: aktueller und nächster Titel', async () => {
  await page.click('#queueBtn');
  await page.waitForSelector('#sheetBody .queue-item');
  const text = await page.textContent('#sheetBody');
  assert.match(text, /Titel 5 von 18/);
  assert.match(text, /Läuft gerade.*I'm on Your Side/s);
  assert.match(text, /Als Nächstes.*Move Along/s);
  assert.match(text, /und 12 weitere Titel/);
  assert.deepEqual((await waitCall(page, (x) => x.service === 'get_queue')).target, { entity_id: 'media_player.ambeo_soundbar_plus_cast' });
  await shot(page, 'desktop-warteschlange');
  await page.keyboard.press('Escape');
  await page.click('#nextBtn');
  await waitCall(page, (x) => x.service === 'media_next_track');
  await page.waitForFunction(() => document.querySelector('#nowTitle').textContent === 'Move Along');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#now', { state: 'hidden' });
});

await test('Gerät wechseln und Wiedergabe mitnehmen', async () => {
  await page.click('#deviceBtn');
  assert.deepEqual(await sheetNames(page), ['Dieses Gerät', 'AMBEO Soundbar Plus', 'BRAVIA', 'Küche']);
  assert.match(await page.textContent('#sheetBody'), /1 nicht erreichbare/);
  await page.click('#sheetBody .sheet-item[data-entity="media_player.kuche_2"] .grow-btn');
  await page.waitForSelector('#sheet', { state: 'hidden' });
  assert.equal(await page.textContent('#deviceName'), 'Küche');
  await page.click('#toast button');
  const t = await waitCall(page, (x) => x.service === 'transfer_queue');
  assert.deepEqual(t.target, { entity_id: 'media_player.kuche_2' });
  assert.equal(t.data.source_player, 'media_player.ambeo_soundbar_plus_cast');
  await page.waitForFunction(() => /Move Along/.test(document.querySelector('#miniTitle').textContent)
    && /Küche/.test(document.querySelector('#miniSub').textContent));
});

await test('Lautsprecher gruppieren und wieder lösen', async () => {
  await page.click('#miniDevice');
  const ambeo = '#sheetBody .sheet-item[data-entity="media_player.ambeo_soundbar_plus_cast"]';
  await page.click(`${ambeo} .group-btn`);
  const j = await waitCall(page, (x) => x.service === 'join');
  assert.deepEqual(j.target, { entity_id: 'media_player.kuche_2' });
  assert.deepEqual(j.data.group_members, ['media_player.ambeo_soundbar_plus_cast']);
  await page.waitForSelector(`${ambeo} .group-btn.active`);
  assert.equal(await page.$$eval('#sheetBody .row-volume', (r) => r.length), 2, 'Lautstärke je Raum');
  assert.equal(await page.textContent('#deviceName'), 'Küche');
  assert.match(await page.textContent('#miniSub'), /Küche \+ 1/);
  await page.$eval(`${ambeo} + .row-volume input`, (v) => { v.value = '33'; v.dispatchEvent(new Event('input')); v.dispatchEvent(new Event('change')); });
  const v = await waitCall(page, (x) => x.service === 'volume_set' && x.data.volume_level === 0.33);
  assert.deepEqual(v.target, { entity_id: 'media_player.ambeo_soundbar_plus_cast' });
  await shot(page, 'desktop-geraete');
  await page.waitForTimeout(900);
  await page.click(`${ambeo} .group-btn`);
  assert.deepEqual((await waitCall(page, (x) => x.service === 'unjoin')).target, { entity_id: 'media_player.ambeo_soundbar_plus_cast' });
  await page.waitForSelector(`${ambeo} .group-btn:not(.active)`);
  await page.keyboard.press('Escape');
});

await test('Dieses Gerät: ohne Admin-Rechte verständliche Meldung', async () => {
  await page.click('#deviceBtn');
  await page.click('#localRow .grow-btn');
  await page.waitForSelector('#sheetBody .hint.error');
  assert.match(await page.textContent('#sheetBody .hint.error'), /Admin-Konto/);
  assert.equal(mock.state.sendspinClients.length, 0);
  mock.state.admin = true;
});

await test('Dieses Gerät: als Lautsprecher anmelden und Musik darauf starten', async () => {
  await page.click('#localRow .grow-btn');
  await page.waitForFunction(() => document.querySelector('#deviceName').textContent === 'Dieses Gerät', null, { timeout: 15000 });
  assert.deepEqual(mock.state.sendspinClients, ['Browser (Musik-App)']);
  assert.ok(mock.state.calls.some((c) => c.supervisor === '/ingress/session'));
  const cfg = await page.evaluate(() => ({ product: window.__sendspin.cfg.productName, base: window.__sendspin.cfg.baseUrl, unlocked: window.__sendspin.unlocked }));
  assert.equal(cfg.product, 'Musik-App', 'nicht „Web Player“, sonst gibt Music Assistant das Gerät nicht an HA weiter');
  assert.match(cfg.base, /\/api\/hassio_ingress\/TESTINGRESSTOKEN$/);
  assert.ok(cfg.unlocked > 0, 'Ton wurde per Nutzeraktion freigeschaltet');
  assert.ok(await page.$eval('#deviceBtn', (b) => b.classList.contains('local')));
  await page.keyboard.press('Escape');

  await page.fill('#sideSearch', 'antenne');
  await page.click('#searchResults .card:has-text("Antenne Vorarlberg") .card-hit');
  const c = await waitCall(page, (x) => x.service === 'play_media' && x.data.media_id === 'tunein://radio/s1');
  assert.deepEqual(c.target, { entity_id: 'media_player.browser_musik_app' });
  await page.waitForFunction(() => /Dieses Gerät/.test(document.querySelector('#miniSub').textContent));

  await page.reload();
  await page.waitForFunction(() => document.querySelector('#deviceName').textContent === 'Dieses Gerät', null, { timeout: 15000 });
  assert.equal(mock.state.sendspinClients.length, 2, 'nach Neuladen automatisch wieder verbunden');
  await page.click('#deviceBtn');
  await page.waitForSelector('#localRow.selected');
  assert.ok(!(await sheetNames(page)).includes('Browser (Musik-App)'), 'eigenes Gerät nicht doppelt in der Liste');
  await shot(page, 'desktop-dieses-geraet');
  await page.click('#localRow .btn');
  await page.waitForFunction(() => document.querySelector('#deviceName').textContent !== 'Dieses Gerät');
  await page.keyboard.press('Escape');
});

await test('Startseite mit Empfehlungen direkt von Music Assistant', async () => {
  await page.click('.tab[data-tab=home]');
  await page.click('.tab[data-tab=home]'); // zweiter Klick lädt neu
  await page.waitForFunction(() => document.querySelectorAll('#maTop .hero').length === 3);
  assert.deepEqual(await page.$$eval('#maTop .shelf-title', (h) => h.map((x) => x.textContent)), ['Für dich zusammengestellt']);
  assert.deepEqual(await page.$$eval('#maTop .hero-title', (h) => h.map((x) => x.textContent)), ['Patrics Sender', 'Energie', 'Chill-Mix'], 'Ordner werden ausgelassen');
  await page.waitForFunction(() => document.querySelectorAll('#maLib .shelf-title').length === 2);
  assert.deepEqual(await page.$$eval('#maLib .shelf-title', (h) => h.map((x) => x.textContent)), ['Zuletzt gespielt', 'Vergessene Alben'], 'deutsche Titel, abgeschaltete und leere Reihen fehlen');
  const shelves = await page.$$eval('#home [data-shelf]', (e) => e.map((x) => x.dataset.shelf));
  assert.deepEqual(shelves, ['hero', 'radio', 'newest'], 'doppelte Reihen aus Home Assistant entfallen');
  const src = await page.getAttribute('#maTop .hero:has-text("Energie") img', 'src');
  assert.match(src, /\/api\/hassio_ingress\/TESTINGRESSTOKEN\/imageproxy\/px901\?size=256$/, 'Bilder über Home Assistant');
  await page.waitForFunction(() => document.querySelector('#maTop .hero:nth-child(2) img')?.naturalWidth > 0);
  // Eintrag ohne Bild bekommt ein farbiges Ersatz-Cover mit Namen
  await page.waitForSelector('#maTop .hero:has-text("Patrics Sender") .gen-cover');
  assert.equal(await page.textContent('#maTop .hero:has-text("Patrics Sender") .gen-name'), 'Patrics Sender');
  await shot(page, 'desktop-empfehlungen');
  await page.click('#maLib .card:has-text("50ft Queenie") .card-hit');
  const c = await waitCall(page, (x) => x.service === 'play_media' && x.data.media_id === 'library://track/18335');
  assert.equal(c.data.media_type, 'track');
});

await test('Stöbern: Musikrichtung wählen, Beispiele aus Diensten und Mediathek', async () => {
  await page.click('#sideBrowse');
  await page.waitForSelector('#browse .genre-tile');
  assert.equal(await page.$$eval('#browse .genre-tile', (t) => t.length), 26);
  await shot(page, 'desktop-stoebern');
  await page.click('#browse .genre-tile:has-text("Rock")');
  await page.waitForSelector('#detail .genre-head:has-text("Rock")');
  await page.waitForSelector('#detail .card:has-text("Rock Antenne")');
  const s = await waitCall(page, (x) => x.service === 'search' && x.data.name === 'Rock');
  assert.equal(s.data.library_only, false);
  await page.waitForSelector('#detail h3:has-text("Künstler aus deiner Mediathek")');
  const titles = await page.$$eval('#detail h3', (h) => h.map((x) => x.textContent));
  assert.deepEqual(titles, ['Radiosender', 'Künstler aus deiner Mediathek', 'Alben aus deiner Mediathek']);
  assert.deepEqual(lastCall((x) => x.ma === 'music/genres/overview').args, { item_id: '7', limit: 40 });
  const more = lastCall((x) => x.service === 'search' && x.data.name === 'Rock Hits');
  assert.deepEqual(more.data.media_type, ['playlist'], 'zusätzliche Playlists zur Richtung');
  assert.equal(await page.$$eval('#detail .shelf-wrap .shelf-arrow', (b) => b.length), 6, 'jede Reihe hat Pfeile');
  await shot(page, 'desktop-musikrichtung');
  await page.click('#detail .card:has-text("Innuendo") .card-hit');
  await page.waitForSelector('#detail .detail-title:has-text("Innuendo")');
  await page.click('#backBtn');
  await page.waitForSelector('#detail .genre-head:has-text("Rock")');
  await page.click('#backBtn');
  await page.waitForSelector('#browse .genre-tile');
});

await test('Vollständige Warteschlange: anzeigen, Titel anspringen, entfernen', async () => {
  const id = 'media_player.kuche_2';
  Object.assign(mock.state.states[id].attributes, { media_title: 'Titel 4', media_artist: 'Künstler 4', media_content_id: 'library://track/4', media_duration: 184, media_position: 3, media_position_updated_at: new Date().toISOString() });
  mock.state.states[id].state = 'playing';
  mock.state.queues[id] = { items: 18, index: 4 };
  mock.emitState(id);
  await page.click('#deviceBtn');
  await page.click(`#sheetBody .sheet-item[data-entity="${id}"] .grow-btn`);
  await page.waitForFunction(() => document.querySelector('#miniTitle').textContent === 'Titel 4');
  await page.click('#miniQueue');
  await page.waitForFunction(() => document.querySelectorAll('#queueList .row').length === 14);
  assert.deepEqual(lastCall((x) => x.ma === 'player_queues/items').args.offset, 4);
  assert.match(await page.textContent('#sheetBody'), /Titel 5 von 18/);
  assert.match(await page.textContent('#queueList .row.playing'), /Titel 4.*Läuft gerade/s);
  assert.match(await page.getAttribute('#queueList .row:nth-child(2) img', 'src'), /imageproxy\/pq5\?size=256$/);
  await shot(page, 'desktop-warteschlange-voll');
  await page.click('#queueList .row:nth-child(3) .row-main');
  assert.deepEqual((await waitCall(page, (x) => x.ma === 'player_queues/play_index')).args, { queue_id: 'up20', index: 'qi6' });
  // umsortieren: nach unten, nach oben, als Nächstes
  await page.click('#queueList .row:nth-child(2) [aria-label$="nach unten"]');
  assert.deepEqual((await waitCall(page, (x) => x.ma === 'player_queues/move_item')).args, { queue_id: 'up20', queue_item_id: 'qi5', pos_shift: 1 });
  await page.waitForSelector('#queueList .row:nth-child(4) [aria-label$="nach oben"]');
  await page.click('#queueList .row:nth-child(4) [aria-label$="nach oben"]');
  assert.deepEqual(lastCall((x) => x.ma === 'player_queues/move_item').args.pos_shift, -1);
  await page.waitForSelector('#queueList .row:nth-child(5) [aria-label$="als Nächstes"]');
  await page.click('#queueList .row:nth-child(5) [aria-label$="als Nächstes"]');
  assert.deepEqual(lastCall((x) => x.ma === 'player_queues/move_item').args, { queue_id: 'up20', queue_item_id: 'qi8', pos_shift: 0 });
  // einzeln entfernen
  await page.waitForSelector('#queueList .row:nth-child(2) [aria-label$="aus der Warteschlange entfernen"]');
  await page.click('#queueList .row:nth-child(2) [aria-label$="aus der Warteschlange entfernen"]');
  assert.deepEqual((await waitCall(page, (x) => x.ma === 'player_queues/delete_item')).args, { queue_id: 'up20', item_id_or_index: 'qi5' });
  await page.waitForFunction(() => document.querySelectorAll('#queueList .row').length === 13);
  // mehrere auf einmal entfernen
  mock.state.calls.splice(0);
  await page.click('#queueSelect');
  await page.waitForSelector('#selBar:not([hidden])');
  await page.click('#queueList .row:nth-child(2) .row-main');
  await page.click('#queueList .row:nth-child(3) .row-check');
  await page.click('#queueList .row:nth-child(4) .row-main');
  assert.equal(await page.textContent('#selCount'), '3 ausgewählt');
  await shot(page, 'desktop-warteschlange-auswahl');
  await page.click('#selActions .sel-btn:has-text("Entfernen")');
  await page.waitForFunction(() => document.querySelector('#selBar').hidden);
  const deleted = mock.state.calls.filter((x) => x.ma === 'player_queues/delete_item').map((x) => x.args.item_id_or_index);
  assert.equal(deleted.length, 3, 'drei Titel entfernt');
  await page.waitForFunction(() => document.querySelectorAll('#queueList .row').length === 10);
  await page.keyboard.press('Escape');
});

await test('Autoplay: passende Titel nach dem Ende der Warteschlange', async () => {
  await page.click('#miniOpen');
  await page.waitForSelector('#autoplayBtn:not([hidden])');
  assert.equal(await page.getAttribute('#autoplayBtn', 'aria-pressed'), 'false');
  await page.click('#autoplayBtn');
  const c = await waitCall(page, (x) => x.ma === 'player_queues/autoplay');
  assert.deepEqual(c.args, { queue_id: 'q_media_player.kuche_2', autoplay_enabled: true });
  await page.waitForSelector('#autoplayBtn.active');
  await shot(page, 'desktop-autoplay');
  await page.click('#queueBtn');
  await page.waitForSelector('#queueAutoplay:has-text("Autoplay: an")');
  assert.match(await page.textContent('#sheetBody'), /spielt Music Assistant passende Titel weiter/);
  await page.click('#queueAutoplay');
  await page.waitForSelector('#queueAutoplay:has-text("Autoplay: aus")');
  assert.equal(lastCall((x) => x.ma === 'player_queues/autoplay').args.autoplay_enabled, false);
  await page.waitForSelector('#autoplayBtn:not(.active)');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
});

await test('Seitenleiste: Playlists ein- und ausklappen, Zustand bleibt erhalten', async () => {
  await page.waitForSelector('#sidePlaylists .side-item');
  assert.equal(await page.isVisible('#sidePlaylists'), true);
  await page.click('#sidePlaylistsToggle');
  assert.equal(await page.isVisible('#sidePlaylists'), false);
  assert.equal(await page.isVisible('.side-item[data-lib=playlist]'), false);
  assert.equal(await page.getAttribute('#sidePlaylistsToggle', 'aria-expanded'), 'false');
  assert.equal(await page.isVisible('.side-item[data-lib=album]'), true, 'der Rest der Seitenleiste bleibt');
  await page.reload();
  await page.waitForSelector('#app:not([hidden])');
  assert.equal(await page.isVisible('#sidePlaylists'), false, 'nach Neuladen weiter eingeklappt');
  await page.click('#sidePlaylistsToggle');
  await page.waitForSelector('#sidePlaylists .side-item');
  await page.click('#sidePlaylists .side-item:has-text("Playlist 02")');
  await page.waitForSelector('#detail .detail-title:has-text("Playlist 02")');
});

await test('Radio: eigener Bereich mit den Sendern der Mediathek', async () => {
  await page.click('.tab[data-tab=radio]');
  assert.equal(await page.textContent('#pageTitle'), 'Radio');
  await page.waitForSelector('#radio .card:has-text("Antenne Vorarlberg")');
  assert.equal(await page.$$eval('#radio .card', (c) => c.length), 3);
  await page.click('#radio .btn');
  await page.waitForSelector('#view-search:not([hidden])');
  assert.equal(await page.textContent('#searchTypes .chip.active'), 'Radio');
  await page.click('#searchTypes .chip:has-text("Alles")');
});

await test('Bibliothek: Playlists laden, nachladen, kaputte Bilder, Favoriten', async () => {
  await page.click('.tab[data-tab=library]');
  assert.equal(await page.textContent('#pageTitle'), 'Mediathek');
  await page.waitForFunction(() => document.querySelectorAll('#libList .card').length === 50);
  await page.locator('#libMore').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('#libList .card').length === 60);
  await page.waitForFunction(() => document.querySelectorAll('#libList div.card-art').length >= 8, null, { timeout: 5000 });
  await page.click('#libFav');
  await page.waitForFunction(() => document.querySelectorAll('#libList .card').length === 12);
  await page.click('#libFav');
  await page.waitForFunction(() => document.querySelectorAll('#libList .card').length === 50);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'desktop-bibliothek');
});

await test('„Alle anzeigen“ führt in die passende Bibliotheksansicht', async () => {
  await page.click('.tab[data-tab=home]');
  await page.click('#home [data-shelf=newest] .shelf-more');
  await page.waitForSelector('#libList .card:has-text("Classic Queen")');
  assert.equal(await page.inputValue('#libOrder'), 'year_desc');
  assert.equal(await page.textContent('#libTypes .chip.active'), 'Alben');
});

await test('Album öffnen: Titel spielen das Album ab dieser Stelle weiter', async () => {
  mock.state.calls.splice(0);
  await page.click('#libList .card:has-text("1000 Jahre EAV") .card-hit');
  await page.waitForSelector('#detail .track-row:has-text("Woodstock")');
  assert.equal(await page.$$eval('#detail .track-row', (r) => r.length), 3);
  assert.equal(await page.textContent('#detail .track-row .row-num'), '1');
  assert.match(await page.textContent('#detail .detail-meta-line'), /3 Titel/);
  await page.click('#detail .track-row:has-text("Woodstock") .row-main');
  const c = await waitCall(page, (x) => x.ma === 'player_queues/play_media');
  assert.equal(c.args.media, 'library://album/4356');
  assert.equal(c.args.start_item, 'library://track/701');
  assert.equal(c.args.option, 'replace');
  mock.state.calls.splice(0);
  await page.click('#detail .play-fab');
  const all = await waitCall(page, (x) => x.ma === 'player_queues/play_media');
  assert.deepEqual([all.args.media, all.args.option, all.args.start_item], ['library://album/4356', 'replace', undefined]);
  await shot(page, 'desktop-album');
  await page.click('#backBtn');
  await page.waitForSelector('#view-library:not([hidden])');
});

await test('Künstler → beliebte Titel und Alben → Album', async () => {
  await page.click('#libTypes .chip:has-text("Künstler")');
  await page.click('#libList .card:has-text("Queen") .card-hit');
  await page.waitForSelector('#detail .detail-title:text-is("Queen")');
  await page.waitForSelector('#detail h3:has-text("Beliebt")');
  assert.equal(await page.$$eval('#detail .track-row', (r) => r.length), 2);
  await page.waitForSelector('#detail .card:has-text("Innuendo")');
  await page.click('#detail .card:has-text("Innuendo") .card-hit');
  await page.waitForSelector('#detail .detail-title:text-is("Innuendo")');
  await page.waitForSelector('#detail .track-row');
  await page.click('#backBtn');
  await page.waitForSelector('#detail .detail-title:text-is("Queen")');
  await page.click('#backBtn');
});

await test('Playlist: mehrere Titel auswählen und in eine neue Playlist legen', async () => {
  await page.click('#libTypes .chip:has-text("Playlists")');
  await page.selectOption('#libOrder', 'name');
  await page.waitForSelector('#libNewPlaylist');
  await page.click('#libList .card:has-text("Playlist 03") .card-hit');
  await page.waitForSelector('#detail .track-row:has-text("Erster Titel")');
  assert.equal(await page.$$eval('#detail .track-row', (r) => r.length), 4, 'Titel kommen in Teilen und werden zusammengesetzt');
  await page.click('#detail .detail-select');
  await page.waitForSelector('#selBar:not([hidden])');
  assert.equal(await page.isVisible('#selActions .sel-btn:has-text("Entfernen")'), false, 'nicht bearbeitbare Playlist: kein Entfernen');
  await page.click('#detail .track-row:has-text("Erster Titel") .row-main');
  await page.click('#detail .track-row:has-text("Dritter Titel") .row-check');
  assert.equal(await page.textContent('#selCount'), '2 ausgewählt');
  await shot(page, 'desktop-auswahl');
  await page.click('#selActions .sel-btn:has-text("Zur Playlist")');
  await page.waitForSelector('#sheetBody .sheet-item:has-text("Neue Playlist")');
  await page.click('#sheetBody .sheet-item:has-text("Neue Playlist")');
  await page.fill('#sheetBody input', 'Lieblinge');
  await page.click('#sheetBody button[type=submit]');
  const created = await waitCall(page, (x) => x.ma === 'music/playlists/create_playlist');
  assert.equal(created.args.name, 'Lieblinge');
  const added = await waitCall(page, (x) => x.ma === 'music/playlists/add_playlist_tracks');
  assert.deepEqual(added.args, { db_playlist_id: '201', uris: ['library://track/501', 'library://track/503'] });
  await page.waitForFunction(() => document.querySelector('#selBar').hidden);
  await page.waitForSelector('#sidePlaylists .side-item:has-text("Lieblinge")');
  await page.click('#backBtn');
});

await test('Playlist bearbeiten: Titel hinzufügen, entfernen, Playlist löschen', async () => {
  await page.click('#sidePlaylists .side-item:has-text("Lieblinge")');
  await page.waitForSelector('#detail .track-row');
  assert.equal(await page.$$eval('#detail .track-row', (r) => r.length), 2);
  // einzelnen Titel über ⋮ in eine andere eigene Playlist legen
  await page.click('#detail .track-row:first-child .row-more');
  await page.click('#sheetBody .sheet-item:has-text("Zur Playlist hinzufügen")');
  await page.click('#sheetBody .sheet-item:has-text("Playlist 02")');
  assert.deepEqual((await waitCall(page, (x) => x.ma === 'music/playlists/add_playlist_tracks' && x.args.db_playlist_id === '2')).args.uris.length, 1);
  // mehrere entfernen
  page.once('dialog', (d) => d.accept());
  await page.click('#detail .detail-select');
  await page.click('#selActions .sel-btn:has-text("Alle")');
  await page.click('#selActions .sel-btn:has-text("Entfernen")');
  const rm = await waitCall(page, (x) => x.ma === 'music/playlists/remove_playlist_tracks');
  assert.deepEqual(rm.args, { db_playlist_id: '201', positions_to_remove: [0, 1] });
  await page.waitForSelector('#detail .empty:has-text("noch leer")');
  // löschen
  page.once('dialog', (d) => d.accept());
  await page.click('#detail .detail-actions [aria-label="Weitere Aktionen"]');
  await page.click('#sheetBody .sheet-item:has-text("Playlist löschen")');
  assert.deepEqual((await waitCall(page, (x) => x.ma === 'music/library/remove_item')).args, { media_type: 'playlist', library_item_id: '201' });
  await page.waitForFunction(() => !/Lieblinge/.test(document.querySelector('#sidePlaylists').textContent));
});

await test('Songtexte laufen mit, Crossfade und Geschwindigkeit', async () => {
  await page.click('#miniLyrics');
  await page.waitForSelector('#lyricsPanel .lyr-line');
  assert.equal(await page.$$eval('#lyricsPanel .lyr-line', (l) => l.length), 4);
  await page.waitForSelector('#lyricsPanel .lyr-line.active');
  assert.ok(await page.$eval('#now', (n) => n.classList.contains('show-lyrics')));
  await shot(page, 'desktop-songtext');
  await page.click('#lyricsPanel .lyr-line:nth-child(3)');
  assert.equal((await waitCall(page, (x) => x.service === 'media_seek')).data.seek_position, 30);
  await page.click('#lyricsBtn');
  assert.equal(await page.isVisible('#lyricsPanel'), false);
  // Crossfade über die Warteschlange
  await page.click('#queueBtn');
  await page.waitForSelector('#queueCrossfade');
  await page.click('#queueCrossfade');
  assert.equal((await waitCall(page, (x) => x.ma === 'player_queues/crossfade')).args.crossfade_enabled, true);
  await page.waitForSelector('#queueCrossfade:has-text("Crossfade: an")');
  await page.keyboard.press('Escape');
  // Geschwindigkeit nur bei Hörbüchern und Podcasts
  assert.equal(await page.isVisible('#speedBtn'), false);
  mock.state.queueMediaType = 'audiobook';
  await page.click('#nowClose');
  await page.click('#miniOpen');
  await page.waitForSelector('#speedBtn:not([hidden])');
  await page.click('#speedBtn');
  assert.equal((await waitCall(page, (x) => x.ma === 'player_queues/set_playback_speed')).args.speed, 1.25);
  await page.waitForFunction(() => document.querySelector('#speedBtn').textContent === '1,25×');
  mock.state.queueMediaType = 'track';
  await page.click('#nowClose');
});

await test('Hörbuch: Kapitel anzeigen und ab Kapitel abspielen', async () => {
  await page.click('.side-item[data-lib=album]');
  await page.click('#libTypes .chip:has-text("Hörbücher")');
  await page.click('#libList .card:has-text("Der kleine Hobbit") .card-hit');
  await page.waitForSelector('#detail .track-row:has-text("Hammelbraten")');
  assert.match(await page.textContent('#detail .detail-meta-line'), /3 Kapitel/);
  mock.state.calls.splice(0);
  await page.click('#detail .track-row:has-text("Hammelbraten") .row-main');
  const c = await waitCall(page, (x) => x.ma === 'player_queues/play_media');
  assert.deepEqual([c.args.media, c.args.start_item], ['library://audiobook/77', '2']);
  await page.click('#backBtn');
});

await test('Für dich: Tageszeit-Mix, Künstler-Mixe, Stimmungen, Musikrichtungen', async () => {
  await page.click('.tab[data-tab=home]');
  await page.click('.tab[data-tab=home]');
  await page.waitForSelector('#forYou [data-mix^="day:"]');
  const mixes = await page.$$eval('#forYou [data-for-you="mixes"] .card-name', (e) => e.map((x) => x.textContent));
  assert.match(mixes[0], /^Dein (Sonntag|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag)(morgen|mittag|nachmittag|abend|nacht)$/, 'Tageszeit-Mix zuerst');
  assert.deepEqual(mixes.slice(1), ['Queen Mix', 'EAV Mix', 'Silbermond Mix', 'PJ Harvey Mix'], 'Künstler nach Hörverlauf');
  const moods = await page.$$eval('#forYou [data-for-you="moods"] .card-name', (e) => e.map((x) => x.textContent));
  assert.ok(moods.includes('Energie') && moods.includes('Gute Laune') && moods.includes('Konzentration'), moods.join(', '));
  const genres = await page.$$eval('#forYou [data-for-you="genres"] .card-name', (e) => e.map((x) => x.textContent));
  assert.deepEqual(genres.slice(0, 3), ['Rock Mix', 'Pop Mix', 'Schlager Mix'], 'Richtungen nach Hörverlauf (Pop: EAV und Silbermond), leere (Hip Hop) fehlen');
  assert.ok(!genres.includes('Hip Hop Mix'));
  await shot(page, 'desktop-fuer-dich');

  await page.click('#forYou .card:has-text("Queen Mix") .card-hit');
  await page.waitForSelector('#detail .track-row:has-text("Bohemian Rhapsody")');
  assert.match(await page.textContent('#detail .detail-meta-line'), /Queen, The Who und mehr · \d+ Titel/);
  const rows = await page.$$eval('#detail .track-row .row-name', (e) => e.map((x) => x.textContent));
  assert.ok(rows.includes('Rock-Titel 1'), 'Titel aus derselben Musikrichtung');
  assert.equal(new Set(rows).size, rows.length, 'keine doppelten Titel');
  await shot(page, 'desktop-mix');
  mock.state.calls.splice(0);
  await page.click('#detail .track-row:has-text("Rock-Titel 2") .row-main');
  let plays = await playCalls(page, rows.length); // der ganze Mix bleibt in der Warteschlange
  assert.equal(plays[0].args.media[0], 'library://track/701', 'ab dem angeklickten Titel');
  assert.equal(plays[0].args.option, 'replace');
  mock.state.calls.splice(0);
  await page.click('#detail .detail-actions .big-ico[aria-label="Zufällig abspielen"]');
  plays = await playCalls(page, rows.length);
  assert.equal(plays[0].args.shuffle, true);
  await page.click('#detail .detail-actions .btn:has-text("Als Playlist speichern")');
  assert.equal(await page.inputValue('#sheetBody input'), 'Queen Mix', 'Name des Mixes ist vorgeschlagen');
  await page.fill('#sheetBody input', 'Mein Mix');
  await page.click('#sheetBody button[type=submit]');
  const added = await waitCall(page, (x) => x.ma === 'music/playlists/add_playlist_tracks');
  assert.equal(added.args.uris.length, rows.length);
  await page.click('#backBtn');
});

await test('Geschmacksprofil: Richtungen mögen, ausblenden, Künstler ausblenden', async () => {
  await page.click('#profileBtn');
  await page.waitForSelector('#detail .taste-row[data-genre="7"]');
  assert.deepEqual(await page.$$eval('#detail .taste-row[data-genre] .row-name', (e) => e.map((x) => x.textContent)), ['Rock', 'Pop', 'Schlager']);
  assert.deepEqual(await page.$$eval('#detail .taste-row[data-artist] .row-name', (e) => e.map((x) => x.textContent)), ['Queen', 'EAV', 'Silbermond', 'PJ Harvey']);
  await shot(page, 'desktop-profil');
  await page.click('#detail .taste-row[data-genre="12"] .taste-like');
  await page.waitForSelector('#detail .taste-row[data-genre="12"] .taste-like[aria-pressed=true]');
  assert.equal(await page.textContent('#detail .taste-row[data-genre]:first-child .row-name'), 'Pop', 'gemochte Richtung steht oben');
  await page.selectOption('#detail .taste-add select', '13');
  await page.click('#detail .taste-add .btn');
  await page.waitForSelector('#detail .taste-row[data-genre="13"] .taste-like[aria-pressed=true]');
  await page.click('#detail .taste-row[data-artist="library://artist/4107"] [aria-label="EAV ausblenden"]');
  await page.waitForSelector('#detail .chip[aria-label="EAV wieder anzeigen"]');
  await page.click('#detail .taste-row[data-genre="11"] [aria-label="Schlager ausblenden"]');
  await page.waitForSelector('#detail .chip[aria-label="Schlager wieder anzeigen"]');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('musikapp.settings')).profile);
  assert.deepEqual(saved.likeGenres.map((g) => g.name), ['Pop', 'Jazz']);
  assert.deepEqual(saved.hideArtists.map((a) => a.name), ['EAV']);
  assert.deepEqual(saved.hideGenres.map((g) => g.name), ['Schlager']);

  // Startseite berücksichtigt das Profil
  await page.click('.tab[data-tab=home]');
  await page.waitForSelector('#forYou [data-mix^="day:"]');
  const mixes = await page.$$eval('#forYou [data-for-you="mixes"] .card-name', (e) => e.map((x) => x.textContent));
  assert.ok(!mixes.includes('EAV Mix'), 'ausgeblendeter Künstler hat keinen Mix');
  const genres = await page.$$eval('#forYou [data-for-you="genres"] .card-name', (e) => e.map((x) => x.textContent));
  assert.deepEqual(genres.slice(0, 2), ['Pop Mix', 'Jazz Mix'], 'gemochte Richtungen zuerst');
  assert.ok(!genres.includes('Schlager Mix'), 'ausgeblendete Richtung fehlt');
  await page.click('#forYou .card:has-text("Pop Mix") .card-hit');
  await page.waitForSelector('#detail .track-row');
  assert.ok(!(await page.$$eval('#detail .track-row .row-sub', (e) => e.map((x) => x.textContent))).includes('EAV'), 'keine Titel ausgeblendeter Künstler');

  // zurücksetzen
  await page.click('#profileBtn');
  await page.waitForSelector('#detail .profile');
  page.once('dialog', (d) => d.accept());
  await page.click('#detail .btn.danger:has-text("Vorlieben zurücksetzen")');
  await page.waitForFunction(() => !document.querySelector('#detail .chip[aria-label$="wieder anzeigen"]'));
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('musikapp.settings')).profile), { likeGenres: [], hideGenres: [], hideArtists: [] });
  await page.click('#backBtn');
});

await test('Rückblick: Top-Künstler, Top-Titel, Top-Alben, als Playlist speichern', async () => {
  await page.click('#sideReview');
  await page.waitForSelector('#detail .review-artists li');
  assert.deepEqual(await page.$$eval('#detail .review-name', (e) => e.map((x) => x.textContent)), ['Queen', 'EAV', 'Silbermond', 'PJ Harvey']);
  const tracks = await page.$$eval('#detail .track-row .row-name', (e) => e.map((x) => x.textContent));
  assert.equal(tracks.length, 7, 'nur schon gespielte Titel');
  assert.equal(tracks[0], 'Bohemian Rhapsody');
  assert.equal(await page.textContent('#detail .track-row:first-child .row-num'), '1');
  assert.equal(await page.textContent('#detail .shelf .card:first-child .card-name'), '1000 Jahre EAV', 'meistgehörtes Album');
  await shot(page, 'desktop-rueckblick');
  mock.state.calls.splice(0);
  await page.click('#detail .play-fab');
  const c = await waitCall(page, (x) => x.ma === 'player_queues/play_media');
  assert.equal(c.args.media.length, 7);
  await page.click('#detail .detail-actions .btn:has-text("Als Playlist speichern")');
  assert.equal(await page.inputValue('#sheetBody input'), `Meine Top-Titel ${new Date().getFullYear()}`);
  await page.click('#sheetBody .btn:has-text("Abbrechen")');
  await page.click('#backBtn');
});

await test('Gemeinsam hören: QR-Code und Link, Hilfe ohne Plugin oder Gastzugang', async () => {
  mock.state.party = 'missing';
  await page.click('#sideParty');
  await page.waitForSelector('#sheetBody .party-steps');
  assert.match(await page.textContent('#sheetBody'), /Party-Plugin von Music Assistant/);
  assert.match(await page.textContent('#sheetBody'), /Plugin hinzufügen/);
  await page.click('#sheetBackdrop', { position: { x: 10, y: 10 } });
  mock.state.party = 'noguest';
  await page.click('#sideParty');
  await page.waitForSelector('#sheetBody .party-steps');
  assert.match(await page.textContent('#sheetBody'), /Gastzugang .* ist ausgeschaltet/);
  await page.click('#sheetBackdrop', { position: { x: 10, y: 10 } });
  mock.state.party = undefined;
  await page.click('#sideParty');
  await page.waitForSelector('#sheetBody .party-qr svg');
  assert.equal(await page.inputValue('#sheetBody .party-link input'), 'http://10.0.1.112:8095/?join=PARTY123');
  assert.match(await page.textContent('#sheetBody'), /Warteschlange von „Küche“/);
  assert.match(await page.textContent('#sheetBody'), /nur im WLAN/);
  await shot(page, 'desktop-party');
  await page.click('#sheetBackdrop', { position: { x: 10, y: 10 } });
});

await test('Ohne Hörverlauf: verständliche Hinweise, Stimmungen aus der Mediathek', async () => {
  mock.state.noHistory = true;
  await page.click('#profileBtn');
  await page.waitForSelector('#detail .profile');
  await page.click('#detail .btn:has-text("Neu berechnen")');
  await page.waitForSelector('#detail .profile .hint:has-text("noch keinen Hörverlauf")');
  await page.click('#sideReview');
  await page.waitForSelector('#detail .empty:has-text("noch keinen Hörverlauf")');
  await page.click('.tab[data-tab=home]');
  await page.waitForSelector('#forYou [data-mix^="day:"]');
  assert.deepEqual(await page.$$eval('#forYou [data-for-you="mixes"] .card', (e) => e.length), 1, 'nur der Tageszeit-Mix');
  assert.ok((await page.$$eval('#forYou [data-for-you="moods"] .card', (e) => e.length)) > 0, 'Stimmungen aus den Richtungen der Mediathek');
  assert.equal(await page.textContent('#forYou [data-for-you="genres"] .card:first-child .card-name'), 'Rock Mix', 'größte Richtung der Mediathek');
  mock.state.noHistory = false;
  await page.click('#profileBtn');
  await page.waitForSelector('#detail .profile');
  await page.click('#detail .btn:has-text("Neu berechnen")');
  await page.waitForSelector('#detail .taste-row[data-artist]');
  await page.click('.tab[data-tab=home]');
});

await test('KI-Playlist: Wunsch eingeben, Titel finden, abspielen, speichern', async () => {
  await page.click('#sideBrowse');
  await page.waitForSelector('#browse .ai-banner');
  await page.click('#browse .ai-banner');
  await page.waitForSelector('#aiPrompt');
  await page.click('.ai-examples .chip:has-text("Ruhige Musik zum Kochen")');
  assert.equal(await page.inputValue('#aiPrompt'), 'Ruhige Musik zum Kochen, gerne italienisch');
  mock.state.calls.splice(0);
  await page.click('#aiGo');
  await page.waitForSelector('#aiResult .track-row', { timeout: 15000 });
  const ai = lastCall((c) => c.domain === 'ai_task' && c.service === 'generate_data');
  assert.equal(ai.data.entity_id, 'ai_task.claude_ai_task');
  assert.match(ai.data.instructions, /Ruhige Musik zum Kochen, gerne italienisch/);
  assert.match(ai.data.instructions, /genau 25 Titel/);
  assert.match(ai.data.instructions, /Lieblingskünstler: Queen/, 'Geschmack aus dem Hörverlauf');
  assert.equal(await page.textContent('#aiResult .section-title'), 'Italienischer Kochabend');
  assert.match(await page.textContent('#aiResult .ai-result-head'), /3 von 4 vorgeschlagenen Titeln gefunden/);
  assert.deepEqual(await page.$$eval('#aiResult .track-row .row-name', (e) => e.map((x) => x.textContent)), ['Azzurro', 'Più bella cosa', 'La solitudine']);
  assert.equal(await page.textContent('#aiResult .track-row:first-child .row-sub'), 'Adriano Celentano', 'Original statt Coverversion');
  assert.match(await page.textContent('#aiResult .ai-missing summary'), /Nicht gefunden \(1\)/);
  await shot(page, 'desktop-ki-playlist');
  mock.state.calls.splice(0);
  await page.click('#aiResult .play-fab');
  const c = await waitCall(page, (x) => x.ma === 'player_queues/play_media');
  assert.deepEqual(c.args.media, ['apple_music://track/ai0', 'apple_music://track/ai1', 'apple_music://track/ai2']);
  await page.click('#aiResult .btn:has-text("Als Playlist speichern")');
  assert.equal(await page.inputValue('#sheetBody input'), 'Italienischer Kochabend');
  await page.click('#sheetBody .btn:has-text("Abbrechen")');

  // Ergebnis bleibt, wenn man weggeht und wiederkommt
  await page.click('.tab[data-tab=home]');
  await page.click('#sideAi');
  await page.waitForSelector('#aiResult .track-row');
  assert.equal(await page.textContent('#aiGo'), 'Neu erstellen');

  // Antwort ohne Titel: verständliche Meldung
  mock.state.aiReply = 'Tut mir leid, dazu fällt mir nichts ein.';
  await page.click('#aiGo');
  await page.waitForSelector('#aiStatus:has-text("Die Antwort der KI enthielt keine Titel")');
  mock.state.aiReply = undefined;
  await page.click('.tab[data-tab=home]');
});

await test('KI-Playlist mit 100 Titeln: Anfrage in Teilen, Abspielen in Portionen', async () => {
  const ask = (c) => Number(/genau (\d+) (?:weitere )?Titel/.exec(c.data.instructions)[1]);
  const aiCalls = () => mock.state.calls.filter((c) => c.domain === 'ai_task');
  const rowCount = (n) => page.waitForFunction((k) => document.querySelectorAll('#aiResult .track-row').length === k && !document.querySelector('#aiGo').disabled, n, { timeout: 30000 });
  mock.state.aiBig = true;
  await page.click('#sideAi');
  await page.waitForSelector('#aiPrompt');
  await page.fill('#aiPrompt', 'Die größten Hits der 80er');
  assert.deepEqual(await page.$$eval('.ai-options select option', (o) => o.map((x) => x.value)), ['15', '25', '40', '60', '100']);
  await page.selectOption('.ai-options select', '100');
  mock.state.calls.splice(0);
  await page.click('#aiGo');
  await rowCount(98);
  // zwei Anfragen, die zweite kennt die bisherigen Titel
  assert.deepEqual(aiCalls().map(ask), [50, 50]);
  const [first, second] = aiCalls().map((c) => c.data.instructions);
  assert.match(first, /Anzahl: genau 50 Titel\./);
  assert.doesNotMatch(first, /Schon vorhanden/);
  assert.match(first, /"name": /, 'die erste Anfrage fragt auch nach dem Namen');
  assert.match(second, /Die Playlist hat schon 50 Titel/);
  assert.match(second, /Ergänze genau 50 weitere Titel/);
  assert.match(second, /Schon vorhanden: Band 1 – Lied 1; Band 2 – Lied 2; /);
  assert.match(second, /Band 50 – Lied 50$/m);
  assert.match(second, /auch keinen der schon vorhandenen/);
  assert.doesNotMatch(second, /"name": /);
  assert.equal(await page.textContent('#aiResult .section-title'), 'Große Playlist');
  assert.match(await page.textContent('#aiResult .ai-result-head'), /98 von 100 vorgeschlagenen Titeln gefunden/);
  assert.match(await page.textContent('#aiResult .ai-missing summary'), /Nicht gefunden \(2\)/);
  assert.equal(await page.$('#aiResult .ai-note'), null, 'kein Hinweis, wenn alles geliefert wurde');
  await shot(page, 'desktop-ki-playlist-100');

  // Abspielen: erst wenige Titel (die Musik startet sofort), der Rest wird in Portionen angehängt
  const uris = Array.from({ length: 100 }, (_, i) => i + 1).filter((n) => n % 50).map((n) => `apple_music://track/big${n}`);
  mock.state.calls.splice(0);
  await page.click('#aiResult .play-fab');
  let plays = await playCalls(page, 98);
  assert.deepEqual(plays.map((c) => [c.args.option, c.args.media.length]), [['replace', 5], ['add', 20], ['add', 20], ['add', 20], ['add', 20], ['add', 13]]);
  assert.deepEqual(plays.flatMap((c) => c.args.media), uris, 'Reihenfolge bleibt erhalten');
  assert.ok(plays.slice(1).every((c) => c.args.shuffle === undefined));

  // Zufällig: gemischte Reihenfolge, Zufall an der ersten Anfrage
  mock.state.calls.splice(0);
  await page.click('#aiResult .big-ico[aria-label="Zufällig abspielen"]');
  plays = await playCalls(page, 98);
  assert.deepEqual([plays[0].args.option, plays[0].args.shuffle, plays[0].args.media.length], ['replace', true, 5]);
  assert.deepEqual([...plays.flatMap((c) => c.args.media)].sort(), [...uris].sort(), 'jeder Titel genau einmal');

  // Zur Warteschlange: alles wird angehängt, nichts ersetzt
  mock.state.calls.splice(0);
  await page.click('#aiResult .big-ico[aria-label="Zur Warteschlange hinzufügen"]');
  plays = await playCalls(page, 98);
  assert.ok(plays.every((c) => c.args.option === 'add'));
  assert.deepEqual(plays.flatMap((c) => c.args.media), uris);

  // Wird währenddessen etwas anderes gestartet, hängt die App den Rest der alten Liste nicht mehr an
  mock.state.playDelay = 150;
  mock.state.calls.splice(0);
  await page.click('#aiResult .play-fab');
  await waitCall(page, (x) => x.ma === 'player_queues/play_media' && x.args.option === 'add');
  await page.locator('#aiResult .track-row').nth(2).locator('.row-main').click();
  const lastStart = () => playList().map((c) => c.args.option).lastIndexOf('replace');
  for (let i = 0; i < 200 && !(lastStart() > 0 && mediaCount(playList().slice(lastStart())) === 98); i++) await page.waitForTimeout(50);
  assert.ok(lastStart() > 0, 'zweiter Start gesehen');
  assert.ok(mediaCount(playList().slice(0, lastStart())) < 98, 'die erste Liste wurde nicht zu Ende angehängt');
  const second98 = playList().slice(lastStart()).flatMap((c) => c.args.media);
  assert.deepEqual(second98, [...uris.slice(2), ...uris.slice(0, 2)], 'die neue Liste vollständig, ab dem angeklickten Titel');
  mock.state.playDelay = 0;

  // Speichern: alle Titel in die neue Playlist
  mock.state.calls.splice(0);
  await page.click('#aiResult .btn:has-text("Als Playlist speichern")');
  await page.click('#sheetBody .btn:has-text("Anlegen")');
  const saved = await waitCall(page, (x) => x.ma === 'music/playlists/add_playlist_tracks');
  assert.equal(saved.args.uris.length, 98);

  // Antwort länger als in Home Assistant erlaubt: derselbe Teil wird kleiner noch einmal angefragt
  mock.state.aiMaxTitles = 20;
  await page.selectOption('.ai-options select', '40');
  mock.state.calls.splice(0);
  await page.click('#aiGo');
  await rowCount(40);
  assert.deepEqual(aiCalls().map(ask), [40, 20, 20]);
  assert.match(await page.textContent('#aiResult .ai-result-head'), /40 von 40 vorgeschlagenen Titeln gefunden/);

  // Reicht auch der kleinste Teil nicht: verständliche Meldung statt des englischen Fehlertexts
  mock.state.aiMaxTitles = 5;
  await page.selectOption('.ai-options select', '15');
  mock.state.calls.splice(0);
  await page.click('#aiGo');
  await page.waitForSelector('#aiStatus:has-text("schneidet die Antwort von Claude zu früh ab")');
  assert.deepEqual(aiCalls().map(ask), [15, 8]);
  mock.state.aiMaxTitles = 0;

  // Ein späterer Teil schlägt fehl: die bisherigen Titel bleiben, mit Hinweis
  mock.state.aiFailFrom = 30;
  await page.selectOption('.ai-options select', '60');
  mock.state.calls.splice(0);
  await page.click('#aiGo');
  await rowCount(30);
  assert.deepEqual(aiCalls().map(ask), [30, 30]);
  assert.match(await page.textContent('#aiResult .ai-note'), /Claude hat nur 30 von 60 Titeln geliefert.*Anthropic ist gerade nicht erreichbar/);
  mock.state.aiFailFrom = 0;
  mock.state.aiBig = false;
  await page.selectOption('.ai-options select', '25');
  await page.click('.tab[data-tab=home]');
});

await test('Suche mit Gruppen und „Als Nächstes“', async () => {
  await page.fill('#sideSearch', 'queen');
  await page.waitForSelector('#searchResults h3:has-text("Künstler")');
  assert.equal(await page.inputValue('#searchInput'), 'queen');
  const titles = await page.$$eval('#searchResults h3', (h) => h.map((x) => x.textContent));
  assert.deepEqual(titles, ['Künstler', 'Alben', 'Titel', 'Radio']);
  await page.click('#searchResults .row:has-text("50ft Queenie") .icon-btn');
  await page.click('#sheetBody .sheet-item:has-text("Als Nächstes")');
  const c = await waitCall(page, (x) => x.service === 'play_media' && x.data.enqueue === 'next');
  assert.equal(c.data.media_id, 'library://track/18335');
  await page.click('#searchTypes .chip:has-text("Radio")');
  await page.waitForFunction(() => document.querySelectorAll('#searchResults h3').length === 0 && document.querySelectorAll('#searchResults .card').length === 1);
});

await test('Warteschlange leeren', async () => {
  await page.click('#miniOpen');
  await page.click('#queueBtn');
  await page.click('#sheetBody .btn.danger');
  await waitCall(page, (x) => x.service === 'clear_playlist');
  await page.waitForFunction(() => /Die Warteschlange ist leer/.test(document.querySelector('#sheetBody').textContent));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#nowTitle').textContent === 'Nichts in der Wiedergabe');
  await page.keyboard.press('Escape');
  assert.equal(await page.textContent('#miniTitle'), 'Nichts in der Wiedergabe');
});

await test('Verbindung bricht ab und wird wiederhergestellt', async () => {
  mock.dropConnections();
  await page.waitForSelector('#banner:not([hidden])');
  await page.waitForSelector('#banner[hidden]', { state: 'attached', timeout: 8000 });
  await page.click('#deviceBtn');
  await page.click('#sheetBody .sheet-item[data-entity="media_player.bravia"] .grow-btn');
  await page.click('.tab[data-tab=home]');
  await page.waitForSelector('#home .hero:not(.skeleton)');
  await page.click('#home .hero');
  await page.waitForSelector('#detail .detail-actions');
});

await test('Abmelden, falsches Token, richtiges Token', async () => {
  await page.click('#settingsBtn');
  await page.click('#sheetBody .btn.danger');
  await page.waitForSelector('#login:not([hidden])');
  assert.ok(mock.state.calls.some((c) => c.auth === 'revoke'));
  await page.click('.token-login summary');
  await page.fill('#token', 'falsch');
  await page.click('#tokenBtn');
  await page.waitForSelector('#loginError:not([hidden])');
  assert.match(await page.textContent('#loginError'), /Invalid access token/);
  await page.fill('#token', 'test-token');
  await page.click('#tokenBtn');
  await page.waitForSelector('#app:not([hidden])');
  await page.reload();
  await page.waitForSelector('#app:not([hidden])');
});

await test('Neues Gerät: „Dieses Gerät“ wird beim Start von selbst gewählt', async () => {
  mock.state.admin = true;
  const before = mock.state.sendspinClients.length;
  const fresh = await newPage();
  await fresh.goto(APP);
  await fresh.click('.token-login summary');
  await fresh.fill('#token', 'test-token');
  await fresh.click('#tokenBtn');
  await fresh.waitForFunction(() => document.querySelector('#deviceName').textContent === 'Dieses Gerät', null, { timeout: 15000 });
  assert.equal(mock.state.sendspinClients.length, before + 1);
  // bewusst ein anderes Gerät wählen und neu laden: Standard bleibt dieses Gerät
  await fresh.click('#deviceBtn');
  await fresh.click('#sheetBody .sheet-item[data-entity="media_player.kuche_2"] .grow-btn');
  assert.equal(await fresh.textContent('#deviceName'), 'Küche');
  await fresh.reload();
  await fresh.waitForFunction(() => document.querySelector('#deviceName').textContent === 'Dieses Gerät', null, { timeout: 15000 });
  await fresh.context().close();
  mock.state.admin = false;
});

await test('iPhone: Bedienung passt auf den Bildschirm', async () => {
  // Ausgangslage wie am Anfang: AMBEO spielt
  await mock.state.calls.splice(0);
  const s = mock.state.states['media_player.ambeo_soundbar_plus_cast'];
  Object.assign(s.attributes, { media_title: "I'm on Your Side", media_artist: 'The Glorious Sons', media_album_name: 'A War on Everything',
    media_duration: 225, media_position: 64, media_position_updated_at: new Date().toISOString(), media_content_id: 'x',
    entity_picture_local: '/api/media_player_proxy/media_player.ambeo_soundbar_plus_cast?token=abc' });
  s.state = 'playing';
  mock.state.queues[s.entity_id] = { items: 18, index: 4 };

  const phone = await newPage({ ...devices['iPhone 13'], colorScheme: 'dark' });
  await phone.goto(APP);
  await phone.click('.token-login summary');
  await phone.fill('#token', 'test-token');
  await phone.click('#tokenBtn');
  await phone.waitForSelector('#app:not([hidden])');
  await phone.waitForFunction(() => !document.querySelector('#home .skeleton') && document.querySelectorAll('#home .hero').length === 8);
  await phone.waitForSelector('#mini:not([hidden])');
  const overflow = () => phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(await overflow(), 0);
  await shot(phone, 'iphone-start');

  await phone.click('#miniOpen');
  await phone.waitForSelector('#nowArt:not([hidden])');
  await phone.waitForTimeout(300);
  const vh = phone.viewportSize().height;
  for (const sel of ['#nowClose', '#playBtn', '#volume', '#queueBtn', '#nowDeviceBtn']) {
    const b = await phone.locator(sel).boundingBox();
    assert.ok(b && b.y >= 0 && b.y + b.height <= vh, `${sel} ist ohne Scrollen sichtbar`);
  }
  await shot(phone, 'iphone-wiedergabe');
  await phone.click('#queueBtn');
  await phone.waitForSelector('#sheetBody .queue-item');
  await shot(phone, 'iphone-warteschlange');
  await phone.click('#sheetBackdrop', { position: { x: 10, y: 10 } });
  await phone.click('#nowDeviceBtn');
  await phone.waitForSelector('#localRow');
  await shot(phone, 'iphone-geraete');
  await phone.click('#sheetBackdrop', { position: { x: 10, y: 10 } });
  await phone.click('#nowClose');

  await phone.click('.tab[data-tab=library]');
  await phone.waitForSelector('#libList .card');
  assert.equal(await overflow(), 0);
  await phone.click('#libTypes .chip:has-text("Alben")');
  await phone.click('#libList .card:has-text("1000 Jahre EAV") .card-hit');
  await phone.waitForSelector('#detail .row');
  assert.equal(await overflow(), 0);
  await shot(phone, 'iphone-album');
  await phone.click('.tab[data-tab=search]');
  await phone.waitForSelector('#browse .genre-tile');
  assert.equal(await overflow(), 0);
  await shot(phone, 'iphone-stoebern');
  await phone.fill('#searchInput', 'queen');
  await phone.waitForSelector('#searchResults h3');
  assert.equal(await overflow(), 0);
  await shot(phone, 'iphone-suche');
});

await test('Update: veraltete Startdatei im Zwischenspeicher lädt sich selbst neu', async () => {
  const fs = await import('node:fs');
  const dir = new URL('../../musik-app/', import.meta.url);
  const read = (f) => fs.readFileSync(new URL(f, dir), 'utf8');
  const version = JSON.parse(read('version.json')).version;
  assert.match(read('app.js'), new RegExp(`APP_VERSION = '${version.replace(/\\./g, '\\\\.')}'`), 'app.js und version.json nennen dieselbe Version');
  for (const [file, refs] of [['index.html', ['style.css', 'app.js']], ['app.js', ['ha.js', 'local.js', 'ingress.js', 'ma.js']], ['sw.js', ['app.js', 'ha.js', 'local.js', 'ingress.js', 'ma.js', 'style.css']]]) {
    for (const ref of refs) assert.ok(read(file).includes(`${ref}?v=${version}`), `${file} verweist auf ${ref}?v=${version}`);
  }
  // Home Assistant meldet eine neuere Version, der Browser hat noch die alte Seite
  const old = await newPage();
  await old.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: '{"version":"9.9.9"}' }));
  await old.goto(APP);
  await old.waitForURL(`${APP}?v=9.9.9`);
  await old.waitForSelector('#login:not([hidden])');   // keine Endlosschleife: die Seite läuft danach normal
  await old.context().close();
});

await test('iPad quer: Seitenleiste und Inhalt unter der Statusleiste, Wiedergabeleiste unten', async () => {
  const pad = await newPage({ ...devices['iPad Pro 11 landscape'], colorScheme: 'dark' });
  // Chromium kennt die Statusleiste nicht; so groß ist sie auf dem iPad in der Home-Bildschirm-App
  await pad.addInitScript(() => document.addEventListener('DOMContentLoaded', () => document.documentElement.style.setProperty('--safe-top', '24px')));
  await pad.goto(APP);
  await pad.click('.token-login summary');
  await pad.fill('#token', 'test-token');
  await pad.click('#tokenBtn');
  await pad.waitForSelector('#app:not([hidden])');
  await pad.waitForSelector('#mini:not([hidden])');
  const box = (sel) => pad.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
  const vh = pad.viewportSize().height;
  assert.ok((await box('.brand')).top >= 24, 'Logo der Seitenleiste unter der Statusleiste');
  assert.ok((await box('#pageTitle')).top >= 24, 'Seitentitel unter der Statusleiste');
  const bar = await box('#mini');
  assert.ok(bar.bottom <= vh && bar.top > vh / 2, 'Wiedergabeleiste unten');
  assert.ok((await box('#miniPlay')).top >= bar.top, 'Knöpfe in der Leiste');
  await shot(pad, 'ipad-quer');
  await pad.context().close();
});

await test('Keine JavaScript-Fehler', async () => {
  assert.deepEqual(errors, []);
});

await browser.close();
await mock.close();
console.log(`${passed} Tests bestanden${process.exitCode ? ', es gab Fehler' : ''}.`);
