import './style.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import {
  addToScene, createDirectionalLight, createEngine, createFreeCamera, createHavokWorld,
  createHemisphericLight, createSceneContext, decodeError, disposeEngine, disposePhysics,
  disposeScene, enableStandardVertexColors, onBeforeRender, onPhysicsAfterStep,
  physicsRaycast, registerScene, resizeEngine, setFog, startEngine, stopEngine,
} from '@babylonjs/lite';
import { LiteCharacterController } from '@bjs-cc/litecc';
import { BIOMES, biomeAt, clamp, CONTOUR_INTERVAL, inLakeRegion, LANDSCAPE_BORDER, loadTerrain, LOCATIONS, PLAYABLE_SIZE, sampleHeight, WATER_LEVEL, WORLD_SIZE, type TerrainData } from './terrain';
import { addBlockoutProps, addTerrain, addWater, addWorldBounds } from './world';
import { addCabin, CABIN_FILE } from './cabin';
import { addFence } from './fence';
import { addPier, PIER_FILE } from './pier';
import { createModelEditor } from './model-editor';
import { createParallaxPanel } from './parallax-panel';
import type { TerrainParallaxControl } from './terrain-parallax';
import { StepCameraSmoothing } from './step-camera';
import {CHARACTER_PHYSICS} from './character-physics';
import { doorAimDistance } from './door-interaction';
import { addRoads } from './roads';

const app = document.querySelector<HTMLDivElement>('#app')!;
const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
app.innerHTML = `
  <header class="topbar">
    <a class="brand" href="./" aria-label="Cabin terrain study"><span class="brand-mark">⌂</span><span>CABIN<small>TERRAIN STUDY / 01</small></span></a>
    <div class="world-tag"><span class="status-dot"></span><span id="status">Preparing terrain</span></div>
    <button id="models-toggle" class="explore-button" disabled aria-expanded="false">Models</button>
    <a class="test-page-link" href="./installations.html">Installation test</a>
    <button id="enter" class="explore-button" disabled title="WASD move, mouse look, Shift run, Space jump, C crouch, Esc pause"><span id="enter-label">Loading...</span></button>
  </header>
  <div class="compass"><span id="bearing">SE</span><div class="compass-line"></div><small id="degrees">135°</small></div>
  <div class="crosshair" aria-hidden="true"></div>
  <div id="door-prompt" class="interaction-prompt" role="status" hidden>Press F</div>
  <p id="hint" class="runtime-hint" role="status" hidden></p>
  <aside class="survey panel" id="survey">
    <div class="eyebrow"><span>LOCAL SURVEY</span><button id="map-toggle" aria-label="Collapse map" aria-expanded="true">−</button></div>
    <div id="map-content">
      <div class="map-wrap"><canvas id="map" width="256" height="256" aria-label="Biome map with player position"></canvas><span class="north">N ↑</span><span class="map-scale">50 m ━━━</span></div>
      <div class="map-note"><span>┄ Playable area</span><span>${PLAYABLE_SIZE} × ${PLAYABLE_SIZE} m</span></div>
      <div class="legend">${BIOMES.map(b => `<span><i style="background:${b.hex}"></i>${b.name}</span>`).join('')}</div>
      <div class="locations"><span class="small-label">GO TO</span>${LOCATIONS.map((l, i) => `<button data-location="${i}" disabled>${l.name}<span>↗</span></button>`).join('')}</div>
    </div>
  </aside>
  <footer class="bottom-bar"><span id="zone">WEST JUNCTION</span><span id="position">W 030 · N 012</span><span id="movement">STANDING</span><span class="bottom-help">R · Reset position &nbsp; H · Hide interface</span></footer>
  <div class="edge-message" id="edge-message" hidden>Landscape border · main playable area is in the dashed square</div>
`;

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const enter = el<HTMLButtonElement>('enter');
const events = new AbortController(), options = { signal: events.signal };
const keys = new Set<string>();
let jumpQueued = false, active = false, ready = false, yaw = 2.15, pitch = -0.12;
let dragging = false, lastX = 0, lastY = 0;
let placementMode=false;
let crouchToggled=false;
let closePlacement: (()=>void) | undefined;
let disposeWorld: (() => void) | undefined;

function clearInput() { keys.clear(); jumpQueued = false; dragging = false; }
function pause() {
  active = false; clearInput(); if (ready) el('enter-label').textContent = 'Explore terrain';
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}
async function explore() {
  if (!ready) return;
  closePlacement?.();
  active = true; el('enter-label').textContent = 'Pause'; el('hint').hidden = true;
  try { await canvas.requestPointerLock(); }
  catch { el('hint').textContent = 'Pointer lock unavailable: drag the scene to look. WASD still moves.'; el('hint').hidden = false; }
}
enter.addEventListener('click', () => active ? pause() : void explore(), options);
canvas.addEventListener('click', () => { if (!placementMode&&!active) void explore(); }, options);
canvas.addEventListener('contextmenu',event=>{if(placementMode)event.preventDefault();},options);
el('map-toggle').addEventListener('click', () => {
  const content = el('map-content'), hidden = content.hidden = !content.hidden;
  el('map-toggle').textContent = hidden ? '+' : '−'; el('map-toggle').setAttribute('aria-expanded', String(!hidden));
}, options);
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && active) pause();
}, options);
window.addEventListener('blur', pause, options);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }, options);
window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') { pause();closePlacement?.(); return; }
  if (event.target instanceof Element&&event.target.closest('input, select, textarea')) return;
  if (event.code === 'KeyH' && ready && !event.repeat) { app.classList.toggle('hud-hidden'); return; }
  if (!active&&!placementMode) return;
  if (event.code === 'KeyC') {
    event.preventDefault();
    if (active && !placementMode && !event.repeat) crouchToggled = !crouchToggled;
    return;
  }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ControlLeft', 'ControlRight', 'PageUp', 'PageDown'].includes(event.code)) event.preventDefault();
  if (event.code === 'Space' && !event.repeat) jumpQueued = true;
  keys.add(event.code);
}, options);
window.addEventListener('keyup', event => keys.delete(event.code), options);
canvas.addEventListener('pointerdown', event => {
  if (placementMode ? event.button!==2 : !active || document.pointerLockElement === canvas) return;
  dragging = true; lastX = event.clientX; lastY = event.clientY; canvas.setPointerCapture(event.pointerId);
}, options);
window.addEventListener('pointerup', () => { dragging = false; }, options);
window.addEventListener('mousemove', event => {
  if (!active&&!placementMode) return;
  const locked = document.pointerLockElement === canvas;
  if (!locked && !dragging) return;
  const dx = locked ? event.movementX : event.clientX - lastX, dy = locked ? event.movementY : event.clientY - lastY;
  lastX = event.clientX; lastY = event.clientY;
  yaw += dx * 0.002; pitch = clamp(pitch - dy * 0.002, -1.45, 1.45);
}, options);

function createSurvey(data: TerrainData) {
  const map = el<HTMLCanvasElement>('map'), ctx = map.getContext('2d')!;
  const base = document.createElement('canvas'); base.width = base.height = 256;
  const bctx = base.getContext('2d')!, pixels = bctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const index = Math.round(y / 255 * (data.size - 1)) * data.size + Math.round(x / 255 * (data.size - 1)), height = data.heights[index];
    const worldX = x / 255 * WORLD_SIZE - WORLD_SIZE / 2, worldZ = WORLD_SIZE / 2 - y / 255 * WORLD_SIZE;
    const water = inLakeRegion(worldX, worldZ) && height < WATER_LEVEL;
    const shade = 0.68 + data.normals[index * 3 + 1] * 0.3 + data.normals[index * 3] * 0.15;
    const rgb = water ? BIOMES[5].color : [data.colors[index * 4], data.colors[index * 4 + 1], data.colors[index * 4 + 2]];
    const contour = !water && Math.floor(height / CONTOUR_INTERVAL) !== Math.floor(data.heights[index + 1] / CONTOUR_INTERVAL) ? 0.75 : 1;
    for (let c = 0; c < 3; c++) pixels.data[(y * 256 + x) * 4 + c] = rgb[c] * 255 * shade * contour;
    pixels.data[(y * 256 + x) * 4 + 3] = 255;
  }
  bctx.putImageData(pixels, 0, 0);
  bctx.strokeStyle = 'rgba(244,240,219,.12)'; bctx.lineWidth = 1;
  for (const n of [64, 128, 192]) { bctx.beginPath(); bctx.moveTo(n, 0); bctx.lineTo(n, 256); bctx.moveTo(0, n); bctx.lineTo(256, n); bctx.stroke(); }
  const borderPixels = LANDSCAPE_BORDER / WORLD_SIZE * base.width;
  const playablePixels = PLAYABLE_SIZE / WORLD_SIZE * base.width;
  bctx.setLineDash([5, 4]); bctx.strokeStyle = 'rgba(244,240,219,.7)'; bctx.strokeRect(borderPixels, borderPixels, playablePixels, playablePixels); bctx.setLineDash([]);
  LOCATIONS.forEach((l, i) => {
    const x = (l.x + WORLD_SIZE / 2) / WORLD_SIZE * 256, y = (WORLD_SIZE / 2 - l.z) / WORLD_SIZE * 256;
    bctx.beginPath(); bctx.arc(x, y, 2, 0, Math.PI * 2); bctx.fillStyle = '#ede7ce'; bctx.fill();
    bctx.font = '9px monospace'; bctx.fillText(String(i + 1), x + 4, y - 4);
  });
  return (x: number, z: number) => {
    ctx.drawImage(base, 0, 0); ctx.save();
    ctx.translate((x + WORLD_SIZE / 2) / WORLD_SIZE * 256, (WORLD_SIZE / 2 - z) / WORLD_SIZE * 256); ctx.rotate(yaw);
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5); ctx.closePath();
    ctx.fillStyle = '#fff6d5'; ctx.shadowColor = '#111'; ctx.shadowBlur = 5; ctx.fill(); ctx.restore();
  };
}

async function boot() {
  if (!navigator.gpu) throw new Error('WebGPU is unavailable. Open this project in a WebGPU-enabled browser on localhost.');
  const [engine, data, havok] = await Promise.all([
    createEngine(canvas, { maxDevicePixelRatio: 1.5 }),
    loadTerrain(), HavokPhysics({ locateFile: () => havokWasm }),
  ]);
  const scene = createSceneContext(engine);
  scene.clearColor = { r: 0.69, g: 0.76, b: 0.75, a: 1 };
  setFog(scene, { mode: 3, density: 0.004, start: 65, end: 205, color: [0.69, 0.76, 0.75] });
  enableStandardVertexColors();
  const ambient = createHemisphericLight([0, 1, 0], 0.82);
  ambient.groundColor = [0.29, 0.32, 0.25]; addToScene(scene, ambient);
  const sun = createDirectionalLight([-0.45, -0.8, 0.25], 0.85);
  sun.diffuse = [1, 0.94, 0.80]; addToScene(scene, sun);
  const world = createHavokWorld(scene, havok, { x: 0, y: -CHARACTER_PHYSICS.gravity, z: 0 });
  const terrainMesh=await addTerrain(engine, scene, world, data); addWater(engine, scene);
  await addRoads(engine, scene, data);
  addBlockoutProps(engine, scene, world, data); addWorldBounds(world);
  const cabin = await addCabin(engine, scene, world, data);
  const fence = await addFence(engine, scene, world, data);
  const pier=await addPier(engine, scene, world, data);
  const interactions = [{ kind: 'door', action: cabin.door }, { kind: 'gate', action: fence.gate }];
  let lastInteraction = interactions[0];
  const spawn = LOCATIONS[0];
  const character = new LiteCharacterController(world, { x: spawn.x, y: sampleHeight(data, spawn.x, spawn.z) + 1.05, z: spawn.z },
    { ...CHARACTER_PHYSICS, standingHeight: 1.65, radius: 0.25, walkSpeed: 3, sprintSpeed: 5.5 });
  const stepCamera = new StepCameraSmoothing(character.config.maxStepHeight + character.config.stepSkin + character.config.radius);
  character.events.on('stepped', ({ height }) => stepCamera.correct(height + character.config.stepSkin));
  character.events.on('snappedDown', ({ distance }) => stepCamera.correct(-distance + character.config.stepSkin));
  character.events.on('jumped', () => stepCamera.reset());
  let snapshot = character.snapshot();
  const camera = createFreeCamera({ x: spawn.x, y: snapshot.position.y + 0.65, z: spawn.z }, { x: spawn.x + Math.sin(yaw), y: snapshot.position.y + 0.5, z: spawn.z + Math.cos(yaw) });
  camera.nearPlane = 0.05; camera.farPlane = 350; camera.fov = 1.18; scene.camera = camera;
  const modelEditor = createModelEditor(engine, scene, world, data, camera, pause, enabled=>{
    pause();placementMode=enabled;app.classList.toggle('placement-mode',enabled);
  }, events.signal);
  closePlacement=modelEditor.close;
  modelEditor.registerBuiltin('world-cabin','Cabin',CABIN_FILE,cabin.placement,cabin.refreshCollision);
  modelEditor.registerBuiltin('world-pier','Pier',PIER_FILE,pier.placement,pier.refreshCollision);
  await modelEditor.restore();
  createParallaxPanel((terrainMesh.material as unknown as {terrainParallax:TerrainParallaxControl}).terrainParallax,
    ['forest','grass','rocky','pebbles'],pause,events.signal,'main-terrain-parallax');
  const drawSurvey = createSurvey(data);
  let running = true;
  function interactionTarget() {
    if (!active || !running) return undefined;
    const forward = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
    let nearest: typeof interactions[number] | undefined, nearestDistance = Infinity;
    for (const candidate of interactions) {
      const distance = doorAimDistance(candidate.action.plane(), camera.position, forward);
      if (distance === null || distance >= nearestDistance) continue;
      const hit = physicsRaycast(world, camera.position, { x: camera.position.x + forward.x * distance,
        y: camera.position.y + forward.y * distance, z: camera.position.z + forward.z * distance });
      if (!hit.hasHit || hit.hitDistance >= distance - 0.12) { nearest = candidate; nearestDistance = distance; }
    }
    return nearest;
  }
  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyF' || event.repeat) return;
    const target = interactionTarget();
    if (!target) return;
    event.preventDefault(); target.action.toggle(); lastInteraction = target;
  }, options);
  const respawn = (location = LOCATIONS[0] as typeof LOCATIONS[number]) => {
    clearInput(); const h = sampleHeight(data, location.x, location.z);
    const height = character.stance === 'crouching' ? character.config.crouchingHeight : character.config.standingHeight;
    character.teleport({ x: location.x, y: h + height / 2 + 0.25, z: location.z });
    stepCamera.reset();
    yaw = location.yaw; pitch = -0.12; snapshot = character.snapshot();
  };
  window.addEventListener('keydown', event => { if (event.code === 'KeyR' && ready && !placementMode && !event.repeat
    && !(event.target instanceof Element&&event.target.closest('input, select, textarea'))) respawn(); }, options);
  app.querySelectorAll<HTMLButtonElement>('[data-location]').forEach(button => button.addEventListener('click', () => {
    const l = LOCATIONS[Number(button.dataset.location)]; respawn(l);
  }, options));

  onPhysicsAfterStep(world, dt => {
    if (!running) return;
    cabin.door.update(dt);
    fence.gate.update(dt);
    const forward = active ? Number(keys.has('KeyW')) - Number(keys.has('KeyS')) : 0;
    const strafe = active ? Number(keys.has('KeyD')) - Number(keys.has('KeyA')) : 0;
    const previous=snapshot;stepCamera.beginStep();
    snapshot = character.step(dt, {
      move: { x: Math.sin(yaw) * forward + Math.cos(yaw) * strafe, y: 0, z: Math.cos(yaw) * forward - Math.sin(yaw) * strafe },
      sprint: active && (keys.has('ShiftLeft') || keys.has('ShiftRight')),
      crouch: crouchToggled,
      jumpPressed: active && jumpQueued,
    });
    jumpQueued = false; yaw += snapshot.supportYawDelta;
    stepCamera.finishStep(snapshot.position.y-previous.position.y,snapshot.velocity.y*dt,previous.grounded||snapshot.grounded);
    if (snapshot.position.y < -10 || Math.abs(snapshot.position.x) > WORLD_SIZE / 2 + 3 || Math.abs(snapshot.position.z) > WORLD_SIZE / 2 + 3) respawn();
  });
  let hudTimer = 0, eyeOffset = 0.65;
  onBeforeRender(scene, deltaMs => {
    const dt = Math.min(deltaMs / 1000, 0.1);
    if (active) {
      yaw += (Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))) * dt * 1.5;
      pitch = clamp(pitch + (Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))) * dt, -1.45, 1.45);
    }
    eyeOffset += ((snapshot.stance === 'crouching' ? 0.35 : 0.65) - eyeOffset) * (1 - Math.exp(-18 * dt));
    const playerPosition = snapshot.position;
    if(placementMode) {
      const forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),strafe=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
      const length=Math.max(1,Math.hypot(forward,strafe)),speed=(keys.has('ShiftLeft')?10:5)*dt;
      camera.position.set(camera.position.x+(Math.sin(yaw)*forward+Math.cos(yaw)*strafe)/length*speed,
        camera.position.y+(Number(keys.has('PageUp'))-Number(keys.has('PageDown')))*speed,
        camera.position.z+(Math.cos(yaw)*forward-Math.sin(yaw)*strafe)/length*speed);
    } else camera.position.set(playerPosition.x, playerPosition.y + eyeOffset + stepCamera.update(dt), playerPosition.z);
    const p=placementMode?camera.position:playerPosition;
    camera.target.set(camera.position.x + Math.sin(yaw) * Math.cos(pitch), camera.position.y + Math.sin(pitch), camera.position.z + Math.cos(yaw) * Math.cos(pitch));
    const target = interactionTarget();
    el('door-prompt').hidden = !target;
    el('door-prompt').dataset.state = (target ?? lastInteraction).action.open ? 'open' : 'closed';
    el('door-prompt').dataset.kind = (target ?? lastInteraction).kind;
    document.body.classList.toggle('underwater', inLakeRegion(p.x, p.z) && camera.position.y < WATER_LEVEL);
    hudTimer += deltaMs;
    if (hudTimer < 100) return; hudTimer = 0;
    drawSurvey(p.x, p.z);
    const degrees = ((yaw * 180 / Math.PI) % 360 + 360) % 360;
    el('bearing').textContent = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
    el('degrees').textContent = `${Math.round(degrees).toString().padStart(3, '0')}°`;
    el('zone').textContent = biomeAt(data, p.x, p.z).toUpperCase();
    el('position').textContent = `${p.x >= 0 ? 'E' : 'W'} ${Math.abs(p.x).toFixed(0).padStart(3, '0')} · ${p.z >= 0 ? 'N' : 'S'} ${Math.abs(p.z).toFixed(0).padStart(3, '0')} · ${p.y.toFixed(1)} m`;
    el('movement').textContent = placementMode?'PLACEMENT':snapshot.stance === 'crouching' ? 'CROUCHING' : snapshot.grounded ? (snapshot.horizontalSpeed > 0.2 ? 'WALKING' : 'STANDING') : 'AIRBORNE';
    el('edge-message').hidden = Math.abs(p.x) <= PLAYABLE_SIZE / 2 && Math.abs(p.z) <= PLAYABLE_SIZE / 2;
  });
  window.addEventListener('resize', () => resizeEngine(engine), options);
  disposeWorld = () => {
    if (!running) return;
    running = false; stopEngine(engine);modelEditor.dispose(); character.dispose(); disposePhysics(world); disposeScene(scene); disposeEngine(engine);
  };
  await registerScene(scene);await modelEditor.registerGizmos(); await startEngine(engine);
  ready = true; enter.disabled = false; el('enter-label').textContent = 'Explore terrain';
  el('status').textContent = 'Terrain ready';
  app.querySelectorAll<HTMLButtonElement>('[data-location]').forEach(button => { button.disabled = false; });
  drawSurvey(snapshot.position.x, snapshot.position.z);
}

boot().catch(error => {
  console.error(error); disposeWorld?.(); ready = false;
  el('hint').hidden = false; enter.disabled = true; el('status').textContent = 'Unable to start';
  el('enter-label').textContent = 'WebGPU required';
  el('hint').textContent = `${decodeError(error)}. Use a current Chrome or Edge browser with hardware acceleration enabled.`;
});
if (import.meta.hot) import.meta.hot.dispose(() => { events.abort(); disposeWorld?.(); });
window.addEventListener('pagehide', () => { events.abort(); disposeWorld?.(); }, { once: true, signal: events.signal });
