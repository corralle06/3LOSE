// Checks gameplay settings before they are accepted.
//
// The result contains error codes instead of sentences, so this module knows
// nothing about languages. `value` is a cleaned copy that holds known fields only.

import { deepFreeze } from './freeze.js';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const VISIBLE_CHARACTER = /[\p{L}\p{N}\p{P}\p{S}]/u;

// Counts characters as people see them: an emoji counts as one.
function countCharacters(text) {
  if (typeof Intl.Segmenter === 'function') {
    return [...new Intl.Segmenter().segment(text)].length;
  }
  return [...text].length;
}

const toText = (value) => (typeof value === 'string' ? value.normalize('NFKC').trim() : '');
const comparable = (text) => text.toLowerCase();

export function validatePreferences(candidate, { supported }) {
  const { language, theme } = candidate ?? {};
  const errors = [];
  if (!supported.languages.includes(language)) {
    errors.push({ field: 'language', code: 'UNSUPPORTED', params: {} });
  }
  if (!supported.themes.includes(theme)) {
    errors.push({ field: 'theme', code: 'UNSUPPORTED', params: {} });
  }
  const valid = errors.length === 0;
  return { valid, errors, value: valid ? deepFreeze({ language, theme }) : null };
}

export function validateGameplay(candidate, { limits, supported }) {
  const errors = [];
  const fail = (field, code, params = {}) => errors.push({ field, code, params });
  const input = candidate ?? {};

  const checkInteger = (field) => {
    const { min, max } = limits[field];
    const value = input[field];
    const valid = Number.isInteger(value) && value >= min && value <= max;
    if (!valid) fail(field, 'INTEGER_RANGE', { min, max });
    return valid;
  };

  const rowsValid = checkInteger('rows');
  const columnsValid = checkInteger('columns');
  const lengthValid = checkInteger('loseLength');
  if (rowsValid && columnsValid && lengthValid) {
    const longestSide = Math.max(input.rows, input.columns);
    if (input.loseLength > longestSide) {
      fail('loseLength', 'LENGTH_UNREACHABLE', { max: longestSide });
    }
  }

  if (!supported.modes.includes(input.mode)) fail('mode', 'UNSUPPORTED');
  if (input.startingPlayer !== 0 && input.startingPlayer !== 1) {
    fail('startingPlayer', 'UNSUPPORTED');
  }

  const players = [0, 1].map((index) => {
    const player = input.players?.[index];
    const name = toText(player?.name);
    const symbol = toText(player?.symbol);
    const color = toText(player?.color).toLowerCase();

    const { min, max } = limits.nameLength;
    const nameLength = countCharacters(name);
    if (nameLength < min || nameLength > max || !VISIBLE_CHARACTER.test(name)) {
      fail(`players.${index}.name`, 'NAME_LENGTH', { min, max });
    }
    if (countCharacters(symbol) !== 1 || !VISIBLE_CHARACTER.test(symbol)) {
      fail(`players.${index}.symbol`, 'SYMBOL_LENGTH');
    }
    if (!HEX_COLOR.test(color)) fail(`players.${index}.color`, 'COLOR_FORMAT');
    return { name, symbol, color };
  });

  // Two empty fields already have their own message, so only compare real values.
  const failIfEqual = (property, code) => {
    const [first, second] = players.map((player) => comparable(player[property]));
    if (first !== '' && first === second) fail(`players.1.${property}`, code);
  };
  failIfEqual('name', 'NAME_DUPLICATE');
  failIfEqual('symbol', 'SYMBOL_DUPLICATE');
  failIfEqual('color', 'COLOR_DUPLICATE');

  if (errors.length > 0) return { valid: false, errors, value: null };

  const { mode, rows, columns, loseLength, startingPlayer } = input;
  return {
    valid: true,
    errors,
    value: deepFreeze({ mode, rows, columns, loseLength, startingPlayer, players }),
  };
}
