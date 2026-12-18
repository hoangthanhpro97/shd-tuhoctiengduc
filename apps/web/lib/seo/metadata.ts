import type { Metadata } from 'next';

export const DEFAULT_SITE_URL = 'https://tuhoctiengduc.shdeducation.vn';
export const SITE_NAME = 'SHD Tự học tiếng Đức';
export const SITE_DEFAULT_TITLE = 'SHD Tự học tiếng Đức — Luyện thi ÖSD, Goethe & Diktat miễn phí';
export const SITE_DEFAULT_DESCRIPTION =
  'Nền tảng tự học tiếng Đức miễn phí 100% từ SHD: kho đề thi mô phỏng ÖSD B1/B2, Goethe-Zertifikat, telc Deutsch, nghe chép chính tả Diktat và bài mẫu Schreiben/Sprechen kèm lời giải SHD Kontext-Methode.';
export const DEFAULT_OG_IMAGE = '/logo-shd-tu-hoc-tieng-duc.png';

export const OSD_STABILITY_NOTE =
  'Chứng chỉ ÖSD (Áo) duy trì kỳ thi ổn định theo khung chuẩn CEFR quốc tế, bên cạnh các lựa chọn Goethe-Zertifikat và telc Deutsch tùy theo lịch thi, địa điểm tổ chức và yêu cầu hồ sơ từng thời điểm.';

export const EXAM_TRADEMARK_DISCLAIMER =
  'Miễn trừ thương hiệu: SHD Tự học tiếng Đức là nền tảng tự học tiếng Đức miễn phí và độc lập, không phải đơn vị trực thuộc hay đại diện ủy quyền của ÖSD, Goethe-Institut hoặc telc gGmbH. Các tên gọi ÖSD, Goethe-Zertifikat và telc thuộc quyền sở hữu của các chủ sở hữu tương ứng và chỉ được dùng để mô tả cấu trúc ôn luyện tham khảo.';

export const NOINDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
  googleBot: {
    index: false,
    follow: false,
  },
};

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_SITE_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_SITE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function normalizePathname(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed === '/') return '/';
  const [withoutHash] = trimmed.split('#');
  const [withoutQuery] = (withoutHash ?? '').split('?');
  const ensured = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  return ensured.length > 1 ? ensured.replace(/\/+$/u, '') : ensured;
}

export function toAbsoluteUrl(path: string): string {
  const trimmed = path.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const siteUrl = getSiteUrl();
  const normalized = normalizePathname(trimmed);
  return normalized === '/' ? siteUrl : `${siteUrl}${normalized}`;
}

function stripBrandSuffix(title: string): string {
  return title.replace(/\s*\|\s*SHD Tự [Hh]ọc [Tt]iếng Đức\s*$/u, '').trim();
}

export type PublicMetadataInput = {
  title: string;
  description: string;
  path: string;
  keywords?: readonly string[];
  noIndex?: boolean;
  type?: 'website' | 'article';
  useAbsoluteTitle?: boolean;
};

export function buildPublicMetadata(input: PublicMetadataInput): Metadata {
  const cleanTitle = stripBrandSuffix(input.title);
  const fullTitle =
    input.useAbsoluteTitle || cleanTitle === SITE_NAME
      ? input.title.trim()
      : `${cleanTitle} | ${SITE_NAME}`;
  const canonicalUrl = toAbsoluteUrl(input.path);
  const ogImageUrl = toAbsoluteUrl(DEFAULT_OG_IMAGE);
  const description = input.description.trim();

  return {
    title: input.useAbsoluteTitle ? { absolute: input.title.trim() } : cleanTitle,
    description,
    ...(input.keywords?.length ? { keywords: [...input.keywords] } : {}),
    alternates: {
      canonical: canonicalUrl,
      ...(input.noIndex
        ? {}
        : {
            languages: {
              'vi-VN': canonicalUrl,
              'x-default': canonicalUrl,
            },
          }),
    },
    openGraph: {
      type: input.type ?? 'website',
      locale: 'vi_VN',
      url: canonicalUrl,
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      images: [
        {
          url: ogImageUrl,
          alt: SITE_NAME,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [ogImageUrl],
    },
    robots: input.noIndex
      ? NOINDEX_ROBOTS
      : {
          index: true,
          follow: true,
        },
  };
}
