import 'server-only';
import { getAdminPool } from './db';
import { recordAdminAuditLog } from './audit';
import {
  COST_LEDGER_INPUT_SCHEMA,
  type MarketingCostCategory,
  type MarketingCostInput,
  type MarketingCostLedgerItem,
  type MarketingDataOrigin,
  type MarketingLedgerChannel,
} from '../marketing-cost-contract';

export class MarketingCostServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'MarketingCostServiceError';
  }
}

interface RawCostRow {
  id: string;
  period_month: string;
  period_start: string | Date;
  period_end: string | Date;
  data_origin: string;
  cost_category: string;
  channel_group: string;
  utm_campaign: string | null;
  utm_source: string | null;
  title: string;
  amount_vnd: string | number;
  notes: string | null;
  created_by: string;
  updated_by: string;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIsoDateOnly(val: string | Date): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toIsoTimestamp(val: string | Date): string {
  if (val instanceof Date) return val.toISOString();
  return new Date(val).toISOString();
}

function mapCostRow(row: RawCostRow): MarketingCostLedgerItem {
  return {
    id: row.id,
    periodMonth: row.period_month,
    periodStart: toIsoDateOnly(row.period_start),
    periodEnd: toIsoDateOnly(row.period_end),
    dataOrigin: row.data_origin as MarketingDataOrigin,
    costCategory: row.cost_category as MarketingCostCategory,
    channelGroup: row.channel_group as MarketingLedgerChannel,
    utmCampaign: row.utm_campaign,
    utmSource: row.utm_source,
    title: row.title,
    amountVnd: Number(row.amount_vnd ?? 0),
    notes: row.notes,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

export async function listMarketingCostEntries(filters?: {
  dataOrigin?: string | null;
  periodMonth?: string | null;
  costCategory?: string | null;
}): Promise<MarketingCostLedgerItem[]> {
  const pool = getAdminPool();
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters?.dataOrigin && filters.dataOrigin !== 'all') {
    params.push(filters.dataOrigin);
    clauses.push(`data_origin = $${params.length}`);
  }
  if (filters?.periodMonth && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(filters.periodMonth)) {
    params.push(filters.periodMonth);
    clauses.push(`period_month = $${params.length}`);
  }
  if (filters?.costCategory && filters.costCategory !== 'all') {
    params.push(filters.costCategory);
    clauses.push(`cost_category = $${params.length}`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  try {
    const res = await pool.query<RawCostRow>(
      `SELECT
         id,
         period_month,
         period_start,
         period_end,
         data_origin,
         cost_category,
         channel_group,
         utm_campaign,
         utm_source,
         title,
         amount_vnd,
         notes,
         created_by,
         updated_by,
         created_at,
         updated_at
       FROM marketing_cost_ledger
       ${whereSql}
       ORDER BY period_month DESC, created_at DESC`,
      params,
    );
    return res.rows.map(mapCostRow);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === '42P01') return [];
    throw error;
  }
}

export async function createMarketingCostEntry(
  rawInput: unknown,
  actor: { email: string; role: string },
): Promise<MarketingCostLedgerItem> {
  const input: MarketingCostInput = COST_LEDGER_INPUT_SCHEMA.parse(rawInput);
  const pool = getAdminPool();

  const res = await pool.query<RawCostRow>(
    `SELECT * FROM upsert_marketing_cost_entry($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      null,
      input.periodMonth,
      input.dataOrigin,
      input.costCategory,
      input.channelGroup,
      input.utmCampaign ?? null,
      input.utmSource ?? null,
      input.title,
      input.amountVnd,
      input.notes ?? null,
      actor.email,
    ],
  );
  const row = res.rows[0];
  if (!row) {
    throw new MarketingCostServiceError('INTERNAL_ERROR', 'Không thể tạo khoản chi mới.', 500);
  }

  const mapped = mapCostRow(row);
  await recordAdminAuditLog(
    {
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_MARKETING_COST',
      targetType: 'marketing_cost_ledger',
      targetId: mapped.id,
      metadata: {
        periodMonth: mapped.periodMonth,
        dataOrigin: mapped.dataOrigin,
        costCategory: mapped.costCategory,
        channelGroup: mapped.channelGroup,
        utmCampaign: mapped.utmCampaign,
        amountVnd: mapped.amountVnd,
        title: mapped.title,
      },
    },
    pool,
  );

  return mapped;
}

export async function updateMarketingCostEntry(
  id: string,
  rawInput: unknown,
  actor: { email: string; role: string },
): Promise<MarketingCostLedgerItem> {
  const input: MarketingCostInput = COST_LEDGER_INPUT_SCHEMA.parse(rawInput);
  const pool = getAdminPool();

  try {
    const res = await pool.query<RawCostRow>(
      `SELECT * FROM upsert_marketing_cost_entry($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        input.periodMonth,
        input.dataOrigin,
        input.costCategory,
        input.channelGroup,
        input.utmCampaign ?? null,
        input.utmSource ?? null,
        input.title,
        input.amountVnd,
        input.notes ?? null,
        actor.email,
      ],
    );
    const row = res.rows[0];
    if (!row) {
      throw new MarketingCostServiceError('NOT_FOUND', 'Không tìm thấy khoản chi.', 404);
    }

    const mapped = mapCostRow(row);
    await recordAdminAuditLog(
      {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'UPDATE_MARKETING_COST',
        targetType: 'marketing_cost_ledger',
        targetId: mapped.id,
        metadata: {
          periodMonth: mapped.periodMonth,
          dataOrigin: mapped.dataOrigin,
          costCategory: mapped.costCategory,
          channelGroup: mapped.channelGroup,
          utmCampaign: mapped.utmCampaign,
          amountVnd: mapped.amountVnd,
          title: mapped.title,
        },
      },
      pool,
    );

    return mapped;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P0002') {
      throw new MarketingCostServiceError('NOT_FOUND', 'Không tìm thấy khoản chi để cập nhật.', 404);
    }
    throw error;
  }
}

export async function deleteMarketingCostEntry(
  id: string,
  actor: { email: string; role: string },
): Promise<boolean> {
  const pool = getAdminPool();
  const existing = await pool.query<RawCostRow>(
    `SELECT
       id, period_month, period_start, period_end, data_origin, cost_category,
       channel_group, utm_campaign, utm_source, title, amount_vnd, notes,
       created_by, updated_by, created_at, updated_at
     FROM marketing_cost_ledger
     WHERE id = $1`,
    [id],
  );
  const snapshot = existing.rows[0];
  if (!snapshot) {
    throw new MarketingCostServiceError('NOT_FOUND', 'Không tìm thấy khoản chi để xóa.', 404);
  }

  try {
    await pool.query(`SELECT delete_marketing_cost_entry($1)`, [id]);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P0002') {
      throw new MarketingCostServiceError('NOT_FOUND', 'Không tìm thấy khoản chi để xóa.', 404);
    }
    throw error;
  }

  await recordAdminAuditLog(
    {
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_MARKETING_COST',
      targetType: 'marketing_cost_ledger',
      targetId: id,
      metadata: {
        periodMonth: snapshot.period_month,
        dataOrigin: snapshot.data_origin,
        costCategory: snapshot.cost_category,
        amountVnd: Number(snapshot.amount_vnd ?? 0),
        title: snapshot.title,
      },
    },
    pool,
  );

  return true;
}
