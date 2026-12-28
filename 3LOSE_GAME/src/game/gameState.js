// The authoritative state of one game. It is read-only; gameLogic.js creates the
// next state from the previous one.

import { deepFreeze } from '../Data/freeze.js';
import { createBoard } from './board.js';

export const STATUS = Object.freeze({
  ACTIVE: 'active',
  LOST: 'lost',
  DRAW: 'draw',
});

export function createGameState({ id, config }) {
  return deepFreeze({
    id,
    // An independent copy: later changes to the settings cannot reach this game.
    config: structuredClone(config),
    board: createBoard(config.rows, config.columns),
    currentPlayer: config.startingPlayer,
    status: STATUS.ACTIVE,
    loser: null,
    winner: null,
    losingCells: [],
    moves: [],
  });
}
