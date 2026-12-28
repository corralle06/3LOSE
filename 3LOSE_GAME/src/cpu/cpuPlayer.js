// The computer opponent's decision. A pure function: it reads a game and returns
// a cell. It uses the rules, but the rules do not know that a CPU exists.

import { getEmptyCells, placeSymbol } from '../game/board.js';
import { findLosingCells } from '../game/gameLogic.js';
import { opponentOf } from '../game/players.js';

const isSafe = (board, { row, column }, player, loseLength) => findLosingCells(
  placeSymbol(board, row, column, player), row, column, loseLength,
).length === 0;

const getSafeCells = (board, player, loseLength) => getEmptyCells(board)
  .filter((cell) => isSafe(board, cell, player, loseLength));

// 1. Consider only moves that do not lose at once, if there are any.
// 2. Among them, prefer the move that leaves the CPU many safe cells and the
//    opponent few. Whoever runs out of safe cells first has to lose.
// 3. Choose randomly between equally good moves, so games differ.
export function chooseMove({ board, config, currentPlayer }, random = Math.random) {
  const { loseLength } = config;
  const opponent = opponentOf(currentPlayer);
  const safeCells = getSafeCells(board, currentPlayer, loseLength);
  const candidates = safeCells.length > 0 ? safeCells : getEmptyCells(board);

  const rated = candidates.map((cell) => {
    const after = placeSymbol(board, cell.row, cell.column, currentPlayer);
    const score = getSafeCells(after, currentPlayer, loseLength).length
      - getSafeCells(after, opponent, loseLength).length;
    return { cell, score };
  });
  const best = Math.max(...rated.map(({ score }) => score));
  const choices = rated.filter(({ score }) => score === best);
  return choices[Math.floor(random() * choices.length)].cell;
}
