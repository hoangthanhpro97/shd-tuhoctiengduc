import { describe, expect, it } from 'vitest';
import {
  decryptPhoneEnvelope,
  encryptPhoneEnvelope,
  getRoleDefinition,
  parsePhoneEnvelope,
  resolveDatabaseSsl,
} from '../src/index.js';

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
});

