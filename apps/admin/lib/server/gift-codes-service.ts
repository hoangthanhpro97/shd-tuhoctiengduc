import 'server-only';
import type { z } from 'zod';
import {
  CreateGiftCodeSchema,
  normalizeGiftCodeValue,
  UpdateGiftCodeSchema,
  type GiftCodeRecord,
} from '../gift-codes';
import type { AdminUser } from '../roles';
import { recordAdminAuditLog } from './audit';
import { getAdminPool } from './db';

export class GiftCodeServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'GiftCodeServiceError';
  }
}

interface GiftCodeRow {
  code: string;
  description: string;
  days_granted: number;
  max_uses: number;
  used_count: number;
  expires_at: Date | string | null;
  is_active: boolean;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapGiftCodeRow(row: GiftCodeRow): GiftCodeRecord {
  return {
    code: row.code,
    description: row.description,
    daysGranted: row.days_granted,
    maxUses: row.max_uses,
    usedCount: row.used_count,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    isActive: row.is_active,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function parseExpiresAt(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null || raw.trim() === '') return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new GiftCodeServiceError(400, 'VALIDATION_FAILED', 'Ngày hết hạn không hợp lệ.');
  }
  return parsed.toISOString();
}

export async function listGiftCodes(): Promise<GiftCodeRecord[]> {
  const res = await getAdminPool().query<GiftCodeRow>(
    `SELECT code, description, days_granted, max_uses, used_count,
            expires_at, is_active, created_by, created_at, updated_at
       FROM gift_codes
      ORDER BY created_at DESC, code ASC`,
  );
  return res.rows.map(mapGiftCodeRow);
}

export async function createGiftCode(
  input: z.infer<typeof CreateGiftCodeSchema>,
  actor: AdminUser,
): Promise<GiftCodeRecord> {
  const expiresAtIso = parseExpiresAt(input.expiresAt);
  try {
    const res = await getAdminPool().query<GiftCodeRow>(
      `INSERT INTO gift_codes (
         code, description, days_granted, max_uses, expires_at, is_active, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING code, description, days_granted, max_uses, used_count,
                 expires_at, is_active, created_by, created_at, updated_at`,
      [
        input.code,
        input.description,
        input.daysGranted,
        input.maxUses,
        expiresAtIso,
        input.isActive,
        actor.email,
      ],
    );
    const created = mapGiftCodeRow(res.rows[0]!);
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_GIFT_CODE',
      targetType: 'gift_codes',
      targetId: created.code,
      metadata: {
        daysGranted: created.daysGranted,
        maxUses: created.maxUses,
        expiresAt: created.expiresAt,
      },
    });
    return created;
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      throw new GiftCodeServiceError(409, 'DUPLICATE_CODE', `Mã "${input.code}" đã tồn tại.`);
    }
    throw err;
  }
}

export async function updateGiftCode(
  rawCode: string,
  input: z.infer<typeof UpdateGiftCodeSchema>,
  actor: AdminUser,
): Promise<GiftCodeRecord> {
  const code = normalizeGiftCodeValue(decodeURIComponent(rawCode));
  const existingRes = await getAdminPool().query<GiftCodeRow>(
    `SELECT code, description, days_granted, max_uses, used_count,
            expires_at, is_active, created_by, created_at, updated_at
       FROM gift_codes
      WHERE code = $1`,
    [code],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    throw new GiftCodeServiceError(404, 'NOT_FOUND', `Không tìm thấy mã quà tặng ${code}.`);
  }

  const nextExpires =
    input.expiresAt === undefined
      ? existing.expires_at
      : parseExpiresAt(input.expiresAt);

  const res = await getAdminPool().query<GiftCodeRow>(
    `UPDATE gift_codes
        SET description = $2,
            days_granted = $3,
            max_uses = $4,
            expires_at = $5,
            is_active = $6,
            updated_at = now()
      WHERE code = $1
      RETURNING code, description, days_granted, max_uses, used_count,
                expires_at, is_active, created_by, created_at, updated_at`,
    [
      code,
      input.description ?? existing.description,
      input.daysGranted ?? existing.days_granted,
      input.maxUses ?? existing.max_uses,
      nextExpires,
      input.isActive ?? existing.is_active,
    ],
  );
  const updated = mapGiftCodeRow(res.rows[0]!);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_GIFT_CODE',
    targetType: 'gift_codes',
    targetId: updated.code,
    metadata: {
      isActive: updated.isActive,
      maxUses: updated.maxUses,
      daysGranted: updated.daysGranted,
    },
  });
  return updated;
}
