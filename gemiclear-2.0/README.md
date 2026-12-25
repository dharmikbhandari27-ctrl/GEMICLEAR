# GemiClear 2.0

Production-ready web application for removing visible watermarks from images (Stability AI inpainting API) and videos (FFmpeg frame-by-frame `delogo` processing).

## Features

- **Image Watermark Remover (`POST /api/inpaint`)**: Real server-side Stability AI `/v2beta/stable-image/edit/erase` inpainting with brush/rectangle selection, undo/redo, zoom/fit, before/after comparison slider, and PNG/JPG export.
- **Video Watermark Remover (`POST /api/video/remove`)**: Genuine frame-by-frame server-side processing via **FFmpeg** (`delogo` filter) preserving audio and outputting fast-start H.264 MP4.
- **Local Non-AI Fallbacks Preserved**: Clearly labeled browser-side edge-fill tools remain available for offline previews without pretending to be AI.
- **Security & Privacy**: API keys stay strictly on the server; magic-byte file signature validation (`validate.js`); size & rate limits; no permanent upload storage (temp video directories are deleted in `finally`).
- **Responsive Dark UI**: React + Vite + Tailwind CSS with violet/blue accents and GemiClear branding.

## Folder Structure

```text
gemiclear-2.0/
├── public/
│   └── logo.svg
├── server/
│   ├── index.js          # Express server & API routes
│   ├── inpaint.js        # Stability AI inpainting adapter
│   ├── video.js          # FFmpeg delogo video processor
│   ├── validate.js       # Magic-byte validation & rect checks
│   └── validate.test.js  # Node built-in unit tests
├── src/
│   ├── App.jsx           # Main layout, nav, FAQ, Legal
│   ├── Editor.jsx        # Image editor (brush, rect, AI + local fill)
│   ├── VideoEditor.jsx   # Video editor (FFmpeg + local browser fill)
│   ├── Compare.jsx       # Before/after slider component
│   ├── demoFill.js       # Local non-AI edge-fill utility
│   ├── index.css         # Tailwind & dark violet/blue theme
│   └── main.jsx          # React entry point
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── postcss.config.js
├── render.yaml
├── tailwind.config.js
└── vite.config.js
```

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Add your `INPAINT_API_KEY` from [Stability AI](https://platform.stability.ai/account/keys).
3. **Run unit tests**:
   ```bash
   npm test
   ```
4. **Start development server (frontend + backend)**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`
5. **Production build & start**:
   ```bash
   npm run build
   npm start
   ```

## Deploying to GitHub & Render

1. **Push to GitHub**:
   ```bash
   git init
   git add .
   git commit -m "GemiClear 2.0"
   git branch -M main
   git remote add origin https://github.com/<your-username>/gemiclear-2.0.git
   git push -u origin main
   ```
2. **Deploy on Render**:
   - Sign in to [Render](https://render.com) and click **New → Blueprint** (uses `render.yaml`) or **New → Web Service**.
   - Connect your GitHub repository.
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Environment Variables: add `INPAINT_API_KEY` with your Stability AI key.
   - `ffmpeg-static` installs the FFmpeg binary automatically during `npm install`.

## Notes

- GemiClear 2.0 only edits pixels you select and does not remove SynthID or other provenance signals.
- Only edit media you own or have permission to modify.
