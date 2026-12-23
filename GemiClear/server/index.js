import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_BYTES, sniff } from './validate.js';
import { inpaint, isConfigured } from './inpaint.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });

// Memory storage: uploads are never written to disk
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 2, fields: 0 } });

app.get('/api/status', (_req, res) => res.json({ ai: isConfigured() }));

app.post('/api/inpaint',
  rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, message: { error: 'Hourly limit reached. Try again later.' } }),
  (req, res, next) => isConfigured() ? next() : res.status(503).json({ error: 'AI is not configured. Set INPAINT_API_KEY on the server.' }),
  upload.fields([{ name: 'image', maxCount: 1 }, { name: 'mask', maxCount: 1 }]),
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
      res.status(filtered ? 422 : 502).json({ error: filtered ? 'The AI service declined this image.' : 'The AI service could not process this image. Try again.' });
    }
  });

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));

app.use((err, _req, res, _next) => {
  const tooBig = err.code === 'LIMIT_FILE_SIZE';
  res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'File is larger than 10 MB.' : 'Invalid request.' });
});

app.listen(process.env.PORT || 3001, () => console.log('GemiClear server running'));
