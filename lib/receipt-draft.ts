import type { ReceiptExtraction } from './validators/receipt';
import type { PurchaseFundingSource } from './purchase-funding';
import { isVietnamDateKey, vietnamDateKey } from './vietnam-date';

export type BillLine = ReceiptExtraction['lines'][number];
export type BillItem = {
  id?: string;
  _id?: string;
  name: string;
  code: string;
  isActive: boolean;
  purchaseUnit?: string;
  packageQuantity: number;
  costUnit: string;
};

function plain(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .trim();
}

const weight = /(\d+(?:[.,]\d+)?)\s*(kg|gr|gam|g|ml|lit|l)\b/;
const packing = /\b(lon|goi|chai|hu|tui|hop|thung|bao|cai|loc|bich|can|ly|vien|cuon|khay|bo|vi|kg|lit)\b/;
const money = /^(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:đ|₫|vnd)?$/i;
const vnd = (text: string) => Number(text.replace(/\D/g, ''));
const unitKey = (text: string) =>
  plain(text)
    .replace(/^(gr|gam)$/, 'g')
    .replace(/^lit$/, 'l');

function productKey(name: string) {
  return plain(name)
    .replace(/\s*[-*x]\s*\d+\s*(lon|goi|chai|hop|tui)(\/(t|thung))?$/, '')
    .replace(weight, ' ')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim();
}

function packSize(quantity: number, unit: string) {
  const key = unitKey(unit);
  if (key === 'kg') return quantity * 1000 + 'g';
  if (key === 'l') return quantity * 1000 + 'ml';
  return quantity + key;
}

// Only associate an unambiguous name and compatible pack. Never match on price alone.
export function matchBillItem(line: BillLine, items: BillItem[]) {
  const exact = items.filter(item => item.isActive && plain(item.name) === plain(line.itemName));
  const key = productKey(line.itemName);
  const candidates = exact.length ? exact : items.filter(item => item.isActive && line.packageQuantity && key && productKey(item.name) === key);
  const matches = candidates.filter(
    item =>
      (!line.purchaseUnit || !item.purchaseUnit || unitKey(item.purchaseUnit) === unitKey(line.purchaseUnit)) &&
      (!line.packageQuantity || packSize(line.packageQuantity, line.costUnit ?? '') === packSize(item.packageQuantity, item.costUnit)),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function parseColumns(row: string, hasQuantityColumn: boolean) {
  const tokens = row.replace(/\s+[₫đ]$/i, '').split(/\s+/);
  const last = tokens.pop();
  if (!last || !money.test(last)) return null;
  const totalAmount = vnd(last);
  // Match only the price and multiplier immediately before the total, not pack sizes in the name.
  const content = tokens.join(' ');
  const multiplier = content.match(/(?:^|\s)(\d[\d.,]*)\s*[x×]\s*([\dil]+(?:[.,]\d+)?)$/i);
  if (multiplier && money.test(multiplier[1])) {
    const price = vnd(multiplier[1]);
    const count = multiplier[2].replace(/[il]/gi, '1');
    const packageCount = Number(count.replace(',', '.'));
    // OCR may read x1 as xI or xl. Only correct it when the printed amounts agree.
    if (!packageCount || (count !== multiplier[2] && Math.round(price * packageCount) !== totalAmount)) return null;
    const name = content.slice(0, multiplier.index);
    return { before: name ? name.split(' ') : [], after: [], price, packageCount, totalAmount };
  }
  if (tokens.length < 2) return null;
  // A printed unit price can be on either side of the quantity, with a unit in between.
  const prices = tokens.flatMap((token, index) => (money.test(token) && vnd(token) >= 100 ? [index] : []));
  const priceIndex = prices.findLast(index => /[.,]/.test(tokens[index])) ?? prices.at(-1);
  if (priceIndex === undefined && !hasQuantityColumn) return null;
  const counts = tokens.flatMap((token, index) =>
    index !== priceIndex && Math.abs(index - (priceIndex ?? tokens.length)) <= 2 && /^\d+(?:[.,]\d+)?$/.test(token) ? [index] : [],
  );
  const price = priceIndex === undefined ? null : vnd(tokens[priceIndex]);
  const countAt = (index: number) => Number(tokens[index].replace(',', '.'));
  const countIndex = counts.findLast(index => price !== null && Math.round(countAt(index) * price) === totalAmount) ?? counts.at(-1);
  if (countIndex === undefined || !countAt(countIndex)) return null;

  const start = Math.min(priceIndex ?? tokens.length, countIndex);
  const before = tokens.slice(0, start);
  const after = tokens.slice(start).filter((_, i) => i + start !== priceIndex && i + start !== countIndex);
  return { before, after, price, packageCount: countAt(countIndex), totalAmount };
}

function parseRow(row: string, previous: string[], items: BillItem[], hasQuantityColumn: boolean): BillLine | null {
  const columns = parseColumns(row, hasQuantityColumn);
  if (!columns) return null;
  const { before, after, price, packageCount, totalAmount } = columns;
  const nameParts = before.length ? before : [...previous];
  const unitToken = (word: string) => packing.exec(plain(word))?.[0] === plain(word);
  // A wrapped name can include a trailing " - unit" on the same line.
  const suffix = nameParts.at(-1)?.match(/^(.+)\s+[-–—]\s+(\S+)$/);
  if (suffix && unitToken(suffix[2])) nameParts.splice(-1, 1, suffix[1], suffix[2]);
  if (nameParts.length > 1 && unitToken(nameParts.at(-1)!) && !after.some(unitToken)) after.unshift(nameParts.pop()!);
  const itemName = nameParts
    .join(' ')
    .replace(/^\d+[.)]?\s+/, '')
    .replace(/\s+[-–—]$/, '')
    .trim();
  if (!/\p{L}/u.test(itemName)) return null;
  const purchaseUnit = after.find(unitToken)?.toLowerCase() ?? null;
  const spec = weight.exec(plain(after.join(' ') + ' ' + itemName));
  const warnings: string[] = [];
  if (price !== null && Math.round(price * packageCount) !== totalAmount) warnings.push('Đơn giá nhân số lượng khác thành tiền. Kiểm tra giảm giá.');
  const line: BillLine = {
    itemName,
    ingredientId: null,
    purchaseUnit,
    packageCount,
    totalAmount,
    warnings,
    packageQuantity: spec ? Number(spec[1].replace(',', '.')) : null,
    costUnit: spec ? unitKey(spec[2]) : null,
    category: /\b(bao bi|ly nhua|ong hut|nap ly|tui dung)\b/.test(plain(itemName)) ? 'Bao bì' : 'Nguyên liệu',
  };
  const item = matchBillItem(line, items);
  line.ingredientId = item?.id ?? item?._id ?? null;
  if (!line.packageQuantity && purchaseUnit) {
    line.packageQuantity = 1;
    line.costUnit = purchaseUnit;
    if (!item) warnings.push('Không thấy quy cách. Đang tính theo đơn vị mua.');
  }
  return line;
}

export function parseReceiptText(text: string, items: BillItem[], today = vietnamDateKey(new Date())): ReceiptExtraction {
  const rows = text
    .split(/\r?\n/)
    .map(row => row.replace(/[|_]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const header = rows.findIndex(
    row => /\b(ten hang|ten san pham|mat hang|san pham|dvt|don gia|sl)\b/.test(plain(row)) && /\b(so luong|thanh tien|don gia)\b/.test(plain(row)),
  );
  const top = rows.slice(0, header < 0 ? 10 : header).join('\n');
  const hasQuantityColumn = header >= 0 && /\b(sl|so luong)\b/.test(plain(rows[header]));
  const date = plain(top).match(/\b(\d{1,2}) *(?:thang|[./-]) *(\d{1,2}) *(?:nam|[./-]) *(\d{4}|\d{2})\b/);
  const day = date && [date[3].padStart(4, '20'), date[2].padStart(2, '0'), date[1].padStart(2, '0')].join('-');
  const invoice = top.match(/(?:số (?:h[oóò]?[aáà] đơn|hđ)|mã (?:hóa đơn|hđ)|invoice)\s*[:#]?\s*([\w./-]*\d[\w./-]*)/i)
    ?? top.match(/^([A-Z0-9][\w./-]{2,})\s+[-–]\s+\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/m);
  const supplier = rows.slice(0, Math.max(header, 0)).find(row => !/^shop uy tin\b/.test(plain(row)));
  const lines: BillLine[] = [];
  let pending: string[] = [];
  let totalAmount: number | null = null;
  let footer = false;
  for (const row of rows.slice(header + 1)) {
    const key = plain(row);
    if (/^(tien hang|tong tien|tong cong|thanh toan|khach can tra|can thanh toan|thue|phi van chuyen|tien mat|tam tinh)\b/.test(key)) {
      footer = true;
      const amount = row
        .split(/[\s:]+/)
        .filter(token => money.test(token))
        .at(-1);
      if (amount && /^(tong tien|tong cong|thanh toan|khach can tra|can thanh toan)\b/.test(key)) totalAmount = vnd(amount);
    }
    if (footer || !/[\p{L}\d]/u.test(row)) continue;
    if (/^(giam gia|chiet khau|khach hang|dia chi|sdt|dien thoai|ngay|hoa don|so hoa don|ma hd|dt)\b/.test(key)) {
      pending = [];
      continue;
    }
    const line = parseRow(row, pending, items, hasQuantityColumn);
    if (line) {
      lines.push(line);
      pending = [];
    } else if (/\p{L}/u.test(row)) {
      pending = header < 0 ? [row] : [...pending.slice(-1), row];
    }
  }
  if (!lines.length) throw new Error('Chưa đọc được dòng hàng. Thử cắt ảnh từ tiêu đề các cột đến dòng tổng cộng.');
  if (lines.length > 40) throw new Error('Bill có hơn 40 dòng. Hãy chia thành nhiều ảnh.');
  return {
    purchaseDate: day && isVietnamDateKey(day) && day <= today ? day : null,
    supplier: supplier && !/hoa don|phieu|ngay\b/.test(plain(supplier)) ? supplier : null,
    invoiceNumber: invoice?.[1] ?? null,
    totalAmount,
    lines,
    warnings: [],
  };
}

export function buildReceiptImport(receiptId: string, draft: ReceiptExtraction, fundingSource: PurchaseFundingSource) {
  if (!draft.purchaseDate || !isVietnamDateKey(draft.purchaseDate) || draft.purchaseDate > vietnamDateKey(new Date())) {
    throw new Error('Chọn ngày nhập hợp lệ, không sau hôm nay.');
  }
  const lines = draft.lines.map((line, index) => {
    if (!line.packageCount || line.packageCount < 0 || line.totalAmount == null || line.totalAmount < 0 || !Number.isSafeInteger(line.totalAmount)) {
      throw new Error('Kiểm tra số lượng và thành tiền ở dòng ' + (index + 1) + '.');
    }
    const shared = {
      purchaseDate: draft.purchaseDate + 'T12:00:00+07:00',
      supplier: draft.supplier?.trim() ?? '',
      note: draft.invoiceNumber?.trim() ? 'Hóa đơn ' + draft.invoiceNumber.trim() : '',
      packageCount: line.packageCount,
      totalAmount: line.totalAmount,
      fundingSource,
    };
    if (line.ingredientId) return { ...shared, source: 'existing', ingredientId: line.ingredientId };
    if (!line.itemName.trim() || !line.category || !line.purchaseUnit?.trim() || !line.costUnit?.trim() || !line.packageQuantity || line.packageQuantity <= 0) {
      throw new Error('Kiểm tra tên, đơn vị mua và quy cách ở dòng ' + (index + 1) + '.');
    }
    return {
      ...shared,
      source: 'new',
      saveToCatalog: true,
      itemName: line.itemName.trim(),
      category: line.category,
      purchaseUnit: line.purchaseUnit.trim(),
      packageQuantity: line.packageQuantity,
      costUnit: line.costUnit.trim(),
    };
  });
  return { receiptId, lines };
}
