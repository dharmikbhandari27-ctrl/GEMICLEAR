import { useEffect, useRef, useState } from 'react';
import { demoFill } from './demoFill.js';

const MAX_MB = 100;
const MAX_SECONDS = 60;
const MAX_PIXELS = 1920 * 1088;
const FORMATS = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];

export default function VideoEditor({ ffmpegReady = false }) {
  const [file, setFile] = useState(null);
  const [src, setSrc] = useState('');
  const [dim, setDim] = useState(null);
  const [rect, setRect] = useState(null);
  const [progress, setProgress] = useState(null); // null = idle, number or 'server'
  const [out, setOut] = useState(null); // { url, ext, engine: 'ffmpeg' | 'browser' }
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const video = useRef(null);
  const canvas = useRef(null);
  const input = useRef(null);
  const start = useRef(null);
  const audio = useRef(null);
  const stop = useRef(null);
  const busy = progress !== null;

  useEffect(() => () => { stop.current?.('cancel'); audio.current?.ctx.close(); }, []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => () => { if (out?.url) URL.revokeObjectURL(out.url); }, [out]);

  function frame(area) {
    const v = video.current;
    const c = canvas.current;
    if (!v || !c) return;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, c.width, c.height);
    if (!area) return;
    const x = Math.max(0, area.x - 2);
    const y = Math.max(0, area.y - 2);
    const w = Math.min(c.width, area.x + area.w + 2) - x;
    const h = Math.min(c.height, area.y + area.h + 2) - y;
    const data = ctx.getImageData(x, y, w, h);
    const mask = new Uint8Array(w * h);
    for (let j = area.y - y; j < area.y - y + area.h; j++) {
      mask.fill(1, j * w + area.x - x, j * w + area.x - x + area.w);
    }
    demoFill(data.data, mask, w, h);
    ctx.putImageData(data, x, y);
  }

  function preview(area = rect) {
    frame(null);
    if (!area || !canvas.current) return;
    const ctx = canvas.current.getContext('2d');
    ctx.fillStyle = 'rgba(139,92,246,.45)';
    ctx.fillRect(area.x, area.y, area.w, area.h);
    ctx.strokeStyle = 'rgba(196,181,253,.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(area.x, area.y, area.w, area.h);
  }

  useEffect(() => { if (dim && !busy) preview(); }, [dim, rect, busy]);

  function reset() {
    stop.current?.('cancel');
    audio.current?.ctx.close();
    audio.current = null;
    setFile(null);
    setSrc('');
    setDim(null);
    setRect(null);
    setOut(null);
    setError('');
    setConsent(false);
    if (input.current) input.current.value = '';
  }

  function load(f) {
    if (!f) return;
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(f.type)) {
      return setError('Choose an MP4, WebM or MOV video.');
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      return setError(`Choose a video under ${MAX_MB} MB.`);
    }
    reset();
    setFile(f);
    setSrc(URL.createObjectURL(f));
  }

  function meta() {
    const v = video.current;
    if (!(v.duration <= MAX_SECONDS) || v.videoWidth * v.videoHeight > MAX_PIXELS || v.videoWidth < 64) {
      reset();
      return setError(`Use a video up to ${MAX_SECONDS} seconds and 1080p.`);
    }
    setDim({ w: v.videoWidth, h: v.videoHeight });
    v.currentTime = 0.001;
  }

  const point = (e) => {
    const r = canvas.current.getBoundingClientRect();
    const clamp = (n, max) => Math.round(Math.min(max, Math.max(0, n)));
    return {
      x: clamp(((e.clientX - r.left) * dim.w) / r.width, dim.w),
      y: clamp(((e.clientY - r.top) * dim.h) / r.height, dim.h),
    };
  };

  const drag = (e) => {
    const a = start.current;
    if (!a) return;
    const b = point(e);
    const next = {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(a.x - b.x),
      h: Math.abs(a.y - b.y),
    };
    if (next.w > 4 && next.h > 4) setRect(next);
  };

  const corner = () =>
    setRect({
      x: Math.round(dim.w * 0.86),
      y: Math.round(dim.h * 0.9),
      w: Math.round(dim.w * 0.12),
      h: Math.round(dim.h * 0.08),
    });

  // Primary engine: Real server-side FFmpeg delogo frame-by-frame processing
  async function runFfmpeg() {
    if (!file || !rect) return;
    setError('');
    setOut(null);
    setProgress('server');
    try {
      const form = new FormData();
      form.append('video', file);
      form.append('x', String(rect.x));
      form.append('y', String(rect.y));
      form.append('w', String(rect.w));
      form.append('h', String(rect.h));

      const res = await fetch('/api/video/remove', { method: 'POST', body: form });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'FFmpeg video processing failed.');
      }
      const blob = await res.blob();
      setOut({ url: URL.createObjectURL(blob), ext: 'mp4', engine: 'ffmpeg' });
    } catch (err) {
      setError(err.message || 'Could not process video on the server.');
    } finally {
      setProgress(null);
    }
  }

  // Secondary engine: Preserved in-browser frame-by-frame edge fill + MediaRecorder
  async function runBrowser() {
    const v = video.current;
    const c = canvas.current;
    const type = window.MediaRecorder && FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    if (!type || !c.captureStream) {
      return setError('This browser cannot export video. Use FFmpeg server processing instead.');
    }
    if (rect.w * rect.h > dim.w * dim.h * 0.15) {
      return setError('Select a smaller area (under 15% of the frame) for browser fill.');
    }
    setError('');
    setOut(null);
    setProgress(0);
    let raf, recorder, stream, cancelled = false;
    const hidden = () => document.hidden && stop.current?.('hidden');
    const finish = () => {
      cancelAnimationFrame(raf);
      v.pause();
      v.onended = null;
      document.removeEventListener('visibilitychange', hidden);
      stop.current = null;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    };
    stop.current = (why) => {
      cancelled = true;
      finish();
      setProgress(null);
      if (why === 'hidden') setError('Stopped because the tab was hidden. Keep it open while processing.');
    };
    try {
      if (!audio.current) {
        const ctx = new AudioContext();
        const dest = ctx.createMediaStreamDestination();
        ctx.createMediaElementSource(v).connect(dest);
        audio.current = { ctx, dest };
      }
      await audio.current.ctx.resume();
      v.muted = false;
      if (v.currentTime !== 0) await new Promise((ok) => { v.onseeked = ok; v.currentTime = 0; });
      v.onseeked = null;
      if (cancelled) return;
      frame(rect);
      stream = c.captureStream(30);
      audio.current.dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t.clone()));
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10_000_000 });
      const chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (cancelled) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || type });
        setOut({ url: URL.createObjectURL(blob), ext: blob.type.includes('mp4') ? 'mp4' : 'webm', engine: 'browser' });
        setProgress(null);
      };
      const tick = () => {
        frame(rect);
        setProgress(Math.min(99, Math.round((v.currentTime / v.duration) * 100)));
        raf = requestAnimationFrame(tick);
      };
      v.onended = finish;
      document.addEventListener('visibilitychange', hidden);
      recorder.start(1000);
      await v.play();
      if (!cancelled) tick();
    } catch {
      if (!cancelled) {
        stop.current?.();
        setError('This video could not be processed in your browser.');
      }
    }
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[.03] p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-white/70">
          Genuine frame-by-frame watermark removal via FFmpeg <code className="rounded bg-white/10 px-1">delogo</code> (server) or local browser fill.
        </p>
        <span className={`badge ${ffmpegReady ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300' : 'border-amber-400/40 bg-amber-500/10 text-amber-200'}`}>
          {ffmpegReady ? 'FFmpeg Ready' : 'FFmpeg Unavailable'}
        </span>
      </div>

      <input
        ref={input}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        className="hidden"
        onChange={(e) => load(e.target.files[0])}
      />

      {!src ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]); }}
          className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-violet-400/40 p-6 text-center"
        >
          <p className="font-semibold">Drop a Veo or other video here</p>
          <button className="btn-main" onClick={() => input.current.click()}>Browse video</button>
          <p className="text-sm text-white/60">MP4, WebM or MOV, up to {MAX_MB} MB, {MAX_SECONDS} seconds, 1080p</p>
        </div>
      ) : (
        <>
          <video
            key={src}
            ref={video}
            src={src}
            preload="auto"
            muted
            playsInline
            onLoadedMetadata={meta}
            onSeeked={() => !busy && preview()}
            onLoadedData={() => !busy && preview()}
            onError={() => { reset(); setError('This video format cannot be played by your browser.'); }}
            className="pointer-events-none absolute h-px w-px opacity-0"
          />
          {dim && (
            <canvas
              ref={canvas}
              width={dim.w}
              height={dim.h}
              className="mx-auto block max-h-[60vh] max-w-full rounded-xl"
              style={{ touchAction: 'none', cursor: 'crosshair' }}
              onPointerDown={(e) => {
                if (!busy && e.isPrimary) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  start.current = point(e);
                }
              }}
              onPointerMove={drag}
              onPointerUp={() => { start.current = null; }}
              onPointerCancel={() => { start.current = null; }}
            />
          )}
          <div className="my-2 flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
            <span>Drag a box tightly around the watermark.</span>
            {rect && <span>Box: x={rect.x}, y={rect.y}, w={rect.w}, h={rect.h}px</span>}
          </div>

          <label className="flex min-h-[44px] items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5 accent-violet-500"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I own this video or have permission to edit it.
          </label>

          <div className="mt-2 flex flex-wrap gap-2">
            {busy ? (
              <>
                <span role="status" className="btn flex items-center">
                  {progress === 'server' ? 'Processing frames with FFmpeg…' : `Browser fill ${progress}%`}
                </span>
                {progress !== 'server' && (
                  <button className="btn" onClick={() => stop.current?.()}>Cancel</button>
                )}
              </>
            ) : (
              <>
                <button className="btn" disabled={!dim} onClick={corner}>Select bottom-right</button>
                <button className="btn" disabled={!rect} onClick={() => setRect(null)}>Clear</button>
                <button
                  className="btn-main"
                  disabled={!rect || !consent || !ffmpegReady}
                  onClick={runFfmpeg}
                >
                  Process with FFmpeg
                </button>
                <button
                  className="btn"
                  disabled={!rect || !consent}
                  onClick={runBrowser}
                >
                  Browser Fill (Local, Non-AI)
                </button>
                <button className="btn" onClick={reset}>Reset</button>
              </>
            )}
          </div>

          {out && !busy && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <figure>
                <video src={src} controls playsInline className="w-full rounded-xl" />
                <figcaption className="mt-1 text-sm text-white/60">Original</figcaption>
              </figure>
              <figure>
                <video src={out.url} controls playsInline className="w-full rounded-xl" />
                <figcaption className="mt-1 text-sm text-white/60">
                  Edited ({out.engine === 'ffmpeg' ? 'FFmpeg delogo frame-by-frame' : 'Local browser edge fill, non-AI'})
                </figcaption>
              </figure>
              <a
                className="btn-main flex items-center justify-center sm:col-span-2"
                href={out.url}
                download={`gemiclear.${out.ext}`}
              >
                Download {out.ext.toUpperCase()}
              </a>
            </div>
          )}
        </>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </div>
  );
}
