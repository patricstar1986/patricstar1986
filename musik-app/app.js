// Musik – Music Assistant über Home Assistant steuern und direkt am Gerät hören.
import {
  AuthError, loadAuth, saveAuth, normalizeUrl, servedByHomeAssistant, startLogin,
  finishLoginFromUrl, logout, HAConnection, F, supports, currentPosition, formatTime,
} from './ha.js?v=2.3.3';
import { LocalPlayer, defaultDeviceName } from './local.js?v=2.3.3';
import { Ingress } from './ingress.js?v=2.3.3';
import { MusicAssistantApi } from './ma.js?v=2.3.3';

const APP_VERSION = '2.3.3';
const PAGE = 50;
const SETTINGS_KEY = 'musikapp.settings';
const GROUPING = 524288; // MediaPlayerEntityFeature.GROUPING

// ---------- Symbole ----------
const P = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  stop: 'M6 6h12v12H6z',
  next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  prev: 'M6 6h2v12H6zm3.5 6l8.5 6V6z',
  shuffle: 'M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  repeatOne: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z',
  volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  mute: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
  power: 'M13 3h-2v10h2V3zm4.83 2.17l-1.42 1.42C17.99 7.86 19 9.81 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.19 1.01-4.14 2.58-5.42L6.17 5.17C4.23 6.82 3 9.26 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.74-1.23-5.18-3.17-6.83z',
  speaker: 'M17 2H7c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-5 2c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm0 16c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
  phone: 'M17 1.01L7 1c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-2-2-2zM17 19H7V5h10v14z',
  down: 'M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  forward: 'M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6z',
  infinity: 'M18.6 6.62c-1.44 0-2.8.56-3.77 1.53L12 10.66 10.48 12h.01L7.8 14.39c-.64.64-1.49.99-2.4.99-1.87 0-3.39-1.51-3.39-3.38S3.53 8.62 5.4 8.62c.91 0 1.76.35 2.44 1.03l1.13 1 1.51-1.34L9.22 8.2C8.2 7.18 6.84 6.62 5.4 6.62 2.42 6.62 0 9.04 0 12s2.42 5.38 5.4 5.38c1.44 0 2.8-.56 3.77-1.53l2.83-2.5.01.01L13.52 12h-.01l2.69-2.39c.64-.64 1.49-.99 2.4-.99 1.87 0 3.39 1.51 3.39 3.38s-1.52 3.38-3.39 3.38c-.9 0-1.76-.35-2.44-1.03l-1.14-1.01-1.51 1.34 1.27 1.12c1.02 1.01 2.37 1.57 3.82 1.57 2.98 0 5.4-2.41 5.4-5.38s-2.42-5.37-5.4-5.37z',
  grid: 'M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z',
  clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  broadcast: 'M12 10.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM8.46 8.46a5 5 0 000 7.08l1.06-1.06a3.5 3.5 0 010-4.96L8.46 8.46zm7.08 0l-1.06 1.06a3.5 3.5 0 010 4.96l1.06 1.06a5 5 0 000-7.08zM5.64 5.64a9 9 0 000 12.72l1.06-1.06a7.5 7.5 0 010-10.6L5.64 5.64zm12.72 0L17.3 6.7a7.5 7.5 0 010 10.6l1.06 1.06a9 9 0 000-12.72z',
  note: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
  library: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 5h-3v5.5c0 1.38-1.12 2.5-2.5 2.5S10 13.88 10 12.5s1.12-2.5 2.5-2.5c.57 0 1.08.19 1.5.51V5h4v2z',
  search: 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  back: 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  more: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  radio: 'M3.24 6.15C2.51 6.43 2 7.17 2 8v12a2 2 0 002 2h16a2 2 0 002-2V8c0-1.11-.89-2-2-2H8.3l8.26-3.34L15.88 1 3.24 6.15zM7 20c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm13-8h-2v-2h-2v2H4V8h16v4z',
  artist: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  album: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 14.5c-2.49 0-4.5-2.01-4.5-4.5S9.51 7.5 12 7.5s4.5 2.01 4.5 4.5-2.01 4.5-4.5 4.5zm0-5.5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1z',
  playlist: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z',
  queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  playNext: 'M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z',
  replace: 'M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z',
  transfer: 'M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[name] || P.note}"/></svg>`;
function setIcon(el, name) {
  const target = el.matches('.ico') ? el : el.querySelector('.ico');
  if (target && target.dataset.icon !== name) { target.dataset.icon = name; target.innerHTML = svg(name); }
}
function fillIcons(root = document) {
  root.querySelectorAll('.ico[data-icon]').forEach((el) => { if (!el.firstChild) el.innerHTML = svg(el.dataset.icon); });
}

// ---------- Kleine Helfer ----------
const $ = (sel, root = document) => root.querySelector(sel);
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
const icon = (name, cls = '') => el('span', { class: 'ico ' + cls, html: svg(name) });
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function loadSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; }
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(S.settings)); } catch { /* egal */ }
}

// ---------- Zustand ----------
const S = {
  auth: null,
  conn: null,
  connecting: false,
  freshLogin: false,
  reconnectDelay: 1000,
  reconnectTimer: null,
  states: {},
  maIds: null,
  players: [],
  settings: loadSettings(),
  configEntryId: null,
  maHosts: new Set(),
  tab: 'home',
  stack: [],
  home: { loaded: false, req: 0 },
  radio: { loaded: false, req: 0 },
  lib: { type: 'playlist', fav: false, order: 'name', filter: '', items: [], offset: 0, done: false, loading: false, req: 0, error: null },
  search: { q: '', type: 'all', libraryOnly: false, req: 0 },
  queue: { req: 0, lastKey: '' },
  draggingVolume: false,
  draggingSheetVolume: false,
  pendingLocalSelect: false,
  localConnectedAt: 0,
};

// Zugang zu Music Assistant über Home Assistant: für „Dieses Gerät“ und für Empfehlungen,
// Musikrichtungen und die volle Warteschlange (die Home Assistant selbst nicht weitergibt).
const ingress = new Ingress({ getConn: () => S.conn, getHassUrl: () => S.auth?.hassUrl || location.origin });
const ma = new MusicAssistantApi(ingress);

const local = new LocalPlayer({
  ingress,
  getHassUrl: () => S.auth?.hassUrl || location.origin,
  getHostHints: () => [S.settings.maHost, ...S.maHosts].filter(Boolean),
});

const LIB_TYPES = [
  ['playlist', 'Playlists'], ['album', 'Alben'], ['artist', 'Künstler'], ['track', 'Titel'],
  ['radio', 'Radio'], ['podcast', 'Podcasts'], ['audiobook', 'Hörbücher'],
];
const SEARCH_TYPES = [
  ['all', 'Alles'], ['artist', 'Künstler'], ['album', 'Alben'], ['track', 'Titel'],
  ['playlist', 'Playlists'], ['radio', 'Radio'], ['podcast', 'Podcasts'], ['audiobook', 'Hörbücher'],
];
const RESULT_KEYS = [
  ['artists', 'Künstler'], ['albums', 'Alben'], ['tracks', 'Titel'], ['playlists', 'Playlists'],
  ['radio', 'Radio'], ['podcasts', 'Podcasts'], ['audiobooks', 'Hörbücher'],
];
const TYPE_LABEL = {
  artist: 'Künstler', album: 'Album', track: 'Titel', playlist: 'Playlist', radio: 'Radiosender',
  podcast: 'Podcast', audiobook: 'Hörbuch', folder: 'Ordner',
};
const PLAYABLE_TYPES = new Set(['artist', 'album', 'audiobook', 'folder', 'playlist', 'podcast', 'track', 'radio']);
const TYPE_ICON = { artist: 'artist', album: 'album', track: 'note', playlist: 'playlist', radio: 'radio', podcast: 'radio', audiobook: 'library' };
const TAB_TITLE = { home: 'Startseite', radio: 'Radio', search: 'Suchen', library: 'Mediathek' };

// Reihen auf der Startseite. „hero“ = große Kacheln ganz oben.
const HOME_SHELVES = [
  { key: 'hero', type: 'playlist', order: 'last_played_desc', limit: 8, hero: true },
  { key: 'recent', title: 'Zuletzt gehört', type: 'album', order: 'last_played_desc', limit: 14 },
  { key: 'new', title: 'Neu in deiner Mediathek', type: 'album', order: 'timestamp_added_desc', limit: 14 },
  { key: 'artists', title: 'Künstler aus deiner Mediathek', type: 'artist', order: 'random', limit: 14 },
  { key: 'radio', title: 'Radiosender', type: 'radio', order: 'name', limit: 14 },
  { key: 'discover', title: 'Wiederentdecken', type: 'album', order: 'random', limit: 14 },
  { key: 'newest', title: 'Neueste Alben', type: 'album', order: 'year_desc', limit: 14 },
];
// Diese Reihen liefert Music Assistant selbst besser (siehe MA_ROW_TITLE); dann entfallen sie hier.
const HOME_SHELVES_COVERED_BY_MA = ['recent', 'new', 'artists', 'discover'];

// Reihen aus der Mediathek, wie Music Assistant sie anbietet (Kennung → Überschrift)
const MA_ROW_TITLE = {
  in_progress: 'Weiterhören', recently_played: 'Zuletzt gespielt', recently_added_tracks: 'Neu hinzugefügte Titel',
  recently_added_albums: 'Neu hinzugefügte Alben', random_artists: 'Künstler für dich', random_albums: 'Zufällige Alben',
  recent_favorite_tracks: 'Neue Lieblingstitel', favorite_playlists: 'Lieblings-Playlists', favorite_radio: 'Lieblingssender',
  recent_artists: 'Zuletzt gehörte Künstler', recent_tracks: 'Zuletzt gehörte Titel', forgotten_tracks: 'Lange nicht gehört',
  forgotten_albums: 'Vergessene Alben', forgotten_artists: 'Lange nicht gehörte Künstler',
  most_played_tracks: 'Meistgespielt', never_played_tracks: 'Noch nie gehört',
};

// Musikrichtungen zum Stöbern: Name, Suchbegriff bei den Musikdiensten, Farben der Kachel,
// mögliche Namen derselben Richtung in Music Assistant (für Inhalte aus der eigenen Mediathek).
const GENRES = [
  ['Pop', 'Pop', '#ff5f9e', '#ff9a5a', ['pop']],
  ['Rock', 'Rock', '#d7263d', '#7b1e3a', ['rock']],
  ['Hip-Hop', 'Hip-Hop', '#f6a01a', '#c1440e', ['hiphop', 'hiphoprap', 'rap']],
  ['Deutschrap', 'Deutschrap', '#3a3a3a', '#b0122b', ['deutschrap', 'germanhiphop']],
  ['Indie', 'Indie', '#2ec4b6', '#1b6b8f', ['indie', 'indierock', 'indiepop']],
  ['Alternative', 'Alternative', '#6a4c93', '#2d1e4f', ['alternative', 'alternativerock']],
  ['Elektronisch', 'Electronic', '#00c2ff', '#3a47d5', ['electronic', 'elektronisch', 'electronica']],
  ['Dance', 'Dance', '#f72585', '#7209b7', ['dance', 'edm']],
  ['Metal', 'Metal', '#4b5563', '#111827', ['metal', 'heavymetal']],
  ['Punk', 'Punk', '#a3e635', '#3f6212', ['punk', 'punkrock']],
  ['Jazz', 'Jazz', '#c08a3e', '#5b3a1e', ['jazz']],
  ['Klassik', 'Klassik', '#d4b483', '#7d5a2f', ['classical', 'klassik']],
  ['Schlager', 'Schlager', '#ff7ac6', '#b5179e', ['schlager']],
  ['Country', 'Country', '#e9a23b', '#8a4b08', ['country']],
  ['R&B / Soul', 'R&B', '#8e6bff', '#40238a', ['rb', 'rnb', 'rbsoul', 'soul']],
  ['Reggae', 'Reggae', '#2fb344', '#d6a100', ['reggae']],
  ['Blues', 'Blues', '#3a6ea5', '#16324f', ['blues']],
  ['Folk', 'Folk', '#8aa05c', '#3f5220', ['folk', 'singersongwriter']],
  ['Latin', 'Latin', '#ff6b35', '#c9184a', ['latin']],
  ['Soundtrack', 'Soundtrack', '#5c7cfa', '#1c2a6b', ['soundtrack', 'soundtracks']],
  ['Kinder', 'Kinderlieder', '#ffd43b', '#f08c00', ['childrens', 'kinder', 'childrensmusic']],
  ['Chillout', 'Chill', '#74c0fc', '#3b5bdb', ['chillout', 'chill', 'ambient']],
  ['Party', 'Party', '#ff3d81', '#ffa94d', ['party']],
  ['Workout', 'Workout', '#fa5252', '#862e9c', ['workout', 'fitness']],
  ['80er', '80er Hits', '#22b8cf', '#be4bdb', ['80s']],
  ['90er', '90er Hits', '#94d82d', '#1098ad', ['90s']],
].map(([name, query, c1, c2, aliases]) => ({ kind: 'genre', name, query, c1, c2, aliases }));
const normGenre = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9äöü]/g, '');

// ---------- Anmeldung ----------
function showLogin(message) {
  if (S.conn) { S.conn.close(); S.conn = null; }
  closeNow();
  $('#app').hidden = true;
  $('#login').hidden = false;
  const url = $('#hassUrl');
  if (!url.value) url.value = S.settings.lastUrl || (servedByHomeAssistant() ? location.origin : '');
  updateMixedWarning();
  const err = $('#loginError');
  err.hidden = !message;
  err.textContent = message || '';
}

function updateMixedWarning() {
  const u = normalizeUrl($('#hassUrl').value);
  $('#mixedWarn').hidden = !(location.protocol === 'https:' && u.startsWith('http:'));
}

function readLoginUrl() {
  const u = normalizeUrl($('#hassUrl').value);
  if (!u) { showLogin('Bitte die Adresse von Home Assistant eingeben.'); return null; }
  S.settings.lastUrl = u;
  saveSettings();
  return u;
}

// ---------- Verbindung ----------
async function connect() {
  if (S.connecting || !S.auth) return;
  S.connecting = true;
  clearTimeout(S.reconnectTimer);
  if (!S.conn) showBanner('Verbinde mit Home Assistant …');
  const conn = new HAConnection(S.auth);
  try {
    await conn.connect();
  } catch (e) {
    S.connecting = false;
    if (e instanceof AuthError || S.freshLogin) {
      // Zugangsdaten funktionieren nicht (mehr) – zurück zur Anmeldung
      S.freshLogin = false;
      saveAuth(null);
      S.auth = null;
      showLogin(e.message);
      return;
    }
    if (!S.conn) showApp();
    showBanner(`${e.message} – neuer Versuch in ${Math.round(S.reconnectDelay / 1000)} s …`);
    scheduleReconnect();
    return;
  }
  S.connecting = false;
  S.freshLogin = false;
  if (S.conn) S.conn.close();
  S.conn = conn;
  S.reconnectDelay = 1000;
  conn.addEventListener('close', () => {
    if (S.conn !== conn) return;
    showBanner('Verbindung getrennt – verbinde neu …');
    scheduleReconnect(500);
  });
  showApp();
  try {
    await conn.subscribe({ type: 'subscribe_events', event_type: 'state_changed' }, onStateChanged);
    const states = await conn.send({ type: 'get_states' });
    S.states = {};
    for (const s of states) if (s.entity_id.startsWith('media_player.')) { S.states[s.entity_id] = s; noteHost(s.attributes.entity_picture); }
    await loadRegistry(conn);
    S.configEntryId = S.settings.configEntryId || await findConfigEntry(conn);
    hideBanner();
    updatePlayers();
    renderAll();
    // Draht zu Music Assistant aufbauen (geht nur als Admin und wenn die App aus Home Assistant kommt).
    // Kurz abwarten, damit Bilder gleich über diesen Weg geladen werden; sonst im Hintergrund weiter.
    if (ingress.possible) {
      const attempt = ma.ensure().catch(() => {});
      await Promise.race([attempt, new Promise((r) => setTimeout(r, 2500))]);
      attempt.then(() => { if (ma.ready && S.home.loaded && !S.home.maShown) loadHome(); });
    }
    if (!S.home.loaded) loadHome();
    loadSidePlaylists();
    if (S.tab === 'library' && !S.lib.items.length) loadLibrary(true);
    // Standard: Das Gerät, auf dem die App läuft, ist das Wiedergabegerät.
    if (!local.active && S.settings.localDefault !== false) startLocal('select');
    else if (!local.active && S.settings.localEnabled) startLocal(S.settings.localSelected ? 'select' : false);
  } catch (e) {
    showBanner('Fehler beim Laden: ' + e.message);
  }
}

function scheduleReconnect(delay) {
  clearTimeout(S.reconnectTimer);
  const d = delay ?? S.reconnectDelay;
  S.reconnectDelay = Math.min(S.reconnectDelay * 2, 30_000);
  S.reconnectTimer = setTimeout(connect, d);
}

// iOS beendet Verbindungen im Hintergrund – beim Zurückkehren prüfen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !S.auth) return;
  if (local.active) local.refresh();
  if (!S.conn || !S.conn.open) { S.reconnectDelay = 1000; connect(); return; }
  S.conn.send({ type: 'ping' }, 5000).catch(() => {
    if (S.conn) S.conn.close();
    S.conn = null;
    S.reconnectDelay = 1000;
    connect();
  });
});

async function loadRegistry(conn) {
  try {
    const r = await conn.send({ type: 'config/entity_registry/list_for_display' });
    S.maIds = new Set(
      (r.entities || [])
        .filter((e) => e.pl === 'music_assistant' && e.ei.startsWith('media_player.') && !e.hb)
        .map((e) => e.ei),
    );
  } catch {
    S.maIds = null; // Fallback: Erkennung über Attribute
  }
}

async function findConfigEntry(conn) {
  try {
    const entries = await conn.send({ type: 'config_entries/get', domain: 'music_assistant' });
    const e = entries.find((x) => x.state === 'loaded') || entries[0];
    if (e) return e.entry_id;
  } catch { /* evtl. keine Admin-Rechte */ }
  const anyPlayer = S.players[0]?.entity_id || [...(S.maIds || [])][0];
  if (anyPlayer) {
    try {
      const r = await conn.send({ type: 'config/entity_registry/get', entity_id: anyPlayer });
      if (r.config_entry_id) return r.config_entry_id;
    } catch { /* egal */ }
  }
  return null;
}

function onStateChanged(event) {
  const { entity_id: id, new_state: ns } = event.data || {};
  if (!id || !id.startsWith('media_player.')) return;
  const known = isMaPlayer(id);
  if (ns) S.states[id] = ns; else delete S.states[id];
  if (ns) noteHost(ns.attributes.entity_picture);
  // Neue Player (z. B. dieses Gerät) stehen noch nicht in der beim Start geladenen Liste
  if (ns && !known && S.maIds && isMaState(ns)) S.maIds.add(id);
  if (!isMaPlayer(id)) return;
  updatePlayers();
  if (id === S.settings.playerId) { renderNow(); renderMini(); refreshQueueIfOpen(); }
  if (sheetKind() === 'devices' && !S.draggingSheetVolume) openDevices();
}

// ---------- Player ----------
const isMaState = (st) => !!(st && (st.attributes.mass_player_type !== undefined || st.attributes.app_id === 'music_assistant'));

function isMaPlayer(id) {
  if (S.maIds && S.maIds.size) return S.maIds.has(id);
  return isMaState(S.states[id]);
}

/** Die Home-Assistant-Entität, unter der dieses Gerät als Lautsprecher erscheint. */
function localEntity() {
  if (!S.settings.localEnabled || !S.settings.localName) return null;
  const same = S.players.filter((p) => p.attributes.friendly_name === S.settings.localName);
  return same.find((p) => p.state !== 'unavailable') || same[0] || null;
}
const isLocal = (st) => !!st && localEntity()?.entity_id === st.entity_id;

function playerName(st) {
  if (!st) return '';
  if (isLocal(st)) return 'Dieses Gerät';
  return st.attributes?.friendly_name || st.entity_id;
}

function updatePlayers() {
  S.players = Object.values(S.states)
    .filter((s) => isMaPlayer(s.entity_id))
    .sort((a, b) => (a.attributes.friendly_name || '').localeCompare(b.attributes.friendly_name || '', 'de'));

  const mine = localEntity();
  if (S.pendingLocalSelect && mine && mine.state !== 'unavailable') {
    const announce = S.pendingLocalSelect === 'announce';
    S.pendingLocalSelect = false;
    selectPlayer(mine.entity_id, { quiet: true });
    if (announce) toast('Dieses Gerät ist bereit – such dir Musik aus.');
  }

  const available = S.players.filter((p) => p.state !== 'unavailable');
  const cur = S.states[S.settings.playerId];
  if (!cur || !isMaPlayer(cur.entity_id) || (cur.state === 'unavailable' && available.length && !S.pendingLocalSelect)) {
    const pick = available.find((p) => p.state === 'playing') || available[0] || S.players[0];
    if (pick && pick.entity_id !== S.settings.playerId) {
      S.settings.playerId = pick.entity_id;
      saveSettings();
      renderNow(); renderMini();
    }
  }
  renderDeviceLabels();
}

const currentPlayer = () => S.states[S.settings.playerId] || null;

function renderDeviceLabels() {
  const p = currentPlayer();
  const mine = isLocal(p);
  const name = p ? playerName(p) : (S.players.length ? 'Gerät wählen' : 'Kein Gerät');
  $('#deviceName').textContent = name;
  $('#deviceBtn').classList.toggle('local', mine);
  setIcon($('#deviceBtn'), mine ? 'phone' : 'speaker');
  setIcon($('#miniDevice'), mine ? 'phone' : 'speaker');
  $('#miniDevice').classList.toggle('active', mine);
  $('#nowDevice').textContent = name;
  $('#nowDeviceBtnText').textContent = p ? groupLabel(p) : 'Geräte';
  $('#nowDeviceBtn').classList.toggle('local', mine);
  setIcon($('#nowDeviceBtn'), mine ? 'phone' : 'speaker');
}

const STATE_LABEL = {
  playing: 'Spielt', paused: 'Pausiert', idle: 'Bereit', on: 'An', off: 'Aus',
  buffering: 'Lädt …', unavailable: 'Nicht erreichbar', unknown: 'Unbekannt',
};

function selectPlayer(id, { quiet = false } = {}) {
  const prev = currentPlayer();
  if (prev?.entity_id === id) return;
  S.settings.playerId = id;
  S.settings.localSelected = localEntity()?.entity_id === id; // beim nächsten Start wieder dieses Gerät wählen
  saveSettings();
  updatePlayers();
  renderNow(); renderMini();
  const next = currentPlayer();
  if (isLocal(next)) local.unlock();
  if (!quiet) S.pendingLocalSelect = false; // bewusste Wahl geht vor
  if (!quiet && prev && next && prev.state === 'playing' && next.state !== 'playing') {
    toast(`Auf „${playerName(prev)}“ läuft noch Musik.`, false, {
      label: 'Hierher holen', onClick: () => transferQueue(prev.entity_id, next.entity_id),
    });
  }
}

async function transferQueue(fromId, toId) {
  try {
    await S.conn.callService('music_assistant', 'transfer_queue', { source_player: fromId, auto_play: true }, { entity_id: toId });
    toast(`Wiedergabe läuft jetzt auf „${playerName(S.states[toId])}“.`);
  } catch (e) {
    toast('Übertragen fehlgeschlagen: ' + e.message, true);
  }
}

// ---------- Gruppieren ----------
const groupMembers = (p) => (p?.attributes?.group_members || []).filter((id) => id !== p.entity_id && S.states[id]);

function groupLabel(p) {
  const n = groupMembers(p).length;
  return n ? `${playerName(p)} + ${n}` : playerName(p);
}

async function toggleGroup(memberId) {
  const leader = currentPlayer();
  if (!leader) return;
  const joined = groupMembers(leader).includes(memberId);
  try {
    if (joined) await S.conn.callService('media_player', 'unjoin', {}, { entity_id: memberId });
    else await S.conn.callService('media_player', 'join', { group_members: [memberId] }, { entity_id: leader.entity_id });
    toast(joined ? `„${playerName(S.states[memberId])}“ aus der Gruppe entfernt` : `„${playerName(S.states[memberId])}“ spielt jetzt mit`);
  } catch (e) {
    toast('Gruppieren fehlgeschlagen: ' + e.message, true);
  }
}

// ---------- Dieses Gerät ----------
/**
 * @param {false|'select'|'announce'} select  nach dem Verbinden als Wiedergabegerät wählen
 *        ('announce' = zusätzlich Hinweis zeigen, wenn der Nutzer es gerade selbst eingeschaltet hat)
 */
async function startLocal(select) {
  S.settings.localEnabled = true;
  if (!S.settings.localName) S.settings.localName = defaultDeviceName();
  saveSettings();
  if (select) S.pendingLocalSelect = select;
  try {
    await local.start(S.settings.localName);
    S.localConnectedAt = Date.now();
    updatePlayers();
  } catch (e) {
    S.pendingLocalSelect = false;
    updatePlayers();
    if (select === 'announce') toast('Dieses Gerät konnte nicht verbunden werden.', true);
  }
}

function stopLocal() {
  S.settings.localEnabled = false;
  S.settings.localDefault = false;
  S.settings.localSelected = false;
  S.pendingLocalSelect = false;
  saveSettings();
  local.stop();
  updatePlayers();
  renderNow(); renderMini();
}

local.addEventListener('change', () => {
  updatePlayers();
  if (sheetKind() === 'devices' && !S.draggingSheetVolume) openDevices();
});

// Browser erlauben Ton erst nach einer Nutzeraktion – jede Berührung schaltet ihn frei.
document.addEventListener('click', () => { if (local.active) local.unlock(); }, true);

function localRow() {
  const mine = localEntity();
  const selected = mine && mine.entity_id === S.settings.playerId;
  let sub; let busy = false; let err = false;
  if (local.state === 'off') sub = 'Musik direkt hier hören – tippen zum Einschalten';
  else if (local.state === 'connecting') { sub = 'Verbinde mit Music Assistant …'; busy = true; }
  else if (local.state === 'error') { sub = 'Verbindung fehlgeschlagen – tippen für neuen Versuch'; err = true; }
  else if (!mine || mine.state === 'unavailable') {
    const waited = Date.now() - S.localConnectedAt;
    busy = waited < 45_000;
    sub = busy ? 'Wird eingerichtet … (beim ersten Mal ca. 20 Sekunden)' : 'Verbunden, aber in Home Assistant noch nicht sichtbar';
    if (busy) setTimeout(() => { if (sheetKind() === 'devices' && !S.draggingSheetVolume) openDevices(); }, 5000);
  } else {
    const a = mine.attributes;
    sub = [STATE_LABEL[mine.state] || mine.state, (mine.state === 'playing' || mine.state === 'paused') && a.media_title].filter(Boolean).join(' · ');
  }
  const nodes = [el('div', { class: 'sheet-item' + (selected ? ' selected' : ''), id: 'localRow' },
    el('button', {
      class: 'grow-btn',
      onclick: () => {
        if (local.state === 'off' || local.state === 'error') { S.settings.localDefault = true; startLocal('announce'); openDevices(); }
        else if (mine && mine.state !== 'unavailable') { selectPlayer(mine.entity_id); closeSheet(); }
        else S.pendingLocalSelect = 'announce';
      },
    },
    busy ? el('span', { class: 'spinner small', style: 'margin:0 3px' }) : icon('phone'),
    el('span', { class: 'grow' }, el('span', { class: 'name' }, 'Dieses Gerät'), el('span', { class: 'sub' }, sub)),
    ),
    selected ? icon('check') : null,
    local.active || local.state === 'error' ? el('button', { class: 'btn slim', onclick: () => { stopLocal(); openDevices(); } }, 'Aus') : null,
  )];
  if (selected && supports(mine, F.VOLUME_SET)) nodes.push(volumeRow(mine));
  if (err) nodes.push(el('p', { class: 'hint error' }, local.error));
  else if (local.state === 'connected' && !busy && (!mine || mine.state === 'unavailable')) {
    nodes.push(el('p', { class: 'hint' },
      `Music Assistant hat „${S.settings.localName}“ noch nicht an Home Assistant weitergegeben. Öffne Music Assistant → Einstellungen → Player und prüfe, ob das Gerät dort aktiviert ist.`));
  }
  return nodes;
}

// ---------- Geräte-Auswahl ----------
function volumeRow(p) {
  const input = el('input', {
    type: 'range', min: '0', max: '100', step: '1', 'aria-label': `Lautstärke ${playerName(p)}`,
    value: String(Math.round((p.attributes.volume_level ?? 0) * 100)),
  });
  let timer = null;
  const send = () => S.conn?.callService('media_player', 'volume_set', { volume_level: Number(input.value) / 100 }, { entity_id: p.entity_id }).catch(() => {});
  input.addEventListener('input', () => {
    S.draggingSheetVolume = true;
    if (!timer) timer = setTimeout(() => { timer = null; send(); }, 250);
  });
  input.addEventListener('change', () => {
    clearTimeout(timer); timer = null;
    send();
    setTimeout(() => { S.draggingSheetVolume = false; }, 800);
  });
  return el('div', { class: 'row-volume' }, icon('volume', 'small'), input);
}

function openDevices() {
  const cur = currentPlayer();
  const mine = localEntity();
  const showAll = !!S.settings.showUnavailable;
  const others = S.players.filter((p) => p.entity_id !== mine?.entity_id
    && !(S.settings.localEnabled && p.attributes.friendly_name === S.settings.localName));
  const list = others.filter((p) => showAll || p.state !== 'unavailable');
  const hiddenCount = others.length - list.length;
  const members = cur ? groupMembers(cur) : [];
  const canLead = cur && cur.state !== 'unavailable' && supports(cur, GROUPING);

  const body = el('div', {});
  body.append(...localRow());
  body.append(el('div', { class: 'sheet-sub' }, 'Lautsprecher'));
  if (!list.length) body.append(el('p', { class: 'hint' }, 'Keine weiteren Music-Assistant-Player gefunden.'));
  for (const p of list) {
    const a = p.attributes;
    const selected = p.entity_id === cur?.entity_id;
    const inGroup = members.includes(p.entity_id);
    const sub = [inGroup ? 'Spielt mit' : (STATE_LABEL[p.state] || p.state)];
    if (!inGroup && (p.state === 'playing' || p.state === 'paused') && a.media_title) {
      sub.push([a.media_title, a.media_artist].filter(Boolean).join(' – '));
    }
    const groupable = canLead && !selected && p.state !== 'unavailable' && supports(p, GROUPING);
    body.append(el('div', { class: 'sheet-item' + (selected ? ' selected' : ''), dataset: { entity: p.entity_id } },
      el('button', {
        class: 'grow-btn', disabled: p.state === 'unavailable',
        onclick: () => { selectPlayer(p.entity_id); closeSheet(); },
      },
      el('span', { class: 'status-dot ' + (inGroup ? 'playing' : p.state) }),
      el('span', { class: 'grow' }, el('span', { class: 'name' }, a.friendly_name || p.entity_id), el('span', { class: 'sub' }, sub.join(' · '))),
      ),
      selected ? icon('check') : null,
      groupable ? el('button', {
        class: 'icon-btn group-btn' + (inGroup ? ' active' : ''),
        'aria-pressed': String(inGroup),
        'aria-label': inGroup ? `${a.friendly_name} aus der Gruppe entfernen` : `${a.friendly_name} mitspielen lassen`,
        onclick: () => toggleGroup(p.entity_id),
      }, icon(inGroup ? 'check' : 'add', 'small')) : null,
    ));
    if ((selected || inGroup) && p.state !== 'unavailable' && supports(p, F.VOLUME_SET)) body.append(volumeRow(p));
  }
  if (canLead && list.some((p) => p.entity_id !== cur.entity_id && supports(p, GROUPING))) {
    body.append(el('p', { class: 'hint' }, `Mit ＋ spielt ein weiterer Lautsprecher dasselbe wie „${playerName(cur)}“.`));
  }
  if (hiddenCount) body.append(el('p', { class: 'hint' }, `${hiddenCount} nicht erreichbare(r) Player ausgeblendet (siehe Einstellungen).`));
  openSheet('Wiedergabe auf', body, 'devices');
}

// ---------- Steuerung ----------
function svc(service, data = {}) {
  const p = currentPlayer();
  if (!p || !S.conn) return Promise.resolve();
  return S.conn.callService('media_player', service, data, { entity_id: p.entity_id })
    .catch((e) => toast('Fehler: ' + e.message, true));
}

function togglePlay() {
  const p = currentPlayer();
  if (!p) { openDevices(); return; }
  if (p.state === 'playing') svc(supports(p, F.PAUSE) ? 'media_pause' : 'media_stop');
  else if (p.state === 'off') svc('turn_on');
  else svc('media_play');
}

async function playMedia(item, extra = {}, label) {
  const p = currentPlayer();
  if (!p) { toast('Bitte zuerst ein Wiedergabegerät wählen.', true); openDevices(); return; }
  const data = { media_id: item.uri, ...extra };
  if (PLAYABLE_TYPES.has(item.media_type)) data.media_type = item.media_type;
  try {
    await S.conn.callService('music_assistant', 'play_media', data, { entity_id: p.entity_id });
    toast(label || `▶ ${item.name}`);
  } catch (e) {
    toast('Abspielen fehlgeschlagen: ' + e.message, true);
  }
}

function openItemActions(item) {
  const body = el('div', {});
  const add = (ic, text, extra, msg) => body.append(el('button', {
    class: 'sheet-item',
    onclick: () => { closeSheet(); playMedia(item, extra, msg); },
  }, icon(ic), el('span', { class: 'grow' }, text)));
  add('play', 'Jetzt abspielen', { enqueue: 'play' });
  add('replace', 'Warteschlange ersetzen', { enqueue: 'replace' }, `▶ ${item.name}`);
  add('playNext', 'Als Nächstes abspielen', { enqueue: 'next' }, `Als Nächstes: ${item.name}`);
  add('add', 'Zur Warteschlange hinzufügen', { enqueue: 'add' }, `Hinzugefügt: ${item.name}`);
  if (['track', 'artist', 'album', 'playlist'].includes(item.media_type)) {
    add('radio', 'Radio starten (ähnliche Musik)', { enqueue: 'replace', radio_mode: true }, `Radio: ${item.name}`);
  }
  if (item.expandable) {
    body.append(el('button', {
      class: 'sheet-item',
      onclick: () => { closeSheet(); closeNow(); openDetail(item); },
    }, icon('library'), el('span', { class: 'grow' }, 'Inhalt anzeigen')));
  }
  const p = currentPlayer();
  openSheet(`${item.name}${p ? ' → ' + playerName(p) : ''}`, body, 'actions');
}

// ---------- Bilder ----------
function noteHost(u) {
  const m = typeof u === 'string' && /^http:\/\/([^/:]+|\[[^\]]+\]):8095\//.exec(u);
  if (m) S.maHosts.add(m[1]);
}
function absUrl(u) {
  if (!u) return null;
  noteHost(u);
  if (u.startsWith('/')) return S.auth.hassUrl + u;
  // Bilder mit Heimnetz-Adresse lädt der Browser über https nicht. Über Home Assistant geht es.
  if (location.protocol === 'https:' && u.startsWith('http://') && ma.base) return ma.rewriteProxyUrl(u);
  return u;
}
function playerPicture(st) {
  const a = st?.attributes || {};
  return absUrl(a.entity_picture_local || a.entity_picture);
}
// Farbige Ersatz-Cover, wenn ein Eintrag kein Bild hat oder es nicht lädt (wie bei Sendern in Musik-Apps)
const COVER_COLORS = [['#ff5f6d', '#ffc371'], ['#7f5af0', '#2cb1bc'], ['#f72585', '#7209b7'], ['#00c2ff', '#3a47d5'],
  ['#2fb344', '#0b7285'], ['#ff7a18', '#af002d'], ['#c471ed', '#f64f59'], ['#11998e', '#38ef7d'], ['#fc5c7d', '#6a82fb'], ['#e96443', '#904e95']];
function coverColors(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return COVER_COLORS[h % COVER_COLORS.length];
}

function artNode(url, type, cls, name = '') {
  const ph = () => {
    if (!name) return el('div', { class: cls }, icon(TYPE_ICON[type] || 'note'));
    const [c1, c2] = coverColors(name);
    return el('div', { class: cls + ' gen-cover', style: `background: linear-gradient(135deg, ${c1}, ${c2})` },
      icon(TYPE_ICON[type] || 'note'), el('span', { class: 'gen-name' }, name));
  };
  if (!url) return ph();
  const img = el('img', { class: cls, src: url, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(ph()), { once: true });
  return img;
}
function setImg(img, phEl, url) {
  if (!url) { img.hidden = true; if (phEl) phEl.hidden = false; img.removeAttribute('src'); img.dataset.src = ''; return; }
  if (img.dataset.src === url) return;
  img.dataset.src = url;
  img.onload = () => { img.hidden = false; if (phEl) phEl.hidden = true; };
  img.onerror = () => { img.hidden = true; if (phEl) phEl.hidden = false; };
  img.src = url;
}

// ---------- Wiedergabe-Ansicht ----------
function openNow() {
  $('#now').hidden = false;
  document.body.classList.add('no-scroll');
  renderNow();
  refreshAutoplay();
}
function closeNow() {
  $('#now').hidden = true;
  document.body.classList.remove('no-scroll');
}

function renderNow() {
  const p = currentPlayer();
  const a = p?.attributes || {};
  const active = p && ['playing', 'paused', 'buffering'].includes(p.state);
  const hasMedia = !!a.media_title;
  $('#nowTitle').textContent = hasMedia ? a.media_title
    : !p ? (S.players.length ? 'Kein Gerät gewählt' : 'Kein Music-Assistant-Player gefunden')
      : p.state === 'off' ? `${playerName(p)} ist aus`
        : p.state === 'unavailable' ? `${playerName(p)} ist nicht erreichbar`
          : 'Nichts in der Wiedergabe';
  $('#nowArtist').textContent = hasMedia ? (a.media_artist || '') : (!p ? '' : 'Such dir unter „Startseite“, „Mediathek“ oder „Suchen“ etwas aus.');
  $('#nowAlbum').textContent = hasMedia ? (a.media_album_name || '') : '';
  const pic = hasMedia || active ? playerPicture(p) : null;
  setImg($('#nowArt'), $('#nowArtPh'), pic);
  $('#nowBg').style.backgroundImage = pic ? `url("${pic.replace(/"/g, '%22')}")` : '';

  const off = !p || p.state === 'unavailable';
  const playBtn = $('#playBtn');
  playBtn.disabled = off;
  setIcon(playBtn, p?.state === 'playing' ? 'pause' : 'play');
  playBtn.setAttribute('aria-label', p?.state === 'playing' ? 'Pause' : 'Wiedergabe');
  $('#prevBtn').disabled = off || !supports(p, F.PREVIOUS_TRACK);
  $('#nextBtn').disabled = off || !supports(p, F.NEXT_TRACK);

  const sh = $('#shuffleBtn');
  sh.disabled = off || !supports(p, F.SHUFFLE_SET);
  sh.classList.toggle('active', !!a.shuffle);
  sh.setAttribute('aria-pressed', String(!!a.shuffle));

  const rp = $('#repeatBtn');
  rp.disabled = off || !supports(p, F.REPEAT_SET);
  rp.classList.toggle('active', a.repeat === 'all' || a.repeat === 'one');
  setIcon(rp, a.repeat === 'one' ? 'repeatOne' : 'repeat');
  rp.setAttribute('aria-label', { all: 'Wiederholen: alle', one: 'Wiederholen: einen Titel' }[a.repeat] || 'Wiederholen: aus');

  const vol = $('#volume');
  vol.disabled = off || !supports(p, F.VOLUME_SET);
  if (!S.draggingVolume && typeof a.volume_level === 'number') {
    vol.value = Math.round(a.volume_level * 100);
    $('#volVal').textContent = vol.value;
  }
  const mb = $('#muteBtn');
  mb.disabled = off || !supports(p, F.VOLUME_MUTE);
  setIcon(mb, a.is_volume_muted ? 'mute' : 'volume');
  mb.classList.toggle('active', !!a.is_volume_muted);

  const pw = $('#powerBtn');
  pw.hidden = !p || !(supports(p, F.TURN_ON) || supports(p, F.TURN_OFF));
  pw.disabled = off;
  pw.classList.toggle('active', !!p && p.state !== 'off');
  pw.setAttribute('aria-label', p?.state === 'off' ? 'Einschalten' : 'Ausschalten');

  $('#queueBtn').disabled = off;
  if ((a.active_queue || '') !== autoplay.queueId && !$('#now').hidden) refreshAutoplay();
  renderDeviceLabels();
  renderProgress();
  updateMediaSession();
}

function renderProgress() {
  const p = currentPlayer();
  const a = p?.attributes || {};
  const pos = currentPosition(p);
  const dur = typeof a.media_duration === 'number' && a.media_duration > 0 ? a.media_duration : null;
  const pct = pos != null && dur ? Math.min(100, (pos / dur) * 100) : 0;
  $('#progressFill').style.width = pct + '%';
  $('#miniProgress').style.width = pct + '%';
  $('#posTime').textContent = a.media_title ? formatTime(pos) : '–:––';
  $('#durTime').textContent = a.media_title && dur ? formatTime(dur) : (a.media_title ? 'Live' : '–:––');
  const bar = $('#progressBar');
  bar.classList.toggle('disabled', !dur || !supports(p, F.SEEK));
  bar.setAttribute('aria-valuenow', String(Math.round(pct)));
}

function renderMini() {
  const p = currentPlayer();
  const a = p?.attributes || {};
  const show = !!p && !!a.media_title && p.state !== 'off' && p.state !== 'unavailable';
  $('#mini').hidden = !show;
  // Knöpfe der Kopfleiste (großer Bildschirm, dort ist die Leiste immer sichtbar)
  const off = !p || p.state === 'unavailable';
  $('#miniPlay').disabled = off;
  $('#miniPrev').disabled = off || !supports(p, F.PREVIOUS_TRACK);
  const sh = $('#miniShuffle');
  sh.disabled = off || !supports(p, F.SHUFFLE_SET);
  sh.classList.toggle('active', !!a.shuffle);
  const rp = $('#miniRepeat');
  rp.disabled = off || !supports(p, F.REPEAT_SET);
  rp.classList.toggle('active', a.repeat === 'all' || a.repeat === 'one');
  setIcon(rp, a.repeat === 'one' ? 'repeatOne' : 'repeat');
  const mv = $('#miniVolume');
  mv.disabled = off || !supports(p, F.VOLUME_SET);
  if (!S.draggingVolume && typeof a.volume_level === 'number') mv.value = Math.round(a.volume_level * 100);
  $('#miniQueue').disabled = off;
  if (!show) {
    $('#miniTitle').textContent = 'Nichts in der Wiedergabe';
    $('#miniSub').textContent = p ? playerName(p) : '';
    setImg($('#miniArt'), $('#miniArtPh'), null);
    setIcon($('#miniPlay'), 'play');
    $('#miniNext').disabled = true;
    return;
  }
  $('#miniTitle').textContent = a.media_title;
  const sub = $('#miniSub');
  sub.textContent = [a.media_artist, groupLabel(p)].filter(Boolean).join(' · ');
  sub.classList.toggle('local', isLocal(p));
  setImg($('#miniArt'), $('#miniArtPh'), playerPicture(p));
  setIcon($('#miniPlay'), p.state === 'playing' ? 'pause' : 'play');
  $('#miniPlay').setAttribute('aria-label', p.state === 'playing' ? 'Pause' : 'Wiedergabe');
  $('#miniNext').disabled = !supports(p, F.NEXT_TRACK);
}

function seekFromEvent(ev) {
  const p = currentPlayer();
  const dur = p?.attributes?.media_duration;
  if (!dur || !supports(p, F.SEEK)) return;
  const r = $('#progressBar').getBoundingClientRect();
  const frac = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
  svc('media_seek', { seek_position: Math.round(frac * dur) });
}

// Sperrbildschirm / Medientasten – nur wenn die Musik auf diesem Gerät läuft.
let mediaSessionReady = false;
function updateMediaSession() {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  const p = currentPlayer();
  if (!isLocal(p) || !p.attributes.media_title) return;
  const a = p.attributes;
  const pic = playerPicture(p);
  const key = [a.media_title, a.media_artist, pic].join('|');
  if (updateMediaSession.key !== key) {
    updateMediaSession.key = key;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: a.media_title, artist: a.media_artist || '', album: a.media_album_name || '',
        artwork: pic ? [{ src: pic }] : [],
      });
    } catch { /* egal */ }
  }
  navigator.mediaSession.playbackState = p.state === 'playing' ? 'playing' : 'paused';
  if (mediaSessionReady) return;
  mediaSessionReady = true;
  const set = (action, fn) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch { /* nicht unterstützt */ } };
  set('play', () => svc('media_play'));
  set('pause', () => svc('media_pause'));
  set('nexttrack', () => svc('media_next_track'));
  set('previoustrack', () => svc('media_previous_track'));
}

// ---------- Autoplay: passende Titel weiterspielen, wenn die Warteschlange zu Ende ist ----------
// Das ist eine Einstellung der Warteschlange in Music Assistant und geht nur über den direkten Draht.
const autoplay = { queueId: '', enabled: null, req: 0 };

async function refreshAutoplay() {
  const queueId = currentPlayer()?.attributes?.active_queue || '';
  const req = ++autoplay.req;
  if (queueId !== autoplay.queueId) { autoplay.queueId = queueId; autoplay.enabled = null; renderAutoplay(); }
  if (!queueId || !ingress.possible) return;
  try {
    const q = await ma.send('player_queues/get', { queue_id: queueId });
    if (req !== autoplay.req) return;
    autoplay.enabled = q ? !!(q.autoplay_enabled ?? q.dont_stop_the_music_enabled) : null;
  } catch { if (req === autoplay.req) autoplay.enabled = null; }
  renderAutoplay();
}

function renderAutoplay() {
  const btn = $('#autoplayBtn');
  btn.hidden = autoplay.enabled === null;
  btn.classList.toggle('active', !!autoplay.enabled);
  btn.setAttribute('aria-pressed', String(!!autoplay.enabled));
  btn.setAttribute('aria-label', autoplay.enabled ? 'Autoplay ist an' : 'Autoplay ist aus');
  btn.title = 'Autoplay: passende Titel weiterspielen, wenn die Warteschlange zu Ende ist';
}

async function toggleAutoplay() {
  if (autoplay.enabled === null || !autoplay.queueId) return;
  const next = !autoplay.enabled;
  try {
    await ma.send('player_queues/autoplay', { queue_id: autoplay.queueId, autoplay_enabled: next });
    autoplay.enabled = next;
    renderAutoplay();
    toast(next ? 'Autoplay an: Danach laufen passende Titel weiter.' : 'Autoplay aus: Die Wiedergabe endet mit der Warteschlange.');
    if (sheetKind() === 'queue') openQueue();
  } catch (e) {
    toast('Autoplay konnte nicht umgestellt werden: ' + e.message, true);
  }
}

// ---------- Warteschlange ----------
const queueKey = (p) => [p?.entity_id, p?.attributes?.media_content_id, p?.attributes?.shuffle, p?.attributes?.repeat].join('|');

function queueItemNode(qi, label) {
  const mi = qi?.media_item || {};
  const artists = (mi.artists || []).map((x) => x.name).filter(Boolean).join(', ');
  return el('div', { class: 'queue-item' },
    artNode(absUrl(mi.image || mi.album?.image), mi.media_type || 'track', 'row-art'),
    el('span', { class: 'row-text' },
      el('span', { class: 'row-sub' }, label),
      el('span', { class: 'row-name' }, mi.name || qi?.name || 'Unbekannt'),
      el('span', { class: 'row-sub' }, [artists, qi?.duration ? formatTime(qi.duration) : ''].filter(Boolean).join(' · ')),
    ),
  );
}

async function openQueue() {
  const p = currentPlayer();
  if (!p) return;
  const req = ++S.queue.req;
  S.queue.lastKey = queueKey(p);
  await refreshAutoplay();
  if (sheetKind() !== 'queue') {
    openSheet('Warteschlange', el('div', { class: 'more' }, el('div', { class: 'spinner', 'aria-label': 'Lädt' })), 'queue');
  }
  let q;
  try {
    const r = await S.conn.callService('music_assistant', 'get_queue', {}, { entity_id: p.entity_id }, true);
    q = r?.response?.[p.entity_id];
  } catch (e) {
    if (req !== S.queue.req || sheetKind() !== 'queue') return;
    openSheet('Warteschlange', el('p', { class: 'empty' }, 'Warteschlange konnte nicht geladen werden: ' + e.message), 'queue');
    return;
  }
  if (req !== S.queue.req || sheetKind() !== 'queue') return;
  const body = el('div', {});
  const a = currentPlayer()?.attributes || {};
  // Vollständige Liste gibt es nur direkt von Music Assistant.
  let full = null;
  const queueId = q?.queue_id || a.active_queue;
  if (q && q.items && queueId) {
    try {
      full = await ma.send('player_queues/items', { queue_id: queueId, limit: 100, offset: Math.max(0, q.current_index || 0) });
      if (!Array.isArray(full) || !full.length) full = null;
    } catch { full = null; }
    if (req !== S.queue.req || sheetKind() !== 'queue') return;
  }
  if (full) {
    const pos = (q.current_index || 0) + 1;
    body.append(el('p', { class: 'hint' }, [`Titel ${pos} von ${q.items}`, q.shuffle_enabled ? 'Zufall an' : null].filter(Boolean).join(' · ')));
    const list = el('div', { class: 'list', id: 'queueList' });
    full.forEach((qi, i) => {
      const mi = qi.media_item || {};
      const artists = (mi.artists || []).map((x) => x.name).filter(Boolean).join(', ');
      const img = ma.imageUrl(qi.image || mi.image || (mi.metadata?.images || [])[0]);
      list.append(el('div', { class: 'row' + (i === 0 ? ' playing' : '') },
        el('button', {
          class: 'row-main',
          onclick: async () => {
            if (i === 0) return;
            try { await ma.send('player_queues/play_index', { queue_id: queueId, index: qi.queue_item_id }); } catch (e) { toast('Fehler: ' + e.message, true); }
          },
        },
        artNode(img, 'track', 'row-art'),
        el('span', { class: 'row-text' },
          el('span', { class: 'row-name' }, mi.name || qi.name || 'Unbekannt'),
          el('span', { class: 'row-sub' }, [i === 0 ? 'Läuft gerade' : null, artists, qi.duration ? formatTime(qi.duration) : null].filter(Boolean).join(' · ')),
        )),
        i === 0 ? null : el('button', {
          class: 'icon-btn', 'aria-label': `${mi.name || qi.name} aus der Warteschlange entfernen`,
          onclick: async () => {
            try { await ma.send('player_queues/delete_item', { queue_id: queueId, item_id_or_index: qi.queue_item_id }); openQueue(); } catch (e) { toast('Fehler: ' + e.message, true); }
          },
        }, icon('close', 'small')),
      ));
    });
    body.append(list);
    if (q.items - pos + 1 > full.length) body.append(el('p', { class: 'hint' }, `… und ${q.items - pos + 1 - full.length} weitere Titel`));
  } else if (!q || !q.items) {
    body.append(el('p', { class: 'empty' }, 'Die Warteschlange ist leer.'));
  } else {
    const pos = typeof q.current_index === 'number' ? q.current_index + 1 : null;
    body.append(el('p', { class: 'hint' }, [
      pos ? `Titel ${pos} von ${q.items}` : `${q.items} Titel`,
      q.shuffle_enabled ? 'Zufall an' : null,
      q.repeat_mode && q.repeat_mode !== 'off' ? (q.repeat_mode === 'one' ? 'ein Titel wird wiederholt' : 'alle werden wiederholt') : null,
    ].filter(Boolean).join(' · ')));
    if (q.current_item) body.append(queueItemNode(q.current_item, 'Läuft gerade'));
    if (q.next_item) body.append(queueItemNode(q.next_item, 'Als Nächstes'));
    else if (q.current_item) body.append(el('p', { class: 'hint' }, 'Danach ist die Warteschlange zu Ende.'));
    if (pos && q.items - pos > 1) body.append(el('p', { class: 'hint' }, `… und ${q.items - pos - 1} weitere Titel`));
  }
  body.append(el('div', { class: 'queue-actions' },
    el('button', { class: 'btn slim', 'aria-pressed': String(!!a.shuffle), onclick: () => svc('shuffle_set', { shuffle: !a.shuffle }) },
      icon('shuffle', 'small'), a.shuffle ? 'Zufall: an' : 'Zufall: aus'),
    autoplay.enabled === null ? null : el('button', { class: 'btn slim', id: 'queueAutoplay', 'aria-pressed': String(autoplay.enabled), onclick: toggleAutoplay },
      icon('infinity', 'small'), autoplay.enabled ? 'Autoplay: an' : 'Autoplay: aus'),
    q && q.items ? el('button', {
      class: 'btn slim danger',
      onclick: async () => { await svc('clear_playlist'); toast('Warteschlange geleert'); openQueue(); },
    }, icon('trash', 'small'), 'Leeren') : null,
  ));
  if (autoplay.enabled !== null) {
    body.append(el('p', { class: 'hint' }, autoplay.enabled
      ? 'Autoplay ist an: Wenn die Warteschlange zu Ende ist, spielt Music Assistant passende Titel weiter.'
      : 'Autoplay ist aus: Die Wiedergabe endet mit dem letzten Titel.'));
  }
  if (!full && q && q.items) {
    body.append(el('p', { class: 'hint' },
      'Home Assistant gibt nur den aktuellen und den nächsten Titel weiter. Die ganze Liste erscheint hier, wenn du als Admin angemeldet bist und die App aus Home Assistant geöffnet ist.'));
  }
  openSheet(`Warteschlange · ${playerName(p)}`, body, 'queue');
}

const refreshQueueIfOpen = debounce(() => {
  if (sheetKind() === 'queue' && queueKey(currentPlayer()) !== S.queue.lastKey) openQueue();
}, 600);

// ---------- Bibliothek abfragen ----------
async function fetchLibrary(params) {
  const r = await S.conn.callService('music_assistant', 'get_library', { config_entry_id: S.configEntryId, ...params }, undefined, true);
  return (r?.response?.items || []).map(fromMa);
}

function itemSubtitle(item) {
  const artists = (item.artists || []).map((x) => x.name).filter(Boolean).join(', ');
  if (item.media_type === 'track') return [artists, item.album?.name].filter(Boolean).join(' · ');
  if (artists) return artists;
  if (item.version) return item.version;
  return item.media_type === 'artist' ? 'Künstler' : (TYPE_LABEL[item.media_type] || '');
}

const isExpandable = (t) => ['album', 'playlist', 'artist', 'podcast', 'audiobook'].includes(t);

/** Eintrag aus get_library/search in einheitliche Form bringen */
function fromMa(item) {
  return {
    uri: item.uri,
    name: item.name + (item.version && item.media_type === 'track' ? ` (${item.version})` : ''),
    media_type: item.media_type,
    image: absUrl(item.image),
    subtitle: itemSubtitle(item),
    favorite: !!item.favorite,
    expandable: isExpandable(item.media_type),
  };
}

/** Eintrag aus der Schnittstelle von Music Assistant in einheitliche Form bringen */
function fromMaApi(item) {
  if (!item || !item.uri || !item.name || item.media_type === 'folder' || item.media_type === 'genre') return null;
  const images = item.metadata?.images || [];
  const img = item.image || images.find((i) => i.type === 'thumb') || images[0] || item.album?.image || null;
  return {
    uri: item.uri,
    name: item.name + (item.version && item.media_type === 'track' ? ` (${item.version})` : ''),
    media_type: item.media_type,
    image: ma.imageUrl(img),
    subtitle: itemSubtitle(item),
    favorite: !!item.favorite,
    expandable: isExpandable(item.media_type),
  };
}
const fromMaList = (items) => (items || []).map(fromMaApi).filter(Boolean);

/** Eintrag aus browse_media in einheitliche Form bringen */
function fromBrowse(child) {
  const type = child.media_class === 'music' ? 'track' : child.media_class;
  return {
    uri: child.media_content_id,
    name: child.title,
    media_type: type,
    browseType: child.media_class,
    image: absUrl(child.thumbnail),
    subtitle: '',
    expandable: !!child.can_expand && type !== 'track',
    playable: child.can_play !== false,
  };
}

function onItemClick(item) {
  if (item.expandable) openDetail(item);
  else playMedia(item);
}

function cardNode(item) {
  const round = item.media_type === 'artist';
  return el('div', { class: 'card' + (round ? ' round' : '') },
    el('button', { class: 'card-hit', onclick: () => onItemClick(item) },
      artNode(item.image, item.media_type, 'card-art', item.name),
      el('span', { class: 'card-name' }, item.name),
      item.subtitle ? el('span', { class: 'card-sub' }, item.subtitle) : null,
    ),
    item.favorite ? el('span', { class: 'fav', title: 'Favorit' }, icon('heart', 'small')) : null,
    item.playable === false ? null : el('button', {
      class: 'icon-btn more-btn', 'aria-label': 'Weitere Aktionen', onclick: (e) => { e.stopPropagation(); openItemActions(item); },
    }, icon('more', 'small')),
  );
}

function rowNode(item, num, isCurrent) {
  return el('div', { class: 'row' + (isCurrent ? ' playing' : '') },
    el('button', { class: 'row-main', onclick: () => onItemClick(item) },
      num != null ? el('span', { class: 'row-num' }, String(num)) : artNode(item.image, item.media_type, 'row-art'),
      el('span', { class: 'row-text' },
        el('span', { class: 'row-name' }, item.name),
        item.subtitle ? el('span', { class: 'row-sub' }, item.subtitle) : null,
      ),
    ),
    item.playable === false ? null : el('button', {
      class: 'icon-btn', 'aria-label': 'Weitere Aktionen', onclick: () => openItemActions(item),
    }, icon('more', 'small')),
  );
}

function itemsNode(items, asList) {
  if (asList) return el('div', { class: 'list' }, items.map((i) => rowNode(i)));
  return el('div', { class: 'grid' }, items.map(cardNode));
}

function noConfigEntryNode() {
  return el('div', { class: 'empty' },
    el('p', {}, 'Die Music-Assistant-Integration wurde nicht gefunden.'),
    el('p', { class: 'small' }, 'Wenn sie eingerichtet ist, trage die ID in den Einstellungen (Zahnrad oben rechts) ein.'),
  );
}

// ---------- Ansicht: Start ----------
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
}

function heroNode(item) {
  return el('button', { class: 'hero', onclick: () => onItemClick(item) },
    el('span', { class: 'hero-over' }, TYPE_LABEL[item.media_type] || ''),
    el('span', { class: 'hero-title' }, item.name),
    artNode(item.image, item.media_type, 'hero-art', item.name),
  );
}

/**
 * Waagrechte Reihe mit Pfeilen links und rechts (am PC, sobald die Maus darüber ist).
 * Gibt die Hülle zurück; die eigentliche Reihe ist das Element mit der Klasse `cls`.
 */
function shelfBox(cls, children = []) {
  const row = el('div', { class: cls }, children);
  const btn = (dir, label) => el('button', {
    class: `shelf-arrow ${dir < 0 ? 'left' : 'right'}`, 'aria-label': label, hidden: true,
    onclick: () => row.scrollBy({ left: dir * Math.max(200, row.clientWidth * 0.85), behavior: 'smooth' }),
  }, icon(dir < 0 ? 'back' : 'forward'));
  const left = btn(-1, 'Zurück blättern');
  const right = btn(1, 'Weiter blättern');
  const update = () => {
    left.hidden = row.scrollLeft < 8;
    right.hidden = row.scrollLeft + row.clientWidth > row.scrollWidth - 8;
  };
  row.addEventListener('scroll', update, { passive: true });
  new MutationObserver(update).observe(row, { childList: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(update).observe(row);
  return el('div', { class: 'shelf-wrap' }, left, row, right);
}
const shelfRow = (sec) => sec.querySelector('.shelf, .hero-row');

const shelfHead = (title, onClick) => el('button', { class: 'shelf-head shelf-more', onclick: onClick },
  el('h2', { class: 'shelf-title' }, title), icon('forward'));

// ---------- Ansicht: Radio ----------
async function loadRadio() {
  const box = $('#radio');
  if (!S.conn?.open) return;
  if (!S.configEntryId) { box.replaceChildren(noConfigEntryNode()); return; }
  const req = ++S.radio.req;
  S.radio.loaded = true;
  box.replaceChildren(el('div', { class: 'more' }, el('div', { class: 'spinner', 'aria-label': 'Lädt' })));
  try {
    const items = await fetchLibrary({ media_type: 'radio', order_by: 'name', limit: 200 });
    if (req !== S.radio.req) return;
    const favs = items.filter((i) => i.favorite);
    const nodes = [];
    if (favs.length) nodes.push(el('h2', { class: 'shelf-title plain' }, 'Favoriten'), el('div', { class: 'grid' }, favs.map(cardNode)));
    if (items.length) nodes.push(el('h2', { class: 'shelf-title plain' }, 'Deine Sender'), el('div', { class: 'grid' }, items.map(cardNode)));
    else nodes.push(el('p', { class: 'empty' }, 'Noch keine Radiosender in deiner Mediathek.'));
    nodes.push(el('div', { class: 'more' }, el('button', {
      class: 'btn',
      onclick: () => { S.search.type = 'radio'; renderSearchTypes(); setTab('search'); },
    }, icon('search', 'small'), 'Weitere Sender suchen')));
    box.replaceChildren(...nodes);
  } catch (e) {
    if (req !== S.radio.req) return;
    S.radio.loaded = false;
    box.replaceChildren(el('p', { class: 'empty' }, 'Sender konnten nicht geladen werden: ' + e.message));
  }
}

async function loadHome() {
  const box = $('#home');
  if (!S.conn?.open) return;
  if (!S.configEntryId) { box.replaceChildren(noConfigEntryNode()); return; }
  const req = ++S.home.req;
  S.home.loaded = true;
  const sections = {};
  const maTop = el('div', { class: 'ma-rows', id: 'maTop' });   // Empfehlungen der Musikdienste
  const maLib = el('div', { class: 'ma-rows', id: 'maLib' });   // Reihen aus der eigenen Mediathek
  S.home.maShown = false;
  const nodes = [el('p', { class: 'greeting' }, greeting()), maTop];
  for (const sh of HOME_SHELVES) {
    const sec = el('section', { class: 'home-section', dataset: { shelf: sh.key } });
    if (sh.hero) {
      sec.append(
        shelfHead('Deine Playlists', () => showInLibrary(sh.type, sh.order)),
        shelfBox('hero-row', Array.from({ length: 2 }, () => el('div', { class: 'hero skeleton' }))));
    } else {
      sec.append(
        shelfHead(sh.title, () => (sh.type === 'radio' ? setTab('radio') : showInLibrary(sh.type, sh.order))),
        shelfBox('shelf', Array.from({ length: 5 }, () => el('div', { class: 'card' }, el('div', { class: 'card-art skeleton' })))),
      );
    }
    sections[sh.key] = sec;
    nodes.push(sec);
    if (sh.hero) nodes.push(maLib);
  }
  box.replaceChildren(...nodes);
  loadMaRows(req, maTop, maLib, sections);

  let filled = 0;
  await Promise.all(HOME_SHELVES.map(async (sh) => {
    let items = [];
    try { items = await fetchLibrary({ media_type: sh.type, order_by: sh.order, limit: sh.limit }); } catch { /* Reihe ausblenden */ }
    if (req !== S.home.req) return;
    const sec = sections[sh.key];
    if (!items.length) { sec.remove(); return; }
    filled++;
    shelfRow(sec).replaceChildren(...items.map(sh.hero ? heroNode : cardNode));
  }));
  if (req === S.home.req && !filled) {
    box.append(el('p', { class: 'empty' }, 'Deine Mediathek ist noch leer. Über „Suchen“ findest du Musik bei deinen Musikdiensten.'));
  }
}

/** Empfehlungen und Mediathek-Reihen direkt von Music Assistant (falls erreichbar). */
async function loadMaRows(req, maTop, maLib, sections) {
  let rows;
  try {
    rows = await ma.send('music/recommendations');
  } catch { return; } // ohne diesen Draht bleibt die Startseite bei den Reihen aus Home Assistant
  if (req !== S.home.req || !Array.isArray(rows)) return;
  rows = rows.filter((r) => r && r.item_id && r.provider && r.enabled_by_default !== false);
  const external = rows.filter((r) => r.provider !== 'recommendations').slice(0, 6);
  const library = rows.filter((r) => r.provider === 'recommendations' && r.item_id !== 'in_progress').slice(0, 8);
  let libraryShown = 0;
  await Promise.all([...external, ...library].map(async (row) => {
    const isLib = row.provider === 'recommendations';
    const title = (isLib && MA_ROW_TITLE[row.item_id]) || row.name;
    const sec = el('section', { class: 'home-section', dataset: { row: `${row.provider}/${row.item_id}` }, hidden: true },
      el('div', { class: 'shelf-head' }, el('h2', { class: 'shelf-title' }, title)),
      shelfBox('shelf'));
    (isLib ? maLib : maTop).append(sec); // Reihenfolge wie vom Server geliefert
    let items = fromMaList(row.items);
    if (!items.length) {
      try { items = fromMaList(await ma.send('music/recommendations/items', { provider: row.provider, item_id: row.item_id })); } catch { items = []; }
    }
    if (req !== S.home.req) return;
    if (!items.length) { sec.remove(); return; }
    // Die erste Empfehlungs-Reihe eines Musikdienstes bekommt die großen Kacheln.
    if (!isLib && row === external[0]) {
      const row = shelfRow(sec);
      row.className = 'hero-row';
      row.replaceChildren(...items.slice(0, 12).map(heroNode));
    } else {
      shelfRow(sec).replaceChildren(...items.slice(0, 20).map(cardNode));
    }
    sec.hidden = false;
    S.home.maShown = true;
    if (isLib && ++libraryShown === 1) {
      for (const key of HOME_SHELVES_COVERED_BY_MA) sections[key]?.remove();
    }
  }));
}

/** Playlists in der Seitenleiste (großer Bildschirm) */
async function loadSidePlaylists() {
  const box = $('#sidePlaylists');
  if (!S.configEntryId || !S.conn?.open) return;
  try {
    const items = await fetchLibrary({ media_type: 'playlist', order_by: 'name', limit: 100 });
    box.replaceChildren(...items.map((item) => el('button', { class: 'side-item', title: item.name, onclick: () => { closeNow(); S.stack = []; openDetail(item); } },
      artNode(item.image, 'playlist', 'side-art'), el('span', {}, item.name))));
  } catch { /* Seitenleiste bleibt ohne Playlists */ }
}

function showInLibrary(type, order) {
  S.lib.type = type;
  S.lib.order = order;
  S.lib.fav = false;
  S.lib.filter = '';
  $('#libFilter').value = '';
  $('#libOrder').value = order;
  $('#libFav').setAttribute('aria-pressed', 'false');
  S.lib.items = [];
  renderLibTypes();
  setTab('library');
}

// ---------- Ansicht: Bibliothek ----------
function renderLibTypes() {
  const box = $('#libTypes');
  box.replaceChildren(...LIB_TYPES.map(([t, label]) => el('button', {
    class: 'chip' + (S.lib.type === t ? ' active' : ''),
    role: 'tab',
    'aria-selected': String(S.lib.type === t),
    onclick: () => { if (S.lib.type !== t) { S.lib.type = t; renderLibTypes(); loadLibrary(true); } },
  }, label)));
}

async function loadLibrary(reset) {
  const L = S.lib;
  if (reset) {
    L.req++; L.items = []; L.offset = 0; L.done = false; L.loading = false; L.error = null;
    $('#libList').replaceChildren();
  }
  if (L.loading || L.done || !S.conn?.open) { renderLibMore(); return; }
  if (!S.configEntryId) { $('#libList').replaceChildren(noConfigEntryNode()); L.done = true; renderLibMore(); return; }
  const req = L.req;
  L.loading = true;
  renderLibMore();
  const params = { media_type: L.type, limit: PAGE, offset: L.offset, order_by: L.order };
  if (L.fav) params.favorite = true;
  if (L.filter) params.search = L.filter;
  try {
    const items = await fetchLibrary(params);
    if (req !== L.req) return;
    L.items.push(...items);
    L.offset += items.length;
    if (items.length < PAGE || L.order === 'random') L.done = true;
    const list = $('#libList');
    const asList = L.type === 'track';
    let container = list.firstElementChild;
    if (!container || !container.matches('.grid, .list')) {
      container = itemsNode([], asList);
      list.replaceChildren(container);
    }
    container.append(...items.map((i) => (asList ? rowNode(i) : cardNode(i))));
    if (!L.items.length) {
      list.replaceChildren(el('p', { class: 'empty' }, L.filter || L.fav ? 'Nichts gefunden.' : 'Hier ist noch nichts in deiner Mediathek.'));
    }
  } catch (e) {
    if (req !== L.req) return;
    L.error = e.message;
  } finally {
    if (req === L.req) { L.loading = false; renderLibMore(); }
  }
}

function renderLibMore() {
  const L = S.lib;
  const box = $('#libMore');
  if (L.loading) box.replaceChildren(el('div', { class: 'spinner', 'aria-label': 'Lädt' }));
  else if (L.error) box.replaceChildren(el('div', { class: 'empty' }, el('p', {}, 'Fehler: ' + L.error), el('button', { class: 'btn', onclick: () => { L.error = null; loadLibrary(); } }, 'Erneut versuchen')));
  else if (!L.done && L.items.length) box.replaceChildren(el('button', { class: 'btn', onclick: () => loadLibrary() }, 'Mehr laden'));
  else box.replaceChildren();
}

// ---------- Ansicht: Suche ----------
function renderSearchTypes() {
  const box = $('#searchTypes');
  box.replaceChildren(
    ...SEARCH_TYPES.map(([t, label]) => el('button', {
      class: 'chip' + (S.search.type === t ? ' active' : ''),
      onclick: () => { S.search.type = t; renderSearchTypes(); runSearch(); },
    }, label)),
    el('button', {
      class: 'chip', 'aria-pressed': String(S.search.libraryOnly),
      onclick: () => { S.search.libraryOnly = !S.search.libraryOnly; renderSearchTypes(); runSearch(); },
    }, 'Nur Mediathek'),
  );
}

async function runSearch() {
  const q = $('#searchInput').value.trim();
  const box = $('#searchResults');
  const s = S.search;
  s.q = q;
  const req = ++s.req;
  $('#browse').hidden = q.length >= 2;
  $('#searchTypes').hidden = q.length < 2 && s.type === 'all';
  if (q.length < 2) {
    box.replaceChildren();
    renderBrowse();
    return;
  }
  if (!S.configEntryId) { box.replaceChildren(noConfigEntryNode()); return; }
  box.replaceChildren(el('div', { class: 'more' }, el('div', { class: 'spinner', 'aria-label': 'Sucht' })));
  const data = { config_entry_id: S.configEntryId, name: q, limit: s.type === 'all' ? 10 : 40, library_only: s.libraryOnly };
  if (s.type !== 'all') data.media_type = [s.type];
  try {
    const r = await S.conn.callService('music_assistant', 'search', data, undefined, true);
    if (req !== s.req) return;
    const res = r?.response || {};
    const frag = [];
    for (const [key, label] of RESULT_KEYS) {
      const items = (res[key] || []).map(fromMa);
      if (!items.length) continue;
      if (s.type === 'all') frag.push(el('h3', { class: 'section-title' }, label));
      frag.push(itemsNode(items, key === 'tracks'));
    }
    box.replaceChildren(...(frag.length ? frag : [el('p', { class: 'empty' }, `Keine Treffer für „${q}“.`)]));
  } catch (e) {
    if (req !== s.req) return;
    box.replaceChildren(el('p', { class: 'empty' }, 'Suche fehlgeschlagen: ' + e.message));
  }
}

// ---------- Stöbern nach Musikrichtung ----------
function renderBrowse() {
  const box = $('#browse');
  if (box.childElementCount) return;
  box.append(
    el('h2', { class: 'shelf-title plain' }, 'Stöbern'),
    el('div', { class: 'genre-grid' }, GENRES.map((g) => el('button', {
      class: 'genre-tile', style: `background: linear-gradient(135deg, ${g.c1}, ${g.c2})`,
      onclick: () => openDetail(g),
    }, el('span', {}, g.name)))),
  );
}

/** Kennung der Musikrichtung in Music Assistant (für Inhalte aus der eigenen Mediathek), falls vorhanden */
async function maGenreId(genre) {
  if (!S.maGenres) {
    const list = await ma.send('music/genres/library_items', { limit: 500 });
    S.maGenres = new Map();
    for (const g of list || []) {
      for (const key of [g.name, g.translation_key, g.sort_name]) if (key) S.maGenres.set(normGenre(key), g.item_id);
    }
  }
  for (const key of [genre.name, genre.query, ...genre.aliases]) {
    const id = S.maGenres.get(normGenre(key));
    if (id != null) return id;
  }
  return null;
}

const GENRE_ROW_TITLE = { artists: 'Künstler', albums: 'Alben', tracks: 'Titel', playlists: 'Playlists', radios: 'Radiosender', podcasts: 'Podcasts', audiobooks: 'Hörbücher' };

async function renderGenre(genre) {
  const box = $('#detail');
  const mine = el('div', {});       // aus der eigenen Mediathek (über Music Assistant)
  const catalog = el('div', {}, el('div', { class: 'more' }, el('div', { class: 'spinner', 'aria-label': 'Lädt' })));
  box.replaceChildren(
    el('div', { class: 'genre-head', style: `background: linear-gradient(135deg, ${genre.c1}, ${genre.c2})` },
      el('span', { class: 'detail-type' }, 'Musikrichtung'), el('h2', { class: 'detail-title' }, genre.name)),
    catalog, mine,
  );
  const still = () => S.stack[S.stack.length - 1] === genre;

  // 1) Bei den Musikdiensten: Suche nach dem Namen der Richtung
  (async () => {
    try {
      const search = (name, extra = {}) => S.conn.callService('music_assistant', 'search',
        { config_entry_id: S.configEntryId, name, limit: 40, library_only: false, ...extra }, undefined, true)
        .then((r) => r?.response || {});
      // Hauptsuche nach der Richtung, dazu weitere Playlists (z. B. „Rock Hits“)
      const [res, more] = await Promise.all([
        search(genre.query),
        /hits/i.test(genre.query) ? {} : search(`${genre.query} Hits`, { media_type: ['playlist'], limit: 25 }).catch(() => ({})),
      ]);
      if (!still()) return;
      const seen = new Set((res.playlists || []).map((x) => x.uri));
      res.playlists = [...(res.playlists || []), ...(more.playlists || []).filter((x) => !seen.has(x.uri))];
      const nodes = [];
      for (const [key, label] of [['playlists', 'Playlists'], ['artists', 'Beispiel-Interpreten'], ['albums', 'Alben'], ['radio', 'Radiosender'], ['tracks', 'Titel']]) {
        const items = (res[key] || []).map(fromMa);
        if (!items.length) continue;
        nodes.push(el('h3', { class: 'section-title' }, label));
        nodes.push(key === 'tracks' ? itemsNode(items.slice(0, 12), true) : shelfBox('shelf', items.map(cardNode)));
      }
      if (nodes.length) nodes.push(el('p', { class: 'hint' }, `Das sind die Treffer deiner Musikdienste zum Begriff „${genre.query}“.`));
      catalog.replaceChildren(...(nodes.length ? nodes : [el('p', { class: 'empty' }, 'Dazu wurde bei deinen Musikdiensten nichts gefunden.')]));
    } catch (e) {
      if (still()) catalog.replaceChildren(el('p', { class: 'empty' }, 'Suche fehlgeschlagen: ' + e.message));
    }
  })();

  // 2) Aus der eigenen Mediathek, nach Musikrichtung sortiert (nur mit direktem Draht zu Music Assistant)
  try {
    const id = await maGenreId(genre);
    if (id == null || !still()) return;
    const rows = await ma.send('music/genres/overview', { item_id: String(id), limit: 40 });
    if (!still()) return;
    const nodes = [];
    for (const row of rows || []) {
      const items = fromMaList(row.items);
      if (!items.length) continue;
      const label = GENRE_ROW_TITLE[row.translation_key] || GENRE_ROW_TITLE[String(row.item_id || '').split('_').pop()] || row.name;
      nodes.push(el('h3', { class: 'section-title' }, `${label} aus deiner Mediathek`));
      nodes.push(shelfBox('shelf', items.map(cardNode)));
    }
    mine.replaceChildren(...nodes);
  } catch { /* ohne Draht zu Music Assistant gibt es nur die Treffer der Musikdienste */ }
}

// ---------- Detailansicht ----------
function openDetail(item) {
  S.stack.push(item);
  showView();
  renderDetail();
  window.scrollTo(0, 0);
}

async function renderDetail() {
  const item = S.stack[S.stack.length - 1];
  const box = $('#detail');
  if (!item) return;
  if (item.kind === 'genre') { renderGenre(item); return; }
  const browseEntity = [currentPlayer(), ...S.players].find((p) => p && p.state !== 'unavailable')?.entity_id;
  const head = el('div', { class: 'detail-head' },
    artNode(item.image, item.media_type, 'detail-art' + (item.media_type === 'artist' ? ' round' : ''), item.name),
    el('div', { class: 'detail-meta' },
      el('span', { class: 'detail-type' }, TYPE_LABEL[item.media_type] || ''),
      el('h2', { class: 'detail-title' }, item.name),
      item.subtitle && item.subtitle !== TYPE_LABEL[item.media_type] ? el('span', { class: 'muted' }, item.subtitle) : null,
      el('div', { class: 'detail-actions' },
        el('button', { class: 'btn primary', onclick: () => playMedia(item, { enqueue: 'replace' }) }, icon('play', 'small'), 'Abspielen'),
        currentPlayer() && supports(currentPlayer(), F.SHUFFLE_SET) ? el('button', {
          class: 'btn',
          onclick: async () => { await svc('shuffle_set', { shuffle: true }); playMedia(item, { enqueue: 'replace' }, `⤮ ${item.name}`); },
        }, icon('shuffle', 'small'), 'Zufällig') : null,
        el('button', { class: 'btn', 'aria-label': 'Weitere Aktionen', onclick: () => openItemActions(item) }, icon('more', 'small')),
      ),
    ),
  );
  const content = el('div', {}, el('div', { class: 'more' }, el('div', { class: 'spinner', 'aria-label': 'Lädt' })));
  box.replaceChildren(head, content);
  if (!browseEntity) { content.replaceChildren(el('p', { class: 'empty' }, 'Kein Player verfügbar, um Inhalte zu laden.')); return; }
  const depth = S.stack.length;
  try {
    const r = await S.conn.send({
      type: 'media_player/browse_media',
      entity_id: browseEntity,
      media_content_id: item.uri,
      media_content_type: item.browseType || item.media_type,
    });
    if (S.stack.length !== depth || S.stack[depth - 1] !== item) return;
    if (!item.image && r.thumbnail) {
      head.firstElementChild.replaceWith(artNode(absUrl(r.thumbnail), item.media_type, 'detail-art' + (item.media_type === 'artist' ? ' round' : ''), item.name));
    }
    const children = (r.children || []).map(fromBrowse);
    if (!children.length) { content.replaceChildren(el('p', { class: 'empty' }, 'Keine Inhalte.')); return; }
    const expandables = children.filter((c) => c.expandable);
    const tracks = children.filter((c) => !c.expandable);
    const nodes = [];
    if (expandables.length) {
      if (tracks.length) nodes.push(el('h3', { class: 'section-title' }, item.media_type === 'artist' ? 'Alben' : 'Inhalte'));
      nodes.push(el('div', { class: 'grid' }, expandables.map(cardNode)));
    }
    if (tracks.length) {
      if (expandables.length) nodes.push(el('h3', { class: 'section-title' }, 'Titel'));
      const numbered = item.media_type === 'album';
      const nowId = currentPlayer()?.attributes?.media_content_id;
      nodes.push(el('div', { class: 'list' }, tracks.map((t, i) => rowNode(t, numbered ? i + 1 : null, nowId && nowId === t.uri))));
    }
    content.replaceChildren(...nodes);
  } catch (e) {
    if (S.stack[S.stack.length - 1] !== item) return;
    content.replaceChildren(el('p', { class: 'empty' }, 'Inhalte konnten nicht geladen werden: ' + e.message));
  }
}

// ---------- Navigation ----------
function setTab(tab, { keepFocus = false } = {}) {
  const again = S.tab === tab && !S.stack.length;
  S.tab = tab;
  S.stack = [];
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab || (t.id === 'sideBrowse' && tab === 'search')));
  showView();
  if (tab === 'home' && (again || !S.home.loaded)) loadHome();
  if (tab === 'radio' && (again || !S.radio.loaded)) loadRadio();
  if (tab === 'library' && !S.lib.items.length && !S.lib.loading) loadLibrary(true);
  if (tab === 'search') {
    if (!$('#searchResults').childElementCount) runSearch();
    if (!keepFocus && !matchMedia('(min-width: 900px)').matches) setTimeout(() => $('#searchInput').focus(), 50);
  }
  window.scrollTo(0, 0);
}

function showView() {
  const inDetail = S.stack.length > 0;
  $('#view-home').hidden = inDetail || S.tab !== 'home';
  $('#view-radio').hidden = inDetail || S.tab !== 'radio';
  $('#view-library').hidden = inDetail || S.tab !== 'library';
  $('#view-search').hidden = inDetail || S.tab !== 'search';
  $('#view-detail').hidden = !inDetail;
  $('#pageTitle').textContent = TAB_TITLE[S.tab];
}

function goBack() {
  S.stack.pop();
  showView();
  if (S.stack.length) renderDetail();
}

function renderAll() {
  renderNow();
  renderMini();
  renderLibTypes();
  renderSearchTypes();
}

// ---------- Auswahlfenster, Hinweise ----------
const sheetKind = () => ($('#sheet').hidden ? '' : $('#sheet').dataset.kind);

function openSheet(title, body, kind) {
  const sheet = $('#sheet');
  const sameKind = !sheet.hidden && sheet.dataset.kind === kind;
  const scroll = sameKind ? sheet.scrollTop : 0;
  sheet.dataset.kind = kind || '';
  $('#sheetTitle').textContent = title;
  $('#sheetBody').replaceChildren(body);
  if (sameKind) sheet.style.animation = 'none'; else sheet.style.animation = '';
  sheet.hidden = false;
  sheet.scrollTop = scroll;
  $('#sheetBackdrop').hidden = false;
}
function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheetBackdrop').hidden = true;
  $('#sheet').dataset.kind = '';
  S.draggingSheetVolume = false;
}

let toastTimer;
function toast(msg, isError = false, action = null) {
  const t = $('#toast');
  t.replaceChildren(el('span', {}, msg));
  if (action) t.append(el('button', { onclick: () => { t.hidden = true; action.onClick(); } }, action.label));
  t.classList.toggle('error', isError);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : isError ? 5000 : 2400);
}
function showBanner(msg) { const b = $('#banner'); b.textContent = msg; b.hidden = false; }
function hideBanner() { $('#banner').hidden = true; }

function showApp() {
  $('#login').hidden = true;
  $('#app').hidden = false;
}

function openNowMore() {
  const p = currentPlayer();
  const body = el('div', {});
  const add = (ic, text, fn, disabled) => body.append(el('button', { class: 'sheet-item', disabled, onclick: fn }, icon(ic), el('span', { class: 'grow' }, text)));
  add('speaker', 'Wiedergabegerät wählen / gruppieren', openDevices);
  add('queue', 'Warteschlange', openQueue, !p);
  add('stop', 'Wiedergabe beenden', () => { closeSheet(); svc('media_stop'); }, !p || !supports(p, F.STOP));
  openSheet(p?.attributes?.media_title || 'Wiedergabe', body, 'actions');
}

function openSettings() {
  const entryInput = el('input', { type: 'text', value: S.settings.configEntryId || '', placeholder: S.configEntryId ? `automatisch: ${S.configEntryId}` : 'z. B. 01ABC…', spellcheck: 'false' });
  const nameInput = el('input', { type: 'text', value: S.settings.localName || defaultDeviceName(), maxlength: '40' });
  const hostInput = el('input', { type: 'text', value: S.settings.maHost || '', placeholder: [...S.maHosts][0] ? `automatisch: ${[...S.maHosts][0]}` : 'z. B. 192.168.1.20', spellcheck: 'false' });
  const showAll = el('input', { type: 'checkbox' });
  showAll.checked = !!S.settings.showUnavailable;
  const localDefault = el('input', { type: 'checkbox' });
  localDefault.checked = S.settings.localDefault !== false;
  const localStatus = local.state === 'connected' ? `verbunden (${local.route})`
    : local.state === 'connecting' ? 'verbindet …'
      : local.state === 'error' ? 'Fehler' : 'aus';
  const body = el('div', { class: 'settings' },
    el('div', { class: 'kv' }, el('span', {}, 'Home Assistant'), el('span', {}, S.auth?.hassUrl || '–')),
    el('div', { class: 'kv' }, el('span', {}, 'Version'), el('span', {}, S.conn?.haVersion || '–')),
    el('div', { class: 'kv' }, el('span', {}, 'Anmeldung'), el('span', {}, S.auth?.type === 'token' ? 'Zugriffstoken' : 'Home-Assistant-Konto')),
    el('div', { class: 'kv' }, el('span', {}, 'Music-Assistant-Player'), el('span', {}, String(S.players.length))),
    el('div', { class: 'kv' }, el('span', {}, 'Dieses Gerät als Lautsprecher'), el('span', {}, localStatus)),
    el('div', { class: 'kv' }, el('span', {}, 'Empfehlungen und volle Warteschlange'),
      el('span', {}, ma.ready ? `verbunden (Music Assistant ${ma.serverVersion})` : (ma.error || (ingress.possible ? 'nicht verbunden' : 'nur wenn die App aus Home Assistant geöffnet ist')))),
    el('label', {}, 'Name dieses Geräts (so erscheint es in Music Assistant und Home Assistant)'),
    nameInput,
    el('label', {}, 'Adresse von Music Assistant (nur falls „Dieses Gerät“ keine Verbindung findet)'),
    hostInput,
    el('label', {}, 'Music-Assistant-Integration (Config-Entry-ID, nur falls nicht automatisch erkannt)'),
    entryInput,
    el('label', { class: 'check' }, localDefault, 'Beim Start immer dieses Gerät als Wiedergabegerät wählen'),
    el('label', { class: 'check' }, showAll, 'Nicht erreichbare Player anzeigen'),
    el('button', {
      class: 'btn primary wide',
      onclick: () => {
        const newName = nameInput.value.trim() || defaultDeviceName();
        const newHost = hostInput.value.trim().replace(/^https?:\/\//, '').replace(/[:/].*$/, '') || undefined;
        const localChanged = newName !== (S.settings.localName || defaultDeviceName()) || newHost !== S.settings.maHost;
        S.settings.localName = newName;
        S.settings.maHost = newHost;
        S.settings.configEntryId = entryInput.value.trim() || undefined;
        S.settings.showUnavailable = showAll.checked;
        const turnOn = localDefault.checked && S.settings.localDefault === false;
        S.settings.localDefault = localDefault.checked;
        saveSettings();
        if (S.settings.configEntryId) S.configEntryId = S.settings.configEntryId;
        closeSheet();
        toast('Gespeichert');
        S.lib.items = [];
        if (S.tab === 'library') loadLibrary(true);
        if (!S.settings.configEntryId && S.conn) findConfigEntry(S.conn).then((id) => { S.configEntryId = id; });
        if (turnOn && !local.active) startLocal('select');
        else if (localChanged && S.settings.localEnabled) startLocal(false);
      },
    }, 'Speichern'),
    el('button', {
      class: 'btn danger wide',
      onclick: async () => {
        closeSheet();
        const a = S.auth;
        S.auth = null;
        local.stop();
        if (S.conn) { S.conn.close(); S.conn = null; }
        await logout(a);
        S.home.loaded = false;
        S.radio.loaded = false;
        ma.close();
        ingress.reset();
        S.maGenres = null;
        showLogin();
      },
    }, icon('logout', 'small'), 'Abmelden'),
    el('p', { class: 'muted small' }, `Musik ${APP_VERSION}`),
  );
  openSheet('Einstellungen', body, 'settings');
}

// ---------- Ereignisse ----------
function bindUI() {
  fillIcons();
  $('#hassUrl').addEventListener('input', updateMixedWarning);
  $('#loginBtn').addEventListener('click', () => {
    const u = readLoginUrl();
    if (u) startLogin(u);
  });
  $('#hassUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#loginBtn').click(); });
  $('#tokenBtn').addEventListener('click', () => {
    const u = readLoginUrl();
    const token = $('#token').value.trim();
    if (!u) return;
    if (!token) { showLogin('Bitte ein Zugriffstoken einfügen.'); return; }
    S.auth = { type: 'token', hassUrl: u, access_token: token };
    saveAuth(S.auth);
    $('#token').value = '';
    $('#loginError').hidden = true;
    S.freshLogin = true;
    connect();
  });

  $('#deviceBtn').addEventListener('click', openDevices);
  $('#miniDevice').addEventListener('click', openDevices);
  $('#nowDeviceBtn').addEventListener('click', openDevices);
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#sheetBackdrop').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#sheet').hidden) closeSheet();
    else if (!$('#now').hidden) closeNow();
  });

  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));
  $('#backBtn').addEventListener('click', goBack);

  $('#miniOpen').addEventListener('click', openNow);
  $('#nowClose').addEventListener('click', closeNow);
  $('#nowMore').addEventListener('click', openNowMore);
  $('#queueBtn').addEventListener('click', openQueue);
  $('#autoplayBtn').addEventListener('click', toggleAutoplay);

  $('#playBtn').addEventListener('click', togglePlay);
  $('#miniPlay').addEventListener('click', togglePlay);
  $('#prevBtn').addEventListener('click', () => svc('media_previous_track'));
  $('#nextBtn').addEventListener('click', () => svc('media_next_track'));
  $('#miniNext').addEventListener('click', () => svc('media_next_track'));
  $('#miniPrev').addEventListener('click', () => svc('media_previous_track'));
  $('#miniShuffle').addEventListener('click', () => $('#shuffleBtn').click());
  $('#miniRepeat').addEventListener('click', () => $('#repeatBtn').click());
  $('#miniQueue').addEventListener('click', openQueue);

  // Seitenleiste (großer Bildschirm)
  $('#sideBrowse').addEventListener('click', () => {
    $('#searchInput').value = ''; $('#sideSearch').value = '';
    setTab('search'); runSearch();
  });
  const sideSearch = debounce(() => {
    $('#searchInput').value = $('#sideSearch').value;
    if (S.tab !== 'search' || S.stack.length) setTab('search', { keepFocus: true });
    runSearch();
  }, 350);
  $('#sideSearch').addEventListener('input', sideSearch);
  // Playlists in der Seitenleiste ein- und ausklappen (wird gemerkt)
  const applyPlaylistsCollapsed = () => {
    const collapsed = !!S.settings.playlistsCollapsed;
    $('#sidePlaylistsWrap').hidden = collapsed;
    $('#sidePlaylistsToggle').setAttribute('aria-expanded', String(!collapsed));
  };
  applyPlaylistsCollapsed();
  $('#sidePlaylistsToggle').addEventListener('click', () => {
    S.settings.playlistsCollapsed = !S.settings.playlistsCollapsed;
    saveSettings();
    applyPlaylistsCollapsed();
  });
  document.querySelectorAll('.side-item[data-lib]').forEach((b) => b.addEventListener('click', () => showInLibrary(b.dataset.lib, b.dataset.order || 'name')));
  $('#shuffleBtn').addEventListener('click', () => svc('shuffle_set', { shuffle: !currentPlayer()?.attributes?.shuffle }));
  $('#repeatBtn').addEventListener('click', () => {
    const next = { off: 'all', all: 'one', one: 'off' }[currentPlayer()?.attributes?.repeat || 'off'] || 'off';
    svc('repeat_set', { repeat: next });
  });
  $('#muteBtn').addEventListener('click', () => svc('volume_mute', { is_volume_muted: !currentPlayer()?.attributes?.is_volume_muted }));
  $('#powerBtn').addEventListener('click', () => svc(currentPlayer()?.state === 'off' ? 'turn_on' : 'turn_off'));

  const vol = $('#volume');
  let volTimer = null;
  const sendVol = () => svc('volume_set', { volume_level: Number(vol.value) / 100 });
  vol.addEventListener('input', () => {
    S.draggingVolume = true;
    $('#volVal').textContent = vol.value;
    if (!volTimer) volTimer = setTimeout(() => { volTimer = null; sendVol(); }, 250);
  });
  vol.addEventListener('change', () => {
    clearTimeout(volTimer); volTimer = null;
    sendVol();
    setTimeout(() => { S.draggingVolume = false; }, 800);
  });
  // zweiter Lautstärkeregler in der Kopfleiste: bedient denselben Regler
  const mini = $('#miniVolume');
  for (const type of ['input', 'change']) {
    mini.addEventListener(type, () => { vol.value = mini.value; vol.dispatchEvent(new Event(type)); });
  }

  $('#progressBar').addEventListener('click', seekFromEvent);
  $('#progressBar').addEventListener('keydown', (e) => {
    const p = currentPlayer();
    const pos = currentPosition(p);
    if (pos == null || !supports(p, F.SEEK)) return;
    if (e.key === 'ArrowRight') svc('media_seek', { seek_position: Math.round(pos + 10) });
    if (e.key === 'ArrowLeft') svc('media_seek', { seek_position: Math.max(0, Math.round(pos - 10)) });
  });

  const filter = debounce(() => { S.lib.filter = $('#libFilter').value.trim(); loadLibrary(true); }, 400);
  $('#libFilter').addEventListener('input', filter);
  $('#libOrder').addEventListener('change', (e) => { S.lib.order = e.target.value; loadLibrary(true); });
  $('#libFav').addEventListener('click', (e) => {
    S.lib.fav = !S.lib.fav;
    e.currentTarget.setAttribute('aria-pressed', String(S.lib.fav));
    loadLibrary(true);
  });
  // Automatisch nachladen, wenn das Ende der Liste sichtbar wird
  new IntersectionObserver((entries) => {
    if (entries.some((x) => x.isIntersecting) && S.tab === 'library' && !S.stack.length && S.lib.items.length) loadLibrary();
  }, { rootMargin: '400px' }).observe($('#libMore'));

  $('#searchInput').addEventListener('input', debounce(runSearch, 450));
  $('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { runSearch(); e.target.blur(); } });

  setInterval(() => { if (currentPlayer()?.state === 'playing') renderProgress(); }, 1000);
}

// ---------- Start ----------
/**
 * Browser (vor allem die App auf dem Home-Bildschirm) halten die Startdatei oft lange im
 * Zwischenspeicher. Deshalb fragt die App bei jedem Start ohne Zwischenspeicher nach, welche
 * Version in Home Assistant liegt, und lädt sich bei Bedarf über eine neue Adresse frisch.
 */
async function reloadIfOutdated() {
  const q = new URLSearchParams(location.search);
  if (q.has('code')) return false; // Rückkehr von der Anmeldung nicht unterbrechen
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return false;
    const { version } = await r.json();
    if (!version || version === APP_VERSION || q.get('v') === version) return false;
    location.replace(location.pathname + '?v=' + encodeURIComponent(version));
    return true;
  } catch {
    return false;
  }
}

async function init() {
  if (await reloadIfOutdated()) return;
  bindUI();
  renderLibTypes();
  renderSearchTypes();
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  try {
    S.auth = await finishLoginFromUrl();
    if (S.auth) S.freshLogin = true;
  } catch (e) {
    showLogin(e.message);
    return;
  }
  S.auth = S.auth || loadAuth();
  if (!S.auth) { showLogin(); return; }
  connect();
}

init();
