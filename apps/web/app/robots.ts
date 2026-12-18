import type { MetadataRoute } from 'next';
import { getSiteUrl } from '../lib/seo/metadata';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/lam-bai/', '/ket-qua/', '/tai-khoan', '/hoc-tap'],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
