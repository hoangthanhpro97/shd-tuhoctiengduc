import { createHmac, timingSafeEqual } from 'node:crypto';
import { isAdminRole, type AdminUser } from '../roles';

export const ADMIN_SESSION_COOKIE = 'shd_admin_session';

interface AdminSessionPayload extends AdminUser {
  exp: number;
}

function signDigest(encodedPayload: string, signingKey: string): Buffer {
  return createHmac('sha256', signingKey).update(encodedPayload).digest();
}

export function createAdminSessionToken(
  user: AdminUser,
  signingKey: string,
  ttlMs = 7 * 24 * 60 * 60 * 1000,
): string {
  const payload: AdminSessionPayload = {
    ...user,
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signDigest(encodedPayload, signingKey).toString('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAdminSessionToken(
  rawToken: string | undefined,
  signingKey: string,
  nowMs = Date.now(),
): AdminUser | null {
  if (!rawToken) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = signDigest(encodedPayload, signingKey);
    const providedSig = Buffer.from(encodedSig, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<AdminSessionPayload>;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp <= nowMs) return null;
    if (typeof decoded.email !== 'string' || typeof decoded.name !== 'string' || !isAdminRole(decoded.role)) {
      return null;
    }
    return {
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}
