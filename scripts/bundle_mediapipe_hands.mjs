// Copy the official locked package's runtime resources without renaming them.
// The generated public directory is served by Vite in dev and copied verbatim to dist.
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'src/vision/mediapipeHandsAssets.json'), 'utf8'));
const source = join(root, 'node_modules/@mediapipe/hands');
const metadata = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
if (metadata.name !== '@mediapipe/hands' || metadata.version !== manifest.version) {
  throw new Error(`Expected @mediapipe/hands ${manifest.version}, found ${metadata.name} ${metadata.version}`);
}
const destination = join(root, 'public/mediapipe-hands', manifest.version);
// Fail before copying if the package is incomplete. The SIMD .data file is intentionally empty.
for (const file of manifest.files) {
  const info = statSync(join(source, file));
  if (!info.isFile() || (info.size === 0 && file !== 'hands_solution_simd_wasm_bin.data')) {
    throw new Error(`Incomplete MediaPipe resource: ${file}`);
  }
}
for (const file of manifest.files) {
  const dest = join(destination, file);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(source, file), dest);
}
console.log(`Bundled ${manifest.files.length} official MediaPipe Hands ${manifest.version} runtime resources`);
