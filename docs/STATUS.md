# What is done, and what falls short of the brief

## Done
- Interiors: US lab, three nodes, Cupola, Quest airlock, crew quarters, exercise, galley, comms.
- Exterior truss, sun-tracking arrays, radiators, robotic arm, docked vehicle.
- Procedural Earth, sky, Moon, orbital day/night, zero-g movement, floating objects,
  interactions, EVA, synthesised spatial audio.
- C++ path tracer (768 spp, 5 bounces) for lightmaps and probes, with analytic tests.

## Short of the brief
- **Look:** clearly a real-time render, not photorealistic. Against the reference photos the
  station has far less clutter, flatter fabrics, a very dark Cupola frame, and repetitive rack faces.
- **Textures** are procedural. No image-generation model was available, and no separate
  visual target images were made; your three photos were the target.
- **Performance:** 60 FPS holds at 1080p on the RTX 5060 Ti, not at 4K. Apple Silicon is unmeasured.
- **Baked light** covers the station shell and interior luminaires only. Equipment is lit by
  probes and casts no baked shadow. Sunlight is real-time.
- **Not built:** WebGPU HDR output, temporal accumulation, SSAO beyond three.js GTAO,
  screen-space reflections (reflections come from one cube capture), mesh level-of-detail.
- **Trailer** is rendered frame by frame from the game and has no sound.
- Gameplay was checked by scripted runs, not by a person playing with mouse and keyboard.
