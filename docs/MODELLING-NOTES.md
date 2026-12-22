# Modelling notes

Working reference for anything with a shape: people, clothes, the suit, props. Light, shaders and the Earth are in
[GRAPHICS-NOTES.md](GRAPHICS-NOTES.md). Every entry says where it came from. "Seen" means I looked at the photo, "read"
means I read the page or paper, "search summary" means I only saw a summary and should read the source before relying on it.

## The rule for every model

1. Look at photos of the real thing first and write down what makes it recognisable.
2. Big shape, then seams and joins, then folds, then surface. Never start with noise.
3. Photograph it **in the game**, close, from where the player's eyes are, in light and in shade. A turntable hides faults.
4. Bend it. Check the join at every joint in the poses the game really uses.
5. Measure its cost with and without it (`dev/body-cost.mjs`).
6. It is finished when nothing in the close-up needs an excuse.

## What a real spacewalk suit looks like

Seen: [gloves in the airlock](https://commons.wikimedia.org/wiki/File:S114E6994_-_STS-114_-_EMU_gloves_in_airlock_-_DPLA_-_383e13b1ca3517c44932ce6abae26cc4.jpg),
[glove palm](https://commons.wikimedia.org/wiki/File:ISS-59_Anne_McClain_with_a_spacesuit_glove.jpg),
[glove check](https://commons.wikimedia.org/wiki/File:ISS-48_EVA_(c)_space_gloves_checking.jpg),
[chest unit with labels](https://commons.wikimedia.org/wiki/File:Emu_spacesuit_control_module.jpg),
[suit at work](https://commons.wikimedia.org/wiki/File:Fossum_EVA-3_STS-121-E-06679.jpg).

- **No metal ring shows at the wrist.** A loose cloth gauntlet covers the join and overlaps the sleeve. Ours had a bare ring with nothing behind it.
- The wrist has a gathered elastic band in about three rows. The gauntlet flares out from it.
- Palm: smooth blue-grey rubber in separate ribbed pads, with cream cloth seams between them. Fingertips are plain rubber caps. The back is white cloth wrapped round the fingers.
- The suit is pressurised, so arms are nearly smooth with a few broad, soft folds. Fine crumpling belongs on the unpressurised gauntlet.
- The chest unit is a cloth-covered box. Metal shows only where there are controls: guarded switches, a small display, a round pressure gauge and a valve on top, where the wearer can see them.

## Joints that twist

- Blending bones in a straight line pinches a limb when it rolls, the "candy wrapper" fault (search summary of [Kavan's skinning papers](https://users.cs.utah.edu/~ladislav/kavan08geometric/kavan08geometric.pdf) and [Disney's follow-up](https://la.disneyresearch.com/wp-content/uploads/Real-time-Skeletal-Skinning-with-Optimized-Centers-of-Rotation-Paper.pdf)). That is what narrowed the old sleeve to a point.
- Suit: do what the real one does. The sleeve follows the forearm only, the glove and gauntlet roll with the hand, and both are round where they overlap, so a full turn never pinches or opens a gap.
- Bare arm: a twist bone half way down the forearm takes 60% of the roll.

## Cloth

- **Simulate folds, don't paint them.** `tools/cloth.mjs` gives a smooth shape more fabric than it needs and lets it buckle. The old noise folds looked like dents in clay.
- The method is position-based: each edge is pulled to its target length again and again. Read: [XPBD, Macklin, Mueller and Chentanez](https://matthias-research.github.io/pages/publications/XPBD.pdf), which adds a compliance term so stiffness no longer depends on the number of passes, and is the same as plain PBD when compliance is zero. Our cloth is still, so plain PBD is enough.
- Fold families have causes: pipe folds hang from a line of support, diaper folds sag between two points, zigzag and half-lock folds stack inside a bend, spiral folds wrap a limb (search summary of [Proko](https://www.proko.com/lesson/spiral-folds)). So put slack where something causes it: elbow, back of the knee, waist, cuffs.
- Knobs that matter: `grow` (slack: 2 to 5% is calm, 10% is a bent elbow), `pin` (seams, collars, hems, rubber), `hi` (how far cloth can lift), `bend` and `broad` (fold width), `seed` (where the big folds start).
- Even slack makes corduroy. Vary it from place to place, and tilt the direction.
- Colour and bone weights come from the smooth shape, position and shading from the folded one. Valleys are darkened by their depth.
- Thin or crisp parts (collar, velcro strips, chest cover) get their own fine grid. A sheet thinner than the grid comes out full of holes.
- Thread pattern is in the shader and fades out once a pixel is wider than a thread, or it shimmers.

## Hands

- Knuckles are wider than the bones between them, but only by about a third of a millimetre here. Twice that looked arthritic.
- Tendons and veins read from half a metre away. Pores do not.
- Left and right must differ: pale watch band on the left wrist, old scar on the right thumb.
- Skin reflects 2.8% white light head on, and red light spreads furthest under it (read: [GPU Gems 3, chapter 14](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-14-advanced-techniques-realistic-real-time-skin)).

## Hard objects

- Machined parts are built from rounded boxes and turned profiles, never sculpted on a grid: edges stay sharp and cost little. See `src/render/chestUnit.js`.
- Every edge needs a small bevel, or it catches no light.
- In open space bare metal mostly reflects black. Use low metalness outside.
- First-person detail needs about 1,000 texture pixels per metre (search summary of [80.lv](https://80.lv/articles/001agt-props-for-games-sculpting-retopology-lods/)). Things held in the hand need several times that.

## If sculpting in code is not enough

Checked so far: MakeHuman's [licence page](https://static.makehumancommunity.org/about/license.html) says its core assets are CC0; its base body is one 1.7 MB file. NASA's [glove model](https://data.nasa.gov/dataset/nasa-3d-models-astronaut-glove) has only 490 polygons, far less than ours. Nothing has been downloaded.

## Still to read

Pages that refused automated reading: Pluralsight on fold types, 3D World on sculpting cloth. Not yet looked for: seam and stitch construction, hair on forearms, rubber wear.
