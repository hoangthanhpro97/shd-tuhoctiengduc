import { z } from 'zod';

export function normalizeGiftCodeValue(raw: string): string {
  return raw.trim().toUpperCase();
}

export const CreateGiftCodeSchema = z
  .object({
    code: z
      .string()
      .transform(normalizeGiftCodeValue)
      .pipe(
        z
          .string()
          .min(3, 'Mã quà tặng tối thiểu 3 ký tự.')
          .max(50, 'Mã quà tặng tối đa 50 ký tự.')
          .regex(/^[A-Z0-9_-]+$/u, 'Mã chỉ được chứa chữ IN HOA không dấu, số, - và _.'),
      ),
    description: z.string().trim().max(240).default(''),
    daysGranted: z.number().int().positive().max(3650),
    maxUses: z.number().int().positive().max(100000).default(100),
    expiresAt: z.string().trim().nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export const UpdateGiftCodeSchema = z
  .object({
    description: z.string().trim().max(240).optional(),
    daysGranted: z.number().int().positive().max(3650).optional(),
    maxUses: z.number().int().positive().max(100000).optional(),
    expiresAt: z.string().trim().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export interface GiftCodeRecord {
  code: string;
  description: string;
  daysGranted: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export function isGiftCodeUsable(
  item: Pick<GiftCodeRecord, 'isActive' | 'expiresAt' | 'usedCount' | 'maxUses'>,
  now = new Date(),
): boolean {
  if (!item.isActive) return false;
  if (item.usedCount >= item.maxUses) return false;
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= now.getTime()) return false;
  return true;
}
