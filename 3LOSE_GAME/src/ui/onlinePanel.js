// The online parts of the screen: creating and joining a room, waiting for the
// second player, and the connection line above a running online game.

import { PHASE, ROLE } from '../game/gameSession.js';
import { createInvitationLink } from '../online/roomCode.js';
import { byId } from './dom.js';

export function createOnlinePanel({ match, getTranslate, showToast }) {
  let message = null; // key of the last message, so it can change its language

  const showMessage = (event) => {
    message = event;
    document.querySelectorAll('[data-online-message]').forEach((element) => {
      const text = event ? getTranslate()(`online.${event}`) : '';
      if (element.textContent !== text) element.textContent = text;
      element.hidden = !event;
    });
  };

  const report = (result) => {
    if (!result.ok) showMessage(result.reason);
  };

  byId('create-room').addEventListener('click', () => {
    showMessage(null);
    report(match.createRoom());
  });

  byId('join-form').addEventListener('submit', (event) => {
    event.preventDefault();
    showMessage(null);
    report(match.joinRoom(byId('join-code').value));
  });

  byId('cancel-room').addEventListener('click', () => match.leave());

  byId('copy-link').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(byId('room-link').value);
      showToast(getTranslate()('room.copied'));
    } catch {
      byId('room-link').select();
      showToast(getTranslate()('room.copyFailed'));
    }
  });

  return {
    showMessage,

    showInvitation(code) {
      byId('join-code').value = code;
    },

    render(phase, { room, gameplay }) {
      const translate = getTranslate();
      showMessage(message);
      byId('online-options').hidden = gameplay.mode !== 'online';

      const waiting = phase === PHASE.WAITING;
      byId('room-title').textContent = translate(waiting ? 'room.waiting' : 'room.connecting');
      byId('room-detail').textContent = translate(waiting ? 'room.waitingDetail' : 'room.connectingDetail');
      byId('room-invitation').hidden = !waiting;
      if (waiting) {
        byId('room-code').textContent = room.code;
        byId('room-link').value = createInvitationLink(room.code, window.location.href);
      }

      const line = byId('connection');
      line.hidden = !room;
      if (!room) return;
      line.classList.toggle('offline', !room.connected);
      let text = translate(room.connected ? 'room.online' : 'room.offline', { code: room.code });
      if (room.role === ROLE.GUEST && room.connected) {
        if (phase === PHASE.PREPARING) text += `. ${translate('room.hostStarts')}`;
        if (phase === PHASE.FINISHED) text += `. ${translate('room.hostRestarts')}`;
      }
      if (line.textContent !== text) line.textContent = text;
    },
  };
}
