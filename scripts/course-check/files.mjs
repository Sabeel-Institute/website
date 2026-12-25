/**
 * What can be measured about a program's two images, without reading them:
 * file type and size (see docs/guides/program-images.md).
 */

/**
 * The site takes a flyer of any shape and shows it whole; US Letter portrait
 * (2550 × 3300 px) is only what prints best. The course picture must be 16:9,
 * which the build checks, as cards crop it to that shape. Either is too small
 * when it is under the size the site shows it at: a flyer opened full screen,
 * or the picture at the top of the course page and in link previews.
 */
const SMALLEST = {
  flyer: { side: 1000, what: 'its shorter side is under 1000 px, so its small print can be hard to read when someone enlarges it' },
  image: { side: 1200, what: 'it is under 1200 px wide, so it can look soft at the top of the course page and in link previews' },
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
  const size = webpSize(bytes);
  if (!size) return { fix: ['The file is not WebP. Convert it with the command in docs/guides/program-images.md.'], note: [] };
  const small = SMALLEST[kind];
  const side = kind === 'flyer' ? Math.min(size.width, size.height) : size.width;
  return { size, fix: [], note: side < small.side ? [`It is ${size.width} × ${size.height} px: ${small.what}. Ask the designer for a larger file.`] : [] };
}
