import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface EncryptedPhoneEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  iv: string;
  tag: string;
  ct: string;
  masked: string;
}

const DEFAULT_DEMO_PII_SECRET = 'shd-demo-pii-encryption-key';

/**
 * Resolve PII encryption secret consistently across Web & Admin portals.
 * Uses PII_ENCRYPTION_KEY when set, falling back to shared PHONE_HASH_PEPPER or ADMIN_SESSION_SECRET.
 */
export function resolvePiiEncryptionSecret(explicitSecret?: string): string {
  const candidates = [
    explicitSecret,
    process.env.PII_ENCRYPTION_KEY,
    process.env.PHONE_HASH_PEPPER,
    process.env.ADMIN_SESSION_SECRET,
    DEFAULT_DEMO_PII_SECRET,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return DEFAULT_DEMO_PII_SECRET;
}

function collectCandidateSecrets(explicitSecret?: string): string[] {
  if (explicitSecret?.trim()) {
    return [explicitSecret.trim()];
  }
  const unique = new Set<string>();
  for (const candidate of [
    process.env.PII_ENCRYPTION_KEY,
    process.env.PHONE_HASH_PEPPER,
    process.env.ADMIN_SESSION_SECRET,
    DEFAULT_DEMO_PII_SECRET,
  ]) {
    const trimmed = candidate?.trim();
    if (trimmed) unique.add(trimmed);
  }
  return [...unique];
}

function deriveAes256Key(secret: string): Buffer {
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function maskVietnamesePhone(phoneRaw: string): string {
  const digits = phoneRaw.replace(/\s+/gu, '');
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
  }
  if (digits.length >= 4) {
    return `${digits.slice(0, 2)}****${digits.slice(-1)}`;
  }
  return '09x****xxx';
}

export function encryptPhoneEnvelope(phoneRaw: string, secret?: string): string {
  const normalizedPhone = phoneRaw.trim();
  const key = deriveAes256Key(resolvePiiEncryptionSecret(secret));
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(normalizedPhone, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedPhoneEnvelope = {
    v: 1,
    alg: 'AES-256-GCM',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ciphertext.toString('base64'),
    masked: maskVietnamesePhone(normalizedPhone),
  };

  return JSON.stringify(envelope);
}

export function parsePhoneEnvelope(envelopeJson: string | null | undefined): EncryptedPhoneEnvelope | null {
  if (!envelopeJson || typeof envelopeJson !== 'string') return null;
  try {
    const parsed = JSON.parse(envelopeJson) as Partial<EncryptedPhoneEnvelope> | null;
    if (
      parsed &&
      parsed.v === 1 &&
      parsed.alg === 'AES-256-GCM' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.tag === 'string' &&
      typeof parsed.ct === 'string' &&
      typeof parsed.masked === 'string'
    ) {
      return parsed as EncryptedPhoneEnvelope;
    }
  } catch {
    return null;
  }
  return null;
}

export function decryptPhoneEnvelope(envelopeJson: string | null | undefined, secret?: string): string | null {
  const envelope = parsePhoneEnvelope(envelopeJson);
  if (!envelope) return null;

  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ct = Buffer.from(envelope.ct, 'base64');
  if (iv.length !== 12 || tag.length !== 16 || ct.length === 0) {
    return null;
  }

  for (const candidateSecret of collectCandidateSecrets(secret)) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', deriveAes256Key(candidateSecret), iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
      if (plaintext) return plaintext;
    } catch {
      // Auth tag verification failed for this key; try next configured secret if any
    }
  }

  return null;
}
