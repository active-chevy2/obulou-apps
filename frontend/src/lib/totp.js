const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const HASHES = { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" };
const keyCache = new Map();

export function base32ToBytes(input) {
  const clean = String(input).replace(/[\s-]+/g, "").replace(/=+$/, "").toUpperCase();
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 character "${ch}" in secret`);
    buffer = ((buffer << 5) | idx) & 0xffffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

async function getKey(secret, algorithm) {
  const id = `${algorithm}:${secret}`;
  if (!keyCache.has(id)) {
    const raw = base32ToBytes(secret);
    if (raw.length === 0) throw new Error("Secret is empty");
    keyCache.set(
      id,
      crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: HASHES[algorithm] }, false, ["sign"])
    );
  }
  return keyCache.get(id);
}

export const clearKeyCache = () => keyCache.clear();

export async function generateTOTP(account, timeMs = Date.now()) {
  if (!(typeof crypto !== "undefined" && crypto.subtle)) {
    throw new Error("Web Crypto is unavailable. Open this app over HTTPS or localhost.");
  }
  const algorithm = (account.algorithm || "SHA1").toUpperCase();
  const digits = account.digits ?? 6;
  const period = account.period ?? 30;
  if (!HASHES[algorithm]) throw new Error(`Unsupported algorithm: ${algorithm}`);
  if (!Number.isInteger(digits) || digits < 4 || digits > 10) throw new Error(`Invalid digit length: ${digits}`);
  if (!Number.isInteger(period) || period <= 0) throw new Error(`Invalid period: ${period}`);

  const seconds = Math.floor(timeMs / 1000);
  const counter = Math.floor(seconds / period);
  const msg = new ArrayBuffer(8);
  const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 0x100000000));
  view.setUint32(4, counter >>> 0);

  const key = await getKey(account.secret, algorithm);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) | ((sig[offset + 1] & 0xff) << 16) | ((sig[offset + 2] & 0xff) << 8) | (sig[offset + 3] & 0xff);
  const otp = binary % Math.pow(10, digits);
  return { code: String(otp).padStart(digits, "0"), remaining: period - (seconds % period), period, counter };
}
