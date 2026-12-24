import { parseReceiptText, type BillItem } from './receipt-draft';
import type { ReceiptExtraction } from './validators/receipt';

async function receiptCanvas(file: File) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Không mở được ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP.');
  });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(4, Math.max(1, 1400 / image.width), 2400 / image.width, 4000 / image.height);
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    image.close();
  }
}

async function readLocal(canvas: HTMLCanvasElement, items: BillItem[], progress: (value: number) => void) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const path = '/receipt-ocr';
  const worker = await createWorker('vie', OEM.LSTM_ONLY, {
    workerPath: path + '/worker.min.js',
    workerBlobURL: false,
    corePath: path + '/tesseract-core-lstm.wasm.js',
    langPath: path,
    logger: event => {
      if (event.status === 'recognizing text') progress(Math.round(event.progress * 100));
    },
    errorHandler: () => {}, // Errors are reported through the rejected job below.
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(canvas);
    return parseReceiptText(data.text, items);
  } finally {
    await worker.terminate();
  }
}

async function readRemote(canvas: HTMLCanvasElement): Promise<ReceiptExtraction> {
  const imageBase64 = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  if (!imageBase64 || imageBase64.length > 4_000_000) throw new Error('Ảnh quá lớn. Hãy cắt gọn phần hóa đơn.');
  const response = await fetch('/api/purchases/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64 }),
  });
  const body = await response.json();
  if (!response.ok || !body.success) throw new Error(body.message ?? 'Không thể đọc bill.');
  return body.data;
}

export async function readBill(file: File, items: BillItem[], remote: boolean, progress: (value: number) => void) {
  if (!crypto.subtle) throw new Error('Hãy mở trang qua HTTPS hoặc localhost để kiểm tra trùng bill.');
  // Use the original bytes so re-encoding, retrying or switching readers cannot import this file twice.
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const receiptId = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const canvas = await receiptCanvas(file);
  const draft = remote ? await readRemote(canvas) : await readLocal(canvas, items, progress);
  return { draft, receiptId };
}
