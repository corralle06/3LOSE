// Describes who controls Player 1 and Player 2 in each game mode.
export const CONTROLLER = Object.freeze({ HUMAN: 'human', CPU: 'cpu' });

const CONTROLLERS = Object.freeze({
  local: [CONTROLLER.HUMAN, CONTROLLER.HUMAN],
  single: [CONTROLLER.HUMAN, CONTROLLER.CPU],
  online: [CONTROLLER.HUMAN, CONTROLLER.HUMAN],
});

export const controllerOf = (mode, player) => CONTROLLERS[mode][player];
