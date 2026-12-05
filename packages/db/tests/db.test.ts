import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decryptPhoneEnvelope,
  encryptPhoneEnvelope,
  getRoleDefinition,
  hmacPhoneNumber,
  isLegacyPlaceholderEnvelope,
  legacySha256PhoneHash,
  parsePhoneEnvelope,
  resolveDatabaseSsl,
  resolvePhoneHashPepper,
  resolvePiiEncryptionSecret,
} from '../src/index.js';

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('packages/db')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

const SAVED_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  SHD_RUNTIME_STAGE: process.env.SHD_RUNTIME_STAGE,
  ALLOW_ADMIN_DEMO_LOGIN: process.env.ALLOW_ADMIN_DEMO_LOGIN,
  SHD_DEMO_MODE: process.env.SHD_DEMO_MODE,
  PII_ENCRYPTION_KEY: process.env.PII_ENCRYPTION_KEY,
  PII_ENCRYPTION_KEY_ID: process.env.PII_ENCRYPTION_KEY_ID,
  PII_ENCRYPTION_KEY_PREVIOUS: process.env.PII_ENCRYPTION_KEY_PREVIOUS,
  PHONE_HASH_PEPPER: process.env.PHONE_HASH_PEPPER,
  VISITOR_TOKEN_PEPPER: process.env.VISITOR_TOKEN_PEPPER,
};

afterEach(() => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('DB Package', () => {
  it('only shd_migrator has canRunDdl = true', () => {
    expect(getRoleDefinition('shd_migrator').canRunDdl).toBe(true);
    expect(getRoleDefinition('shd_app').canRunDdl).toBe(false);
    expect(getRoleDefinition('shd_grader').canRunDdl).toBe(false);
  });

  it('enables SSL automatically for Neon and sslmode=require URLs', () => {
    expect(resolveDatabaseSsl('postgresql://shd_app:pass@127.0.0.1:5432/shd_tuhoctiengduc')).toBeUndefined();
    expect(resolveDatabaseSsl('postgresql://shd_app:pass@localhost:5432/shd_tuhoctiengduc?sslmode=disable')).toBeUndefined();
    expect(resolveDatabaseSsl('postgresql://user:pass@ep-demo.ap-southeast-1.aws.neon.tech/neondb?sslmode=require')).toEqual({
      rejectUnauthorized: false,
    });
    expect(resolveDatabaseSsl('postgresql://user:pass@ep-demo.aws.neon.tech/neondb?sslmode=verify-full')).toEqual({
      rejectUnauthorized: true,
    });
  });

  it('encrypts and decrypts Vietnamese phone numbers using AES-256-GCM envelopes', () => {
    const secret = 'test-pii-secret-key-2026';
    const envelopeJson = encryptPhoneEnvelope('0912345678', secret);
    const parsed = parsePhoneEnvelope(envelopeJson);

    expect(parsed).not.toBeNull();
    expect(parsed?.v).toBe(1);
    expect(parsed?.alg).toBe('AES-256-GCM');
    expect(parsed?.masked).toBe('091****678');
    expect(envelopeJson).not.toContain('0912345678');

    expect(decryptPhoneEnvelope(envelopeJson, secret)).toBe('0912345678');
    expect(decryptPhoneEnvelope(envelopeJson, 'wrong-secret')).toBeNull();
    expect(decryptPhoneEnvelope('{"ct": "encrypted_envelope_payload"}', secret)).toBeNull();
    expect(parsePhoneEnvelope('{"ct": "encrypted_envelope_payload"}')).toBeNull();
  });

  it('supports kid tagging, previous-key rotation, keyed HMAC, and fail-closed production guards (SEC-03)', () => {
    const oldKey = 'old-pii-encryption-key-32-chars-minimum-01';
    const currentKey = 'new-pii-encryption-key-32-chars-minimum-02';
    const pepper = 'prod-phone-hmac-pepper-2026-secure';

    const oldEnvelope = encryptPhoneEnvelope('0987654321', { secret: oldKey, keyId: 'k2025' });
    expect(parsePhoneEnvelope(oldEnvelope)?.kid).toBe('k2025');
    expect(decryptPhoneEnvelope(oldEnvelope, currentKey)).toBeNull();
    expect(
      decryptPhoneEnvelope(oldEnvelope, { secret: currentKey, previousSecrets: [oldKey] }),
    ).toBe('0987654321');

    process.env.SHD_RUNTIME_STAGE = 'production';
    process.env.NODE_ENV = 'production';
    process.env.PII_ENCRYPTION_KEY = currentKey;
    process.env.PII_ENCRYPTION_KEY_ID = 'k2026';
    process.env.PII_ENCRYPTION_KEY_PREVIOUS = oldKey;
    process.env.PHONE_HASH_PEPPER = pepper;

    expect(decryptPhoneEnvelope(oldEnvelope)).toBe('0987654321');
    const newEnvelope = encryptPhoneEnvelope('0911223344');
    expect(parsePhoneEnvelope(newEnvelope)?.kid).toBe('k2026');
    expect(decryptPhoneEnvelope(newEnvelope)).toBe('0911223344');

    const keyedHash = hmacPhoneNumber('0911 223 344');
    expect(keyedHash).toHaveLength(64);
    expect(keyedHash).not.toBe(legacySha256PhoneHash('0911 223 344'));
    expect(isLegacyPlaceholderEnvelope('{"ct": "encrypted_envelope_payload"}')).toBe(true);

    delete process.env.PII_ENCRYPTION_KEY;
    expect(() => resolvePiiEncryptionSecret()).toThrow(/MISSING_OR_WEAK_PII_ENCRYPTION_KEY/u);

    process.env.PII_ENCRYPTION_KEY = 'too-short';
    expect(() => resolvePiiEncryptionSecret()).toThrow(/MISSING_OR_WEAK_PII_ENCRYPTION_KEY/u);

    process.env.PII_ENCRYPTION_KEY = currentKey;
    delete process.env.PHONE_HASH_PEPPER;
    delete process.env.VISITOR_TOKEN_PEPPER;
    expect(() => resolvePhoneHashPepper()).toThrow(/MISSING_OR_WEAK_PHONE_HASH_PEPPER/u);
  });

  it('keeps scripts/check-drift.mjs EXPECTED_SCHEMA_TABLES synchronized with all 51 pgTable definitions', async () => {
    const driftPath = resolve(repoRoot, 'scripts/check-drift.mjs');
    const driftMod = (await import(/* @vite-ignore */ driftPath)) as {
      EXPECTED_SCHEMA_TABLES: string[];
      extractSchemaTablesFromSource: (rootDir?: string) => string[];
    };

    const schemaTables = driftMod.extractSchemaTablesFromSource(repoRoot);
    expect(schemaTables).toHaveLength(51);
    expect(driftMod.EXPECTED_SCHEMA_TABLES).toHaveLength(51);
    expect(new Set(driftMod.EXPECTED_SCHEMA_TABLES)).toEqual(new Set(schemaTables));
  });
});

