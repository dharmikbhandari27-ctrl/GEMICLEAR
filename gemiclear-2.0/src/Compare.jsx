import { useState } from 'react';

export default function Compare({ before, after, label }) {
  const [pos, setPos] = useState(50);
  return (
    <figure>
      <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-2xl border border-white/10">
        <img src={after} alt="Edited" className="block max-h-[65vh] max-w-full" />
        <img
          src={before}
          alt="Original"
          className="absolute inset-0 h-full w-full"
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
        />
        <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${pos}%` }} />
      </div>
      <input
        type="range"
        min="0"
        max="100"
        value={pos}
        onChange={(e) => setPos(+e.target.value)}
        aria-label="Compare original (left) and edited (right)"
        className="mt-3 h-11 w-full accent-violet-500"
      />
      <figcaption className="text-center text-sm text-white/60">{label}</figcaption>
    </figure>
  );
}
