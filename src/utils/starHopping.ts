import {
  ObjectNameLanguage,
  Star,
  StarHopAnchor,
  StarHopGuideStarRef,
  StarHopLeg,
  StarHopNode,
  StarHopPattern,
  StarHopRenderContext,
  StarHopRoute,
  ThemeMode,
} from '../types/astronomy';
import {
  angularDistanceDeg,
  DEG2RAD,
  getCompassDirection,
  getStereographicRadiusPx,
  positionAngleDeg,
  ProjectionParams,
  projectStereographicRaw,
  RAD2DEG,
} from './astronomy';
import { formatObjectDisplayName } from './catalogNames';

function toUnitVec(raDeg: number, decDeg: number): [number, number, number] {
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const cosDec = Math.cos(dec);
  return [cosDec * Math.cos(ra), cosDec * Math.sin(ra), Math.sin(dec)];
}

function angleDegFromVec(
  a: [number, number, number],
  b: [number, number, number]
): number {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(dot) * RAD2DEG;
}

function formatHopStarLabel(star: Star, lang: ObjectNameLanguage): string {
  const proper = formatObjectDisplayName(star.koName, star.name, '', lang);
  if (proper) {
    return star.bayer ? `${proper} (${star.bayer})` : proper;
  }
  if (star.bayer) return star.bayer;
  if (star.flamsteed) return star.flamsteed;
  return star.hip ? `HIP ${star.hip}` : star.id;
}

function formatHintStarName(star: Star, lang: ObjectNameLanguage): string {
  const proper = formatObjectDisplayName(star.koName, star.name, '', lang);
  const magStr = `${star.mag.toFixed(1)}m`;
  if (proper) return `${proper}(${magStr})`;
  if (star.bayer) return `${star.bayer}(${magStr})`;
  if (star.flamsteed) return `${star.flamsteed}(${magStr})`;
  return lang === 'en' ? `${magStr} star` : `${magStr} 별`;
}

function formatShortNodeName(node: StarHopNode): string {
  return node.label.replace(/\s*\([^)]*\)\s*$/, '').trim() || node.label;
}

function signedAngleDiffDeg(targetPa: number, refPa: number): number {
  let d = ((refPa - targetPa + 540) % 360) - 180;
  if (d <= -180) d += 360;
  return d;
}

function formatFractionHint(ratio: number, lang: ObjectNameLanguage): string {
  if (lang === 'en') {
    if (ratio >= 0.2 && ratio <= 0.29) return '1/4 way';
    if (ratio >= 0.3 && ratio <= 0.39) return '1/3 way';
    if (ratio >= 0.43 && ratio <= 0.57) return 'halfway';
    if (ratio >= 0.61 && ratio <= 0.72) return '2/3 way';
    if (ratio >= 0.73 && ratio <= 0.82) return '3/4 way';
    return `${Math.round(ratio * 100)}% way`;
  }
  if (ratio >= 0.2 && ratio <= 0.29) return '약 1/4 지점';
  if (ratio >= 0.3 && ratio <= 0.39) return '약 1/3 지점';
  if (ratio >= 0.43 && ratio <= 0.57) return '절반(1/2) 지점';
  if (ratio >= 0.61 && ratio <= 0.72) return '약 2/3 지점';
  if (ratio >= 0.73 && ratio <= 0.82) return '약 3/4 지점';
  return `약 ${Math.round(ratio * 100)}% 지점`;
}

function classifyTriangleShape(
  d1: number,
  d2: number,
  d3: number,
  lang: ObjectNameLanguage
): string {
  const sides = [d1, d2, d3].sort((a, b) => a - b);
  const [s0, s1, s2] = sides;
  const cosMax = Math.max(
    -1,
    Math.min(1, (s0 * s0 + s1 * s1 - s2 * s2) / Math.max(1e-6, 2 * s0 * s1))
  );
  const maxAng = Math.acos(cosMax) * RAD2DEG;
  if (maxAng >= 79 && maxAng <= 102) {
    return lang === 'en' ? 'right triangle' : '직각삼각';
  }
  if (s2 / Math.max(1e-5, s0) <= 1.24) {
    return lang === 'en' ? 'equilateral triangle' : '정삼각';
  }
  if (Math.abs(s1 - s0) / Math.max(1e-5, s1) <= 0.14 || Math.abs(s2 - s1) / Math.max(1e-5, s2) <= 0.14) {
    return lang === 'en' ? 'isosceles triangle' : '이등변삼각';
  }
  return lang === 'en' ? 'triangle' : '삼각';
}

function formatShortHopDeg(deg: number): string {
  if (deg >= 1.0) return `${deg.toFixed(1)}°`;
  const arcmin = deg * 60;
  if (arcmin >= 1.0) return `${arcmin.toFixed(0)}′`;
  return `${Math.round(arcmin * 60)}″`;
}

interface CandidateStar {
  star: Star;
  vec: [number, number, number];
  dStart: number;
  dTarget: number;
}

/**
 * Computes a manual telescope Star Hopping route from a starting bright star to a target DSO
 * using Dijkstra shortest-cost pathfinding over intermediate bright/finder-visible stars,
 * and detects local geometric star patterns (triangles & guide pairs) along each hop.
 */
export function computeStarHopRoute(
  start: StarHopAnchor,
  target: StarHopAnchor,
  brightStars: Star[],
  deepStars: Star[],
  finderFovDeg = 6.0,
  eyepieceFovDeg = 1.0,
  nameLang: ObjectNameLanguage = 'ko'
): StarHopRoute {
  const safeFinderFov = Math.max(1.5, Math.min(15, finderFovDeg || 6.0));
  const safeEyepieceFov = Math.max(0.15, Math.min(5, eyepieceFovDeg || 1.0));
  const startVec = toUnitVec(start.raDeg, start.decDeg);
  const targetVec = toUnitVec(target.raDeg, target.decDeg);
  const directSepDeg = angleDegFromVec(startVec, targetVec);

  const startNode: StarHopNode = {
    id: `start:${start.id}`,
    kind: 'start',
    raDeg: start.raDeg,
    decDeg: start.decDeg,
    label: start.label,
    mag: start.mag,
    bayer: start.bayer,
  };
  const targetNode: StarHopNode = {
    id: `target:${target.id}`,
    kind: 'target',
    raDeg: target.raDeg,
    decDeg: target.decDeg,
    label: target.label,
    mag: target.mag,
    bayer: target.bayer,
  };

  if (directSepDeg <= 0.15) {
    const paDeg = positionAngleDeg(start.raDeg, start.decDeg, target.raDeg, target.decDeg);
    const compass = getCompassDirection(paDeg, nameLang);
    const epSteps = directSepDeg / safeEyepieceFov;
    return {
      start,
      target,
      nodes: [startNode, targetNode],
      legs: [
        {
          from: startNode,
          to: targetNode,
          sepDeg: directSepDeg,
          paDeg,
          compass,
          finderSteps: directSepDeg / safeFinderFov,
          eyepieceSteps: epSteps,
          recommendedOptic: 'eyepiece',
          directionHint:
            nameLang === 'en'
              ? `Same eyepiece field — nudge ${formatShortHopDeg(directSepDeg)} ${compass}`
              : `같은 아이피스 시야 내 · ${compass} 방향으로 ${formatShortHopDeg(directSepDeg)} 미세 이동`,
        },
      ],
      patterns: [],
      totalHopDeg: directSepDeg,
      directSepDeg,
      finderFovDeg: safeFinderFov,
      eyepieceFovDeg: safeEyepieceFov,
    };
  }

  // Elliptical corridor around the geodesic from start -> target
  const corridorSlack = Math.min(4.8, Math.max(1.2, directSepDeg * 0.34));
  const maxCorridorSum = directSepDeg + corridorSlack;
  const minClearance = Math.min(0.18, directSepDeg * 0.1);

  const candidates: CandidateStar[] = [];
  const seenHip = new Set<number>();

  const collectFrom = (list: Star[], maxMag: number, limit: number) => {
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.mag > maxMag) break;
      if (s.hip && seenHip.has(s.hip)) continue;
      // Fast dec pre-filter
      const minDec = Math.min(start.decDeg, target.decDeg) - (directSepDeg * 0.65 + 4);
      const maxDec = Math.max(start.decDeg, target.decDeg) + (directSepDeg * 0.65 + 4);
      if (s.dec < minDec || s.dec > maxDec) continue;

      const vec = toUnitVec(s.ra, s.dec);
      const dStart = angleDegFromVec(startVec, vec);
      if (dStart < minClearance || dStart > maxCorridorSum) continue;
      const dTarget = angleDegFromVec(targetVec, vec);
      if (dTarget < minClearance || dStart + dTarget > maxCorridorSum) continue;

      if (s.hip) seenHip.add(s.hip);
      candidates.push({ star: s, vec, dStart, dTarget });
      if (candidates.length >= limit) break;
    }
  };

  // Prefer bright stars first (naked eye & binoculars), add finder stars (<= 7.6m) for shorter hops or sparse skies
  const primaryMagCap = directSepDeg > 18 ? 5.2 : directSepDeg > 8 ? 5.8 : 6.0;
  collectFrom(brightStars, primaryMagCap, 110);
  if (directSepDeg < 10 || candidates.length < 18) {
    collectFrom(deepStars, directSepDeg < 4 ? 7.9 : 7.3, 145);
  }

  // Score and cap candidate pool so Dijkstra stays under ~1-2ms
  candidates.sort((a, b) => {
    const scoreA = a.star.mag * 1.15 + (a.dStart + a.dTarget - directSepDeg) * 1.4;
    const scoreB = b.star.mag * 1.15 + (b.dStart + b.dTarget - directSepDeg) * 1.4;
    return scoreA - scoreB;
  });
  const pool = candidates.slice(0, 120);

  const nodes: StarHopNode[] = [
    startNode,
    ...pool.map((c) => ({
      id: c.star.hip ? `hip:${c.star.hip}` : c.star.id,
      kind: 'waypoint' as const,
      raDeg: c.star.ra,
      decDeg: c.star.dec,
      label: formatHopStarLabel(c.star, nameLang),
      mag: c.star.mag,
      bayer: c.star.bayer || c.star.flamsteed,
      hip: c.star.hip,
    })),
    targetNode,
  ];
  const vecs: [number, number, number][] = [startVec, ...pool.map((c) => c.vec), targetVec];
  const distToTarget: number[] = [directSepDeg, ...pool.map((c) => c.dTarget), 0];

  const N = nodes.length;
  const targetIdx = N - 1;

  // Comfortable finder-scope hop size
  const comfortableStep = Math.max(
    1.2,
    Math.min(safeFinderFov * 0.78, Math.max(2.2, directSepDeg * 0.55))
  );
  const hardMaxStep = Math.max(comfortableStep * 1.85, Math.min(14, directSepDeg * 0.92));

  const runDijkstra = (maxEdgeDeg: number): number[] | null => {
    const dist = new Float64Array(N);
    dist.fill(Infinity);
    const prev = new Int32Array(N);
    prev.fill(-1);
    const visited = new Uint8Array(N);
    dist[0] = 0;

    for (let iter = 0; iter < N; iter++) {
      let u = -1;
      let bestD = Infinity;
      for (let i = 0; i < N; i++) {
        if (!visited[i] && dist[i] < bestD) {
          bestD = dist[i];
          u = i;
        }
      }
      if (u === -1 || u === targetIdx) break;
      visited[u] = 1;

      for (let v = 1; v < N; v++) {
        if (visited[v] || v === u) continue;
        // Require forward-ish progress toward target to prevent zigzag loops
        if (v !== targetIdx && distToTarget[v] > distToTarget[u] + Math.min(1.4, directSepDeg * 0.14)) {
          continue;
        }
        const sep = angleDegFromVec(vecs[u], vecs[v]);
        const isDirectStartToTarget = u === 0 && v === targetIdx;
        if (!isDirectStartToTarget && sep > maxEdgeDeg) continue;

        let edgeCost = sep;

        if (isDirectStartToTarget) {
          // Gently encourage using bright intermediate landmarks when span exceeds ~45% of finder FOV
          if (directSepDeg > Math.max(1.6, safeFinderFov * 0.42) && pool.length > 0) {
            edgeCost = sep * 1.48 + 1.4;
          }
        } else {
          // Prefer hops within comfortable finder-scope step
          if (sep > comfortableStep) {
            const over = sep - comfortableStep;
            edgeCost += over * over * 0.35 + over * 0.45;
          }
          // Penalize tiny micro-hops that clutter the chart
          if (sep < Math.min(0.45, directSepDeg * 0.12)) {
            edgeCost += 0.85;
          }
          // Prefer bright, easily recognizable intermediate stars
          if (v !== targetIdx) {
            const m = nodes[v].mag ?? 6.5;
            const magPenalty = Math.max(0, m - 2.2) * 0.42 + (m > 5.8 ? (m - 5.8) * 0.9 : 0);
            edgeCost += magPenalty + 0.36; // small per-hop overhead keeps route clean (2..6 hops)
          } else {
            // Final approach into target DSO: bonus when last waypoint is close to target (within eyepiece/finder)
            if (sep <= safeEyepieceFov * 1.4) {
              edgeCost *= 0.86;
            }
          }
        }

        const cand = dist[u] + edgeCost;
        if (cand < dist[v]) {
          dist[v] = cand;
          prev[v] = u;
        }
      }
    }

    if (!Number.isFinite(dist[targetIdx])) return null;
    const path: number[] = [];
    let cur = targetIdx;
    while (cur !== -1) {
      path.push(cur);
      cur = prev[cur];
    }
    path.reverse();
    return path;
  };

  const chosenIdx = runDijkstra(hardMaxStep) ?? [0, targetIdx];
  const chosenNodes = chosenIdx.map((idx) => ({ ...nodes[idx] }));

  // Build legs
  const legs: StarHopLeg[] = [];
  let totalHopDeg = 0;
  for (let i = 0; i < chosenNodes.length - 1; i++) {
    const from = chosenNodes[i];
    const to = chosenNodes[i + 1];
    const sepDeg = angularDistanceDeg(from.raDeg, from.decDeg, to.raDeg, to.decDeg);
    const paDeg = positionAngleDeg(from.raDeg, from.decDeg, to.raDeg, to.decDeg);
    const finderSteps = sepDeg / safeFinderFov;
    const eyepieceSteps = sepDeg / safeEyepieceFov;
    const recommendedOptic: 'finder' | 'eyepiece' | 'both' =
      sepDeg <= safeEyepieceFov * 1.15
        ? 'eyepiece'
        : sepDeg <= safeEyepieceFov * 2.4 && sepDeg <= safeFinderFov * 0.55
        ? 'both'
        : 'finder';
    totalHopDeg += sepDeg;
    legs.push({
      from,
      to,
      sepDeg,
      paDeg,
      compass: getCompassDirection(paDeg, nameLang),
      finderSteps,
      eyepieceSteps,
      recommendedOptic,
    });
  }

  // Deduplicated local star pool for pattern detection & visual direction hints
  const hintPool: Star[] = [];
  const seenHintHip = new Set<number>();
  const seenHintId = new Set<string>();
  const addHintStars = (list: Star[], maxMag: number) => {
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.mag > maxMag) break;
      if (s.hip) {
        if (seenHintHip.has(s.hip)) continue;
        seenHintHip.add(s.hip);
      } else {
        if (seenHintId.has(s.id)) continue;
        seenHintId.add(s.id);
      }
      hintPool.push(s);
    }
  };
  addHintStars(brightStars, 6.5);
  addHintStars(deepStars, 8.8);

  const brightBeaconPool = brightStars.filter((s) => s.mag <= 4.1);

  // Detect recognizable local star patterns (triangles or guide pairs) around intermediate waypoints & target DSO
  const patterns: StarHopPattern[] = [];
  const patternMetaByNodeId = new Map<
    string,
    {
      kind: 'triangle' | 'pair';
      shapeLabel: string;
      starLabels: string[];
      pairDistDeg?: number;
    }
  >();
  const chosenNodeHips = new Set<number>(
    chosenNodes.map((n) => n.hip).filter((h): h is number => h !== undefined)
  );

  const patternTargets = chosenNodes
    .map((n, idx) => ({ n, idx }))
    .filter(({ n }) => n.kind === 'waypoint' || n.kind === 'target')
    .slice(0, 5);

  for (const { n: wp, idx } of patternTargets) {
    const wpVec = toUnitVec(wp.raDeg, wp.decDeg);
    const prevLegSep = legs[idx - 1]?.sepDeg ?? 2.0;
    const nextLegSep = legs[idx]?.sepDeg ?? prevLegSep;
    const isTargetNode = wp.kind === 'target';
    const localRadius = isTargetNode
      ? Math.max(0.35, Math.min(1.65, Math.max(safeEyepieceFov * 0.95, prevLegSep * 0.55)))
      : Math.max(0.75, Math.min(2.6, Math.min(prevLegSep, nextLegSep) * 0.72));
    const minRadius = Math.min(isTargetNode ? 0.06 : 0.18, localRadius * 0.18);
    const patMaxMag = isTargetNode ? (localRadius <= 1.0 ? 8.6 : 7.6) : directSepDeg < 10 ? 7.5 : 6.2;

    const nearby: { star: Star; vec: [number, number, number]; d: number }[] = [];
    for (let i = 0; i < hintPool.length; i++) {
      const s = hintPool[i];
      if (s.mag > patMaxMag) continue;
      if (s.hip && chosenNodeHips.has(s.hip)) continue;
      if (Math.abs(s.dec - wp.decDeg) > localRadius + 0.2) continue;
      const sv = toUnitVec(s.ra, s.dec);
      const d = angleDegFromVec(wpVec, sv);
      if (d < minRadius || d > localRadius) continue;
      nearby.push({ star: s, vec: sv, d });
      if (nearby.length >= 20) break;
    }

    if (nearby.length === 0) continue;
    nearby.sort((a, b) => a.star.mag + a.d * 0.9 - (b.star.mag + b.d * 0.9));
    const topNear = nearby.slice(0, 8);

    // Search for a well-proportioned pointer triangle (wp + 2 bright nearby stars)
    let bestTri: {
      a: (typeof topNear)[number];
      b: (typeof topNear)[number];
      ab: number;
      score: number;
    } | null = null;
    for (let i = 0; i < topNear.length; i++) {
      for (let j = i + 1; j < topNear.length; j++) {
        const a = topNear[i];
        const b = topNear[j];
        const ab = angleDegFromVec(a.vec, b.vec);
        if (ab < minRadius || ab > localRadius * 1.45) continue;
        // Law of cosines at waypoint to reject degenerate flat triangles (< 25° or > 140°)
        const cosAngle = Math.max(
          -1,
          Math.min(1, (a.d * a.d + b.d * b.d - ab * ab) / Math.max(1e-6, 2 * a.d * b.d))
        );
        const angleDeg = Math.acos(cosAngle) * RAD2DEG;
        if (angleDeg < 26 || angleDeg > 138) continue;
        const score = a.star.mag + b.star.mag + (a.d + b.d + ab) * 0.45;
        if (!bestTri || score < bestTri.score) {
          bestTri = { a, b, ab, score };
        }
      }
    }

    if (bestTri) {
      const shape = classifyTriangleShape(bestTri.a.d, bestTri.b.d, bestTri.ab, nameLang);
      const patLabel = nameLang === 'en' ? `${shape} pattern` : `${shape} 패턴`;
      wp.patternHint = patLabel;
      patternMetaByNodeId.set(wp.id, {
        kind: 'triangle',
        shapeLabel: shape,
        starLabels: [
          formatHintStarName(bestTri.a.star, nameLang),
          formatHintStarName(bestTri.b.star, nameLang),
        ],
      });
      patterns.push({
        kind: 'triangle',
        waypointId: wp.id,
        label: patLabel,
        vertices: [
          { raDeg: wp.raDeg, decDeg: wp.decDeg, label: wp.label, mag: wp.mag },
          {
            raDeg: bestTri.a.star.ra,
            decDeg: bestTri.a.star.dec,
            label: formatHopStarLabel(bestTri.a.star, nameLang),
            mag: bestTri.a.star.mag,
          },
          {
            raDeg: bestTri.b.star.ra,
            decDeg: bestTri.b.star.dec,
            label: formatHopStarLabel(bestTri.b.star, nameLang),
            mag: bestTri.b.star.mag,
          },
        ],
      });
    } else if (topNear[0] && topNear[0].d <= localRadius * 0.8) {
      const patLabel = nameLang === 'en' ? 'Guide Pair' : '길잡이 쌍성';
      wp.patternHint = patLabel;
      patternMetaByNodeId.set(wp.id, {
        kind: 'pair',
        shapeLabel: patLabel,
        starLabels: [formatHintStarName(topNear[0].star, nameLang)],
        pairDistDeg: topNear[0].d,
      });
      patterns.push({
        kind: 'pair',
        waypointId: wp.id,
        label: patLabel,
        vertices: [
          { raDeg: wp.raDeg, decDeg: wp.decDeg, label: wp.label, mag: wp.mag },
          {
            raDeg: topNear[0].star.ra,
            decDeg: topNear[0].star.dec,
            label: formatHopStarLabel(topNear[0].star, nameLang),
            mag: topNear[0].star.mag,
          },
        ],
      });
    }
  }

  // Generate finder / eyepiece directional & arrival hints for every leg
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const fromVec = toUnitVec(leg.from.raDeg, leg.from.decDeg);
    const toVec = toUnitVec(leg.to.raDeg, leg.to.decDeg);
    const isEp = leg.recommendedOptic === 'eyepiece';
    const opticWord =
      nameLang === 'en'
        ? isEp
          ? 'Eyepiece'
          : 'Finder'
        : isEp
        ? '아이피스'
        : '파인더';
    const fovRadius = isEp
      ? Math.max(0.4, safeEyepieceFov * 0.56)
      : Math.max(1.2, safeFinderFov * 0.55);
    const fovMagCap = isEp ? 8.6 : 7.0;
    const fromShort = formatShortNodeName(leg.from);

    interface FieldStarCandidate {
      star: Star;
      dFrom: number;
      dTo: number;
      paFrom: number;
      dPa: number;
      absDPa: number;
    }

    const fovStars: FieldStarCandidate[] = [];
    const searchR = Math.max(fovRadius, Math.min(safeFinderFov * 0.85, leg.sepDeg * 0.95));
    for (let k = 0; k < hintPool.length; k++) {
      const s = hintPool[k];
      if (s.mag > fovMagCap) continue;
      if (Math.abs(s.dec - leg.from.decDeg) > searchR + 0.3) continue;
      const sv = toUnitVec(s.ra, s.dec);
      const dFrom = angleDegFromVec(fromVec, sv);
      if (dFrom < 0.05 || dFrom > searchR) continue;
      const dTo = angleDegFromVec(toVec, sv);
      if (dTo < 0.05) continue;
      if (leg.from.hip && s.hip === leg.from.hip) continue;
      if (leg.to.hip && s.hip === leg.to.hip) continue;
      const paFrom = positionAngleDeg(leg.from.raDeg, leg.from.decDeg, s.ra, s.dec);
      const dPa = signedAngleDiffDeg(leg.paDeg, paFrom);
      fovStars.push({ star: s, dFrom, dTo, paFrom, dPa, absDPa: Math.abs(dPa) });
    }

    // Also search bright wide-sky beacons (<= 4.1m) within 24° for naked-eye / finder line-up
    const beaconsAhead: FieldStarCandidate[] = [];
    const beaconsBehind: FieldStarCandidate[] = [];
    for (let k = 0; k < brightBeaconPool.length; k++) {
      const s = brightBeaconPool[k];
      if (leg.from.hip && s.hip === leg.from.hip) continue;
      if (leg.to.hip && s.hip === leg.to.hip) continue;
      if (Math.abs(s.dec - leg.from.decDeg) > 25) continue;
      const sv = toUnitVec(s.ra, s.dec);
      const dFrom = angleDegFromVec(fromVec, sv);
      if (dFrom < Math.max(0.4, leg.sepDeg * 0.45) || dFrom > 24) continue;
      const dTo = angleDegFromVec(toVec, sv);
      if (dTo < 0.12) continue;
      const paFrom = positionAngleDeg(leg.from.raDeg, leg.from.decDeg, s.ra, s.dec);
      const dPa = signedAngleDiffDeg(leg.paDeg, paFrom);
      const absDPa = Math.abs(dPa);
      if (absDPa <= 15 && dFrom > leg.sepDeg * 1.12) {
        beaconsAhead.push({ star: s, dFrom, dTo, paFrom, dPa, absDPa });
      } else if (Math.abs(absDPa - 180) <= 15 && dFrom <= 18 && s.mag <= 3.6) {
        beaconsBehind.push({ star: s, dFrom, dTo, paFrom, dPa, absDPa });
      }
    }
    beaconsAhead.sort(
      (a, b) =>
        a.star.mag + a.absDPa * 0.16 + a.dFrom * 0.08 - (b.star.mag + b.absDPa * 0.16 + b.dFrom * 0.08)
    );
    beaconsBehind.sort(
      (a, b) =>
        a.star.mag + Math.abs(a.absDPa - 180) * 0.16 + a.dFrom * 0.1 -
        (b.star.mag + Math.abs(b.absDPa - 180) * 0.16 + b.dFrom * 0.1)
    );

    const guideStars: StarHopGuideStarRef[] = [];
    let directionHint = '';

    // 1) En-route stepping stone star directly along the leg (20%..85% of leg, <= 14° off axis)
    const enRoute = fovStars
      .filter(
        (c) =>
          c.absDPa <= 14 &&
          c.dFrom >= Math.max(0.1, leg.sepDeg * 0.18) &&
          c.dFrom <= leg.sepDeg * 0.86
      )
      .sort((a, b) => a.star.mag + a.absDPa * 0.18 - (b.star.mag + b.absDPa * 0.18));

    // 2) Gate between two FOV stars straddling the heading (flip-invariant!)
    const inFov = fovStars.filter((c) => c.dFrom <= fovRadius * 1.02);
    const leftSide = inFov
      .filter((c) => c.dPa < -6 && c.dPa > -54 && c.dFrom >= Math.min(0.15, fovRadius * 0.18))
      .sort((a, b) => a.star.mag + a.absDPa * 0.04 - (b.star.mag + b.absDPa * 0.04));
    const rightSide = inFov
      .filter((c) => c.dPa > 6 && c.dPa < 54 && c.dFrom >= Math.min(0.15, fovRadius * 0.18))
      .sort((a, b) => a.star.mag + a.absDPa * 0.04 - (b.star.mag + b.absDPa * 0.04));
    let bestGate: { l: FieldStarCandidate; r: FieldStarCandidate; score: number } | null = null;
    for (let li = 0; li < Math.min(4, leftSide.length); li++) {
      for (let ri = 0; ri < Math.min(4, rightSide.length); ri++) {
        const l = leftSide[li];
        const r = rightSide[ri];
        const span = Math.abs(r.dPa - l.dPa);
        if (span < 16 || span > 82) continue;
        const distRatio = Math.max(l.dFrom, r.dFrom) / Math.max(0.05, Math.min(l.dFrom, r.dFrom));
        if (distRatio > 2.6) continue;
        const score = l.star.mag + r.star.mag + Math.abs(l.dPa + r.dPa) * 0.08 + span * 0.02;
        if (!bestGate || score < bestGate.score) {
          bestGate = { l, r, score };
        }
      }
    }

    // 3) Direct forward pointer star inside FOV (<= 18° off axis)
    const forwardFov = inFov
      .filter((c) => c.absDPa <= 18 && c.dFrom >= Math.min(0.12, fovRadius * 0.16))
      .sort((a, b) => a.star.mag + a.absDPa * 0.14 - (b.star.mag + b.absDPa * 0.14));

    // 4) Opposite star inside FOV (180° behind heading)
    const oppositeFov = inFov
      .filter((c) => Math.abs(c.absDPa - 180) <= 18 && c.star.mag <= fovMagCap - 0.5)
      .sort(
        (a, b) =>
          a.star.mag + Math.abs(a.absDPa - 180) * 0.12 -
          (b.star.mag + Math.abs(b.absDPa - 180) * 0.12)
      );

    if (enRoute[0]) {
      const s = enRoute[0];
      const frac = formatFractionHint(s.dFrom / Math.max(0.05, leg.sepDeg), nameLang);
      const sLabel = formatHintStarName(s.star, nameLang);
      guideStars.push({
        raDeg: s.star.ra,
        decDeg: s.star.dec,
        label: sLabel,
        mag: s.star.mag,
        role: 'enroute',
      });
      directionHint =
        nameLang === 'en'
          ? `Pass ${sLabel} (${frac}) straight ahead in ${opticWord.toLowerCase()}`
          : `${opticWord} 시야 내 ${sLabel}을 지나 직진 (${frac})`;
    } else if (beaconsAhead[0] && beaconsAhead[0].star.mag <= 3.0) {
      const b = beaconsAhead[0];
      const frac = formatFractionHint(leg.sepDeg / b.dFrom, nameLang);
      const bLabel = formatHintStarName(b.star, nameLang);
      guideStars.push({
        raDeg: b.star.ra,
        decDeg: b.star.dec,
        label: bLabel,
        mag: b.star.mag,
        role: 'beacon',
      });
      directionHint =
        nameLang === 'en'
          ? `Head toward bright ${bLabel} (${frac})`
          : `밝은 별 ${bLabel} 방향 직선상 ${frac}`;
    } else if (forwardFov[0]) {
      const f = forwardFov[0];
      const fLabel = formatHintStarName(f.star, nameLang);
      guideStars.push({
        raDeg: f.star.ra,
        decDeg: f.star.dec,
        label: fLabel,
        mag: f.star.mag,
        role: 'beacon',
      });
      if (f.dFrom > leg.sepDeg * 1.15) {
        const frac = formatFractionHint(leg.sepDeg / f.dFrom, nameLang);
        directionHint =
          nameLang === 'en'
            ? `In ${opticWord.toLowerCase()}, head toward ${fLabel} (${frac})`
            : `${opticWord} 시야의 ${fLabel} 쪽 직선상 ${frac}`;
      } else {
        directionHint =
          nameLang === 'en'
            ? `In ${opticWord.toLowerCase()}, move toward ${fLabel} (${formatShortHopDeg(f.dFrom)})`
            : `${opticWord} 시야 내 ${fLabel}(${formatShortHopDeg(f.dFrom)}) 방향으로 이동`;
      }
    } else if (bestGate) {
      const lLabel = formatHintStarName(bestGate.l.star, nameLang);
      const rLabel = formatHintStarName(bestGate.r.star, nameLang);
      guideStars.push(
        {
          raDeg: bestGate.l.star.ra,
          decDeg: bestGate.l.star.dec,
          label: lLabel,
          mag: bestGate.l.star.mag,
          role: 'gate',
        },
        {
          raDeg: bestGate.r.star.ra,
          decDeg: bestGate.r.star.dec,
          label: rLabel,
          mag: bestGate.r.star.mag,
          role: 'gate',
        }
      );
      directionHint =
        nameLang === 'en'
          ? `Pass between ${lLabel} & ${rLabel} in ${opticWord.toLowerCase()}`
          : `${opticWord} 시야의 ${lLabel}·${rLabel} 두 별 사이로 통과`;
    } else if (beaconsAhead[0]) {
      const b = beaconsAhead[0];
      const frac = formatFractionHint(leg.sepDeg / b.dFrom, nameLang);
      const bLabel = formatHintStarName(b.star, nameLang);
      guideStars.push({
        raDeg: b.star.ra,
        decDeg: b.star.dec,
        label: bLabel,
        mag: b.star.mag,
        role: 'beacon',
      });
      directionHint =
        nameLang === 'en'
          ? `Line up toward ${bLabel} (${frac})`
          : `밝은 별 ${bLabel} 방향 직선상 ${frac}`;
    } else if (beaconsBehind[0] || oppositeFov[0]) {
      const opp = beaconsBehind[0] ?? oppositeFov[0];
      const oppLabel = formatHintStarName(opp.star, nameLang);
      guideStars.push({
        raDeg: opp.star.ra,
        decDeg: opp.star.dec,
        label: oppLabel,
        mag: opp.star.mag,
        role: 'beacon',
      });
      directionHint =
        nameLang === 'en'
          ? `Extend line from ${oppLabel} straight through ${fromShort}`
          : `${oppLabel} → ${fromShort} 연결선을 반대편으로 그대로 연장`;
    } else if (inFov.length > 0) {
      const ref = [...inFov].sort((a, b) => a.star.mag + a.dFrom * 0.4 - (b.star.mag + b.dFrom * 0.4))[0];
      const refLabel = formatHintStarName(ref.star, nameLang);
      const ang = Math.round(ref.absDPa);
      guideStars.push({
        raDeg: ref.star.ra,
        decDeg: ref.star.dec,
        label: refLabel,
        mag: ref.star.mag,
        role: 'pattern',
      });
      if (Math.abs(ang - 90) <= 20) {
        directionHint =
          nameLang === 'en'
            ? `In ${opticWord.toLowerCase()}, turn ~90° from ${refLabel} (${formatShortHopDeg(ref.dFrom)})`
            : `${opticWord} 시야의 ${refLabel}(${formatShortHopDeg(ref.dFrom)})과 직각(약 ${ang}°) 방향`;
      } else {
        directionHint =
          nameLang === 'en'
            ? `In ${opticWord.toLowerCase()}, offset ~${ang}° from ${refLabel} (${formatShortHopDeg(ref.dFrom)})`
            : `${opticWord} 시야의 ${refLabel}(${formatShortHopDeg(ref.dFrom)})에서 약 ${ang}° 꺾은 방향`;
      }
    } else {
      const fovMulti = isEp ? leg.eyepieceSteps ?? 1 : leg.finderSteps;
      directionHint =
        nameLang === 'en'
          ? `Move ${fovMulti.toFixed(1)}× ${opticWord.toLowerCase()} FOV ${leg.compass}`
          : `${opticWord} ${fovMulti.toFixed(1)}시야만큼 ${leg.compass} 방향으로 이동`;
    }

    // If primary cue used a faint unnamed star and a bright named beacon aligns closely, append beacon reference
    if (
      guideStars.length > 0 &&
      guideStars[0].role !== 'beacon' &&
      beaconsAhead[0] &&
      beaconsAhead[0].star.mag <= 2.8 &&
      beaconsAhead[0].absDPa <= 12
    ) {
      const b = beaconsAhead[0];
      const bLabel = formatHintStarName(b.star, nameLang);
      guideStars.push({
        raDeg: b.star.ra,
        decDeg: b.star.dec,
        label: bLabel,
        mag: b.star.mag,
        role: 'beacon',
      });
      directionHint +=
        nameLang === 'en' ? ` (toward ${bLabel})` : ` · ${bLabel} 방향`;
    }

    // Arrival visual confirmation hint at leg.to (waypoint or target DSO)
    let arrivalHint: string | undefined;
    const patMeta = patternMetaByNodeId.get(leg.to.id);
    if (patMeta) {
      if (patMeta.kind === 'triangle' && patMeta.starLabels.length >= 2) {
        arrivalHint =
          nameLang === 'en'
            ? `Confirm: ${patMeta.shapeLabel} with ${patMeta.starLabels[0]} & ${patMeta.starLabels[1]}`
            : `도착 확인: ${patMeta.starLabels[0]}·${patMeta.starLabels[1]}과 ${patMeta.shapeLabel} 패턴`;
      } else if (patMeta.kind === 'pair' && patMeta.starLabels.length >= 1) {
        const distPart =
          patMeta.pairDistDeg !== undefined ? `(${formatShortHopDeg(patMeta.pairDistDeg)})` : '';
        arrivalHint =
          nameLang === 'en'
            ? `Confirm: guide pair beside ${patMeta.starLabels[0]}${distPart}`
            : `도착 확인: ${patMeta.starLabels[0]}${distPart} 옆 길잡이 쌍성`;
      }
    } else {
      // Find closest recognizable confirmation star near leg.to
      const nearRadius = Math.max(0.3, Math.min(1.4, safeEyepieceFov * 0.95));
      let bestNear: { star: Star; d: number } | null = null;
      for (let k = 0; k < hintPool.length; k++) {
        const s = hintPool[k];
        if (s.mag > 8.2) continue;
        if (leg.to.hip && s.hip === leg.to.hip) continue;
        if (leg.from.hip && s.hip === leg.from.hip) continue;
        if (Math.abs(s.dec - leg.to.decDeg) > nearRadius + 0.15) continue;
        const d = angleDegFromVec(toVec, toUnitVec(s.ra, s.dec));
        if (d < 0.04 || d > nearRadius) continue;
        if (!bestNear || s.mag + d * 1.4 < bestNear.star.mag + bestNear.d * 1.4) {
          bestNear = { star: s, d };
        }
      }
      if (bestNear) {
        const nearLabel = formatHintStarName(bestNear.star, nameLang);
        const dirFromNear = getCompassDirection(
          positionAngleDeg(bestNear.star.ra, bestNear.star.dec, leg.to.raDeg, leg.to.decDeg),
          nameLang
        );
        arrivalHint =
          nameLang === 'en'
            ? `Confirm: ${formatShortHopDeg(bestNear.d)} ${dirFromNear} of ${nearLabel}`
            : `도착 확인: ${nearLabel}에서 ${formatShortHopDeg(bestNear.d)} ${dirFromNear}`;
      }
    }

    leg.directionHint = directionHint;
    leg.arrivalHint = arrivalHint;
    leg.guideStars = guideStars;
  }

  return {
    start,
    target,
    nodes: chosenNodes,
    legs,
    patterns,
    totalHopDeg,
    directSepDeg,
    finderFovDeg: safeFinderFov,
    eyepieceFovDeg: safeEyepieceFov,
  };
}

/**
 * Renders the Star Hopping dashed geodesic path, intermediate star pattern guides,
 * numbered waypoint badges, directional arrows, and optional finder-scope FOV circles.
 */
export function drawStarHopOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ThemeMode,
  proj: ProjectionParams,
  starHopCtx: StarHopRenderContext,
  viewFsz: number,
  innerZones?: { proj: ProjectionParams; clipR: number }[],
  nameLang: ObjectNameLanguage = 'ko'
): void {
  const { active, start, target, route, hoverAnchor, activeLegIndex, showFinderCircles, finderFovDeg } =
    starHopCtx;
  if (!active && !route && !start && !target) return;

  const cx = width / 2;
  const cy = height / 2;

  const projectPointWithZone = (
    raDeg: number,
    decDeg: number
  ): { x: number; y: number; activeProj: ProjectionParams } | null => {
    const outerP = projectStereographicRaw(raDeg, decDeg, proj, -0.35);
    if (innerZones && innerZones.length > 0) {
      for (const z of innerZones) {
        const zp = projectStereographicRaw(raDeg, decDeg, z.proj, -0.35);
        if (zp && Math.hypot(zp.x - cx, zp.y - cy) <= z.clipR) {
          return { x: zp.x, y: zp.y, activeProj: z.proj };
        }
      }
    }
    return outerP ? { x: outerP.x, y: outerP.y, activeProj: proj } : null;
  };

  const buildGeodesicPoints = (
    ra1: number,
    dec1: number,
    ra2: number,
    dec2: number,
    sepDeg: number,
    activeProj: ProjectionParams,
    p1: { x: number; y: number },
    p2: { x: number; y: number }
  ): { x: number; y: number }[] => {
    const steps = Math.max(2, Math.min(40, Math.ceil(sepDeg / 1.5)));
    if (steps <= 2) return [p1, p2];
    const [x1, y1, z1] = toUnitVec(ra1, dec1);
    const [x2, y2, z2] = toUnitVec(ra2, dec2);
    const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
    const omega = Math.acos(dot);
    if (!Number.isFinite(omega) || omega < 1e-4) return [p1, p2];
    const sinOmega = Math.sin(omega);
    const pts: { x: number; y: number }[] = [p1];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const w1 = Math.sin((1 - t) * omega) / sinOmega;
      const w2 = Math.sin(t * omega) / sinOmega;
      const x = w1 * x1 + w2 * x2;
      const y = w1 * y1 + w2 * y2;
      const z = Math.max(-1, Math.min(1, w1 * z1 + w2 * z2));
      const decDeg = Math.asin(z) * RAD2DEG;
      const raDeg = ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
      const projected = projectStereographicRaw(raDeg, decDeg, activeProj, -0.35);
      if (!projected) return [p1, p2];
      pts.push({ x: projected.x, y: projected.y });
    }
    pts.push(p2);
    return pts;
  };

  // Theme-aware colors
  const pathColor =
    theme === 'white' ? '#D97706' : theme === 'red' ? '#F87171' : '#FBBF24';
  const pathActiveColor =
    theme === 'white' ? '#0284C7' : theme === 'red' ? '#FCA5A5' : '#38BDF8';
  const startColor =
    theme === 'white' ? '#059669' : theme === 'red' ? '#EF4444' : '#34D399';
  const targetColor =
    theme === 'white' ? '#2563EB' : theme === 'red' ? '#FF5C5C' : '#38BDF8';
  const patternStroke =
    theme === 'white'
      ? 'rgba(217, 119, 6, 0.58)'
      : theme === 'red'
      ? 'rgba(248, 113, 113, 0.45)'
      : 'rgba(251, 191, 36, 0.50)';
  const patternFill =
    theme === 'white'
      ? 'rgba(245, 158, 11, 0.08)'
      : theme === 'red'
      ? 'rgba(239, 68, 68, 0.07)'
      : 'rgba(251, 191, 36, 0.08)';
  const haloColor =
    theme === 'white'
      ? 'rgba(255, 255, 255, 0.90)'
      : theme === 'red'
      ? 'rgba(14, 2, 2, 0.88)'
      : 'rgba(6, 10, 22, 0.86)';
  const badgeBg =
    theme === 'white'
      ? 'rgba(255, 255, 255, 0.94)'
      : theme === 'red'
      ? 'rgba(22, 4, 4, 0.92)'
      : 'rgba(10, 16, 30, 0.92)';
  const badgeText =
    theme === 'white' ? '#0F172A' : theme === 'red' ? '#FECACA' : '#F8FAFC';

  interface TagBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }

  const measureTag = (
    text: string,
    font = '600 10.5px "IBM Plex Mono", "Noto Sans KR", ui-monospace, monospace'
  ): { bw: number; bh: number } => {
    ctx.save();
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    ctx.restore();
    return { bw: tw + 10, bh: 17 };
  };

  const clampTagBox = (cx: number, cy: number, bw: number, bh: number): TagBox => {
    const rx = Math.max(6, Math.min(width - bw - 6, cx - bw / 2));
    const ry = Math.max(6, Math.min(height - bh - 6, cy - bh / 2));
    return { x1: rx, y1: ry, x2: rx + bw, y2: ry + bh };
  };

  const boxesOverlap = (a: TagBox, b: TagBox, pad = 5): boolean =>
    !(a.x2 + pad <= b.x1 || b.x2 + pad <= a.x1 || a.y2 + pad <= b.y1 || b.y2 + pad <= a.y1);

  const boxHitsCircle = (box: TagBox, cx: number, cy: number, r: number): boolean => {
    const nearestX = Math.max(box.x1, Math.min(cx, box.x2));
    const nearestY = Math.max(box.y1, Math.min(cy, box.y2));
    const dx = cx - nearestX;
    const dy = cy - nearestY;
    return dx * dx + dy * dy < r * r;
  };

  const drawTagBox = (
    box: TagBox,
    text: string,
    borderColor: string,
    textColor = badgeText,
    font = '600 10.5px "IBM Plex Mono", "Noto Sans KR", ui-monospace, monospace'
  ) => {
    const bw = box.x2 - box.x1;
    const bh = box.y2 - box.y1;
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = badgeBg;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(box.x1, box.y1, bw, bh, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, box.x1 + bw / 2, box.y1 + bh / 2 + 0.5);
    ctx.restore();
  };

  const drawTag = (
    x: number,
    y: number,
    text: string,
    borderColor: string,
    textColor = badgeText,
    font = '600 10.5px "IBM Plex Mono", "Noto Sans KR", ui-monospace, monospace'
  ) => {
    const { bw, bh } = measureTag(text, font);
    drawTagBox(clampTagBox(x, y, bw, bh), text, borderColor, textColor, font);
  };

  ctx.save();

  // 1. If a full Star Hopping route is active, draw intermediate star patterns, finder FOV rings, dashed geodesic legs, and non-overlapping badges
  if (route) {
    // Pre-project route nodes so we know exact on-screen span and obstacle circles before placing text boxes
    const projectedNodes = route.nodes.map((node) => projectPointWithZone(node.raDeg, node.decDeg));
    const nodeCircles: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < route.nodes.length; i++) {
      const np = projectedNodes[i];
      if (!np) continue;
      const kind = route.nodes[i].kind;
      nodeCircles.push({
        x: np.x,
        y: np.y,
        r: kind === 'target' ? 21 : kind === 'start' ? 15 : 13,
      });
    }

    // Measure on-screen pixel span of the route; hide all text boxes when zoomed out too far
    let routeSpanPx = 0;
    const pStartNode = projectedNodes[0];
    const pTargetNode = projectedNodes[projectedNodes.length - 1];
    if (pStartNode && pTargetNode) {
      routeSpanPx = Math.hypot(pTargetNode.x - pStartNode.x, pTargetNode.y - pStartNode.y);
    }
    for (let i = 0; i < projectedNodes.length; i++) {
      const a = projectedNodes[i];
      if (!a) continue;
      for (let j = i + 1; j < projectedNodes.length; j++) {
        const b = projectedNodes[j];
        if (!b) continue;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d > routeSpanPx) routeSpanPx = d;
      }
    }
    const MIN_ROUTE_LABELS_SPAN_PX = 120;
    const canShowRouteLabels = routeSpanPx >= MIN_ROUTE_LABELS_SPAN_PX;

    // 1a. Intermediate Star Pattern polygons (triangles / guide pairs)
    for (const pat of route.patterns) {
      const pts = pat.vertices
        .map((v) => projectPointWithZone(v.raDeg, v.decDeg))
        .filter((p): p is NonNullable<typeof p> => p !== null);
      if (pts.length < 2) continue;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      if (pat.kind === 'triangle' && pts.length >= 3) {
        ctx.closePath();
        ctx.fillStyle = patternFill;
        ctx.fill();
      }
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = patternStroke;
      ctx.lineWidth = 1.15;
      ctx.stroke();
      ctx.setLineDash([]);

      // Small ring around helper pattern stars (skip index 0 which is the waypoint star itself)
      for (let i = 1; i < pts.length; i++) {
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = patternStroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 1b. Optional Finder-Scope FOV Circles along the route (or focused leg)
    if (showFinderCircles) {
      const finderRadiusPx = getStereographicRadiusPx(finderFovDeg, viewFsz, width, height);
      if (finderRadiusPx >= 10 && finderRadiusPx <= Math.max(width, height) * 1.4) {
        const nodesForFinder =
          activeLegIndex !== null && route.legs[activeLegIndex]
            ? [route.legs[activeLegIndex].from, route.legs[activeLegIndex].to]
            : route.nodes;
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.0;
        ctx.strokeStyle =
          theme === 'white'
            ? 'rgba(2, 132, 199, 0.35)'
            : theme === 'red'
            ? 'rgba(248, 113, 113, 0.30)'
            : 'rgba(56, 189, 248, 0.32)';
        for (const node of nodesForFinder) {
          const np = projectPointWithZone(node.raDeg, node.decDeg);
          if (!np) continue;
          ctx.beginPath();
          ctx.arc(np.x, np.y, finderRadiusPx, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 1c. Clear Geodesic Dashed Path + Directional Chevrons + Matching 1..N Step Badges
    interface PendingLegBadge {
      mx: number;
      my: number;
      nx: number;
      ny: number;
      segPx: number;
      text: string;
      borderColor: string;
    }
    const pendingLegBadges: PendingLegBadge[] = [];

    for (let i = 0; i < route.legs.length; i++) {
      const leg = route.legs[i];
      const pFrom = projectPointWithZone(leg.from.raDeg, leg.from.decDeg);
      const pTo = projectPointWithZone(leg.to.raDeg, leg.to.decDeg);
      if (!pFrom || !pTo) continue;

      const isFocusedLeg = activeLegIndex === i;
      const sameZone = pFrom.activeProj === pTo.activeProj;
      const pts = sameZone
        ? buildGeodesicPoints(
            leg.from.raDeg,
            leg.from.decDeg,
            leg.to.raDeg,
            leg.to.decDeg,
            leg.sepDeg,
            pFrom.activeProj,
            pFrom,
            pTo
          )
        : [pFrom, pTo];

      const segPx = Math.hypot(pTo.x - pFrom.x, pTo.y - pFrom.y);
      const legStroke = isFocusedLeg ? pathActiveColor : pathColor;

      // Halo under-stroke for high legibility
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([9, 6]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) {
        ctx.lineTo(pts[k].x, pts[k].y);
      }
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = isFocusedLeg ? 5.0 : 4.0;
      ctx.stroke();

      ctx.strokeStyle = legStroke;
      ctx.lineWidth = isFocusedLeg ? 2.6 : 2.0;
      ctx.stroke();
      ctx.setLineDash([]);

      const midIdx = Math.floor(pts.length / 2);
      const aPt = pts[Math.max(0, midIdx - 1)];
      const bPt = pts[Math.min(pts.length - 1, midIdx)];
      const mx = (aPt.x + bPt.x) / 2;
      const my = (aPt.y + bPt.y) / 2;
      const ang = Math.atan2(bPt.y - aPt.y, bPt.x - aPt.x);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);

      // Directional chevron arrow at midpoint
      if (segPx >= 34) {
        const sz = isFocusedLeg ? 7 : 6;
        ctx.beginPath();
        ctx.moveTo(mx + Math.cos(ang) * sz, my + Math.sin(ang) * sz);
        ctx.lineTo(mx + Math.cos(ang + 2.45) * sz, my + Math.sin(ang + 2.45) * sz);
        ctx.moveTo(mx + Math.cos(ang) * sz, my + Math.sin(ang) * sz);
        ctx.lineTo(mx + Math.cos(ang - 2.45) * sz, my + Math.sin(ang - 2.45) * sz);
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.strokeStyle = legStroke;
        ctx.lineWidth = 2.0;
        ctx.stroke();

        // Queue leg badge only when segment has enough pixel room
        if (canShowRouteLabels && segPx >= 115) {
          pendingLegBadges.push({
            mx,
            my,
            nx,
            ny,
            segPx,
            text: `${formatShortHopDeg(leg.sepDeg)} · ${leg.compass}`,
            borderColor: legStroke,
          });
        }
      }

      // Step number badge (1..N matching HUD steps 1-to-1) placed on every leg
      if (segPx >= 14) {
        const prefSide = ny < 0 ? -1 : 1; // push gently upward/clear of path
        const stepOffset = segPx >= 34 ? 13 : 0;
        const badgeX = mx + nx * stepOffset * prefSide;
        const badgeY = my + ny * stepOffset * prefSide;
        const badgeR = isFocusedLeg ? 8.5 : 7.5;
        ctx.beginPath();
        ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
        ctx.fillStyle = legStroke;
        ctx.fill();
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = theme === 'white' ? '#FFFFFF' : '#0F172A';
        ctx.font = isFocusedLeg
          ? '800 9.5px "IBM Plex Mono", ui-monospace, monospace'
          : '700 9px "IBM Plex Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), badgeX, badgeY + 0.5);
        nodeCircles.push({ x: badgeX, y: badgeY, r: badgeR + 4 });
      }
      ctx.restore();
    }

    // 1c-2. Active leg guide star sightlines & markers (beacons / gates / en-route stars)
    const activeLegForGuides =
      activeLegIndex !== null && route.legs[activeLegIndex] ? route.legs[activeLegIndex] : null;
    const pendingGuideTags: Array<{ x: number; y: number; text: string }> = [];
    if (activeLegForGuides && activeLegForGuides.guideStars && activeLegForGuides.guideStars.length > 0) {
      const pFrom = projectPointWithZone(
        activeLegForGuides.from.raDeg,
        activeLegForGuides.from.decDeg
      );
      if (pFrom) {
        ctx.save();
        for (const gs of activeLegForGuides.guideStars) {
          const pg = projectPointWithZone(gs.raDeg, gs.decDeg);
          if (!pg) continue;
          ctx.beginPath();
          ctx.setLineDash([2.5, 4]);
          ctx.moveTo(pFrom.x, pFrom.y);
          ctx.lineTo(pg.x, pg.y);
          ctx.strokeStyle =
            theme === 'white'
              ? 'rgba(2, 132, 199, 0.45)'
              : theme === 'red'
              ? 'rgba(252, 165, 165, 0.45)'
              : 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.25;
          ctx.stroke();
          ctx.setLineDash([]);

          // Highlight ring + diamond tick around guide star
          ctx.beginPath();
          ctx.arc(pg.x, pg.y, 7, 0, Math.PI * 2);
          ctx.strokeStyle = haloColor;
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.strokeStyle = pathActiveColor;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          nodeCircles.push({ x: pg.x, y: pg.y, r: 10 });
          if (canShowRouteLabels) {
            pendingGuideTags.push({ x: pg.x, y: pg.y, text: gs.label });
          }
        }
        ctx.restore();
      }
    }

    // 1d. Waypoint & Endpoint Rings (always visible at every zoom)
    for (let i = 0; i < route.nodes.length; i++) {
      const node = route.nodes[i];
      const np = projectedNodes[i];
      if (!np) continue;

      if (node.kind === 'start') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(np.x, np.y, 11, 0, Math.PI * 2);
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 3.6;
        ctx.stroke();
        ctx.strokeStyle = startColor;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.restore();
      } else if (node.kind === 'target') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(np.x, np.y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 3.6;
        ctx.stroke();
        ctx.strokeStyle = targetColor;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        // Crosshair ticks around target DSO
        ctx.beginPath();
        ctx.moveTo(np.x - 19, np.y);
        ctx.lineTo(np.x - 10, np.y);
        ctx.moveTo(np.x + 10, np.y);
        ctx.lineTo(np.x + 19, np.y);
        ctx.moveTo(np.x, np.y - 19);
        ctx.lineTo(np.x, np.y - 10);
        ctx.moveTo(np.x, np.y + 10);
        ctx.lineTo(np.x, np.y + 19);
        ctx.strokeStyle = targetColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      } else {
        // Intermediate waypoint star: clean landmark ring (step numbers are shown on legs 1..N)
        ctx.save();
        ctx.beginPath();
        ctx.arc(np.x, np.y, 8, 0, Math.PI * 2);
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 3.2;
        ctx.stroke();
        ctx.strokeStyle = pathColor;
        ctx.lineWidth = 1.75;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 1e. Non-overlapping Text Boxes (only rendered when route has sufficient pixel span on screen)
    if (canShowRouteLabels) {
      const placedBoxes: TagBox[] = [];

      const isBoxClear = (box: TagBox): boolean => {
        for (const other of placedBoxes) {
          if (boxesOverlap(box, other, 5)) return false;
        }
        for (const circle of nodeCircles) {
          if (boxHitsCircle(box, circle.x, circle.y, circle.r)) return false;
        }
        return true;
      };

      const tryPlaceTagAroundPoint = (
        px: number,
        py: number,
        outDx: number,
        outDy: number,
        baseR: number,
        text: string,
        borderColor: string,
        textColor = badgeText,
        font = '600 10.5px "IBM Plex Mono", "Noto Sans KR", ui-monospace, monospace'
      ): boolean => {
        const { bw, bh } = measureTag(text, font);
        const hw = bw / 2;
        const hh = bh / 2;
        const outLen = Math.hypot(outDx, outDy);
        const ux = outLen > 1e-4 ? outDx / outLen : 0;
        const uy = outLen > 1e-4 ? outDy / outLen : -1;
        const prefY = uy >= 0 ? 1 : -1;
        const prefX = ux >= 0 ? 1 : -1;

        const candidates: Array<[number, number]> = [
          // Directly above / below pushing away from opposite endpoint
          [px, py + prefY * (baseR + hh + 6)],
          // Along outward axis away from opposite endpoint
          [px + ux * (baseR + Math.abs(ux) * hw + Math.abs(uy) * hh + 6), py + uy * (baseR + Math.abs(ux) * hw + Math.abs(uy) * hh + 6)],
          // Horizontal outward side
          [px + prefX * (baseR + hw + 8), py],
          // Opposite vertical side
          [px, py - prefY * (baseR + hh + 6)],
          // Diagonal outward corners
          [px + prefX * (baseR + hw * 0.7 + 6), py + prefY * (baseR + hh + 6)],
          [px - prefX * (baseR + hw * 0.7 + 6), py + prefY * (baseR + hh + 6)],
          // Opposite horizontal side
          [px - prefX * (baseR + hw + 8), py],
        ];

        for (const [cx, cy] of candidates) {
          const box = clampTagBox(cx, cy, bw, bh);
          if (isBoxClear(box)) {
            placedBoxes.push(box);
            drawTagBox(box, text, borderColor, textColor, font);
            return true;
          }
        }
        return false;
      };

      // Priority 1: Start & Target boxes pushing outward away from each other
      const startNode = route.nodes[0];
      const targetNode = route.nodes[route.nodes.length - 1];
      const vecX = pStartNode && pTargetNode ? pTargetNode.x - pStartNode.x : 0;
      const vecY = pStartNode && pTargetNode ? pTargetNode.y - pStartNode.y : 1;

      if (pTargetNode && targetNode?.kind === 'target') {
        const prefix = nameLang === 'en' ? 'TARGET' : '목표';
        tryPlaceTagAroundPoint(
          pTargetNode.x,
          pTargetNode.y,
          vecX,
          vecY,
          21,
          `${prefix} · ${targetNode.label}`,
          targetColor
        );
      }

      if (pStartNode && startNode?.kind === 'start') {
        const prefix = nameLang === 'en' ? 'START' : '출발';
        const magStr = startNode.mag !== undefined ? ` (${startNode.mag.toFixed(1)}m)` : '';
        tryPlaceTagAroundPoint(
          pStartNode.x,
          pStartNode.y,
          -vecX,
          -vecY,
          15,
          `${prefix} · ${startNode.label}${magStr}`,
          startColor
        );
      }

      // Priority 2: Intermediate waypoint labels (only when not cramped against adjacent nodes)
      const wpFont = '500 9.5px "IBM Plex Mono", "Noto Sans KR", ui-monospace, monospace';
      for (let i = 1; i < route.nodes.length - 1; i++) {
        const node = route.nodes[i];
        const np = projectedNodes[i];
        if (!np || node.kind !== 'waypoint') continue;
        const prevP = projectedNodes[i - 1];
        const nextP = projectedNodes[i + 1];
        const minAdj = Math.min(
          prevP ? Math.hypot(np.x - prevP.x, np.y - prevP.y) : Infinity,
          nextP ? Math.hypot(np.x - nextP.x, np.y - nextP.y) : Infinity
        );
        if (minAdj < 75) continue;
        const magStr = node.mag !== undefined ? ` ${node.mag.toFixed(1)}m` : '';
        tryPlaceTagAroundPoint(np.x, np.y, 0, 1, 14, `${node.label}${magStr}`, pathColor, badgeText, wpFont);
      }

      // Priority 3: Leg distance & direction badges (only when strictly clear of all boxes & circles)
      const legFont = '600 9.5px "IBM Plex Mono", "Noto Sans KR", ui-monospace, monospace';
      for (const lb of pendingLegBadges) {
        const { bw, bh } = measureTag(lb.text, legFont);
        const hw = bw / 2;
        const hh = bh / 2;
        const prefSide = lb.ny < 0 ? 1 : -1;
        const normalOffset = Math.max(16, Math.abs(lb.nx) * hw + Math.abs(lb.ny) * hh + 8);
        const legCandidates: Array<[number, number]> = [
          [lb.mx + lb.nx * normalOffset * prefSide, lb.my + lb.ny * normalOffset * prefSide],
          [lb.mx - lb.nx * normalOffset * prefSide, lb.my - lb.ny * normalOffset * prefSide],
        ];
        for (const [cx, cy] of legCandidates) {
          const box = clampTagBox(cx, cy, bw, bh);
          if (isBoxClear(box)) {
            placedBoxes.push(box);
            drawTagBox(box, lb.text, lb.borderColor, badgeText, legFont);
            break;
          }
        }
      }

      // Priority 4: Active leg guide star tags (when clear of other labels)
      if (pendingGuideTags.length > 0) {
        const guideFont = '500 9px "IBM Plex Mono", "Noto Sans KR", ui-monospace, monospace';
        for (const gt of pendingGuideTags) {
          tryPlaceTagAroundPoint(
            gt.x,
            gt.y,
            0,
            -1,
            10,
            gt.text,
            pathActiveColor,
            badgeText,
            guideFont
          );
        }
      }
    }
  } else {
    // 2. Partial selection state (only start OR only target picked so far) + live hover preview
    const fixedAnchor = start ?? target;
    const fixedColor = start ? startColor : targetColor;
    if (fixedAnchor) {
      const fp = projectPointWithZone(fixedAnchor.raDeg, fixedAnchor.decDeg);
      if (fp) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, 11, 0, Math.PI * 2);
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 3.6;
        ctx.stroke();
        ctx.strokeStyle = fixedColor;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.restore();
        const tag = start
          ? `${nameLang === 'en' ? 'START' : '출발'} · ${fixedAnchor.label}`
          : `${nameLang === 'en' ? 'TARGET' : '목표'} · ${fixedAnchor.label}`;
        drawTag(fp.x, fp.y - 22, tag, fixedColor);

        if (active && hoverAnchor) {
          const hp = projectPointWithZone(hoverAnchor.raDeg, hoverAnchor.decDeg);
          if (hp) {
            ctx.save();
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(fp.x, fp.y);
            ctx.lineTo(hp.x, hp.y);
            ctx.strokeStyle = haloColor;
            ctx.lineWidth = 3.2;
            ctx.stroke();
            ctx.strokeStyle = pathColor;
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // Hover snap ring for candidate anchor while picking
    if (active && hoverAnchor) {
      const hp = projectPointWithZone(hoverAnchor.raDeg, hoverAnchor.decDeg);
      if (hp) {
        const hoverCol =
          hoverAnchor.kind === 'dso' ? targetColor : startColor;
        ctx.save();
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 10, 0, Math.PI * 2);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = hoverCol;
        ctx.lineWidth = 1.75;
        ctx.stroke();
        ctx.restore();
        const magStr =
          hoverAnchor.mag !== undefined ? ` (${hoverAnchor.mag.toFixed(1)}m)` : '';
        drawTag(hp.x, hp.y - 20, `${hoverAnchor.label}${magStr}`, hoverCol);
      }
    }
  }

  ctx.restore();
}
