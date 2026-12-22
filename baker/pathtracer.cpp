// Offline light baker: BVH-accelerated path tracer with next-event estimation.
//   pathtracer scene.bin outDir [spp] [probeSpp] [bounces]
//   pathtracer --selftest
// Lightmap RGB = irradiance from the luminaires (direct + diffuse bounces).
// Lightmap A   = irradiance per unit Earth radiance arriving through windows.
// Probes       = L1 spherical-harmonic irradiance, E(n) = c + D.n.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <thread>
#include <vector>

struct V { float x, y, z; };
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline V norm(V a) { float l = std::sqrt(dot(a, a)); return l > 0 ? a * (1.0f / l) : a; }
static const float PI = 3.14159265358979f;
// directions below this y see the Earth from 418 km (angular radius 69.8 degrees)
static const float EARTH_Y = -0.345f;

struct Tri { V p0, e1, e2, n; V albedo, emit; float uv[6]; int bake; };
struct Node { V lo, hi; int left, start, count; };

struct Rng {
  uint64_t s;
  explicit Rng(uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ull + 0x2545F4914F6CDD1Dull) {}
  float next() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return float(s >> 40) * (1.0f / 16777216.0f); }
};

struct Scene {
  std::vector<Tri> tris;
  std::vector<Node> nodes;
  std::vector<int> lights;
  std::vector<float> cdf;

  static V lo3(V a, V b) { return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}; }
  static V hi3(V a, V b) { return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)}; }
  static float axis(V a, int k) { return k == 0 ? a.x : k == 1 ? a.y : a.z; }
  static V centroid(const Tri& t) { return t.p0 + (t.e1 + t.e2) * (1.0f / 3); }

  void build() {
    nodes.clear(); nodes.reserve(tris.size() * 2);
    nodes.push_back({});
    split(0, 0, (int)tris.size());
    lights.clear(); cdf.clear();
    float acc = 0;
    for (int i = 0; i < (int)tris.size(); i++) {
      const Tri& t = tris[i];
      float e = t.emit.x + t.emit.y + t.emit.z;
      if (e <= 0) continue;
      V c = cross(t.e1, t.e2);
      acc += e * 0.5f * std::sqrt(dot(c, c));
      lights.push_back(i); cdf.push_back(acc);
    }
    for (float& v : cdf) v /= acc;
  }
  void split(int id, int start, int count) {
    V lo{1e30f, 1e30f, 1e30f}, hi{-1e30f, -1e30f, -1e30f}, clo = lo, chi = hi;
    for (int i = start; i < start + count; i++) {
      const Tri& t = tris[i];
      for (V p : {t.p0, t.p0 + t.e1, t.p0 + t.e2}) { lo = lo3(lo, p); hi = hi3(hi, p); }
      V c = centroid(t); clo = lo3(clo, c); chi = hi3(chi, c);
    }
    nodes[id] = {lo, hi, -1, start, count};
    if (count <= 4) return;
    V d = chi - clo;
    int k = d.x > d.y && d.x > d.z ? 0 : d.y > d.z ? 1 : 2;
    int mid = count / 2;
    std::nth_element(tris.begin() + start, tris.begin() + start + mid, tris.begin() + start + count,
                     [k](const Tri& a, const Tri& b) { return axis(centroid(a), k) < axis(centroid(b), k); });
    int left = (int)nodes.size();
    nodes.push_back({}); nodes.push_back({});
    nodes[id].left = left;
    split(left, start, mid);
    split(left + 1, start + mid, count - mid);
  }
  static bool slab(const Node& n, V o, V inv, float tmax) {
    float t0 = 0, t1 = tmax;
    for (int k = 0; k < 3; k++) {
      float a = (axis(n.lo, k) - axis(o, k)) * axis(inv, k), b = (axis(n.hi, k) - axis(o, k)) * axis(inv, k);
      if (a > b) std::swap(a, b);
      t0 = a > t0 ? a : t0; t1 = b < t1 ? b : t1;
      if (t0 > t1) return false;
    }
    return true;
  }
  // nearest hit; with any=true returns at the first blocker
  int hit(V o, V d, float& t, bool any = false) const {
    V inv{1 / d.x, 1 / d.y, 1 / d.z};
    int stack[64], sp = 0, best = -1;
    stack[sp++] = 0;
    while (sp) {
      const Node& n = nodes[stack[--sp]];
      if (!slab(n, o, inv, t)) continue;
      if (n.left >= 0) { stack[sp++] = n.left; stack[sp++] = n.left + 1; continue; }
      for (int i = n.start; i < n.start + n.count; i++) {
        const Tri& tr = tris[i];
        V p = cross(d, tr.e2); float det = dot(tr.e1, p);
        if (std::fabs(det) < 1e-12f) continue;
        float f = 1 / det; V s = o - tr.p0; float u = f * dot(s, p);
        if (u < -1e-5f || u > 1 + 1e-5f) continue;
        V q = cross(s, tr.e1); float v = f * dot(d, q);
        if (v < -1e-5f || u + v > 1 + 1e-5f) continue;
        float tt = f * dot(tr.e2, q);
        if (tt > 1e-4f && tt < t) { t = tt; best = i; if (any) return best; }
      }
    }
    return best;
  }
  // one light sample: returns emitted radiance times geometry / pdf, and the direction
  V sampleLight(V x, Rng& r, V& dir) const {
    if (lights.empty()) return {0, 0, 0};
    // pick a light in proportion to its likely contribution here (power / distance^2),
    // so luminaires in other modules rarely waste a sample
    static thread_local std::vector<float> w8;
    w8.resize(lights.size());
    float acc = 0;
    for (size_t i = 0; i < lights.size(); i++) {
      const Tri& T = tris[lights[i]];
      V d = centroid(T) - x;
      float power = cdf[i] - (i ? cdf[i - 1] : 0);
      float facing = -dot(d, T.n) > 0 ? 1.0f : 0.05f;
      acc += power * facing / (dot(d, d) + 0.25f);
      w8[i] = acc;
    }
    size_t k = std::lower_bound(w8.begin(), w8.end(), r.next() * acc) - w8.begin();
    if (k >= lights.size()) k = lights.size() - 1;
    float pick = (w8[k] - (k ? w8[k - 1] : 0)) / acc;
    const Tri& L = tris[lights[k]];
    float a = std::sqrt(r.next()), b = r.next();
    V y = L.p0 + L.e1 * (a * (1 - b)) + L.e2 * (a * b);
    V w = y - x; float r2 = dot(w, w), dist = std::sqrt(r2);
    if (dist < 1e-4f) return {0, 0, 0};
    dir = w * (1 / dist);
    float cosL = -dot(dir, L.n);
    if (cosL <= 0 || pick <= 0) return {0, 0, 0};
    float t = dist - 2e-3f;
    if (t > 0 && hit(x, dir, t, true) >= 0) return {0, 0, 0};
    V c = cross(L.e1, L.e2);
    float area = 0.5f * std::sqrt(dot(c, c));
    return L.emit * (cosL * area / (std::max(r2, 0.01f) * pick));
  }
  static V cosineDir(V n, Rng& r) {
    float a = 2 * PI * r.next(), s = r.next(), q = std::sqrt(s);
    V t = std::fabs(n.x) < 0.9f ? V{1, 0, 0} : V{0, 1, 0};
    V b = norm(cross(n, t)); t = cross(b, n);
    return norm(t * (std::cos(a) * q) + b * (std::sin(a) * q) + n * std::sqrt(1 - s));
  }
  V direct(V x, V n, Rng& r) const {
    V dir, li = sampleLight(x, r, dir);
    float c = dot(n, dir);
    return c > 0 ? li * c : V{0, 0, 0};
  }
  // Irradiance arriving along one path leaving x in direction d (luminaire NEE at
  // each vertex; escapes through windows toward the Earth counted in 'earth').
  V trace(V x, V d, int bounces, Rng& r, float& earth) const {
    V sum{0, 0, 0}, thr{1, 1, 1};
    for (int b = 0; b < bounces; b++) {
      float t = 1e9f;
      int i = hit(x, d, t);
      if (i < 0) { if (d.y < EARTH_Y) earth += (thr.x + thr.y + thr.z) / 3; break; }
      const Tri& tr = tris[i];
      if (dot(tr.n, d) > 0) break;  // back face: inside a wall
      thr = thr * tr.albedo;
      x = x + d * t + tr.n * 1e-3f;
      sum = sum + thr * direct(x, tr.n, r);
      if (b + 1 < bounces) d = cosineDir(tr.n, r);
    }
    return sum;
  }
  V irradiance(V x, V n, int spp, int bounces, Rng& r, float& earth) const {
    V e{0, 0, 0}; float ea = 0;
    for (int s = 0; s < spp; s++) {
      e = e + direct(x, n, r);
      e = e + trace(x, cosineDir(n, r), bounces, r, ea);
    }
    earth = PI * ea / spp;
    return e * (1.0f / spp);
  }
};

static void parallel(int n, void (*fn)(int, void*), void* ctx) {
  std::atomic<int> next{0};
  std::vector<std::thread> th;
  unsigned c = std::max(1u, std::thread::hardware_concurrency());
  for (unsigned i = 0; i < c; i++) th.emplace_back([&] { for (;;) { int a = next.fetch_add(64); if (a >= n) break; for (int k = a; k < std::min(n, a + 64); k++) fn(k, ctx); } });
  for (auto& t : th) t.join();
}

static uint16_t half(float f) {
  uint32_t x; std::memcpy(&x, &f, 4);
  uint32_t s = (x >> 16) & 0x8000; int e = int((x >> 23) & 255) - 112; uint32_t m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return (uint16_t)s; m |= 0x800000; return (uint16_t)(s | (m >> (14 - e))); }
  if (e >= 31) return (uint16_t)(s | 0x7bff);
  return (uint16_t)(s | (e << 10) | (m >> 13));
}

static void writeFile(const std::string& path, const std::vector<uint16_t>& d) {
  FILE* f = std::fopen(path.c_str(), "wb");
  if (!f) { std::fprintf(stderr, "cannot write %s\n", path.c_str()); std::exit(1); }
  std::fwrite(d.data(), 2, d.size(), f); std::fclose(f);
}

static void quad(Scene& s, V p, V e1, V e2, V albedo, V emit) {
  V n = norm(cross(e1, e2));
  s.tris.push_back({p, e1, e2, n, albedo, emit, {0}, 0});
  s.tris.push_back({p + e1 + e2, e1 * -1, e2 * -1, n, albedo, emit, {0}, 0});
}

static int selftest() {
  int fail = 0;
  auto check = [&](const char* name, float got, float want, float tol) {
    bool ok = std::fabs(got - want) <= tol * want;
    std::printf("%s %s: got %.4f want %.4f\n", ok ? "ok  " : "FAIL", name, got, want);
    if (!ok) fail++;
  };
  {  // point under the centre of a 2x2 square emitter 1 m away: analytic form factor
    Scene s; quad(s, {-1, 1, -1}, {2, 0, 0}, {0, 0, 2}, {0, 0, 0}, {1, 1, 1}); s.build();
    Rng r(1); float ea;
    V e = s.irradiance({0, 0, 0}, {0, 1, 0}, 40000, 1, r, ea);
    float X = 1, F = 4 * (1 / (2 * PI)) * 2 * (X / std::sqrt(1 + X * X)) * std::atan(X / std::sqrt(1 + X * X));
    check("square light form factor", e.x, PI * F, 0.02f);
  }
  {  // furnace: closed cube, every wall emits L with albedo rho -> E = pi L sum rho^k
    Scene s; V rho{0.5f, 0.5f, 0.5f}, L{1, 1, 1};
    V o{-1, -1, -1}, X{2, 0, 0}, Y{0, 2, 0}, Z{0, 0, 2};
    quad(s, o, Z, X, rho, L); quad(s, o + Y, X, Z, rho, L); quad(s, o, X, Y, rho, L);  // normals face inward
    quad(s, o + Z, Y, X, rho, L); quad(s, o, Y, Z, rho, L); quad(s, o + X, Z, Y, rho, L);
    s.build(); Rng r(2); float ea;
    V e = s.irradiance({0, -0.999f, 0}, {0, 1, 0}, 200000, 5, r, ea);
    check("furnace 5 bounces", e.x, PI * (1 + 0.5f + 0.25f + 0.125f + 0.0625f + 0.03125f), 0.03f);
  }
  {  // open sky below: full hemisphere facing down receives the Earth cap only
    Scene s; quad(s, {-1, 50, -1}, {2, 0, 0}, {0, 0, 2}, {0, 0, 0}, {1, 1, 1}); s.build();
    Rng r(3); float ea;
    s.irradiance({0, 0, 0}, {0, -1, 0}, 200000, 5, r, ea);
    check("earth cap irradiance", ea, PI * (1 - EARTH_Y * EARTH_Y), 0.02f);
  }
  return fail ? 1 : 0;
}

int main(int argc, char** argv) {
  if (argc > 1 && std::strcmp(argv[1], "--selftest") == 0) return selftest();
  if (argc < 3) { std::fprintf(stderr, "usage: pathtracer scene.bin outDir [spp] [probeSpp] [bounces]\n"); return 2; }
  const int spp = argc > 3 ? std::atoi(argv[3]) : 768, pspp = argc > 4 ? std::atoi(argv[4]) : 768, bounces = argc > 5 ? std::atoi(argv[5]) : 5;
  FILE* f = std::fopen(argv[1], "rb");
  if (!f) { std::fprintf(stderr, "cannot open %s\n", argv[1]); return 1; }
  // header: nTris, atlasW, atlasH, nx, ny, nz (int32); probe min xyz, spacing, nZones (float)
  int h[6]; float g[4]; int nz = 0;
  if (std::fread(h, 4, 6, f) != 6 || std::fread(g, 4, 4, f) != 4 || std::fread(&nz, 4, 1, f) != 1) return 1;
  std::vector<float> zones(nz * 6);
  if (std::fread(zones.data(), 4, zones.size(), f) != zones.size()) return 1;
  Scene s;
  for (int i = 0; i < h[0]; i++) {
    float d[22];  // p0 p1 p2 (9), uv x3 (6), albedo (3), emission (3), bake flag (1)
    if (std::fread(d, 4, 22, f) != 22) { std::fprintf(stderr, "truncated scene\n"); return 1; }
    Tri t{};
    t.p0 = {d[0], d[1], d[2]}; t.e1 = V{d[3], d[4], d[5]} - t.p0; t.e2 = V{d[6], d[7], d[8]} - t.p0;
    t.n = norm(cross(t.e1, t.e2));
    std::memcpy(t.uv, d + 9, 24);
    t.albedo = {d[15], d[16], d[17]}; t.emit = {d[18], d[19], d[20]}; t.bake = d[21] > 0.5f;
    s.tris.push_back(t);
  }
  std::fclose(f);
  const int W = h[1], H = h[2];

  // ---- rasterise charts into texels (centre inside, or within one texel of an edge)
  struct Texel { V p, n; float err; };
  std::vector<Texel> tex((size_t)W * H, Texel{{0, 0, 0}, {0, 0, 0}, 1e9f});
  for (const Tri& t : s.tris) {
    if (!t.bake) continue;
    float ax = t.uv[0] * W, ay = t.uv[1] * H, bx = t.uv[2] * W, by = t.uv[3] * H, cx = t.uv[4] * W, cy = t.uv[5] * H;
    float den = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (std::fabs(den) < 1e-8f) continue;
    int x0 = std::max(0, int(std::floor(std::min({ax, bx, cx}) - 1))), x1 = std::min(W - 1, int(std::ceil(std::max({ax, bx, cx}) + 1)));
    int y0 = std::max(0, int(std::floor(std::min({ay, by, cy}) - 1))), y1 = std::min(H - 1, int(std::ceil(std::max({ay, by, cy}) + 1)));
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      float px = x + 0.5f, py = y + 0.5f;
      float v = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / den, w = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / den, u = 1 - v - w;
      float cu = std::max(u, 0.f), cv = std::max(v, 0.f), cw = std::max(w, 0.f), sum = cu + cv + cw;
      cu /= sum; cv /= sum; cw /= sum;
      float ex = ax * cu + bx * cv + cx * cw - px, ey = ay * cu + by * cv + cy * cw - py, err = ex * ex + ey * ey;
      Texel& T = tex[(size_t)y * W + x];
      if (err > 1.0f || err >= T.err) continue;
      T = {t.p0 + t.e1 * cv + t.e2 * cw + t.n * 2e-3f, t.n, err};
    }
  }
  s.build();  // reorders triangles, so rasterise first
  std::vector<int> used;
  for (int i = 0; i < W * H; i++) if (tex[i].err < 1e8f) used.push_back(i);
  std::printf("atlas %dx%d, %zu texels, %zu triangles, %zu light triangles, %d spp, %d bounces\n", W, H, used.size(), s.tris.size(), s.lights.size(), spp, bounces);
  std::fflush(stdout);

  std::vector<float> lm((size_t)W * H * 4, 0.f);
  struct Ctx { Scene* s; std::vector<Texel>* tex; std::vector<int>* used; std::vector<float>* out; int spp, b; } ctx{&s, &tex, &used, &lm, spp, bounces};
  parallel((int)used.size(), [](int k, void* c) {
    Ctx& x = *static_cast<Ctx*>(c);
    int i = (*x.used)[k]; Rng r(i + 1); float ea;
    V e = x.s->irradiance((*x.tex)[i].p, (*x.tex)[i].n, x.spp, x.b, r, ea);
    float* o = &(*x.out)[(size_t)i * 4];
    o[0] = e.x; o[1] = e.y; o[2] = e.z; o[3] = ea;
  }, &ctx);

  // dilate into the padding so bilinear filtering never picks up black
  std::vector<char> valid((size_t)W * H, 0);
  for (int i : used) valid[i] = 1;
  for (int pass = 0; pass < 3; pass++) {
    std::vector<char> nv = valid;
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      size_t i = (size_t)y * W + x;
      if (valid[i]) continue;
      float acc[4] = {0}; int n = 0;
      for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
        int xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || !valid[(size_t)yy * W + xx]) continue;
        for (int c = 0; c < 4; c++) acc[c] += lm[((size_t)yy * W + xx) * 4 + c];
        n++;
      }
      if (n) { for (int c = 0; c < 4; c++) lm[i * 4 + c] = acc[c] / n; nv[i] = 1; }
    }
    valid.swap(nv);
  }
  std::vector<uint16_t> out(lm.size());
  for (size_t i = 0; i < lm.size(); i++) out[i] = half(lm[i]);
  const std::string dir = argv[2];
  writeFile(dir + "/lightmap.bin", out);

  // ---- probes
  const int nx = h[3], ny = h[4], npz = h[5], N = nx * ny * npz;
  std::printf("probes %dx%dx%d, %d spp\n", nx, ny, npz, pspp);
  std::fflush(stdout);
  std::vector<float> pr((size_t)N * 16, 0.f);
  std::vector<char> pv(N, 0);
  struct PC { Scene* s; float* g; std::vector<float>* zones; std::vector<float>* pr; std::vector<char>* pv; int nx, ny, spp, b; } pc{&s, g, &zones, &pr, &pv, nx, ny, pspp, bounces};
  parallel(N, [](int k, void* c) {
    PC& q = *static_cast<PC*>(c);
    V p{q.g[0] + (k % q.nx) * q.g[3], q.g[1] + (k / q.nx % q.ny) * q.g[3], q.g[2] + (k / (q.nx * q.ny)) * q.g[3]};
    bool inside = false;
    for (size_t z = 0; z < q.zones->size(); z += 6) {
      const float* b = &(*q.zones)[z];
      if (p.x >= b[0] && p.y >= b[1] && p.z >= b[2] && p.x <= b[3] && p.y <= b[4] && p.z <= b[5]) inside = true;
    }
    if (!inside) return;
    Rng r(k + 7919);
    float sh[4][4] = {{0}};  // [constant, x, y, z][r,g,b,earth]
    auto add = [&](V d, float cr, float cg, float cb, float ce) {
      const float basis[4] = {1, d.x, d.y, d.z};
      for (int i = 0; i < 4; i++) { sh[i][0] += cr * basis[i]; sh[i][1] += cg * basis[i]; sh[i][2] += cb * basis[i]; sh[i][3] += ce * basis[i]; }
    };
    int back = 0;
    for (int n = 0; n < q.spp; n++) {
      // luminaires: integral of L over solid angle
      V ld, li = q.s->sampleLight(p, r, ld);
      if (li.x + li.y + li.z > 0) add(ld, li.x / (4 * PI), li.y / (4 * PI), li.z / (4 * PI), 0);
      // everything else: uniform sphere, mean radiance
      float z = 1 - 2 * r.next(), a = 2 * PI * r.next(), rr = std::sqrt(std::max(0.f, 1 - z * z));
      V d{rr * std::cos(a), z, rr * std::sin(a)};
      float t = 1e9f;
      int i = q.s->hit(p, d, t);
      if (i < 0) { if (d.y < EARTH_Y) add(d, 0, 0, 0, 1); continue; }
      const Tri& tr = q.s->tris[i];
      if (dot(tr.n, d) > 0) { back++; continue; }
      if (tr.emit.x + tr.emit.y + tr.emit.z > 0) continue;
      V x = p + d * t + tr.n * 1e-3f;
      float ea = 0;
      V E = q.s->direct(x, tr.n, r) + q.s->trace(x, Scene::cosineDir(tr.n, r), q.b - 1, r, ea);
      V L = tr.albedo * E * (1 / PI);
      add(d, L.x, L.y, L.z, (tr.albedo.x + tr.albedo.y + tr.albedo.z) / 3 * ea);
    }
    if (back > q.spp / 4) return;  // probe is buried in geometry
    float* o = &(*q.pr)[(size_t)k * 16];
    for (int i = 0; i < 4; i++) for (int ch = 0; ch < 4; ch++) o[i * 4 + ch] = sh[i][ch] / q.spp * (i ? 2 * PI : PI);
    (*q.pv)[k] = 1;
  }, &pc);
  // grow valid probes by one cell so trilinear filtering near walls stays lit
  {
    std::vector<char> nv = pv;
    std::vector<float> np = pr;
    for (int k = 0; k < N; k++) {
      if (pv[k]) continue;
      int x = k % nx, y = k / nx % ny, z = k / (nx * ny), n = 0; float acc[16] = {0};
      for (int dz = -1; dz <= 1; dz++) for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
        int xx = x + dx, yy = y + dy, zz = z + dz;
        if (xx < 0 || yy < 0 || zz < 0 || xx >= nx || yy >= ny || zz >= npz) continue;
        int j = (zz * ny + yy) * nx + xx;
        if (!pv[j]) continue;
        for (int c = 0; c < 16; c++) acc[c] += pr[(size_t)j * 16 + c];
        n++;
      }
      if (n) { for (int c = 0; c < 16; c++) np[(size_t)k * 16 + c] = acc[c] / n; nv[k] = 1; }
    }
    pr.swap(np);
  }
  for (int i = 0; i < 4; i++) {
    std::vector<uint16_t> v((size_t)N * 4);
    for (int k = 0; k < N; k++) for (int ch = 0; ch < 4; ch++) v[(size_t)k * 4 + ch] = half(pr[(size_t)k * 16 + i * 4 + ch]);
    writeFile(dir + "/probe" + std::to_string(i) + ".bin", v);
  }
  std::printf("done\n");
  return 0;
}
