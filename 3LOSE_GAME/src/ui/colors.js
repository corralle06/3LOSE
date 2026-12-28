// A symbol is drawn on a tile in the player's colour. Its own colour is black or
// white, whichever contrasts more, so any colour a player picks stays readable.

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableInk(hex) {
  const light = luminance(hex);
  const contrastWithWhite = 1.05 / (light + 0.05);
  const contrastWithBlack = (light + 0.05) / 0.05;
  return contrastWithWhite >= contrastWithBlack ? '#ffffff' : '#000000';
}

export function paintTile(element, color) {
  element.style.setProperty('--tile', color);
  element.style.setProperty('--ink', readableInk(color));
}
