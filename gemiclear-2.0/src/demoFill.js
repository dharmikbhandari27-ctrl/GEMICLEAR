/** Non-AI demo: fills masked pixels inward from their edges. Modifies `px` (RGBA). */
export function demoFill(px, mask, w, h) {
  const todo = Uint8Array.from(mask);
  let pending = [];
  for (let i = 0; i < todo.length; i++) if (todo[i]) pending.push(i);
  while (pending.length) {
    const done = [];
    const rest = [];
    for (const i of pending) {
      const x = i % w;
      const y = (i - x) / w;
      let n = 0, r = 0, g = 0, b = 0, a = 0;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) {
        const X = x + dx;
        const Y = y + dy;
        const j = Y * w + X;
        if (X < 0 || Y < 0 || X >= w || Y >= h || todo[j]) continue;
        n++;
        r += px[j * 4];
        g += px[j * 4 + 1];
        b += px[j * 4 + 2];
        a += px[j * 4 + 3];
      }
      if (n) {
        px.set([r / n, g / n, b / n, a / n], i * 4);
        done.push(i);
      } else {
        rest.push(i);
      }
    }
    if (!done.length) break; // everything selected: nothing to sample
    for (const i of done) todo[i] = 0;
    pending = rest;
  }
  return px;
}
