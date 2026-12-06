export interface BoundingBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type LabelCategory = 'star' | 'dso' | 'double' | 'solar' | 'other';
export type LabelPreferSide = 'auto' | 'right' | 'left';

export interface LabelPlacementOptions {
  preferSide?: LabelPreferSide;
  allowExtendedSearch?: boolean;
  ignoreCircularObstacles?: boolean;
}

export interface DynamicLabelPriorityContext {
  fovDeg: number;
  width: number;
  height: number;
  starDensityPct: number;
  dsoDensityPct: number;
  selectedKind: LabelCategory | null;
  opticsActive: boolean;
}

export interface StarLabelPriorityInput {
  mag: number;
  x: number;
  y: number;
  isSelected: boolean;
  isHovered: boolean;
  inSession: boolean;
  hasProperName: boolean;
  hasBayer: boolean;
  hasFlamsteed: boolean;
}

export interface DsoLabelPriorityInput {
  mag: number;
  x: number;
  y: number;
  symRadiusPx: number;
  dsoType: string;
  isSelected: boolean;
  isHovered: boolean;
  inSession: boolean;
  isKnownForced: boolean;
  isMessier: boolean;
  isCaldwell: boolean;
  hasCommonName: boolean;
}

export interface ContentionLabelCandidate {
  priority: number;
  x: number;
  y: number;
  kind?: LabelCategory;
  mag?: number;
  isLandmark?: boolean;
  preferSide?: LabelPreferSide;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Smooth logarithmic FOV balance factor in [-1, +1]:
 *   -1.0 at wide-field / naked-eye FOV (>= 60°): bright landmark stars beat faint DSOs
 *    0.0 at binocular / finder FOV (~16°): balanced star & DSO labeling
 *   +1.0 at deep telescopic FOV (<= 4°): DSO targets take strong priority over field stars
 */
export function computeFovDsoPreference(fovDeg: number): number {
  const safeFov = clamp(fovDeg, 0.25, 180);
  const logFov = Math.log10(safeFov);
  // log10(4) ≈ 0.602, log10(60) ≈ 1.778, midpoint ≈ 1.19 (~15.5°)
  const t = (1.19 - logFov) / 0.59;
  return clamp(t, -1, 1);
}

function computeCenterFocusBonus(
  x: number,
  y: number,
  width: number,
  height: number,
  maxBonus: number
): number {
  const halfW = Math.max(1, width * 0.5);
  const halfH = Math.max(1, height * 0.5);
  const normDist = Math.hypot((x - halfW) / halfW, (y - halfH) / halfH);
  const weight = Math.max(0, 1 - Math.min(1, normDist));
  return -weight * weight * maxBonus;
}

function computeDensityBalanceShift(ctx: DynamicLabelPriorityContext): number {
  // Positive when user emphasizes DSO labels more than star labels; negative when stars emphasized.
  const starNorm = clamp(ctx.starDensityPct, 0, 100) / 100;
  const dsoNorm = clamp(ctx.dsoDensityPct, 0, 100) / 100;
  return (dsoNorm - starNorm) * 1.4;
}

/**
 * Dynamic priority score for star labels (lower value = placed first).
 */
export function computeStarLabelPriority(
  input: StarLabelPriorityInput,
  ctx: DynamicLabelPriorityContext
): number {
  if (input.isSelected) return -1000;
  if (input.isHovered) return -850;
  if (input.inSession) return -450 + input.mag * 0.4;

  const fovDsoPref = computeFovDsoPreference(ctx.fovDeg);
  const densityShift = computeDensityBalanceShift(ctx);

  let score = input.mag;

  // Navigational & catalog prominence
  if (input.hasProperName) {
    score -= 2.6;
    if (input.mag <= 2.2) {
      // 1st & 2nd magnitude navigational landmarks stay legible even at wide FOV
      score -= 1.8;
    }
  } else if (input.hasBayer) {
    score -= 1.15;
  } else if (input.hasFlamsteed) {
    score -= 0.35;
  } else {
    // Anonymous HD / HIP / Gaia field stars yield gracefully to DSOs and named stars
    score += 1.65;
  }

  // FOV-adaptive weighting between stars and DSOs
  if (fovDsoPref < 0) {
    // Wide field: favor bright navigational stars
    score += fovDsoPref * 2.1;
  } else if (input.mag > 3.5) {
    // Deep telescopic field: faint field stars yield progressively to DSOs
    score += fovDsoPref * Math.min(5.2, (input.mag - 3.5) * 0.72);
  }

  // Viewport-center focus bonus (stronger when eyepiece/finder reticle is active)
  score += computeCenterFocusBonus(
    input.x,
    input.y,
    ctx.width,
    ctx.height,
    ctx.opticsActive ? 1.9 : 1.05
  );

  // User density preference & active selection context
  score += densityShift;
  if (ctx.selectedKind === 'star') score -= 0.45;
  else if (ctx.selectedKind === 'dso') score += 0.45;

  return score;
}

/**
 * Dynamic priority score for deep-sky object labels (lower value = placed first).
 */
export function computeDsoLabelPriority(
  input: DsoLabelPriorityInput,
  ctx: DynamicLabelPriorityContext
): number {
  if (input.isSelected) return -1000;
  if (input.isHovered) return -850;
  if (input.inSession) return -460 + input.mag * 0.35;

  const fovDsoPref = computeFovDsoPreference(ctx.fovDeg);
  const densityShift = computeDensityBalanceShift(ctx);

  // Normalize DSO integrated magnitude (typically 3..15m) onto star-comparable prominence scale
  let score = (input.mag - 4.0) * 0.72;

  // Catalog prominence (Messier & Caldwell scale smoothly with FOV so faint Messier
  // objects don't overwrite 1st-mag stars at wide FOV, yet dominate field stars when zoomed in)
  if (input.isMessier) {
    const wideBonus = input.mag <= 6.5 ? 2.5 : 1.3;
    const deepBonus = 4.3;
    const blend = (fovDsoPref + 1) * 0.5;
    score -= wideBonus + (deepBonus - wideBonus) * blend;
  } else if (input.isCaldwell || input.isKnownForced) {
    const wideBonus = input.mag <= 6.5 ? 2.0 : 0.9;
    const deepBonus = 3.3;
    const blend = (fovDsoPref + 1) * 0.5;
    score -= wideBonus + (deepBonus - wideBonus) * blend;
  }

  if (input.hasCommonName) {
    score -= 1.25;
  }

  if (input.dsoType === 'DARK') {
    score += 0.65;
  }

  // Extended angular size on screen: large nebulae/galaxies/clusters deserve clear labels
  if (input.symRadiusPx > 7) {
    score -= Math.min(1.8, (input.symRadiusPx - 7) * 0.085);
  }

  // FOV-adaptive boost: strong priority at telescopic scale, restrained at all-sky wide view
  score -= fovDsoPref * 2.85;

  // Viewport-center focus bonus (stronger for centered DSO hunting targets)
  score += computeCenterFocusBonus(
    input.x,
    input.y,
    ctx.width,
    ctx.height,
    ctx.opticsActive ? 2.4 : 1.3
  );

  // User density preference & active selection context
  score -= densityShift;
  if (ctx.selectedKind === 'dso') score -= 0.55;
  else if (ctx.selectedKind === 'star') score += 0.35;

  return score;
}

/**
 * Spatial local-contention resolver between star labels and DSO labels.
 *
 * 1. Cluster crowding adjustment:
 *    - When a DSO is surrounded by dense stars (open clusters, Trapezium, Milky Way fields),
 *      boost the DSO label and softly yield nearby non-landmark field stars.
 *    - When a bright landmark star sits amid faint DSOs (e.g., Virgo galaxy fields),
 *      preserve the landmark star as a star-hopping reference.
 * 2. Opposite-side directional separation:
 *    - When a star and DSO sit within 64px of each other (e.g., Alnitak + NGC 2024,
 *      Mirach + NGC 404), assign opposite preferred horizontal sides so BOTH labels fit
 *      cleanly without overlapping.
 */
export function resolveStarDsoLabelContention<T extends ContentionLabelCandidate>(
  candidates: T[],
  ctx: DynamicLabelPriorityContext
): void {
  const starDsoIndices: number[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const k = candidates[i].kind;
    if (k === 'star' || k === 'dso') {
      starDsoIndices.push(i);
    }
  }
  if (starDsoIndices.length < 2) return;

  const cellSize = 80;
  const grid = new Map<string, number[]>();
  for (const idx of starDsoIndices) {
    const c = candidates[idx];
    const cx = Math.floor(c.x / cellSize);
    const cy = Math.floor(c.y / cellSize);
    const key = `${cx},${cy}`;
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(idx);
  }

  const crowdRadiusSq = 72 * 72;
  const pairRadiusSq = 64 * 64;
  const fovDsoPref = computeFovDsoPreference(ctx.fovDeg);

  for (const idx of starDsoIndices) {
    const c = candidates[idx];
    // Never alter Tier-0 focus locks (selected / hovered / session)
    const isTier0 = c.priority <= -300;
    const cx = Math.floor(c.x / cellSize);
    const cy = Math.floor(c.y / cellSize);

    let nearbyOppCount = 0;
    let nearestOppDistSq = Infinity;
    let nearestOppDx = 0;

    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const bucket = grid.get(`${gx},${gy}`);
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b++) {
          const otherIdx = bucket[b];
          if (otherIdx === idx) continue;
          const other = candidates[otherIdx];
          if (other.kind === c.kind) continue;

          const dx = other.x - c.x;
          const dy = other.y - c.y;
          const distSq = dx * dx + dy * dy;
          if (distSq <= crowdRadiusSq) {
            nearbyOppCount++;
          }
          if (distSq <= pairRadiusSq && distSq < nearestOppDistSq) {
            nearestOppDistSq = distSq;
            nearestOppDx = dx;
          }
        }
      }
    }

    if (nearestOppDistSq < Infinity && Math.abs(nearestOppDx) > 1.5) {
      // Push label horizontally AWAY from the nearest competing opposite-kind object
      c.preferSide = nearestOppDx > 0 ? 'left' : 'right';
    }

    if (isTier0 || nearbyOppCount === 0) continue;

    if (c.kind === 'dso') {
      // DSO inside a dense knot of stars: prevent member stars from drowning out the DSO label
      const clusterBoost = Math.min(2.4, nearbyOppCount * (0.34 + Math.max(0, fovDsoPref) * 0.16));
      c.priority -= clusterBoost;
    } else if (c.kind === 'star') {
      if (c.isLandmark && (c.mag ?? 99) <= 3.8) {
        // Preserve bright landmark guide stars in crowded DSO clusters
        c.priority -= Math.min(1.5, nearbyOppCount * 0.45);
      } else if (!c.isLandmark && fovDsoPref > -0.2) {
        // Faint field stars directly adjacent to a DSO yield cleanly to the DSO label
        c.priority += Math.min(1.6, nearbyOppCount * 0.75);
      }
    }
  }
}

/**
 * Spatial-Hash-accelerated Label Collision Detection.
 * Uses 50x50px spatial grid cells so AABB checks stay O(1) even with thousands of objects.
 * Separates tight symbol obstacles from placed labels (which keep a crisp breathing gap).
 */
export class LabelPlacer {
  private readonly cellSize = 50;
  private obstacleGrid = new Map<string, BoundingBox[]>();
  private labelGrid = new Map<string, BoundingBox[]>();
  private circularObstacles: Array<{ cx: number; cy: number; r: number }> = [];
  private readonly labelGapX = 3;
  private readonly labelGapY = 2;

  private getCellKeys(box: BoundingBox): string[] {
    const cx1 = Math.floor(box.x1 / this.cellSize);
    const cy1 = Math.floor(box.y1 / this.cellSize);
    const cx2 = Math.floor(box.x2 / this.cellSize);
    const cy2 = Math.floor(box.y2 / this.cellSize);
    const keys: string[] = [];
    for (let cx = cx1; cx <= cx2; cx++) {
      for (let cy = cy1; cy <= cy2; cy++) {
        keys.push(`${cx},${cy}`);
      }
    }
    return keys;
  }

  private insertIntoGrid(grid: Map<string, BoundingBox[]>, box: BoundingBox): void {
    const keys = this.getCellKeys(box);
    for (const key of keys) {
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(box);
    }
  }

  private overlapsGrid(grid: Map<string, BoundingBox[]>, box: BoundingBox): boolean {
    const keys = this.getCellKeys(box);
    for (const key of keys) {
      const bucket = grid.get(key);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const b = bucket[i];
        if (box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1) {
          return true;
        }
      }
    }
    return false;
  }

  private overlapsCircularObstacles(box: BoundingBox): boolean {
    for (let i = 0; i < this.circularObstacles.length; i++) {
      const obs = this.circularObstacles[i];
      const closestX = Math.max(box.x1, Math.min(obs.cx, box.x2));
      const closestY = Math.max(box.y1, Math.min(obs.cy, box.y2));
      const dx = closestX - obs.cx;
      const dy = closestY - obs.cy;
      if (dx * dx + dy * dy < obs.r * obs.r) {
        return true;
      }
    }
    return false;
  }

  public isOverlapping(box: BoundingBox, ignoreCircularObstacles = false): boolean {
    if (!ignoreCircularObstacles && this.overlapsCircularObstacles(box)) return true;
    if (this.overlapsGrid(this.obstacleGrid, box)) return true;
    const paddedLabelBox: BoundingBox = {
      x1: box.x1 - this.labelGapX,
      y1: box.y1 - this.labelGapY,
      x2: box.x2 + this.labelGapX,
      y2: box.y2 + this.labelGapY,
    };
    return this.overlapsGrid(this.labelGrid, paddedLabelBox);
  }

  /**
   * Register bright stars or DSO symbols as obstacles so labels never cover them.
   */
  public registerObstacle(cx: number, cy: number, radius: number): void {
    const r = Math.max(2, radius);
    this.insertIntoGrid(this.obstacleGrid, {
      x1: cx - r,
      y1: cy - r,
      x2: cx + r,
      y2: cy + r,
    });
  }

  /**
   * Register solid foreground solar-system discs (Moon, Sun, planets) as circular obstacles
   * so background star/DSO labels never spill across their discs.
   */
  public registerCircularObstacle(cx: number, cy: number, radius: number): void {
    if (radius > 0) {
      this.circularObstacles.push({ cx, cy, r: radius });
    }
  }

  /**
   * Find optimal non-overlapping label placement around (cx, cy).
   * Supports neighbor-aware horizontal side preference (`preferSide`) and
   * extended non-overlapping fallback positions for high-priority landmarks.
   */
  public placeLabel(
    cx: number,
    cy: number,
    radius: number,
    textW: number,
    textH: number,
    viewWidth: number,
    viewHeight: number,
    mode: 'default' | 'horizontalSides' = 'default',
    options?: LabelPlacementOptions
  ): { x: number; y: number } | null {
    const pad = mode === 'horizontalSides' ? 5 : 4;
    const r = radius + pad;
    const preferLeft = options?.preferSide === 'left';
    const extended = Boolean(options?.allowExtendedSearch);

    const buildHorizontalOffsets = (): { dx: number; dy: number }[] => {
      const rightSlots = [
        { dx: r, dy: -textH / 2 },               // Right-center
        { dx: r, dy: -textH * 0.9 },             // Right slightly up
        { dx: r, dy: -textH * 0.1 },             // Right slightly down
        { dx: r + 2, dy: -textH - 2 },           // Right-upper
        { dx: r + 2, dy: 2 },                    // Right-lower
      ];
      const leftSlots = [
        { dx: -r - textW, dy: -textH / 2 },      // Left-center
        { dx: -r - textW, dy: -textH * 0.9 },    // Left slightly up
        { dx: -r - textW, dy: -textH * 0.1 },    // Left slightly down
        { dx: -r - textW - 2, dy: -textH - 2 },  // Left-upper
        { dx: -r - textW - 2, dy: 2 },           // Left-lower
      ];

      // Interleave primary side first, then opposite side
      const primary = preferLeft ? leftSlots : rightSlots;
      const secondary = preferLeft ? rightSlots : leftSlots;
      const list: { dx: number; dy: number }[] = [
        primary[0],
        secondary[0],
        primary[1],
        primary[2],
        secondary[1],
        secondary[2],
        primary[3],
        primary[4],
        secondary[3],
        secondary[4],
      ];

      if (extended) {
        // High-priority fallback slots (top/bottom & slightly offset outer sides)
        list.push(
          { dx: -textW / 2, dy: -r - textH },
          { dx: -textW / 2, dy: r },
          preferLeft
            ? { dx: -r - textW - 8, dy: -textH / 2 }
            : { dx: r + 8, dy: -textH / 2 },
          preferLeft
            ? { dx: r + 8, dy: -textH / 2 }
            : { dx: -r - textW - 8, dy: -textH / 2 }
        );
      }
      return list;
    };

    const offsets =
      mode === 'horizontalSides'
        ? buildHorizontalOffsets()
        : preferLeft
        ? [
            { dx: -r - textW, dy: -r - textH },
            { dx: -r - textW, dy: r },
            { dx: r, dy: -r - textH },
            { dx: r, dy: r },
            { dx: -textW / 2, dy: -r - textH },
            { dx: -textW / 2, dy: r },
            { dx: -r - textW - 2, dy: -textH / 2 },
            { dx: r + 2, dy: -textH / 2 },
          ]
        : [
            { dx: r, dy: -r - textH },
            { dx: r, dy: r },
            { dx: -r - textW, dy: -r - textH },
            { dx: -r - textW, dy: r },
            { dx: -textW / 2, dy: -r - textH },
            { dx: -textW / 2, dy: r },
            { dx: r + 2, dy: -textH / 2 },
            { dx: -r - textW - 2, dy: -textH / 2 },
          ];

    for (const offset of offsets) {
      const x1 = cx + offset.dx;
      const y1 = cy + offset.dy;
      const x2 = x1 + textW;
      const y2 = y1 + textH;

      // Keep labels inside viewport bounds
      if (x1 < 6 || y1 < 6 || x2 > viewWidth - 6 || y2 > viewHeight - 6) {
        continue;
      }

      const box: BoundingBox = { x1, y1, x2, y2 };
      if (!this.isOverlapping(box, Boolean(options?.ignoreCircularObstacles))) {
        this.insertIntoGrid(this.labelGrid, box);
        return { x: x1, y: y1 };
      }
    }

    return null;
  }
}
