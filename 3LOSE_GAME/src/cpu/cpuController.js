// Lets the CPU take its turns. It uses the same public playMove() as a person, so
// the session validates its moves in exactly the same way.

import { CONTROLLER, controllerOf } from '../game/gameModes.js';
import { PHASE } from '../game/gameSession.js';

export function connectCpu({ session, chooseMove, delay }) {
  let timer = null;

  session.subscribe(({ phase, game }) => {
    // Every change cancels the planned move, for example when the game is abandoned.
    clearTimeout(timer);
    if (phase !== PHASE.PLAYING) return;
    const player = game.currentPlayer;
    if (controllerOf(game.config.mode, player) !== CONTROLLER.CPU) return;

    timer = setTimeout(() => {
      const { row, column } = chooseMove(game);
      session.playMove(player, row, column);
    }, delay);
  });
}
