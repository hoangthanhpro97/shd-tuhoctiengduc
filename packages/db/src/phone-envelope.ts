import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

export interface EncryptedPhoneEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  kid?: string;
  iv: string;
  tag: string;
  ct: string;
  masked: string;
}

export interface PiiEncryptOptions {
  secret?: string;
  keyId?: string;
}

export interface PiiDecryptOptions {
  secret?: string;
  previousSecrets?: string[];
}

const DEFAULT_DEMO_PII_SECRET = 'shd-demo-pii-encryption-key';
const DEFAULT_DEMO_PHONE_PEPPER = 'shd-demo-phone-hmac-pepper';
const DEFAULT_KEY_ID = 'k1';
const LEGACY_PLACEHOLDER_CT = 'encrypted_envelope_payload';

export function isStrictProductionPiiContext(envMap: Record<string, string | undefined> = process.env): boolean {
  const stage = envMap.SHD_RUNTIME_STAGE?.trim();
  if (stage === 'production') {
    return true;
  }
  if (stage === 'demo' || stage === 'development' || stage === 'test') {
    return false;
  }
  const nodeEnv = envMap.NODE_ENV?.trim();
  if (nodeEnv !== 'production') {
    return false;
  }
  const allowDemo =
    envMap.ALLOW_ADMIN_DEMO_LOGIN?.trim() === 'true' ||
    envMap.SHD_DEMO_MODE?.trim() === 'true';
  return !allowDemo;
}

/**
 * Resolve PII encryption secret consistently across Web & Admin portals.
 * Fails closed in production if PII_ENCRYPTION_KEY is missing or shorter than 32 chars.
 */
export function resolvePiiEncryptionSecret(explicitSecret?: string): string {
  const explicit = explicitSecret?.trim();
  if (explicit) {
    if (isStrictProductionPiiContext() && explicit.length < 32) {
      throw new Error(
        'MISSING_OR_WEAK_PII_ENCRYPTION_KEY: PII_ENCRYPTION_KEY must be at least 32 characters in production.',
      );
    }
    return explicit;
  }

  const configuredPrimary = process.env.PII_ENCRYPTION_KEY?.trim();
  if (configuredPrimary) {
    if (isStrictProductionPiiContext() && configuredPrimary.length < 32) {
      throw new Error(
        'MISSING_OR_WEAK_PII_ENCRYPTION_KEY: PII_ENCRYPTION_KEY must be at least 32 characters in production.',
      );
    }
    return configuredPrimary;
  }

  if (isStrictProductionPiiContext()) {
    throw new Error(
      'MISSING_OR_WEAK_PII_ENCRYPTION_KEY: PII_ENCRYPTION_KEY is required when running in production (no demo fallback allowed).',
    );
  }

  for (const candidate of [
    process.env.PHONE_HASH_PEPPER,
    process.env.ADMIN_SESSION_SECRET,
    DEFAULT_DEMO_PII_SECRET,
  ]) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return DEFAULT_DEMO_PII_SECRET;
}

export function resolvePhoneHashPepper(explicitPepper?: string): string {
  const explicit = explicitPepper?.trim();
  if (explicit) {
    if (isStrictProductionPiiContext() && explicit.length < 16) {
      throw new Error(
        'MISSING_OR_WEAK_PHONE_HASH_PEPPER: PHONE_HASH_PEPPER must be at least 16 characters in production.',
      );
    }
    return explicit;
  }

  const primary = process.env.PHONE_HASH_PEPPER?.trim() || process.env.VISITOR_TOKEN_PEPPER?.trim();
  if (primary) {
    if (isStrictProductionPiiContext() && primary.length < 16) {
      throw new Error(
        'MISSING_OR_WEAK_PHONE_HASH_PEPPER: PHONE_HASH_PEPPER must be at least 16 characters in production.',
      );
    }
    return primary;
  }

  if (isStrictProductionPiiContext()) {
    throw new Error(
      'MISSING_OR_WEAK_PHONE_HASH_PEPPER: PHONE_HASH_PEPPER is required when running in production.',
    );
  }

  return DEFAULT_DEMO_PHONE_PEPPER;
}

export function normalizePhoneForHash(phoneRaw: string): string {
  return phoneRaw.replace(/\s+/gu, '').trim();
}

export function hmacPhoneNumber(phoneRaw: string, explicitPepper?: string): string {
  const normalized = normalizePhoneForHash(phoneRaw);
  const pepper = resolvePhoneHashPepper(explicitPepper);
  return createHmac('sha256', pepper).update(normalized, 'utf8').digest('hex');
}

export function legacySha256PhoneHash(phoneRaw: string): string {
  return createHash('sha256').update(normalizePhoneForHash(phoneRaw), 'utf8').digest('hex');
}

export function isLegacyPlaceholderEnvelope(envelopeJson: string | null | undefined): boolean {
  if (!envelopeJson || typeof envelopeJson !== 'string') return false;
  try {
    const parsed = JSON.parse(envelopeJson) as { ct?: unknown; iv?: unknown } | null;
    return Boolean(parsed && parsed.ct === LEGACY_PLACEHOLDER_CT && !parsed.iv);
  } catch {
    return false;
  }
}

function parsePreviousKeysFromEnv(): string[] {
  const raw = process.env.PII_ENCRYPTION_KEY_PREVIOUS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function collectCandidateSecrets(options?: string | PiiDecryptOptions): string[] {
  const normalizedOptions: PiiDecryptOptions =
    typeof options === 'string' ? { secret: options } : (options ?? {});

  const unique = new Set<string>();
  const primary = resolvePiiEncryptionSecret(normalizedOptions.secret);
  unique.add(primary);

  for (const prev of normalizedOptions.previousSecrets ?? []) {
    const trimmed = prev?.trim();
    if (trimmed) unique.add(trimmed);
  }

  if (!normalizedOptions.secret) {
    for (const prev of parsePreviousKeysFromEnv()) {
      unique.add(prev);
    }
    if (!isStrictProductionPiiContext()) {
      for (const devCandidate of [
        process.env.PHONE_HASH_PEPPER,
        process.env.ADMIN_SESSION_SECRET,
        DEFAULT_DEMO_PII_SECRET,
      ]) {
        const trimmed = devCandidate?.trim();
        if (trimmed) unique.add(trimmed);
      }
    }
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

export function encryptPhoneEnvelope(
  phoneRaw: string,
  secretOrOptions?: string | PiiEncryptOptions,
): string {
  const opts: PiiEncryptOptions =
    typeof secretOrOptions === 'string'
      ? { secret: secretOrOptions }
      : (secretOrOptions ?? {});
  const normalizedPhone = phoneRaw.trim();
  const key = deriveAes256Key(resolvePiiEncryptionSecret(opts.secret));
  const keyId = opts.keyId?.trim() || process.env.PII_ENCRYPTION_KEY_ID?.trim() || DEFAULT_KEY_ID;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(normalizedPhone, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedPhoneEnvelope = {
    v: 1,
    alg: 'AES-256-GCM',
    kid: keyId,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ciphertext.toString('base64'),
    masked: maskVietnamesePhone(normalizedPhone),
  };

  return JSON.stringify(envelope);
}

export function parsePhoneEnvelope(
  envelopeJson: string | null | undefined,
): EncryptedPhoneEnvelope | null {
  if (!envelopeJson || typeof envelopeJson !== 'string') return null;
  if (isLegacyPlaceholderEnvelope(envelopeJson)) return null;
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

export function decryptPhoneEnvelope(
  envelopeJson: string | null | undefined,
  secretOrOptions?: string | PiiDecryptOptions,
): string | null {
  const envelope = parsePhoneEnvelope(envelopeJson);
  if (!envelope) return null;

  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ct = Buffer.from(envelope.ct, 'base64');
  if (iv.length !== 12 || tag.length !== 16 || ct.length === 0) {
    return null;
  }

  for (const candidateSecret of collectCandidateSecrets(secretOrOptions)) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', deriveAes256Key(candidateSecret), iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
      if (plaintext) return plaintext;
    } catch {
      // Auth tag verification failed for this key; try next configured rotation key if available
    }
  }

  return null;
}
