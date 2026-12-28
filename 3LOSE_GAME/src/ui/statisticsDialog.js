// Shows the recorded results, one card per point of view.

import { byId } from './dom.js';

// In a local game both players share the device, so Player 2 is the mirror image.
const mirror = (counts) => ({
  ...counts,
  won: counts.lost,
  lost: counts.won,
  winRate: counts.played === 0 ? null : (counts.lost / counts.played) * 100,
});

const NUMBERS = ['played', 'won', 'lost', 'drawn', 'winRate'];

export function createStatisticsDialog({ statistics }) {
  const dialog = byId('statistics-dialog');

  const createElement = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };

  byId('statistics-close').addEventListener('click', () => dialog.close());

  return {
    open(translate, language) {
      const local = statistics.get('local');
      const views = {
        localOne: local,
        localTwo: mirror(local),
        single: statistics.get('single'),
        online: statistics.get('online'),
      };
      const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 });
      const format = (name, value) => {
        if (name !== 'winRate') return String(value);
        return value === null ? '–' : percent.format(value / 100);
      };

      const cards = Object.entries(views).map(([view, counts]) => {
        const card = document.createElement('section');
        const list = document.createElement('dl');
        card.dataset.view = view;
        list.append(...NUMBERS.flatMap((name) => [
          createElement('dt', translate(`statistics.${name}`)),
          createElement('dd', format(name, counts[name])),
        ]));
        card.append(createElement('h3', translate(`statistics.${view}`)), list);
        return card;
      });
      byId('statistics-cards').replaceChildren(...cards);
      if (!dialog.open) dialog.showModal();
    },
  };
}
