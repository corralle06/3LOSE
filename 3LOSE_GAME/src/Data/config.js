// Central configuration: the single source of truth for defaults and limits.
// Change a value here and the interface, the validation and the game follow.

import { deepFreeze } from './freeze.js';

export const DEFAULT_SETTINGS = deepFreeze({
  // Settings that influence the rules or the identity of the players.
  gameplay: {
    mode: 'local',
    rows: 4,
    columns: 4,
    loseLength: 3, // consecutive symbols that lose the game
    startingPlayer: 0, // 0 = Player 1, 1 = Player 2
    players: [
      { name: 'Player 1', symbol: 'X', color: '#1f6feb' },
      { name: 'Player 2', symbol: 'O', color: '#e8590c' },
    ],
  },
  // Settings that only influence the presentation.
  preferences: {
    language: 'en',
    theme: 'light',
  },
});

export const RULES = deepFreeze({
  limits: {
    rows: { min: 2, max: 12 },
    columns: { min: 2, max: 12 },
    loseLength: { min: 2, max: 12 },
    nameLength: { min: 1, max: 20 },
  },
  supported: {
    modes: ['local', 'single', 'online'],
    languages: ['en', 'de'],
    themes: ['light', 'dark'],
  },
});

// The version number keeps the data of the three versions apart in the browser.
export const STORAGE_KEYS = Object.freeze({
  settings: '3-lose.v3.settings',
  statistics: '3-lose.v3.statistics',
  seat: '3-lose.v3.seat',
});

// Pause before a CPU move in milliseconds, so players can follow the game.
export const CPU_DELAY = 500;

// Online play. See documentation/networking-research.md for the reasons.
export const ONLINE = deepFreeze({
  // The library is loaded only when somebody creates or joins a room. The browser
  // refuses it if the file does not match the checksum.
  library: {
    url: 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js',
    integrity: 'sha256-dgTYwxvsTxNLDRXC2AsdCV6hivAFNU9DnxQpH817QWg=',
  },
  // Room codes are IDs on a shared public server, so they get a prefix.
  roomPrefix: '3-lose-v3-',
  // null uses the free PeerJS Cloud. For an own PeerServer enter, for example:
  // { host: 'peer.example.com', port: 443, path: '/3-lose', secure: true }
  server: null,
  // All times in milliseconds.
  timing: {
    connect: 15000, // give up connecting after this time
    heartbeat: 2000, // pause between signs of life
    silence: 8000, // without a sign of life the other player counts as offline
    retry: 3000, // pause between attempts to reconnect
    grace: 60000, // how long a disconnected player may come back
  },
});