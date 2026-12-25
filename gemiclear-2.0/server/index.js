import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_BYTES, MAX_VIDEO_BYTES, sniff, sniffVideo, validateRect } from './validate.js';
import { inpaint, isConfigured } from './inpaint.js';
import { cleanupTempWorkDir, createTempWorkDir, hasFfmpeg, removeVideoWatermark } from './video.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});

// Memory storage for images: uploads are never written to disk
const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 2, fields: 0 },
});

// Memory storage for videos: validated first, written only to an isolated temp dir during FFmpeg run
const uploadVideo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1, fields: 4 },
});

app.get('/api/status', (_req, res) => {
  res.json({
    ai: isConfigured(),
    video: hasFfmpeg(),
    version: '2.0.0',
  });
});

app.post(
  '/api/inpaint',
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    message: { error: 'Hourly limit reached. Try again later.' },
  }),
  (req, res, next) =>
    isConfigured()
      ? next()
      : res.status(503).json({ error: 'AI is not configured. Set INPAINT_API_KEY on the server.' }),
  uploadImage.fields([
    { name: 'image', maxCount: 1 },
    { name: 'mask', maxCount: 1 },
  ]),
  async (req, res) => {
    const image = req.files?.image?.[0];
    const mask = req.files?.mask?.[0];
    if (!image || !mask || sniff(image.buffer) !== image.mimetype || sniff(mask.buffer) !== 'image/png') {
      return res.status(400).json({ error: 'Send a PNG, JPEG or WEBP image and a PNG mask.' });
    }
    try {
      const out = await inpaint(image, mask);
      res.set('Cache-Control', 'no-store').type(out.type).send(out.data);
    } catch (e) {
      const filtered = e.message === 'filtered';
      res.status(filtered ? 422 : 502).json({
        error: filtered
          ? 'The AI service declined this image.'
          : 'The AI service could not process this image. Try again.',
      });
    }
  }
);

app.post(
  '/api/video/remove',
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 12,
    message: { error: 'Hourly video limit reached. Try again later.' },
  }),
  (req, res, next) =>
    hasFfmpeg()
      ? next()
      : res.status(503).json({ error: 'FFmpeg is not available on the server.' }),
  uploadVideo.single('video'),
  async (req, res) => {
    const file = req.file;
    if (!file || !sniffVideo(file.buffer)) {
      return res.status(400).json({ error: 'Send a valid MP4, WebM, or MOV video file.' });
    }
    const rect = validateRect(req.body || {});
    if (!rect) {
      return res.status(400).json({ error: 'Invalid watermark bounding box coordinates.' });
    }

    let workDir = null;
    try {
      workDir = await createTempWorkDir();
      const detected = sniffVideo(file.buffer);
      const ext = detected === 'video/webm' ? '.webm' : detected === 'video/quicktime' ? '.mov' : '.mp4';
      const inputPath = path.join(workDir, `input${ext}`);
      await fs.writeFile(inputPath, file.buffer);

      const outputBuffer = await removeVideoWatermark(inputPath, rect);
      res
        .set('Cache-Control', 'no-store')
        .set('Content-Disposition', 'attachment; filename="gemiclear-video.mp4"')
        .type('video/mp4')
        .send(outputBuffer);
    } catch (e) {
      const timedOut = e.message === 'timeout';
      res.status(timedOut ? 504 : 500).json({
        error: timedOut
          ? 'Video processing timed out. Try a shorter clip.'
          : 'FFmpeg could not process this video. Check your selection and try again.',
      });
    } finally {
      await cleanupTempWorkDir(workDir);
    }
  }
);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));

app.use((err, _req, res, _next) => {
  const tooBig = err.code === 'LIMIT_FILE_SIZE';
  res.status(tooBig ? 413 : 400).json({
    error: tooBig ? 'Uploaded file exceeds the allowed size limit.' : 'Invalid request.',
  });
});

const port = process.env.PORT || 3001;
app.listen(port, () => console.log(`GemiClear 2.0 server running on port ${port}`));
