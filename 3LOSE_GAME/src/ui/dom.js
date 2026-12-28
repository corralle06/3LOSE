export const byId = (id) => document.getElementById(id);

// Fills every element that carries a data-text key.
export function applyTexts(translate) {
  document.querySelectorAll('[data-text]').forEach((element) => {
    element.textContent = translate(element.dataset.text);
  });
}

// Offers one option per value and keeps the current selection.
export function fillOptions(select, values, describe) {
  const selected = select.value;
  select.replaceChildren(...values.map((value) => new Option(describe(value), value)));
  if (values.includes(selected)) select.value = selected;
}
