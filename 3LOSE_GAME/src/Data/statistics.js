// Counts completed games per game mode, seen from one player's side.
//
// The session may report a finished game several times (for example when the
// settings are opened on the result screen). The game ID makes sure that each
// game counts once, even after a reload or in a second browser tab.

import { STATUS } from '../game/gameState.js';

const REMEMBERED_IDS = 50;
const toCount = (value) => (Number.isInteger(value) && value > 0 ? value : 0);

export class Statistics {
  #storage;

  constructor({ storage }) {
    this.#storage = storage;
  }

  #read() {
    const stored = this.#storage.read();
    return {
      modes: stored?.modes ?? {},
      recordedIds: Array.isArray(stored?.recordedIds) ? stored.recordedIds : [],
    };
  }

  // `ownPlayer` is the player whose wins and losses are counted.
  // Returns false if the game is not over or was counted before.
  record(game, ownPlayer = 0) {
    if (game.status === STATUS.ACTIVE) return false;
    const { modes, recordedIds } = this.#read();
    if (recordedIds.includes(game.id)) return false;

    let result = 'drawn';
    if (game.status === STATUS.LOST) result = game.winner === ownPlayer ? 'won' : 'lost';

    const { mode } = game.config;
    const { won, lost, drawn } = this.get(mode);
    const counts = { won, lost, drawn };
    counts[result] += 1;
    this.#storage.write({
      modes: { ...modes, [mode]: counts },
      recordedIds: [...recordedIds, game.id].slice(-REMEMBERED_IDS),
    });
    return true;
  }

  get(mode) {
    const counts = this.#read().modes[mode];
    const [won, lost, drawn] = [counts?.won, counts?.lost, counts?.drawn].map(toCount);
    const played = won + lost + drawn;
    return { played, won, lost, drawn, winRate: played === 0 ? null : (won / played) * 100 };
  }

  // The IDs are kept, so a result still on screen is not counted again.
  reset() {
    this.#storage.write({ modes: {}, recordedIds: this.#read().recordedIds });
  }
}
