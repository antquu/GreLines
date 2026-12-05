import { CITY_SITE } from '../site';
import type { PropKind } from './propModels';

export const LANDMARK_MIN_ZOOM = 12.8;

type Piece = { kind: PropKind; px: number; dx?: number; dy?: number; facing?: number };

export type Landmark = { name: string; lat: number; lng: number; pieces: Piece[] };

const GRENOBLE: Landmark[] = [
  {
    name: 'Place Grenette',
    lat: 45.19035,
    lng: 5.72765,
    pieces: [
      { kind: 'treeDecorated', px: 96 },
      { kind: 'presentA', px: 30, dx: 36, dy: 6 },
      { kind: 'presentRound', px: 26, dx: -34, dy: 8 },
      { kind: 'presentLong', px: 24, dx: 10, dy: 22 },
    ],
  },
  {
    name: 'Bastille',
    lat: 45.1987,
    lng: 5.7249,
    pieces: [
      { kind: 'reindeer', px: 62, dx: -30, dy: -4, facing: 0.6 },
      { kind: 'reindeer', px: 56, dx: 26, dy: -10, facing: 0.8 },
      { kind: 'sled', px: 46, dx: -2, dy: 22, facing: 0.5 },
      { kind: 'presentB', px: 20, dx: 4, dy: 10 },
    ],
  },
  {
    name: 'Gare de Grenoble',
    lat: 45.19152,
    lng: 5.71446,
    pieces: [
      { kind: 'train', px: 60, facing: -0.7 },
      { kind: 'presentB', px: 22, dx: 38, dy: 12 },
      { kind: 'presentRound', px: 19, dx: -36, dy: 14 },
    ],
  },
  {
    name: 'Place Victor Hugo',
    lat: 45.1887,
    lng: 5.7247,
    pieces: [
      { kind: 'snowmanHat', px: 70 },
      { kind: 'lantern', px: 40, dx: 34, dy: 6 },
      { kind: 'lantern', px: 40, dx: -34, dy: 6 },
    ],
  },
  {
    name: 'Parc Paul Mistral',
    lat: 45.18545,
    lng: 5.7369,
    pieces: [
      { kind: 'treeA', px: 82, dx: -28 },
      { kind: 'treeB', px: 72, dx: 28, dy: 8 },
      { kind: 'snowman', px: 52, dx: 0, dy: 24 },
    ],
  },
  {
    name: 'Place Notre-Dame',
    lat: 45.1926,
    lng: 5.7305,
    pieces: [
      { kind: 'candyCane', px: 58, dx: -18 },
      { kind: 'gingerbread', px: 48, dx: 20, dy: 6 },
    ],
  },
  {
    name: 'Campus',
    lat: 45.1916,
    lng: 5.7679,
    pieces: [
      { kind: 'snowman', px: 58, dx: -20 },
      { kind: 'gingerbread', px: 44, dx: 22, dy: 6 },
      { kind: 'presentA', px: 20, dx: 4, dy: 22 },
    ],
  },
];

export const LANDMARKS: Landmark[] = CITY_SITE ? [] : GRENOBLE;
