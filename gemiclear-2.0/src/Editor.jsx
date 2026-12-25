import { useEffect, useRef, useState } from 'react';
import Compare from './Compare.jsx';
import { demoFill } from './demoFill.js';

const MAX_MB = 10;
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];

export default function Editor({ aiReady = false }) {
  const [file, setFile] = useState(null);
  const [src, setSrc] = useState('');
  const [dim, setDim] = useState(null);
  const [tool, setTool] = useState('brush'); // 'brush' | 'rect'
  const [brushSize, setBrushSize] = useState(28);
  const [zoom, setZoom] = useState(1);
  const [hasMask, setHasMask] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { url, mode: 'ai' | 'local' }
  const [error, setError] = useState('');

  const imgRef = useRef(null);
  const displayCanvas = useRef(null);
  const maskCanvas = useRef(null);
  const inputRef = useRef(null);
  const drawing = useRef(false);
  const rectStart = useRef(null);
  const history = useRef([]);
  const redoStack = useRef([]);

  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => () => { if (result?.url) URL.revokeObjectURL(result.url); }, [result]);

  function reset() {
    setFile(null);
    setSrc('');
    setDim(null);
    setHasMask(false);
    setResult(null);
    setError('');
    setConsent(false);
    setZoom(1);
    history.current = [];
    redoStack.current = [];
    if (inputRef.current) inputRef.current.value = '';
  }

  function load(f) {
    if (!f) return;
    if (!ACCEPTED.includes(f.type)) {
      return setError('Choose a PNG, JPEG, or WebP image.');
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      return setError(`Choose an image under ${MAX_MB} MB.`);
    }
    reset();
    setFile(f);
    setSrc(URL.createObjectURL(f));
  }

  function onImageLoad() {
    const img = imgRef.current;
    if (!img) return;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    setDim({ w, h });
    const m = maskCanvas.current;
    const d = displayCanvas.current;
    if (!m || !d) return;
    m.width = w;
    m.height = h;
    d.width = w;
    d.height = h;
    const mctx = m.getContext('2d');
    mctx.clearRect(0, 0, w, h);
    renderDisplay();
  }

  function pushHistory() {
    const m = maskCanvas.current;
    if (!m) return;
    const snap = m.getContext('2d').getImageData(0, 0, m.width, m.height);
    history.current.push(snap);
    if (history.current.length > 20) history.current.shift();
    redoStack.current = [];
  }

  function checkHasMask() {
    const m = maskCanvas.current;
    if (!m) return false;
    const data = m.getContext('2d').getImageData(0, 0, m.width, m.height).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 10) return true;
    }
    return false;
  }

  function renderDisplay(previewRect = null) {
    const d = displayCanvas.current;
    const m = maskCanvas.current;
    const img = imgRef.current;
    if (!d || !m || !img || !dim) return;
    const ctx = d.getContext('2d');
    ctx.clearRect(0, 0, d.width, d.height);
    ctx.drawImage(img, 0, 0, d.width, d.height);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.drawImage(m, 0, 0);
    ctx.restore();
    if (previewRect) {
      ctx.fillStyle = 'rgba(139, 92, 246, 0.45)';
      ctx.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.9)';
      ctx.lineWidth = Math.max(2, dim.w / 400);
      ctx.strokeRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
    }
  }

  function getPoint(e) {
    const r = displayCanvas.current.getBoundingClientRect();
    const x = Math.round(Math.min(dim.w, Math.max(0, ((e.clientX - r.left) * dim.w) / r.width)));
    const y = Math.round(Math.min(dim.h, Math.max(0, ((e.clientY - r.top) * dim.h) / r.height)));
    return { x, y };
  }

  function onPointerDown(e) {
    if (!dim || busy || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pushHistory();
    drawing.current = true;
    const pt = getPoint(e);
    if (tool === 'brush') {
      const mctx = maskCanvas.current.getContext('2d');
      mctx.fillStyle = '#8b5cf6';
      mctx.beginPath();
      mctx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      mctx.fill();
      renderDisplay();
    } else {
      rectStart.current = pt;
    }
  }

  function onPointerMove(e) {
    if (!drawing.current || !dim) return;
    const pt = getPoint(e);
    if (tool === 'brush') {
      const mctx = maskCanvas.current.getContext('2d');
      mctx.fillStyle = '#8b5cf6';
      mctx.beginPath();
      mctx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      mctx.fill();
      renderDisplay();
    } else if (rectStart.current) {
      const a = rectStart.current;
      renderDisplay({
        x: Math.min(a.x, pt.x),
        y: Math.min(a.y, pt.y),
        w: Math.abs(a.x - pt.x),
        h: Math.abs(a.y - pt.y),
      });
    }
  }

  function onPointerUp(e) {
    if (!drawing.current) return;
    drawing.current = false;
    if (tool === 'rect' && rectStart.current) {
      const pt = getPoint(e);
      const a = rectStart.current;
      const rx = Math.min(a.x, pt.x);
      const ry = Math.min(a.y, pt.y);
      const rw = Math.abs(a.x - pt.x);
      const rh = Math.abs(a.y - pt.y);
      if (rw > 2 && rh > 2) {
        const mctx = maskCanvas.current.getContext('2d');
        mctx.fillStyle = '#8b5cf6';
        mctx.fillRect(rx, ry, rw, rh);
      }
      rectStart.current = null;
      renderDisplay();
    }
    setHasMask(checkHasMask());
  }

  function undo() {
    if (!history.current.length) return;
    const mctx = maskCanvas.current.getContext('2d');
    redoStack.current.push(mctx.getImageData(0, 0, dim.w, dim.h));
    mctx.putImageData(history.current.pop(), 0, 0);
    renderDisplay();
    setHasMask(checkHasMask());
  }

  function redo() {
    if (!redoStack.current.length) return;
    const mctx = maskCanvas.current.getContext('2d');
    history.current.push(mctx.getImageData(0, 0, dim.w, dim.h));
    mctx.putImageData(redoStack.current.pop(), 0, 0);
    renderDisplay();
    setHasMask(checkHasMask());
  }

  function clearMask() {
    if (!dim) return;
    pushHistory();
    maskCanvas.current.getContext('2d').clearRect(0, 0, dim.w, dim.h);
    renderDisplay();
    setHasMask(false);
  }

  function selectCorner() {
    if (!dim) return;
    pushHistory();
    const mctx = maskCanvas.current.getContext('2d');
    mctx.fillStyle = '#8b5cf6';
    mctx.fillRect(Math.round(dim.w * 0.85), Math.round(dim.h * 0.89), Math.round(dim.w * 0.13), Math.round(dim.h * 0.09));
    renderDisplay();
    setHasMask(true);
  }

  async function exportMaskBlob() {
    const off = document.createElement('canvas');
    off.width = dim.w;
    off.height = dim.h;
    const octx = off.getContext('2d');
    octx.fillStyle = '#000000';
    octx.fillRect(0, 0, dim.w, dim.h);
    const mdata = maskCanvas.current.getContext('2d').getImageData(0, 0, dim.w, dim.h).data;
    const out = octx.getImageData(0, 0, dim.w, dim.h);
    for (let i = 0; i < mdata.length; i += 4) {
      if (mdata[i + 3] > 10) {
        out.data[i] = 255;
        out.data[i + 1] = 255;
        out.data[i + 2] = 255;
        out.data[i + 3] = 255;
      }
    }
    octx.putImageData(out, 0, 0);
    return new Promise((resolve) => off.toBlob(resolve, 'image/png'));
  }

  async function runAI() {
    if (!file || !hasMask) return;
    setError('');
    setBusy(true);
    try {
      const maskBlob = await exportMaskBlob();
      const form = new FormData();
      form.append('image', file);
      form.append('mask', maskBlob, 'mask.png');
      const res = await fetch('/api/inpaint', { method: 'POST', body: form });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'AI inpainting failed.');
      }
      const blob = await res.blob();
      if (result?.url) URL.revokeObjectURL(result.url);
      setResult({ url: URL.createObjectURL(blob), mode: 'ai' });
    } catch (err) {
      setError(err.message || 'Could not reach the AI service.');
    } finally {
      setBusy(false);
    }
  }

  function runLocalFill() {
    if (!dim || !hasMask) return;
    setError('');
    const off = document.createElement('canvas');
    off.width = dim.w;
    off.height = dim.h;
    const octx = off.getContext('2d');
    octx.drawImage(imgRef.current, 0, 0, dim.w, dim.h);
    const imgData = octx.getImageData(0, 0, dim.w, dim.h);
    const mdata = maskCanvas.current.getContext('2d').getImageData(0, 0, dim.w, dim.h).data;
    const mask = new Uint8Array(dim.w * dim.h);
    for (let i = 0; i < mask.length; i++) {
      if (mdata[i * 4 + 3] > 10) mask[i] = 1;
    }
    demoFill(imgData.data, mask, dim.w, dim.h);
    octx.putImageData(imgData, 0, 0);
    off.toBlob((blob) => {
      if (!blob) return;
      if (result?.url) URL.revokeObjectURL(result.url);
      setResult({ url: URL.createObjectURL(blob), mode: 'local' });
    }, 'image/png');
  }

  function downloadAs(format) {
    if (!result?.url) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
      c.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `gemiclear.${format}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, mime, 0.95);
    };
    img.src = result.url;
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[.03] p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-white/70">
          Use Stability AI inpainting for realistic removal, or local edge fill for quick offline previews.
        </p>
        <span className={`badge ${aiReady ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300' : 'border-amber-400/40 bg-amber-500/10 text-amber-200'}`}>
          {aiReady ? 'AI Inpainting Ready' : 'AI Key Not Set'}
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => load(e.target.files[0])}
      />

      {!src ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]); }}
          className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-violet-400/40 p-6 text-center"
        >
          <p className="font-semibold">Drop an image here</p>
          <button className="btn-main" onClick={() => inputRef.current.click()}>Browse image</button>
          <p className="text-sm text-white/60">PNG, JPEG, or WebP, up to {MAX_MB} MB</p>
        </div>
      ) : (
        <>
          <img ref={imgRef} src={src} alt="Source" onLoad={onImageLoad} className="hidden" />
          <canvas ref={maskCanvas} className="hidden" />

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button className={tool === 'brush' ? 'btn-main' : 'btn'} onClick={() => setTool('brush')}>Brush</button>
            <button className={tool === 'rect' ? 'btn-main' : 'btn'} onClick={() => setTool('rect')}>Rectangle</button>
            {tool === 'brush' && (
              <label className="flex items-center gap-2 px-2 text-xs text-white/70">
                Size
                <input
                  type="range"
                  min="6"
                  max="120"
                  value={brushSize}
                  onChange={(e) => setBrushSize(+e.target.value)}
                  className="w-24 accent-violet-500"
                />
                <span className="w-8">{brushSize}</span>
              </label>
            )}
            <button className="btn" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>−</button>
            <span className="text-xs text-white/60">{Math.round(zoom * 100)}%</span>
            <button className="btn" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}>+</button>
            <button className="btn" onClick={() => setZoom(1)}>Fit</button>
          </div>

          <div className="max-h-[62vh] overflow-auto rounded-xl border border-white/10 bg-black/40 p-2 text-center">
            <canvas
              ref={displayCanvas}
              className="mx-auto block rounded-lg"
              style={{
                width: zoom === 1 ? 'auto' : `${zoom * 100}%`,
                maxWidth: zoom === 1 ? '100%' : 'none',
                maxHeight: zoom === 1 ? '58vh' : 'none',
                touchAction: 'none',
                cursor: tool === 'brush' ? 'crosshair' : 'cell',
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            />
          </div>

          <p className="my-2 text-center text-sm text-white/60">
            Paint or drag a box over the visible watermark.
          </p>

          <label className="flex min-h-[44px] items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5 accent-violet-500"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I own this image or have permission to edit it.
          </label>

          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn" disabled={!dim || busy} onClick={selectCorner}>Select bottom-right</button>
            <button className="btn" disabled={!history.current.length || busy} onClick={undo}>Undo</button>
            <button className="btn" disabled={!redoStack.current.length || busy} onClick={redo}>Redo</button>
            <button className="btn" disabled={!hasMask || busy} onClick={clearMask}>Clear</button>
            <button
              className="btn-main"
              disabled={!hasMask || !consent || busy || !aiReady}
              title={!aiReady ? 'Configure INPAINT_API_KEY on the server to enable AI removal' : ''}
              onClick={runAI}
            >
              {busy ? 'Removing with AI…' : 'Remove with AI'}
            </button>
            <button
              className="btn"
              disabled={!hasMask || !consent || busy}
              onClick={runLocalFill}
            >
              Local Edge Fill (Non-AI)
            </button>
            <button className="btn" disabled={busy} onClick={reset}>Reset</button>
          </div>

          {result && (
            <div className="mt-6">
              <Compare
                before={src}
                after={result.url}
                label={
                  result.mode === 'ai'
                    ? 'Processed with Stability AI image inpainting.'
                    : 'Local Edge Fill (Non-AI) preview — not generated by AI.'
                }
              />
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button className="btn-main" onClick={() => downloadAs('png')}>Download PNG</button>
                <button className="btn" onClick={() => downloadAs('jpg')}>Download JPG</button>
              </div>
            </div>
          )}
        </>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </div>
  );
}
