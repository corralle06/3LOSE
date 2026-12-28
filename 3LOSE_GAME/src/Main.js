// Entry point: creates the parts of the application and connects them.

import { chooseMove } from './cpu/cpuPlayer.js';
import { connectCpu } from './cpu/cpuController.js';
import { CPU_DELAY, DEFAULT_SETTINGS, ONLINE, RULES, STORAGE_KEYS } from './Data/config.js';
import { SettingsStore } from './Data/settings.js';
import { Statistics } from './Data/statistics.js';
import { createBrowserStorage } from './Data/storage.js';
import { GameSession } from './game/gameSession.js';
import { followInvitation } from './online/invitation.js';
import { OnlineMatch } from './online/onlineMatch.js';
import { createPeerTransport } from './online/peerTransport.js';
import { createInterface } from './ui/interface.js';

const settings = new SettingsStore({
  storage: createBrowserStorage(STORAGE_KEYS.settings),
  defaults: DEFAULT_SETTINGS,
  rules: RULES,
});
const statistics = new Statistics({ storage: createBrowserStorage(STORAGE_KEYS.statistics) });
const session = new GameSession({ settings });
const match = new OnlineMatch({
  session,
  createTransport: () => createPeerTransport(ONLINE),
  rules: RULES,
  timing: ONLINE.timing,
  // The seat belongs to this browser tab and is forgotten when the tab is closed.
  seatStorage: createBrowserStorage(STORAGE_KEYS.seat, () => window.sessionStorage),
  onEvent: (event) => gameInterface.showOnlineEvent(event),
});

const gameInterface = createInterface({ session, match, statistics, rules: RULES });
connectCpu({ session, chooseMove, delay: CPU_DELAY });
session.subscribe(({ game, room }) => {
  if (game) statistics.record(game, room?.seat);
});

session.initialise();

const readLink = () => followInvitation({
  session, match, hash: window.location.hash, showCode: gameInterface.showInvitation,
});
readLink();
window.addEventListener('hashchange', readLink);

window.addEventListener('pagehide', () => match.disconnect());
// A page restored from the back/forward cache has lost its connection.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});
