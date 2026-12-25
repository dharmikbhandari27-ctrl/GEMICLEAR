export const MAX_BYTES = 10 * 1024 * 1024; // 10 MB for images
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB for videos

/** Identify the real image file type from its first bytes, not the client's claim. */
export function sniff(b) {
  if (!b || b.length < 12) return null;
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Identify the real video file type from its container magic bytes. */
export function sniffVideo(b) {
  if (!b || b.length < 12) return null;
  // MP4 / MOV ISO Base Media File Format: bytes 4..7 are 'ftyp'
  if (b.toString('ascii', 4, 8) === 'ftyp') {
    const brand = b.toString('ascii', 8, 12).toLowerCase();
    if (brand.startsWith('qt')) return 'video/quicktime';
    return 'video/mp4';
  }
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return 'video/webm';
  }
  return null;
}

/** Validate a bounding-box rectangle submitted for FFmpeg delogo processing. */
export function validateRect({ x, y, w, h }) {
  const vals = [x, y, w, h].map((v) => Number(v));
  if (vals.some((n) => !Number.isFinite(n))) return null;
  const [nx, ny, nw, nh] = vals.map((n) => Math.round(n));
  if (nx < 0 || ny < 0 || nw < 4 || nh < 4) return null;
  if (nw > 4096 || nh > 4096 || nx > 8192 || ny > 8192) return null;
  return { x: nx, y: ny, w: nw, h: nh };
}
