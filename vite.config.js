import { defineConfig } from 'vite';
import { gzipSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

/** Packs the models and baked light in the built site (99 MB to about 43 MB); src/engine/getBin.js unpacks them. */
const pack = () => {
  let out;
  return {
    name: 'pack-bins', apply: 'build', configResolved(c) { out = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      for (const dir of ['models', 'bake']) for (const f of fs.readdirSync(path.join(out, dir))) {
        if (!f.endsWith('.bin')) continue;
        const p = path.join(out, dir, f); fs.writeFileSync(p + '.z', gzipSync(fs.readFileSync(p), { level: 9 })); fs.rmSync(p);
      }
    },
  };
};

export default defineConfig({
  base: './', // works at any address, such as github.io/Orbit-Test/
  plugins: [pack()],
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['tests/**/*.test.js'], testTimeout: 60000 },
});
