# GemiClear

React + Vite + Tailwind front end, Express back end. Images only; video is not built.

## Run (Node 20+)
    npm install
    npm run dev      # http://localhost:5173
    npm run build && npm start   # http://localhost:3001

## With and without an API key
Without a key: upload, selection, undo/redo, zoom, compare, download and a **non-AI** edge fill that runs in the browser.
With a key: AI inpainting. Copy `.env.example` to `.env` and set `INPAINT_API_KEY` (a Stability AI key; the Erase service is billed per successful image).
Never commit `.env`. Read your provider's usage terms. For another provider, edit `server/inpaint.js`.

API: `POST /api/inpaint`, multipart `image` + `mask` (PNG, white = fill), returns an image.

    curl -F image=@photo.jpg -F mask=@mask.png http://localhost:3001/api/inpaint -o out.png

Before going public with a paid key: the limit is only 20 requests per hour per IP. Set a spending cap or add sign-in.

## Deploy from an Android phone
1. Extract GemiClear.zip with your Files app.
2. On github.com (Chrome, "Desktop site"), create a repository.
3. Add file > Upload files. If your phone cannot upload folders, create a codespace on the repo, upload the ZIP there, then run:
   `unzip GemiClear.zip && mv GemiClear/* GemiClear/.[!.]* . && rm -r GemiClear GemiClear.zip && git add -A && git commit -m app && git push`
4. On render.com: New > Web Service, pick the repo.
   Build command: `npm install && npm run build`. Start command: `npm start`.
5. Optional: add `INPAINT_API_KEY` under Environment. Do not set PORT; Render provides it.

## Testing
`npm test` checks file-type detection. Then check by hand on phone and desktop:
- A .gif or a file over 10 MB is rejected.
- Rectangle, brush, undo, redo, clear, zoom, Move and reset work.
- PNG and JPG downloads keep the original dimensions.
- Without a key, the demo label shows and `/api/inpaint` returns 503.
