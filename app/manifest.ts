import type { MetadataRoute } from 'next';
import { loadBusinessProfile } from '@/lib/business-profile.server';
import { uiColors } from '@/lib/ui-theme';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const profile = await loadBusinessProfile();
  const colors = uiColors(profile);
  return {
    name: `${profile.displayName} — Quản lý vận hành`,
    short_name: profile.displayName,
    description: `${profile.description}. ${profile.tagline}`,
    start_url: '/dashboard',
    orientation: 'portrait-primary',
    display: 'standalone',
    display_override: ['standalone', 'fullscreen'],
    background_color: colors.canvas,
    theme_color: colors.primary,
    icons: [
      { src: '/icon.png', sizes: '512x512', type: 'image/png' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
