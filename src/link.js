// A gift lives entirely in the part of the URL after the '#'. Browsers never
// send that part to a server, so whoever hosts this page cannot read it.

export const LIMITS = { to: 32, msg: 180, from: 32 };

const clean = (s, max) =>
  [...String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')]
    .slice(0, max).join('').trim();

export function encodeGift({ to, msg = '', from = '' }) {
  const json = JSON.stringify([clean(to, LIMITS.to), clean(msg, LIMITS.msg), clean(from, LIMITS.from)]);
  let bin = '';
  for (const b of new TextEncoder().encode(json)) bin += String.fromCharCode(b);
  return '#1' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Returns {to, msg, from}, or null for anything that is not a gift. */
export function decodeGift(hash) {
  if (!/^#1[\w-]+$/.test(hash || '')) return null;
  try {
    const bin = atob(hash.slice(2).replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!Array.isArray(data) || data.some((v) => typeof v !== 'string')) return null;
    const gift = { to: clean(data[0], LIMITS.to), msg: clean(data[1], LIMITS.msg), from: clean(data[2], LIMITS.from) };
    return gift.to ? gift : null;
  } catch {
    return null;
  }
}
