// The playing field. A board is read-only: placing a symbol returns a new board.
// Each cell holds null (empty) or the index of the player who owns it (0 or 1).

export function createBoard(rows, columns) {
  return Object.freeze({
    rows,
    columns,
    cells: Object.freeze(new Array(rows * columns).fill(null)),
  });
}

export function isInside(board, row, column) {
  return Number.isInteger(row) && Number.isInteger(column)
    && row >= 0 && row < board.rows && column >= 0 && column < board.columns;
}

export function getCell(board, row, column) {
  return board.cells[row * board.columns + column];
}

export function placeSymbol(board, row, column, player) {
  const cells = [...board.cells];
  cells[row * board.columns + column] = player;
  return Object.freeze({ ...board, cells: Object.freeze(cells) });
}

export function getEmptyCells(board) {
  return board.cells.flatMap((owner, index) => (owner === null
    ? [{ row: Math.floor(index / board.columns), column: index % board.columns }]
    : []));
}

export function isFull(board) {
  return !board.cells.includes(null);
}
