import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const BASE = '/assets/models/christmas/';

const FILES = {
  treeDecorated: 'tree-decorated-snow',
  treeA: 'tree-snow-a',
  treeB: 'tree-snow-b',
  snowman: 'snowman',
  snowmanHat: 'snowman-hat',
  presentA: 'present-a-cube',
  presentRound: 'present-a-round',
  presentB: 'present-b-cube',
  presentLong: 'present-b-rectangle',
  sled: 'sled',
  candyCane: 'candy-cane-red',
  gingerbread: 'gingerbread-man',
  lantern: 'lantern',
  reindeer: 'reindeer',
  train: 'train-locomotive',
  snowPile: 'snow-pile',
} as const;

export type PropKind = keyof typeof FILES;

export type PropModel = { scene: THREE.Object3D; height: number; footprint: number };

export type PropModels = Partial<Record<PropKind, PropModel>>;

const loaded = new Map<PropKind, Promise<PropModel | null>>();

function normalize(object: THREE.Object3D): PropModel {
  object.traverse(child => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const standard = material as THREE.MeshStandardMaterial;
      if ('roughness' in standard) {
        standard.roughness = 0.85;
        standard.metalness = 0;
      }
    }
  });
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  object.position.set(-center.x, -box.min.y, -center.z);
  const root = new THREE.Group();
  root.add(object);
  return { scene: root, height: size.y || 1, footprint: Math.max(size.x, size.z) || 1 };
}

function loadProp(kind: PropKind): Promise<PropModel | null> {
  let model = loaded.get(kind);
  if (!model) {
    model = new GLTFLoader()
      .setPath(BASE)
      .loadAsync(`${FILES[kind]}.glb`)
      .then(gltf => normalize(gltf.scene))
      .catch(() => null);
    loaded.set(kind, model);
  }
  return model;
}

export async function loadProps(kinds: PropKind[]): Promise<PropModels> {
  const entries = await Promise.all(kinds.map(async kind => [kind, await loadProp(kind)] as const));
  const models: PropModels = {};
  for (const [kind, model] of entries) if (model) models[kind] = model;
  return models;
}

export function loadPropModels(): Promise<PropModels> {
  return loadProps(Object.keys(FILES) as PropKind[]);
}
