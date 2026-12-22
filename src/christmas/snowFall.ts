import * as THREE from 'three';
import type { Map as MapLibreMap } from 'maplibre-gl';

const MASK_STEP = 4;
const LAND_SECONDS = 1.4;
const FADE_IN_SECONDS = 0.6;
const FIELDS = 10;
const MX = 0;
const MY = 1;
const HEIGHT = 2;
const SPEED = 3;
const PHASE = 4;
const SIZE = 5;
const LANDED = 6;
const AGE = 7;
const SWAY = 8;
const ZOOM = 9;
const ZOOM_DRIFT = 0.45;

const VERTEX = `
attribute float aSize;
attribute float aAlpha;
uniform float uPixelRatio;
varying float vAlpha;
void main() {
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPixelRatio;
}
`;

const FRAGMENT = `
uniform vec3 uCore;
uniform vec3 uEdge;
uniform float uSoft;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  vec3 color = mix(uEdge, uCore, smoothstep(0.95, 0.45, d));
  float alpha = mix(smoothstep(1.0, 0.7, d), 1.0 - d * d, uSoft);
  gl_FragColor = vec4(color, alpha * vAlpha);
}
`;

type WaterMask = {
  zoom: number;
  originX: number;
  originY: number;
  columns: number;
  rows: number;
  water: Uint8Array;
};

export type Projector = (mx: number, my: number) => [number, number];

export function mercator(lng: number, lat: number): [number, number] {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [(lng + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

export class SnowFall {
  readonly points: THREE.Points;
  private readonly map: MapLibreMap;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private flakes = new Float64Array(0);
  private count = 0;
  private mask: WaterMask | null = null;
  private readonly cap: number;
  private maskedAt = 0;

  constructor(map: MapLibreMap, dark: boolean, lowEnd: boolean) {
    this.map = map;
    this.cap = lowEnd ? 180 : 420;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
        uCore: { value: new THREE.Color(0xffffff) },
        uEdge: { value: new THREE.Color(dark ? 0x6d88ad : 0x7290b6) },
        uSoft: { value: 0 },
      },
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }

  resize(width: number, height: number) {
    const count = Math.round(Math.min(this.cap, Math.max(80, (width * height) / 2600)));
    if (count === this.count) return;
    const previous = this.flakes;
    this.count = count;
    this.flakes = new Float64Array(count * FIELDS);
    this.flakes.set(previous.subarray(0, Math.min(previous.length, this.flakes.length)));
    for (let index = previous.length / FIELDS; index < count; index += 1) this.flakes[index * FIELDS + LANDED] = -1;
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(count), 1));
  }

  refreshMask(width: number, height: number) {
    if (!this.map.style) return;
    const fills: string[] = [];
    const lines: string[] = [];
    // getStyle() would serialize the whole style
    for (const id of this.map.getLayersOrder()) {
      const layer = this.map.getLayer(id);
      if (layer?.sourceLayer === 'water' && layer.type === 'fill') fills.push(id);
      if (layer?.sourceLayer === 'waterway' && layer.type === 'line') lines.push(id);
    }
    const columns = Math.ceil(width / MASK_STEP);
    const rows = Math.ceil(height / MASK_STEP);
    const canvas = document.createElement('canvas');
    canvas.width = columns;
    canvas.height = rows;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    context.scale(1 / MASK_STEP, 1 / MASK_STEP);
    context.fillStyle = '#fff';
    context.strokeStyle = '#fff';
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = Math.max(6, 2 ** (this.map.getZoom() - 13) * 3);

    const trace = (ring: GeoJSON.Position[]) => {
      ring.forEach(([lng, lat], index) => {
        const point = this.map.project([lng, lat]);
        if (index === 0) context.moveTo(point.x, point.y);
        else context.lineTo(point.x, point.y);
      });
    };

    try {
      for (const feature of fills.length ? this.map.queryRenderedFeatures({ layers: fills }) : []) {
        const geometry = feature.geometry;
        const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
        context.beginPath();
        polygons.forEach(polygon => polygon.forEach(trace));
        context.fill('evenodd');
      }
      for (const feature of lines.length ? this.map.queryRenderedFeatures({ layers: lines }) : []) {
        const geometry = feature.geometry;
        const paths = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : [];
        context.beginPath();
        paths.forEach(trace);
        context.stroke();
      }
    } catch {
      return;
    }

    const pixels = context.getImageData(0, 0, columns, rows).data;
    const water = new Uint8Array(columns * rows);
    for (let index = 0; index < water.length; index += 1) water[index] = pixels[index * 4] > 96 ? 1 : 0;
    const origin = this.map.unproject([0, 0]);
    const zoom = this.map.getZoom();
    const [mx, my] = mercator(origin.lng, origin.lat);
    const originX = mx * 512 * 2 ** zoom;
    const originY = my * 512 * 2 ** zoom;
    this.mask = { zoom, originX, originY, columns, rows, water };
    this.maskedAt = performance.now();
  }

  maskIsStale(zoom: number): boolean {
    if (!this.mask) return true;
    // zooming in stays inside the known area, so the mask holds until the map settles
    const tolerance = zoom > this.mask.zoom ? 1.2 : 0.3;
    return Math.abs(zoom - this.mask.zoom) > tolerance && performance.now() - this.maskedAt > 350;
  }

  onLand(mx: number, my: number): boolean {
    const mask = this.mask;
    if (!mask) return false;
    const size = 512 * 2 ** mask.zoom;
    const column = Math.floor((mx * size - mask.originX) / MASK_STEP);
    const row = Math.floor((my * size - mask.originY) / MASK_STEP);
    if (column < 0 || row < 0 || column >= mask.columns || row >= mask.rows) return false;
    return mask.water[row * mask.columns + column] === 0;
  }

  randomLandPoint(width: number, height: number): [number, number] | null {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const point = this.map.unproject([Math.random() * width, Math.random() * height * 1.1]);
      const [mx, my] = mercator(point.lng, point.lat);
      if (this.onLand(mx, my)) return [mx, my];
    }
    return null;
  }

  private spawn(index: number, width: number, height: number, scatter: boolean) {
    const base = index * FIELDS;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const x = Math.random() * width;
      const y = Math.random() * height * 1.15;
      const point = this.map.unproject([x, y]);
      const [mx, my] = mercator(point.lng, point.lat);
      if (!this.onLand(mx, my)) continue;
      const fallHeight = 60 + Math.random() * Math.min(260, height * 0.45);
      this.flakes[base + MX] = mx;
      this.flakes[base + MY] = my;
      this.flakes[base + SPEED] = 16 + Math.random() * 26;
      this.flakes[base + HEIGHT] = scatter ? Math.random() * fallHeight : fallHeight;
      this.flakes[base + PHASE] = Math.random() * Math.PI * 2;
      this.flakes[base + SIZE] = 3 + Math.random() * Math.random() * 5;
      this.flakes[base + SWAY] = 4 + Math.random() * 10;
      this.flakes[base + LANDED] = 0;
      this.flakes[base + AGE] = scatter ? FADE_IN_SECONDS : 0;
      this.flakes[base + ZOOM] = this.map.getZoom();
      return;
    }
    this.flakes[base + LANDED] = -1;
    this.flakes[base + AGE] = 0.4 + Math.random() * 0.8;
  }

  update(delta: number, elapsed: number, width: number, height: number, strength: number, zoom: number, project: Projector) {
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!position) return;
    const sizes = this.geometry.getAttribute('aSize') as THREE.BufferAttribute;
    const alphas = this.geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
    const flakes = this.flakes;
    const margin = 80;

    for (let index = 0; index < this.count; index += 1) {
      const base = index * FIELDS;
      if (flakes[base + LANDED] < 0) {
        flakes[base + AGE] -= delta;
        if (this.mask && flakes[base + AGE] <= 0) this.spawn(index, width, height, true);
        if (flakes[base + LANDED] < 0) {
          alphas.setX(index, 0);
          continue;
        }
      }
      if (Math.abs(zoom - flakes[base + ZOOM]) > ZOOM_DRIFT) {
        this.spawn(index, width, height, true);
        alphas.setX(index, 0);
        continue;
      }
      const [groundX, groundY] = project(flakes[base + MX], flakes[base + MY]);
      if (groundX < -margin || groundY < -margin || groundX > width + margin || groundY > height + margin * 4) {
        this.spawn(index, width, height, true);
        alphas.setX(index, 0);
        continue;
      }
      flakes[base + AGE] += delta;
      let alpha = Math.min(1, flakes[base + AGE] / FADE_IN_SECONDS);
      if (flakes[base + LANDED] > 0) {
        flakes[base + LANDED] += delta;
        alpha *= Math.max(0, 1 - flakes[base + LANDED] / LAND_SECONDS);
        if (flakes[base + LANDED] >= LAND_SECONDS) {
          this.spawn(index, width, height, false);
          alphas.setX(index, 0);
          continue;
        }
      } else {
        flakes[base + HEIGHT] -= flakes[base + SPEED] * delta;
        if (flakes[base + HEIGHT] <= 0) {
          flakes[base + HEIGHT] = 0;
          flakes[base + LANDED] = 0.0001;
        }
      }
      const lift = flakes[base + HEIGHT];
      const sway = lift > 0 ? Math.sin(elapsed * 1.3 + flakes[base + PHASE]) * flakes[base + SWAY] * Math.min(1, lift / 40) : 0;
      position.setXYZ(index, groundX + sway, -(groundY - lift), groundY);
      sizes.setX(index, flakes[base + SIZE] * (lift > 0 ? 1 : 0.8));
      alphas.setX(index, alpha * strength);
    }
    position.needsUpdate = true;
    sizes.needsUpdate = true;
    alphas.needsUpdate = true;
  }
}
