import * as THREE from 'three';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { SnowFall, mercator, type Projector } from './snowFall';
import type { PropKind, PropModels } from './propModels';
import { LANDMARKS, LANDMARK_MIN_ZOOM } from './landmarks';
import { seeded } from './random';
import { detectDeviceTier } from '../utils/deviceTier';

export const SCENE_MIN_ZOOM = 12.3;
const DECOR_MIN_LEVEL = 12;
const DECOR_MAX_LEVEL = 17;
const DECOR_CELL_PX = 220;
const DECOR_CHANCE = 0.55;
const LANDMARK_CLEAR_PX = 110;
const LANDMARK_CLEAR_LEVEL = 15.5;
const STOP_GIFT_MIN_ZOOM = 14.6;
const MAX_STOP_GIFTS = 60;
const STOPS_LAYER_ID = 'stops-circles';
const TILT = 0.32;
const IDLE_FRAME_MS = 1000 / 30;
const SHRINK_SECONDS = 0.2;
const APPEAR_ZOOM = 0.5;
const SHADOW_Z = -5500;
const OUTLINE_PX = 2.2;
const MODEL_RADIUS = Math.SQRT1_2 * 1.03;
const IDLE_BURST_MS = 250;

type Pick = { kind: PropKind; px: number; dx?: number; dy?: number };

const SCENES: Array<{ weight: number; pieces: (random: () => number) => Pick[] }> = [
  { weight: 3, pieces: random => [{ kind: random() < 0.5 ? 'treeA' : 'treeB', px: 52 + random() * 10 }] },
  { weight: 1.6, pieces: () => [{ kind: 'treeDecorated', px: 57 }, { kind: 'presentA', px: 20, dx: 21, dy: 3 }, { kind: 'presentRound', px: 17, dx: -20, dy: 4 }] },
  { weight: 2, pieces: random => [{ kind: random() < 0.5 ? 'snowman' : 'snowmanHat', px: 44 }] },
  { weight: 1.6, pieces: () => [{ kind: 'reindeer', px: 44 }] },
  { weight: 1.2, pieces: () => [{ kind: 'sled', px: 29 }, { kind: 'presentLong', px: 17, dx: 4, dy: -8 }] },
  { weight: 1.2, pieces: () => [{ kind: 'candyCane', px: 39 }] },
  { weight: 1, pieces: () => [{ kind: 'gingerbread', px: 36 }] },
  { weight: 1, pieces: () => [{ kind: 'train', px: 31 }] },
  { weight: 0.8, pieces: () => [{ kind: 'lantern', px: 34 }] },
];

const GIFTS: PropKind[] = ['presentA', 'presentRound', 'presentB', 'presentLong'];

const OUTLINE_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const OUTLINE_FRAGMENT = `
uniform sampler2D uMask;
uniform vec2 uTexel;
uniform float uRadius;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float center = texture2D(uMask, vUv).a;
  if (center > 0.5) discard;
  float edge = 0.0;
  for (int index = 0; index < 16; index++) {
    float angle = float(index) * 0.3926991;
    vec2 offset = vec2(cos(angle), sin(angle)) * uRadius * uTexel;
    edge = max(edge, texture2D(uMask, vUv + offset).a);
    edge = max(edge, texture2D(uMask, vUv + offset * 0.5).a);
  }
  if (edge < 0.01) discard;
  gl_FragColor = vec4(uColor, edge);
}
`;

type Item = {
  holder: THREE.Group;
  turn: THREE.Group;
  shadow: THREE.Mesh;
  mx: number;
  my: number;
  dx: number;
  dy: number;
  px: number;
  height: number;
  footprint: number;
  facing: number;
  phase: number;
  dying: number;
  appear: number;
  fixed: boolean;
};

type Rect = [left: number, top: number, right: number, bottom: number];

// overlapping rectangles are joined so no pixel gets outlined twice
function joinRects(rects: Rect[]): Rect[] {
  const joined: Rect[] = [];
  for (const rect of rects) {
    let current = rect;
    for (let index = 0; index < joined.length; index += 1) {
      const other = joined[index];
      if (current[0] >= other[2] || other[0] >= current[2] || current[1] >= other[3] || other[1] >= current[3]) continue;
      current = [
        Math.min(current[0], other[0]),
        Math.min(current[1], other[1]),
        Math.max(current[2], other[2]),
        Math.max(current[3], other[3]),
      ];
      joined.splice(index, 1);
      index = -1;
    }
    joined.push(current);
  }
  return joined;
}

function hash(a: number, b: number, c: number): number {
  let value = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b, 0xc2b2ae35) ^ Math.imul(c + 0x27d4, 0x27d4eb2f);
  value ^= value >>> 15;
  value = Math.imul(value, 0x2c1b3c6d);
  value ^= value >>> 12;
  return value >>> 0;
}

function textHash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  return value >>> 0;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function shadowTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(20,28,40,0.55)');
    gradient.addColorStop(0.55, 'rgba(20,28,40,0.3)');
    gradient.addColorStop(1, 'rgba(20,28,40,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class MapChristmasScene {
  private readonly map: MapLibreMap;
  private readonly props: PropModels;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(0, 1, 0, -1, -6000, 6000);
  private readonly snow: SnowFall | null;
  private readonly animated: boolean;
  private readonly items = new Map<string, Item[]>();
  private readonly clock = new THREE.Timer();
  private readonly shadowGeometry = new THREE.PlaneGeometry(1, 1);
  private readonly shadowMaterial: THREE.MeshBasicMaterial;
  private readonly maskMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private readonly maskTarget: THREE.WebGLRenderTarget | null;
  private readonly outlineScene = new THREE.Scene();
  private readonly outlineMaterial: THREE.ShaderMaterial | null;
  private readonly outlineGeometry = new THREE.BufferGeometry();
  private readonly pixelRatio: number;
  private frame = 0;
  private idleTimer = 0;
  private lastIdle = -Infinity;
  private lastFrame = 0;
  private elapsed = 0;
  private stopped = false;
  private width = 0;
  private height = 0;

  constructor(map: MapLibreMap, props: PropModels, dark: boolean, animated: boolean) {
    this.map = map;
    this.props = props;
    this.animated = animated;
    const lowEnd = detectDeviceTier() === 'low';
    this.pixelRatio = Math.min(window.devicePixelRatio, lowEnd ? 1.5 : 2);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.scene.matrixWorldAutoUpdate = false;
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', transition: 'opacity 300ms' });
    map.getCanvas().after(canvas);

    this.scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x5a6274 : 0xdde4ee, 2.6));
    const sun = new THREE.DirectionalLight(0xfff2e0, 2.3);
    sun.position.set(-0.5, 1.2, 1.4);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xdfe9ff, 1.1);
    rim.position.set(0.8, 0.6, -1);
    this.scene.add(rim);

    this.shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });

    if (lowEnd) {
      this.maskTarget = null;
      this.outlineMaterial = null;
    } else {
      this.maskTarget = new THREE.WebGLRenderTarget(1, 1);
      this.outlineMaterial = new THREE.ShaderMaterial({
        vertexShader: OUTLINE_VERTEX,
        fragmentShader: OUTLINE_FRAGMENT,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uMask: { value: this.maskTarget.texture },
          uTexel: { value: new THREE.Vector2(1, 1) },
          uRadius: { value: OUTLINE_PX * this.pixelRatio },
          uColor: { value: new THREE.Color(0xffffff) },
        },
      });
      const patches = new THREE.Mesh(this.outlineGeometry, this.outlineMaterial);
      patches.frustumCulled = false;
      this.outlineScene.add(patches);
    }

    this.snow = animated ? new SnowFall(map, dark, lowEnd) : null;
    if (this.snow) this.scene.add(this.snow.points);
  }

  start() {
    this.map.on('render', this.onMapRender);
    this.map.on('idle', this.onIdle);
    this.map.on('resize', this.resize);
    this.resize();
    this.populate();
    this.loop();
  }

  stop() {
    this.stopped = true;
    window.cancelAnimationFrame(this.frame);
    window.clearTimeout(this.idleTimer);
    this.map.off('render', this.onMapRender);
    this.map.off('idle', this.onIdle);
    this.map.off('resize', this.resize);
    this.snow?.dispose();
    this.shadowGeometry.dispose();
    this.shadowMaterial.map?.dispose();
    this.shadowMaterial.dispose();
    this.maskMaterial.dispose();
    this.maskTarget?.dispose();
    this.outlineMaterial?.dispose();
    this.outlineGeometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private resize = () => {
    const container = this.map.getContainer();
    this.width = container.clientWidth;
    this.height = container.clientHeight;
    this.renderer.setSize(this.width, this.height);
    this.camera.right = this.width;
    this.camera.bottom = -this.height;
    this.camera.updateProjectionMatrix();
    this.snow?.resize(this.width, this.height);
    if (this.maskTarget && this.outlineMaterial) {
      const pixelWidth = Math.max(1, Math.round(this.width * this.pixelRatio));
      const pixelHeight = Math.max(1, Math.round(this.height * this.pixelRatio));
      this.maskTarget.setSize(pixelWidth, pixelHeight);
      (this.outlineMaterial.uniforms.uTexel.value as THREE.Vector2).set(1 / pixelWidth, 1 / pixelHeight);
    }
  };

  // dragging a sheet makes the map go idle on every frame: wait for the last one
  private onIdle = () => {
    const now = performance.now();
    const burst = now - this.lastIdle < IDLE_BURST_MS;
    this.lastIdle = now;
    window.clearTimeout(this.idleTimer);
    if (burst) this.idleTimer = window.setTimeout(this.populate, IDLE_BURST_MS);
    else this.populate();
  };

  private populate = () => {
    if (this.stopped || this.map.isMoving()) return;
    const zoom = this.map.getZoom();
    if (zoom < SCENE_MIN_ZOOM) {
      this.dropAll();
      return;
    }
    this.snow?.refreshMask(this.width, this.height);
    this.placeLandmarks(zoom);
    this.placeDecor(zoom);
    this.placeStopGifts(zoom);
    this.forgetFar();
  };

  private spawn(kind: PropKind, mx: number, my: number, px: number, dx: number, dy: number, facing: number, phase: number, appear: number, fixed = false): Item | null {
    const model = this.props[kind];
    if (!model) return null;
    const holder = new THREE.Group();
    const tilt = new THREE.Group();
    tilt.rotation.x = TILT;
    holder.add(tilt);
    const turn = new THREE.Group();
    tilt.add(turn);
    turn.add(model.scene.clone());
    holder.visible = false;
    this.scene.add(holder);
    const shadow = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
    shadow.visible = false;
    this.scene.add(shadow);
    return {
      holder,
      turn,
      shadow,
      mx,
      my,
      dx,
      dy,
      px,
      height: model.height,
      footprint: model.footprint,
      facing,
      phase,
      dying: -1,
      appear,
      fixed,
    };
  }

  private removeItem(item: Item) {
    this.scene.remove(item.holder);
    this.scene.remove(item.shadow);
  }

  private onLand(mx: number, my: number): boolean {
    return this.snow ? this.snow.onLand(mx, my) : this.waterFree(mx, my);
  }

  private waterFree(mx: number, my: number): boolean {
    const lng = mx * 360 - 180;
    const lat = (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * my));
    const point = this.map.project([lng, lat]);
    if (point.x < 0 || point.y < 0 || point.x > this.width || point.y > this.height) return false;
    try {
      return !this.map.queryRenderedFeatures([point.x, point.y]).some(feature => feature.sourceLayer === 'water' || feature.sourceLayer === 'waterway');
    } catch {
      return false;
    }
  }

  private placeLandmarks(zoom: number) {
    if (zoom < LANDMARK_MIN_ZOOM - APPEAR_ZOOM) {
      for (const [key, items] of this.items) if (key.startsWith('l')) this.retire(key, items);
      return;
    }
    LANDMARKS.forEach((landmark, index) => {
      const key = `l${index}`;
      if (this.items.has(key)) return;
      const [mx, my] = mercator(landmark.lng, landmark.lat);
      const random = seeded(textHash(landmark.name));
      const items: Item[] = [];
      for (const piece of landmark.pieces) {
        const facing = piece.facing ?? (random() < 0.5 ? -1 : 1) * (0.3 + random() * 0.4);
        const item = this.spawn(piece.kind, mx, my, piece.px, piece.dx ?? 0, piece.dy ?? 0, facing, random() * Math.PI * 2, LANDMARK_MIN_ZOOM, true);
        if (item) items.push(item);
      }
      this.items.set(key, items);
    });
  }

  private nearLandmark(mx: number, my: number): boolean {
    const size = 512 * 2 ** LANDMARK_CLEAR_LEVEL;
    for (const landmark of LANDMARKS) {
      const [lx, ly] = mercator(landmark.lng, landmark.lat);
      if (Math.hypot((mx - lx) * size, (my - ly) * size) < LANDMARK_CLEAR_PX) return true;
    }
    return false;
  }

  // each base cell keeps its place for good; coarser zooms only show a nested subset
  private representative(level: number, bx: number, by: number): [number, number] {
    let x = bx;
    let y = by;
    for (let current = level; current < DECOR_MAX_LEVEL; current += 1) {
      const pick = hash(current, x, y) & 3;
      x = x * 2 + (pick & 1);
      y = y * 2 + (pick >> 1);
    }
    return [x, y];
  }

  private firstLevel(cx: number, cy: number): number {
    for (let level = DECOR_MIN_LEVEL; level < DECOR_MAX_LEVEL; level += 1) {
      const block = 2 ** (DECOR_MAX_LEVEL - level);
      const [x, y] = this.representative(level, Math.floor(cx / block), Math.floor(cy / block));
      if (x === cx && y === cy) return level;
    }
    return DECOR_MAX_LEVEL;
  }

  private placeDecor(zoom: number) {
    const level = Math.max(DECOR_MIN_LEVEL, Math.min(DECOR_MAX_LEVEL, Math.floor(zoom + APPEAR_ZOOM)));
    const block = 2 ** (DECOR_MAX_LEVEL - level);
    const size = 512 * 2 ** DECOR_MAX_LEVEL;
    const bounds = this.map.getBounds();
    const [west, north] = mercator(bounds.getWest(), bounds.getNorth());
    const [east, south] = mercator(bounds.getEast(), bounds.getSouth());
    const x0 = Math.floor((west * size) / DECOR_CELL_PX / block);
    const x1 = Math.floor((east * size) / DECOR_CELL_PX / block);
    const y0 = Math.floor((north * size) / DECOR_CELL_PX / block);
    const y1 = Math.floor((south * size) / DECOR_CELL_PX / block);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) return;
    const totalWeight = SCENES.reduce((sum, scene) => sum + scene.weight, 0);
    const landmarks = zoom >= LANDMARK_MIN_ZOOM - APPEAR_ZOOM;
    const project = this.projector();

    for (let bx = x0; bx <= x1; bx += 1) {
      for (let by = y0; by <= y1; by += 1) {
        const [cx, cy] = this.representative(level, bx, by);
        const key = `d${cx}:${cy}`;
        if (this.items.has(key)) continue;
        const random = seeded(hash(DECOR_MAX_LEVEL, cx, cy));
        if (random() > DECOR_CHANCE) {
          this.items.set(key, []);
          continue;
        }
        const mx = ((cx + 0.15 + random() * 0.7) * DECOR_CELL_PX) / size;
        const my = ((cy + 0.15 + random() * 0.7) * DECOR_CELL_PX) / size;
        const [sx, sy] = project(mx, my);
        if (sx < 0 || sy < 0 || sx > this.width || sy > this.height) continue;
        if ((landmarks && this.nearLandmark(mx, my)) || !this.onLand(mx, my)) {
          this.items.set(key, []);
          continue;
        }
        let pick = random() * totalWeight;
        const scene = SCENES.find(entry => (pick -= entry.weight) <= 0) ?? SCENES[0];
        const facing = (random() < 0.5 ? -1 : 1) * (0.35 + random() * 0.5);
        const phase = random() * Math.PI * 2;
        const appear = this.firstLevel(cx, cy);
        const items: Item[] = [];
        for (const piece of scene.pieces(random)) {
          const item = this.spawn(piece.kind, mx, my, piece.px, piece.dx ?? 0, piece.dy ?? 0, facing, phase, appear);
          if (item) items.push(item);
        }
        this.items.set(key, items);
      }
    }
  }

  private placeStopGifts(zoom: number) {
    if (zoom < STOP_GIFT_MIN_ZOOM) {
      for (const [key, items] of this.items) if (key.startsWith('s')) this.retire(key, items);
      return;
    }
    if (!this.map.getLayer(STOPS_LAYER_ID)) return;
    let features: ReturnType<MapLibreMap['queryRenderedFeatures']> = [];
    try {
      features = this.map.queryRenderedFeatures({ layers: [STOPS_LAYER_ID] });
    } catch {
      return;
    }
    let count = [...this.items.keys()].filter(key => key.startsWith('s')).length;
    for (const feature of features) {
      if (count >= MAX_STOP_GIFTS) break;
      if (feature.geometry.type !== 'Point') continue;
      const id = String(feature.id ?? feature.properties?.stopId ?? feature.geometry.coordinates.join(','));
      const key = `s${id}`;
      if (this.items.has(key)) continue;
      const random = seeded(textHash(id));
      if (random() > 0.7) {
        this.items.set(key, []);
        continue;
      }
      const [lng, lat] = feature.geometry.coordinates;
      const [mx, my] = mercator(lng, lat);
      const items: Item[] = [];
      const pieces = random() < 0.45 ? 2 : 1;
      for (let index = 0; index < pieces; index += 1) {
        const side = index === 0 ? 1 : -1;
        const kind = GIFTS[Math.floor(random() * GIFTS.length)];
        const item = this.spawn(kind, mx, my, 18 + random() * 3, side * (15 + random() * 3), 10, (random() - 0.5) * 0.9, random() * 6, STOP_GIFT_MIN_ZOOM + APPEAR_ZOOM);
        if (item) items.push(item);
      }
      this.items.set(key, items);
      count += 1;
    }
  }

  private retire(key: string, items: Item[]) {
    for (const item of items) if (item.dying < 0) item.dying = this.elapsed;
    if (!items.length) this.items.delete(key);
  }

  private dropAll() {
    for (const [key, items] of this.items) this.retire(key, items);
  }

  private forgetFar() {
    const project = this.projector();
    for (const [key, items] of this.items) {
      const first = items[0];
      if (!first) continue;
      const [x, y] = project(first.mx, first.my);
      if (x < -this.width || y < -this.height || x > this.width * 2 || y > this.height * 2) {
        for (const item of items) this.removeItem(item);
        this.items.delete(key);
      }
    }
    if (this.items.size > 3000) {
      for (const [key, items] of this.items) if (!items.length) this.items.delete(key);
    }
  }

  private projector(): Projector {
    if (this.map.getPitch() > 0.5) {
      return (mx, my) => {
        const lng = mx * 360 - 180;
        const lat = (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * my));
        const point = this.map.project([lng, lat]);
        return [point.x, point.y];
      };
    }
    const center = this.map.getCenter();
    const origin = this.map.project(center);
    const east = this.map.project([center.lng + 0.01, center.lat]);
    const [mx0, my0] = mercator(center.lng, center.lat);
    const [mx1] = mercator(center.lng + 0.01, center.lat);
    const ax = (east.x - origin.x) / (mx1 - mx0);
    const ay = (east.y - origin.y) / (mx1 - mx0);
    return (mx, my) => {
      const dx = mx - mx0;
      const dy = my - my0;
      return [origin.x + dx * ax - dy * ay, origin.y + dx * ay + dy * ax];
    };
  }

  private onMapRender = () => {
    this.draw();
  };

  private loop = () => {
    if (this.stopped) return;
    this.frame = window.requestAnimationFrame(this.loop);
    const now = performance.now();
    if (now - this.lastFrame < IDLE_FRAME_MS) return;
    if (this.map.isMoving()) return;
    this.draw();
  };

  private hop(item: Item): number {
    if (!this.animated) return 0;
    const cycle = (this.elapsed + item.phase * 2.3) % 7;
    return cycle < 0.42 ? Math.sin((cycle / 0.42) * Math.PI) * 6 : 0;
  }

  private draw() {
    if (this.stopped) return;
    this.lastFrame = performance.now();
    const delta = Math.min(this.clock.update().getDelta(), 0.1);
    this.elapsed += delta;
    const zoom = this.map.getZoom();
    const strength = Math.min(1, Math.max(0, (zoom - SCENE_MIN_ZOOM) / 0.5));
    const canvas = this.renderer.domElement;
    if (strength <= 0 && !this.items.size) {
      if (canvas.style.opacity !== '0') {
        canvas.style.opacity = '0';
        this.renderer.setRenderTarget(null);
        this.renderer.clear();
      }
      return;
    }
    canvas.style.opacity = '1';
    const project = this.projector();
    if (this.snow?.maskIsStale(zoom)) this.snow.refreshMask(this.width, this.height);
    this.snow?.update(delta, this.elapsed, this.width, this.height, strength, zoom, project);

    let visible = 0;
    for (const [key, items] of this.items) {
      let gone = 0;
      for (const item of items) {
        let grow = 1;
        if (item.dying >= 0) {
          const shrink = 1 - (this.elapsed - item.dying) / SHRINK_SECONDS;
          if (shrink <= 0) {
            this.removeItem(item);
            gone += 1;
            continue;
          }
          grow *= shrink;
        }
        const fade = Math.min(1, Math.max(0, (zoom - item.appear) / APPEAR_ZOOM + 1));
        if (fade <= 0) {
          item.holder.visible = false;
          item.shadow.visible = false;
          continue;
        }
        grow *= smooth(fade);
        if (item.fixed) grow *= 2 ** (Math.max(-1.2, Math.min(0.8, zoom - 15)) * 0.25);
        const [x, y] = project(item.mx, item.my);
        const sx = x + item.dx;
        const sy = y + item.dy;
        const inView = sx > -90 && sy > -90 && sx < this.width + 90 && sy < this.height + 120;
        item.holder.visible = inView;
        item.shadow.visible = inView;
        if (!inView) continue;
        visible += 1;
        const bob = this.animated ? Math.sin(this.elapsed * 2.2 + item.phase) : 0;
        const lift = this.hop(item);
        const scale = (item.px / item.height) * grow;
        item.holder.position.set(sx, -(sy - lift - Math.max(0, bob) * 1.5), sy);
        item.holder.scale.set(scale * (1 + bob * 0.015), scale * (1 - bob * 0.015), scale);
        item.turn.rotation.y = item.facing + (this.animated ? Math.sin(this.elapsed * 0.9 + item.phase) * 0.12 : 0);
        const shadowWidth = Math.max(10, item.footprint * scale * 1.15) * (1 - Math.min(0.35, lift / 40));
        item.shadow.position.set(sx, -sy, SHADOW_Z);
        item.shadow.scale.set(shadowWidth, shadowWidth * 0.36, 1);
      }
      if (gone && gone === items.length) this.items.delete(key);
    }

    this.render(visible > 0);
  }

  // the outline shader reads 32 texels per pixel, so it only runs around the props
  private placeOutline() {
    const ratio = this.pixelRatio;
    const pixelWidth = Math.max(1, Math.floor(this.width * ratio));
    const pixelHeight = Math.max(1, Math.floor(this.height * ratio));
    const margin = OUTLINE_PX + 1.5;
    const rects: Rect[] = [];
    for (const items of this.items.values()) {
      for (const item of items) {
        if (!item.holder.visible) continue;
        const { position, scale } = item.holder;
        const radius = item.footprint * MODEL_RADIUS;
        const depth = radius * Math.sin(TILT);
        const left = Math.max(0, Math.floor((position.x - radius * scale.x - margin) * ratio));
        const right = Math.min(pixelWidth, Math.ceil((position.x + radius * scale.x + margin) * ratio));
        const top = Math.max(0, Math.floor((-position.y - (item.height * Math.cos(TILT) + depth) * scale.y - margin) * ratio));
        const bottom = Math.min(pixelHeight, Math.ceil((-position.y + depth * scale.y + margin) * ratio));
        if (left < right && top < bottom) rects.push([left, top, right, bottom]);
      }
    }
    const joined = joinRects(rects);
    let attribute = this.outlineGeometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!attribute || attribute.count < joined.length * 6) {
      this.outlineGeometry.dispose();
      attribute = new THREE.BufferAttribute(new Float32Array(Math.max(16, joined.length * 2) * 18), 3);
      attribute.setUsage(THREE.DynamicDrawUsage);
      this.outlineGeometry.setAttribute('position', attribute);
    }
    let vertex = 0;
    for (const [left, top, right, bottom] of joined) {
      const x0 = (left / pixelWidth) * 2 - 1;
      const x1 = (right / pixelWidth) * 2 - 1;
      const y0 = 1 - (bottom / pixelHeight) * 2;
      const y1 = 1 - (top / pixelHeight) * 2;
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]]) {
        attribute.setXYZ(vertex, x, y, 0);
        vertex += 1;
      }
    }
    attribute.needsUpdate = true;
    this.outlineGeometry.setDrawRange(0, vertex);
  }

  private render(outline: boolean) {
    const renderer = this.renderer;
    // once per frame, not once per pass
    this.scene.updateMatrixWorld();
    if (outline && this.maskTarget && this.outlineMaterial) {
      const shadows: THREE.Mesh[] = [];
      for (const items of this.items.values()) for (const item of items) if (item.shadow.visible) shadows.push(item.shadow);
      for (const shadow of shadows) shadow.visible = false;
      if (this.snow) this.snow.points.visible = false;
      this.scene.overrideMaterial = this.maskMaterial;
      renderer.setRenderTarget(this.maskTarget);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      this.scene.overrideMaterial = null;
      if (this.snow) this.snow.points.visible = true;
      for (const shadow of shadows) shadow.visible = true;
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      this.placeOutline();
      renderer.render(this.outlineScene, this.camera);
      return;
    }
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.scene, this.camera);
  }
}
