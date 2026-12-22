import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Layer, Marker, Source, useMap } from 'react-map-gl/maplibre';
import type { AllLinesLine } from '../services/allLines';
import {
  BUS_TRACKER_URL,
  POLL_MS,
  getFollowedLine,
  getLiveJourney,
  subscribeFollowedLine,
  type LiveJourney,
  type LiveVehicle,
} from '../services/busTracker';
import type { FollowedLineShape } from '../hooks/useFollowedLineShape';
import { useGlidingMarker } from '../hooks/useGlidingMarker';
import { resolveLineStyle } from '../utils/lineColors';
import { appLanguage } from '../utils/appLanguage';
import { isRoundBadge } from '../utils/badgeShape';
import { snapToTrace, traceParts, type Position } from '../utils/tracePath';
import { tx } from '../i18n';

const FRAME_MS = 50;
const BEARING_VAR = '--gl-map-bearing';
// À droite, la place des boutons de la carte
const FRAME_PADDING = { top: 60, bottom: 40, left: 40, right: 76 };
const NO_TRACE: Position[][] = [];

const CARD_HALF_WIDTH = 124;
const CARD_HEIGHT = 150;

function VehicleCard({ vehicle }: { vehicle: LiveVehicle }) {
  const isFr = appLanguage() === 'fr';
  const text = tx(isFr).followLine;
  const [journey, setJourney] = useState<LiveJourney | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => getLiveJourney(vehicle.id)
      .then(next => { if (active) setJourney(next); })
      .catch(() => {});
    void load();
    const timer = window.setInterval(load, POLL_MS);
    return () => { active = false; window.clearInterval(timer); };
  }, [vehicle.id]);

  const time = journey?.nextStop?.time
    ? new Date(journey.nextStop.time).toLocaleTimeString(isFr ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
    : null;

  return (
    <div className="absolute bottom-full left-1/2 mb-3 w-56 -translate-x-1/2 cursor-default rounded-2xl border border-gray-700 bg-slate-900/95 px-3.5 py-3 text-left shadow-xl">
      {journey?.destination && <p className="text-sm font-bold leading-snug text-white">{journey.destination}</p>}
      {journey?.nextStop && (
        <p className="mt-0.5 text-xs leading-snug text-slate-300">
          {text.nextStop(journey.nextStop.name)}{time && ` · ${time}`}
        </p>
      )}
      {vehicle.number && <p className="mt-0.5 text-xs text-slate-300">{text.vehicleNumber(vehicle.number)}</p>}
      <p className="mt-1.5 text-[0.6875rem] leading-snug text-slate-400">
        {vehicle.gps ? text.gpsPosition : text.scheduledPosition}
        {' · '}
        <a href={BUS_TRACKER_URL} target="_blank" rel="noopener noreferrer" className="underline">Bus Tracker</a>
      </p>
    </div>
  );
}

function VehicleMarker({ vehicle, line, trace, selected, onSelect }: {
  vehicle: LiveVehicle;
  line: AllLinesLine;
  trace: Position[][];
  selected: boolean;
  onSelect: () => void;
}) {
  const [targetLon, targetLat] = useMemo(() => snapToTrace([vehicle.lon, vehicle.lat], trace), [vehicle.lon, vehicle.lat, trace]);
  const { markerRef, start } = useGlidingMarker(targetLat, targetLon, POLL_MS, FRAME_MS, trace);
  const style = resolveLineStyle(line.id, line.color, line.textColor);
  const round = isRoundBadge(line);

  return (
    <Marker
      ref={markerRef}
      longitude={start[0]}
      latitude={start[1]}
      anchor="center"
      style={{ zIndex: selected ? 3 : 2, cursor: 'pointer' }}
      onClick={event => {
        event.originalEvent.stopPropagation();
        onSelect();
      }}
    >
      <div className="relative h-8 w-8">
        {vehicle.bearing !== null && (
          <span
            aria-hidden
            className="absolute inset-0"
            style={{ transform: `rotate(calc(${vehicle.bearing}deg - var(${BEARING_VAR}, 0deg)))` }}
          >
            <span
              className="absolute left-1/2 -translate-x-1/2"
              style={{ top: round ? -7 : -10, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderBottom: '8px solid #ffffff' }}
            />
          </span>
        )}
        <span
          className={`absolute inset-0 flex items-center justify-center border-2 border-white font-extrabold leading-none ${
            round ? 'rounded-full' : 'rounded-lg'
          } ${line.shortName.length >= 4 ? 'text-[0.5625rem]' : 'text-[0.6875rem]'}`}
          style={{ ...style, boxShadow: '0 2px 8px rgba(0,0,0,0.45)' }}
        >
          {line.shortName}
        </span>
        {vehicle.gps && (
          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-green-500" />
        )}
        {selected && <VehicleCard vehicle={vehicle} />}
      </div>
    </Marker>
  );
}

export function FollowedLineLayer({ shape, beforeId, hidden = false }: {
  shape: FollowedLineShape | null;
  beforeId?: string;
  hidden?: boolean;
}) {
  const { line, vehicles } = useSyncExternalStore(subscribeFollowedLine, getFollowedLine);
  const { current: map } = useMap();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const framedRef = useRef<string | null>(null);
  const lineId = line?.id ?? null;

  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    const onRotate = () => container.style.setProperty(BEARING_VAR, `${map.getBearing()}deg`);
    onRotate();
    const onClick = () => setSelectedId(null);
    map.on('rotate', onRotate);
    map.on('click', onClick);
    return () => { map.off('rotate', onRotate); map.off('click', onClick); };
  }, [map]);

  const parts = useMemo(
    () => (shape ? traceParts(shape.geometry.geojson.features) : null),
    [shape],
  );

  // Au choix d'une ligne, la carte montre tout son tracé, ou ses véhicules si elle n'en a pas
  useEffect(() => {
    if (!lineId) { framedRef.current = null; return; }
    if (!map || hidden || !parts || framedRef.current === lineId) return;
    const points = parts.length > 0 ? parts.flat() : vehicles.map(({ lon, lat }): Position => [lon, lat]);
    if (points.length === 0) return;
    framedRef.current = lineId;
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lon, lat] of points) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
    map.fitBounds([[west, south], [east, north]], { padding: FRAME_PADDING, maxZoom: 14, duration: 1000 });
  }, [map, hidden, lineId, parts, vehicles]);

  const select = (vehicle: LiveVehicle) => {
    if (vehicle.id === selectedId) { setSelectedId(null); return; }
    setSelectedId(vehicle.id);
    if (!map) return;
    // Garde la fiche entière à l'écran quand le véhicule est près du bord
    const { x, y } = map.project([vehicle.lon, vehicle.lat]);
    const width = map.getContainer().clientWidth;
    const dx = Math.min(0, x - CARD_HALF_WIDTH) + Math.max(0, x + CARD_HALF_WIDTH - width);
    const dy = Math.min(0, y - CARD_HEIGHT);
    if (dx !== 0 || dy !== 0) map.panBy([dx, dy], { duration: 300 });
  };

  if (!line || hidden) return null;

  return (
    <>
      {shape && beforeId && (
        <Source id="followed-line" type="geojson" data={shape.geometry.geojson}>
          <Layer
            id="followed-line-casing"
            type="line"
            beforeId={beforeId}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#ffffff', 'line-width': 12, 'line-opacity': 0.6 }}
          />
          <Layer
            id="followed-line-trace"
            type="line"
            beforeId={beforeId}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': shape.color, 'line-width': 7, 'line-opacity': 0.95 }}
          />
        </Source>
      )}
      {vehicles.map(vehicle => (
        <VehicleMarker
          key={vehicle.id}
          vehicle={vehicle}
          line={line}
          trace={parts ?? NO_TRACE}
          selected={vehicle.id === selectedId}
          onSelect={() => select(vehicle)}
        />
      ))}
    </>
  );
}
