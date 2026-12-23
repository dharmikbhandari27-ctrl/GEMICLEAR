import { useEffect, useRef, useState } from 'react';
import Compare from './Compare.jsx';
import { demoFill } from './demoFill.js';

const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_MB = 10, MAX_PIXELS = 9_000_000;
const toBlob = (c, type) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not export the image.'))), type, 0.95));
const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function paint(ctx, op, color) {
  ctx.fillStyle = ctx.strokeStyle = color;
  const [a, b] = [op.points[0], op.points.at(-1)];
  if (op.tool === 'rect') return ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
  ctx.lineWidth = op.size; ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y);
  for (const p of op.points) ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

export default function Editor() {
  const [img, setImg] = useState(null);
  const [ops, setOps] = useState([]);
  const [redo, setRedo] = useState([]);
  const [draft, setDraft] = useState(null);
  const [tool, setTool] = useState('rect');
  const [size, setSize] = useState(30);
  const [zoom, setZoom] = useState(1);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ai, setAi] = useState(null);
  const [consent, setConsent] = useState(false);
  const canvas = useRef(null), input = useRef(null), job = useRef(0);

  useEffect(() => {
    fetch('/api/status').then((r) => r.json()).then((d) => setAi(Boolean(d.ai))).catch(() => setAi(false));
  }, []);

  useEffect(() => {
    if (!img || result) return;
    const ctx = canvas.current.getContext('2d');
    ctx.clearRect(0, 0, img.w, img.h);
    ctx.drawImage(img.el, 0, 0);
    const layer = makeCanvas(img.w, img.h);
    for (const op of draft ? [...ops, draft] : ops) paint(layer.getContext('2d'), op, '#8b5cf6');
    ctx.globalAlpha = 0.55; ctx.drawImage(layer, 0, 0); ctx.globalAlpha = 1;
  }, [img, ops, draft, result]);

  function reset() {
    job.current++;
    setImg(null); setOps([]); setRedo([]); setDraft(null); setResult(null); setBusy(false); setError(''); setZoom(1); setConsent(false);
    if (input.current) input.current.value = '';
  }

  function load(file) {
    if (!file) return;
    if (input.current) input.current.value = '';
    if (!TYPES.includes(file.type)) return setError('Choose a PNG, JPG, JPEG or WEBP image.');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Choose a file under ${MAX_MB} MB.`);
    const url = URL.createObjectURL(file), el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(url);
      const w = el.naturalWidth, h = el.naturalHeight;
      if (w * h > MAX_PIXELS || Math.min(w, h) < 64) return setError('Image must be at least 64 px per side and at most 9 megapixels.');
      reset();
      setSize(Math.max(8, Math.round(Math.max(w, h) / 40)));
      setImg({ el, w, h });
    };
    el.onerror = () => { URL.revokeObjectURL(url); setError('That file could not be read as an image.'); };
    el.src = url;
  }

  const point = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * img.w) / r.width, y: ((e.clientY - r.top) * img.h) / r.height };
  };
  const down = (e) => {
    if (tool === 'move' || busy || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraft({ tool, size, points: [point(e)] });
  };
  const move = (e) => {
    if (!draft || !e.isPrimary) return;
    const p = point(e);
    setDraft((d) => d && { ...d, points: [...d.points, p] });
  };
  const up = () => {
    if (draft) { setOps([...ops, draft]); setRedo([]); setDraft(null); }
  };

  async function run() {
    const id = ++job.current;
    setBusy(true); setError('');
    try {
      const { w, h } = img;
      const maskC = makeCanvas(w, h), mx = maskC.getContext('2d');
      mx.fillStyle = '#000'; mx.fillRect(0, 0, w, h);
      ops.forEach((op) => paint(mx, op, '#fff'));
      const md = mx.getImageData(0, 0, w, h).data;
      const mask = new Uint8Array(w * h);
      for (let i = 0; i < mask.length; i++) mask[i] = md[i * 4] > 127 ? 1 : 0;
      if (!mask.includes(1)) throw new Error('Select a larger area first.');

      const out = makeCanvas(w, h), ox = out.getContext('2d');
      ox.drawImage(img.el, 0, 0);
      const before = out.toDataURL('image/png');
      const data = ox.getImageData(0, 0, w, h);

      if (ai) {
        const form = new FormData();
        form.append('image', await toBlob(out, 'image/jpeg'), 'image.jpg');
        form.append('mask', await toBlob(maskC, 'image/png'), 'mask.png');
        const res = await fetch('/api/inpaint', { method: 'POST', body: form });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Processing failed.');
        const bmp = await createImageBitmap(await res.blob());
        const tmp = makeCanvas(w, h).getContext('2d');
        tmp.drawImage(bmp, 0, 0, w, h);
        const filled = tmp.getImageData(0, 0, w, h).data;
        // Only selected pixels change; the rest of the original is kept
        for (let i = 0; i < mask.length; i++) if (mask[i]) data.data.set(filled.subarray(i * 4, i * 4 + 3), i * 4);
      } else {
        await new Promise((ok) => setTimeout(ok, 30)); // let the status paint
        demoFill(data.data, mask, w, h);
      }
      if (id !== job.current) return; // reset while processing
      ox.putImageData(data, 0, 0);
      setResult({ canvas: out, before, after: out.toDataURL('image/png'), ai });
    } catch (e) {
      if (id === job.current) setError(e.message);
    } finally {
      if (id === job.current) setBusy(false);
    }
  }

  async function download(type, ext) {
    let c = result.canvas;
    if (ext === 'jpg') { // JPG has no transparency: use a white background
      c = makeCanvas(img.w, img.h);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, img.w, img.h); x.drawImage(result.canvas, 0, 0);
    }
    const url = URL.createObjectURL(await toBlob(c, type));
    Object.assign(document.createElement('a'), { href: url, download: `gemiclear.${ext}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[.03] p-3 sm:p-5">
      <p className="mb-3 text-sm text-white/70">
        {ai === null ? 'Checking processing mode.' : ai ? 'AI mode: your image and selection are sent to an inpainting service.' : 'Local demo mode (not AI): a simple edge fill in your browser. No AI service is configured, so detailed backgrounds will look smeared.'}
      </p>
      <input ref={input} type="file" accept={TYPES.join(',')} className="hidden" onChange={(e) => load(e.target.files[0])} />
      {!img ? (
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]); }}
          className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-violet-400/40 p-6 text-center">
          <p className="font-semibold">Drop an image here</p>
          <button className="btn-main" onClick={() => input.current.click()}>Browse image</button>
          <p className="text-sm text-white/60">PNG, JPG, JPEG or WEBP, up to {MAX_MB} MB and 9 megapixels</p>
        </div>
      ) : result ? (
        <>
          <Compare before={result.before} after={result.after} label={`Original on the left, ${result.ai ? 'AI result' : 'local demo fill'} on the right`} />
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button className="btn-main" onClick={() => download('image/png', 'png')}>Download PNG</button>
            <button className="btn" onClick={() => download('image/jpeg', 'jpg')}>Download JPG</button>
            <button className="btn" onClick={() => setResult(null)}>Edit selection</button>
            <button className="btn" onClick={reset}>Reset editor</button>
          </div>
        </>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {[['rect', 'Rectangle'], ['brush', 'Brush'], ['move', 'Move']].map(([k, label]) => (
              <button key={k} aria-pressed={tool === k} className={tool === k ? 'btn-main' : 'btn'} onClick={() => setTool(k)}>{label}</button>
            ))}
            {tool === 'brush' && <label className="flex items-center gap-2 text-sm">Size<input type="range" min="4" max={Math.max(16, Math.round(Math.max(img.w, img.h) / 8))} value={size} onChange={(e) => setSize(+e.target.value)} className="h-11" /></label>}
            <button className="btn" disabled={!ops.length || busy} onClick={() => { setRedo([...redo, ops.at(-1)]); setOps(ops.slice(0, -1)); }}>Undo</button>
            <button className="btn" disabled={!redo.length || busy} onClick={() => { setOps([...ops, redo.at(-1)]); setRedo(redo.slice(0, -1)); }}>Redo</button>
            <button className="btn" disabled={!ops.length || busy} onClick={() => { setOps([]); setRedo([]); }}>Clear</button>
            <button className="btn" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)}>−</button>
            <button className="btn" onClick={() => setZoom(1)}>Fit</button>
            <button className="btn" aria-label="Zoom in" disabled={zoom >= 5} onClick={() => setZoom(zoom + 0.5)}>+</button>
          </div>
          <div className="max-h-[65vh] overflow-auto rounded-2xl bg-black/50">
            <canvas ref={canvas} width={img.w} height={img.h} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDraft(null)}
              className="mx-auto block" style={{ width: `min(${zoom * 100}%, ${(zoom * 65 * img.w) / img.h}vh)`, touchAction: tool === 'move' ? 'auto' : 'none' }} />
          </div>
          <label className="mt-3 flex min-h-[44px] items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            I own this image or have permission to edit it.
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-main" disabled={!ops.length || !consent || busy || ai === null} onClick={run}>{busy ? 'Processing…' : ai ? 'Clean with AI' : 'Run local demo'}</button>
            <button className="btn" onClick={() => input.current.click()} disabled={busy}>Change image</button>
            <button className="btn" onClick={reset}>Reset editor</button>
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </div>
  );
}
