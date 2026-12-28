// The messages two browsers exchange. Everything that arrives is untrusted:
// parseMessage() returns a clean copy or null, and callers ignore null.
//
//   guest -> host   hello  { version, token, player }   asks for the free seat
//   host -> guest   welcome{ token }                    the token allows coming back
//   host -> guest   refuse { reason }                   room full or other version
//   host -> guest   sync   { config, game }             complete current situation
//   guest -> host   move   { gameId, number, row, column }
//   host -> guest   moveRefused { reason }              always followed by a sync
//   guest -> host   ping   {}                           sign of life; the host repeats sync
//   both            bye    {}

import { validateGameplay } from '../Data/configValidation.js';

export const PROTOCOL_VERSION = 1;
const MAX_TEXT = 100;

const isText = (value) => typeof value === 'string' && value.length <= MAX_TEXT;
const isCount = (value) => Number.isInteger(value) && value >= 0;

const parseMove = (move) => (isCount(move?.player) && isCount(move.row) && isCount(move.column)
  ? { player: move.player, row: move.row, column: move.column }
  : null);

function parseGame(game, config) {
  if (!isText(game?.id) || !Array.isArray(game.moves)) return null;
  if (game.moves.length > config.rows * config.columns) return null;
  const moves = game.moves.map(parseMove);
  return moves.includes(null) ? null : { id: game.id, moves };
}

const PARSERS = {
  ping: () => ({}),
  bye: () => ({}),
  hello: ({ version, token, player }) => {
    if (!isCount(version) || !(token === null || isText(token))) return null;
    const [name, symbol, color] = [player?.name, player?.symbol, player?.color];
    return [name, symbol, color].every(isText) ? { version, token, player: { name, symbol, color } } : null;
  },
  welcome: ({ token }) => (isText(token) ? { token } : null),
  refuse: ({ reason }) => (isText(reason) ? { reason } : null),
  moveRefused: ({ reason }) => (isText(reason) ? { reason } : null),
  move: ({ gameId, number, row, column }) => (
    isText(gameId) && [number, row, column].every(isCount) ? { gameId, number, row, column } : null),
  sync: ({ config, game }, rules) => {
    const result = validateGameplay(config, rules);
    if (!result.valid) return null;
    const parsedGame = game === null ? null : parseGame(game, result.value);
    if (game !== null && !parsedGame) return null;
    return { config: result.value, game: parsedGame };
  },
};

export function parseMessage(data, rules) {
  if (data === null || typeof data !== 'object' || !Object.hasOwn(PARSERS, data.type)) return null;
  const content = PARSERS[data.type](data, rules);
  return content && { type: data.type, ...content };
}

// Combines the host's settings with the guest's own name, symbol and colour.
// If one of them is invalid or too similar to the host's, the value that the host
// saved for Player 2 is used instead.
export function combinePlayers(gameplay, guest, rules) {
  return ['name', 'symbol', 'color'].reduce((config, property) => {
    const [host, second] = config.players;
    const candidate = { ...config, players: [host, { ...second, [property]: guest[property] }] };
    const result = validateGameplay(candidate, rules);
    return result.valid ? result.value : config;
  }, gameplay);
}
