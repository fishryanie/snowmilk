// Serve the OCR worker, WebAssembly and Vietnamese dictionary from our own origin.
import { copyFileSync, mkdirSync } from 'node:fs';
import { basename } from 'node:path';

const output = 'public/receipt-ocr';
mkdirSync(output, { recursive: true });
for (const file of ['tesseract.js/dist/worker.min.js', 'tesseract.js-core/tesseract-core-lstm.wasm.js', '@tesseract.js-data/vie/4.0.0/vie.traineddata.gz']) {
  copyFileSync(`node_modules/${file}`, `${output}/${basename(file)}`);
}
