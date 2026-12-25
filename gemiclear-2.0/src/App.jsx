import { useEffect, useState } from 'react';
import Editor from './Editor.jsx';
import Compare from './Compare.jsx';
import VideoEditor from './VideoEditor.jsx';

const sample = (mark) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#4c409f"/><circle cx="460" cy="110" r="45" fill="#f5f3ff"/><path d="M0 300L170 170L330 310L450 230L640 340V400H0Z" fill="#17152f"/>${
      mark ? '<path d="M590 334l7 19 19 7-19 7-7 19-7-19-19-7 19-7z" fill="#fff"/>' : ''
    }</svg>`
  );

const FAQ = [
  ['Will every watermark disappear cleanly?', 'No. Results depend on the background and your selection. Check the result before using it.'],
  ['Does this remove SynthID?', 'No. GemiClear only edits pixels you select and makes no claim to remove SynthID or other provenance signals.'],
  ['Are my images or videos stored?', 'This app does not permanently save uploads. Images are held in memory during Stability AI requests, and videos are processed in an isolated temporary directory that is deleted immediately after the response.'],
  ['How does video watermark removal work?', 'GemiClear 2.0 uses FFmpeg’s delogo filter on the server to genuinely modify every video frame inside the selected bounding box while preserving audio. A local non-AI browser edge-fill option is also preserved for offline previews.'],
];

const LEGAL = {
  privacy: [
    'Privacy policy',
    [
      'Videos in local browser mode, and images in local edge-fill mode, stay in your browser.',
      'In AI image mode your image and mask are held in server memory for the request and sent to Stability AI. The app writes neither to disk. The provider’s own retention terms apply.',
      'In FFmpeg video mode your video is written briefly to an isolated temporary directory on the server while FFmpeg processes it and is deleted immediately afterward.',
      'The hosting service may log request metadata such as IP addresses. IP addresses are also used briefly to limit request rates. Fonts load from Google Fonts.',
    ],
  ],
  terms: [
    'Terms of use',
    [
      'Only edit images and videos you own or have permission to edit.',
      'Do not use GemiClear to remove credits or ownership marks from others’ work, or to mislead people about whether media is AI-generated. Follow the terms of the tool that made your media and any disclosure laws that apply.',
      'The service is provided as is, with no guarantee of results. GemiClear is not affiliated with Google.',
    ],
  ],
};

export default function App() {
  const [hash, setHash] = useState(location.hash);
  const [mode, setMode] = useState('video');
  const [status, setStatus] = useState({ ai: false, video: false });

  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data) setStatus(data); })
      .catch(() => {});
  }, []);

  const legal = LEGAL[hash.slice(1)];
  useEffect(() => {
    if (legal) scrollTo(0, 0);
    else if (hash.length > 1) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, legal]);

  return (
    <>
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 p-4">
        <a href="#home" className="flex items-center gap-2 font-bold">
          <img src="/logo.svg" alt="" className="h-8 w-8" />
          GemiClear <span className="rounded-md bg-violet-500/20 px-1.5 py-0.5 text-xs font-medium text-violet-300">2.0</span>
        </a>
        <div className="flex gap-4 text-sm text-white/70">
          <a className="py-3 hover:text-white" href="#home">Home</a>
          <a className="py-3 hover:text-white" href="#how">How it works</a>
          <a className="py-3 hover:text-white" href="#faq">FAQ</a>
        </div>
      </nav>

      <main hidden={Boolean(legal)}>
        <section id="home" className="!pt-6">
          <h1 className="text-center text-3xl font-bold leading-tight sm:text-5xl">
            Clean your Veo videos and Gemini images.
          </h1>
          <p className="mx-auto mb-7 mt-4 max-w-xl text-center text-white/70">
            Box the visible watermark on media you’re allowed to edit, process it with FFmpeg or Stability AI, and compare before you download.
          </p>
          <div className="mx-auto mb-4 grid max-w-sm grid-cols-2 gap-1 rounded-2xl bg-white/5 p-1">
            {[
              ['video', 'Veo video'],
              ['image', 'Gemini image'],
            ].map(([k, label]) => (
              <button
                key={k}
                aria-pressed={mode === k}
                className={mode === k ? 'btn-main' : 'btn border-0'}
                onClick={() => setMode(k)}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'video' ? (
            <VideoEditor ffmpegReady={status.video} />
          ) : (
            <Editor aiReady={status.ai} />
          )}
        </section>

        <section id="how">
          <h2>How it works</h2>
          <ol className="list-decimal space-y-2 pl-5 text-white/80">
            <li>Choose a video or an image.</li>
            <li>Draw over the visible watermark with a box, or a brush for images.</li>
            <li>Process with FFmpeg (video) or Stability AI (image), compare with the original, and download.</li>
          </ol>
        </section>

        <section>
          <h2>Features</h2>
          <ul className="grid gap-x-8 gap-y-3 text-white/80 sm:grid-cols-2">
            <li>Real Stability AI image inpainting backend</li>
            <li>Genuine FFmpeg frame-by-frame video watermark removal</li>
            <li>Brush and rectangle selection with undo and redo</li>
            <li>Zoom, pan, fit to screen, and before/after slider</li>
            <li>Full-resolution PNG / JPG / MP4 downloads</li>
            <li>Strict magic-byte validation and zero permanent storage</li>
          </ul>
        </section>

        <section>
          <h2>Before and after</h2>
          <div className="mx-auto max-w-xl">
            <Compare
              before={sample(true)}
              after={sample(false)}
              label="Illustrative sample drawn for this page. Not an AI result."
            />
          </div>
        </section>

        <section id="faq">
          <h2>FAQ</h2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="border-b border-white/10 py-3">
              <summary className="cursor-pointer py-1">{q}</summary>
              <p className="pt-2 text-white/70">{a}</p>
            </details>
          ))}
        </section>
      </main>

      {legal && (
        <section className="min-h-[60vh]">
          <h2>{legal[0]}</h2>
          {legal[1].map((t) => (
            <p key={t} className="mb-3 text-white/75">{t}</p>
          ))}
          <a className="underline" href="#home">Back to the editor</a>
        </section>
      )}

      <footer className="flex justify-center gap-6 border-t border-white/10 p-6 text-sm text-white/60">
        <a href="#privacy">Privacy</a>
        <a href="#terms">Terms</a>
        <span>© 2026 GemiClear</span>
      </footer>
    </>
  );
}
