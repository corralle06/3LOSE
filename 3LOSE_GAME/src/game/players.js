// Players are identified by their position: 0 is Player 1, 1 is Player 2.
export const PLAYER_ONE = 0;
export const PLAYER_TWO = 1;

export function opponentOf(player) {
  return player === PLAYER_ONE ? PLAYER_TWO : PLAYER_ONE;
}
