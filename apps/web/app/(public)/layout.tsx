import { SiteFooter } from '../../components/SiteFooter';
import { SiteHeader } from '../../components/SiteHeader';
import { AuthProvider } from '../../components/auth/AuthProvider';
import { JsonLd } from '../../components/seo/JsonLd';
import { buildOrganizationAndWebsiteJsonLd } from '../../lib/seo/structured-data';

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <AuthProvider>
      <JsonLd id="shd-org-website-jsonld" data={buildOrganizationAndWebsiteJsonLd()} />
      <SiteHeader />
      {children}
      <SiteFooter defaultHotline={process.env.SITE_HOTLINE} defaultAddress={process.env.SITE_ADDRESS} />
    </AuthProvider>
  );
}
