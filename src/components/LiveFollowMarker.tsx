import { Marker } from 'react-map-gl/maplibre';
import { useGlidingPosition } from '../hooks/useGlidingPosition';

export function LiveFollowMarker({
  lat,
  lon,
  avatar,
  color,
  opacity = 1,
}: {
  lat: number;
  lon: number;
  avatar: string;
  color: string;
  opacity?: number;
}) {
  const shown = useGlidingPosition(lat, lon);

  return (
    <Marker longitude={shown[0]} latitude={shown[1]} anchor="center">
      <span
        className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[1.375rem]"
        style={{ boxShadow: `0 0 0 4px ${color}, 0 8px 20px rgba(0,0,0,0.3)`, pointerEvents: 'none', opacity, transition: 'opacity 0.4s ease' }}
      >
        {avatar}
      </span>
    </Marker>
  );
}
