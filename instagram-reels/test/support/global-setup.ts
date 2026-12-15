import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { MEDIA_DIR, REPO_ROOT } from './paths';

// Generated once with ffmpeg (WebM/VP9 + Opus: Playwright's Chromium has no
// H.264/AAC). The folder is gitignored; delete it to regenerate.
const video = (fps: number) => [
  '-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=${fps}:duration=12`,
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12',
  '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '400k',
  '-g', String(fps), '-pix_fmt', 'yuv420p',
  '-c:a', 'libopus', '-b:a', '48k', '-shortest',
];

const MEDIA: Record<string, string[]> = {
  'video30.webm': video(30),
  'video25.webm': video(25),
  'photo.jpg': ['-f', 'lavfi', '-i', 'testsrc2=size=1080x1080', '-frames:v', '1', '-q:v', '5'],
  // A song for photo posts with music (audio only).
  'music.webm': ['-f', 'lavfi', '-i', 'sine=frequency=660:duration=8', '-c:a', 'libopus', '-b:a', '48k'],
};

// The tests load the built userscript: build it first, so however the tests
// are started (npm test, npx playwright test, an editor) they never run an
// old build.
const build = (): void => {
  execFileSync(process.execPath, [path.join(REPO_ROOT, 'scripts/build.mjs')], { stdio: 'inherit' });
};

export default function globalSetup(): void {
  build();
  mkdirSync(MEDIA_DIR, { recursive: true });
  for (const [name, args] of Object.entries(MEDIA)) {
    const out = path.join(MEDIA_DIR, name);
    if (existsSync(out)) continue;
    const tmp = path.join(MEDIA_DIR, `.tmp-${process.pid}-${name}`);
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, tmp], {
      stdio: 'inherit',
    });
    renameSync(tmp, out);
  }
}
