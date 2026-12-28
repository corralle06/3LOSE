// Holds the saved settings. Invalid settings never replace valid ones.
//
//   defaults     -> config.js, never changes
//   gameplay     -> rules and players as saved last; locked during a game
//   preferences  -> language and theme as saved last; never locked
//   snapshot     -> the copy a running game received (see gameState.js)

import { validateGameplay, validatePreferences } from './configValidation.js';

export class SettingsStore {
  #storage;
  #defaults;
  #rules;
  #gameplay;
  #preferences;

  constructor({ storage, defaults, rules }) {
    this.#storage = storage;
    this.#defaults = defaults;
    this.#rules = rules;
    this.#gameplay = defaults.gameplay;
    this.#preferences = defaults.preferences;
  }

  get defaults() {
    return this.#defaults;
  }

  get gameplay() {
    return this.#gameplay;
  }

  get preferences() {
    return this.#preferences;
  }

  // Each part is checked on its own: a damaged part does not discard the other.
  load() {
    const stored = this.#storage.read();
    const gameplay = validateGameplay(stored?.gameplay, this.#rules);
    const preferences = validatePreferences(stored?.preferences, this.#rules);
    this.#gameplay = gameplay.valid ? gameplay.value : this.#defaults.gameplay;
    this.#preferences = preferences.valid ? preferences.value : this.#defaults.preferences;
  }

  // Saves everything or nothing. A part that is not passed keeps its value.
  save({ gameplay = this.#gameplay, preferences = this.#preferences }) {
    const results = [
      validateGameplay(gameplay, this.#rules),
      validatePreferences(preferences, this.#rules),
    ];
    const errors = results.flatMap((result) => result.errors);
    if (errors.length > 0) return { ok: false, errors };

    [this.#gameplay, this.#preferences] = results.map((result) => result.value);
    this.#storage.write({ gameplay: this.#gameplay, preferences: this.#preferences });
    return { ok: true, errors };
  }
}
