import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import { importSummary, mapWorkbook } from "./mapper";
import { readWorkbook } from "./reader";

test("reads the original OpenXML workbook and only imports active sheets", async () => {
  const file = await readFile(new URL("../../data/source.xlsx", import.meta.url));
  const parsed = mapWorkbook(await readWorkbook(file), file);
  const summary = importSummary(parsed);
  expect(summary.sheets.map(sheet => sheet.sheetName)).toEqual([
    "Đầu tư & Tài sản", "Size", "Hàng hóa", "Sản phẩm", "Nhập hàng", "Bán nhanh",
  ]);
  expect(summary.totals.failedRows).toBe(0);
  expect(parsed.products.length).toBeGreaterThan(0);
});

test("imports a dated quick sale using the product and payment columns alone", async () => {
  const book = new ExcelJS.Workbook();
  for (const name of ["Đầu tư & Tài sản", "Size", "Hàng hóa", "Nhập hàng", "Bán hàng"]) {
    book.addWorksheet(name);
  }
  book.addWorksheet("Sản phẩm").getRow(4).values = ["SP1", "", "M", "Oreo", 0, 35000];
  const sales = book.addWorksheet("Bán nhanh");
  sales.getCell("D3").value = "Oreo";
  sales.getRow(4).values = [46224, null, "Tiền mặt", 2];
  const parsed = mapWorkbook(await readWorkbook(Buffer.from(await book.xlsx.writeBuffer())));
  expect(parsed.sales).toHaveLength(1);
  expect(parsed.metrics.grossRevenue).toBe(70000);
});
