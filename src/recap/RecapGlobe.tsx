import { useEffect, useRef } from 'react';
import type * as Three from 'three';
import { SITE_CENTER } from '../site';

const SPIN_SECONDS = 4.2;
const ZOOM_SECONDS = 9;
const START_LON = -95;

function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

export function RecapGlobe({ paused }: { paused: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};

    Promise.all([import('three'), import('./continents')]).then(([THREE, { landDots }]) => {
      if (disposed) return;
      const homeLat = SITE_CENTER.lat;
      const homeLon = SITE_CENTER.lon;
      const width = host.clientWidth || 360;
      const height = host.clientHeight || 640;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
      camera.position.set(0, 0, 6);

      const globe = new THREE.Group();
      globe.rotation.order = 'XYZ';
      scene.add(globe);

      const toVector = (lon: number, lat: number, radius: number) => {
        const phi = (lat * Math.PI) / 180;
        const lambda = (lon * Math.PI) / 180;
        return new THREE.Vector3(radius * Math.cos(phi) * Math.sin(lambda), radius * Math.sin(phi), radius * Math.cos(phi) * Math.cos(lambda));
      };

      const ocean = new THREE.Mesh(
        new THREE.SphereGeometry(1, 64, 48),
        new THREE.MeshBasicMaterial({ color: 0x0b1424 }),
      );
      globe.add(ocean);

      const dots = landDots(1.5);
      const positions = new Float32Array(dots.length * 3);
      dots.forEach(([lon, lat], index) => {
        const point = toVector(lon, lat, 1.002);
        positions.set([point.x, point.y, point.z], index * 3);
      });
      const landGeometry = new THREE.BufferGeometry();
      landGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const land = new THREE.Points(
        landGeometry,
        new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.018, sizeAttenuation: true, transparent: true, opacity: 0.95 }),
      );
      globe.add(land);

      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(1.14, 64, 48),
        new THREE.ShaderMaterial({
          transparent: true,
          side: THREE.BackSide,
          depthWrite: false,
          vertexShader: `
            varying vec3 vNormal;
            void main() {
              vNormal = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            varying vec3 vNormal;
            void main() {
              float rim = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0);
              gl_FragColor = vec4(0.35, 0.6, 1.0, 1.0) * rim;
            }
          `,
        }),
      );
      scene.add(glow);

      const home = toVector(homeLon, homeLat, 1.004);
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 16), new THREE.MeshBasicMaterial({ color: 0xffd400 }));
      pin.position.copy(home);
      globe.add(pin);
      const rings = [0, 1, 2].map(() => {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.03, 0.038, 48),
          new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
        );
        ring.position.copy(home);
        ring.lookAt(home.clone().multiplyScalar(2));
        globe.add(ring);
        return ring;
      });

      const stars = new THREE.BufferGeometry();
      const starPositions = new Float32Array(500 * 3);
      for (let index = 0; index < 500; index += 1) {
        const direction = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(18 + Math.random() * 10);
        starPositions.set([direction.x, direction.y, direction.z], index * 3);
      }
      stars.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, transparent: true, opacity: 0.7 })));

      let elapsed = 0;
      let last = performance.now();
      let frame = 0;
      const homeTilt = (homeLat * Math.PI) / 180;
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick);
        const delta = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!pausedRef.current) elapsed += delta;
        const spin = ease(elapsed / SPIN_SECONDS);
        const lon = START_LON + (homeLon - START_LON) * spin;
        globe.rotation.set(homeTilt * spin, -(lon * Math.PI) / 180, 0);
        const zoom = ease((elapsed - 1.2) / (ZOOM_SECONDS - 1.2));
        const halfWidth = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
        const far = Math.max(3.2, 1.18 / Math.sin(Math.min(halfWidth, (camera.fov * Math.PI) / 360)));
        camera.position.z = far - far * 0.42 * zoom;
        camera.position.y = -0.12 * zoom;
        camera.lookAt(0, -0.12 * zoom, 0);
        rings.forEach((ring, index) => {
          const phase = ((elapsed * 0.7 + index / 3) % 1 + 1) % 1;
          const visible = spin > 0.85;
          ring.scale.setScalar(1 + phase * 2.4);
          (ring.material as Three.MeshBasicMaterial).opacity = visible ? (1 - phase) * 0.9 : 0;
        });
        renderer.render(scene, camera);
      };
      frame = requestAnimationFrame(tick);

      const resize = () => {
        const nextWidth = host.clientWidth;
        const nextHeight = host.clientHeight;
        if (!nextWidth || !nextHeight) return;
        renderer.setSize(nextWidth, nextHeight);
        camera.aspect = nextWidth / nextHeight;
        camera.updateProjectionMatrix();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(host);

      cleanup = () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        scene.traverse(object => {
          const mesh = object as Three.Mesh;
          mesh.geometry?.dispose();
          const material = mesh.material as Three.Material | Three.Material[] | undefined;
          if (Array.isArray(material)) material.forEach(entry => entry.dispose());
          else material?.dispose();
        });
        renderer.dispose();
        renderer.domElement.remove();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div ref={hostRef} className="absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.85) 70%)' }} />
    </div>
  );
}
