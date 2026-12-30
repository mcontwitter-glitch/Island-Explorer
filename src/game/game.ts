import { applyTheme } from '../world/themes';
import { STORM, setWeather } from '../core/layers';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { Physics } from '../core/physics';
import { makeNoiseTexture, makeWaterNormals } from '../core/textures';
import { makeLayout, IslandDef, worldHeight, islandHeight, sampleIsland, WORLD_HALF, PropKind } from '../world/islandgen';
import { WorkerPool } from '../world/workers';
import { Terrain, terrainUniforms } from '../world/terrain';
import { Environment } from '../world/env';
import { createOcean, waterUniforms, waterHeight, waterNormal } from '../world/water';
import { Props, propUniforms, makeFall, KINDS, HarvestNode } from '../world/props';
import { makeLavaFlows } from '../world/lava';
import { makeIslandFeatures } from '../world/features';
import { loadAssets, windUniforms, A } from '../world/assets';
import { LilFoot, nameTag } from '../actors/lilfoot';
import { loadSharkGeometry, SharkSchool } from '../actors/sharks';
import { buildStructure, ghostify, StructureModel } from './structures';
import { RES, RES_ORDER, Resource, RECIPES, StructureType } from './content';
import { Input } from './input';
import { HUD, affordable } from './hud';
import { Audio } from './audio';
import roster from '../data/roster.json';
import { Quality, QUALITIES, QUALITY_LABEL, GFX, chooseQuality } from '../core/quality';
import type { Post } from '../core/post';
import { PlanarReflection, LAYER_NO_REFLECT } from '../world/reflection';
import { GroundSystem } from '../world/ground';
import { on } from '../core/layers';
import { addScan, SCANS } from './structures';
import { Storm, makeStormSky } from '../world/storm';
/** how high a boat's origin rides above the water surface (hull keel is ~0.8 m below the gunwale) */
const BOAT_DRAFT = 0.4;

const SAVE_KEY = 'multisea-islands-save-v1';
type Mode = 'ground' | 'swim' | 'boat' | 'dead';
interface Placed { type: StructureType; x: number; y: number; z: number; rot: number; model: StructureModel; colliders: RAPIER.Collider[] }
interface Boat { placed: Placed; pos: THREE.Vector3; yaw: number; speed: number; pitch: number; roll: number }
interface NPC { foot: LilFoot; def: IslandDef; home: THREE.Vector3; target: THREE.Vector3; wait: number; tag: THREE.Sprite; yaw: number }

const CAP_HALF = 0.42, CAP_R = 0.36, FEET = CAP_HALF + CAP_R;

export class Game {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  physics = new Physics();
  defs: IslandDef[] = makeLayout();
  pool!: WorkerPool;
  terrain!: Terrain;
  ground: GroundSystem | null = null;
  props!: Props;
  env!: Environment;
  ocean!: THREE.Mesh;
  sharks!: SharkSchool;
  input: Input;
  hud: HUD;
  audio = new Audio();
  player!: LilFoot;
  body!: RAPIER.RigidBody;
  collider!: RAPIER.Collider;
  cc!: RAPIER.KinematicCharacterController;
  vel = new THREE.Vector3();
  mode: Mode = 'ground';
  grounded = false;
  hp = 100; o2 = 1; lastHurt = -99;
  inv = Object.fromEntries(RES_ORDER.map(r => [r, 0])) as Record<Resource, number>;
  camYaw = 0.6; camPitch = 0.32; camDist = 6.5;
  facing = 0;
  t = 0;
  placed: Placed[] = [];
  boats: Boat[] = [];
  boat: Boat | null = null;
  npcs: NPC[] = [];
  spawn = new THREE.Vector3();
  harvestT = 0; harvestNode: HarvestNode | null = null;
  building = false; buildSel = 0; buildRot = 0; ghost: THREE.Group | null = null; ghostSet: ((v: boolean) => void) | null = null; ghostType: StructureType | null = null; ghostValid = false; ghostPose = { x: 0, y: 0, z: 0, rot: 0 };
  currentIsland = -1;
  weather!: THREE.Points;
  weatherKind = '';
  stats = { harvested: 0, built: 0, bites: 0 };
  base = import.meta.env.BASE_URL;
  private saveT = 0;
  private bigmap = false;
  post: Post | null = null;
  reflection: PlanarReflection | null = null;
  private camLook = new THREE.Vector3();
  private camLookInit = false;
  private cameraLastTarget = new THREE.Vector3();
  constructor(public renderer: THREE.WebGLRenderer, public quality: Quality, canvas: HTMLCanvasElement) {
    this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.2, 14000);
    this.camera.layers.enable(LAYER_NO_REFLECT);
    this.input = new Input(canvas);
    this.hud = new HUD(this.defs, this.base);
  }

  get mobile() { return this.quality === 'low'; }
  onResize() { this.reflection?.setSize(this.renderer.domElement.width, this.renderer.domElement.height); }
  /** planar sea reflection pass (High / Ultra) */
  renderReflections() {
    if (!this.reflection) return;
    const ok = !this.env.underwater && this.reflection.render(this.renderer, this.scene, this.camera, [this.ocean, this.sharks.group, this.env.shafts, this.env.snow, this.weather, ...(this.storm?.noReflect ?? [])], 0);
    waterUniforms.uHasRefl.value = ok ? 1 : 0;
    if (ok) waterUniforms.uReflMat.value.copy(this.reflection.matrix);
  }
  groundAt = (x: number, z: number) => worldHeight(this.defs, x, z);

  async init(progress: (f: number, s: string) => void) {
    progress(0.02, 'Loading photoreal assets…');
    await Promise.all([this.physics.init(), loadAssets(this.base, this.renderer, f => progress(0.02 + f * 0.5, 'Loading photoreal assets…'))]);
    terrainUniforms.uNoise.value = waterUniforms.uNoise.value = makeNoiseTexture(256);
    waterUniforms.uNormalMap.value = makeWaterNormals(256);
    this.pool = new WorkerPool(Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)));
    if (on(3)) A.sky = makeStormSky(); // layer 3: storm sky feeds the background, IBL and sea reflections
    this.env = new Environment(this.scene, this.renderer, this.mobile ? 1024 : 2048);
    this.ocean = createOcean(GFX.t);
    if (GFX.t >= 1) { this.reflection = new PlanarReflection(GFX.t >= 2 ? 0.5 : 0.33); waterUniforms.uRefl.value = this.reflection.rt.texture; }
    this.scene.add(this.ocean);
    progress(0.53, 'Raising the islands…');
    this.terrain = new Terrain(this.defs, this.pool, this.physics, this.mobile);
    // close-up ground (procedural surfaces, parallax relief, footprints) around the player; ?ground=0 turns it off
    if (new URLSearchParams(location.search).get('ground') !== '0') {
      this.ground = new GroundSystem(this.renderer, { tier: GFX.t });
      for (const rt of this.terrain.islands) this.ground.patch(rt.mat, rt.def.biome);
    }
    const sharkLoad = loadSharkGeometry(this.base);
    this.props = new Props(this.physics, this.mobile);
    const scatterJobs = this.defs.map(d => this.pool.run({ job: 'scatter', idx: d.idx }, 1).then((r: any) => {
      this.props.build(d, r.props);
      if (r.fall) this.scene.add(makeFall(d, r.fall, (x, z) => islandHeight(d, x, z)));
    }));
    await this.terrain.init((f, s) => progress(0.53 + f * 0.25, s));
    this.scene.add(this.terrain.group);
    waterUniforms.uHeightTex.value = this.terrain.heightTex;
    waterUniforms.uWorldHalf.value = WORLD_HALF;
    progress(0.8, 'Growing forests and reefs…');
    await Promise.all(scatterJobs);
    this.scene.add(this.props.group);
    progress(0.88, 'Releasing the sharks…');
    await sharkLoad;
    this.sharks = new SharkSchool(this.defs, this.mobile);
    this.scene.add(this.sharks.group);
    progress(0.93, 'Waking the Lil Foots…');
    this.setupPlayer();
    this.setupNPCs();
    { const avoid = [{ x: this.spawn.x, z: this.spawn.z }, ...this.npcs.map(n => ({ x: n.home.x, z: n.home.z }))]; for (const d of this.defs) { const lv = makeLavaFlows(d, avoid, this.mobile); if (lv) this.scene.add(lv); const ft = makeIslandFeatures(d, avoid, this.mobile); if (ft) this.scene.add(ft); } }
    this.prepareStartingView();
    this.setupWeather();
    this.storm = new Storm(this.scene, this.groundAt, new Set(this.terrain.islands.map(r => r.mat)));
    this.storm.addCampfire(this.campfire);
    this.hud.buildWorldMap(this.terrain.heightTex);
    this.load();
    this.physics.world.step();
    this.hud.setInv(this.inv); this.hud.setHP(this.hp);
    this.wireButtons();
    progress(1, 'Ready');
  }

  // ---------------------------------------------------------------- setup
  private findSite(d: IslandDef, towardX: number, towardZ: number, hMin = 1.2, hMax = 5, inland = 8): THREE.Vector3 {
    const dir = new THREE.Vector2(towardX - d.cx, towardZ - d.cz).normalize();
    let best: THREE.Vector3 | null = null, bestScore = -1e9;
    for (let k = 0; k < 140; k++) {
      const a = Math.atan2(dir.y, dir.x) + (k % 2 ? 1 : -1) * Math.floor(k / 2) * 0.08;
      // march inward from the coast
      for (let r = d.bound; r > 4; r -= 1.5) {
        const x = d.cx + Math.cos(a) * r, z = d.cz + Math.sin(a) * r;
        const h = islandHeight(d, x, z);
        if (h > hMin) {
          const x2 = d.cx + Math.cos(a) * (r - inland), z2 = d.cz + Math.sin(a) * (r - inland);
          const h2 = islandHeight(d, x2, z2);
          let slope = 0;
          for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) slope = Math.max(slope, Math.abs(islandHeight(d, x2 + ox, z2 + oz) - h2));
          const score = -slope * 3 - Math.abs(k) * 0.02 - (h2 > hMax ? (h2 - hMax) : 0);
          if (h2 > hMin && score > bestScore) { bestScore = score; best = new THREE.Vector3(x2, h2, z2); }
          break;
        }
      }
      if (best && bestScore > -1.2 && k > 10) break;
    }
    return best || new THREE.Vector3(d.cx, islandHeight(d, d.cx, d.cz), d.cz);
  }

  private setupPlayer() {
    const home = this.defs[0], nb = this.defs[1];
    this.spawn.copy(this.findSite(home, nb.cx, nb.cz, 1.0, 4, 6));
    const R = this.physics.R;
    this.body = this.physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.spawn.x, this.spawn.y + FEET + 0.3, this.spawn.z));
    this.collider = this.physics.world.createCollider(R.ColliderDesc.capsule(CAP_HALF, CAP_R), this.body);
    this.cc = this.physics.world.createCharacterController(0.03);
    this.cc.enableAutostep(0.5, 0.25, false);
    this.cc.enableSnapToGround(0.5);
    this.cc.setMaxSlopeClimbAngle(56 * Math.PI / 180); // was 52: a little more forgiving on rough hillsides
    this.cc.setMinSlopeSlideAngle(66 * Math.PI / 180);
    this.cc.setApplyImpulsesToDynamicBodies(false);
    this.player = new LilFoot(roster.player.traits, GFX.t, true);
    this.player.root.traverse(o => { (o as THREE.Mesh).castShadow = true; });
    this.scene.add(this.player.root);
    this.facing = Math.atan2(nb.cx - home.cx, nb.cz - home.cz);
    this.camYaw = this.facing + Math.PI;
  }

  private setupNPCs() {
    for (const d of this.defs) {
      const toward = this.defs[(d.idx + 1) % this.defs.length];
      const site = this.findSite(d, d.idx === 0 ? this.spawn.x + 40 : toward.cx, d.idx === 0 ? this.spawn.z + 40 : toward.cz, 1.4, 9, 12);
      if (d.idx === 0) { site.copy(this.findSite(d, d.cx + Math.cos(this.facing + 1.2) * 500, d.cz + Math.sin(this.facing + 1.2) * 500, 1.4, 9, 12)); }
      // the resident's own cabin
      const rot = Math.atan2(d.cx - site.x, d.cz - site.z) + Math.PI;
      const hut = this.placeStructure('home', site.x, site.y + 0.05, site.z, rot, false);
      if (d.idx === 0) this.homeCabin = hut;
      const front = new THREE.Vector3(Math.sin(rot) * 4.5, 0, Math.cos(rot) * 4.5).add(site);
      front.y = this.groundAt(front.x, front.z);
      const foot = new LilFoot(d.resident.traits, GFX.t);
      foot.root.position.copy(front);
      const tag = nameTag('Lil Foot #' + d.resident.id, d.resident.traits['Fur type'] + ' · ' + d.name);
      tag.position.set(0, 2.15, 0); foot.root.add(tag);
      this.scene.add(foot.root);
      this.npcs.push({ foot, def: d, home: front.clone(), target: front.clone(), wait: 2, tag, yaw: rot });
      void hut;
    }
  }

  private homeCabin: Placed | null = null;
  private startingCamYaw = 0;
  private prepareStartingView() {
    const cabin = this.homeCabin as Placed | null;
    const base = this.camYaw;
    // Keep the usual view toward the next island unless the resident's cabin blocks it.
    const cabinBlocks = (yaw: number) => {
      if (!cabin) return false;
      for (const offset of [-0.65, -0.32, 0, 0.32, 0.65]) {
        for (let d = 1; d <= 9; d += 0.5) {
          const side = offset * d;
          const x = this.spawn.x + Math.sin(yaw) * d + Math.cos(yaw) * side;
          const z = this.spawn.z + Math.cos(yaw) * d - Math.sin(yaw) * side;
          const dx = x - cabin.x, dz = z - cabin.z;
          const lx = dx * Math.cos(cabin.rot) - dz * Math.sin(cabin.rot);
          const lz = dx * Math.sin(cabin.rot) + dz * Math.cos(cabin.rot);
          if (Math.abs(lx) < 3.3 && Math.abs(lz) < 3.1) return true;
        }
      }
      return false;
    };
    // Prefer the default direction, avoiding cabins and placing the camera over dry ground.
    let best = base, bestScore = Infinity;
    for (let i = 0; i < 16; i++) {
      const delta = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 8;
      const yaw = base + delta;
      const x = this.spawn.x + Math.sin(yaw) * 6.2, z = this.spawn.z + Math.cos(yaw) * 6.2;
      let score = Math.abs(delta) * 0.7 + (cabinBlocks(yaw) ? 100 : 0);
      if (this.groundAt(x, z) < 0.2) score += 1;
      for (const n of this.props.islands[0]?.nodes ?? []) {
        if (KINDS[n.kind].under || !KINDS[n.kind].collide) continue;
        const rx = n.pos.x - this.spawn.x, rz = n.pos.z - this.spawn.z;
        const along = rx * Math.sin(yaw) + rz * Math.cos(yaw);
        const side = Math.abs(rx * Math.cos(yaw) - rz * Math.sin(yaw));
        if (along > -1 && along < 9 && side < 3.5) score += 0.12;
      }
      if (score < bestScore) { bestScore = score; best = yaw; }
    }
    this.camYaw = best;
    this.startingCamYaw = best;
    this.facing = best - Math.PI;
    this.props.clearStartingView(this.spawn, best, cabin);
    this.placeCampfire();
  }

  /** layer 1: a scanned stone fire pit beside the starting beach (layer 5 lights it); visual only, no collider */
  campfire: THREE.Group | null = null;
  campSpot: THREE.Vector3 | null = null;
  storm: Storm | null = null;
  private placeCampfire() {
    const fx = -Math.sin(this.startingCamYaw), fz = -Math.cos(this.startingCamYaw); // the way Lil Foot faces at the start
    const sx = Math.cos(this.startingCamYaw), sz = -Math.sin(this.startingCamYaw);
    let pos: THREE.Vector3 | null = null, best = 1e9;
    // the most level dry spot a few metres from Lil Foot, preferring the side he faces, clear of the cabin and the path to it
    for (let r = 2.6; r <= 6.2; r += 0.9) for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, f = Math.cos(a) * r, s = Math.sin(a) * r;
      const x = this.spawn.x + fx * f + sx * s, z = this.spawn.z + fz * f + sz * s, h = this.groundAt(x, z);
      if (h < 0.35) continue;
      if (this.homeCabin && Math.hypot(x - this.homeCabin.x, z - this.homeCabin.z) < 4.2) continue;
      const sl = Math.abs(this.groundAt(x + 0.8, z) - this.groundAt(x - 0.8, z)) + Math.abs(this.groundAt(x, z + 0.8) - this.groundAt(x, z - 0.8));
      const score = sl + r * 0.08 - f * 0.05;
      if (score < best) { best = score; pos = new THREE.Vector3(x, h, z); }
    }
    if (!pos) return;
    this.campSpot = pos; // also known at ?L=0 so before/after shots share the camera
    if (!on(1)) return;
    const g = new THREE.Group(); g.name = 'campfire'; g.position.copy(pos);
    addScan(g, 'stone_fire_pit', 1.3, 0, -0.08, 0, 0.3, true);
    addScan(g, 'dry_branches_medium_01', 0.75, 0, 0.02, 0, 1.2, true);
    addScan(g, 'tree_stump_01', 0.75, 1.35, -0.1, 0.5, 2.0, true);
    this.campfire = g; this.scene.add(g);
  }

  private setupWeather() {
    const n = 700, p = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) p[i] = (Math.random() - 0.5) * 60;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.weather = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.18, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.85 }));
    this.weather.frustumCulled = false; this.weather.visible = false;
    this.scene.add(this.weather);
  }

  private wireButtons() {
    const snd = document.getElementById('btnsound')!;
    snd.addEventListener('click', async (e) => { e.stopPropagation(); const on = await this.audio.toggle(); snd.textContent = on ? '🔊' : '🔇'; });
    document.getElementById('btnhelp')!.addEventListener('click', (e) => { e.stopPropagation(); const h = document.getElementById('help')!; h.hidden = !h.hidden; });
    const q = document.getElementById('btnquality')!;
    q.textContent = 'GFX: ' + QUALITY_LABEL[this.quality];
    const touchQ = document.body.classList.contains('touch') || matchMedia('(pointer: coarse)').matches;
    const cycle: Quality[] = touchQ ? ['low', 'high'] : QUALITIES; // phones never cycle into Ultra
    q.title = touchQ ? 'Graphics quality (Low / High) — tap to switch' : 'Graphics quality (Low / High / Ultra) — click to switch';
    q.addEventListener('click', (e) => { e.stopPropagation(); const nx = cycle[(Math.max(0, cycle.indexOf(this.quality)) + 1) % cycle.length]; this.save(); chooseQuality(nx); });

    { const wb = document.getElementById('btnweather'); if (wb) { wb.textContent = STORM ? '⛈️' : '☀️'; wb.title = STORM ? 'Weather: storm (tap for clear skies)' : 'Weather: clear (tap for a storm)'; wb.addEventListener('click', (e) => { e.stopPropagation(); this.save(); setWeather(!STORM); }); } }
  }

  // ---------------------------------------------------------------- structures
  placeStructure(type: StructureType, x: number, y: number, z: number, rot: number, record = true): Placed {
    const model = buildStructure(type);
    model.group.position.set(x, y, z); model.group.rotation.y = rot;
    this.scene.add(model.group);
    const colliders: RAPIER.Collider[] = [];
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const cs of model.colliders) {
      const wx = x + cs.x * c + cs.z * s, wz = z - cs.x * s + cs.z * c;
      colliders.push(this.physics.fixedBox(wx, y + cs.y, wz, cs.hx, cs.hy, cs.hz, rot + (cs.ry || 0), cs.rx || 0));
    }
    const p: Placed = { type, x, y, z, rot, model, colliders };
    if (record) this.placed.push(p);
    if (type === 'boat') model.group.position.y = BOAT_DRAFT; // parked boats float at the same draft as a ridden one (was sunk to the gunwale)
    if (type === 'boat') this.boats.push({ placed: p, pos: new THREE.Vector3(x, BOAT_DRAFT, z), yaw: rot, speed: 0, pitch: 0, roll: 0 });
    return p;
  }

  private ghostFor(type: StructureType) {
    if (this.ghost) this.scene.remove(this.ghost);
    const m = buildStructure(type);
    this.ghost = m.group; this.ghostSet = ghostify(m.group); this.ghostType = type;
    this.scene.add(this.ghost);
  }

  private evalPlacement(type: StructureType): { ok: boolean; why: string; x: number; y: number; z: number; rot: number } {
    const p = this.pos();
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    const dist = { home: 6, dock: 1.8, treehouse: 7, boat: 5, lamp: 2.2 }[type];
    let x = Math.round((p.x + fx * dist) * 2) / 2, z = Math.round((p.z + fz * dist) * 2) / 2;
    const face = Math.atan2(fx, fz);
    let rot = Math.round(face / (Math.PI / 4)) * (Math.PI / 4) + this.buildRot;
    const g = (ox: number, oz: number) => this.groundAt(x + ox, z + oz);
    const fp = { home: 3, dock: 1, treehouse: 4, boat: 2.5, lamp: 0.6 }[type];
    for (const pl of this.placed) if (Math.hypot(pl.x - x, pl.z - z) < pl.model.footprint + fp - (type === 'dock' || pl.type === 'dock' ? 1.5 : 0)) return { ok: false, why: 'Too close to another structure', x, y: p.y, z, rot };
    if (type === 'dock') {
      rot = face + this.buildRot;
      const h0 = g(0, 0), dx = Math.sin(rot), dz = Math.cos(rot);
      const hEnd = this.groundAt(x + dx * 11, z + dz * 11);
      const y = Math.max(h0 + 0.3, 1.5);
      if (h0 < -0.6 || h0 > 3.2) return { ok: false, why: 'Start the dock on the beach', x, y, z, rot };
      if (hEnd > -1.0) return { ok: false, why: 'Face open water (deeper at the end)', x, y, z, rot };
      return { ok: true, why: 'Dock', x, y, z, rot };
    }
    if (type === 'boat') {
      const hc = g(0, 0), hb = g(Math.sin(rot) * 2.5, Math.cos(rot) * 2.5), hs = g(-Math.sin(rot) * 2.5, -Math.cos(rot) * 2.5);
      if (Math.max(hc, hb, hs) > -0.9) return { ok: false, why: 'Boats go in water at least 1m deep', x, y: 0, z, rot };
      return { ok: true, why: 'Boat', x, y: 0, z, rot };
    }
    const tol = { home: 1.0, treehouse: 1.6, lamp: 0.8 }[type as 'home'] ?? 1;
    // land structures: check the aimed spot, then snap to the nearest valid spot within a few metres
    // (a treehouse's 4 m footprint aimed from the beach used to straddle the waterline -> "Needs dry land")
    const check = (cx: number, cz: number) => {
      for (const pl of this.placed) if (Math.hypot(pl.x - cx, pl.z - cz) < pl.model.footprint + fp) return { ok: false, why: 'Too close to another structure', y: p.y };
      const samples = [[0, 0], [fp, 0], [-fp, 0], [0, fp], [0, -fp], [fp * 0.7, fp * 0.7], [-fp * 0.7, -fp * 0.7], [fp * 0.7, -fp * 0.7], [-fp * 0.7, fp * 0.7]].map(([a, b]) => this.groundAt(cx + a, cz + b));
      const mn = Math.min(...samples), mx = Math.max(...samples);
      if (mn < 0.35) return { ok: false, why: 'Needs dry land', y: mn };
      if (mx - mn > tol) return { ok: false, why: 'Ground too steep here', y: mn };
      return { ok: true, why: '', y: type === 'treehouse' ? mn : type === 'lamp' ? samples[0] : (mn + mx) / 2 + 0.05 };
    };
    let best = check(x, z), bx = x, bz = z;
    if (!best.ok && best.why !== 'Too close to another structure') {
      search: for (let r = 1.5; r <= 9; r += 1.5) for (let k = 0; k < 12; k++) {
        const a = face + k / 12 * Math.PI * 2, cx = Math.round((x + Math.sin(a) * r) * 2) / 2, cz = Math.round((z + Math.cos(a) * r) * 2) / 2;
        if (Math.hypot(cx - p.x, cz - p.z) < fp + 0.8) continue; // never on top of the player
        const c = check(cx, cz);
        if (c.ok) { best = c; bx = cx; bz = cz; break search; }
      }
    }
    return { ok: best.ok, why: best.why, x: bx, y: best.y, z: bz, rot: best.ok && type === 'home' ? rot + Math.PI : rot };
  }

  // ---------------------------------------------------------------- per-frame
  pos() { const t = this.body.translation(); return new THREE.Vector3(t.x, t.y - FEET, t.z); }
  setPos(x: number, y: number, z: number) { this.body.setTranslation({ x, y: y + FEET, z }, true); this.body.setNextKinematicTranslation({ x, y: y + FEET, z }); this.vel.set(0, 0, 0); }

  update(dt: number) {
    dt = Math.max(0, Math.min(dt, (window as any).__dtMax || 1 / 20));
    this.t += dt;
    const t = this.t, inp = this.input;
    waterUniforms.uTime.value = t; terrainUniforms.uTime.value = t; propUniforms.uTime.value = t; windUniforms.uTime.value = t;
    // camera look
    const lookK = inp.touch ? 0.006 : 0.0028;
    this.camYaw -= inp.lookDX * lookK; this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.lookDY * lookK, -0.6, 1.25);
    this.camDist = THREE.MathUtils.clamp(this.camDist + inp.zoom * 0.8, 2.5, this.mode === 'boat' ? 22 : 16);

    if (inp.take('help')) { const h = document.getElementById('help')!; h.hidden = !h.hidden; }
    if (inp.take('map')) { this.bigmap = !this.bigmap; document.getElementById('bigmap')!.hidden = !this.bigmap; }
    if (inp.take('sound')) this.audio.toggle();
    if (inp.take('build')) this.toggleBuild(!this.building);
    if (this.building && inp.take('cancel')) this.toggleBuild(false);

    let p = this.pos();
    // safety net: never let the player end up inside the terrain
    if (this.mode !== 'boat' && this.mode !== 'dead') {
      const gnd = this.groundAt(p.x, p.z);
      if (gnd - p.y > 0.6) { this.setPos(p.x, gnd + 0.15, p.z); this.physics.world.step(); p = this.pos(); if (this.mode === 'swim' && gnd > waterHeight(p.x, p.z, t) - 0.8) this.mode = 'ground'; }
    }
    const surf = waterHeight(p.x, p.z, t);
    for (const b of this.boats) if (b !== this.boat) this.floatBoat(b, dt);
    if (this.mode === 'boat') this.updateBoat(dt, inp);
    else if (this.mode !== 'dead') this.updateMove(dt, inp, p, surf);
    if (this.mode !== 'boat') this.physics.world.step();

    const pp = this.pos();
    // player model
    if (this.mode !== 'boat') {
      this.player.root.position.copy(pp);
      if (this.mode === 'swim') this.player.root.position.y += 0.0;
      this.player.root.rotation.set(0, this.facing, 0);
    }
    this.player.update(dt);

    this.updateInteract(dt, inp, pp);
    if (this.building) this.updateBuild(inp);
    this.updateNPCs(dt, pp);
    // health / oxygen
    if (this.mode === 'swim') {
      const head = pp.y + 1.25;
      if (head < waterHeight(pp.x, pp.z, t) - 0.1) this.o2 -= dt / 28; else this.o2 = Math.min(1, this.o2 + dt / 3);
      if (this.o2 <= 0) { this.o2 = 0; this.damage(dt * 12, 'You ran out of air'); }
    } else this.o2 = Math.min(1, this.o2 + dt / 2);
    this.hud.setO2(this.o2, this.mode === 'swim' && this.o2 < 0.999);
    if (t - this.lastHurt > 5 && this.hp < 100 && this.mode !== 'dead') { this.hp = Math.min(100, this.hp + dt * 4); this.hud.setHP(this.hp); }

    // sharks
    const inWater = this.mode === 'swim';
    this.sharks.update(dt, t, {
      player: pp.clone().setY(pp.y + 0.6), playerInWater: inWater, playerSafe: this.mode === 'boat' || this.mode === 'dead',
      groundAt: this.groundAt, surfaceAt: (x, z) => waterHeight(x, z, t),
      onBite: (dmg, name) => { this.stats.bites++; this.damage(dmg, 'Bitten by a ' + name + '!'); this.audio.bite(); },
    }, this.camera.position);
    const near = this.sharks.nearestDistance(pp);
    this.hud.danger(inWater && !!near.shark && near.d < 30 && near.shark.state === 'chase');

    if (this.camFollow) {
      const sh = this.camFollow.s, c = this.camFollow;
      const out = new THREE.Vector3(sh.pos.x - sh.home.cx, 0, sh.pos.z - sh.home.cz).normalize();
      const side = new THREE.Vector3(-out.z, 0, out.x);
      this.camera.position.copy(sh.pos).addScaledVector(out, c.d).addScaledVector(side, c.side).setY(sh.pos.y + c.h);
      this.camera.lookAt(sh.pos.x - out.x * 6, sh.pos.y - 0.6, sh.pos.z - out.z * 6);
    } else if (this.camOverride) { this.camera.position.copy(this.camOverride.p); this.camera.lookAt(this.camOverride.l); }
    else this.updateCamera(dt, pp);
    const camSurf = waterHeight(this.camera.position.x, this.camera.position.z, t);
    this.env.update(this.camera, pp, camSurf, t);
    this.storm?.update(dt, t, this.camera, pp, this.env.underwater, this.env, this.scene, SCANS);
    if (!STORM) applyTheme(this.env, this.post, this.scene, this.defs, this.camera.position, this.env.underwater);
    this.audio.underwater(this.env.underwater);
    if (this.post) {
      this.post.setUnderwater(this.env.underwater);
      if (this.camFollow) this.post.focus.copy(this.camFollow.s.pos);
      else if (this.camOverride) this.post.focus.copy(this.camOverride.l);
      else this.post.focus.copy(pp).setY(pp.y + 1);
      this.post.update(this.camera.position);
    }
    waterUniforms.uCamXZ.value.set(this.camera.position.x, this.camera.position.z);
    this.terrain.update(this.camera.position, t);
    if (this.ground) { const gp = this.pos(); this.ground.update(dt, { pos: gp, facing: this.facing, walking: this.mode === 'ground' && Math.hypot(this.vel.x, this.vel.z) > 0.5, grounded: this.grounded, speed: Math.hypot(this.vel.x, this.vel.z), groundAt: this.groundAt, scene: this.scene }); }
    this.props.update(this.camera.position, t, this.env.underwater);
    this.updateWeather(dt, pp);
    this.updateIslandCard(pp);

    // HUD
    const heading = Math.atan2(-Math.sin(this.camYaw), Math.cos(this.camYaw));
    this.hud.compass(heading, pp.x, pp.z);
    if (Math.floor(t * 10) % 2 === 0) {
      const extras: { x: number; z: number; c: string; r?: number }[] = [];
      for (const b of this.boats) extras.push({ x: b.pos.x, z: b.pos.z, c: '#ffffff', r: 3 });
      for (const s of this.sharks.sharks) if (s.pos.distanceTo(pp) < 300) extras.push({ x: s.pos.x, z: s.pos.z, c: s.state === 'chase' ? '#ff2a3a' : '#ff8a8a', r: 2.5 });
      for (const n of this.npcs) extras.push({ x: n.foot.root.position.x, z: n.foot.root.position.z, c: '#ffd23a', r: 2.5 });
      this.hud.drawMinimap(pp.x, pp.z, heading, extras);
      if (this.bigmap) this.hud.drawBigMap(pp.x, pp.z, heading);
    }
    this.saveT += dt;
    if (this.saveT > 12) { this.saveT = 0; this.save(); }
    inp.endFrame();
  }

  private updateMove(dt: number, inp: Input, p: THREE.Vector3, surf: number) {
    const ax = inp.axis();
    const fwd = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    const move = right.multiplyScalar(ax.x).add(fwd.multiplyScalar(-ax.y));
    const moving = move.lengthSq() > 0.01;
    const harvesting = this.harvestT > 0;
    if (moving && !harvesting) {
      const want = Math.atan2(move.x, move.z);
      let d = want - this.facing; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      this.facing += d * Math.min(1, dt * 12);
    }
    const desired = new THREE.Vector3();
    if (this.mode === 'ground') {
      const speed = harvesting ? 0 : inp.sprint ? 8.2 : 4.6;
      this.vel.x += (move.x * speed - this.vel.x) * Math.min(1, dt * 12);
      this.vel.z += (move.z * speed - this.vel.z) * Math.min(1, dt * 12);
      this.vel.y = Math.max(this.vel.y - 24 * dt, -40);
      if (this.grounded && inp.take('jump')) { this.vel.y = 8.2; this.grounded = false; }
      desired.copy(this.vel).multiplyScalar(dt);
      this.cc.computeColliderMovement(this.collider, desired);
      const mv = this.cc.computedMovement();
      this.grounded = this.cc.computedGrounded();
      if (this.grounded && this.vel.y < 0) this.vel.y = -2;
      const tr = this.body.translation();
      this.body.setNextKinematicTranslation({ x: tr.x + mv.x, y: tr.y + mv.y, z: tr.z + mv.z });
      const feet = tr.y + mv.y - FEET;
      const depth = surf - feet;
      if ((depth > 1.15 && !this.grounded) || depth > 1.35) { this.mode = 'swim'; this.vel.y *= 0.2; this.toastOnce('swim', '🌊 Swimming — watch out for sharks! Hold Space to climb out at docks/cliffs.'); }
      const sp = Math.hypot(this.vel.x, this.vel.z);
      this.player.setAnim(harvesting ? 'harvest' : !this.grounded && Math.abs(this.vel.y) > 3 ? 'jump' : sp > 6 ? 'run' : sp > 0.5 ? 'walk' : 'idle');
      if (feet < -60) this.respawn('You fell into the abyss');
    } else if (this.mode === 'swim') {
      const speed = inp.sprint ? 5.2 : 3.3;
      this.vel.x += (move.x * speed - this.vel.x) * Math.min(1, dt * 4);
      this.vel.z += (move.z * speed - this.vel.z) * Math.min(1, dt * 4);
      const tr = this.body.translation();
      const feet = tr.y - FEET;
      const rest = surf - 1.15;
      if (inp.down) this.vel.y += (-3.2 - this.vel.y) * Math.min(1, dt * 4);
      else if (inp.up && feet < rest - 0.3) this.vel.y += (3.2 - this.vel.y) * Math.min(1, dt * 4);
      else this.vel.y += ((rest - feet) * 2.5 - this.vel.y) * Math.min(1, dt * 3);
      desired.copy(this.vel).multiplyScalar(dt);
      this.cc.computeColliderMovement(this.collider, desired);
      const mv = this.cc.computedMovement();
      this.body.setNextKinematicTranslation({ x: tr.x + mv.x, y: tr.y + mv.y, z: tr.z + mv.z });
      const nf = feet + mv.y;
      const g = this.physics.groundAt(tr.x + mv.x, tr.z + mv.z, nf + 1.2, this.collider);
      if (g !== null && nf - g < 0.35 && surf - g < 1.05) { this.mode = 'ground'; this.vel.y = 0; }
      // climb out onto docks / rocks / boats
      if (inp.take('jump')) this.tryClimbOut(tr.x, tr.z, surf);
      const sp = Math.hypot(this.vel.x, this.vel.z);
      this.player.setAnim(sp > 0.6 || inp.down ? 'swim' : 'tread');
    }
  }

  private tryClimbOut(x: number, z: number, surf: number) {
    for (const r of [0.9, 1.5, 2.1]) {
      const cx = x + Math.sin(this.facing) * r, cz = z + Math.cos(this.facing) * r;
      const g = this.physics.groundAt(cx, cz, surf + 3.5, this.collider);
      if (g !== null && g > surf - 0.4 && g < surf + 3.0) { this.setPos(cx, g + 0.05, cz); this.mode = 'ground'; return true; }
    }
    // boats
    for (const b of this.boats) if (b.pos.distanceTo(new THREE.Vector3(x, b.pos.y, z)) < 3.6) { this.board(b); return true; }
    return false;
  }

  private board(b: Boat) {
    this.boat = b; this.mode = 'boat'; this.player.setAnim('sit');
    this.toastOnce('boat', '⛵ Aboard! W/S throttle · A/D steer · E to get off. Sharks can\'t reach you here.');
  }

  private updateBoat(dt: number, inp: Input) {
    const b = this.boat!;
    const ax = inp.axis();
    const max = inp.sprint ? 26 : 17;
    const thr = -ax.y;
    b.speed += ((thr > 0 ? thr * max : thr * 5) - b.speed) * Math.min(1, dt * (Math.abs(thr) > 0.1 ? 0.6 : 0.35));
    b.yaw -= ax.x * dt * (0.5 + Math.min(1, Math.abs(b.speed) / 8)) * 0.9 * (b.speed < -0.2 ? -1 : 1);
    const dir = new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
    const next = b.pos.clone().addScaledVector(dir, b.speed * dt);
    const bow = next.clone().addScaledVector(dir, 2.4 * Math.sign(b.speed || 1));
    if (this.groundAt(bow.x, bow.z) > -0.45) { b.speed *= -0.25; this.toastOnce('beach', 'Beached! Steer back to deeper water or press E to step ashore.'); }
    else b.pos.copy(next);
    const t = this.t;
    const hc = waterHeight(b.pos.x, b.pos.z, t);
    const hb = waterHeight(b.pos.x + dir.x * 2, b.pos.z + dir.z * 2, t), hs = waterHeight(b.pos.x - dir.x * 2, b.pos.z - dir.z * 2, t);
    const hp = waterHeight(b.pos.x + dir.z * 0.9, b.pos.z - dir.x * 0.9, t), hsb = waterHeight(b.pos.x - dir.z * 0.9, b.pos.z + dir.x * 0.9, t);
    b.pos.y += (hc + BOAT_DRAFT - b.pos.y) * Math.min(1, dt * 6);
    b.pitch += (Math.atan2(hb - hs, 4) - b.pitch) * Math.min(1, dt * 4);
    b.roll += (Math.atan2(hp - hsb, 1.8) + ax.x * b.speed * 0.006 - b.roll) * Math.min(1, dt * 4);
    const g = b.placed.model.group;
    g.position.copy(b.pos); g.rotation.set(-b.pitch, b.yaw, b.roll, 'YXZ');
    // seat the player
    const seat = new THREE.Vector3(0, -0.12, -0.9).applyEuler(g.rotation).add(b.pos);
    this.player.root.position.copy(seat); this.player.root.rotation.set(-b.pitch, b.yaw, b.roll, 'YXZ');
    this.facing = b.yaw;
    this.body.setTranslation({ x: seat.x, y: seat.y + FEET + 1.5, z: seat.z }, true);
    this.player.setAnim('sit');
    // sail swell
    const sail = g.getObjectByName('sail'); if (sail) sail.scale.x = 1 + Math.min(1, Math.abs(b.speed) / 15) * 2.2;
    // camera follows the heading gently when moving
    if (Math.abs(b.speed) > 2 && !inp.lookDX) { let d = (b.yaw + Math.PI) - this.camYaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.camYaw += d * Math.min(1, dt * 0.8); }
    if (inp.take('act')) this.disembark();
  }

  private floatBoat(b: Boat, dt: number) {
    const t = this.t, dir = new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
    b.speed *= Math.max(0, 1 - dt * 0.8);
    if (Math.abs(b.speed) > 0.05) { const n = b.pos.clone().addScaledVector(dir, b.speed * dt); if (this.groundAt(n.x + dir.x * 2.4, n.z + dir.z * 2.4) < -0.45) b.pos.copy(n); else b.speed = 0; }
    const hc = waterHeight(b.pos.x, b.pos.z, t);
    const hb = waterHeight(b.pos.x + dir.x * 2, b.pos.z + dir.z * 2, t), hs = waterHeight(b.pos.x - dir.x * 2, b.pos.z - dir.z * 2, t);
    const hp = waterHeight(b.pos.x + dir.z * 0.9, b.pos.z - dir.x * 0.9, t), hsb = waterHeight(b.pos.x - dir.z * 0.9, b.pos.z + dir.x * 0.9, t);
    b.pos.y += (hc + BOAT_DRAFT - b.pos.y) * Math.min(1, dt * 6);
    b.pitch += (Math.atan2(hb - hs, 4) - b.pitch) * Math.min(1, dt * 4);
    b.roll += (Math.atan2(hp - hsb, 1.8) - b.roll) * Math.min(1, dt * 4);
    const g = b.placed.model.group;
    g.position.copy(b.pos); g.rotation.set(-b.pitch, b.yaw, b.roll, 'YXZ');
    const sail = g.getObjectByName('sail'); if (sail) sail.scale.x = 1;
  }

  private disembark() {
    const b = this.boat!;
    let best: { x: number; y: number; z: number } | null = null, bd = 1e9;
    for (let r = 2; r <= 9; r += 1) for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, x = b.pos.x + Math.cos(a) * r, z = b.pos.z + Math.sin(a) * r;
      const g = this.physics.groundAt(x, z, 8, this.collider);
      if (g !== null && g > 0.25 && g < 6 && r < bd) { bd = r; best = { x, y: g, z }; }
    }
    this.boat = null;
    b.speed = 0;
    if (best) { this.setPos(best.x, best.y + 0.1, best.z); this.mode = 'ground'; }
    else { const s = new THREE.Vector3(Math.cos(b.yaw), 0, -Math.sin(b.yaw)).multiplyScalar(1.8).add(b.pos); this.setPos(s.x, b.pos.y - 1.1, s.z); this.mode = 'swim'; }
    this.player.root.rotation.set(0, this.facing, 0);
  }

  private updateInteract(dt: number, inp: Input, p: THREE.Vector3) {
    if (this.mode === 'boat' || this.mode === 'dead' || this.building) { this.hud.prompt(this.mode === 'boat' ? '<kbd>E</kbd>Get off the boat' : null); this.hud.progress(null); this.harvestT = 0; return; }
    // boats nearby
    let nearBoat: Boat | null = null;
    for (const b of this.boats) if (b.pos.distanceTo(p) < 4.2) nearBoat = b;
    const node = this.props.nearest(p, this.mode === 'swim' ? 3.2 : 2.4);
    const okNode = node && (this.mode === 'ground' || node.kind === 'kelp' || node.kind === 'seagrass') ? node : null;
    let npc: NPC | null = null;
    for (const n of this.npcs) if (n.foot.root.position.distanceTo(p) < 2.6) npc = n;
    if (nearBoat && (!okNode || nearBoat.pos.distanceTo(p) < 2.5)) {
      this.hud.prompt('<kbd>E</kbd>Board boat ⛵');
      if (inp.take('act')) this.board(nearBoat);
      this.harvestT = 0; this.hud.progress(null);
      return;
    }
    if (npc && !this.harvestT) {
      this.hud.prompt(`<kbd>E</kbd>Talk to Lil Foot #${npc.def.resident.id}`);
      if (inp.take('act')) this.talk(npc);
      return;
    }
    if (okNode) {
      const K = KINDS[okNode.kind].harvest!;
      const give = Object.entries(K.give).map(([r, n]) => `+${n} ${RES[r as Resource].icon}`).join(' ');
      this.hud.prompt(`<kbd>E</kbd>${K.verb} ${K.label} (${give})`);
      if (inp.actHeld) {
        if (this.harvestNode !== okNode) { this.harvestNode = okNode; this.harvestT = 0; }
        this.harvestT += dt;
        this.facing = Math.atan2(okNode.pos.x - p.x, okNode.pos.z - p.z);
        this.hud.progress(Math.min(1, this.harvestT / K.time));
        if (this.harvestT >= K.time) {
          for (const [r, n] of Object.entries(K.give)) this.inv[r as Resource] += n as number;
          this.props.harvest(okNode, this.t);
          this.stats.harvested++;
          this.hud.setInv(this.inv, Object.keys(K.give)[0] as Resource);
          this.hud.toast(give + ' from ' + K.label);
          this.audio.pluck(['C5', 'E5', 'G5', 'A5'][this.stats.harvested % 4]);
          this.harvestT = 0; this.harvestNode = null;
        }
      } else { this.harvestT = 0; this.hud.progress(null); }
      return;
    }
    this.harvestT = 0; this.hud.progress(null);
    this.hud.prompt(null);
  }

  private talk(n: NPC) {
    const lines: Record<string, string> = {
      Mountain: 'Pines for wood, rocks for stone, and crystals up on the ridges.',
      Frozen: 'Mine the ice spikes — and bundle up!',
      Desert: 'Palms and cactus give fiber. Shells wash up on the beach.',
      Slime: 'Slime trees and slime pods — the goo seals boat hulls nicely.',
      Lava: 'Obsidian shards everywhere. Mind the lava!',
      Diamond: 'Prism trees drop crystals. Everything sparkles here.',
    };
    n.foot.setAnim('wave'); n.wait = 3;
    n.yaw = Math.atan2(this.pos().x - n.foot.root.position.x, this.pos().z - n.foot.root.position.z);
    this.hud.toast(`🦶 <b>Lil Foot #${n.def.resident.id}</b>: "Welcome to ${n.def.name}! ${lines[n.def.biome]}"`);
  }

  private toggleBuild(on: boolean) {
    if (on && this.mode !== 'ground' && this.mode !== 'swim') { this.hud.toast('Get off the boat to build'); return; }
    this.building = on;
    if (!on && this.ghost) { this.scene.remove(this.ghost); this.ghost = null; this.ghostType = null; }
    this.hud.buildMenu(on, this.buildSel, this.inv, (i) => { this.buildSel = i; this.hud.buildMenu(true, i, this.inv, () => {}); this.refreshBuildMenu(); });
    if (on) this.refreshBuildMenu();
  }
  private refreshBuildMenu() { this.hud.buildMenu(true, this.buildSel, this.inv, (i) => { this.buildSel = i; this.refreshBuildMenu(); }); }

  private updateBuild(inp: Input) {
    for (let i = 0; i < 5; i++) if (inp.take(('n' + (i + 1)) as any)) { this.buildSel = i; this.refreshBuildMenu(); }
    if (inp.take('rotate')) this.buildRot += Math.PI / 4;
    const r = RECIPES[this.buildSel];
    if (this.ghostType !== r.type) this.ghostFor(r.type);
    const e = this.evalPlacement(r.type);
    const can = affordable(r, this.inv);
    this.ghostValid = e.ok && can;
    this.ghostPose = { x: e.x, y: e.y, z: e.z, rot: e.rot };
    this.ghost!.position.set(e.x, r.type === 'boat' ? waterHeight(e.x, e.z, this.t) + BOAT_DRAFT : e.y, e.z);
    this.ghost!.rotation.set(0, e.rot, 0);
    this.ghostSet!(this.ghostValid);
    const costTxt = Object.entries(r.cost).map(([k, v]) => `${RES[k as Resource].icon}${this.inv[k as Resource]}/${v}`).join(' ');
    this.hud.buildHint(`<b>${r.icon} ${r.name}</b> · ${costTxt} · ${!can ? '<span style="color:#ff8a8a">Need more resources</span>' : e.ok ? '<span style="color:#9cf02a">Click / F / ✋ to place</span>' : '<span style="color:#ff8a8a">' + e.why + '</span>'} · <kbd>R</kbd> rotate`);
    const place = inp.take('place') || (this.input.touch && inp.take('act')) || inp.take('act');
    if (place && this.ghostValid) this.commitBuild(r.type, e);
  }

  commitBuild(type: StructureType, e: { x: number; y: number; z: number; rot: number }) {
    const r = RECIPES.find(q => q.type === type)!;
    for (const [k, v] of Object.entries(r.cost)) this.inv[k as Resource] -= v as number;
    this.placeStructure(type, e.x, type === 'boat' ? 0 : e.y, e.z, e.rot);
    this.stats.built++;
    this.hud.setInv(this.inv); this.refreshBuildMenu();
    this.hud.toast(`${r.icon} Built a ${r.name}!`);
    this.audio.pluck('G4');
    this.save();
  }

  private updateNPCs(dt: number, pp: THREE.Vector3) {
    for (const n of this.npcs) {
      const d = n.foot.root.position.distanceTo(pp);
      const vis = d < 260;
      n.foot.root.visible = vis; n.tag.visible = d < 30;
      if (!vis) continue;
      n.wait -= dt;
      const pos = n.foot.root.position;
      if (n.wait > 0) {
        if (n.foot.anim !== 'wave') n.foot.setAnim('idle');
        if (d < 6 && n.foot.anim !== 'wave') n.yaw = Math.atan2(pp.x - pos.x, pp.z - pos.z);
      } else {
        const to = n.target.clone().sub(pos); to.y = 0;
        if (to.length() < 0.5) {
          n.wait = 2 + Math.random() * 5;
          for (let k = 0; k < 6; k++) {
            const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 10;
            const x = n.home.x + Math.cos(a) * r, z = n.home.z + Math.sin(a) * r;
            const h = this.groundAt(x, z);
            if (h > 0.4 && Math.abs(h - n.home.y) < 3) { n.target.set(x, h, z); break; }
          }
          if (d < 8) n.foot.setAnim('wave');
        } else {
          to.normalize();
          pos.addScaledVector(to, 1.5 * dt);
          n.yaw = Math.atan2(to.x, to.z);
          n.foot.setAnim('walk');
        }
      }
      pos.y = this.groundAt(pos.x, pos.z);
      let dy = n.yaw - n.foot.root.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      n.foot.root.rotation.y += dy * Math.min(1, dt * 6);
      n.foot.update(dt);
      n.foot.setDetail(n.foot.root.position.distanceTo(this.camera.position));
    }
  }

  private updateCamera(dt: number, pp: THREE.Vector3) {
    const target = (this.mode === 'boat' ? this.player.root.position.clone().add(new THREE.Vector3(0, 1.8, 0)) : pp.clone().add(new THREE.Vector3(0, this.mode === 'swim' ? 0.9 : 1.45, 0)));
    const dist = this.mode === 'boat' ? Math.max(this.camDist, 9) : this.camDist;
    const off = new THREE.Vector3(Math.sin(this.camYaw) * Math.cos(this.camPitch), Math.sin(this.camPitch), Math.cos(this.camYaw) * Math.cos(this.camPitch)).multiplyScalar(dist);
    const cam = target.clone().add(off);
    const g = this.groundAt(cam.x, cam.z);
    if (cam.y < g + 0.6) cam.y = g + 0.6;
    const ws = waterHeight(cam.x, cam.z, this.t);
    const headUnder = this.mode === 'swim' && target.y < ws - 0.2;
    if (!headUnder && cam.y < ws + 0.45) cam.y = ws + 0.45;
    if (headUnder && cam.y > ws - 0.35) cam.y = ws - 0.35;
    // smooth, slightly lagging third-person camera; place it immediately at startup or after a long teleport
    if (!this.camLookInit || this.cameraLastTarget.distanceTo(target) > 25) {
      this.camera.position.copy(cam);
      this.camLook.copy(target);
      this.camLookInit = true;
    } else {
      this.camera.position.lerp(cam, Math.min(1, dt * 7.5));
      this.camLook.lerp(target, Math.min(1, dt * 11));
    }
    this.cameraLastTarget.copy(target);
    this.camera.lookAt(this.camLook);
  }

  private updateWeather(dt: number, pp: THREE.Vector3) {
    const d = this.currentIsland >= 0 ? this.defs[this.currentIsland] : null;
    const kind = d && !this.env.underwater ? d.weather : '';
    if (kind !== this.weatherKind) {
      this.weatherKind = kind;
      const m = this.weather.material as THREE.PointsMaterial;
      const cfg: Record<string, [number, number, THREE.Blending]> = { Snow: [0xffffff, 0.22, THREE.NormalBlending], Embers: [0xff7a2a, 0.16, THREE.AdditiveBlending], Sparkles: [0xfff2a0, 0.045, THREE.AdditiveBlending], Bubbles: [0xc8ffe8, 0.2, THREE.NormalBlending], Meteor: [0xffe0a0, 0.12, THREE.AdditiveBlending] };
      const c = cfg[kind];
      this.weather.visible = !!c;
      if (c) { m.color.set(c[0]); m.size = c[1]; m.blending = c[2]; m.needsUpdate = true; }
    }
    if (!this.weather.visible) return;
    const arr = this.weather.geometry.attributes.position.array as Float32Array;
    const vy = kind === 'Snow' ? -1.4 : kind === 'Embers' ? 1.2 : kind === 'Bubbles' ? 0.8 : 0.1;
    this.weather.position.set(pp.x, pp.y, pp.z);
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += vy * dt * (0.6 + (i % 7) * 0.1);
      arr[i] += Math.sin(this.t * 0.8 + i) * dt * 0.4;
      if (arr[i + 1] < -10) arr[i + 1] += 40; if (arr[i + 1] > 30) arr[i + 1] -= 40;
    }
    (this.weather.material as THREE.PointsMaterial).opacity = kind === 'Sparkles' ? 0.22 + 0.2 * Math.sin(this.t * 6) : kind === 'Meteor' ? 0.5 + 0.5 * Math.sin(this.t * 6) : 0.85;
    this.weather.geometry.attributes.position.needsUpdate = true;
  }

  private updateIslandCard(pp: THREE.Vector3) {
    let cur = -1;
    for (const d of this.defs) if (Math.hypot(pp.x - d.cx, pp.z - d.cz) < d.bound) { cur = d.idx; break; }
    if (cur !== this.currentIsland) {
      this.currentIsland = cur;
      if (cur >= 0) { this.hud.card(this.defs[cur]); this.hud.where(this.defs[cur].name + ' · ' + this.defs[cur].biome); }
      else this.hud.where('Open ocean');
    }
  }

  damage(n: number, why: string) {
    if (this.mode === 'dead') return;
    this.hp -= n; this.lastHurt = this.t;
    this.hud.setHP(this.hp); this.hud.hit();
    if (n > 2) this.hud.toast('🩸 ' + why);
    if (this.hp <= 0) this.respawn(why);
  }
  respawn(why: string) {
    this.hud.toast(`💫 ${why} — you washed up on ${this.defs[0].name}`);
    this.mode = 'ground'; this.boat = null; this.hp = 100; this.o2 = 1;
    this.setPos(this.spawn.x, this.spawn.y + 0.5, this.spawn.z);
    this.hud.setHP(this.hp);
  }
  private toasted = new Set<string>();
  toastOnce(k: string, msg: string) { if (this.toasted.has(k)) return; this.toasted.add(k); this.hud.toast(msg); }

  // ---------------------------------------------------------------- save / load
  save() {
    try {
      const pp = this.pos();
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 1, inv: this.inv, hp: this.hp,
        pos: this.mode === 'ground' ? [pp.x, pp.y, pp.z] : null,
        placed: this.placed.map(p => { const b = this.boats.find(q => q.placed === p); return { type: p.type, x: b ? b.pos.x : p.x, y: p.y, z: b ? b.pos.z : p.z, rot: b ? b.yaw : p.rot }; }),
        stats: this.stats, cam: [this.camYaw, this.camPitch],
      }));
    } catch { /* storage full or disabled */ }
  }
  private load() {
    let s: any = null;
    try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { s = null; }
    if (!s) { this.setPos(this.spawn.x, this.spawn.y + 0.3, this.spawn.z); setTimeout(() => this.hud.toast('🦶 You are Lil Foot #' + roster.player.id + ' — gather resources and build on your island! (H for help)'), 600); return; }
    Object.assign(this.inv, s.inv || {});
    this.hp = s.hp || 100;
    for (const p of s.placed || []) this.placeStructure(p.type, p.x, p.y, p.z, p.rot);
    if (s.stats) Object.assign(this.stats, s.stats);
    if (s.cam) { this.camYaw = s.cam[0]; this.camPitch = s.cam[1]; }
    if (s.pos) this.setPos(s.pos[0], s.pos[1] + 0.3, s.pos[2]); else this.setPos(this.spawn.x, this.spawn.y + 0.3, this.spawn.z);
    // A returning player who is still at the starting point gets the cleared opening view.
    if (!s.pos || Math.hypot(s.pos[0] - this.spawn.x, s.pos[2] - this.spawn.z) < 3) {
      this.camYaw = this.startingCamYaw;
      this.camPitch = 0.32;
    }
    setTimeout(() => this.hud.toast('💾 Welcome back! Progress restored.'), 600);
  }
  resetSave() { localStorage.removeItem(SAVE_KEY); }

  // ---------------------------------------------------------------- test hooks (used by the automated playtest)
  camOverride: { p: THREE.Vector3; l: THREE.Vector3 } | null = null;
  camFollow: { s: import('../actors/sharks').Shark; d: number; side: number; h: number } | null = null;
  debug = {
    followShark: (name: string | null, d = 11, side = 4, h = 1.2) => { const sh = name ? this.sharks.sharks.find(q => q.name === name) : null; this.camFollow = sh ? { s: sh, d, side, h } : null; },
    freeCam: (p: number[] | null, l?: number[]) => { this.camOverride = p ? { p: new THREE.Vector3(...p), l: new THREE.Vector3(...l!) } : null; },
    teleport: (x: number, y: number, z: number) => { this.boat = null; this.mode = 'ground'; this.setPos(x, y, z); },
    give: (n = 50) => { for (const r of RES_ORDER) this.inv[r] += n; this.hud.setInv(this.inv); },
    state: () => { const p = this.pos(); return { mode: this.mode, hp: this.hp, inv: { ...this.inv }, pos: [p.x, p.y, p.z], placed: this.placed.length, boats: this.boats.map(b => [b.pos.x, b.pos.z, b.speed]), stats: this.stats, underwater: this.env.underwater, island: this.currentIsland }; },
    nearestNode: (kind?: PropKind) => {
      const p = this.pos(); let best: HarvestNode | null = null, bd = 1e9;
      for (const ip of this.props.islands) if (ip) for (const n of ip.nodes) { if (n.respawnAt || (kind && n.kind !== kind)) continue; if (n.pos.y < 0.5 && n.kind !== 'kelp') continue; const d = n.pos.distanceTo(p); if (d < bd) { bd = d; best = n; } }
      return best ? { kind: best.kind, pos: [best.pos.x, best.pos.y, best.pos.z] } : null;
    },
    sharkNear: () => { const n = this.sharks.nearestDistance(this.pos()); return n.shark ? { d: n.d, state: n.shark.state, name: n.shark.name, pos: [n.shark.pos.x, n.shark.pos.y, n.shark.pos.z] } : null; },
    sharks: () => this.sharks.sharks.map(s => ({ name: s.name, island: s.home.idx, pos: [s.pos.x, s.pos.y, s.pos.z], state: s.state })),
    cam: (yaw: number, pitch: number, dist: number) => { this.camYaw = yaw; this.camPitch = pitch; this.camDist = dist; },
    defs: () => this.defs.map(d => ({ idx: d.idx, name: d.name, biome: d.biome, cx: d.cx, cz: d.cz, R: d.R, bound: d.bound })),
    ground: (x: number, z: number) => this.groundAt(x, z),
    evalPlacement: (type: StructureType) => this.evalPlacement(type),
    setFacing: (yaw: number) => { this.camYaw = yaw; this.facing = yaw + Math.PI; },
    boardNearest: () => { const p = this.pos(); const b = this.boats.slice().sort((a, c) => a.pos.distanceTo(p) - c.pos.distanceTo(p))[0]; if (b) this.board(b); return !!b; },
    info: () => ({ calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles, geos: this.renderer.info.memory.geometries }),
  };
}
