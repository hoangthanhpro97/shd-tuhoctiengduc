import { z } from 'zod';

export const MARKETING_DATA_ORIGINS = [
  'production',
  'demo',
  'test',
  'legacy_unclassified',
] as const;

export type MarketingDataOrigin = (typeof MARKETING_DATA_ORIGINS)[number];

export const MARKETING_COST_CATEGORIES = [
  'media_ads',
  'content_seo',
  'infra_ops',
  'staff_ops',
  'other_fixed',
] as const;

export type MarketingCostCategory = (typeof MARKETING_COST_CATEGORIES)[number];

export const MARKETING_LEDGER_CHANNELS = [
  'paid_ads',
  'organic_seo',
  'organic_geo',
  'social_organic',
  'referral',
  'direct',
  'all_channels',
] as const;

export type MarketingLedgerChannel = (typeof MARKETING_LEDGER_CHANNELS)[number];

export const MARKETING_COST_CATEGORY_LABELS: Record<MarketingCostCategory, string> = {
  media_ads: 'Chi phí Ads trực tiếp (Media)',
  content_seo: 'Sản xuất nội dung / SEO & GEO',
  infra_ops: 'Hạ tầng Server, Audio R2 & SaaS',
  staff_ops: 'Nhân sự vận hành & Tư vấn',
  other_fixed: 'Chi phí cố định khác',
};

export const MARKETING_CHANNEL_LABELS: Record<MarketingLedgerChannel, string> = {
  paid_ads: 'Trả phí (Paid/Ads)',
  organic_seo: 'Tìm kiếm tự nhiên (SEO)',
  organic_geo: 'Tìm kiếm AI (GEO/LLM)',
  social_organic: 'Mạng xã hội tự nhiên',
  referral: 'Giới thiệu / Đối tác',
  direct: 'Truy cập trực tiếp',
  all_channels: 'Phân bổ toàn hệ thống',
};

export const COST_LEDGER_INPUT_SCHEMA = z
  .object({
    periodMonth: z.string().trim().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/, 'Tháng phải đúng định dạng YYYY-MM'),
    dataOrigin: z.enum(MARKETING_DATA_ORIGINS).default('production'),
    costCategory: z.enum(MARKETING_COST_CATEGORIES),
    channelGroup: z.enum(MARKETING_LEDGER_CHANNELS).default('paid_ads'),
    utmCampaign: z
      .string()
      .trim()
      .max(128)
      .optional()
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null)),
    utmSource: z
      .string()
      .trim()
      .max(128)
      .optional()
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null)),
    title: z.string().trim().min(2, 'Tên khoản chi tối thiểu 2 ký tự').max(180),
    amountVnd: z.coerce
      .number()
      .int('Số tiền phải là số nguyên VNĐ')
      .min(0, 'Số tiền không được âm')
      .max(50_000_000_000, 'Số tiền vượt ngưỡng kiểm soát'),
    notes: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null)),
  })
  .strict();

export type MarketingCostInput = z.infer<typeof COST_LEDGER_INPUT_SCHEMA>;

export interface MarketingCostLedgerItem {
  id: string;
  periodMonth: string;
  periodStart: string;
  periodEnd: string;
  dataOrigin: MarketingDataOrigin;
  costCategory: MarketingCostCategory;
  channelGroup: MarketingLedgerChannel;
  utmCampaign: string | null;
  utmSource: string | null;
  title: string;
  amountVnd: number;
  notes: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export const PIPELINE_DISCLAIMER_LABEL =
  'Ước tính nội bộ theo kịch bản Hot Lead/PQL — không đồng nhất với doanh thu chốt hợp đồng trên One Center CRM.';

export const PIPELINE_PRODUCT_ASSUMPTIONS = {
  vang_lai: {
    key: 'vang_lai',
    label: 'Vãng lai / Nuôi dưỡng',
    unitTicketVnd: 2_500_000,
    conversionRate: 0.05,
  },
  online_a1_a2: {
    key: 'online_a1_a2',
    label: 'Online A1–A2 / Cấp tốc',
    unitTicketVnd: 8_500_000,
    conversionRate: 0.12,
  },
  ausbildung: {
    key: 'ausbildung',
    label: 'Ausbildung (Du học nghề)',
    unitTicketVnd: 48_000_000,
    conversionRate: 0.18,
  },
  section_18b: {
    key: 'section_18b',
    label: '§18b (Lao động lành nghề)',
    unitTicketVnd: 65_000_000,
    conversionRate: 0.15,
  },
} as const;
