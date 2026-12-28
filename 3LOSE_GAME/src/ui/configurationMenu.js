// The settings dialog. It reads and fills the form; the session decides whether
// the values are accepted.

import { createTranslator, localiseName } from '../Data/language.js';
import { SESSION_REASON } from '../game/gameSession.js';
import { byId, fillOptions } from './dom.js';

const PLAYER_PROPERTIES = ['name', 'symbol', 'color'];

// Why the rules cannot be edited at the moment.
const LOCK_MESSAGES = {
  [SESSION_REASON.CONFIG_LOCKED]: 'config.locked',
  [SESSION_REASON.HOST_ONLY]: 'config.hostOnly',
  [SESSION_REASON.NOT_AVAILABLE]: 'config.connecting',
};

export function createConfigurationMenu({ session, rules, onSaved }) {
  const dialog = byId('config-dialog');
  const form = byId('config-form');
  const message = byId('config-message');
  let translate;
  let locked = false;

  const field = (name) => form.elements.namedItem(name);

  // Both players use the same field template.
  [0, 1].forEach((index) => {
    const fragment = byId('player-fields-template').content.cloneNode(true);
    fragment.querySelector('legend').dataset.player = index + 1;
    fragment.querySelectorAll('[data-property]').forEach((input) => {
      input.name = `players.${index}.${input.dataset.property}`;
    });
    byId('player-fields').append(fragment);
  });
  ['rows', 'columns', 'loseLength'].forEach((name) => {
    field(name).min = rules.limits[name].min;
    field(name).max = rules.limits[name].max;
  });

  const showMessage = (key) => {
    message.hidden = !key;
    message.textContent = key ? translate(key) : '';
  };

  const clearErrors = () => {
    form.querySelectorAll('.field-error').forEach((element) => element.remove());
    form.querySelectorAll('[aria-invalid]').forEach((input) => {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    });
  };

  const showErrors = (errors) => {
    errors.forEach(({ field: name, code, params }) => {
      const input = field(name);
      const text = document.createElement('span');
      text.className = 'field-error';
      text.id = `error-${name}`;
      text.textContent = translate(`error.${code}`, params);
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', text.id);
      input.after(text);
    });
    form.querySelector('[aria-invalid]')?.focus();
  };

  // The starting player is chosen by name, so the options follow the name fields.
  const updateStarterNames = () => {
    [...field('startingPlayer').options].forEach((option, index) => {
      option.textContent = field(`players.${index}.name`).value.trim()
        || translate('config.player', { number: index + 1 });
    });
  };

  const fill = (gameplay, preferences) => {
    ['mode', 'rows', 'columns', 'loseLength', 'startingPlayer'].forEach((name) => {
      field(name).value = gameplay[name];
    });
    ['language', 'theme'].forEach((name) => {
      field(name).value = preferences[name];
    });
    gameplay.players.forEach((player, index) => PLAYER_PROPERTIES.forEach((property) => {
      const value = property === 'name' ? localiseName(player.name, translate) : player[property];
      field(`players.${index}.${property}`).value = value;
    }));
    updateStarterNames();
  };

  // Placeholder names are stored in one language, so equal ones are recognised.
  const storedTranslator = createTranslator(session.getView().defaults.preferences.language);
  const readPlayer = (index) => {
    const value = (property) => field(`players.${index}.${property}`).value;
    return {
      name: localiseName(value('name').trim(), storedTranslator),
      symbol: value('symbol'),
      color: value('color'),
    };
  };

  const readGameplay = () => ({
    mode: field('mode').value,
    rows: field('rows').valueAsNumber,
    columns: field('columns').valueAsNumber,
    loseLength: field('loseLength').valueAsNumber,
    startingPlayer: Number(field('startingPlayer').value),
    players: [0, 1].map(readPlayer),
  });

  const readPreferences = () => ({
    language: field('language').value,
    theme: field('theme').value,
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    clearErrors();
    // During a game only the preferences are sent.
    const result = locked
      ? session.savePreferences(readPreferences())
      : session.saveConfiguration({ gameplay: readGameplay(), preferences: readPreferences() });
    if (result.ok) {
      dialog.close();
      onSaved(locked ? 'config.preferencesSaved' : 'config.saved');
    } else {
      showMessage(result.errors ? 'config.invalid' : LOCK_MESSAGES[result.reason]);
      showErrors(result.errors ?? []);
    }
  });

  form.addEventListener('input', updateStarterNames);

  byId('config-defaults').addEventListener('click', () => {
    const { defaults } = session.getView();
    clearErrors();
    fill(defaults.gameplay, defaults.preferences);
    showMessage('config.defaultsLoaded');
  });

  // When the settings were locked, the session is not configuring and ignores the call.
  const cancel = () => {
    dialog.close();
    session.cancelConfiguration();
  };
  byId('config-cancel').addEventListener('click', cancel);
  // The browser reports the Escape key as a "cancel" event.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    cancel();
  });

  return {
    open() {
      const { ok, reason } = session.openConfiguration();
      locked = !ok;
      const { gameplay, preferences, game, room } = session.getView();
      clearErrors();
      fill(locked ? game?.config ?? room?.config ?? gameplay : gameplay, preferences);
      const hint = room ? 'config.inRoom' : null;
      showMessage(locked ? LOCK_MESSAGES[reason] : hint);
      field('mode').disabled = room !== null;
      byId('gameplay-fields').disabled = locked;
      byId('config-defaults').hidden = locked;
      dialog.showModal();
    },
    setTranslator(newTranslate) {
      translate = newTranslate;
      form.querySelectorAll('legend[data-player]').forEach((legend) => {
        legend.textContent = translate('config.player', { number: legend.dataset.player });
      });
      fillOptions(field('mode'), rules.supported.modes, (mode) => translate(`mode.${mode}`));
      fillOptions(field('language'), rules.supported.languages, (language) => translate(`language.${language}`));
      fillOptions(field('theme'), rules.supported.themes, (theme) => translate(`theme.${theme}`));
    },
  };
}
