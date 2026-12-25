# Graphics notes

My working reference. Read this before touching the look of the game, and add to it after every lesson.
Each entry says where it came from and whether I read the source itself or only a summary of it.

## How to work

1. Compare with real photos of the **same angle** before writing code. Horizon views hid how bad the straight-down view was.
2. Ask what sets the scale. Big weather, single clouds and their billows must all be visible at once.
3. Keep a before picture from the same spot and moment, and measure the cost of both.
4. Look for a wrong formula before adjusting strengths. Three of the faults below were mistakes, not taste.

## What real photos from the station show

Looked at on NASA's Earth Observatory (reference only, nothing copied):
[Sulawesi](https://science.nasa.gov/earth/earth-observatory/cloudy-sulawesi-145363/),
[Sumatra](https://science.nasa.gov/earth/earth-observatory/cloudscapes-over-sumatra-149044/),
[Calabria](https://science.nasa.gov/earth/earth-observatory/cloud-formations-and-sunglint-italy-41963/),
[Brazil](https://science.nasa.gov/earth/earth-observatory/long-tall-shadows-146003/).

- Clouds are crisp and uneven: scattered specks, tight groups and large masses side by side, with clear lanes between.
- Thin combed streaks of ice cloud lie over the low clouds and are see-through.
- Low sun gives long shadows, and towers shade the clouds next to them.
- The sea is a muted slate blue, not a pure one. Haze pales everything towards the horizon.
- Sun glint is a wide metallic sheet that shows coastlines and wind patterns. It is not a round spot.

## Clouds

Source read: Schneider, "The Real-time Volumetric Cloudscapes of Horizon Zero Dawn", SIGGRAPH 2015
([slides](https://www.advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf)).

- Layered smooth noise alone looks procedural, because it has wisps but no billows. Inverted cell noise supplies the
  billows, and joining the two keeps clouds connected and round.
- Build the big shape from coverage first, then **erode the edges only** with finer noise. Never erode the middle.
- Light: falloff with depth (Beer's law), more light scattered forward than back, and darker edges facing the light.
- Blend sky light, sunlight and air in front, in that order.

Source read as search summary: NASA on [open and closed cells](https://earthobservatory.nasa.gov/images/87456/open-and-closed-cells-over-the-pacific).
Low sheets over cool sea form a honeycomb. Closed cells have cloudy middles. Open cells are rings round clear middles and go with drizzle.

Source read as summary: [Earthview](https://science-and-fiction.org/rendering/earthview.html). It adds detail down to about 100 m
on top of a 2 km cloud map, and shifts the cloud lookup by the sun's angle to cast shadows on the ground.

In our code (`src/render/earth.js`, `cloudNoise.js`):
- The satellite map is 2048 wide, 20 km per pixel. It only says where weather is. Groups, single clouds and billows come from
  the noise volume at 1100, 260, 58, 27 and 11 km per repeat, each turned differently so repeats never line up.
- Every point has a thickness **and a height**. Shadows between clouds compare heights along the ray to the sun.
- Shade inside cloud is a sum of three falloffs of decreasing strength, standing in for repeated scattering, so it is never black.
- Fade each noise size to its average once it is smaller than a pixel, or the horizon shimmers.

## Sea

Source read as search summary: Cox and Munk 1954, through the
[Ocean Optics Web Book](https://oceanopticsbook.info/view/surfaces/cox-munk-sea-surface-slope-statistics).
Wave slope variance = 0.003 + 0.00512 x wind speed in m/s.

- At 7 m/s that is 0.039, a roughness near 0.2. We had 0.09, a nearly calm sea, so the glint was a small white ball. It also
  drove the automatic exposure down and darkened the whole picture.
- Vary the wind from place to place. That paints the slicks and rough patches seen in real glint.

Source read as search summary: [NASA TM 2016-217551](https://oceancolor.gsfc.nasa.gov/docs/technical/NASA-TM-2016-217551.pdf) and related papers.
From space, 85 to 90% of the light over open sea comes from the **air**, not the water. Fix the air before the water colour.

## Air

- Our old haze coefficient, a value common in tutorials, dimmed a vertical ray by only 0.5%. That is almost perfectly clean air. It is now about 7%.
  This figure is my choice by eye and typical values. I have not found and read a source for it yet.
- Single scattering alone is too dark and too pure a blue. A small term that grows with the amount of air stands in for the rest.
  [Hillaire 2020](https://diglib.eg.org/handle/10.1111/cgf14050) has the proper method (read as summary only). Next step if the limb needs it.
- Checked and rejected: that using three wavelengths as red, green and blue spoils the colour. Computed against the full spectrum,
  thin air gives 0.042 / 0.099 / 0.245 against a true 0.052 / 0.101 / 0.240. Close enough to leave.

## Mistakes to remember

- `dot(position, east)` is always zero, because east is at right angles to the position on a sphere. It silently broke both the
  desert dunes and the first ice clouds. Use fixed axes in space for stretched patterns.
- Do not bend a stretched pattern by more than about a third of its width, or it turns to marble.
- WebGL allows 16 textures in one material. Going over drops the surface without an obvious error.

## Live ray tracing

- Bare metal can keep a sharp reflection up to a roughness of about 0.46. Painted panels need blur from 0.1, or rings appear.
- Reflections matter most on metal, glass and visors. Matt surfaces hardly change, so do not spend rays there.

## Rooms losing power

- The light bake is one lamp level for all rooms. A colour per room (`uPower` in `src/render/materials.js`) multiplies baked light, reflections, live rays and dust, so lamps can fail or turn red without a new bake. It is worked out at each corner, so the light fades from room to room.
- Red light needs its colour kept low in brightness: a strong red lamp burns out to orange.
- Blood looks black in red light because it only reflects red a little more than its surroundings. It turns red the moment white light reaches it; no trick is needed.
- Light through windows is stored separately and does not dim with the lamps. In twilight it shows as bright lines in the corners, so dark scenes start well into the night.
- One spotlight plays several parts in turn (panel, hand, hatch, Lab). Adding or removing lights makes every material recompile; moving one does not.

## Measuring

- The graphics card slows its clock when idle, so compare two versions by taking turns in one run, never in separate runs or during a bake.
- Look at slow frames, not only the typical one. A screen redrawn eight times a second with smaller copies cost one 20 ms frame each time; without them the slowest frames near the panel fell to about 12 ms.

## Still to read

- Hillaire's paper in full, for repeated scattering and the thin blue line at the horizon.
- Frostbite's sky and cloud notes (the file was too large for my reader).
- A measured value for haze over open sea.
- Skin, cloth and hands, before the body stage.

## Moving like a person in weightlessness
- Space station crews move mainly with toes, feet, shins and stomach; fingers, hands and arms come second ([NASA workshop slides](https://ntrs.nasa.gov/api/citations/20130013008/downloads/20130013008.pdf), read through a search summary). Not built yet: toes hooked under a rail.
- Forces are small: 95% of crew motions on Mir stayed below 9 N rms ([Newman et al., 2001](https://ntrs.nasa.gov/api/citations/20020000776/downloads/20020000776.pdf), same). Gentle is right.
- In the game: a hand goes out early, lands beside the point he is heading for, and the bending arm takes the speed off over 0.3 m (up to 6 m/s2). Both hands above 0.7 m/s. Drifting slowly past a rail, the nearer hand takes it.
- `dev/cable-check.mjs` finds cables that end in the air. `dev/keys-check.mjs` presses every key in the real game. Run both after changing props or controls.

## The story's rooms (chapters 2 to 4): what was learned building them

- **Evening on cue.** The Sun can be placed by the story (`OrbitClock.sunHeight`, degrees above the station's horizon) while the ground passes at its true speed. Speeding the whole orbit up instead makes the Earth spin under the window. From 190 km the horizon dips about 14 degrees, so the Sun is gone near -14, not 0.
- **A low orbit reads as wrong by itself.** 190 km instead of 418 fills the Cupola's windows; nothing else had to change. City lights go to zero with `uCityLight`.
- **Do not draw what is behind two walls.** Figures, hair and the burst cost the same whether or not a wall hides them. `StoryHost.hideFar` switches rooms off by where the camera is: 17 million triangles became 8 million in the Cupola, and 1080p went from 85% sharpness back to 100%.
- **Dark rooms still need landmarks.** A small lit strip that changes colour (amber empty, green done) did more for finding the wall frames than doubling the lamps.
- **Frame times at 1080p, high quality, played live** (`dev/node-bench.mjs`): Cupola 12.1 ms typical, 20.2 ms at 95%; looking straight down 12.2 / 15.6; Tranquility 11.0 / 15.2; Unity 11.7 / 16.5. Target 16.7.

## The first pass (chapter 5)
- Glowing air: four sheets of stretched noise sampled at increasing distance along the view ray, scrolled from nose to tail, added over whatever is behind. Streaks only read as speed when there are dark gaps between them: square the noise, keep the base under 4%.
- The orange light is one unshadowed point light 5 to 6 m below the Cupola. Close to the opening it burned out the hands and left the room black; further away the ratio between near and far surfaces is small enough for both.
- Burning wreckage: dark panels with fire in front read as "on fire"; an even glow over the panel reads as orange card.
- Everything loose is moved by one number (`weight(t)` in `chapter5.js`), used by the worker physics, the heavy units, the player and the camera tilt, so they always agree.

## The wrecked Lab (chapters 2 and 6)

- **Nothing in the station is ever frozen or slowed.** The Lab is the aftermath of a tank that burst: things drift, slowly, for ever, and give way when they are pushed.
- **Drift** is a slow wander round a home place plus a loose spring (`drift` in `burst.js`). The wander is what the eye reads as weightless; the spring brings pushed things back, so the way through never blocks for good. One number, `energy`, throws it all about in chapter 6.
- **Vapour** is up to 220 soft quads, blended premultiplied so it can be white without glowing. Its brightness is set by hand: taking it from the room's red lamps turned cold gas pink.
- **Frost needs real noise in three sizes** (patches, feathers, crystals). Products of sines look quilted.
- **A crack** is straight pieces that change width, with two short branches. A smooth curve through the same points looks drawn on.
- **A warning before every hazard**: one second of rising hiss and thin puffs, then the jet. The test checks the second is always there and that the jet crosses the low way in chapter 2 and clears it in chapter 6.
- **Lamps**: one lamp lights the wreck from the hatch side; the story's point light sits in front of the tank, so the frost is the brightest thing in the room.
- **A reach across two metres** needs the torso tilted 73 degrees and a pointed foot. Arm, trunk and leg only just cover it, so the eye's place was worked out from those lengths, not by trial. `body.reach` takes a torso turn and a foot place and solves the leg.
- **Moving wreckage** keeps the same rail objects and changes their ends, so whoever is holding one is carried.
- **Pace**: the tank's clock keeps up with a quick player, and never leaves less than a fifth of the time.
- Close-ups: `node dev/wreck-shots.mjs outDir ["tank jet panel"]`.

## The pod, and a room with no air (chapters 7 and 8)

- Lathes and hand-made linings seen from inside need their triangles turned round, or you look straight through to space.
- Flat pads on a curved wall sink in at the edges. `quilt()` bends each to the wall's radius and gathers its rows at the edge.
- Straps: a flat ribbon with a chosen facing (`webbing()`), never a tube with a varying radius, which reads as rope.
- Small glowing buttons: keep the colour under 1.0. At 2.2 the red bloomed to orange and the greens to white.
- Starlight through holes: 40% of the holes get a thread, 0.3 of the hole's width, very faint. All of them at full width looked like a laser maze.
- No air: colour down 72%, all cabin sound gone, only breath and the gauge left; then colour and sound return together with the wind.
- Script lesson: `go()` must brake with S at the end, or he drifts past his mark and the test fails for the wrong reason.

## A window, and a cut (chapter 9)

- A view through a small port: a straight tube hides everything off its axis. Let the tube flare outwards (0.13 per metre) and bring the eye to 0.36 m from the glass, then narrow the lens to 19 degrees and cap the exposure at 0.9 so sunlit white keeps its panel lines.
- An object that must be recognised far away should break the outline against black sky, not lie in front of a white hull.
- Things that hang on a line indoors need the room's light. A material patched as `exterior` glows white in a dark room.
- The one cut keeps the same framing on both sides (arm left, window right) and lands exactly on the wrist lock's click.
- Text: the suit's countdown sits under the hints, never on the same line.

## Night side and air that burns (chapter 10)

- From this height the horizon lies about 14 degrees below level, so the Sun sets at -14, not at 0.
- The glow is marched through a shell that hugs the hull (soft bands around the drawn radius), with noise stretched along the flow, plus a heated term on surfaces that face forward. Marching without following the hull reads as fog.
- A helmet lamp at full power sets the exposure and hides the glow. At a quarter of the power, with exposure capped, the fire carries the picture.
- The hole in the hull is cut in the fragment shader with the same edge table that shapes the petals, so the two always meet.

## Chapter 11: two things drifting apart
- Baked and probe light belongs to a place. While he flies, the pod is moved; from the moment he holds it, the pod goes back to its own place and the station is moved instead. The body has to be settled in the same frame, or its arms stretch across the jump.
- A light a hand's width from the camera turns cloth into black and white stripes. The cabin's stand-in lamp is moved behind the seat while he works at the hatch, and his helmet lamp goes off.
- When the view turns over quickly, the body must turn with the head (`body.sit.q`), or a sleeve cuts through the picture.

## Chapter 12: fire, cloud and ground seen through one small window

- The way down is one sphere behind everything: ten steps through noise dragged along the hull for the burning air, then cloud, then sky. The land is real geometry under it, turned and moved round the pod instead of moving the pod.
- Daylight is scaled down (`DAY`) against the cabin, because the eye here is set for a dim cabin. Without it the window is a white square.
- Haze that looks right from a hilltop hides everything from 100 m up. Halve it and halve it again.
- The pod hangs from one shoulder under its parachutes. That puts the horizon nearly level in the window, instead of on its side.
- While he is strapped in, the camera is placed directly: the player's own collision smoothing pushed it 40 cm back into the seat.
- The suit is modelled with a closed top under the helmet. With the helmet off, that lid goes, the cloth folds up against a metal neck ring, and a lining goes down inside.

## Gas, dust, and sound (after looking at other space games, films and shows)

Techniques only. Nothing here is copied from them: every sound is computed in `src/audio/synth.js`.

- *Alien: Isolation*: the closer the danger, the more its sounds stand out, while the station's creaks and hums fall back (https://www.pcgamer.com/the-audio-of-alien-isolation). Here: `audio.machines` lowers the station by up to 45% with the threat.
- *Alien: Isolation*: the team kept the music from giving the alien's place away. Here the music follows the mission and what has just happened, never a hidden position.
- *Gravity*: in vacuum she hears through touch; most things were recorded with contact microphones (https://britishcinematographer.co.uk/glenn-freemantle-gravity/). Here: with no air only what his gloves and suit touch is heard, below 260 Hz.
- *The Expanse*: well-kept ships do not creak, and badly kept ones always sound a little broken (https://www.asoundeffect.com/the-expanse-sound/). Here: when the ring drags the power down, the fans run down after the lamps and spin up again.
- *Dead Space* (remake): walls block and muffle sound, and the hero's breath and pulse follow what happens to him. Both were already in.
- A jet reads as pressure when its puffs are stretched along their flight and pinched across it. Round puffs read as smoke, however many there are.
- Gas needs the light of whatever lamp reaches it. White mist against white frost needs more light than the wall behind it.
- Gas drawn into a hole: puffs start apart, stretch towards the hole and shrink. Short round ones look like cauliflower.
- Two layers for each leak: a soft body for the room, and torn, spitting noise that only rises inside about 1.5 m.
