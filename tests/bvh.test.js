import { describe, it, expect } from 'vitest';
import { buildBVH, trace, hit, join, share } from '../src/render/bvh.js';
import { RNG } from '../src/core/rng.js';

describe('ray tracing tree', () => {
  const r = new RNG(4), n = 1500, T = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const c = [r.range(-5, 5), r.range(-5, 5), r.range(-5, 5)]; for (let k = 0; k < 9; k++) T[i * 9 + k] = c[k % 3] + r.range(-0.4, 0.4); }
  const B = buildBVH(T);
  it('holds every triangle exactly once and stays shallow enough for the shader', () => { expect(new Set(B.order).size).toBe(n); let c = 0; for (let i = 0; i < B.nodes.length; i += 8) c += B.nodes[i + 7]; expect(c).toBe(n); expect(B.depth).toBeLessThan(28); });
  it('finds the same nearest hit as testing every triangle', () => {
    let hits = 0; for (let q = 0; q < 300; q++) { const o = [r.range(-6, 6), r.range(-6, 6), r.range(-6, 6)], d = [r.gauss(), r.gauss(), r.gauss()], l = Math.hypot(...d); d.forEach((v, k) => { d[k] = v / l; }); let t = Infinity; for (let i = 0; i < n; i++) { const h = hit(T, i * 9, o, d); if (h > 1e-5 && h < t) t = h; } const g = trace(B, T, o, d); if (g) { hits++; expect(g.t).toBeCloseTo(t, 6); } else expect(t).toBe(Infinity); }
    expect(hits).toBeGreaterThan(50);
  });
  it('copes with triangles piled in one place', () => { const S = new Float32Array(90).map((_, i) => [0, 0, 0, 1, 0, 0, 0, 1, 0][i % 9]); expect(buildBVH(S).order.length).toBe(10); });
});

describe('a tree built in four parts', () => {
  it('finds the same things as one built whole', () => {
    let k = 1; const r = () => { k = (k * 16807) % 2147483647; return k / 2147483647; }, tri = new Float32Array(4000 * 9); for (let i = 0; i < 4000; i++) { const c = [r() * 20, r() * 2, r() * 2]; for (let j = 0; j < 9; j++) tri[i * 9 + j] = c[j % 3] + (r() - 0.5) * 0.2; }
    const whole = buildBVH(tri), g = share(tri), tree = join(g.map((x) => x.id), g.map((x) => buildBVH(x.tri))); expect([...tree.order].sort((a, b) => a - b)).toEqual(Array.from({ length: 4000 }, (_, i) => i));
    for (let i = 0; i < 300; i++) { const o = [r() * 20, r() * 2, r() * 2], d = [r() - 0.5, r() - 0.5, r() - 0.5]; expect(trace(tree, tri, o, d)?.t ?? -1).toBeCloseTo(trace(whole, tri, o, d)?.t ?? -1, 5); }
  });
});
