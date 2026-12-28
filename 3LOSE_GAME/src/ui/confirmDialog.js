// One dialog for every question that needs a clear yes.

import { byId } from './dom.js';

export function createConfirmDialog() {
  const dialog = byId('confirm-dialog');
  let confirmedAction = null;

  byId('confirm-yes').addEventListener('click', () => {
    dialog.close();
    confirmedAction();
  });

  return {
    // texts: { title, text, yes, no }
    ask(texts, action) {
      byId('confirm-title').textContent = texts.title;
      byId('confirm-text').textContent = texts.text;
      byId('confirm-yes').textContent = texts.yes;
      byId('confirm-no').textContent = texts.no;
      confirmedAction = action;
      dialog.showModal();
    },
  };
}
