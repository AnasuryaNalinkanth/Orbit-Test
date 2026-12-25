// Entry point: loads assets, builds the station and the sky, and runs the loop.
import * as THREE from 'three';
import { Renderer, GLASS_LAYER } from './render/renderer.js';
import { loadTextures } from './render/textures.js';
import { lighten } from './render/lighten.js';
import { createNoiseVolume } from './render/glsl.js';
import { createEarth } from './render/earth.js';
import { createSky } from './render/sky.js';
import { createStationMaterials, lighting, patchMaterial } from './render/materials.js';
import { buildStationMeshes, createGlassMaterial } from './render/stationBuilder.js';
import { loadBake } from './render/bake.js';
import { buildStation } from './scene/stationDef.js';
import { buildSurfaceMeshes, sceneHash } from './scene/geometry.js';
import { StaticWorld } from './sim/physics.js';
import { Player } from './game/player.js';
import { OrbitClock, SUN_E } from './game/world.js';
import { pickQuality } from './engine/quality.js';
import { DEFAULTS, load, settingsForm } from './game/settings.js';
import { buildProps } from './render/props.js';
import { createHangingSuits, createPortGloves } from './render/hangingSuit.js';
import { buildRackFronts } from './render/rackFronts.js';
import { buildExterior } from './render/exterior.js';
import { FloatingObjects } from './game/floating.js';
import { Interaction } from './game/interaction.js';
import { Guide } from './game/guide.js';
import { Body, createBodyMaterials, limbsOf } from './game/body.js';
import { packColour } from './render/raytrace.js';
import { LooseTree } from './render/looseTree.js';
import { Objectives } from './game/objectives.js';
import { VitalsHost } from './game/vitals.js';
import { loadBodyData } from './render/bodyMesh.js';
import { AudioEngine } from './audio/audio.js';
import { ExteriorWorld } from './sim/exteriorWorld.js';
import { Kit } from './render/kit.js';

import { RNG } from './core/rng.js';
import { TRUSS } from './render/exterior.js';
import { SpacewalkHost } from './game/spacewalkHost.js';
import { ROUTE_BOXES } from './scene/evaRoute.js';
import { StoryHost, saved, CHAPTERS, furthest } from './story/host.js';
import { buildHarmonyStory, medicalItems } from './story/harmonyProps.js';
import { buildBurst } from './story/burst.js';
import { buildLabStory } from './story/labProps.js';
import { buildChutes } from './story/chuteShot.js';
import { createMei } from './story/mei.js';
import { buildUnityStory } from './story/unityProps.js';
import { createInes } from './story/ines.js';
import { buildNodeStory } from './story/nodeProps.js';
import { buildPass } from './story/passProps.js';
import { buildPod } from './story/podProps.js';
import { buildAir } from './story/airProps.js';
import { buildGlove, pierce } from './story/gloveProps.js';
import { buildWalk } from './story/walkProps.js';
import { buildGap } from './story/gapProps.js';
import { buildHome } from './story/homeProps.js';
import { buildLand } from './story/landProps.js';
import { createTomas } from './story/tomas.js';
import { ReflectionProbes, LightState } from './render/reflections.js';
import { createDust } from './render/dust.js';
import { treeOf } from './render/raytrace.js';
import { Solid } from './game/solid.js';
import { SHUT } from './story/gloveHost.js';
import { Screens } from './game/screens.js';
import { createSystems, stepSystems, commsCoverage } from './sim/systems.js';

const params = new URLSearchParams(location.search);
{ const m = params.get('mission'); if (/^\d{1,2}\.\d$/.test(m ?? '')) { try { localStorage.setItem('story', m); } catch { /* not remembered */ } params.delete('mission'); history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '')); } } // a link straight to a mission: it becomes the checkpoint once
const settings = params.has('capture') ? { ...DEFAULTS } : load();
const quality = pickQuality(params, settings.quality);
const canvas = document.getElementById('view');
const loadingText = document.getElementById('loading-text');
const loadingBar = document.getElementById('loading-bar');
const api = (window.__iss = { ready: false, quality, armPose: [-0.9, 0.6, 2.1, 0.9, 0.0] });

async function main() {
  const cannot = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches ? 'This game needs a computer with a keyboard and mouse.' : !document.createElement('canvas').getContext('webgl2') ? 'This game needs WebGL 2. Turn on graphics acceleration in your browser settings, or try an up-to-date Chrome or Edge.' : '';
  if (cannot) { loadingText.textContent = cannot; loadingBar.parentElement.style.display = 'none'; api.error = cannot; return; }
  const R = new Renderer(canvas, quality);
  addEventListener('resize', () => R.resize());
  const noise = createNoiseVolume();

  loadingText.textContent = 'Loading textures';
  const tex = await loadTextures(R.gl, (f) => { loadingBar.style.width = `${Math.round(f * 70)}%`; });
  tex.detailNormal = tex.detailNormal || tex.detailNormal;

  loadingText.textContent = 'Building the station';
  const clock = new OrbitClock({ epochMs: params.has('now') ? Date.now() : undefined });
  if (params.has('t')) clock.setTime(parseFloat(params.get('t')));
  const station = buildStation();
  // the outer EVA hatch is a collider while closed
  const hatchBox = { c: [station.evaHatch.p[0], station.evaHatch.p[1], station.evaHatch.p[2] + 0.12], h: [0.6, 0.6, 0.08], q: [0, 0, 0, 1] };
  const worldClosed = new StaticWorld([...station.colliders, hatchBox]);
  const worldOpen = new StaticWorld(station.colliders), worldLock = new StaticWorld([...station.colliders, hatchBox, SHUT]), worldOut = new StaticWorld([...station.colliders, SHUT]); // the last two with the airlock's inner hatch shut
  const world = worldClosed;
  const exteriorWorld = new ExteriorWorld([{ min: [-TRUSS.half, TRUSS.y - TRUSS.half, TRUSS.z0], max: [TRUSS.half, TRUSS.y + TRUSS.half, TRUSS.z1] }, ...ROUTE_BOXES]);
  const surfaces = buildSurfaceMeshes(station);
  const bake = await loadBake(surfaces.atlas, sceneHash(station, surfaces));
  loadingBar.style.width = '80%';
  const mats = createStationMaterials({ ...tex, detailNormal: tex.detailNormal ?? tex.detailNormal }, bake.lightmap);
  const bodyMats = createBodyMaterials(patchMaterial);
  const glass = createGlassMaterial(tex.smudge);
  const built = buildStationMeshes(station, mats, { glassMaterial: glass });
  R.scene.add(built.root);
  const screens = new Screens(R.gl);
  const fronts = buildRackFronts(station, surfaces, mats);
  R.scene.add(fronts.root);
  const props = buildProps(station, mats, screens, fronts.sockets);
  R.scene.add(props.root);
  const exterior = buildExterior(mats, station);
  R.scene.add(exterior.root, exterior.pod);
  // EVA hatch door
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0.0, transparent: true, opacity: 0.45, envMapIntensity: 2.5 });
  props.floating.push(...medicalItems(mats.props)); const storyProps = buildHarmonyStory(mats), burst = buildBurst(mats); storyProps.root.add(burst.root); storyProps.materials.push(...burst.materials); const labProps = buildLabStory(mats); labProps.root.visible = labProps.watch.visible = false; storyProps.root.add(labProps.root); storyProps.materials.push(...labProps.materials); const unityProps = buildUnityStory(mats); unityProps.root.visible = false; storyProps.root.add(unityProps.root); const nodeProps = buildNodeStory(mats, station); nodeProps.root.visible = false; storyProps.root.add(nodeProps.root); storyProps.materials.push(...nodeProps.materials); const podProps = buildPod(mats); podProps.root.visible = false; R.scene.add(podProps.root); storyProps.materials.push(...podProps.materials); const airProps = buildAir(mats, storyProps.door); R.scene.add(airProps.root); storyProps.materials.push(...airProps.materials); R.scene.add(storyProps.root);
  const walkProps = buildWalk(mats, built, burst); storyProps.materials.push(...walkProps.materials); R.scene.add(walkProps.root);
  const gapProps = buildGap(mats, podProps, exterior); storyProps.materials.push(...gapProps.materials); R.scene.add(gapProps.root); const homeProps = buildHome(mats, podProps), landProps = buildLand(burst.clouds[0].m.material.uniforms.uNoise.value), chuteProps = buildChutes(burst.clouds[0].m.material.uniforms.uNoise.value); R.scene.add(chuteProps.root); storyProps.materials.push(...homeProps.materials); R.scene.add(landProps.root);
  const gloveProps = buildGlove(mats, storyProps.door, glass); built.root.add(gloveProps.fixed); const lockDoor = gloveProps.inner.clone(true); lockDoor.name = 'lock-hatch'; R.scene.add(lockDoor); /* the same inner hatch, for free roam */ const hatchDoor = gloveProps.inner.clone(true); hatchDoor.name = 'eva-hatch'; hatchDoor.position.set(station.evaHatch.p[0] + 0.5, station.evaHatch.p[1], station.evaHatch.p[2] - 0.03); hatchDoor.rotation.y = Math.PI / 2; R.scene.add(hatchDoor); /* and the outer one, hung on the other side */ gloveProps.root.visible = false; R.scene.add(gloveProps.root, gloveProps.out); storyProps.materials.push(...[built.root, fronts.root, props.root].flatMap(pierce)); // the airlock's window
  const floating = new FloatingObjects(R.scene, [...station.colliders, hatchBox], props.floating, { dropletMaterial: dropMat, seedRng: new RNG(77), useWorker: !params.has('noworker') });
  for (const f of props.floating) { f.object.position.set(...f.p); f.object.quaternion.fromArray(f.q); R.scene.add(f.object); }
  const sys = createSystems();
  let nextTr = clock.nextTransition?.() ?? { seconds: 0 }, trTimer = 0;

  // ---- sunlight
  const sun = new THREE.DirectionalLight(0xffffff, SUN_E);
  sun.castShadow = quality.shadows !== false;
  sun.shadow.mapSize.set(quality.shadowSize ?? 4096, quality.shadowSize ?? 4096);
  const sc = sun.shadow.camera; sc.left = -17; sc.right = 17; sc.top = 17; sc.bottom = -17; sc.near = 0.5; sc.far = 60;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  const stationCenter = new THREE.Vector3(1, -0.5, -0.4);
  sun.target.position.copy(stationCenter);
  R.scene.add(sun, sun.target);
  // a second, sharp shadow map around the player (colourless light: see SUN_LIGHTS in materials.js)
  const sunNear = quality.nearShadow && sun.castShadow ? new THREE.DirectionalLight(0x000000, 0) : null;
  if (sunNear) {
    sunNear.castShadow = true; sunNear.shadow.mapSize.set(2048, 2048);
    sunNear.shadow.bias = -0.0002; sunNear.shadow.normalBias = 0.012; sunNear.shadow.radius = 2.5;
    R.scene.add(sunNear, sunNear.target);
  }
  const NEAR_HALF = 5, toLight = new THREE.Matrix4(), nearC = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3();
  const placeNearShadow = (sunDir, half) => {
    if (!sunNear) return;
    const c = sunNear.shadow.camera;
    if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.near = 0.5; c.far = 100; c.updateProjectionMatrix(); }
    // move in whole shadow texels so edges don't shimmer as the player drifts
    sunNear.shadow.normalBias = half > NEAR_HALF ? 0.032 : 0.012; // a bigger area means bigger shadow texels
    toLight.lookAt(sunDir, ZERO, UP);
    const texel = (2 * half) / 2048;
    nearC.copy(R.camera.position).applyMatrix4(toLight.clone().transpose());
    nearC.x = Math.round(nearC.x / texel) * texel; nearC.y = Math.round(nearC.y / texel) * texel;
    nearC.applyMatrix4(toLight);
    sunNear.target.position.copy(nearC); sunNear.position.copy(nearC).addScaledVector(sunDir, 50);
  };

  // ---- Earth and sky
  const earth = createEarth({ textures: tex, noise, quality, gl: R.gl });
  const sky = createSky({ noise, quality, stars: tex.stars });
  sky.setTextures(tex);
  R.spaceScene.add(sky.group, earth.group);


  // ---- player
  const player = new Player(world, station.rails, R.camera);
  player.spawn(station.spawn.p, station.spawn.lookAt);
  player.bindInput(canvas);
  const audio = new AudioEngine(station, { preload: !params.has('capture') });
  const interaction = new Interaction({ camera: R.camera, player, station, floating, hud: document.getElementById('hud'), clock, sys, audio });
  player.onRelease = (charge) => interaction.throwHeld(charge);
  const [suitData, bodyData, crewData] = await Promise.all([loadBodyData('models/suit.bin'), loadBodyData(), loadBodyData('models/crew.bin')]); const mei = createMei(bodyData, crewData, mats); labProps.root.add(mei.group); storyProps.materials.push(...mei.materials); const ines = createInes(bodyData, crewData, mats, unityProps.mk); unityProps.root.add(ines.group); storyProps.materials.push(...unityProps.materials, ...ines.materials);
  R.scene.add(createPortGloves(station.props.find((p) => p.type === 'glovebox'), bodyData.skin, mats.props.rubber));
  const tomas = createTomas(bodyData, suitData, crewData, mats); gloveProps.root.add(tomas.group); storyProps.materials.push(...tomas.materials);
  const hanging = createHangingSuits(station.props.filter((p) => p.type === 'suit'), suitData, bodyMats, mats.props); R.scene.add(...hanging.suits); api.hanging = hanging;
  const body = params.has('nobody') ? null : new Body({ ...bodyData, ...suitData }, bodyMats, { player, camera: R.camera, floating });
  if (body) { interaction.body = body; R.scene.add(body.root); interaction.onUse = (p) => body.use(p); }
  let eva = false;
  const indoors = () => { const w = spacewalk.walk, open = spacewalk.story ? w.hatchOpen : w.passable; return !spacewalk.story && w.innerShut ? (open ? worldOut : worldLock) : open ? worldOpen : worldClosed; }; let boxed = worldClosed;
  const setEva = (on, quiet = false) => {
    eva = on; player.eva = on;
    player.world = on ? exteriorWorld : indoors();
    player.setRails(on ? station.evaRails : station.rails);
    R.camera.near = on ? 0.05 : 0.03; R.camera.updateProjectionMatrix();
    const sc = sun.shadow.camera; const e = on ? 40 : 17; sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.far = on ? 120 : 60; sc.updateProjectionMatrix();
    if (!quiet) interaction.notify(on ? 'Outside. Hold the right mouse button to grip the yellow rails and climb with W A S D.' : 'Back inside the crew lock.', 6000);
    audio.play('suitbeep');
  };
  api.setEva = setEva; api.audio = audio; let gripping = false;
  const suitProp = station.props.find((p) => p.id === 'suit-a'), cordMat = new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: 0.6 });
  patchMaterial(cordMat, { probes: true, exterior: true }); const cordIn = cordMat.clone(); patchMaterial(cordIn, { probes: true }); gloveProps.cord = cordIn; gloveProps.cordOut = cordMat; // inside, a line takes the room's light, not the sky's
  const spacewalk = new SpacewalkHost({ scene: R.scene, camera: R.camera, grade: R.grade, player, sys, clock, audio, hud: document.getElementById('hud'), site: exterior.site, body, interaction, doors: { inner: lockDoor, outer: hatchDoor, own: () => gloveProps.root.visible }, hangSuit: (on) => hanging.hang(0, on), cordMaterial: cordMat,
    places: { suit: suitProp.p, panel: station.interactables.find((i) => i.id === 'depress').p, hatch: station.evaHatch.p, inner: [-7.75, 0, 6] }, setTime: (t) => { clock.setTime(t); envDirty = true; } });
  let story = null; interaction.isBusy = () => spacewalk.busy || !!(story?.active && story.waking);
  interaction.onAirlock = () => { const w = spacewalk.walk; if (w.step === 'done') w.again(); interaction.notify(w.text, 4500); };
  // ---- G: name what is below, or show the way to the best view of it
  const guide = new Guide(document.getElementById('hud'), station, R.camera), touring = () => !story.active || story.ch.freed;
  interaction.onEarth = () => {
    if (interaction.seesEarth()) { interaction.identifyEarth(); return; }
    if (!touring()) { interaction.notify('No window here. Get out of this module first.', 3000); return; }
    if (eva) { interaction.notify('Turn until the Earth fills your view, then press G to name what is below.', 4000); return; }
    if (guide.room === 'cupola' || zoneAt(R.camera.position)?.id === 'cupola') { interaction.notify('Look out through the glass at the Earth, then press G.', 3500); return; }
    guide.set(!guide.on); interaction.notify(guide.on ? 'Follow the marker to the Cupola, the window bay facing the Earth.' : 'Marker off. G brings it back.', 4000);
  };
  // ---- cursor lock: play only while the game holds the cursor; Esc lets go of it and pauses
  const gate = document.createElement('div');
  gate.id = 'gate';
  gate.innerHTML = '<div><h1></h1><p></p></div><small>Earth and Moon imagery: NASA. Heights: GEBCO. Stars: Yale Bright Star Catalogue.</small>';
  let paused = false;
  // volume sliders on the pause screen
  const mixer = document.createElement('form'); mixer.className = 'mixer';
  for (const [k, name] of Object.entries({ ambience: 'Station', effects: 'Effects', alarms: 'Alarms', radio: 'Radio', music: 'Music' })) {
    const l = document.createElement('label'), r = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.05 });
    r.value = audio.volume[k]; r.addEventListener('input', () => audio.setVolume(k, +r.value)); l.append(name, r); mixer.append(l);
  }
  mixer.addEventListener('click', (e) => e.stopPropagation()); const panels = document.createElement('details'), inner = document.createElement('div'); panels.className = 'panels'; panels.innerHTML = '<summary>Settings and sound</summary>'; panels.append(inner); panels.addEventListener('click', (e) => e.stopPropagation());
  const applySettings = () => { player.sensitivity = 0.0022 * settings.speed; player.invert = settings.invert; if (!story?.active) { R.camera.fov = settings.fov; R.camera.updateProjectionMatrix(); } else story.setFov(72); };
  const again = Object.assign(document.createElement('button'), { type: 'button', className: 'again', textContent: 'Reload to use this picture quality', hidden: true }); again.addEventListener('click', (e) => { e.stopPropagation(); params.delete('q'); location.search = params; });
  const form = settingsForm(settings, (k) => { if (k === 'quality') again.hidden = false; applySettings(); }); form.append(again); inner.append(form, mixer); gate.firstChild.append(panels);
  // radio subtitles
  const subs = document.createElement('div'); subs.className = 'subs'; document.getElementById('hud').append(subs);
  audio.onLine = (who, text) => { subs.classList.toggle('on', !!who); if (who) { subs.textContent = text; subs.prepend(Object.assign(document.createElement('b'), { textContent: who })); } };
  // what to play: the story, from its last checkpoint if there is one, or the station on its own
  const menu = document.createElement('div'); menu.className = 'menu'; gate.firstChild.insertBefore(menu, panels); let chosen = false;
  const choose = (label, note, run) => { const b = document.createElement('button'); b.type = 'button'; b.append(label, Object.assign(document.createElement('span'), { textContent: note })); b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); chosen = true; run(); lockCursor(); }); menu.append(b); };
  const fillMenu = () => {
    menu.replaceChildren(); const at = saved(), going = story?.active;
    if (!going && at && at !== '1.1') choose('Continue the story', `Chapter ${parseInt(at, 10)}, part ${at.split('.')[1]} of ${{ 1: 5, 2: 3, 3: 2, 4: 3, 5: 1, 6: 2, 7: 2, 8: 2, 9: 2, 10: 1, 11: 2, 12: 1 }[parseInt(at, 10)]}`, () => play(at));
    choose(going || (at && at !== '1.1') ? 'Start chapter 1 again' : 'Story: chapter 1', going ? 'From the beginning' : 'Wake up on the station', () => play('1.1'));
    picker();
    if (!chosen || going) choose('Explore freely', 'The whole station and a spacewalk', () => { const was = story.active; story.stop(); if (was) player.spawn(station.spawn.p, station.spawn.lookAt); guide.set(true); interaction.notify('The marker leads to the Cupola, the best view of the Earth. G hides it.', 7000); });
  };
  const picker = () => { // every chapter reached so far, to play again
    const far = furthest(); if (far < 2) return; const d = document.createElement('details'), g = document.createElement('div'); d.className = 'chapters'; d.innerHTML = '<summary>Choose a chapter</summary>'; d.append(g); d.addEventListener('click', (e) => e.stopPropagation());
    for (let n = 1; n <= far; n++) { const b = document.createElement('button'); b.type = 'button'; b.append(`${n}`, Object.assign(document.createElement('span'), { textContent: CHAPTERS[n - 1] })); b.addEventListener('click', () => { b.blur(); chosen = true; play(`${n}.1`); lockCursor(); }); g.append(b); } menu.append(d);
  };
  const play = (at) => { if (eva) setEva(false); spacewalk.reset(); interaction.toast.classList.remove('on'); if (floating.held >= 0) floating.release(new THREE.Vector3(), null); interaction.mode = null; interaction.hide(); guide.set(false); story.start(at); };
  const showGate = (title, text) => { fillMenu(); gate.querySelector('h1').textContent = title; gate.querySelector('p').textContent = text; gate.classList.remove('off'); };
  const locked = () => document.pointerLockElement === canvas;
  const lockCursor = async () => {
    if (api.manual || locked()) return;
    audio.start();
    try { await canvas.requestPointerLock(); }
    catch { showGate(paused ? 'Paused' : 'Ready', 'The browser needs a moment after Esc. Click again to continue.'); }
  };
  if (!params.has('capture')) {
    player.enabled = false;
    showGate('Meridian', 'Your cursor is hidden while you play. Press Esc to pause and get it back.');
    document.body.append(gate);
    gate.addEventListener('click', () => { if (chosen) lockCursor(); });
    canvas.addEventListener('click', () => { if (chosen) lockCursor(); });
    document.addEventListener('pointerlockchange', () => {
      const on = locked();
      player.enabled = on && interaction.mode !== 'arm'; paused = !on; // the arm keeps the controls after a pause
      api.paused = paused;
      player.keys.clear(); player.charging = player.release = false; player.charge = 0;
      Object.assign(player.mouse, { dx: 0, dy: 0, left: false, right: false });
      audio.ctx?.[on ? 'resume' : 'suspend']();
      if (on) gate.classList.add('off'); else showGate('Paused', 'Click to continue.');
    });
    // Windows holds the mouse inside the page while it is captured, so let go of it whenever this is no longer the window in use
    const letGo = () => { player.keys.clear(); player.charging = false; if (document.pointerLockElement) document.exitPointerLock(); };
    addEventListener('blur', letGo); addEventListener('pagehide', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
  }

  homeProps.root.add(homeProps.neck); // only while loading: it belongs to the suit once the helmet is off
  // every lit part receives shadows, or the sun would shine on it straight through the hull
  R.scene.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) o.receiveShadow = true; });

  // ---- reflections: one capture per module plus the Earth and sky for everything outside
  const glassMeshes = [];
  built.root.traverse((o) => { if (o.material === glass) { glassMeshes.push(o); o.layers.set(GLASS_LAYER); } });
  storyProps.root.visible = false; // the live rays only know what is always there
  const vehicleHatch = built.root.getObjectByName('harmony|vehiclehatch'); // the story opens it
  const loose = (o) => o.material === glass || o === vehicleHatch || o.material === dropMat || /^hose-/.test(o.parent?.name ?? '') || hanging.suits.includes(o.parent) || hanging.suits.includes(o.parent?.parent?.parent) || floating.items.some((f) => { let p = o; while (p && p !== f.object) p = p.parent; return !!p; });
  const doorShown = hatchDoor.visible, airShown = airProps.root.visible, innerShown = lockDoor.visible; hatchDoor.visible = airProps.root.visible = lockDoor.visible = false; /* chapter 8's debris and door are not always there either */ const fixed = R.rays ? (R.rays.instant = params.has('capture'), R.rays.build(R.scene, loose)).then(() => R.rays.tree) : treeOf(R.scene, loose); hatchDoor.visible = doorShown; lockDoor.visible = innerShown; airProps.root.visible = airShown;
  if (body) { // what the hands feel: everything drawn, the panes, the airlock's door, and the story's furniture while it is there
    const solid = new Solid(); for (const g of glassMeshes) solid.addMeshes(g); solid.addMeshes(hatchDoor, { moving: true, on: () => hatchDoor.visible }); solid.addMeshes(lockDoor, { moving: true, on: () => lockDoor.visible }); for (const g of hanging.suits) solid.addMeshes(g, { on: () => g.visible }); solid.addMeshes(gloveProps.inner, { moving: true, on: () => gloveProps.root.visible }); solid.addMeshes(vehicleHatch, { on: () => vehicleHatch.visible }); solid.addMeshes(podProps.root, { on: () => podProps.root.visible, skip: (o) => /pod-door|pod-lever|pod-belts/.test(o.name + (o.parent?.name ?? '')) || o.material.transparent }); solid.addMeshes(airProps.hatch, { moving: true, on: () => airProps.root.visible }); solid.addMeshes(podProps.door, { moving: true, on: () => podProps.root.visible }); const S = storyProps, there = () => S.root.visible, moving = [S.door, S.beads, S.fan, ...S.turns, S.knot, burst.root, labProps.root, unityProps.root, nodeProps.root], under = (o) => { while (o) { if (moving.includes(o)) return true; o = o.parent; } return false; };
    solid.addMeshes(S.root, { on: there, skip: under }); solid.addMeshes(S.door, { moving: true, on: there }); api.solid = solid; solid.ready = fixed.then((t) => { solid.add(t.T, t.N); body.solid = floating.solid = solid; });
  }
  const dust = createDust(); R.scene.add(dust.mesh);
  const shown = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; }, within = (o, r) => { while (o && o !== r) o = o.parent; return !!o; };
  const loosely = R.rays && new LooseTree({ rays: R.rays, gl: R.gl, scene: R.scene, camera: R.camera, skip: (o) => o.material === glass || o.material === dropMat || body && within(o, body.root) }); api.loosely = loosely;
  const packed = (h) => packColour(...new THREE.Color(h).toArray()), crewLook = new Map([[mei, {}], [ines, { shirt: packed(0x6a5226), trousers: packed(0x34373a), skin: packed(0x835640), socks: packed(0x23262b) }], [tomas, {}]]);
  const probes = new ReflectionProbes(R.gl, { scene: R.scene, spaceScene: R.spaceScene, zones: station.zones, size: quality.probeSize, hideInCapture: [...glassMeshes, dust.mesh, sky.sun, ...(body ? [body.root] : [])] });
  glass.uniforms.uEnv.value = probes.cupolaCube.texture;
  { const z = station.zones.find((q) => q.id === 'cupola'); glass.uniforms.uBoxMin.value.set(...z.min); glass.uniforms.uBoxMax.value.set(...z.max); glass.uniforms.uBoxPos.value.set(...z.center); }
  for (const m of [mats.surfaces, mats.props, mats.exterior, bodyMats, { cordMat, cordIn }, storyProps.materials].flatMap(Object.values)) m.envMap = probes.exterior.texture;
  dropMat.envMap = probes.exterior.texture;
  const light = new LightState();
  const captureEnv = (passes = 1) => { R.gl.shadowMap.needsUpdate = true; probes.captureAll(light, passes); };

  // two lights the story borrows, always in the scene so nothing has to be compiled again: the fire's glow and the Sun through a porthole
  const fire = new THREE.PointLight(0xff6a1c, 0, 6, 2), beam = new THREE.SpotLight(0xfff1dd, 0, 9, 0.12, 0.12, 0); fire.name = 'fire'; beam.name = 'beam'; R.scene.add(fire, beam, beam.target);
  if (body) { const solid = api.solid; body.fig.bone.twistR.add(labProps.watch); labProps.watch.position.copy(body.fig.bone.handR.position); /* on the forearm, so that bending the wrist leaves it in place */ solid.addMeshes(labProps.root, { on: () => story?.active }); solid.addMeshes(nodeProps.root, { on: () => story?.active, skip: (o) => /shutter|unit-|straps|tag|crank-handle/.test(o.name + (o.parent?.name ?? '')) }); solid.addMeshes(unityProps.root, { on: () => story?.active && unityProps.root.visible, skip: (o) => /frost/.test(o.name) }); solid.addMeshes(burst.root, { on: () => story?.active && burst.root.visible, skip: (o) => /vapour|sparks|drops|crumbs|lights|scraps|burst-(door|pipe|lid)|gauge/.test(o.name + (o.parent?.name ?? '')) }); for (const m of burst.movers) solid.addMeshes(m.o, { moving: true, on: () => story?.active && burst.root.visible && m.o.visible }); }
  const passProps = buildPass(burst, exterior, station.cupolaCenter, mats); R.scene.add(passProps.root); story = new StoryHost({ mats, setFov: (v) => { v *= settings.fov / 72; if (Math.abs(R.camera.fov - v) > 0.01) { R.camera.fov = v; R.camera.updateProjectionMatrix(); } }, labProps, mei, unityProps, ines, nodeProps, passProps, podProps, vehicleHatch, airProps, gloveProps, tomas, walkProps, gapProps, homeProps, landProps, chuteProps, rays: R.rays, podHull: exterior.pod, stationGroups: [exterior.root, built.root, fronts.root, props.root, storyProps.root, walkProps.root, gapProps.root, gloveProps.out, gloveProps.root, hatchDoor], warmOutside: () => { // every shader for outside, with the Sun up and with it gone, asked for ahead so that nothing stalls on first sight
    const was = sun.visible, gl = R.gl, t = gl.getRenderTarget(), body = story.body; body?.wearOutside(true); walkProps.tear(true); gl.setRenderTarget(R.composer.readBuffer); for (const on of [true, false]) { sun.visible = on; if (sunNear) sunNear.visible = on; gl.compile(R.scene, R.camera); }
    walkProps.tear(false); body?.wearOutside(eva); sun.visible = was; if (sunNear) sunNear.visible = was; gl.setRenderTarget(t); }, setEva: (on) => setEva(on, true), outside: () => eva, hanging, spacewalk, sys, scene: R.scene, cities: earth.uniforms.uCityLight, burst, fire, beam, hud: document.getElementById('hud'), props: storyProps, floating, interaction, station, colliders: [...station.colliders, hatchBox], player, body, audio, clock, camera: R.camera, grade: R.grade, lamp: spacewalk.lamp, lampLent: () => spacewalk.walk.suited && (eva || spacewalk.lampOn),
    setTime: (t) => { clock.setTime(t); envDirty = true; }, resetExposure: () => { if (R.taa) R.taa.reset = true; R.exposure.reset = true; } });

  story.settings = Object.assign(settings, { captions: true }); spacewalk.settings = settings; api.settings = settings; applySettings();

  // ---- HUD (minimal for now)
  const hud = document.getElementById('hud');
  const vitals = new VitalsHost({ hud, audio, player }); story.vitals = vitals.v; story.feels(vitals); for (const c of story.chapters) { const event = c.event; c.event = (e) => { vitals.v.feel(e.type); event.call(c, e); }; } // every chapter's events reach his heart
  api.vitals = vitals.v; const objectives = (api.objectives = new Objectives({ hud, camera: R.camera, story, player, interaction }));
  if (params.has('nohud')) hud.style.display = 'none';
  hud.insertAdjacentHTML('afterbegin', '<div id="crosshair"></div><div id="zone"></div><div id="prof"></div><div id="help"><b>W A S D R C</b> move hand-over-hand near surfaces · <b>hold Space</b> brace, release to push off · <b>right mouse</b> grip a handrail · <b>Z X</b> roll<br><b>E</b> use / inspect · <b>click</b> take or let go of floating objects · <b>G</b> show the way to Earth, or name the place you see · <b>[ ]</b> time warp · <b>Q</b> show a clue (story) · <b>H</b> hide help · <b>F3</b> profiler</div>');
  await loosely?.learn(); // while the loading screen is still up, where a pause does not show
  api.solid?.ready?.then(() => { api.givenBack = lighten(R.gl, R.scene, Object.values(tex), [landProps.root, ...floating.items.map((f) => f.object)]); }); // after everything that reads shapes
  const zoneEl = document.getElementById('zone'), profEl = document.getElementById('prof');
  zoneEl.textContent = '';
  let showProf = params.has('prof');
  addEventListener('keydown', (e) => {
    if (locked() && ['Tab', 'Space'].includes(e.code)) e.preventDefault(); // the browser must not act on them as well
    if (e.repeat) return;
    if (e.code === 'F3') { showProf = !showProf; e.preventDefault(); }
    if (e.code === 'KeyQ' && !e.repeat && player.enabled) objectives.clue();
    if (e.code === 'KeyH') document.getElementById('help').classList.toggle('off');
    if (story.active) return;
    if (e.code === 'BracketRight') clock.timeScale = Math.min(600, clock.timeScale * (clock.timeScale < 10 ? 10 : 6));
    if (e.code === 'BracketLeft') clock.timeScale = Math.max(1, clock.timeScale / (clock.timeScale <= 10 ? 10 : 6));
  });

  const applyOrbit = (dt) => {
    const o = clock.update(dt);
    const sunE = new THREE.Vector3(SUN_E, SUN_E, SUN_E);
    earth.update(o.earthCenter, o.earthQuat, o.sunDir, sunE, clock.t, o.cloudRot, dt * clock.timeScale, o.moonDir);
    sky.update({ eciToBody: o.eciToBody, sunDir: o.sunDir, sunVisible: o.sunVisible, sunColor: o.sunColor, moonDir: o.moonDir, moonDistKm: o.moonDistKm, earthCenter: o.earthCenter, dt, sunE: SUN_E, earthshine: 0.02 });
    exterior.update(o.sunDir, api.armPose); hanging.update(R.camera.position);
    R.taa?.setSpace(o.earthCenter, o.earthQuat, o.eciToBody);
    sun.color.copy(o.sunColor);
    sun.intensity = SUN_E * o.sunVisible;
    sun.position.copy(stationCenter).addScaledVector(o.sunDir, 30);
    sun.visible = o.sunVisible > 0.001;
    if (sunNear) sunNear.visible = sun.visible;
    if (R.taa) lighting.uShadowSpin.value = (frame * 0.618034) % 1;
    lighting.uSuitFill.value = 0.014 * SUN_E * o.sunVisible;
    lighting.uEarthshine.value.copy(o.earthshine);
    light.set(o.earthshine, o.sunVisible, o.sunDir);
    const sdt = dt * clock.timeScale;
    stepSystems(sys, sdt, { sunVisible: o.sunVisible, arrayCos: 1, time: clock.t });
    trTimer -= sdt; if (trTimer <= 0) { nextTr = clock.nextTransition(); trTimer = 20; } else nextTr.seconds -= sdt;
    screens.update(dt, { ...o, time: clock.t, epochMs: clock.epochMs, sys, nextTransition: nextTr.seconds, comms: { ...commsCoverage(o.subLat, o.subLon), nextLos: 0 } });
    glass.uniforms.uSunDir.value.copy(o.sunDir);
    glass.uniforms.uSunCol.value.set(o.sunColor.r, o.sunColor.g, o.sunColor.b).multiplyScalar(SUN_E * o.sunVisible);
    return o;
  };

  const zoneAt = (p) => (story?.room(p) && station.zones.find((z) => z.id === story.room(p))) || station.zones.find((z) => p.x >= z.min[0] && p.x <= z.max[0] && p.y >= z.min[1] - 0.5 && p.y <= z.max[1] && p.z >= z.min[2] && p.z <= z.max[2]);
  const nearZone = (p) => !!story?.room(p) || station.zones.some((z) => ['x', 'y', 'z'].every((k, i) => p[k] > z.min[i] - 0.8 && p[k] < z.max[i] + 0.8)); // doorways lie between zones
  let envDirty = false, frame = 0, last = performance.now(), time = 0, fpsAvg = 60, lastSunDir = new THREE.Vector3();
  const breathing = () => { const s = story.cross?.masked ? story.cross : spacewalk.walk.suited && !spacewalk.bare ? spacewalk : null; if (s) return { out: Math.sin(s.breath) > 0, seconds: Math.PI / (1.3 + 1.8 * s.effort) * 0.85, effort: s.effort }; const b = body?.breath; return b ? { out: b.phase >= 0.4, seconds: 0.42 / b.rate, effort: b.effort } : null; };
  const step = (dt) => {
    time += dt;
    const o = applyOrbit(dt);
    if (!api.manual && player.enabled) player.update(dt);
    else if (!api.manual) { player.mouse.dx = player.mouse.dy = 0; }
    // EVA hatch state and crossing the threshold
    spacewalk.update(dt);
    const open = spacewalk.story ? spacewalk.walk.hatchOpen : spacewalk.walk.passable, room = indoors();
    if (!eva) player.world = room;
    if (!story.active && room !== boxed) { boxed = room; floating.setBoxes(room.boxes); } // loose things meet the same hatches
    if (story.active) boxed = null;
    story.update(dt); if (story.active && story.world && !eva && (!story.ch.freed || story.whole || (player.pos.x < 5 && player.pos.z < 1.6))) player.world = story.world; // once the way is free, the airlock works as usual
    const hp = station.evaHatch.p, P = player.pos;
    const nearAxis = Math.hypot(P.x - hp[0], P.y - hp[1]) < 0.55;
    if (!eva && open && P.z > hp[2] + 0.35) setEva(true);
    // coming home: float back to the hatch; hop through so the threshold does not re-trigger
    else if (eva && nearAxis && player.vel.z < 0 && P.z < hp[2] + 0.5 && P.z > hp[2] - 1.0) { P.z = hp[2] - 0.25; setEva(false); }
    if (!api.manual) for (const ev of player.events) { if (ev.type === 'bump') audio.play('bump', P); else if (ev.type === 'push') audio.play('push'); else if (ev.type === 'brace') audio.play('hands', P); else if (ev.type === 'hands' && Math.random() < dt * 2) audio.play('hands', P); }
    floating.step(dt);
    floating.sync(time);
    for (const ev of floating.events.splice(0)) audio.impact(ev.p, ev.impulse, floating.items[ev.i]?.name);
    interaction.update(dt, { earthCenter: o.earthCenter, earthQuat: o.earthQuat });
    if (guide.update(zoneAt(R.camera.position)?.id, eva)) interaction.notify('The Cupola. Look out at the Earth and press G to name what you see.', 7000);
    api.armPose = interaction.armPose;
    objectives.update(dt); vitals.update(dt, { base: story.active ? story.tension : 0, breathers: [body?.breath, spacewalk, story.cross?.masked ? story.cross : null] });
    audio.machines(story.active ? story.dread?.d.level ?? 1 : 1, story.active ? vitals.v.shock + Math.max(0, story.tension - 0.45) : 0);
    audio.danger(dt, story.active ? story.tension : 0, vitals.v.shock, story.active && story.quiet);
    if (body) { body.outside = !nearZone(R.camera.position); body.update(dt); }
    if (!!player.rail !== gripping) { gripping = !!player.rail; if (!api.manual) audio.play(gripping ? 'grab' : 'release'); }
    audio.update(dt, R.camera, { eva, suited: spacewalk.walk.suited && !spacewalk.bare || !!story.cross?.masked, breath: breathing(), sunVisible: clock.out.sunVisible });
    if (!story.active && zoneAt(R.camera.position)?.id === 'cupola') audio.music('earth');
    if (!eva) audio.setAmbientPressure(zoneAt(R.camera.position)?.id === 'crewlock' ? sys.airlock / 101.3 : story.gap?.pressure ?? story.cross?.pressure ?? 1);
    // shadows: re-render when the sun has moved or every few frames for floating objects
    const outside = eva || !zoneAt(R.camera.position);
    placeNearShadow(o.sunDir, outside ? 2 * NEAR_HALF : NEAR_HALF);
    // outside in sunlight the exposure is capped, as a photographer would, so white metal keeps its shape
    R.exposure.params.maxExposure = outside ? Math.min(story.walk?.on ? 4.5 : 14, 0.5 / Math.max(o.sunVisible * o.sunColor.g, 0.02)) : story.active ? story.maxExposure : 14;
    if (frame % 4 === 0 || lastSunDir.angleTo(o.sunDir) > 0.001) { R.gl.shadowMap.needsUpdate = true; lastSunDir.copy(o.sunDir); }
    if (R.rays) { R.rays.u.uSunDir.value.copy(o.sunDir); R.rays.u.uSunCol.value.copy(o.sunColor).multiplyScalar(SUN_E * o.sunVisible); const crew = [mei, ines, tomas].find((c) => c?.fig && shown(c.group) && c.fig.bone.chest.getWorldPosition(new THREE.Vector3()).distanceTo(R.camera.position) < 6); R.rays.body([...(body?.root.visible ? body.limbs() : []), ...(crew ? limbsOf(crew.fig, crew === tomas, crewLook.get(crew)) : [])]); loosely.update(dt); }
    if (envDirty) { envDirty = false; captureEnv(); }
    else probes.update(light, eva ? undefined : station.zones.indexOf(zoneAt(R.camera.position)), eva);
    dust.update(R.camera, time, R.composer.renderTarget1.height, !outside);
    R.render(dt, time);
    frame++;
  };
  // adaptive resolution: trade pixels for frame rate using measured GPU time
  const maxScale = R.renderScale;
  let adaptT = 0;
  const adapt = (dt) => {
    adaptT += dt;
    if (!quality.adaptive || adaptT < 1.5) return;
    adaptT = 0;
    const ms = R.timer.supported ? R.timer.samples.slice(-60).sort((a, b) => a - b)[30] : 1000 / fpsAvg;
    if (ms > 15 && R.renderScale > 0.5) R.setRenderScale(Math.max(0.5, R.renderScale - 0.1));
    else if (ms < 9 && R.renderScale < maxScale) R.setRenderScale(Math.min(maxScale, R.renderScale + 0.05));
  };
  const loop = () => {
    requestAnimationFrame(loop);
    if (api.manual) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    fpsAvg += (1 / Math.max(dt, 1e-4) - fpsAvg) * 0.05;
    if (paused) { R.render(0, time); return; }
    adapt(dt); // before drawing: resizing clears the canvas
    step(dt);
    const zone = zoneAt(R.camera.position);
    zoneEl.textContent = story.active ? '' : eva ? 'EVA — outside the station' : zone ? zone.name : '';
    if (showProf) {
      const i = R.info;
      profEl.style.display = 'block';
      profEl.textContent = `${fpsAvg.toFixed(0)} fps | GPU ${R.timer.supported ? R.timer.last.toFixed(2) + ' ms' : 'n/a'} | draws ${i.render.calls} | tris ${(i.render.triangles / 1000).toFixed(0)}k | scale ${R.renderScale.toFixed(2)} | x${clock.timeScale} | lat ${clock.out.subLat.toFixed(1)} lon ${clock.out.subLon.toFixed(1)}`;
    } else profEl.style.display = 'none';
  };

  // everything the story will show is prepared here, behind the loading screen, so that nothing stops the picture later
  const t0 = performance.now(), marks = []; api.loadMarks = marks; const mark = (n) => marks.push([n, Math.round(performance.now() - t0)]);
  loadingText.textContent = 'Preparing the story'; loadingBar.style.width = '90%'; landProps.build(); story.homeward.prepare(); mark('land'); story.walk.warm(); mark('asked');
  { const until = performance.now() + 40000, all = R.gl.info.programs.length; let left; while ((left = R.gl.info.programs.filter((p) => !p.isReady()).length) && performance.now() < until) { loadingBar.style.width = `${90 + Math.round(9 * (1 - left / all))}%`; await new Promise((r) => setTimeout(r, 30)); } mark(`${all} ready`); }
  // first frame then reflection capture
  placeNearShadow(applyOrbit(0).sunDir, NEAR_HALF); // without its shadow the Sun would shine through the hull into every reflection
  R.gl.shadowMap.needsUpdate = true;
  { // drawn once with everything in sight: shapes and pictures reach the graphics card now, and the shadow and occlusion passes get their own programs
    const hidden = [], culled = []; R.scene.traverse((o) => { if (o.isLight || o.parent?.isLight) return; if (!o.visible) { let light = false; o.traverse((q) => { light ||= q.isLight; }); if (!light) { hidden.push(o); o.visible = true; } } if (o.isMesh && o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    R.render(0, 0); mark('all drawn'); for (const o of hidden) o.visible = false; for (const o of culled) o.frustumCulled = true; R.gl.shadowMap.needsUpdate = true; R.render(0, 0); }
  captureEnv(2); mark('reflections'); homeProps.neck.removeFromParent();
  document.getElementById('loading').classList.add('hidden');
  if (quality.capture) document.getElementById('loading').style.display = 'none';
  last = performance.now(); if (!params.has('capture')) audio.early();
  loop();

  // ---- automation / debugging API (used by capture, benchmark and trailer tools)
  Object.assign(api, {
    ready: true, Kit, R, clock, sys, screens, props, exterior, floating, interaction, body, spacewalk, story, audio, player, station, world, earth, sky, built, bake: bake.baked, quality,
    setPose(p, lookAt, fov) {
      player.pos.set(...p); player.vel.set(0, 0, 0);
      R.camera.position.set(...p);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...p), new THREE.Vector3(...lookAt), new THREE.Vector3(0, 1, 0));
      player.quat.setFromRotationMatrix(m); R.camera.quaternion.copy(player.quat);
      if (fov) { R.camera.fov = fov; R.camera.updateProjectionMatrix(); }
      R.camera.updateMatrixWorld();
      body?.settle();
    },
    setTime(t) { clock.setTime(t); envDirty = true; },
    /** Orbit time for a fixed viewpoint: t seconds, optionally offset from the next sunrise/sunset. */
    poseTime({ t = 0, event, offset = 0 }) {
      clock.setTime(t); envDirty = true;
      if (!event) return;
      let n = clock.nextTransition();
      if (n.event !== event) { clock.setTime(t + n.seconds + 20); const m = clock.nextTransition(); n = { seconds: n.seconds + 20 + m.seconds }; }
      clock.setTime(t + n.seconds + offset);
    },
    /** Render n frames with a fixed timestep (deterministic capture). */
    renderFrames(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) step(dt); },
    resetExposure() { if (R.taa) R.taa.reset = true; R.exposure.reset = true; },
    exposureInfo() { return R.exposure.readExposure(R.gl); },
    stats() { const i = R.info.render; return { fps: fpsAvg, gpuMs: R.timer.last, calls: i.calls, triangles: i.triangles, scale: R.renderScale, pixelRatio: R.pixelRatio, w: R.width, h: R.height }; },
    captureEnv, probes,
    /** Draw until every sharp Earth tile in view has arrived. */
    async loadEarth() { for (let i = 0; i < 400 && earth.tiles && !earth.tiles.settled(earth.uniforms.uCamObj.value); i++) { step(0); await new Promise((r) => setTimeout(r, 15)); } },
  });
}

main().catch((e) => { console.error(e); loadingText.textContent = 'Error: ' + e.message; api.error = String(e.stack || e); });
