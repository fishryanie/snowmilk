'use client';

import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import { Button, Layout, Space, Tag } from 'antd';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  useEffect,
  useState,
  type CSSProperties,
  type PropsWithChildren,
} from 'react';
import { PrimaryNavigation, SectionNavigation } from '@/components/layout/app-navigation';
import {
  CurrentAccessProvider,
  roleLabel,
  useCurrentAccess,
} from '@/components/v2/access-context';
import { resolveNavigation, visibleNavigationAreas } from '@/lib/app-navigation';
import {
  DEFAULT_BUSINESS_PROFILE,
  type BusinessProfile,
} from '@/lib/business-profile';

const { Header, Content, Sider } = Layout;

function Brand({
  compact = false,
  profile,
}: {
  compact?: boolean;
  profile: BusinessProfile;
}) {
  return (
    <div className={`brand${compact ? ' brand--compact' : ''}`}>
      <Image
        className='brand-logo'
        src='/cai-tiem-sua-logo.png'
        alt={profile.displayName}
        width={2172}
        height={724}
        loading='eager'
        unoptimized
      />
    </div>
  );
}

function useHeaderScrollState() {
  const [headerScrolled, setHeaderScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    const updateHeader = () => {
      frame = 0;
      const nextScrolled = window.scrollY > 20;
      setHeaderScrolled((current) => (current === nextScrolled ? current : nextScrolled));
    };
    const handleScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(updateHeader);
    };

    updateHeader();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return headerScrolled;
}

function useMobileViewportHandling() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const root = document.documentElement;
    let frame = 0;
    let revealFrame = 0;
    let keyboardOpen = false;
    let shouldRevealFocusedControl = false;
    let viewportBaseline = viewport.height;
    const isEditableControl = (element: Element | null): element is HTMLElement =>
      element instanceof HTMLElement &&
      (element.matches(
        'input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]',
      ) || element.closest('.ant-select') !== null);

    const revealFocusedControl = () => {
      revealFrame = 0;
      const activeControl = document.activeElement;
      if (!isEditableControl(activeControl)) return;
      const bounds = activeControl.getBoundingClientRect();
      const visibleTop = viewport.offsetTop + 16;
      const visibleBottom = viewport.offsetTop + viewport.height - 88;
      if (bounds.top < visibleTop || bounds.bottom > visibleBottom) {
        activeControl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };

    const updateViewport = () => {
      frame = 0;
      const activeControl = document.activeElement;
      const hasEditableFocus = isEditableControl(activeControl);
      const heightLoss = viewportBaseline - viewport.height;
      const nextKeyboardOpen = heightLoss > 120 && (hasEditableFocus || keyboardOpen);
      root.style.setProperty('--mobile-viewport-height', `${Math.round(viewport.height)}px`);
      root.style.setProperty(
        '--mobile-viewport-offset-top',
        `${Math.round(viewport.offsetTop)}px`,
      );
      root.classList.toggle('mobile-keyboard-open', nextKeyboardOpen);

      if (nextKeyboardOpen && (shouldRevealFocusedControl || !keyboardOpen)) {
        shouldRevealFocusedControl = false;
        window.cancelAnimationFrame(revealFrame);
        revealFrame = window.requestAnimationFrame(revealFocusedControl);
      }
      keyboardOpen = nextKeyboardOpen;
      if (!keyboardOpen && !hasEditableFocus) {
        viewportBaseline = Math.max(viewportBaseline, viewport.height);
      }
    };
    const scheduleUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(updateViewport);
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (!isEditableControl(event.target as Element | null)) return;
      viewportBaseline = Math.max(viewportBaseline, viewport.height);
      shouldRevealFocusedControl = true;
      scheduleUpdate();
    };
    const handleOrientationChange = () => {
      viewportBaseline = viewport.height;
      scheduleUpdate();
    };

    updateViewport();
    viewport.addEventListener('resize', scheduleUpdate);
    viewport.addEventListener('scroll', scheduleUpdate);
    window.addEventListener('orientationchange', handleOrientationChange);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', scheduleUpdate);
    return () => {
      viewport.removeEventListener('resize', scheduleUpdate);
      viewport.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('orientationchange', handleOrientationChange);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', scheduleUpdate);
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(revealFrame);
      root.classList.remove('mobile-keyboard-open');
      root.style.removeProperty('--mobile-viewport-height');
      root.style.removeProperty('--mobile-viewport-offset-top');
    };
  }, []);
}

function useSelectDropdownScrollGuard() {
  useEffect(() => {
    const hasOpenSelectDropdown = () =>
      document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)') !== null;
    const blockBackgroundScroll = (event: TouchEvent | WheelEvent) => {
      if (!hasOpenSelectDropdown() || !event.cancelable) return;
      event.preventDefault();
    };

    document.addEventListener('touchmove', blockBackgroundScroll, {
      capture: true,
      passive: false,
    });
    document.addEventListener('wheel', blockBackgroundScroll, {
      capture: true,
      passive: false,
    });
    return () => {
      document.removeEventListener('touchmove', blockBackgroundScroll, { capture: true });
      document.removeEventListener('wheel', blockBackgroundScroll, { capture: true });
    };
  }, []);
}

function AuthenticatedShell({
  children,
  pathname,
  businessProfile,
  v2OperationsEnabled,
  accessEnabled,
}: PropsWithChildren<{
  pathname: string;
  businessProfile: BusinessProfile;
  v2OperationsEnabled: boolean;
  accessEnabled: boolean;
}>) {
  const [collapsed, setCollapsed] = useState(false);
  const headerScrolled = useHeaderScrollState();
  useMobileViewportHandling();
  useSelectDropdownScrollGuard();

  const { access, loading, error, can } = useCurrentAccess();
  const current = resolveNavigation(pathname);
  const areas = visibleNavigationAreas(v2OperationsEnabled, (permission) => loading || can(permission));
  const currentArea = areas.find(({ id }) => id === current?.areaId);
  const primaryNavigation = {
    areas,
    activeArea: current?.areaId,
    pathname,
    v2Enabled: v2OperationsEnabled,
  };

  const profileStyles = {
    '--canvas': businessProfile.brandColors.cream,
    '--ink': businessProfile.brandColors.ink,
    '--brand': businessProfile.brandColors.terracotta,
    '--brand-soft': businessProfile.brandColors.terracotta === DEFAULT_BUSINESS_PROFILE.brandColors.terracotta
      ? '#e8f3ff'
      : `color-mix(in srgb, ${businessProfile.brandColors.terracotta} 10%, white)`,
    '--success': businessProfile.brandColors.green,
  } as CSSProperties;

  return (
    <Layout className='app-layout' style={profileStyles}>
      <Sider
        width={220}
        collapsedWidth={76}
        collapsed={collapsed}
        theme='dark'
        className='app-sider'
        id='desktop-navigation'
      >
        <Brand compact={collapsed} profile={businessProfile} />
        <PrimaryNavigation {...primaryNavigation} compact={collapsed} />
      </Sider>
      <Layout>
        <Header className={`app-header${headerScrolled ? ' is-scrolled' : ''}`}>
          <Space className='header-leading'>
            <Button
              type='text'
              className='header-menu-button'
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed((value) => !value)}
              aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
              aria-controls='desktop-navigation'
              aria-expanded={!collapsed}
            />
            <span className='header-page-title' aria-hidden='true'>
              {current?.route.title ?? current?.route.label}
            </span>
          </Space>
          {accessEnabled ? (
            <Tag color={error ? 'error' : access?.role === 'owner' ? 'gold' : 'default'}>
              {error ? 'Chưa rõ quyền' : roleLabel(access?.role)}
            </Tag>
          ) : null}
        </Header>
        <Content className='app-content'>
          {currentArea ? (
            <SectionNavigation key={pathname} area={currentArea} pathname={pathname} v2Enabled={v2OperationsEnabled} />
          ) : null}
          {children}
        </Content>
      </Layout>
    </Layout>
  );
}

export function AppShell({
  children,
  businessProfile = DEFAULT_BUSINESS_PROFILE,
  v2OperationsEnabled = false,
  authEnforced = false,
}: PropsWithChildren<{
  businessProfile?: BusinessProfile;
  v2OperationsEnabled?: boolean;
  authEnforced?: boolean;
}>) {
  const pathname = usePathname();
  const accessEnabled = v2OperationsEnabled || authEnforced;

  if (pathname.startsWith('/sign-in')) return children;

  return (
    <CurrentAccessProvider enabled={accessEnabled}>
      <AuthenticatedShell
        pathname={pathname}
        businessProfile={businessProfile}
        v2OperationsEnabled={v2OperationsEnabled}
        accessEnabled={accessEnabled}
      >
        {children}
      </AuthenticatedShell>
    </CurrentAccessProvider>
  );
}
