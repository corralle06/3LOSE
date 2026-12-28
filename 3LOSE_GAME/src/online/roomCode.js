// Room codes: six characters without look-alikes (no I, O, 0 and 1).
// 32 characters divide the 256 values of a random byte evenly.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LENGTH = 6;
const VALID_CODE = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`);

export function createRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(LENGTH));
  return [...bytes].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

// Accepts what people type ("abc-234") and returns a clean code, or null.
export function parseRoomCode(text) {
  const code = String(text).toUpperCase().replace(/[\s-]/g, '');
  return VALID_CODE.test(code) ? code : null;
}

// The code stands behind "#", which browsers never send to the web server.
export function createInvitationLink(code, pageUrl) {
  const link = new URL(pageUrl);
  link.hash = `room=${code}`;
  return link.href;
}

export function readInvitation(hash) {
  return parseRoomCode(new URLSearchParams(hash.replace(/^#/, '')).get('room') ?? '');
}
