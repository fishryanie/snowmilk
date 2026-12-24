import { expect, test } from 'bun:test';
import { resolveNavigation, navigationAreas as areas } from '@/lib/app-navigation';

test('navigation has independent primary areas with a daily-work destination for each', () => {
  expect(areas.map(({ id, links }) => [id, links[0].href])).toEqual([
    ['overview', '/dashboard'],
    ['income', '/income'],
    ['sales', '/storefront/orders'],
    ['zalo', '/zalo'],
    ['package', '/products'],
    ['purchases', '/purchases'],
    ['finance', '/expenses'],
    ['settings', '/storefront/settings'],
  ]);
  expect(areas.find(area => area.id === 'income')).toMatchObject({ label: 'Thu nhập' });
  const purchases = areas.find(({ id }) => id === 'purchases');
  expect(purchases?.links.map(({ href }) => href)).toEqual(['/purchases', '/ingredients']);
  expect(purchases?.more).toEqual([]);
  const finance = areas.find(({ id }) => id === 'finance');
  expect(finance?.label).toBe('Chi phí');
  expect(finance?.links.map(({ href }) => href)).toEqual(['/expenses']);
  expect(finance?.more).toEqual([]);
});

test('deep links select their area without matching unrelated path prefixes', () => {
  expect(resolveNavigation('/')).toMatchObject({ areaId: 'overview' });
  expect(resolveNavigation('/zalo/settings')).toMatchObject({ areaId: 'zalo', route: { href: '/zalo' } });
  expect(resolveNavigation('/storefront/settings')).toMatchObject({ areaId: 'settings' });
  expect(resolveNavigation('/settings')).toBeUndefined();
  expect(resolveNavigation('/equipment')).toBeUndefined();
  expect(resolveNavigation('/finance')).toBeUndefined();
  expect(resolveNavigation('/income')).toMatchObject({ areaId: 'income', route: { label: 'Thu nhập' } });
  expect(resolveNavigation('/sales')).toBeUndefined();
  expect(resolveNavigation('/income-other')).toBeUndefined();
});
