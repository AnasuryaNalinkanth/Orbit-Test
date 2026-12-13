# Build Plan — First-Person ISS Exploration (browser, Three.js r185)

This is the working plan for the project. Each phase is a set of small steps that can be executed
in order. Every step names its files, what "done" looks like, and how it is checked. Status markers:
`[x]` done, `[~]` in progress, `[ ]` not started, `[!]` blocked or cut (with the reason).

Reference bar: the three photos supplied with the request (Cupola over night Earth, cluttered US Lab,
astronaut in a lab module). Everything is built clean-room from first principles and real ISS facts;
no other game or project is inspected or copied.

---

## 0. Ground rules and honesty constraints

- **Measure before claiming.** Performance numbers come only from `npm run bench` output on a named
  machine. The development machine is Windows 11, i7-10700F, RTX 5060 Ti, 16 GB. **No Apple Silicon
  hardware is available**, so the "60 FPS at 1080p on Apple Silicon" target can be designed for
  (budgets, adaptive resolution) but **cannot be verified here**. The final report must say so.
- **No image-generation model is available in this environment.** "Original image-generated
  textures" are therefore produced by a seeded procedural pipeline (`tools/gen-textures.mjs`), and
  the "original visual targets" are (a) the user's three photos and (b) captured in-engine frames.
  The report must state this plainly.
- **Path tracer target is 768 samples/texel, 5 diffuse bounces.** The baker must log the actual
  spp/bounces used and wall-clock time; if a cheaper setting is ever used for iteration, the
  shipped bake must be re-run at the target and the log committed.
- **4K trailer** is captured from the running engine (deterministic offline frame stepping),
  encoded in-browser with WebCodecs. If the GPU/browser can't encode 4K H.264, fall back to VP9 or
  to PNG frames and say which was produced.
- **WebGPU HDR output** is optional in the brief. It is the first thing cut if time runs short, and
  the report says so.
- Every step ends with something runnable. Commit after each phase (`git commit`, local only).

---

## 1. Architecture (decided)

```
index.html, vite.config.js
src/
  core/        rng.js (seeded RNG, hashing), noise.js (3D gradient noise, fBm)
  sim/         orbit.js (orbit, Sun, Moon, GMST, eclipse + reddening)      [pure, tested]
               physics.js (OBB static world, spatial grid, zero-g bodies)  [pure, tested]
               systems.js (life support / power / thermal model)           [pure, tested]
               env.worker.js (runs orbit + systems + floating bodies off the main thread)
  scene/       stationDef.js (single source of truth: surfaces, colliders, lights, rails,
               windows, props, zones, interactables)                        [pure, tested]
               geometry.js (triangulation, UVs, lightmap atlas packing)     [pure, tested]
  render/      renderer.js (two-scene HDR pipeline), post.js (GTAO, bloom, exposure, grade),
               materials.js (PBR patches: micro-normal, smudges, lightmap, probes),
               stationBuilder.js, dressing.js (cables, bags, laptops, labels — instanced/batched),
               exterior.js (hull, truss, arrays, radiators, arm, docked vehicle),
               earth.js (surface, clouds, atmosphere, night lights, glint, airglow),
               sky.js (stars, Milky Way, nebulae, galaxies, Moon, Sun, meteors, debris),
               screens.js (live CanvasTexture consoles), glsl.js (shared shader chunks)
  game/        player.js (zero-g controller), interact.js, hud.js, audio.js, eva.js, story.js
  engine/      profiler.js (GPU timer queries, overlay), quality.js (presets, adaptive res, fallbacks)
  capture/     trailer.js (scripted camera, fixed-step render, WebCodecs encode)
tools/         png.mjs, gen-textures.mjs, earthData.mjs, export-scene.mjs, build-baker.mjs,
               bake.mjs, benchmark.mjs, capture.mjs, trailer.mjs
baker/         src/*.cpp|h (C++17 path tracer, BVH, lightmaps, probes), tests/
public/        textures/ (generated), bake/ (generated lightmap + probes)
tests/         vitest suites
docs/          PLAN.md, ARCHITECTURE.md, PIPELINE.md, PERFORMANCE.md, REPORT.md
```

**Coordinate frames.** Station body frame in metres: +X along-track, +Y zenith ("overhead"),
+Z = X×Y. The station flies LVLH, so Earth is always below (−Y) and the sky turns once per orbit.
Space is a second scene in kilometres rendered first (camera at origin, same rotation), then the
station scene is drawn over it after a depth clear. This avoids float/depth precision problems
across 6,800 km.

**Lighting model.**
- Interior LED luminaires → baked by the C++ path tracer into an irradiance lightmap (RGB) plus a
  directional irradiance-probe volume (SH L1) for dynamic and instanced objects.
- Lightmap alpha = "Earth visibility" (irradiance through windows from the Earth disc per unit
  Earth radiance). At runtime it is multiplied by the current average Earth radiance, so earthshine
  through the Cupola brightens and dims with day/night.
- Sun → real-time directional light with PCF soft shadows; the shadow frustum covers the whole
  pressurised volume (~30 m) indoors and ~120 m during EVA. Colour and intensity from
  `sunlightAtStation()` (Earth shadow, finite disk, atmospheric reddening at orbital sunrise).
- A few real-time point lights for dynamic sources (headlamp, grow light, screens, status LEDs).
- HDR throughout; adaptive exposure (GPU luminance reduction, no CPU readback) gives the
  interior/exterior exposure contrast seen in the reference Cupola photo.

---

## 2. Phases and steps

### Phase A — Foundations  `[~]`
- [x] A1. Repo, `package.json` (three 0.185.1 pinned, vite, vitest, playwright-core, mediabunny), `.gitignore`, `git init`.
- [x] A2. Toolchain check: Node 26, git, GPU. Installed WinLibs GCC (winget) for the C++ baker.
- [x] A3. `src/core/rng.js`, `src/core/noise.js` — seeded, deterministic.
- [x] A4. `src/sim/orbit.js` — circular orbit (418 km, 51.64°), J2 nodal regression, Sun and Moon
      ephemerides, GMST, body frame, sub-satellite point, eclipse factor with reddening,
      opening-scene search (just after orbital sunrise near the eastern Mediterranean).
- [x] A5. `src/sim/physics.js` — OBB static world + grid broadphase, sphere contacts, raycast,
      zero-g bodies (SoA buffer for worker transfer), restitution, friction-induced spin, drag
      toward ventilation airflow.
- [x] A6. `src/scene/stationDef.js` — Unity, Destiny, Harmony (+4 crew quarters, PMA, docked
      vehicle hatch), Tranquility, Cupola (6 trapezoid windows + nadir window), Quest equipment
      lock + crew lock, Destiny nadir window; colliders derived from surfaces; lights, rails, zones,
      props, interactables. Smoke test: 122 surfaces, 411 colliders, 43 luminaires, 94 rails.
- [ ] A7. `vite.config.js`, `index.html`, minimal `src/main.js` that opens a WebGL2 canvas.
- [ ] A8. Vitest suites: rng determinism; orbit period ≈ 92.8 min, altitude constant, inclination,
      Sun direction at solstice/equinox, eclipse fraction ≈ 35–40 % of an orbit; physics momentum
      conservation in pair collisions, no tunnelling at 3 m/s, raycast vs analytic box;
      stationDef: every surface normal faces its module's interior, colliders don't intrude into the
      aisle, all tunnels connect, spawn point is collision-free.
      **Done when** `npm test` is green offline.

### Phase B — Asset pipeline (procedural "photographic" textures)  `[~]`
- [x] B1. `tools/png.mjs` encoder/decoder (zlib only).
- [ ] B2. `tools/earthData.mjs` — clean-room hand-entered coarse coastlines (lon/lat polygons for
      all continents and major islands, water bodies: Hudson Bay, Caspian, Baikal), mountain
      polylines (Himalaya, Andes, Rockies, Alps, Zagros, Tian Shan, Urals, Atlas, …), desert and
      rainforest regions, ~120 cities with weights, ~60 named geographic features for the
      in-game identifier.
- [ ] B3. Earth maps (equirectangular, seamless 3D-noise sampling):
      `earth_albedo.png` 4096×2048 (biomes by latitude/aridity/elevation, December seasonal snow,
      sea ice, continental-shelf turquoise), `earth_aux.png` (R elevation, G water, B city lights,
      A ice), `earth_clouds.png` (domain-warped fBm, ITCZ/subtropical/mid-latitude bands,
      cyclone spirals, jet-stream stretching). Shader adds high-frequency detail on top.
- [ ] B4. Moon albedo + height (craters, maria) 1024×512.
- [ ] B5. Station materials, each as albedo/normal/ORM(+emissive where needed):
      rack fronts (4 bay designs: systems, stowage, experiment, utility), deck with seat tracks,
      standoff/cable trays, bulkhead, Cupola frame (dark anodised, bolts, Velcro), MLI beta-cloth,
      Nomex fabric, brushed aluminium, solar cells, micro-detail normal, fingerprint/smudge mask.
- [ ] B6. `npm run assets` runs everything from one seed; writes a manifest with sizes and hashes.
      **Done when** re-running produces byte-identical files (test checks hashes).

### Phase C — Rendering core
- [ ] C1. `render/renderer.js`: WebGL2 renderer, HalfFloat HDR target, two-scene render
      (space km scene, then station m scene), resize, pixel-ratio and render-scale control.
- [ ] C2. `render/geometry.js` + `stationBuilder.js`: triangulate surfaces (holes supported), world
      UVs for tiling, lightmap UV1 from atlas, merge per module × material (spatial batching), frustum
      culling per module batch.
- [ ] C3. `render/materials.js`: MeshStandard/Physical patches via `onBeforeCompile` — micro-normal
      detail, smudge/fingerprint roughness modulation, wear on edges, lightmap (built-in channel 1)
      + Earth-visibility term, SH-probe volume for non-lightmapped objects.
- [ ] C4. Windows: custom glass shader (Fresnel reflection of a per-module reflection probe, faint
      smudges/scratches, slight tint, multiple panes) blending over the space render.
- [ ] C5. Sunlight: directional light + 4096 PCF soft shadow fitted to station bounds; EVA mode
      widens the frustum. Shadow updates throttled when the sun moves < 0.05°.
- [ ] C6. Post: GTAO (quality-gated), adaptive exposure (luminance mip chain + temporal adaptation),
      bloom (physically restrained, no flares), filmic tonemap + grade, subtle grain/vignette, SMAA;
      temporal accumulation when the camera is still.
- [ ] C7. Reflection probes: one cube capture per module at load (and when lights change),
      PMREM-filtered, used by metals and glass.
      **Done when** a fly-through shows lit, textured modules at stable 60 FPS on the dev GPU.

### Phase D — Earth and the universe
- [ ] D1. `render/glsl.js`: noise (3D texture-based fBm), Rayleigh+Mie single scattering with
      analytic optical depth, shared cloud-density function.
- [ ] D2. `render/earth.js`: icosphere in ECEF object space; surface shader (albedo + shader detail,
      elevation normal mapping, ocean GGX sun glint + Fresnel + wind normals, night lights with
      warm/white mix, terminator, aerial perspective), cloud shell (coverage + high-frequency detail,
      lit self-shadowing, parallax, cloud shadows on the ground, night lightning flashes),
      atmosphere shell (limb, thin blue line, golden terminator), green airglow layer on the night limb.
- [ ] D3. `render/sky.js`: ~40 real bright stars (Orion, Big Dipper, Crux recognisable) + ~60k
      procedural stars with a realistic magnitude distribution and B−V colours, concentrated
      toward the galactic plane; Milky Way band in galactic coordinates with dust lanes; subtle
      nebulae, Magellanic Clouds, Andromeda, faint distant galaxies, Pleiades; Moon (phase-correct
      lighting, earthshine) at true direction with true angular size; Sun disc (limb-darkened, HDR);
      occasional meteors on the night side; rare orbital debris glints.
- [ ] D4. Orbit integration: Earth orientation from GMST + body basis; Sun/Moon directions; starfield
      rotates once per orbit; time-warp keys (1×, 10×, 60×, 300×).
      **Done when** the Cupola view over a terminator reads as orbital photography in a side-by-side
      with reference photo 1 (captured and saved to `captures/`).

### Phase E — Station detail and storytelling
- [ ] E1. `render/dressing.js`, seeded per module: cable bundles (merged tubes by colour), cargo
      bags with straps and Velcro, laptops on articulated arms, instrument boxes protruding from
      racks, vents, labels (PORT/STBD/DECK/OVHD, "TO NODE 2", rack IDs), handrails (instanced),
      foot restraints, luminaire meshes, hatch rims with blue trim.
- [ ] E2. Functional props: glovebox, plant growth chamber (pink-red LEDs), fluids rack, cycle
      ergometer, treadmill, resistive exercise device, toilet compartment, life-support rack,
      galley table + food warmer + food/drink pouches, comms station + headset, robotics workstation,
      EVA suits, depress panel, crew quarters (sleeping bag, laptop, photos, notes, patches).
- [ ] E3. Story details: procedurally drawn photographs, original mission patches, handwritten notes
      (canvas text in a handwriting font), a calendar with crossed-off days, an unfinished
      experiment log. Original names only; no real people's likenesses.
- [ ] E4. `render/exterior.js`: MLI-wrapped hulls, MMOD shields, truss with lattice detail,
      8 sun-tracking solar wings (alpha/beta joints), radiators, robotic arm (6 joints), docked
      visiting vehicle (original design), antennas, external lights.

### Phase F — Zero-g gameplay
- [ ] F1. `game/player.js`: body sphere (r 0.28 m) with momentum; push-off (hold Space to charge,
      only within arm's reach of a surface); hand-walking (WASD only when a surface is in reach);
      handrail grab (F / right mouse) constrains motion to the rail; rotational inertia with damping
      only while holding; Q/E roll; head bob/breathing sway and inertial camera lag; collision with
      restitution and a muffled bump sound.
- [ ] F2. Floating objects in the worker (pens, tools, tape, pouches, bags, clipboard pages) with
      grab / release / throw (left click) and spin; contact events → audio.
- [ ] F3. Water droplet experiment: wobbling droplets (spring-mass surface shader) that merge and
      stick to surfaces.
- [ ] F4. Smooth module transitions: zone tracking, HUD module name, per-zone acoustics crossfade.

### Phase G — Systems, interaction, audio
- [ ] G1. `sim/systems.js` + worker: cabin pressure, ppO2, ppCO2, temperature cycling, humidity,
      power generation vs eclipse, battery state of charge, coolant loops.
- [ ] G2. `render/screens.js`: live telemetry consoles (altitude, velocity, lat/lon, ground-track
      map, beta angle, next sunrise/sunset countdown, life support, power).
- [ ] G3. `game/interact.js`: look-at + E to use: terminals (full-screen console UI), experiments,
      camera (hold to zoom, identify Earth features / bright stars / Moon), robotics workstation
      (drive the arm with keys, end-effector camera feed on the monitor), comms (radio chatter),
      galley (release a drink pouch droplet), crew-quarter notes, hatches.
- [ ] G4. `game/audio.js` (Web Audio, spatial): ventilation hum per module (fan sources at real
      positions, different spectra), electrical buzz, pump cycling, occasional mechanical clunks,
      computer alerts, radio with Quindar tones, contact sounds scaled by impulse, muffled movement,
      per-module convolution reverb; EVA = suit fan, breathing and radio only.
- [ ] G5. `game/eva.js`: depress sequence (pressure gauge falls, sound fades to silence), outer hatch
      opens, suit HUD, jetpack thrusters with propellant, safety tether, an inspection task on the
      truss (find and photograph a micrometeoroid strike on a radiator).

### Phase H — Offline C++ global illumination
- [ ] H1. `tools/export-scene.mjs`: same `stationDef` + `geometry.js` → `bake/scene.bin`
      (triangles, albedo, emission, lightmap UVs, atlas size, probe grid) + `scene.json` manifest.
- [ ] H2. `baker/src`: PCG32, SAH-binned BVH (flattened), Möller–Trumbore, cosine sampling,
      next-event estimation on emissive triangles (power-weighted), 5 diffuse bounces, 768 spp per
      texel, multithreaded (std::thread), texel rasterisation with conservative coverage, dilation
      of chart padding, Earth-visibility channel through windows, SH-L1 irradiance probes with
      inside-wall invalidation and neighbour fill; output half-float binaries.
- [ ] H3. `baker/tests`: ray–triangle vs analytic, BVH vs brute force on 10k random rays,
      white-furnace test (closed box, albedo a, emission E → L = E/(1−a) within 1 %), lightmap
      determinism with a fixed seed.
- [ ] H4. `tools/bake.mjs`: export → build → bake → copy to `public/bake/`, writes `bake-log.json`
      (spp, bounces, texels, rays, seconds, threads).
- [ ] H5. Runtime: load lightmap + probes; fall back to analytic ambient if missing.

### Phase I — Performance, quality and robustness
- [ ] I1. `engine/profiler.js`: F3 overlay (FPS, CPU ms, GPU ms via EXT_disjoint_timer_query_webgl2,
      per-pass GPU timings, draw calls, triangles, render scale).
- [ ] I2. `engine/quality.js`: presets (low/medium/high/ultra), adaptive render scale toward a
      16.6 ms budget, LOD (exterior detail, cloud/atmosphere step counts), fallbacks when float
      render targets or timer queries are missing; native 4K via devicePixelRatio cap.
- [ ] I3. Asynchronous loading: textures via ImageBitmap off-thread decode, progressive start
      (station first, Earth textures stream in), loading screen.
- [ ] I4. `tools/benchmark.mjs`: launches the installed Edge/Chrome (playwright-core, no browser
      download), runs a fixed camera path at 1080p and 4K, writes `docs/perf/*.json` and appends to
      `docs/PERFORMANCE.md`. Report only measured numbers and the machine they came from.

### Phase J — Visual iteration against references
- [ ] J1. `tools/capture.mjs`: renders the five target shots at 1920×1080 (lab interior, Cupola
      panorama, corridor with floating equipment, exterior ISS over Earth, EVA first-person) to
      `captures/`.
- [ ] J2. Compare each against the reference photos (composition, clutter density, exposure,
      colour). Log changes per iteration in `docs/VISUAL_LOG.md`. At least three iterations.

### Phase K — Trailer
- [ ] K1. `src/capture/trailer.js`: 20 s scripted sequence — corridor approach → floating equipment
      and lit instruments → approach to Cupola → golden-hour Earth → exterior reveal of the station
      above the planet. Fixed timestep, deterministic simulation clock.
- [ ] K2. `tools/trailer.mjs`: headed Edge at 3840×2160, frame-by-frame render, WebCodecs H.264
      (fallback VP9), muxed with mediabunny → `trailer/iss-trailer-4k.mp4`. Log encode settings
      and real render time.

### Phase L — Documentation and delivery
- [ ] L1. `README.md` (install, run, controls), `docs/ARCHITECTURE.md`, `docs/PIPELINE.md`
      (assets + bake reproducibility), `docs/PERFORMANCE.md` (measured only).
- [ ] L2. `docs/REPORT.md`: what is done, what was measured, what was not achieved and why.
- [ ] L3. Final `npm test`, `npm run test:baker`, `npm run build` all pass; git history clean.

---

## 3. Order of execution

A7 → A8 → B2–B6 → C1–C3 → D1–D4 (first Cupola view) → C4–C7 → F1 → E1–E2 → H1–H5 →
G1–G5 → F2–F4 → E3–E4 → I1–I4 → J1–J2 → K1–K2 → L1–L3.

The first milestone shown to the user is the **first Cupola view** (end of D), because the brief's
success test is "the player floats into the Cupola and stops moving".

## 4. Milestones reported to the user

1. Plan + foundations (this document, tests green).
2. Walkable station with lightmaps placeholder and first Earth view (screenshots).
3. Baked GI from the C++ path tracer (bake log + before/after).
4. Full interaction, audio, EVA.
5. Measured performance + visual comparison log.
6. 4K trailer + final report.

## 5. Risks

| Risk | Mitigation |
|---|---|
| Procedural Earth looks "fake" | Hand-entered real coastlines + shader detail; compare to photo 1; muted orbital palette |
| Interior looks empty vs photo 2 | Dense seeded dressing (cables, bags, laptops) with batching; clutter-density pass in J |
| Bake too slow | BVH + NEE; atlas density 20 texels/m; ~160k texels × 768 spp estimated minutes on 16 threads |
| GPU cost of atmosphere/clouds | Step counts in quality presets; Earth only drawn when visible |
| 4K encode unsupported | VP9 fallback, then PNG sequence |
| No Apple Silicon to test | Report as unverified; design budgets and adaptive scale for it |
