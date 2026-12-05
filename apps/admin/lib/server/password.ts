import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

/**
 * Pure Node.js scrypt password hasher (zero native C++ deps, Vercel Serverless safe).
 * Format: scrypt$<N>$<r>$<p>$<saltBase64>$<derivedKeyBase64>
 */
export function hashStaffPassword(plainPassword: string): string {
  if (typeof plainPassword !== 'string' || plainPassword.length < 8) {
    throw new Error('PASSWORD_TOO_SHORT: Mật khẩu nhân sự phải có ít nhất 8 ký tự.');
  }
  const salt = randomBytes(SALT_BYTES);
  const derived = scryptSync(plainPassword, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString('base64'),
    derived.toString('base64'),
  ].join('$');
}

export function verifyStaffPassword(
  plainPassword: string,
  storedHash: string | null | undefined,
): boolean {
  if (!plainPassword || !storedHash || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltB64 = parts[4];
  const hashB64 = parts[5];
  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n < 1024 ||
    r < 1 ||
    p < 1 ||
    !saltB64 ||
    !hashB64
  ) {
    return false;
  }

  try {
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    if (salt.length < 8 || expected.length !== KEY_LENGTH) {
      return false;
    }
    const actual = scryptSync(plainPassword, salt, expected.length, { N: n, r, p });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
