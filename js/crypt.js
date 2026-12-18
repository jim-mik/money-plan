// Passphrase encryption for data files sent between phones: AES-GCM 256 with a PBKDF2-SHA256 key.
// The file holds only salt, iv and ciphertext; without the passphrase it cannot be read.

const ITER = 600000;
const te = new TextEncoder();
const td = new TextDecoder();

const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function keyFrom(pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJSON(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(pass, salt, ITER);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj))));
  return JSON.stringify({ kind: 'money-plan-enc', v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) });
}

export function isEncrypted(obj) { return obj && obj.kind === 'money-plan-enc'; }

export async function decryptJSON(enc, pass) {
  const key = await keyFrom(pass, unb64(enc.salt), enc.iter || ITER);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, key, unb64(enc.ct));
    return JSON.parse(td.decode(pt));
  } catch {
    throw new Error('암호가 맞지 않습니다');
  }
}
