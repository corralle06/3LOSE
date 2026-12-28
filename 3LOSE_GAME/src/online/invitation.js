// Reacts to an invitation link and to a reload while the player was a guest.

import { ONLINE_MODE } from '../game/gameSession.js';
import { readInvitation } from './roomCode.js';

export function followInvitation({ session, match, hash, showCode }) {
  const remembered = match.getRememberedCode();
  const code = readInvitation(hash) ?? remembered;
  if (!code || !session.selectMode(ONLINE_MODE).ok) return;
  showCode(code);
  // Somebody who was in this room already returns directly. A new visitor sees the
  // privacy note first and decides whether to join.
  if (code === remembered) match.joinRoom(code);
}
