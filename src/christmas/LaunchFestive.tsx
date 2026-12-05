import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { loadProps, type PropKind } from './propModels';
import { seeded } from './random';

const FOV = 30;
const SNOW_COUNT = 220;
const DROP_START = 0.15;
const DROP_GAP = 0.12;
const DROP_SECONDS = 0.55;

type Piece = { kind: PropKind; x: number; size: number; z: number; drop: boolean };

const PIECES: Piece[] = [
  { kind: 'treeB', x: -0.44, size: 0.4, z: -40, drop: false },
  { kind: 'treeDecorated', x: 0.44, size: 0.46, z: -40, drop: false },
  { kind: 'presentRound', x: -0.24, size: 0.15, z: 10, drop: true },
  { kind: 'presentA', x: -0.08, size: 0.2, z: 0, drop: true },
  { kind: 'presentLong', x: 0.08, size: 0.13, z: 20, drop: true },
  { kind: 'presentB', x: 0.24, size: 0.18, z: 0, drop: true },
];

const KINDS: PropKind[] = ['snowPile', ...PIECES.map(piece => piece.kind)];

function snowSprite(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function bounce(t: number): number {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
  if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
  return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
}

function popIn(t: number): number {
  const c = 1.6;
  const x = Math.min(1, Math.max(0, t));
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
}

export default function LaunchFestive({
  logoRef,
  light,
  animated,
  onReady,
}: {
  logoRef: RefObject<HTMLImageElement | null>;
  light: boolean;
  animated: boolean;
  onReady?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const readyRef = useRef(onReady);

  useEffect(() => {
    readyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    const disposables: Array<{ dispose: () => void }> = [];

    loadProps(KINDS).then(models => {
      const logo = logoRef.current;
      if (disposed || !logo) return;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      } catch {
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 5000);
      camera.position.set(0, 0, 1000);
      scene.add(new THREE.HemisphereLight(0xffffff, light ? 0xc9d3df : 0x4a5262, light ? 2.6 : 2.3));
      const sun = new THREE.DirectionalLight(0xfff2e0, 2.4);
      sun.position.set(-1, 2, 2.5);
      scene.add(sun);
      const rim = new THREE.DirectionalLight(0xdfe9ff, 1);
      rim.position.set(1, 0.6, -1);
      scene.add(rim);

      const stage = new THREE.Group();
      stage.rotation.x = 0.22;
      scene.add(stage);

      const random = seeded(20261225);
      const pile = models.snowPile ? models.snowPile.scene.clone() : null;
      if (pile) stage.add(pile);
      const placed = PIECES.flatMap(piece => {
        const model = models[piece.kind];
        if (!model) return [];
        const holder = new THREE.Group();
        const body = model.scene.clone();
        body.rotation.y = (random() < 0.5 ? -1 : 1) * (0.25 + random() * 0.45);
        holder.add(body);
        stage.add(holder);
        return [{ piece, holder, body, height: model.height, facing: body.rotation.y }];
      });

      const snowGeometry = new THREE.BufferGeometry();
      const snowSeeds = new Float32Array(SNOW_COUNT * 4);
      for (let index = 0; index < SNOW_COUNT * 4; index += 1) snowSeeds[index] = random();
      const snowPositions = new Float32Array(SNOW_COUNT * 3);
      snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
      const sprite = snowSprite();
      const snowMaterial = new THREE.PointsMaterial({
        map: sprite,
        color: light ? 0xa9c0d8 : 0xffffff,
        transparent: true,
        opacity: light ? 0.8 : 0.9,
        depthWrite: false,
      });
      scene.add(new THREE.Points(snowGeometry, snowMaterial));
      disposables.push(snowGeometry, sprite, snowMaterial);

      let width = 0;
      let height = 0;
      let unit = 1;
      let logoWidth = 1;
      let groundY = 0;
      let centerX = 0;

      const layout = () => {
        const hostWidth = host.clientWidth;
        const hostHeight = host.clientHeight;
        if (!hostWidth || !hostHeight || !renderer) return;
        if (hostWidth !== width || hostHeight !== height) {
          width = hostWidth;
          height = hostHeight;
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        }
        unit = (2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / height;
        const hostRect = host.getBoundingClientRect();
        const rect = logo.getBoundingClientRect();
        logoWidth = rect.width * unit;
        centerX = (rect.left + rect.width / 2 - hostRect.left - width / 2) * unit;
        groundY = -(rect.bottom - hostRect.top + rect.height * 0.55 - height / 2) * unit;
        snowMaterial.size = 7 * unit;
      };

      const startedAt = performance.now();
      let shown = false;

      const tick = () => {
        frame = window.requestAnimationFrame(tick);
        const elapsed = (performance.now() - startedAt) / 1000;
        layout();
        const time = animated ? elapsed : 60;

        stage.position.set(centerX, groundY, 0);
        if (pile && models.snowPile) {
          const grow = popIn(time / 0.45);
          const footprint = models.snowPile.footprint;
          pile.scale.set((logoWidth * 1.3 * grow) / footprint, (logoWidth * 0.14 * grow) / models.snowPile.height, (logoWidth * 0.4 * grow) / footprint);
          pile.position.set(0, -logoWidth * 0.03, -20);
        }

        placed.forEach(({ piece, holder, body, height: modelHeight, facing }, index) => {
          const size = piece.size * logoWidth;
          const start = DROP_START + index * DROP_GAP;
          const t = (time - start) / DROP_SECONDS;
          if (t <= 0) {
            holder.visible = false;
            return;
          }
          holder.visible = true;
          let lift = 0;
          let scale = 1;
          if (piece.drop) {
            lift = (1 - bounce(Math.min(1, t))) * size * 3.2;
          } else {
            scale = popIn(t);
          }
          if (animated && t > 1.2) {
            const cycle = (elapsed + index * 1.3) % 3.4;
            if (piece.drop && cycle < 0.4) lift += Math.sin((cycle / 0.4) * Math.PI) * size * 0.18;
          }
          holder.position.set(piece.x * logoWidth, lift, piece.z);
          holder.scale.setScalar((size / modelHeight) * scale);
          body.rotation.y = facing + (animated ? Math.sin(elapsed * 1.1 + index) * 0.1 : 0);
        });

        const spanX = width * unit * 0.6;
        const spanY = height * unit * 0.6;
        for (let index = 0; index < SNOW_COUNT; index += 1) {
          const seedX = snowSeeds[index * 4];
          const seedY = snowSeeds[index * 4 + 1];
          const seedZ = snowSeeds[index * 4 + 2];
          const speed = 0.04 + snowSeeds[index * 4 + 3] * 0.06;
          const fall = (seedY + (animated ? elapsed : 0) * speed) % 1;
          snowPositions[index * 3] = (seedX - 0.5) * 2 * spanX + Math.sin((animated ? elapsed : 0) * 0.8 + seedZ * 9) * 12 * unit;
          snowPositions[index * 3 + 1] = (0.5 - fall) * 2 * spanY;
          snowPositions[index * 3 + 2] = (seedZ - 0.5) * 300;
        }
        snowGeometry.attributes.position.needsUpdate = true;

        renderer!.render(scene, camera);
        if (!shown) {
          shown = true;
          setVisible(true);
          readyRef.current?.();
        }
      };
      tick();
    }).catch(() => {});

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      disposables.forEach(entry => entry.dispose());
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      }
    };
  }, [logoRef, light, animated]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ opacity: visible ? 1 : 0, transition: 'opacity 400ms ease-out' }}
    />
  );
}
