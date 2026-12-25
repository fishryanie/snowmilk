import { expect, test } from 'bun:test';
import { buildReceiptImport, parseReceiptText, type BillItem } from './receipt-draft';
import { receiptImportSchema } from './validators/receipt';

const sample = `Cửa hàng thử
HÓA ĐƠN BÁN HÀNG
Số hóa đơn: HD123.01
Ngày 20 tháng 12 năm 2025
Tên hàng          SL      ĐVT              Thành tiền
Sữa 3 bông hồng Carnation Extra 385gr - 48lon/T
23.000                   3        lon                 69,000
Bột Matcha QOA 500gr*20gói
Gói
365,000                  1       500gr               365,000
Tiền hàng:                  434,000
Giảm giá:                           0
Tổng cộng:                  434,000
Tiền mặt:                   434,000`;
const matcha: BillItem = {
  id: 'a'.repeat(24),
  name: 'Bột matcha QOA',
  code: 'NL001',
  isActive: true,
  purchaseUnit: 'gói',
  packageQuantity: 0.5,
  costUnit: 'kg',
};
const id = 'd'.repeat(64);

test('reads a two-line POS receipt with a printed price multiplier and short date', () => {
  const bill = parseReceiptText(
    `Shop uy tín #8
Nguyên Liệu Pha Chế Như Ý
HÓA ĐƠN TẠM TÍNH
FTVZYB - 20/12/26 17:35
Đơn giá SL T.tiền
1. Whipping Cream Anchor
145.000 x12 1.740.000
2. Sữa đặc Tài Lộc thùng - thùng
550.000 xI 550.000
Tổng cộng 13SP 2.290.000 đ
Chưa thanh toán 2.290.000 đ`,
    [],
    '2026-12-25',
  );
  expect(bill).toMatchObject({
    supplier: 'Nguyên Liệu Pha Chế Như Ý',
    invoiceNumber: 'FTVZYB',
    purchaseDate: '2026-12-20',
    totalAmount: 2290000,
  });
  expect(bill.lines).toHaveLength(2);
  expect(bill.lines[0]).toMatchObject({ itemName: 'Whipping Cream Anchor', packageCount: 12, totalAmount: 1740000, purchaseUnit: null });
  expect(bill.lines[1]).toMatchObject({ itemName: 'Sữa đặc Tài Lộc thùng', purchaseUnit: 'thùng', packageCount: 1, totalAmount: 550000 });
});

test('keeps multipliers separate from pack sizes and checks the printed total', () => {
  const bill = parseReceiptText(
    `Ngày 20/12/26
Đơn giá SL T.tiền
1. Sữa hộp x12 10.000 × 2 19.000
2. Trà 1000X150 150.000`,
    [],
    '2026-12-19',
  );
  expect(bill.purchaseDate).toBeNull();
  expect(bill.lines[0]).toMatchObject({ itemName: 'Sữa hộp x12', packageCount: 2, totalAmount: 19000 });
  expect(bill.lines[0].warnings[0]).toContain('Đơn giá');
  expect(bill.lines[1]).toMatchObject({ itemName: 'Trà', packageCount: 150, totalAmount: 150000 });
});

test('only interprets ambiguous OCR digits when the printed amounts confirm the quantity', () => {
  for (const quantity of ['x1', 'xI', 'xl']) {
    const bill = parseReceiptText('Đơn giá SL T.tiền\nSữa đặc\n550.000 ' + quantity + ' 550.000', []);
    expect(bill.lines[0].packageCount).toBe(1);
  }
  expect(() => parseReceiptText('Đơn giá SL T.tiền\nSữa đặc\n550.000 xI 1.100.000', [])).toThrow('Chưa đọc được');
});

test('uses purchased packs instead of carton quantities and builds a valid mixed import', () => {
  const bill = parseReceiptText(sample, [matcha]);
  expect(bill).toMatchObject({ purchaseDate: '2025-12-20', supplier: 'Cửa hàng thử', invoiceNumber: 'HD123.01', totalAmount: 434000 });
  expect(bill.lines).toHaveLength(2);
  expect(bill.lines[0]).toMatchObject({ packageCount: 3, purchaseUnit: 'lon', packageQuantity: 385, costUnit: 'g', totalAmount: 69000 });
  expect(bill.lines[1]).toMatchObject({ packageCount: 1, purchaseUnit: 'gói', packageQuantity: 500, costUnit: 'g', totalAmount: 365000 });
  const input = receiptImportSchema.parse(buildReceiptImport(id, bill, 'sales_revenue'));
  expect(input.lines[0]).toMatchObject({ source: 'new', saveToCatalog: true, note: 'Hóa đơn HD123.01', purchaseDate: new Date('2025-12-20T05:00:00Z') });
  expect(input.lines[1]).toMatchObject({ source: 'existing', ingredientId: matcha.id, totalAmount: 365000 });
});

test('does not merge different sizes, units, inactive items or ambiguous matches', () => {
  for (const items of [
    [{ ...matcha, packageQuantity: 1 }],
    [{ ...matcha, purchaseUnit: 'thùng' }],
    [{ ...matcha, isActive: false }],
    [matcha, { ...matcha, id: 'f'.repeat(24) }],
  ]) {
    expect(parseReceiptText(sample, items).lines[1].ingredientId).toBeNull();
  }
});

test('reads inline items with quantity before price and keeps the stated discount separate', () => {
  const bill = parseReceiptText(
    `Ngày 09/11/2025
Tên hàng ĐVT SL Đơn giá Thành tiền
1. Sữa tươi 1L chai 2 30.000 60.000
2. Đường trắng 1kg 3 gói 20,000 60,000
Giảm giá 10,000
Tổng cộng 110.000 đ`,
    [],
  );
  expect(bill.purchaseDate).toBe('2025-11-09');
  expect(bill.totalAmount).toBe(110000);
  expect(bill.lines[0]).toMatchObject({ itemName: 'Sữa tươi 1L', purchaseUnit: 'chai', packageCount: 2, totalAmount: 60000 });
  expect(bill.lines[1]).toMatchObject({ itemName: 'Đường trắng 1kg', purchaseUnit: 'gói', packageCount: 3, totalAmount: 60000 });
});

test('supports a quantity and a final amount without a printed unit price', () => {
  const bill = parseReceiptText('Tên hàng SL ĐVT Thành tiền\nĐường 1kg 2 gói 34.000\nTổng cộng 34.000', []);
  expect(bill.lines[0]).toMatchObject({ packageCount: 2, purchaseUnit: 'gói', totalAmount: 34000 });
});

test('requires review when the date, packaging or amount is missing and rejects non-bills', () => {
  expect(() => parseReceiptText('Không có hàng', [])).toThrow('Chưa đọc được');
  const draft = parseReceiptText(sample, [], '2025-12-19');
  expect(draft.purchaseDate).toBeNull();
  expect(() => buildReceiptImport(id, draft, 'loan')).toThrow('ngày nhập');
  draft.purchaseDate = '2025-12-19';
  draft.lines[0].purchaseUnit = null;
  expect(() => buildReceiptImport(id, draft, 'loan')).toThrow('dòng 1');
  draft.lines[0].totalAmount = null;
  expect(() => buildReceiptImport(id, draft, 'loan')).toThrow('thành tiền');
});
