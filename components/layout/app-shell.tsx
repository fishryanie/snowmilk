'use client';

import { OutlineIcon } from '@/components/common/outline-icon';
import { Button, Layout } from 'antd';
import { MilkWave, ShopLogo } from '@/components/common/shop-logo';
import { usePathname } from 'next/navigation';
import {
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { DashboardShortcuts, PrimaryNavigation, SectionNavigation } from '@/components/layout/app-navigation';
import { resolveNavigation, navigationAreas } from '@/lib/app-navigation';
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
      <ShopLogo name={profile.displayName} variant={compact ? 'compact' : 'horizontal'} />
    </div>
  );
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

export function AppShell({
  children,
  businessProfile = DEFAULT_BUSINESS_PROFILE,
  v2OperationsEnabled = false,
}: PropsWithChildren<{
  businessProfile?: BusinessProfile;
  v2OperationsEnabled?: boolean;
}>) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  useMobileViewportHandling();
  useSelectDropdownScrollGuard();

  const current = resolveNavigation(pathname);
  const dashboard = pathname === '/dashboard';
  const currentArea = navigationAreas.find(({ id }) => id === current?.areaId);
  const primaryNavigation = {
    areas: navigationAreas,
    activeArea: current?.areaId,
    pathname,
    v2Enabled: v2OperationsEnabled,
  };

  return (
    <Layout className='app-layout'>
      <Sider
        width={220}
        collapsedWidth={76}
        collapsed={collapsed}
        theme='light'
        className='app-sider'
        id='desktop-navigation'
      >
        <Brand compact={collapsed} profile={businessProfile} />
        <PrimaryNavigation {...primaryNavigation} compact={collapsed} />
        <div className='sider-wave'><MilkWave /></div>
      </Sider>
      <Layout>
        <Header className='app-header'>
          <Button
            type='text'
            className='header-menu-button'
            icon={<OutlineIcon name='sidebar' />}
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            aria-controls='desktop-navigation'
            aria-expanded={!collapsed}
          />
          {currentArea ? (
            <SectionNavigation key={pathname} area={currentArea} pathname={pathname} v2Enabled={v2OperationsEnabled} />
          ) : null}
          {(collapsed || businessProfile.displayName !== DEFAULT_BUSINESS_PROFILE.displayName) && (
            <span className='header-store'>{businessProfile.displayName}</span>
          )}
          {dashboard && <DashboardShortcuts v2Enabled={v2OperationsEnabled} />}
        </Header>
        <Content className='app-content'>{children}</Content>
      </Layout>
    </Layout>
  );
}
