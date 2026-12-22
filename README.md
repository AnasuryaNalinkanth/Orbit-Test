# Orbital ISS

A first-person, zero-gravity exploration of the International Space Station in the
browser (Three.js r185, WebGL 2). All textures, sounds and geometry are generated
by code in this repository.

## Run it

```
npm install
npm run dev
```

Open http://localhost:5173 and click to look around. Generated textures and the
lighting bake are committed, so no extra step is needed.

## Controls

| Input | Action |
|---|---|
| Mouse | look |
| W A S D, R, C | move hand-over-hand (only within reach of a surface) |
| Space (hold, release) | brace and push off |
| Right mouse / F | grip a handrail |
| Z X | roll |
| E | use or inspect |
| Left click | grab or release a floating object |
| G | show the way to the Cupola, or name the place on Earth you are looking at |
| [ ] | time warp |
| H / F3 | help / profiler |

Spacewalk: go to the Quest airlock and follow the text at the top of the screen. Hold E to work on what you look at, hold the right mouse button and use W A S D to climb the yellow rails, T moves your tether hook, L is the helmet lamp, J the emergency jetpack.

## Rebuild the assets

| Command | What it does |
|---|---|
| `npm run assets` | regenerate textures (seeded, same output each run) |
| `npm run bake` | export the scene, compile the C++ path tracer, bake lighting (768 spp, 5 bounces) |
| `npm test` | orbit, physics, station and random-number tests |
| `npm run test:baker` | analytic tests of the path tracer |
| `npm run bench` | measure performance into docs/PERFORMANCE.md (dev server running) |
| `npm run capture` | 4K stills (dev server running) |
| `npm run trailer` | 20 s 4K60 trailer into captures/ (dev server running) |

The baker needs g++ (on Windows the WinLibs package is found automatically). The
capture tools use an installed Microsoft Edge; set `ISS_BROWSER=chrome` for Chrome.

## Layout

`src/sim` orbit, physics, station systems · `src/scene` station definition and
Earth data · `src/render` renderer and shaders · `src/game` player and
interaction · `src/audio` synthesised audio · `baker` path tracer · `tools`
asset, bake, benchmark and capture scripts · `docs` plan, performance, status.

## Data and credits

- Earth colour, city lights and clouds: NASA Earth Observatory / Visible Earth (Blue Marble, Black Marble).
- Land height and sea depth: GEBCO_08 grid, in the versions published by NASA Visible Earth.
- Moon colour and height: NASA's Scientific Visualization Studio, CGI Moon Kit (Lunar Reconnaissance Orbiter).
- Stars: Yale Bright Star Catalogue, 5th revised edition (Hoffleit and Warren, 1991).

`node tools/make-earth.mjs` and `node tools/make-sky.mjs` turn the downloaded files in `data/` into the game's own maps.
Everything else, including shaders, models, station textures and sound, is original. NASA does not endorse this project.
