import { SiteFooter } from '../../components/SiteFooter';
import { SiteHeader } from '../../components/SiteHeader';
import { AuthProvider } from '../../components/auth/AuthProvider';

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <AuthProvider>
      <SiteHeader />
      {children}
      <SiteFooter defaultHotline={process.env.SITE_HOTLINE} defaultAddress={process.env.SITE_ADDRESS} />
    </AuthProvider>
  );
}
