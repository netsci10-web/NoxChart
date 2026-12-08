import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const asciiTmpDir = path.join(rootDir, '.tmp-electron');

const requestedTargets = process.argv.slice(2).filter(Boolean);
const targets = requestedTargets.length > 0 ? requestedTargets : ['nsis', 'portable'];

fs.mkdirSync(asciiTmpDir, { recursive: true });

const builderBin = path.join(
  rootDir,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder'
);

const env = {
  ...process.env,
  TEMP: asciiTmpDir,
  TMP: asciiTmpDir,
  TMPDIR: asciiTmpDir,
};

try {
  for (const target of targets) {
    console.log(`[dist-win] Building Windows target "${target}" sequentially...`);
    const res = spawnSync(builderBin, ['--win', target, '--x64'], {
      cwd: rootDir,
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (res.status !== 0) {
      process.exit(res.status ?? 1);
    }
  }
} finally {
  try {
    fs.rmSync(asciiTmpDir, { recursive: true, force: true });
  } catch {
    // Non-fatal cleanup error
  }
}
