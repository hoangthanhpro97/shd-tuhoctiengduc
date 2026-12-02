import { describe, expect, it } from 'vitest';
import { canAccessRoute } from '../lib/roles';
import {
  createAdminSessionToken,
  verifyAdminSessionToken,
} from '../lib/server/session-token';

describe('@shd/admin RBAC and HMAC session', () => {
  it('enforces the 3-role permission matrix strictly', () => {
    expect(canAccessRoute('super_admin', 'dashboard')).toBe(true);
    expect(canAccessRoute('super_admin', 'leads')).toBe(true);
    expect(canAccessRoute('super_admin', 'settings')).toBe(true);
    expect(canAccessRoute('super_admin', 'exams')).toBe(true);
    expect(canAccessRoute('super_admin', 'gift-codes')).toBe(true);

    expect(canAccessRoute('teacher', 'dashboard')).toBe(true);
    expect(canAccessRoute('teacher', 'exams')).toBe(true);
    expect(canAccessRoute('teacher', 'leads')).toBe(false);
    expect(canAccessRoute('teacher', 'settings')).toBe(false);
    expect(canAccessRoute('teacher', 'gift-codes')).toBe(false);

    expect(canAccessRoute('consultant', 'dashboard')).toBe(true);
    expect(canAccessRoute('consultant', 'leads')).toBe(true);
    expect(canAccessRoute('consultant', 'gift-codes')).toBe(true);
    expect(canAccessRoute('consultant', 'settings')).toBe(false);
    expect(canAccessRoute('consultant', 'exams')).toBe(false);
  });

  it('signs and verifies HMAC admin session tokens and rejects tampering or expiry', () => {
    const signingKey = 'unit-test-signing-key';
    const user = {
      email: 'admin@shd.edu.vn',
      name: 'Quản trị SHD',
      role: 'super_admin' as const,
    };

    const token = createAdminSessionToken(user, signingKey, 60_000);
    expect(verifyAdminSessionToken(token, signingKey)).toEqual(user);

    const [payload, sig] = token.split('.');
    const tampered = `${payload}x.${sig}`;
    expect(verifyAdminSessionToken(tampered, signingKey)).toBeNull();
    expect(verifyAdminSessionToken(token, 'wrong-signing-key')).toBeNull();

    const expired = createAdminSessionToken(user, signingKey, -1000);
    expect(verifyAdminSessionToken(expired, signingKey)).toBeNull();
  });
});
