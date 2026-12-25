/**
 * Genuine server-side video watermark removal using FFmpeg's `delogo` filter.
 * Writes only to an isolated temp directory per request and deletes it in `finally`.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';

export function getFfmpegPath() {
  return process.env.FFMPEG_PATH || ffmpegStatic || null;
}

export function hasFfmpeg() {
  return Boolean(getFfmpegPath());
}

/**
 * Runs FFmpeg delogo on a video file to modify every frame in the target box.
 * Preserves the original audio track when possible.
 *
 * @param {string} inputPath - Path to uploaded video file in temp dir
 * @param {{ x: number, y: number, w: number, h: number }} rect - Bounding box in pixels
 * @returns {Promise<Buffer>} Processed MP4 buffer
 */
export async function removeVideoWatermark(inputPath, rect) {
  const ffmpegBin = getFfmpegPath();
  if (!ffmpegBin) {
    throw new Error('ffmpeg_missing');
  }

  const workDir = path.dirname(inputPath);
  const outputPath = path.join(workDir, 'output.mp4');

  // Ensure coordinates stay strictly >= 1 as required by FFmpeg delogo border sampling
  const x = Math.max(1, rect.x);
  const y = Math.max(1, rect.y);
  const w = Math.max(4, rect.w);
  const h = Math.max(4, rect.h);
  const filter = `delogo=x=${x}:y=${y}:w=${w}:h=${h}:show=0`;

  const args = [
    '-y',
    '-i', inputPath,
    '-vf', filter,
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    outputPath,
  ];

  await new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString();
    });
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error('timeout'));
    }, 180_000);

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve();
      console.error('FFmpeg exited with code:', code, stderr.slice(-400));
      reject(new Error('ffmpeg_failed'));
    });
  });

  return fs.readFile(outputPath);
}

export async function createTempWorkDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'gemiclear-'));
}

export async function cleanupTempWorkDir(dir) {
  if (!dir) return;
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup
  }
}
