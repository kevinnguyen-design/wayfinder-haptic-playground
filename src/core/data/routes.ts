import type { RunnerOptions } from '../route';
import type { Point } from '../types';

export interface PresetRoute {
  viewBox: { width: number; height: number };
  points: readonly Point[];
  options: RunnerOptions;
}

export const DEFAULT_ROUTE: PresetRoute = Object.freeze({
  viewBox: { width: 360, height: 480 },
  options: {
    speed: 40,
    lookaheadUnits: 40,
    wanderAt: [260],
  },
  points: Object.freeze([
    { x: 180, y: 440 }, // start
    { x: 180, y: 320 }, // turn-left (-90 deg) at 2.0s
    { x: 60, y: 320 }, // turn-right (+90 deg) at 5.0s; wanderAt 260 fires off-route at 6.5s
    { x: 60, y: 210 }, // continue (0 deg) at 7.75s
    { x: 60, y: 100 }, // slight-right (+36.87 deg) at 10.5s
    { x: 120, y: 20 }, // turn-right (+53.13 deg) at 13.0s
    { x: 240, y: 20 }, // turn-right (+90 deg) at 16.0s
    { x: 240, y: 170 }, // slight-left (-36.87 deg) at 19.75s
    { x: 300, y: 250 }, // u-turn (143.13 deg) at 22.25s
    { x: 300, y: 80 }, // arrive at 27.5s
  ]),
});
