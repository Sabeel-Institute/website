/**
 * Reads the QR codes on the flyers of programs that are not completed, for
 * the course check (see docs/deployment.md), and prints them as JSON:
 * { "<folder>": ["<what the code says>", ...] }.
 *
 *   node scripts/flyer-codes.mjs > flyer-codes.json
 *
 * site.yml runs it after the build, so the course check, which holds the
 * AI's key, needs no packages of its own. ZXing finds and reads the codes;
 * nothing is sent anywhere.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import sharp from 'sharp';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

const ROOT = 'src/content/programs';

// Load ZXing from this copy of the package, not from the CDN it uses by default.
const wasm = createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm');
prepareZXingModule({ overrides: { wasmBinary: readFileSync(wasm).buffer }, fireImmediately: true });

/** What each QR code on a flyer says. */
export async function flyerCodes(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const found = await readBarcodes(
    { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height },
    { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 4 },
  );
  return [...new Set(found.filter((c) => c.isValid && c.text).map((c) => c.text))];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const codes = {};
  for (const folder of readdirSync(ROOT).sort()) {
    const md = join(ROOT, folder, 'index.md');
    const flyer = join(ROOT, folder, 'flyer.webp');
    if (!existsSync(md) || !existsSync(flyer) || /^status: *completed\b/m.test(readFileSync(md, 'utf8'))) continue;
    codes[folder] = await flyerCodes(flyer);
  }
  console.log(JSON.stringify(codes, null, 2));
}
