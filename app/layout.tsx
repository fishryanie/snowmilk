import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { AppShell } from '@/components/layout/app-shell';
import { Providers } from '@/components/providers';
import { loadBusinessProfile } from '@/lib/business-profile.server';
import { areV2OperationsEnabled } from '@/lib/v2/feature-flag';
import { palette, themeVariables } from '@/lib/ui-theme';
import './globals.css';

const sans = localFont({
  src: [
    { path: '../public/fonts/be-vietnam-regular.woff2', weight: '400' },
    { path: '../public/fonts/be-vietnam-semibold.woff2', weight: '600 800' },
  ],
  variable: '--font-be-vietnam',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const profile = await loadBusinessProfile();
  return {
    title: {
      default: `${profile.displayName} — Quản lý vận hành`,
      template: `%s — ${profile.displayName}`,
    },
    description: profile.description,
    // The object form also emits a status-bar-style tag. Let iOS own the bar.
    appleWebApp: true,
    other: {
      'apple-mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-title': profile.displayName,
    },
  };
}

export const viewport: Viewport = {
  initialScale: 1,
  interactiveWidget: 'resizes-content',
  viewportFit: 'cover',
  themeColor: [
    { media: '(max-width: 991px)', color: palette.sidebar },
    { media: '(min-width: 992px)', color: palette.canvas },
  ],
  colorScheme: 'light',
  width: 'device-width',
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const businessProfile = await loadBusinessProfile();
  const v2OperationsEnabled = areV2OperationsEnabled();
  return (
    <html lang='vi' className={sans.variable} style={themeVariables(businessProfile)}>
      <body>
        <div className='ios-status-bar' aria-hidden='true' />
        <AntdRegistry>
          <Providers businessProfile={businessProfile}>
            <AppShell
              businessProfile={businessProfile}
              v2OperationsEnabled={v2OperationsEnabled}
            >
              {children}
            </AppShell>
          </Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
