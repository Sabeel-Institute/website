/**
 * What can be measured about a program's two images, without reading them:
 * file type, shape, and size (see Program images in AGENTS.md).
 */

const LETTER = 8.5 / 11;
const WIDE = 16 / 9;
/** How far a shape may be from the standard: a flyer exported a few pixels off still prints whole. */
const TOLERANCE = 0.02;

export const STANDARD = {
  flyer: { width: 2550, height: 3300, ratio: LETTER, shape: 'US Letter portrait (8.5 × 11)' },
  image: { width: 1920, height: 1080, ratio: WIDE, shape: '16:9 landscape' },
};

/** The size of a WebP file, or undefined when the bytes are not WebP. */
export function webpSize(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return undefined;
  switch (b.toString('latin1', 12, 16)) {
    case 'VP8 ':
      return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    case 'VP8L': {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 'VP8X':
      return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    default:
      return undefined;
  }
}

/**
 * Problems with one image: `fix` must be corrected, `note` is worth
 * improving. `kind` is "flyer" or "image".
 */
export function fileProblems(kind, bytes) {
  const want = STANDARD[kind];
  const size = webpSize(bytes);
  if (!size) return { fix: [`The file is not WebP. Convert it with the command under Program images in AGENTS.md.`], note: [] };
  const is = `${size.width} × ${size.height} px`;
  const ask = `Ask the designer for ${want.width} × ${want.height} px; do not stretch or crop it to fit.`;
  if (Math.abs(size.width / size.height - want.ratio) > TOLERANCE) {
    return { size, fix: [`It is ${is}, which is not ${want.shape}. ${ask}`], note: [] };
  }
  // A few pixels under the standard make no visible difference.
  const small = size.width < want.width * 0.98;
  return { size, fix: [], note: small ? [`It is ${is}, smaller than the standard ${want.width} × ${want.height} px, so it can look soft when enlarged or printed. Ask the designer for the full-size file.`] : [] };
}
