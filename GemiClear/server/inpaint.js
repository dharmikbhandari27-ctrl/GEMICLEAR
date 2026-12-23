/**
 * Inpainting provider adapter (the only file to change for another service).
 * Contract: image + mask (white = fill) in, image bytes out.
 */
const DEFAULT_URL = 'https://api.stability.ai/v2beta/stable-image/edit/erase';

export const isConfigured = () => Boolean(process.env.INPAINT_API_KEY);

export async function inpaint(image, mask) {
  const form = new FormData();
  form.append('image', new Blob([image.buffer], { type: image.mimetype }), 'image');
  form.append('mask', new Blob([mask.buffer], { type: mask.mimetype }), 'mask.png');
  form.append('output_format', 'png');
  const res = await fetch(process.env.INPAINT_API_URL || DEFAULT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.INPAINT_API_KEY}`, Accept: 'image/*' },
    body: form,
    signal: AbortSignal.timeout(90_000),
  });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) {
    console.error('Inpainting provider status:', res.status); // never log keys or images
    throw new Error('provider');
  }
  // Providers may return a filtered (blurred) result with a 200 status
  if (res.headers.get('finish-reason') === 'CONTENT_FILTERED') throw new Error('filtered');
  return { type, data: Buffer.from(await res.arrayBuffer()) };
}
