// Keeps two sessions in step.
//
// The host is the referee: only the host's session accepts moves. After every change
// the host sends the complete situation (settings and list of moves), and the guest
// replays it. The host also repeats it as its sign of life, so a lost, repeated or
// late message cannot do any damage.

import { REASON, validateMove } from '../game/gameLogic.js';
import { ONLINE_MODE, ROLE, SESSION_REASON } from '../game/gameSession.js';
import { PLAYER_ONE, PLAYER_TWO } from '../game/players.js';
import { combinePlayers, parseMessage, PROTOCOL_VERSION } from './protocol.js';
import { createRoomCode, parseRoomCode } from './roomCode.js';

export const MATCH_EVENT = Object.freeze({
  INVALID_CODE: 'INVALID_CODE',
  CODE_TAKEN: 'CODE_TAKEN',
  ROOM_FULL: 'ROOM_FULL',
  OTHER_VERSION: 'OTHER_VERSION',
  CONNECTION_FAILED: 'CONNECTION_FAILED',
  OPPONENT_JOINED: 'OPPONENT_JOINED',
  OPPONENT_LEFT: 'OPPONENT_LEFT',
  HOST_LEFT: 'HOST_LEFT',
  OUT_OF_STEP: 'OUT_OF_STEP',
  LATE_MOVE: 'LATE_MOVE',
});

const ACCEPTED = Object.freeze({ ok: true });
const reject = (reason) => ({ ok: false, reason });
const createToken = () => crypto.getRandomValues(new Uint32Array(4)).join('-');

export class OnlineMatch {
  #session;
  #createTransport;
  #rules;
  #timing;
  #seatStorage; // remembers { code, token }, so a guest can reload the page
  #onEvent;

  #transport = null;
  #link = null; // connection to the other player
  #lastSign = 0; // when the other player was heard last
  #heartbeat = null;
  #deadline = null; // runs while connecting and while the other player is offline
  #retry = null;
  #guest = null; // host only: { token, player }
  #token = null; // guest only
  #lastSync = null; // the situation that was sent or applied last
  #pendingMove = null; // guest only: number of a move the host has not answered yet

  constructor({ session, createTransport, rules, timing, seatStorage, onEvent }) {
    this.#session = session;
    this.#createTransport = createTransport;
    this.#rules = rules;
    this.#timing = timing;
    this.#seatStorage = seatStorage;
    this.#onEvent = onEvent;
    session.subscribe(() => this.#sendSync());
  }

  // --- Called by the interface ---------------------------------------------

  createRoom(attempts = 3) {
    const code = createRoomCode();
    const result = this.#session.connectRoom({ role: ROLE.HOST, code });
    if (!result.ok) return result;

    this.#startDeadline(this.#timing.connect, MATCH_EVENT.CONNECTION_FAILED);
    this.#transport = this.#createTransport();
    this.#transport.host(code, {
      onReady: () => {
        clearTimeout(this.#deadline);
        this.#session.openRoom(code);
      },
      onLink: (link) => this.#receiveVisitor(link),
      onError: (reason) => {
        const tryAgain = reason === MATCH_EVENT.CODE_TAKEN && attempts > 1;
        this.#end(tryAgain ? null : reason);
        if (tryAgain) this.createRoom(attempts - 1);
      },
    });
    return ACCEPTED;
  }

  joinRoom(text) {
    const code = parseRoomCode(text);
    if (!code) return reject(MATCH_EVENT.INVALID_CODE);
    const result = this.#session.connectRoom({ role: ROLE.GUEST, code });
    if (!result.ok) return result;

    const seat = this.#seatStorage.read();
    this.#token = seat?.code === code ? seat.token : null;
    this.#startDeadline(this.#timing.connect, MATCH_EVENT.CONNECTION_FAILED);
    this.#callHost((reason) => this.#end(reason));
    return ACCEPTED;
  }

  // The code of the room this browser tab was a guest in, for example before a reload.
  getRememberedCode() {
    return this.#seatStorage.read()?.code ?? null;
  }

  playMove(row, column) {
    const { room, game } = this.#session.getView();
    if (room.role === ROLE.HOST) return this.#session.playMove(PLAYER_ONE, row, column);

    // The guest checks first, which gives an immediate answer. The host decides.
    const reason = game ? validateMove(game, { player: PLAYER_TWO, row, column }) : REASON.GAME_NOT_ACTIVE;
    if (reason) return reject(reason);
    if (!room.connected) return reject(SESSION_REASON.OPPONENT_OFFLINE);
    const number = game.moves.length;
    if (this.#pendingMove === number) return ACCEPTED; // double click: already sent
    this.#pendingMove = number;
    this.#link.send({ type: 'move', gameId: game.id, number, row, column });
    return ACCEPTED;
  }

  leave() {
    this.#sayGoodbye();
    this.#end(null);
  }

  // The page is being closed or reloaded. No "bye": a guest may come back.
  disconnect() {
    this.#link = null;
    this.#stopTimers();
    this.#transport?.close();
  }

  // --- Host ----------------------------------------------------------------

  // Anybody who knows the code can connect. The seat is given to the first one who
  // introduces himself or herself correctly, and kept for that person's token.
  #receiveVisitor(link) {
    link.listen({
      onMessage: (data) => {
        const message = parseMessage(data, this.#rules);
        if (!message) return;
        if (message.type === 'hello') this.#seatVisitor(link, message);
        else if (link === this.#link) this.#receiveFromGuest(message);
      },
      onClose: () => this.#handleSilence(link),
    });
  }

  #seatVisitor(link, { version, token, player }) {
    const refuse = (reason) => link.send({ type: 'refuse', reason });
    if (version !== PROTOCOL_VERSION) return refuse(MATCH_EVENT.OTHER_VERSION);
    const isReturning = this.#guest !== null && token === this.#guest.token;
    if (this.#guest && !isReturning) return refuse(MATCH_EVENT.ROOM_FULL);

    const previousLink = this.#link;
    this.#useLink(link);
    this.#lastSync = null; // the visitor needs the full situation
    if (isReturning) {
      if (previousLink !== link) previousLink?.close();
      link.send({ type: 'welcome', token });
      this.#session.setConnected(true);
      this.#sendSync();
    } else {
      this.#guest = { token: createToken(), player };
      link.send({ type: 'welcome', token: this.#guest.token });
      this.#session.admitPlayer((gameplay) => combinePlayers(gameplay, player, this.#rules));
      this.#onEvent(MATCH_EVENT.OPPONENT_JOINED);
    }
    return undefined;
  }

  #receiveFromGuest(message) {
    this.#lastSign = Date.now();
    if (message.type === 'bye') this.#dismissGuest();
    if (message.type !== 'move') return;

    const { game } = this.#session.getView();
    const isCurrent = game?.id === message.gameId && game.moves.length === message.number;
    const result = isCurrent
      ? this.#session.playMove(PLAYER_TWO, message.row, message.column)
      : reject(MATCH_EVENT.LATE_MOVE);
    if (!result.ok) {
      this.#link.send({ type: 'moveRefused', reason: result.reason });
      this.#lastSync = null;
      this.#sendSync();
    }
  }

  #sendSync() {
    const { room, game } = this.#session.getView();
    if (room?.role !== ROLE.HOST || !room.config || !this.#link) return;
    const message = {
      type: 'sync',
      config: { ...(game?.config ?? room.config), mode: ONLINE_MODE },
      game: game && { id: game.id, moves: game.moves },
    };
    const text = JSON.stringify(message);
    if (text === this.#lastSync) return;
    this.#lastSync = text;
    this.#link.send(message);
  }

  #dismissGuest() {
    this.#dropLink();
    this.#guest = null;
    this.#session.awaitPlayer();
    this.#onEvent(MATCH_EVENT.OPPONENT_LEFT);
  }

  // --- Guest ---------------------------------------------------------------

  #callHost(onError) {
    this.#transport?.close();
    this.#transport = this.#createTransport();
    this.#transport.join(this.#session.getView().room.code, {
      onError,
      onLink: (link) => {
        this.#useLink(link);
        link.listen({
          onMessage: (data) => {
            const message = parseMessage(data, this.#rules);
            if (message && link === this.#link) this.#receiveFromHost(message);
          },
          onClose: () => this.#handleSilence(link),
        });
        link.send({
          type: 'hello', version: PROTOCOL_VERSION, token: this.#token, player: this.#introduce(),
        });
      },
    });
  }

  // The guest plays as Player 2, so the untouched name "Player 1" would be misleading.
  #introduce() {
    const { gameplay, defaults } = this.#session.getView();
    const [player] = gameplay.players;
    const [first, second] = defaults.gameplay.players;
    return { ...player, name: player.name === first.name ? second.name : player.name };
  }

  #receiveFromHost(message) {
    this.#lastSign = Date.now();
    switch (message.type) {
      case 'welcome':
        this.#token = message.token;
        this.#seatStorage.write({ code: this.#session.getView().room.code, token: message.token });
        break;
      case 'refuse':
        this.#end(Object.hasOwn(MATCH_EVENT, message.reason) ? message.reason : MATCH_EVENT.CONNECTION_FAILED);
        break;
      case 'sync':
        this.#takeOver(message);
        break;
      case 'moveRefused':
        this.#onEvent(MATCH_EVENT.LATE_MOVE);
        break;
      case 'bye':
        this.#end(MATCH_EVENT.HOST_LEFT);
        break;
      default:
    }
  }

  #takeOver(situation) {
    this.#pendingMove = null; // answered, or lost on the way and to be repeated
    const text = JSON.stringify(situation);
    if (text === this.#lastSync && this.#session.getView().room.connected) return;
    this.#lastSync = text;
    if (!this.#session.applyRemote(situation).ok) {
      this.#sayGoodbye();
      this.#end(MATCH_EVENT.OUT_OF_STEP);
    }
  }

  // --- Both ----------------------------------------------------------------

  #stopTimers() {
    clearInterval(this.#heartbeat);
    clearTimeout(this.#deadline);
    clearTimeout(this.#retry);
  }

  #useLink(link) {
    this.#stopTimers();
    this.#link = link;
    this.#lastSign = Date.now();
    this.#heartbeat = setInterval(() => {
      if (this.#guest) {
        this.#lastSync = null;
        this.#sendSync();
      } else {
        link.send({ type: 'ping' });
      }
      if (Date.now() - this.#lastSign > this.#timing.silence) this.#handleSilence(link);
    }, this.#timing.heartbeat);
  }

  #dropLink() {
    this.#stopTimers();
    const link = this.#link;
    this.#link = null;
    link?.close();
  }

  // The connection broke. The game is paused and the seat is kept for a while.
  #handleSilence(link) {
    if (link !== this.#link) return; // an old connection that was replaced already
    this.#dropLink();
    const { room } = this.#session.getView();
    if (!room) return;
    this.#session.setConnected(false);
    if (room.role === ROLE.HOST) {
      this.#deadline = setTimeout(() => this.#dismissGuest(), this.#timing.grace);
    } else {
      this.#startDeadline(this.#timing.grace, MATCH_EVENT.HOST_LEFT);
      this.#scheduleRetry();
    }
  }

  #scheduleRetry() {
    clearTimeout(this.#retry);
    this.#retry = setTimeout(() => {
      this.#callHost(() => this.#scheduleRetry());
      // An attempt can also hang without an error.
      this.#retry = setTimeout(() => this.#scheduleRetry(), this.#timing.connect);
    }, this.#timing.retry);
  }

  // Sends "bye" and gives it a moment to leave before the connection closes.
  #sayGoodbye() {
    const transport = this.#transport;
    this.#link?.send({ type: 'bye' });
    this.#transport = null;
    setTimeout(() => transport?.close(), this.#timing.heartbeat / 10);
  }

  #startDeadline(duration, reason) {
    clearTimeout(this.#deadline);
    this.#deadline = setTimeout(() => this.#end(reason), duration);
  }

  #end(reason) {
    this.#stopTimers();
    this.#link = null;
    this.#transport?.close(); // closes the link as well
    this.#transport = null;
    this.#guest = null;
    this.#token = null;
    this.#lastSync = null;
    this.#pendingMove = null;
    this.#seatStorage.write(null);
    this.#session.leaveRoom();
    if (reason) this.#onEvent(reason);
  }
}
