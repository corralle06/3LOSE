// The state machine of the application, see documentation/uml/version-3/state.puml
// and state-online.puml.
//
// The session owns the current game and guards the settings. The interface can only
// ask for a transition; a request that does not fit the current phase is rejected.
// It knows that a room exists and who is the host, but nothing about networks.

import { applyMove, REASON } from './gameLogic.js';
import { createGameState, STATUS } from './gameState.js';
import { PLAYER_ONE, PLAYER_TWO } from './players.js';

export const PHASE = Object.freeze({
  INITIALISING: 'INITIALISING',
  MENU: 'MENU',
  CONFIGURING: 'CONFIGURING',
  CONNECTING: 'CONNECTING',
  WAITING: 'WAITING',
  PREPARING: 'PREPARING',
  PLAYING: 'PLAYING',
  FINISHED: 'FINISHED',
});

export const SESSION_REASON = Object.freeze({
  NOT_AVAILABLE: 'NOT_AVAILABLE',
  CONFIG_LOCKED: 'CONFIG_LOCKED',
  CONFIG_INVALID: 'CONFIG_INVALID',
  HOST_ONLY: 'HOST_ONLY',
  OPPONENT_OFFLINE: 'OPPONENT_OFFLINE',
  HISTORY_INVALID: 'HISTORY_INVALID',
});

export const ROLE = Object.freeze({ HOST: 'host', GUEST: 'guest' });
export const ONLINE_MODE = 'online';

const { MENU, CONFIGURING, CONNECTING, WAITING, PREPARING, PLAYING, FINISHED } = PHASE;
const ACCEPTED = Object.freeze({ ok: true });
const reject = (reason, details = {}) => ({ ok: false, reason, ...details });

export class GameSession {
  #settings;
  #createId;
  #phase = PHASE.INITIALISING;
  #returnPhase = null;
  #game = null;
  #room = null; // { role, code, connected, getConfig } while in an online room
  #listeners = new Set();

  constructor({ settings, createId = () => crypto.getRandomValues(new Uint32Array(4)).join('-') }) {
    this.#settings = settings;
    this.#createId = createId;
  }

  // A read-only description of the current situation for the interface.
  getView() {
    const { gameplay, preferences, defaults } = this.#settings;
    return {
      phase: this.#phase,
      returnPhase: this.#returnPhase,
      game: this.#game,
      gameplay,
      preferences,
      defaults,
      room: this.#room && {
        role: this.#room.role,
        seat: this.#room.role === ROLE.HOST ? PLAYER_ONE : PLAYER_TWO,
        code: this.#room.code,
        connected: this.#room.connected,
        config: this.#room.getConfig?.(gameplay) ?? null,
      },
    };
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  initialise() {
    return this.#transition([PHASE.INITIALISING], MENU, () => this.#settings.load());
  }

  // --- Configuration -------------------------------------------------------

  openConfiguration() {
    const locked = this.#getConfigurationLock();
    if (locked) return locked;
    return this.#transition([MENU, WAITING, PREPARING, FINISHED], CONFIGURING, () => {
      this.#returnPhase = this.#phase;
    });
  }

  saveConfiguration(candidate) {
    const locked = this.#getConfigurationLock();
    if (locked) return locked;
    if (this.#phase !== CONFIGURING) return reject(SESSION_REASON.NOT_AVAILABLE);
    if (this.#room && candidate.gameplay && candidate.gameplay.mode !== ONLINE_MODE) {
      return reject(SESSION_REASON.CONFIG_INVALID, {
        errors: [{ field: 'mode', code: 'MODE_IN_ROOM', params: {} }],
      });
    }
    const { ok, errors } = this.#settings.save(candidate);
    return ok ? this.#leaveConfiguration() : reject(SESSION_REASON.CONFIG_INVALID, { errors });
  }

  // Language and theme do not influence the rules, so no phase locks them. Only
  // the preferences are passed on: gameplay settings cannot slip through here.
  savePreferences(preferences) {
    return this.#saveAndNotify({ preferences });
  }

  selectMode(mode) {
    if (this.#phase !== MENU) return reject(SESSION_REASON.NOT_AVAILABLE);
    return this.#saveAndNotify({ gameplay: { ...this.#settings.gameplay, mode } });
  }

  cancelConfiguration() {
    return this.#leaveConfiguration();
  }

  #getConfigurationLock() {
    if (this.#phase === PLAYING) return reject(SESSION_REASON.CONFIG_LOCKED);
    if (this.#room?.role === ROLE.GUEST) return reject(SESSION_REASON.HOST_ONLY);
    return null;
  }

  #saveAndNotify(part) {
    const { ok, errors } = this.#settings.save(part);
    if (!ok) return reject(SESSION_REASON.CONFIG_INVALID, { errors });
    this.#notify();
    return ACCEPTED;
  }

  #leaveConfiguration() {
    return this.#transition([CONFIGURING], this.#returnPhase, () => {
      this.#returnPhase = null;
    });
  }

  // --- Game ----------------------------------------------------------------

  prepareGame() {
    if (this.#settings.gameplay.mode === ONLINE_MODE) return reject(SESSION_REASON.NOT_AVAILABLE);
    return this.#transition([MENU], PREPARING);
  }

  startGame() {
    if (this.#room?.role === ROLE.GUEST) return reject(SESSION_REASON.HOST_ONLY);
    if (this.#room && !this.#room.connected) return reject(SESSION_REASON.OPPONENT_OFFLINE);
    return this.#transition([PREPARING], PLAYING, () => {
      const { gameplay } = this.#settings;
      const config = this.#room ? this.#room.getConfig(gameplay) : gameplay;
      this.#game = createGameState({ id: this.#createId(), config });
    });
  }

  playMove(player, row, column) {
    if (this.#phase !== PLAYING) return reject(REASON.GAME_NOT_ACTIVE);
    if (this.#room?.role === ROLE.GUEST) return reject(SESSION_REASON.HOST_ONLY);
    if (this.#room && !this.#room.connected) return reject(SESSION_REASON.OPPONENT_OFFLINE);
    const result = applyMove(this.#game, { player, row, column });
    if (!result.ok) return result;

    this.#game = result.state;
    if (this.#game.status !== STATUS.ACTIVE) this.#phase = FINISHED;
    this.#notify();
    return ACCEPTED;
  }

  // In a room the host may start a new round after a game, but not escape from a
  // running one. Leaving a running online game is only possible with leaveRoom().
  restartGame() {
    if (this.#room?.role === ROLE.GUEST) return reject(SESSION_REASON.HOST_ONLY);
    const allowed = this.#room ? [FINISHED] : [PLAYING, FINISHED];
    return this.#transition(allowed, PREPARING, () => this.#discardGame());
  }

  abandonGame() {
    if (this.#room) return reject(SESSION_REASON.NOT_AVAILABLE);
    return this.#transition([PLAYING], MENU, () => this.#discardGame());
  }

  returnToMenu() {
    if (this.#room) return reject(SESSION_REASON.NOT_AVAILABLE);
    return this.#transition([PREPARING, FINISHED], MENU, () => this.#discardGame());
  }

  #discardGame() {
    this.#game = null;
  }

  // --- Online room ---------------------------------------------------------

  connectRoom({ role, code }) {
    if (this.#settings.gameplay.mode !== ONLINE_MODE) return reject(SESSION_REASON.NOT_AVAILABLE);
    return this.#transition([MENU], CONNECTING, () => {
      this.#room = { role, code, connected: false, getConfig: null };
    });
  }

  // Host: the room can be found under `code` now.
  openRoom(code) {
    if (this.#room?.role !== ROLE.HOST) return reject(SESSION_REASON.NOT_AVAILABLE);
    return this.#transition([CONNECTING], WAITING, () => {
      this.#room.code = code;
    });
  }

  // Host: a guest joined. `getConfig` combines the host's settings with the guest.
  // Settings may be open at this moment, so the phase behind them can change.
  admitPlayer(getConfig) {
    if (this.#room?.role !== ROLE.HOST || this.#getScreenPhase() !== WAITING) {
      return reject(SESSION_REASON.NOT_AVAILABLE);
    }
    Object.assign(this.#room, { connected: true, getConfig });
    return this.#moveScreenTo(PREPARING);
  }

  // Host: the guest is gone for good. The room stays open for another player.
  awaitPlayer() {
    if (this.#room?.role !== ROLE.HOST || ![PREPARING, PLAYING, FINISHED].includes(this.#getScreenPhase())) {
      return reject(SESSION_REASON.NOT_AVAILABLE);
    }
    Object.assign(this.#room, { connected: false, getConfig: null });
    this.#discardGame();
    return this.#moveScreenTo(WAITING);
  }

  // While the other player is offline the game is paused.
  setConnected(connected) {
    if (!this.#room) return reject(SESSION_REASON.NOT_AVAILABLE);
    if (this.#room.connected !== connected) {
      this.#room.connected = connected;
      this.#notify();
    }
    return ACCEPTED;
  }

  // Guest: takes over the situation of the host. The moves are replayed with the
  // rules of this browser, so both sides necessarily reach the same result.
  // Receiving the same situation twice changes nothing.
  applyRemote({ config, game }) {
    if (this.#room?.role !== ROLE.GUEST) return reject(SESSION_REASON.NOT_AVAILABLE);
    let replayed = null;
    if (game) {
      const isSameGame = this.#game?.id === game.id;
      if (isSameGame && !this.#isContinuation(game.moves)) return reject(SESSION_REASON.HISTORY_INVALID);
      replayed = isSameGame ? this.#game : createGameState({ id: game.id, config });
      for (const move of game.moves.slice(replayed.moves.length)) {
        const result = applyMove(replayed, move);
        if (!result.ok) return reject(SESSION_REASON.HISTORY_INVALID);
        replayed = result.state;
      }
    }
    this.#game = replayed;
    this.#room.connected = true;
    this.#room.getConfig = () => config;
    if (!replayed) this.#phase = PREPARING;
    else this.#phase = replayed.status === STATUS.ACTIVE ? PLAYING : FINISHED;
    this.#notify();
    return ACCEPTED;
  }

  // Moves that were played already may not be changed or removed afterwards.
  #isContinuation(moves) {
    return this.#game.moves.every((move, index) => {
      const other = moves[index];
      return other && ['player', 'row', 'column'].every((key) => move[key] === other[key]);
    });
  }

  leaveRoom() {
    if (!this.#room) return reject(SESSION_REASON.NOT_AVAILABLE);
    this.#room = null;
    this.#discardGame();
    return this.#moveScreenTo(MENU);
  }

  // The settings lie on top of another screen. Events from the network concern
  // that screen, whether or not the settings are open.
  #getScreenPhase() {
    return this.#returnPhase ?? this.#phase;
  }

  #moveScreenTo(phase) {
    if (this.#phase === CONFIGURING) this.#returnPhase = phase;
    else this.#phase = phase;
    this.#notify();
    return ACCEPTED;
  }

  // --- Helpers -------------------------------------------------------------

  #transition(allowedPhases, target, effect = () => {}) {
    if (!allowedPhases.includes(this.#phase)) return reject(SESSION_REASON.NOT_AVAILABLE);
    effect();
    this.#phase = target;
    this.#notify();
    return ACCEPTED;
  }

  #notify() {
    const view = this.getView();
    this.#listeners.forEach((listener) => listener(view));
  }
}
