import { useEffect } from 'react';
import { useMap } from 'react-map-gl/maplibre';
import { useChristmas } from './season';
import { addSnowGround } from './snowGround';

const SCENE_LOAD_ZOOM = 11.8;

export function ChristmasMapLayer({ dark }: { dark: boolean }) {
  const { current } = useMap();
  const { active, animated } = useChristmas();

  useEffect(() => {
    const map = current?.getMap();
    if (!map || !active) return;
    return addSnowGround(map, dark);
  }, [current, active, dark]);

  useEffect(() => {
    const map = current?.getMap();
    if (!map || !active) return;
    let cancelled = false;
    let stop: (() => void) | null = null;
    const begin = () => {
      if (map.getZoom() < SCENE_LOAD_ZOOM) return;
      map.off('zoomend', begin);
      Promise.all([import('./mapScene'), import('./propModels').then(module => module.loadPropModels())])
        .then(([{ MapChristmasScene }, props]) => {
          if (cancelled) return;
          const scene = new MapChristmasScene(map, props, dark, animated);
          scene.start();
          stop = () => scene.stop();
        })
        .catch(() => {});
    };
    map.on('zoomend', begin);
    begin();
    return () => {
      cancelled = true;
      map.off('zoomend', begin);
      stop?.();
    };
  }, [current, active, animated, dark]);

  return null;
}
