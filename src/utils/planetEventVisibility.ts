import { equatorialToHorizontal, getLSTDeg } from './astronomy';
import { getSolarSystemBodies } from './solarSystem';

export interface PlanetEventObservability {
  observable: boolean;
  planetAltDeg: number;
  sunAltDeg: number;
  reasonKo: string;
}

const INFERIOR_IDS = new Set(['Mercury', 'Venus']);

/**
 * Determine whether a planetary event at `timestampMs` is observable
 * from the observer's site (`latDeg`, `lonDeg`).
 * - Superior planets (Mars, Jupiter, Saturn, Uranus, Neptune): planet > 0° AND Sun < -6° (civil twilight or darker).
 * - Inferior planets (Mercury, Venus): planet > 0° AND Sun < 0° (below horizon).
 */
export function checkPlanetEventObservability(
  planetId: string,
  timestampMs: number,
  latDeg: number,
  lonDeg: number
): PlanetEventObservability {
  const bodies = getSolarSystemBodies(timestampMs);
  const sun = bodies.find((b) => b.id === 'Sun');
  const planet = bodies.find((b) => b.id === planetId);

  if (!sun || !planet) {
    return {
      observable: true,
      planetAltDeg: 0,
      sunAltDeg: -18,
      reasonKo: '관측 가능',
    };
  }

  const lst = getLSTDeg(timestampMs, lonDeg);
  const sunAltDeg = equatorialToHorizontal(sun.ra, sun.dec, lst, latDeg).altDeg;
  const planetAltDeg = equatorialToHorizontal(planet.ra, planet.dec, lst, latDeg).altDeg;

  const isInferior = INFERIOR_IDS.has(planetId);
  const sunLimit = isInferior ? 0 : -6;
  const isDarkEnough = sunAltDeg < sunLimit;
  const isAboveHorizon = planetAltDeg > 0;
  const observable = isDarkEnough && isAboveHorizon;

  let reasonKo = '관측 가능';
  if (!isAboveHorizon && !isDarkEnough) {
    reasonKo = '낮 · 지평선 아래';
  } else if (!isAboveHorizon) {
    reasonKo = '지평선 아래';
  } else if (!isDarkEnough) {
    reasonKo = '주간(낮)';
  }

  return {
    observable,
    planetAltDeg,
    sunAltDeg,
    reasonKo,
  };
}
