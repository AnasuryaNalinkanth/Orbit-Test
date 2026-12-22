// Compiles the path tracer (g++ or $CXX). --test also runs its analytic self-test.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXE = path.join(ROOT, 'baker', 'build', process.platform === 'win32' ? 'pathtracer.exe' : 'pathtracer');

function compiler() {
  if (process.env.CXX) return process.env.CXX;
  const winget = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(winget)) {
    for (const d of fs.readdirSync(winget)) {
      const g = path.join(winget, d, 'mingw64', 'bin', 'g++.exe');
      if (d.startsWith('BrechtSanders.WinLibs') && fs.existsSync(g)) return g;
    }
  }
  return 'g++';
}

export function buildBaker() {
  fs.mkdirSync(path.dirname(EXE), { recursive: true });
  const cxx = compiler();
  const env = { ...process.env, PATH: path.isAbsolute(cxx) ? path.dirname(cxx) + path.delimiter + process.env.PATH : process.env.PATH };
  execFileSync(cxx, ['-O3', '-march=native', '-std=c++17', '-pthread', '-static',
    ...(process.platform === 'win32' ? ['-Wa,-muse-unaligned-vector-move'] : []), // GCC on Windows does not keep the stack aligned for AVX: random crashes
    path.join(ROOT, 'baker', 'pathtracer.cpp'), '-o', EXE], { stdio: 'inherit', env });
  return EXE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildBaker();
  console.log('built', EXE);
  if (process.argv.includes('--test')) execFileSync(EXE, ['--selftest'], { stdio: 'inherit' });
}
