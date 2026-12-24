import ExcelJS from "exceljs";
import JSZip from "jszip";

// ExcelJS expects unprefixed element names. Some OpenXML exports, including
// the original workbook, use x: for the main spreadsheet namespace.
async function normalizeSpreadsheetXml(bytes: Buffer) {
  const archive = await JSZip.loadAsync(bytes);
  const workbook = await archive.file("xl/workbook.xml")?.async("string");
  if (!workbook?.includes("<x:workbook ")) return bytes;

  const namespace = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const defaultNamespace = namespace.replace("xmlns:x", "xmlns");
  for (const file of archive.file(/^xl\/(?:worksheets\/sheet\d+|workbook|styles|sharedStrings)\.xml$/)) {
    const xml = await file.async("string");
    if (!xml.includes(namespace)) continue;
    const normalized = xml.replace(namespace, defaultNamespace).replace(/<(\/?)x:/g, "<$1");
    archive.file(file.name, normalized);
  }
  return archive.generateAsync({ type: "nodebuffer" });
}

export async function readWorkbook(input: Buffer | ArrayBuffer) {
  const workbook = new ExcelJS.Workbook();
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const normalized = await normalizeSpreadsheetXml(bytes);
  await workbook.xlsx.load(Uint8Array.from(normalized).buffer);
  return workbook;
}
