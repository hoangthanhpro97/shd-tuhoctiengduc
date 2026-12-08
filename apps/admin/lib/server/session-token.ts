import { createHmac, timingSafeEqual } from 'node:crypto';
import { isAnyAdminRole, type AdminUser } from '../roles';

export const ADMIN_SESSION_COOKIE = 'shd_admin_session';

interface AdminSessionPayload extends AdminUser {
  exp: number;
}

function signDigest(encodedPayload: string, signingKey: string): Buffer {
  const normalizedKey = signingKey.trim();
  if (normalizedKey.length < 8) {
    throw new Error('INVALID_ADMIN_SESSION_SIGNING_KEY: Signing key must not be empty or shorter than 8 characters.');
  }
  return createHmac('sha256', normalizedKey).update(encodedPayload).digest();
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
  if (!rawToken || signingKey.trim().length < 8) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = signDigest(encodedPayload, signingKey);
    const providedSig = Buffer.from(encodedSig, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<AdminSessionPayload>;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp <= nowMs) return null;
    if (
      typeof decoded.email !== 'string' ||
      typeof decoded.name !== 'string' ||
      !isAnyAdminRole(decoded.role)
    ) {
      return null;
    }

    const user: AdminUser = {
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
    };
    if (typeof decoded.staffId === 'string' && decoded.staffId) {
      user.staffId = decoded.staffId;
    }
    if (typeof decoded.sessionId === 'string' && decoded.sessionId) {
      user.sessionId = decoded.sessionId;
    }
    if (typeof decoded.tokenVersion === 'number' && Number.isInteger(decoded.tokenVersion)) {
      user.tokenVersion = decoded.tokenVersion;
    }
    if (decoded.authMode === 'staff' || decoded.authMode === 'demo') {
      user.authMode = decoded.authMode;
    }
    return user;
  } catch {
    return null;
  }
}
