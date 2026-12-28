// The rules of 3-LOSE as pure functions: no HTML, no storage, no hidden state.
// Every value they need, such as the losing length, arrives through parameters.

import { deepFreeze } from '../Data/freeze.js';
import { getCell, isFull, isInside, placeSymbol } from './board.js';
import { STATUS } from './gameState.js';
import { opponentOf } from './players.js';

export const REASON = Object.freeze({
  GAME_NOT_ACTIVE: 'GAME_NOT_ACTIVE',
  NOT_YOUR_TURN: 'NOT_YOUR_TURN',
  CELL_OUT_OF_RANGE: 'CELL_OUT_OF_RANGE',
  CELL_OCCUPIED: 'CELL_OCCUPIED',
});

// Horizontal, vertical, and the two diagonals.
const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]];

// Returns the cells of every losing run through the given cell, or an empty list.
// A new run always contains the newest symbol, so checking that one cell is enough.
export function findLosingCells(board, row, column, loseLength) {
  const owner = getCell(board, row, column);
  if (owner === null) return [];

  const collect = (rowStep, columnStep) => {
    const cells = [];
    let r = row + rowStep;
    let c = column + columnStep;
    while (isInside(board, r, c) && getCell(board, r, c) === owner) {
      cells.push({ row: r, column: c });
      r += rowStep;
      c += columnStep;
    }
    return cells;
  };

  const neighbours = DIRECTIONS.flatMap(([rowStep, columnStep]) => {
    const run = [...collect(-rowStep, -columnStep), ...collect(rowStep, columnStep)];
    return run.length + 1 >= loseLength ? run : [];
  });
  return neighbours.length > 0 ? [{ row, column }, ...neighbours] : [];
}

// Returns the reason why a move is not allowed, or null if it is allowed.
export function validateMove(state, { player, row, column }) {
  if (state.status !== STATUS.ACTIVE) return REASON.GAME_NOT_ACTIVE;
  if (player !== state.currentPlayer) return REASON.NOT_YOUR_TURN;
  if (!isInside(state.board, row, column)) return REASON.CELL_OUT_OF_RANGE;
  if (getCell(state.board, row, column) !== null) return REASON.CELL_OCCUPIED;
  return null;
}

// Applies a move. A rejected move returns the reason and leaves `state` untouched.
export function applyMove(state, move) {
  const reason = validateMove(state, move);
  if (reason) return { ok: false, reason };

  const { player, row, column } = move;
  const board = placeSymbol(state.board, row, column, player);
  const losingCells = findLosingCells(board, row, column, state.config.loseLength);
  const next = { ...state, board, moves: [...state.moves, { player, row, column }] };

  // The loss is checked first: a losing move on the last empty cell is not a draw.
  if (losingCells.length > 0) {
    Object.assign(next, {
      status: STATUS.LOST, loser: player, winner: opponentOf(player), losingCells,
    });
  } else if (isFull(board)) {
    next.status = STATUS.DRAW;
  } else {
    next.currentPlayer = opponentOf(player);
  }
  return { ok: true, state: deepFreeze(next) };
}
