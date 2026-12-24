import assert from 'node:assert/strict';
import type { Window } from 'happy-dom';
import { grossMarginBand, marginBands } from '../lib/formatters';
import { onlineFields } from '../lib/product-catalog';
import { batchSchema } from '../lib/validators/resources';
import { productOnboardingSchema } from '../lib/validators/product-onboarding';

const window = globalThis.window as unknown as Window;
Object.assign(globalThis, {
  self: window, FileReader: window.FileReader,
  HTMLBodyElement: window.HTMLBodyElement, HTMLHtmlElement: window.HTMLHtmlElement,
});
const React = await import('react');
const { act } = React;
const { createRoot } = await import('react-dom/client');
const { App } = await import('antd');
const { ProductOnboardingWorkspace } = await import('../components/products/product-onboarding-workspace');
const { GoodsPage } = await import('../components/ingredients/goods-page');
const raw = {
  _id: '507f1f77bcf86cd799439013', name: 'Sữa bò', code: 'NL001', category: 'Nguyên liệu',
  isActive: true, averageUnitCost: 20000, costUnit: 'lít',
};
const batch = {
  _id: '507f1f77bcf86cd799439014', name: 'Sữa nền', code: 'BTP001', category: 'Bán thành phẩm',
  isActive: true, averageUnitCost: 25, costUnit: 'ml', yieldQuantity: 800, note: '',
  components: [{ ingredientId: raw._id, quantity: 1, unit: 'lít' }],
};
const product = {
  ...onlineFields({
    status: 'available',
    category: 'Món lạnh',
    maxToppings: null,
    imageUrl: '/images/milk-jar.svg',
    toppings: [{ id: 'oreo', name: 'Oreo', price: 1000, available: true }],
  }),
  _id: '507f1f77bcf86cd799439012',
  name: 'Flan',
  code: 'SP-001',
  groupName: 'Bánh',
  sellingPrice: 25000,
  revision: 3,
  isActive: true,
};
const milkProducts = Array.from({ length: 26 }, (_, index) => ({
  ...product,
  _id: 'milk-' + index,
  code: 'SUA-' + index,
  name: 'Sữa tươi ' + index,
  imageUrl: '',
  groupName: 'Sữa',
  productMode: 'composed',
  ingredientItems: [{ ingredientId: batch._id, quantity: 200, unit: 'ml' }],
  fullCost: 10000 + index * 100,
  hasCostWarning: index === 25,
}));
const data = { products: [product, ...milkProducts], groups: ['Bánh', 'Sữa', 'Đồ ăn sáng / Healthy'], ingredients: [raw, batch], toppingRanking: { ranking: [] } };
const writes: unknown[] = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (url, init) => {
  if (url === '/api/ingredients' && init?.method === 'POST') {
    const saved = batchSchema.parse(JSON.parse(String(init.body)));
    assert.equal(saved.yieldQuantity, undefined);
    const created = { ...batch, ...saved, yieldEstimated: true, yieldQuantity: 1000, averageUnitCost: 20, code: 'BTP002', _id: '507f1f77bcf86cd799439015' };
    data.ingredients.push(created);
    return Response.json({ success: true, data: created });
  }
  if (url === '/api/ingredients?limit=500') return Response.json({ success: true, data: [raw] });
  if (url === '/api/ingredients?view=batches') return Response.json({ success: true, data: data.ingredients });
  if (url === '/api/ingredients/' + batch._id && init?.method === 'PUT') {
    writes.push(JSON.parse(String(init.body)));
    return Response.json({ success: true, data: batch });
  }
  if (init?.method === 'PUT') {
    assert.equal(url, '/api/product-onboarding/' + product._id);
    writes.push(JSON.parse(String(init.body)));
  } else assert.equal(url, '/api/product-onboarding');
  return Response.json({ success: true, data, message: 'Đã lưu' });
}) as typeof fetch;
const root = createRoot(document.body.appendChild(document.createElement('div')) as unknown as HTMLElement);
async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 70));
  });
}
async function fill(selector: string, value: string) {
  const input = window.document.querySelector(selector);
  assert.ok(input, selector);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  await settle();
}
async function click(label: string) {
  const button = [...window.document.querySelectorAll('button')].find(
    element => element.textContent?.trim() === label,
  );
  assert.ok(button, label);
  await act(async () => button.click());
  await settle();
}
async function openEditorTab(label: string, selector = '.product-editor-tabs') {
  const tab = [...window.document.querySelectorAll(selector + ' [role=tab]')].find(item => item.textContent === label);
  assert.ok(tab, label);
  await act(async () => (tab as unknown as HTMLElement).click());
  await settle();
  assert.equal(tab.getAttribute('aria-selected'), 'true');
}
try {
  await act(async () =>
    root.render(
      <App>
        <ProductOnboardingWorkspace />
      </App>,
    ),
  );
  await settle();
  assert.ok(document.body.textContent?.includes('Đang bán online'));
  const catalogRows = () => [...document.querySelectorAll('.catalog-table tbody tr')];
  await openEditorTab('Công thức', '.product-management-tabs');
  assert.match(document.body.textContent ?? '', /26 sản phẩm/);
  assert.equal(catalogRows().length, 1);
  assert.match(catalogRows()[0].querySelector('.catalog-name')?.textContent ?? '', /Sữa nền/);
  assert.equal(catalogRows()[0].querySelectorAll('.catalog-actions button').length, 2);
  await click('Giá vốn/mẻ');
  assert.equal(document.querySelector('.batch-catalog th[aria-sort]')?.getAttribute('aria-sort'), 'ascending');
  await click('Sửa');
  const batchModal = [...window.document.querySelectorAll('.ant-modal')].find(el => el.textContent?.includes('Sửa bán thành phẩm'));
  assert.match(batchModal?.textContent ?? '', /26 sản phẩm/);
  const cancel = [...batchModal!.querySelectorAll('button')].find(btn => btn.textContent === 'Hủy');
  assert.ok(cancel);
  await act(async () => cancel.click());
  await settle();
  await openEditorTab('Nhóm sản phẩm', '.product-management-tabs');
  const groups = [...document.querySelectorAll('.product-group-row')];
  assert.equal(groups.length, 3);
  for (const row of groups) {
    const remove = [...row.querySelectorAll('button')].find(button => button.textContent === 'Xóa');
    assert.ok(remove);
    assert.equal(remove.disabled, !row.textContent?.includes('Đồ ăn sáng / Healthy'));
  }
  await click('1 sản phẩm →');
  assert.equal(catalogRows().length, 1);
  assert.match(catalogRows()[0].textContent ?? '', /Flan/);
  await click('Xóa lọc');
  assert.equal(catalogRows().length, 25);
  const next = document.querySelector<HTMLButtonElement>('.ant-pagination-next button');
  assert.ok(next);
  await act(async () => next.click());
  await settle();
  assert.equal(catalogRows().length, 2);
  await click('Cần kiểm tra giá vốn 1');
  assert.equal(catalogRows().length, 1);
  assert.match(catalogRows()[0].textContent ?? '', /Sữa tươi 25/);
  await click('Xóa lọc');
  await click('Giá vốn');
  assert.match(catalogRows()[0].textContent ?? '', /Sữa tươi 0/);
  await click('Giá vốn');
  assert.match(catalogRows()[0].textContent ?? '', /Sữa tươi 25/);
  assert.equal(document.querySelector('th[aria-sort]')?.getAttribute('aria-sort'), 'descending');
  const margin = () => catalogRows()[0].querySelector('[data-label="Biên lãi gộp"]')?.textContent;
  await click('Biên lãi gộp');
  assert.equal(margin(), '50%');
  assert.deepEqual([-0.01, 0, 0.01, 0.399, 0.4, 0.499, 0.5, 0.75, null].map(grossMarginBand),
    [undefined, undefined, marginBands[0], marginBands[0], marginBands[1], marginBands[1], marginBands[2], marginBands[2], undefined]);
  assert.equal(new Set(marginBands.map(band => band.color)).size, 3);
  assert.deepEqual([...document.querySelectorAll('.catalog-margin-legend span')].map(node => node.textContent),
    ['Lời ít · dưới 40%', 'Lời vừa · 40% đến dưới 50%', 'Lời nhiều · từ 50%']);
  const chip = catalogRows()[0].querySelector<HTMLElement>('.catalog-margin-value');
  assert.equal(chip?.title, 'Lời nhiều · từ 50%');
  assert.ok(chip?.style.color);
  assert.equal(chip.style.color, catalogRows()[0].querySelector<HTMLElement>('[data-label="Lãi gộp"] span')?.style.color);
  await click('Biên lãi gộp');
  assert.equal(margin(), '60%');
  await click('Chưa lập công thức 1');
  assert.equal(margin(), '—');
  assert.equal(catalogRows()[0].querySelector('.catalog-margin-value'), null);
  assert.equal(catalogRows().length, 1);
  assert.match(catalogRows()[0].textContent ?? '', /Flan/);
  await click('Sửa');
  assert.equal(document.querySelector('.product-editor-tabs [aria-selected=true]')?.textContent, 'Công thức & bao bì');
  await openEditorTab('Menu online');
  assert.ok(document.body.textContent?.includes('Phân loại trên menu'));
  await fill('#online_badge', 'Mới');
  await openEditorTab('Công thức & bao bì');
  assert.ok(document.body.textContent?.includes('Thiết lập công thức sau'));
  assert.equal(document.querySelectorAll('.product-recipe-row').length, 0);
  await click('Lưu sản phẩm');
  assert.equal(writes.length, 1);
  const payload = productOnboardingSchema.parse(writes[0]);
  assert.equal(payload.expectedRevision, 3);
  assert.equal(payload.sellingPrice, 25000);
  assert.equal(payload.groupName, 'Bánh');
  assert.deepEqual(payload.online, { ...onlineFields(product), badge: 'Mới' });
  assert.equal(payload.deferCost, true);
  assert.equal('milkMl' in payload, false);
  assert.equal('extraCost' in payload, false);
  await settle();
  await click('Thêm sản phẩm');
  assert.equal(document.querySelector<HTMLInputElement>('#groupName')?.value, '');
  assert.ok(document.body.textContent?.includes('Giá vốn dự kiến'));
  assert.ok(document.querySelector('.ant-drawer')?.textContent?.includes('Ẩn khỏi app'));
  assert.equal(document.querySelector('#online_toppings_0_name'), null);
  assert.match(document.body.textContent ?? '', /Thành phần công thức/);
  assert.doesNotMatch(document.body.textContent ?? '', /Sữa tiệt trùng|Chi phí khác|Phí tiệt trùng/);
  assert.equal(document.querySelector('#milkMl, #extraCost'), null);
  await click('Thêm thành phần');
  assert.equal(document.querySelectorAll('.product-recipe-row').length, 3);
  const select = window.document.querySelector('.product-recipe-row .ant-select');
  assert.ok(select);
  await act(async () => { select.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, button: 0 })); });
  await settle();
  await click('Thêm bán thành phẩm');
  assert.ok(document.querySelector('.ant-modal input[placeholder="Để trống để tự ước tính"]'));
  await fill('.ant-modal input[placeholder*="Sữa nền"]', 'Sữa nấu');
  const rawSelect = window.document.querySelector('.ant-modal .product-recipe-row .ant-select');
  assert.ok(rawSelect);
  await act(async () => { rawSelect.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, button: 0 })); });
  await settle();
  const option = [...window.document.querySelectorAll('.ant-select-item-option')].findLast(item => item.textContent?.includes('Sữa bò'));
  assert.ok(option);
  await act(async () => (option as unknown as HTMLElement).click());
  await fill('.ant-modal input[placeholder="Lượng/mẻ"]', '1000');
  const preview = document.querySelector('.ant-modal .product-recipe-row')?.closest('.ant-modal')?.textContent ?? '';
  assert.match(preview, /Ước tính 1\.000 ml/);
  assert.match(preview, /20 ₫\/ml/);
  await click('Lưu bán thành phẩm');
  assert.match(document.querySelector('.product-recipe-row')?.textContent ?? '', /Sữa nấu/);
  await fill('#sellingPrice', '25000');
  await fill('#ingredientItems_0_quantity', '500');
  const metrics = () => [...document.querySelectorAll('.product-cost-summary dd')].map(el => el.textContent?.replace(/\s/g, ''));
  assert.deepEqual(metrics(), ['10.000₫', '15.000₫', '60%']);
  await openEditorTab('Menu online');
  await openEditorTab('Công thức & bao bì');
  assert.equal(document.querySelector<HTMLInputElement>('#ingredientItems_0_quantity')?.value, '500');
  await fill('#ingredientItems_0_quantity', '750');
  assert.deepEqual(metrics(), ['15.000₫', '10.000₫', '40%']);
  assert.match(document.body.textContent ?? '', /Giá vốn dùng sản lượng ước tính/);
  await act(async () => root.render(<App><GoodsPage /></App>));
  await settle();
  const tab = [...window.document.querySelectorAll('[role=tab]')].find(item => item.textContent === 'Bán thành phẩm');
  assert.ok(tab);
  await act(async () => (tab as unknown as HTMLElement).click());
  await settle();
  assert.match(document.body.textContent ?? '', /BTP001/);
  const editMeasured = window.document.querySelector('button[aria-label="Sửa Sữa nền"]');
  assert.ok(editMeasured);
  await act(async () => (editMeasured as unknown as HTMLElement).click());
  await settle();
  assert.match(document.body.textContent ?? '', /25 ₫\/ml/);
  await click('Lưu bán thành phẩm');
  const saved = batchSchema.parse(writes[1]);
  assert.deepEqual(saved.components, batch.components);
  assert.equal(saved.yieldQuantity, 800);
  const estimatedRow = [...window.document.querySelectorAll('tr')].find(row => row.textContent?.includes('BTP002'));
  assert.match(estimatedRow?.textContent ?? '', /Ước tính/);
  const editAuto = estimatedRow?.querySelector('.catalog-actions')?.querySelector('button');
  assert.ok(editAuto);
  await act(async () => editAuto.click());
  await settle();
  assert.equal(document.querySelector<HTMLInputElement>('.ant-modal input[placeholder="Để trống để tự ước tính"]')?.value, '');
  await fill('.ant-modal input[placeholder="Lượng/mẻ"]', '1500');
  assert.match(document.querySelector('.ant-modal')?.textContent ?? '', /Ước tính 1\.500 ml/);
  await click('Hủy');
  await click('Thêm bán thành phẩm');
  assert.ok(document.querySelector('.ant-modal input[placeholder="Để trống để tự ước tính"]'));
  console.log('PASS: batch catalog, preview, recipe round trip, product component rows');
  console.log('PASS: catalog pagination, filters, sorting, product editor, published fields, recipe deferral, hidden defaults');
} finally {
  await act(async () => root.unmount());
  globalThis.fetch = originalFetch;
  await window.happyDOM.abort();
}
process.exit(0);
