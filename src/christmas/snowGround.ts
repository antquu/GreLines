import type { Map as MapLibreMap } from 'maplibre-gl';

const LAYER_ID = 'christmas-snow-ground';
const FROM_ZOOM = 12.3;
const FULL_ZOOM = 13.4;

function firstWaterLayer(map: MapLibreMap): string | undefined {
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    const sourceLayer = (layer as { 'source-layer'?: string })['source-layer'];
    if (sourceLayer === 'water' || sourceLayer === 'waterway') return layer.id;
  }
  return undefined;
}

export function addSnowGround(map: MapLibreMap, dark: boolean): () => void {
  const apply = () => {
    if (!map.getStyle() || map.getLayer(LAYER_ID)) return;
    const beforeId = firstWaterLayer(map);
    if (!beforeId) return;
    try {
      map.addLayer(
        {
          id: LAYER_ID,
          type: 'background',
          paint: {
            'background-color': dark ? '#c9d3df' : '#d9e2ec',
            'background-opacity': ['interpolate', ['linear'], ['zoom'], FROM_ZOOM, 0, FULL_ZOOM, dark ? 0.82 : 0.82],
          },
        },
        beforeId,
      );
    } catch {
      // style not ready yet
    }
  };
  map.on('styledata', apply);
  apply();
  return () => {
    map.off('styledata', apply);
    try {
      if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
    } catch {
      // map already gone
    }
  };
}
