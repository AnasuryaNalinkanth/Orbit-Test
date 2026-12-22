# Upgrade plan: graphics, sound and a real spacewalk

Status: **approved, build started 2026-12-22.** Stage progress is tracked in section 8.

What was asked for: more graphical detail, polished lighting and shading, better sound design, a spacewalk,
all built on the fundamentals taught by the resources in
[this gist](https://gist.github.com/manuelmusngi/9d0e95f7390ee66ed634f8d477e1f790).

## 1. The short version

- **Fix the lighting before adding detail.** Several things look wrong because of specific mistakes in the
  renderer, not because of missing detail. New detail on top of wrong light would still look wrong.
- **Then add detail where the player's face is:** rack fronts, cables, the Cupola frame, labels, fabric.
- **The spacewalk becomes a mission.** Today you can float out of the hatch. The plan adds a suit, a tether,
  hands, a job to do and a way to get into trouble and recover.
- **Earth gets the biggest single upgrade,** built from a collected reference library (stage 5).
- **You get a body.** The view stays first-person, but you see your own hands, arms, torso and legs (stage 4B).
- **Sound is rebuilt around what you touch and where you are.**
- **The game gets a shape:** a memorable opening, a quiet story to uncover, and a photo mode (stage 8).
- The frame-time budget is fixed first, and every stage has to stay inside it.

## 2. What the resources teach, and where this game stands

The gist lists about 330 links in 27 sections. I had 32 pages read, mostly from its Shaders, OpenGL, WebGL and
Blogs sections. I skipped Vulkan, DirectX, Metal, C++ and job hunting because they don't apply to a WebGL 2 game.
The pages were read as summaries, so the exact page gets reopened before any formula is copied into code.

| Fundamental | What the source says | This game today | Stage |
|---|---|---|---|
| Energy conservation ([PBR theory](https://learnopengl.com/PBR/Theory)) | Diffuse is what specular leaves over; never paint light into the base colour | GGX materials are in place. Texture colours have not been audited | 1, 3 |
| Reflections need the right surroundings ([specular IBL](https://learnopengl.com/PBR/IBL/Specular-IBL)) | Reflect a roughness-filtered capture of the environment | **One** capture, taken once at start-up from the Cupola, is used in every module and outside | 1 |
| Shadow resolution follows the viewer ([cascades](https://learnopengl.com/Guest-Articles/2021/CSM), [MJP](https://therealmjp.github.io/posts/shadow-maps/)) | Fit shadow maps to the view and keep off-screen casters | One fixed map. Outside it covers 80 m, so the outer solar arrays get no shadows | 2 |
| Ambient occlusion affects ambient light only ([SSAO](https://learnopengl.com/Advanced-Lighting/SSAO)) | Scale ambient, not direct light | GTAO is laid over the finished image, so it also darkens sunlight | 2 |
| Bloom the whole image, gently ([physically based bloom](https://learnopengl.com/Guest-Articles/2022/Phys.-Based-Bloom)) | No threshold; mix of about 0.04; damp single hot pixels | Threshold bloom, which gives the glowing hatch rim and round blobs | 2 |
| Tone-map before resolving edges ([MSAA overview](https://therealmjp.github.io/posts/msaa-overview/)) | Averaging raw HDR samples leaves bright edges jagged | Resolved in raw HDR. MSAA also does nothing for shimmer inside a surface | 2 |
| Rotate detail normals, don't add them ([Blending in Detail](https://blog.selfshadow.com/publications/blending-in-detail/)) | Adding x and y ignores the tilt of the surface | Added | 3 |
| Break up tiling ([texture repetition](https://iquilezles.org/articles/texturerepetition/)) | Vary offset per tile and blend across the seams | Rack faces visibly repeat | 3 |
| Layered noise ([fBm](https://thebookofshaders.com/13/), [warping](https://iquilezles.org/articles/warp/), [derivatives](https://iquilezles.org/articles/morenoise/)) | Warp noise with noise; take slopes analytically; damp steep octaves so terrain looks eroded | Simple warp. Slopes come from extra noise lookups, and land looks like orange peel | 5 |
| Screen-space reflections have limits ([3D Game Shaders](https://lettier.github.io/3d-game-shaders-for-beginners/screen-space-reflection.html)) | Only on-screen things reflect; thickness trades smears for holes | None. Optional extra on top of the per-module captures | 2 |
| Cheap frames ([WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), [instancing](https://webgl2fundamentals.org/webgl/lessons/webgl-instanced-drawing.html)) | Batch draws, reuse buffers, never read back mid-frame | Mostly followed. 104 to 522 draw calls per view | all |

Not covered by the pages read: specular anti-aliasing, temporal anti-aliasing and sound design. Those need their own
references before stages 2 and 7.

## 3. Specific faults found in the current build

These came from reading the code and the latest captures. They are the cheapest visible wins.

1. **Exterior metal uses indoor light.** Truss, capsule and arm metal sample the interior light probes, and the yellow
   handrails get no Earthlight at all. That is why their shaded sides go nearly black.
   (`src/render/materials.js`, the `outside` set)
2. **Every module reflects the Cupola,** as in the table above. (`src/main.js`, `captureEnv`)
3. **The Cupola frame is close to black** and its labels float on it like confetti.
4. **Walls are soft up close.** Panel textures hold about 490 pixels per metre. Half a metre from a wall, a 1080p screen
   shows about three times that.
5. **Earth is soft too.** Its map has one pixel per 9.8 km, while a screen pixel straight down covers about 0.6 km.
   Coastlines look like torn paper, and clouds are a flat layer without height.
6. **`E` does two jobs:** it rolls you and uses things.
7. **Handrail grabs and thruster firing make no sound.** The events exist, but nothing plays them.
8. **The suit is silent until you are already outside,** so the depressurisation ends in dead silence.
   Its breathing also swells about 29 times a minute, twice the intended rate.
9. **Depressurising takes about four minutes** at normal speed, with nothing to do.

## 4. Frame budget

Measured on the RTX 5060 Ti at 1080p, high preset: the slowest view takes **9.4 ms** (median) of GPU time, and the worst
95th percentile is **14.1 ms**. 60 FPS allows 16.7 ms.

| Target on this PC | Limit |
|---|---|
| 1080p high, worst view, median | 13 ms |
| 1080p high, worst view, 95th percentile | 16 ms |
| 4K high (31.7 ms today) | 16.7 ms median, by rendering fewer pixels and rebuilding the image over time (stage 2) |
| Draw calls, worst view | 700 |

These are goals, not promises. A stage that breaks the 1080p limits is cut back before the next one starts. New effects
get an off switch in the low and medium presets. Apple Silicon still can't be tested here.

## 5. Stages

Each stage ends with the same routine: run the tests, capture the fixed viewpoints, compare before and after, run
`npm run bench`, commit.

### Stage 0. Baseline
- Add viewpoints the current set misses: 40 cm from a rack, a handrail close-up, the Cupola at night, the open hatch, on the truss, sunrise outside.
- Save "before" images and timings. Write a one-page look guide from your three photos: white balance, contrast, clutter density, black levels.
- **Done when** every later stage can be judged against the same images.

### Stage 1. Correct light
- Give each exterior object exterior light: sun, Earthlight from below, and a reflection of the real Earth and black sky that refreshes slowly along the orbit.
- Capture reflections once per module (seven places) and correct them for the room's box shape, so a panel reflects its own room.
- Audit base colours: real-world brightness ranges, no painted-in shadows.
- Relight the Cupola: lift the frame to dark grey anodised metal and let Earthlight fill it.
- Rebake with finer lightmaps (20 to 40 texels per metre) and include large equipment as blockers, so racks and bags ground themselves. The last bake took 135 seconds; this one will take longer.
- **Done when** no shaded exterior surface is pure black in daylight, and the Lab and Cupola show different reflections.

### Stage 2. Clean image
- Two sun shadow maps: a sharp one that follows the player and a wide one for the whole station, with contact-soft edges.
- Move ambient occlusion so it only affects ambient light.
- Replace the bloom with the unthresholded version.
- Temporal anti-aliasing: jitter the camera, reuse past frames, reject stale pixels. This is the riskiest item, because moving objects can ghost. It needs motion vectors for floating objects and the arm.
- Specular anti-aliasing: widen roughness where normals vary quickly, to stop metal sparkling.
- Use the temporal result to upscale at 4K.
- Optional, only if budget remains: screen-space reflections on glass and polished metal, and light focus blur when inspecting an object.
- **Done when** a slow pan along the Lab has no crawling or sparkling, and floating objects leave no trails.
- **Fallback:** keep MSAA with a tone-mapped resolve if ghosting can't be fixed.

### Stage 3. Materials that hold up at 40 cm
- Rotate detail normals onto the base surface. Add a second, finer detail layer that fades in up close.
- Separate looks for painted aluminium, anodised metal, Nomex fabric, Velcro, rubber, clear plastic, Kapton and thermal blanket. Fabric gets a soft sheen.
- Wear with a cause: polished handrails, scuffs at hatch edges, fingerprints near switches, faded labels.
- More rack designs, with position-based variation so neighbours never match.
- Sharp decals for text, so labels are readable at inspection distance.
- **Done when** the 40 cm viewpoint shows no blur, and no two adjacent racks look the same.

### Stage 4. Real geometry and clutter
- Rack fronts get depth: drawers, latches, knobs, connectors, recessed vents, captive screws. Repeated parts are instanced.
- Cable bundles that sag, bend and tie down, with connectors at both ends.
- Working clutter in the spirit of your Lab photo: laptops on arms, bungees, clipped notes, bags, cameras, tape, food, clothing.
- Cupola rebuild: bolts, window shutters, blue handrails, wiring, a laptop and camera gear, thick layered glass.
- Outside: module panel lines, debris shields, antennas, cable trays, wrinkled thermal blankets, detailed truss nodes, thinner and more translucent arrays.
- Simplified versions at distance to protect the budget.
- **Done when** the Lab and Cupola viewpoints match your photos for density side by side.

### Stage 4B. Your body

Today you are a floating camera with an invisible collision ball. The view stays first-person throughout.

- **What you see:** hands and forearms in normal view, and your torso, legs and socked feet when you look down. Clothing is a polo shirt, cargo trousers with Velcro and a watch showing station time.
- **Hands that really touch things:** they reach for the nearest handrail, wrap around it and stay planted while your body swings past. They press buttons, turn latches, hold objects by their shape and push off from walls.
- **A weightless body:** knees and arms drift into the relaxed zero-g posture. Legs trail when you move, swing on after you stop, and tuck in for hatches. Feet can hook under a foot rail to hold you still.
- **Presence:** your body casts shadows, blocks light, and shows faintly in window glass and on dark screens. Breathing moves your chest.
- **Two outfits, one skeleton:** station clothes here, and the white spacesuit with gloves and helmet in stage 6.
- **Your choice:** a few skin tones and body shapes, plus the name on your patch.
- **Comfort:** the camera never follows the body's sway. Body motion can be reduced, or the body hidden, in settings.

How it's built: one original modelled and skinned body, with arms and legs posed by code to reach real contact points rather than playing
fixed animations. The head is hidden from your own view but kept for shadows and reflections. Legs get their own collision so they don't pass through walls.

- **Hardest part:** hands. Close up, stiff fingers or a hand sinking into a rail looks worse than having no hands. Hands are therefore built and tested first, on one rail, one button and one object.
- **Budget:** 0.7 ms at 1080p high.
- **Done when** hands stay on a rail without sliding, a scripted trip through every hatch shows no limbs passing through walls, and looking down never shows a gap or the inside of the body.

### Stage 5. Earth in extreme detail

The aim: from the Cupola you recognise places without the help of the `G` key, and always find something smaller to look at.

**5a. Collect the references first.** No Earth shader work starts until this set exists.

| Reference | Used for | Source |
|---|---|---|
| Astronaut photos taken from orbit | The main target: colour, contrast, haze, cloud shapes, glint | [Gateway to Astronaut Photography](https://eol.jsc.nasa.gov/searchphotos/) |
| Blue Marble Next Generation: monthly, 500 m per pixel; a version with shaded land and seabed at 2 km per pixel | Land and ocean colour, seasons | [NASA](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) |
| Black Marble 2016: regional images at 500 m, coarser global map | City light patterns and brightness | [NASA](https://earthobservatory.nasa.gov/features/NightLights/page3.php) |
| Height and seabed depth, 15 arc-second grid (about 460 m) | Mountains, shelves, shallow water | [GEBCO](https://www.gebco.net/data-products/gridded-bathymetry/terms-of-use) |
| Blue Marble cloud layer, 8192 by 4096 | Real large-scale cloud structure | [NASA](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) |
| Atmosphere papers by Bruneton and Neyret, and by Hillaire | Limb, haze and sunset colour | [Bruneton](https://hal.archives-ouvertes.fr/inria-00288758), [Hillaire](https://diglib7.eg.org/bitstream/handle/10.1111/cgf14050/v39i4pp013-022.pdf), [Frostbite sky and clouds](https://media.contentapi.ea.com/content/dam/eacom/frostbite/files/s2016_pbs_frostbite_sky_clouds.pdf) |

The photo set needs at least three images of each of these 16 subjects, 48 or more in total:
- **Land:** Sahara dunes, Himalaya, Andes, Amazon and its rivers, farmland grids, Arctic or Patagonian ice.
- **Water:** Bahamas shallows, a river delta, sun glint on open sea.
- **Weather:** a hurricane, a thunderstorm line at sunset, scattered trade-wind clouds.
- **Light:** the day limb, sunrise or sunset, a city at night, aurora with airglow.

Each photo is logged in `docs/references/earth/INDEX.md` with its link, photo number, credit line, place, sun angle and what it
teaches. Terms are checked for each source before anything is downloaded. NASA asks for a credit line, and GEBCO describes
its current grid as public domain with acknowledgement requested. Credits go in the README and in the game.

**5b. Build a matching test.** Pick 12 of the photos. For each, set the game to the same place, sun angle and lens, and save
the pair side by side. These pairs are how every step below is judged.

**5c. Sharper surface.** Today the map has one pixel per 9.8 km, about 17 times coarser than a 1080p screen pixel looking straight down.
- Split the globe into tiles that load at the detail each view needs, with about 2 km per pixel as the first target and 500 m along the view if download size and memory allow.
- Below that, shader detail chosen by land type: dune ridges, erosion, forest texture, field grids, cracked ice.
- Separate height data for real mountain shadows near sunset.

**5d. Living water.** Shallows coloured by depth, sediment at river mouths, wind streaks, currents, and glint that sharpens and spreads with the waves.

**5e. Clouds with height.** Ray-marched towers near the station and cheaper parallax layers far away. Real large-scale patterns with fine
detail on top, distinct cloud types, storm spirals, thin high cirrus, shadows that separate from clouds at low sun, and slow evolution.

**5f. Air and light.** Lookup-table atmosphere with multiple scattering: a thin bright blue limb, layered sunset bands, haze that thickens
toward the horizon, and no clipping to white at sunset.

**5g. Night.** Street-grid city lights that glow through thin cloud, lightning lighting storms from inside, aurora curtains, green airglow, moonlit cloud tops.

**5h. Stars, Sun and Moon** (asked for by the user, same care as the Earth). Exposure decides what you see: no stars beside a sunlit station, a dense sky in shadow.
- *Stars:* a real star catalogue so every constellation is right, true colours and brightness, steady points without twinkle (there is no air), dimming and reddening as they set through the Earth's air. Milky Way with believable dust lanes, visible once eyes adapt in orbital night.
- *Sun:* true size with an intense white core, glare and lens effects that depend on what blocks it, flattened and reddened as it sets through the air, and a corona only when the disc is hidden.
- *Moon:* real surface map and heights so the seas and craters are the right ones, correct phase, tilt and near side, shadows along the day/night line, earthshine on the dark part, rising and setting squashed behind the air, and moonlight on clouds, sea and station at night.
- *Built (2026-12-22):* 9,096 real stars, the Moon from NASA's colour and height maps with its near side and north the right way round, and Sun and Moon flattened by the air as they set. Tests check six star positions, one published Moon position and two eclipse dates. Still open: the Sun's corona when its disc is hidden.
- *Checks:* constellation positions against known coordinates, Moon phase and position against published values for set dates, pictures of the Sun, full and crescent Moon and dark sky, all within the frame budget.

**Budget:** the Cupola is already the slowest view at 9.4 ms, so Earth gets at most 6 ms at 1080p high. Clouds render at reduced resolution and are rebuilt over time using stage 2.

- **Done when** all 12 pairs are close enough that remaining differences can be named and listed, coastlines stay crisp with no stair-steps, and the view survives a one-minute look by day, at sunset and at night.

### Stage 6. The spacewalk

| | Today | After this stage |
|---|---|---|
| Getting out | Press E, wait four minutes, float through | Suit up, check the suit, vent in about 60 seconds with things to do, open the hatch by hand |
| Your body | A floating camera | The stage 4B body in a white spacesuit: gloved hands that grip, helmet frame, visor with reflections and breath fog |
| Moving | Free thrusters everywhere | Hand over hand on yellow rails, tethered. Pushing off works outside, which it doesn't now |
| Safety | None | A reel tether plus a short hook. Clip the new hook before releasing the old one |
| Thrusters | About 45 m/s of total speed change, with no gauge | An emergency jetpack with about 3 m/s and automatic attitude hold |
| Purpose | None | A repair job with stages, plus free exploration |
| Light | Fixed sun view | Sunrise and sunset each orbit, helmet lamps, a sun visor you lower |

**The mission:** a power unit on the truss has failed.
1. Suit check and depressurisation in the crew lock.
2. Clip on, open the hatch, and get the first full view of Earth beneath your feet.
3. Travel along the rails to the truss, moving your tether hook at each anchor.
4. Lock into a foot restraint, undo the bolts with the power tool, swap the unit, and tighten the new one.
5. Night falls while you work. Finish by helmet lamp.
6. Return at sunrise, close the hatch, repressurise. The station's power reading recovers on the screens inside.

**If it goes wrong:** let go and the tether catches you. Unclipped, you drift and have to use the jetpack. Running out
returns you to the airlock; there is no death screen. A dropped tool floats away for good, and there's a spare.

**A free spacewalk** opens after the mission: the whole truss, the solar arrays, a ride on the robotic arm, and a quiet spot to watch Earth.

Checked facts behind this: the suit runs at 4.3 psi ([NASA-based summary by the Canadian Space Agency](https://asc-csa.gc.ca/eng/sciences/osm/decomp.asp)).
The jetpack, SAFER, has 24 nitrogen thrusters and at least 10 ft/s of speed change ([overview](https://en.wikipedia.org/wiki/Simplified_Aid_For_EVA_Rescue)).
Crews use a pistol-grip power tool, and have swapped batteries on the truss ([NASA](https://www.nasa.gov/image-article/astronaut-bob-behnken-conducts-spacewalk/)).
Tether length, foot restraint details and suit controls are **not yet confirmed** and will be researched before they're modelled.
The 60-second venting is a deliberate shortcut for play.

Technical work: collision for the arrays, arm and exterior boxes; a rope model for the tether; two-handed grip logic;
the mission as a small, tested state machine; a scripted run that plays the mission from start to finish.
- **Done when** that scripted run passes, and you can finish the mission without reading instructions elsewhere.

**Built (2026-12-22).** The whole repair plays from suiting up to back inside; `dev/eva-play.mjs` plays it by script in the real game and photographs each step. Measured at 1080p high (`dev/eva-bench.mjs`): median 5 to 8 ms of GPU time and p95 under 9 ms in every view.

- *Based on real spacewalks:* foot restraints for power work on the truss (NASA photo captions), an 85 ft safety tether (US EVA 22 timeline, seen only in a search summary).
- *My own design choices, not checked against real hardware:* four bolts, the 34 kPa suit check, chest controls, lamps, rail colour, and the size and place of the power unit.
- *Found on the way:* all station screens were uploaded together twice a second, a 35 ms hitch everywhere in the game. They now update one at a time and the hitch is gone.
- *Still open:* readings on the chest display, and sound through the suit (stage 7).

### Stage 7. Sound
- **Touch:** separate synthesised impacts for metal, plastic, fabric and glass, shaped by speed and mass. Every grab, latch, switch, drawer and tool gets its own sound, and repeats never sound identical.
- **Place:** each module gets a recognisable voice (Lab pumps, a quiet Cupola, a treadmill rattle, crew quarters close and soft). Sound from another module is muffled by walls and passes through open hatches.
- **Structure:** creaks as the station heats and cools at sunrise and sunset, distant pumps cycling.
- **Suit:** fan and pump, breathing that follows effort at a believable rate, radio through the helmet, warning tones. Outside, tools and rails are heard only as faint vibration through your gloves. The vacuum itself stays silent.
- **Airlock:** the cabin fades as pressure falls while the suit takes over.
- **Radio:** a short original script for the spacewalk, with subtitles, replacing today's noise bursts.
- **Music:** very sparse, only at a few moments such as the first Cupola view and the hatch opening, with an off switch.
- Loudness balancing, a limiter, and volume sliders for ambience, effects, radio and music.
- **Done when** you can tell modules apart with your eyes closed, and an automated check finds no clipping.

### Stage 8. Reasons to stay

**Core: built first, in this order**

**8a and 8b. The story** (written by the user on 2026-12-22; replaces the earlier calm relief-ship draft).
Full script and storyboard: https://claude.ai/artifact/LSgD5hDGYVNZXoTWfvvAdu (the user may edit or comment there, so read it again before each step).

Dev wakes to alarms, finds his three crewmates dead and the station falling. He takes what he needs from the station and the crew,
finds the escape pod held by one jammed docking hook, frees it on a spacewalk with minutes left, rides it down, and learns
on an empty plain that 2,000 years have passed and nobody is left.

| Step | What gets built | Needs | Done when |
|---|---|---|---|
| A | Goals, checkpoints, subtitled logs, alarms, failing lights | 7 | Scene 1 plays from waking to the open cabin door |
| B | Three crew bodies, how they float, searching them, covering them | 4B | Scenes 2, 3 and 7 play |
| C | Lopsided falling orbit, first pass (drag, drifting gear, glow), Earth without city lights | 5 | Scenes 4 and 5 play |
| D | Power, air and course jobs; pod interior and undocking panel | 4 | Scenes 6 and 8 play |
| E | Hook 7, unclipping the tether, the side hatch, the station burning | 6 | Scenes 9 and 10 play |
| F | Re-entry, parachutes, the plain, the memorial, the star-dated ending | C, D | The whole story plays from start to finish |

- **Facts to keep:** first pass at 103 km, second about 88 minutes later. Sky precessed to the year 4031, so Polaris is about 11 degrees from the pole and Errai about 2 degrees.
- **Rules:** checkpoint before every danger; a countdown only during the pass, the walk and the gap; free exploration stays a separate mode with city lights.
- **Tone:** no gore. Peaceful faces, one meaningful item each, and a setting that covers the bodies from the start.
- **Hardest part:** the ground. It is a separate small scene, and flames and cloud hide the change.
- All characters, writing and pictures are original, with no real astronauts and nothing borrowed from *Project Hail Mary*.

**8c. Photo mode.**
- Freeze the moment, then move the camera within a short range. Controls for lens, focus, exposure, roll and time of orbit.
- Save a 4K picture to your computer, with an optional caption showing place and altitude. Nothing is uploaded.
- **Done when** saved pictures match the screen and are 3840 by 2160, including on the high preset.

**Extras: added after the core, each one separately and only if it fits the budget**

| Extra | What it needs |
|---|---|
| **8d. Living light:** sunbeams that sweep through windows, glowing dust, sunset colour crossing the walls | Volumetric light at reduced resolution, using stage 2's shadows. At most 1.5 ms |
| **8e. Rare events:** aurora crossing, meteors below you, a cargo ship arriving, a short power cut lit by torch | An event scheduler with fair spacing. The aurora comes from stage 5. The power cut never happens during the opening or the spacewalk |
| **8f. Playful zero-g:** water that merges and splits, food to catch, a wing nut that flips by itself | Real merging, since droplets only wobble today, and bodies with uneven weight distribution for the flip |
| **8g. Live station mode:** follow the real station's position | An online source of current orbit data, with its terms checked first. Off by default, and it falls back to the simulated orbit when offline |

Left out on purpose: combat, scores and busy on-screen displays.

### Stage 9. Final polish
- One grading pass across all viewpoints, tuned against your photos. Check exposure when moving from cabin to window to outside.
- Fix the `E` conflict, and add a settings menu for quality, volume, mouse and motion comfort.
- Full benchmark at 1080p and 4K, updated status notes.
- A new 20-second 4K trailer, this time **with sound**, a spacewalk shot and the shutters opening on sunrise.

## 6. Order, risks and how the work is split

Order: 0, 1, 2, 5, 3, 4, 4B, 6, 7, 8, 9. Earth moves up because you want it extremely detailed. It stays after stages 1 and 2 because it needs
the corrected light and the image rebuilt over time. The body comes before the
spacewalk, opening and photo mode, which all show it. Collecting Earth references (5a) can start during stage 0. Stage 8 comes late because the opening and
story use the finished Cupola, spacewalk and sound, but the story text can be written at any time.

| Risk | Response |
|---|---|
| Temporal anti-aliasing ghosts | Build it behind a switch, keep the MSAA fallback |
| Detail breaks the frame budget | Benchmark every stage, instance, simplify at distance |
| Procedural textures hit a ceiling | They can get much closer to your photos, but may never fully pass as one. That will be reported, not hidden |
| Synthesised radio murmur sounds poor | Switch to recorded speech |
| Earth tiles make the download too big | Measure at 2 km per pixel first, load only what is visible, stop there if 500 m is too heavy |
| Hands look stiff or slide | Prove them on one rail, one button and one object first. If they fail, show the body with simpler hand poses |
| The plan keeps growing | The core comes first. Extras 8d to 8g are the first to be cut, and any cut is reported |
| Scripts can't judge feel | You play at the end of stages 2, 5, 4, 4B, 6, 7 and 8 before work moves on |

One agent changes one area at a time, with a separate check of each stage's tests and code. No two agents edit the same files.

## 7. Choices

**Settled on 2026-12-22**
- Radio: subtitles over a processed, wordless murmur.
- Spacewalk: the guided repair first, then free roaming.
- Earth: extreme detail, starting from a reference collection.
- A visible first-person body, in station clothes and in the spacesuit.
- Seven additions: opening, story and photo mode as the core, plus living light, rare events, playful zero-g and live station mode as extras.

- Earth is built from real satellite data: NASA colour, city lights and clouds, and GEBCO heights. Original shaders add everything finer.

## 8. Progress

| Stage | State |
|---|---|
| 0 Baseline | done: 16 viewpoints, docs/LOOK.md, docs/perf/stage0.json |
| 1 Correct light | done: per-module reflections, exterior lit by Earth and sun, lamps uncovered, light leaks closed, 40 texels/m bake with equipment (768 spp, 5 bounces) |
| 5 Earth | in progress: NASA maps as 1.85 km tiles (24 MB), real relief, seas, city lights, air above the horizon, steadier clouds. Moonlight, aurora, cloud height, Sun and a softer Milky Way added. Left: orbit photo set and matching test, real constellations and Moon surface (waiting for the user to allow three downloads) |
| 3 Materials | done: racks, floor, walls, rails, hull, blankets, plastic, hatch rims |
| 4 Clutter | done: every room and the Cupola rebuilt, new 768 spp bake. 1080p high worst view 10.4 / 11.3 ms (docs/perf/stage4.json) |
| 4B Body | in progress: sculpted body, hands that grip, brace, press and hold, tucked legs, shadow. Hatch flight test: a limb touches a wall in about 1% of frames, only while turning on the spot. Left: foot rails, latches, watch, reflections in glass, looks and comfort settings |
| 2 Clean image | done: 1080p high worst view 9.4 ms (unchanged), 4K high 12.0 ms (was 31.7), lab shimmer 7.2 to 2.2 (docs/perf, tools/shimmer.mjs). Fast objects (3 m/s) keep a few-pixel smear on the trailing edge. Not done: reflections in screen space, focus blur (optional) |

## What the reference stills showed (2026-12-22)

Looked at, never copied: Observation (Steam page), Deliver Us The Moon (NVIDIA's ray tracing article), Deliver Us Mars
(art director's page), Gravity (fxguide). Compared with six matching views of ours.

| They have | We had | Status |
|---|---|---|
| Metal and glass that mirror the actual room | One blurred capture per room | Live traced reflections done for metal and gloss |
| Black sky in sunlight | Stars in full daylight | Done |
| Deep shadow against bright pools, glow round lamps | Even, slightly grey light | Contrast and glow done. Uneven lamps need a new light bake |
| Dust in the air | Nothing | Done |
| Strong accent colours on white | Muted grey-green | Colour strength done. Accent paint on hatch rims and racks still to do |
| The character mirrored in windows | Lamps only | To do, with the body stage |
| Cloth with folds, skin with depth | One flat skin colour | To do, body stage |
| Loose clutter, notes, tools at every workplace | Some bags and floating objects | To do |
| Blankets, patches and stains on the hull | Clean panels | To do |
| Clouds with fine bright structure | Soft clouds | To do with the orbit photo comparison |

Ray tracing here is separate from the baked light. The bake is computed once by the C++ path tracer (768 samples, 5 bounces).
The live tracer runs in the browser every frame on the high and ultra settings: about 884,000 triangles in a search tree that
a worker builds in roughly 9 seconds after loading; until then the older captured reflections are shown.
