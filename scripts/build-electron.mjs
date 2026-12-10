import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { build } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-electron');

fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(rootDir, 'server.ts')],
  outfile: path.join(outDir, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: false,
  external: ['express', '@google/genai', 'vite', 'dotenv', 'ws', 'ffmpeg-static'],
  banner: {
    js: '// Bundled NoxChart embedded Express server for Electron desktop packaging\n',
  },
});

console.log('[build-electron] Bundled dist-electron/server.mjs successfully.');
