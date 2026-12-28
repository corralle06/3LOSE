// Shows the current view of the session and turns clicks into requests to it.

import { createTranslator, localiseName } from '../Data/language.js';
import { createBoard } from '../game/board.js';
import { CONTROLLER, controllerOf } from '../game/gameModes.js';
import { STATUS } from '../game/gameState.js';
import { ONLINE_MODE, PHASE, ROLE } from '../game/gameSession.js';
import { MATCH_EVENT } from '../online/onlineMatch.js';
import { createBoardRenderer } from './boardRenderer.js';
import { paintTile } from './colors.js';
import { createConfigurationMenu } from './configurationMenu.js';
import { createConfirmDialog } from './confirmDialog.js';
import { applyTexts, byId } from './dom.js';
import { createOnlinePanel } from './onlinePanel.js';
import { createStatisticsDialog } from './statisticsDialog.js';

const TOAST_DURATION = 4000;
const ABANDON = { title: 'confirm.abandonTitle', text: 'confirm.abandonText', yes: 'action.abandon' };
const LEAVE = { title: 'confirm.leaveTitle', text: 'confirm.leaveText', yes: 'room.leave' };

export function createInterface({ session, match, statistics, rules }) {
  let translate;
  let language = null;

  const showNotice = (text) => {
    byId('notice').textContent = text;
  };

  let toastTimer = null;
  const showToast = (text) => {
    byId('toast').textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { byId('toast').textContent = ''; }, TOAST_DURATION);
  };

  // The player a click on this device plays for: the one whose turn it is, unless
  // the CPU is on turn. Then it is the human player, and the session rejects it.
  const getClickingPlayer = (game) => {
    const { mode } = game.config;
    return [game.currentPlayer, 0, 1].find((player) => controllerOf(mode, player) === CONTROLLER.HUMAN);
  };

  const boardRenderer = createBoardRenderer(byId('board'), (row, column) => {
    const { game, room } = session.getView();
    // Online, every device plays only for its own seat.
    const result = room
      ? match.playMove(row, column)
      : session.playMove(game ? getClickingPlayer(game) : null, row, column);
    if (!result.ok) showNotice(translate(`reason.${result.reason}`));
  });

  const confirmDialog = createConfirmDialog();
  const statisticsDialog = createStatisticsDialog({ statistics });
  const onlinePanel = createOnlinePanel({ match, getTranslate: () => translate, showToast });
  const configurationMenu = createConfigurationMenu({
    session,
    rules,
    onSaved: (key) => showToast(translate(key)),
  });

  // Runs an action directly, or after confirmation if it would end a running game.
  const withConfirmation = (question, action) => {
    if (session.getView().phase !== PHASE.PLAYING) {
      action();
      return;
    }
    confirmDialog.ask({
      title: translate(question.title),
      text: translate(question.text),
      yes: translate(question.yes),
      no: translate('action.keepPlaying'),
    }, action);
  };

  byId('open-settings').addEventListener('click', () => configurationMenu.open());
  byId('open-statistics').addEventListener('click', () => statisticsDialog.open(translate, language));
  byId('play').addEventListener('click', () => session.prepareGame());
  byId('start').addEventListener('click', () => session.startGame());
  byId('restart').addEventListener('click', () => withConfirmation(ABANDON, () => session.restartGame()));
  byId('abandon').addEventListener('click', () => withConfirmation(ABANDON, () => session.abandonGame()));
  byId('leave-room').addEventListener('click', () => withConfirmation(LEAVE, () => match.leave()));
  byId('to-menu').addEventListener('click', () => session.returnToMenu());
  byId('mode-options').addEventListener('change', (event) => session.selectMode(event.target.value));

  byId('statistics-reset').addEventListener('click', () => confirmDialog.ask({
    title: translate('confirm.resetTitle'),
    text: translate('confirm.resetText'),
    yes: translate('action.resetStatistics'),
    no: translate('action.cancel'),
  }, () => {
    statistics.reset();
    statisticsDialog.open(translate, language);
    showToast(translate('statistics.resetDone'));
  }));

  // The two quick switches always offer the next available value.
  const nextValue = (values, current) => values[(values.indexOf(current) + 1) % values.length];
  const getNextPreferences = () => {
    const { preferences } = session.getView();
    return {
      language: nextValue(rules.supported.languages, preferences.language),
      theme: nextValue(rules.supported.themes, preferences.theme),
    };
  };
  ['language', 'theme'].forEach((name) => {
    byId(`switch-${name}`).addEventListener('click', () => session.savePreferences({
      ...session.getView().preferences, [name]: getNextPreferences()[name],
    }));
  });

  // --- Rendering -----------------------------------------------------------

  const renderPreferences = (preferences) => {
    document.documentElement.dataset.theme = preferences.theme;
    if (preferences.language !== language) {
      language = preferences.language;
      translate = createTranslator(language);
      document.documentElement.lang = language;
      applyTexts(translate);
      configurationMenu.setTranslator(translate);
      byId('options').setAttribute('aria-label', translate('app.navigation'));
    }
    const next = getNextPreferences();
    byId('switch-language').textContent = translate(`language.${next.language}`);
    byId('switch-language').lang = next.language;
    byId('switch-theme').textContent = translate(`theme.${next.theme}`);
  };

  const renderMenu = (gameplay) => {
    const params = { rows: gameplay.rows, columns: gameplay.columns, length: gameplay.loseLength };
    byId('tagline').textContent = translate('app.tagline', params);
    byId('intro').textContent = translate('app.intro', params);
    byId('play').hidden = gameplay.mode === ONLINE_MODE;
    const [player] = gameplay.players;
    document.querySelectorAll('.falling-row span').forEach((tile) => {
      tile.textContent = player.symbol;
      paintTile(tile, player.color);
    });
    document.querySelectorAll('[name="menu-mode"]').forEach((option) => {
      option.checked = option.value === gameplay.mode;
    });
  };

  const isCpu = (config, player) => controllerOf(config.mode, player) === CONTROLLER.CPU;

  const getDisplayName = (config, player) => {
    const name = localiseName(config.players[player].name, translate);
    return isCpu(config, player) ? translate('player.cpu', { name }) : name;
  };

  // `seat` is the player this device controls online, otherwise null.
  const describeStatus = (config, game, names, seat) => {
    const params = { rows: config.rows, columns: config.columns, length: config.loseLength };
    if (!game) return ['preparing', { ...params, name: names[config.startingPlayer] }];
    if (game.status === STATUS.LOST) {
      return ['lost', { ...params, loser: names[game.loser], winner: names[game.winner] }];
    }
    if (game.status === STATUS.DRAW) return ['draw', params];
    return [seat === game.currentPlayer ? 'yourTurn' : 'turn', { ...params, name: names[game.currentPlayer] }];
  };

  const describeBadge = (index, config, game, seat) => {
    if (!game) return index === config.startingPlayer ? 'starts' : null;
    if (game.status === STATUS.LOST) return index === game.winner ? 'winner' : 'loser';
    if (game.status === STATUS.DRAW) return 'draw';
    if (index !== game.currentPlayer) return null;
    if (isCpu(config, index)) return 'thinking';
    return seat === null || seat === index ? 'turn' : 'opponentTurn';
  };

  const renderPlayer = (index, { symbol, color }, name, badge) => {
    const card = byId(`player-${index}`);
    if (!card.hasChildNodes()) card.append(byId('player-template').content.cloneNode(true));
    const part = (key) => card.querySelector(`[data-part="${key}"]`);
    part('symbol').textContent = symbol;
    paintTile(part('symbol'), color);
    part('name').textContent = name;
    part('badge').textContent = badge ? translate(`badge.${badge}`) : '';
    const isHighlighted = ['starts', 'turn', 'opponentTurn', 'thinking', 'winner'].includes(badge);
    card.classList.toggle('highlight', isHighlighted);
  };

  const renderActions = (phase, room) => {
    const isGuest = room?.role === ROLE.GUEST;
    const isFinished = phase === PHASE.FINISHED;
    byId('start').hidden = phase !== PHASE.PREPARING || isGuest;
    byId('start').disabled = room !== null && !room.connected;
    byId('restart').hidden = room ? !isFinished || isGuest : phase === PHASE.PREPARING;
    byId('restart').textContent = translate(isFinished ? 'action.again' : 'action.restart');
    byId('restart').classList.toggle('primary', isFinished);
    byId('abandon').hidden = phase !== PHASE.PLAYING || room !== null;
    byId('to-menu').hidden = phase === PHASE.PLAYING || room !== null;
    byId('leave-room').hidden = room === null;
  };

  const renderGame = (phase, { gameplay, game, room }) => {
    // Before the start there is no game yet: preview it with the settings it will use.
    const config = game?.config ?? room?.config ?? gameplay;
    const seat = room ? room.seat : null;
    const names = config.players.map((_, index) => getDisplayName(config, index));
    const [status, params] = describeStatus(config, game, names, seat);
    byId('status-title').textContent = translate(`status.${status}`, params);
    byId('status-detail').textContent = translate(`status.${status}Detail`, params);
    config.players.forEach((player, index) => {
      const name = index === seat ? translate('player.you', { name: names[index] }) : names[index];
      renderPlayer(index, player, name, describeBadge(index, config, game, seat));
    });
    boardRenderer.render({
      board: game?.board ?? createBoard(config.rows, config.columns),
      players: config.players.map((player, index) => ({ ...player, name: names[index] })),
      losingCells: game?.losingCells,
      latest: game?.moves.at(-1),
      active: phase === PHASE.PLAYING && (room === null || room.connected),
      translate,
    });
    renderActions(phase, room);
  };

  // Buttons disappear when the phase changes. If one of them had the focus, move it
  // to the next sensible control, so keyboard users do not lose their place.
  let lastPhase = null;
  const repairFocus = (phase) => {
    if (lastPhase !== null && phase !== lastPhase && document.activeElement.offsetParent === null) {
      const candidates = {
        [PHASE.MENU]: [byId('play'), byId('create-room')],
        [PHASE.CONNECTING]: [byId('cancel-room')],
        [PHASE.WAITING]: [byId('copy-link')],
        [PHASE.PREPARING]: [byId('start'), byId('leave-room')],
        [PHASE.PLAYING]: [byId('board').querySelector('[tabindex="0"]')],
        [PHASE.FINISHED]: [byId('restart'), byId('leave-room')],
      }[phase];
      candidates.find((element) => element.offsetParent !== null)?.focus({ preventScroll: true });
    }
    lastPhase = phase;
  };

  const render = () => {
    const view = session.getView();
    // While the settings are open, the screen behind the dialog stays visible.
    const phase = view.returnPhase ?? view.phase;
    const inMenu = phase === PHASE.MENU;
    const inRoomView = phase === PHASE.CONNECTING || phase === PHASE.WAITING;
    renderPreferences(view.preferences);
    byId('menu-view').hidden = !inMenu;
    byId('room-view').hidden = !inRoomView;
    byId('game-view').hidden = inMenu || inRoomView;
    showNotice('');
    if (inMenu) renderMenu(view.gameplay);
    else if (!inRoomView) renderGame(phase, view);
    onlinePanel.render(phase, view);
    repairFocus(phase);
  };

  session.subscribe(render);

  return {
    showInvitation: onlinePanel.showInvitation,

    showOnlineEvent(event) {
      // That somebody joined is visible: the game screen appears.
      const isPassing = event === MATCH_EVENT.OPPONENT_JOINED || event === MATCH_EVENT.LATE_MOVE;
      onlinePanel.showMessage(isPassing ? null : event);
      if (event === MATCH_EVENT.LATE_MOVE) showToast(translate(`online.${event}`));
    },
  };
}
