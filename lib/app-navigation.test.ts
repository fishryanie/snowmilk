import { expect, test } from 'bun:test';
import { resolveNavigation, visibleNavigationAreas } from '@/lib/app-navigation';
import { roleCan } from '@/lib/auth/permissions';

test('the owner has five primary areas with a daily-work destination for each', () => {
  const areas = visibleNavigationAreas(false, (permission) => roleCan('owner', permission));
  expect(areas.map(({ id, links }) => [id, links[0].href])).toEqual([
    ['overview', '/dashboard'],
    ['sales', '/sales'],
    ['purchases', '/purchases'],
    ['finance', '/expenses'],
    ['settings', '/storefront/settings'],
  ]);
  const finance = areas.find(({ id }) => id === 'finance');
  expect(finance?.links.map(({ href }) => href)).toEqual(['/expenses', '/finance', '/equipment']);
  expect(finance?.more).toEqual([]);
});

test('area links use the first permitted route when the default route is unavailable', () => {
  const canRead = (permission: Parameters<typeof roleCan>[1]) => roleCan('viewer', permission);
  const viewerAreas = visibleNavigationAreas(true, canRead);
  expect(viewerAreas.find(({ id }) => id === 'overview')?.links.map(({ href }) => href)).toEqual(['/dashboard', '/reports']);
  expect(viewerAreas.some(({ id }) => id === 'finance')).toBe(false);
  expect(viewerAreas.find(({ id }) => id === 'settings')?.links.map(({ href }) => href)).toEqual(['/storefront/settings']);
  expect(visibleNavigationAreas(false, canRead).some(({ id }) => id === 'finance')).toBe(false);
});

test('deep links select their area without matching unrelated path prefixes', () => {
  expect(resolveNavigation('/')).toMatchObject({ areaId: 'overview' });
  expect(resolveNavigation('/zalo/settings')).toMatchObject({ areaId: 'sales', route: { href: '/zalo' } });
  expect(resolveNavigation('/storefront/settings')).toMatchObject({ areaId: 'settings' });
  expect(resolveNavigation('/settings')).toBeUndefined();
  expect(resolveNavigation('/equipment')).toMatchObject({ areaId: 'finance' });
  expect(resolveNavigation('/sales-other')).toBeUndefined();
});
