// Draws a board of any size and reports which cell was selected.
// It does not know the rules: it neither accepts nor rejects moves.

import { getCell } from '../game/board.js';
import { paintTile } from './colors.js';

const ARROWS = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
};

export function createBoardRenderer(container, onSelect) {
  let size = { rows: 0, columns: 0 };

  const cellAt = (row, column) => container.children[row * size.columns + column];

  // Only one cell is in the Tab order; the arrow keys move between cells.
  const setTabStop = (cell) => {
    container.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    cell.setAttribute('tabindex', '0');
  };

  const build = (rows, columns) => {
    size = { rows, columns };
    container.style.setProperty('--rows', rows);
    container.style.setProperty('--columns', columns);
    const cells = Array.from({ length: rows * columns }, (_, index) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.dataset.row = Math.floor(index / columns);
      cell.dataset.column = index % columns;
      cell.tabIndex = index === 0 ? 0 : -1;
      cell.append(document.createElement('span'));
      return cell;
    });
    container.replaceChildren(...cells);
  };

  const positionOf = (event) => {
    const cell = event.target.closest('button');
    return cell && { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
  };

  container.addEventListener('click', (event) => {
    const position = positionOf(event);
    if (!position) return;
    setTabStop(cellAt(position.row, position.column));
    onSelect(position.row, position.column);
  });

  container.addEventListener('keydown', (event) => {
    const step = ARROWS[event.key];
    const position = positionOf(event);
    if (!step || !position) return;
    event.preventDefault();
    const row = position.row + step[0];
    const column = position.column + step[1];
    if (row < 0 || row >= size.rows || column < 0 || column >= size.columns) return;
    setTabStop(cellAt(row, column));
    cellAt(row, column).focus();
  });

  return {
    render({ board, players, losingCells = [], latest = null, active, translate }) {
      if (board.rows !== size.rows || board.columns !== size.columns) build(board.rows, board.columns);
      container.classList.toggle('inactive', !active);
      container.setAttribute('aria-label', translate('board.label', { rows: board.rows, columns: board.columns }));

      const isSame = (position, row, column) => position?.row === row && position?.column === column;
      for (let row = 0; row < board.rows; row += 1) {
        for (let column = 0; column < board.columns; column += 1) {
          const cell = cellAt(row, column);
          const player = players[getCell(board, row, column)];
          const losing = losingCells.some((position) => isSame(position, row, column));
          cell.className = 'cell';
          cell.classList.toggle('taken', Boolean(player));
          cell.classList.toggle('losing', losing);
          cell.classList.toggle('latest', !losing && isSame(latest, row, column));
          cell.firstElementChild.textContent = player?.symbol ?? '';
          if (player) paintTile(cell, player.color);
          cell.setAttribute('aria-disabled', String(!active || Boolean(player)));
          cell.setAttribute('aria-label', translate(player ? 'board.taken' : 'board.empty', {
            row: row + 1, column: column + 1, name: player?.name,
          }));
        }
      }
    },
  };
}
