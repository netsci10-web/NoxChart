import {
  AsterismDraftState,
  AsterismGroup,
  AsterismLineStyle,
  AsterismObject,
  AsterismSnapPreview,
  AsterismStoreState,
  AsterismTool,
  AsterismVertex,
  ChartHoverPreview,
  OpticsLabelDirection,
  ThemeMode,
} from '../types/astronomy';
import { angularDistanceDeg, DEG2RAD, positionAngleDeg, RAD2DEG } from './astronomy';

export interface AsterismProjector {
  project: (raDeg: number, decDeg: number, margin?: number) => { x: number; y: number } | null;
}

export interface AsterismHitResult {
  objectId: string;
  kind: 'vertex' | 'midpoint' | 'body' | 'note_header';
  vertexIndex?: number;
  segmentIndex?: number;
  x: number;
  y: number;
  distPx: number;
}

/**
 * Format angular separation cleanly into degrees, arcminutes, or arcseconds.
 */
export function formatAngularSeparation(deg: number): string {
  if (!Number.isFinite(deg) || deg < 0) return '0″';
  if (deg >= 1.0) return `${deg.toFixed(2)}°`;
  const arcmin = deg * 60;
  if (arcmin >= 1.0) return `${arcmin.toFixed(1)}′`;
  return `${(arcmin * 60).toFixed(0)}″`;
}

/** Format degrees compactly (e.g. 7.0 -> "7°", 1.70 -> "1.7°", 1.75 -> "1.75°"). */
export function formatCompactDeg(deg: number): string {
  if (!Number.isFinite(deg)) return '0°';
  const rounded = Number(deg.toFixed(2));
  return `${rounded}°`;
}

/** Build linked optical reticle / circle title such as "파인더(7°)" or "아이피스(1.7°)". */
export function formatLinkedReticleTitle(kind: 'eyepiece' | 'finder', fovDeg: number): string {
  return kind === 'finder'
    ? `파인더(${formatCompactDeg(fovDeg)})`
    : `아이피스(${formatCompactDeg(fovDeg)})`;
}

/** Unit direction vector & canvas text alignment for 8-direction circle rim label placement. */
export function getOpticsDirectionVector(dir: OpticsLabelDirection): {
  ux: number;
  uy: number;
  align: CanvasTextAlign;
  baseline: CanvasTextBaseline;
} {
  switch (dir) {
    case 'n':
      return { ux: 0, uy: -1, align: 'center', baseline: 'bottom' };
    case 'ne':
      return { ux: Math.SQRT1_2, uy: -Math.SQRT1_2, align: 'left', baseline: 'bottom' };
    case 'e':
      return { ux: 1, uy: 0, align: 'left', baseline: 'middle' };
    case 'se':
      return { ux: Math.SQRT1_2, uy: Math.SQRT1_2, align: 'left', baseline: 'top' };
    case 's':
      return { ux: 0, uy: 1, align: 'center', baseline: 'top' };
    case 'sw':
      return { ux: -Math.SQRT1_2, uy: Math.SQRT1_2, align: 'right', baseline: 'top' };
    case 'w':
      return { ux: -1, uy: 0, align: 'right', baseline: 'middle' };
    case 'nw':
      return { ux: -Math.SQRT1_2, uy: -Math.SQRT1_2, align: 'right', baseline: 'bottom' };
  }
}

/** Draw an upright rim label offset outward along one of the 8 compass directions. */
export function drawCircleRimLabel(
  ctx: CanvasRenderingContext2D,
  rimX: number,
  rimY: number,
  dir: OpticsLabelDirection,
  text: string,
  color: string,
  theme: ThemeMode,
  alpha = 0.92
): void {
  if (!text.trim()) return;
  const { ux, uy, align, baseline } = getOpticsDirectionVector(dir);
  const gap = 6;
  const tx = rimX + ux * gap;
  const ty = rimY + uy * gap;

  ctx.save();
  ctx.setLineDash([]);
  ctx.globalAlpha = Math.max(0.1, Math.min(1, alpha));
  ctx.font = '600 10.5px "IBM Plex Mono", "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.8;
  ctx.strokeStyle =
    theme === 'white'
      ? 'rgba(255,255,255,0.92)'
      : theme === 'red'
      ? 'rgba(10,0,0,0.92)'
      : 'rgba(6,10,20,0.92)';
  ctx.strokeText(text, tx, ty);
  ctx.fillStyle = color;
  ctx.fillText(text, tx, ty);
  ctx.restore();
}

function findCircleRimAnchor(
  pts: { x: number; y: number }[],
  dir: OpticsLabelDirection
): { x: number; y: number } | null {
  if (pts.length === 0) return null;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    cx += pts[i].x;
    cy += pts[i].y;
  }
  cx /= pts.length;
  cy /= pts.length;

  const { ux, uy } = getOpticsDirectionVector(dir);
  let best = pts[0];
  let bestDot = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dot = (pts[i].x - cx) * ux + (pts[i].y - cy) * uy;
    if (dot > bestDot) {
      bestDot = dot;
      best = pts[i];
    }
  }
  return best;
}

/**
 * Compute great-circle destination coordinate starting at (ra1, dec1) heading along initial
 * bearing PA (degrees East of North) for angular distance distDeg.
 */
export function destinationPointSpherical(
  ra1Deg: number,
  dec1Deg: number,
  paDeg: number,
  distDeg: number
): { raDeg: number; decDeg: number } {
  const d1 = dec1Deg * DEG2RAD;
  const a1 = ra1Deg * DEG2RAD;
  const th = paDeg * DEG2RAD;
  const delta = distDeg * DEG2RAD;

  const sinD2 = Math.sin(d1) * Math.cos(delta) + Math.cos(d1) * Math.sin(delta) * Math.cos(th);
  const d2 = Math.asin(Math.max(-1, Math.min(1, sinD2)));
  const y = Math.sin(th) * Math.sin(delta) * Math.cos(d1);
  const x = Math.cos(delta) - Math.sin(d1) * Math.sin(d2);
  const a2 = a1 + Math.atan2(y, x);
  return {
    raDeg: ((a2 * RAD2DEG) % 360 + 360) % 360,
    decDeg: Math.max(-90, Math.min(90, d2 * RAD2DEG)),
  };
}

/**
 * Spherical midpoint between two J2000 equatorial coordinates.
 */
export function sphericalMidpoint(
  ra1Deg: number,
  dec1Deg: number,
  ra2Deg: number,
  dec2Deg: number
): { raDeg: number; decDeg: number } {
  const a1 = ra1Deg * DEG2RAD;
  const d1 = dec1Deg * DEG2RAD;
  const a2 = ra2Deg * DEG2RAD;
  const d2 = dec2Deg * DEG2RAD;
  const x = Math.cos(d1) * Math.cos(a1) + Math.cos(d2) * Math.cos(a2);
  const y = Math.cos(d1) * Math.sin(a1) + Math.cos(d2) * Math.sin(a2);
  const z = Math.sin(d1) + Math.sin(d2);
  const len = Math.hypot(x, y, z) || 1;
  return {
    raDeg: (((Math.atan2(y / len, x / len) * RAD2DEG) % 360) + 360) % 360,
    decDeg: Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD2DEG,
  };
}

/**
 * Sample projected screen points around a spherical circle centered at (raDeg, decDeg)
 * with angular radiusDeg.
 */
function projectSphericalCircle(
  centerRaDeg: number,
  centerDecDeg: number,
  radiusDeg: number,
  projector: AsterismProjector,
  segments = 72
): { x: number; y: number }[] {
  const clampedR = Math.max(0.005, Math.min(89, radiusDeg));
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < segments; i++) {
    const pa = (i / segments) * 360;
    const pCel = destinationPointSpherical(centerRaDeg, centerDecDeg, pa, clampedR);
    const pScr = projector.project(pCel.raDeg, pCel.decDeg, 100000);
    if (pScr) pts.push(pScr);
  }
  return pts;
}

function projectSphericalCircleRuns(
  centerRaDeg: number,
  centerDecDeg: number,
  radiusDeg: number,
  projector: AsterismProjector,
  segments = 72,
  maxJumpPx = 3200
): { closed: boolean; runs: { x: number; y: number }[][]; allPts: { x: number; y: number }[] } {
  const clampedR = Math.max(0.005, Math.min(89, radiusDeg));
  const raw: ({ x: number; y: number } | null)[] = [];
  const allPts: { x: number; y: number }[] = [];
  for (let i = 0; i < segments; i++) {
    const pa = (i / segments) * 360;
    const pCel = destinationPointSpherical(centerRaDeg, centerDecDeg, pa, clampedR);
    const pScr = projector.project(pCel.raDeg, pCel.decDeg, 100000);
    raw.push(pScr);
    if (pScr) allPts.push(pScr);
  }

  let hasBreak = raw.some((p) => p === null);
  if (!hasBreak && allPts.length === segments) {
    for (let i = 0; i < allPts.length; i++) {
      const a = allPts[i];
      const b = allPts[(i + 1) % allPts.length];
      if (Math.hypot(b.x - a.x, b.y - a.y) > maxJumpPx) {
        hasBreak = true;
        break;
      }
    }
    if (!hasBreak) {
      return { closed: true, runs: [allPts], allPts };
    }
  }

  const runs: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  for (let i = 0; i <= segments; i++) {
    const p = raw[i % segments];
    if (!p) {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
      continue;
    }
    if (cur.length > 0) {
      const prev = cur[cur.length - 1];
      if (Math.hypot(p.x - prev.x, p.y - prev.y) > maxJumpPx) {
        if (cur.length >= 2) runs.push(cur);
        cur = [p];
        continue;
      }
    }
    cur.push(p);
  }
  if (cur.length >= 2) runs.push(cur);
  return { closed: false, runs, allPts };
}

/**
 * Compute effective circle radius in degrees from an AsterismObject of type 'circle'.
 */
export function getCircleRadiusDeg(obj: AsterismObject): number {
  if (typeof obj.radiusDeg === 'number' && Number.isFinite(obj.radiusDeg) && obj.radiusDeg > 0) {
    return obj.radiusDeg;
  }
  if (obj.vertices.length >= 2) {
    return Math.max(
      0.01,
      angularDistanceDeg(
        obj.vertices[0].raDeg,
        obj.vertices[0].decDeg,
        obj.vertices[1].raDeg,
        obj.vertices[1].decDeg
      )
    );
  }
  return 0.5;
}

/**
 * Compute smooth FOV-based LOD visibility factor (0..1) with gentle boundary fade-in/out.
 */
export function computeLodFadeAlpha(
  currentFovDeg: number,
  range: [number, number]
): number {
  const minF = Math.max(0.01, Math.min(range[0], range[1]));
  const maxF = Math.max(minF, range[1]);

  if (currentFovDeg < minF * 0.78 || currentFovDeg > maxF * 1.25) {
    return 0;
  }
  if (currentFovDeg < minF) {
    return Math.max(0, Math.min(1, (currentFovDeg - minF * 0.78) / (minF * 0.22)));
  }
  if (currentFovDeg > maxF) {
    return Math.max(0, Math.min(1, (maxF * 1.25 - currentFovDeg) / (maxF * 0.25)));
  }
  return 1;
}

/**
 * Adapt custom user color automatically to night-vision red tones in Red theme,
 * or darken ultra-bright tints slightly on pure white charts for crisp contrast.
 */
export function resolveAsterismColor(hex: string, theme: ThemeMode): string {
  if (theme === 'red') {
    return '#EF4444';
  }
  if (theme === 'white') {
    const map: Record<string, string> = {
      '#FFFFFF': '#0F172A',
      '#EF4444': '#DC2626',
      '#F97316': '#EA580C',
      '#22C55E': '#15803D',
      '#3B82F6': '#2563EB',
      '#A855F7': '#7C3AED',
      '#38BDF8': '#0284C7',
      '#FBBF24': '#B45309',
      '#34D399': '#047857',
      '#F472B6': '#BE185D',
      '#A78BFA': '#6D28D9',
      '#FB923C': '#C2410C',
    };
    return map[hex.toUpperCase()] ?? hex;
  }
  return hex;
}

function applyLineDash(ctx: CanvasRenderingContext2D, style: AsterismLineStyle, width: number): void {
  const s = Math.max(0.8, Math.min(4.0, width));
  if (style === 'dashed') {
    ctx.setLineDash([5.5 * s, 3.8 * s]);
  } else if (style === 'dashdot') {
    ctx.setLineDash([7 * s, 3 * s, 1.8 * s, 3 * s]);
  } else {
    ctx.setLineDash([]);
  }
}

/**
 * Draw a smooth Catmull-Rom spline through projected 2D screen points.
 */
function strokeCatmullRom(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.stroke();
    return;
  }
  const tension = 0.5;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 900) {
      ctx.moveTo(p2.x, p2.y);
      continue;
    }

    const cp1x = p1.x + ((p2.x - p0.x) / 6) * tension * 2;
    const cp1y = p1.y + ((p2.y - p0.y) / 6) * tension * 2;
    const cp2x = p2.x - ((p3.x - p1.x) / 6) * tension * 2;
    const cp2y = p2.y - ((p3.y - p1.y) / 6) * tension * 2;
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
  ctx.stroke();
}

/**
 * Sample great-circle interpolated screen path between sequential celestial vertices.
 */
function projectGreatCircleSegment(
  v1: AsterismVertex,
  v2: AsterismVertex,
  projector: AsterismProjector
): { x: number; y: number }[] {
  const dist = angularDistanceDeg(v1.raDeg, v1.decDeg, v2.raDeg, v2.decDeg);
  const steps = Math.max(2, Math.min(24, Math.ceil(dist / 2.5)));
  const a1 = v1.raDeg * DEG2RAD;
  const d1 = v1.decDeg * DEG2RAD;
  const a2 = v2.raDeg * DEG2RAD;
  const d2 = v2.decDeg * DEG2RAD;
  const x1 = Math.cos(d1) * Math.cos(a1);
  const y1 = Math.cos(d1) * Math.sin(a1);
  const z1 = Math.sin(d1);
  const x2 = Math.cos(d2) * Math.cos(a2);
  const y2 = Math.cos(d2) * Math.sin(a2);
  const z2 = Math.sin(d2);

  const pts: { x: number; y: number }[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = x1 * (1 - t) + x2 * t;
    const y = y1 * (1 - t) + y2 * t;
    const z = z1 * (1 - t) + z2 * t;
    const len = Math.hypot(x, y, z) || 1;
    const ra = (((Math.atan2(y / len, x / len) * RAD2DEG) % 360) + 360) % 360;
    const dec = Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD2DEG;
    const p = projector.project(ra, dec, 220);
    if (p) pts.push(p);
  }
  return pts;
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  size: number,
  color: string
): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - size * Math.cos(angle - Math.PI / 6.5),
    to.y - size * Math.sin(angle - Math.PI / 6.5)
  );
  ctx.lineTo(
    to.x - size * 0.72 * Math.cos(angle),
    to.y - size * 0.72 * Math.sin(angle)
  );
  ctx.lineTo(
    to.x - size * Math.cos(angle + Math.PI / 6.5),
    to.y - size * Math.sin(angle + Math.PI / 6.5)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Render upright multiline text ONLY for explicit 'label' (텍스트) elements,
 * respecting dedicated textOpacity. Property names of shapes/asterisms are NOT drawn on canvas.
 */
function drawStandaloneTextElement(
  ctx: CanvasRenderingContext2D,
  anchorPt: { x: number; y: number },
  obj: AsterismObject,
  color: string,
  theme: ThemeMode,
  lodAlpha: number,
  width: number,
  height: number
): void {
  const rawText = (obj.memo ?? '').trim();
  if (!rawText) return;
  const lines = rawText.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return;

  if (
    anchorPt.x < -120 ||
    anchorPt.x > width + 120 ||
    anchorPt.y < -80 ||
    anchorPt.y > height + 80
  ) {
    return;
  }

  const textAlpha = Math.max(
    0.05,
    Math.min(1, (obj.textOpacity ?? obj.opacity ?? 0.95) * lodAlpha)
  );

  ctx.save();
  ctx.globalAlpha = textAlpha;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const fontSize = Math.max(8, Math.min(32, Math.round(obj.textSize ?? 11)));
  const lineHeight = Math.round(fontSize * 1.3);
  const totalHeight = (lines.length - 1) * lineHeight;
  const startY = anchorPt.y - Math.max(12, Math.round(fontSize * 1.1)) - totalHeight;

  const outlineStroke =
    theme === 'white'
      ? 'rgba(255,255,255,0.92)'
      : theme === 'red'
      ? 'rgba(8,0,0,0.92)'
      : 'rgba(6,9,16,0.92)';

  ctx.font = `600 ${fontSize}px "IBM Plex Sans", "Noto Sans KR", sans-serif`;
  ctx.lineWidth = Math.max(2.4, Number((fontSize * 0.25).toFixed(1)));
  ctx.strokeStyle = outlineStroke;
  ctx.fillStyle = color;

  for (let i = 0; i < lines.length; i++) {
    const ly = startY + i * lineHeight;
    ctx.strokeText(lines[i], anchorPt.x, ly);
    ctx.fillText(lines[i], anchorPt.x, ly);
  }

  ctx.restore();
}

interface NoteBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface NoteBoxLayout {
  boxRect: NoteBoxRect;
  headerRect: NoteBoxRect;
  lines: string[];
  baseWidth: number;
  baseHeight: number;
  baseHeaderH: number;
  baseBodyH: number;
  baseFontSize: number;
  baseLineHeight: number;
  baseHeaderFontSize: number;
  basePaddingX: number;
  baseBodyPadTop: number;
  baseBodyPadBottom: number;
  baseBorderRadius: number;
  fontSize: number;
  lineHeight: number;
  headerFontSize: number;
  collapsed: boolean;
  title: string;
  paddingX: number;
  bodyPadTop: number;
  bodyPadBottom: number;
  bodyTopY: number;
  borderRadius: number;
  scale: number;
}

let cachedNoteMeasureCtx: CanvasRenderingContext2D | null = null;
function getNoteMeasureCtx(): CanvasRenderingContext2D | null {
  if (cachedNoteMeasureCtx) return cachedNoteMeasureCtx;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  cachedNoteMeasureCtx = c.getContext('2d');
  return cachedNoteMeasureCtx;
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 30, g: 41, b: 59 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function isLightHexColor(hex: string): boolean {
  const { r, g, b } = parseHexRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum >= 0.58;
}

function measureTextWidthSafe(
  text: string,
  font: string,
  ctx?: CanvasRenderingContext2D | null
): number {
  const mCtx = ctx ?? getNoteMeasureCtx();
  if (mCtx) {
    mCtx.font = font;
    return mCtx.measureText(text).width;
  }
  let est = 0;
  for (let i = 0; i < text.length; i++) {
    est += text.charCodeAt(i) > 127 ? 10.5 : 6.2;
  }
  return est;
}

function wrapNoteParagraphs(
  rawText: string,
  maxContentWidth: number,
  font: string,
  ctx?: CanvasRenderingContext2D | null
): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return [];
  const paragraphs = normalized.split('\n');
  const out: string[] = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      out.push('');
      continue;
    }
    let current = '';
    for (let i = 0; i < para.length; i++) {
      const ch = para[i];
      const candidate = current + ch;
      if (current.length > 0 && measureTextWidthSafe(candidate, font, ctx) > maxContentWidth) {
        // Prefer breaking at last ASCII space if available near end of line
        const lastSpace = current.lastIndexOf(' ');
        if (lastSpace > Math.floor(current.length * 0.45)) {
          out.push(current.slice(0, lastSpace));
          current = current.slice(lastSpace + 1) + (ch === ' ' ? '' : ch);
        } else {
          out.push(current);
          current = ch === ' ' ? '' : ch;
        }
      } else {
        current = candidate;
      }
    }
    out.push(current);
  }
  return out;
}

function truncateTextToWidth(
  text: string,
  maxWidth: number,
  font: string,
  ctx?: CanvasRenderingContext2D | null
): string {
  if (measureTextWidthSafe(text, font, ctx) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureTextWidthSafe(text.slice(0, mid) + '…', font, ctx) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo) + '…' : '…';
}

/**
 * Resolve effective reference FOV for a Memo Box (falling back cleanly for legacy notes).
 */
export function resolveNoteRefFovDeg(obj: AsterismObject, fallbackRefFovDeg?: number): number {
  if (typeof obj.noteRefFovDeg === 'number' && Number.isFinite(obj.noteRefFovDeg) && obj.noteRefFovDeg > 0) {
    return obj.noteRefFovDeg;
  }
  if (typeof fallbackRefFovDeg === 'number' && Number.isFinite(fallbackRefFovDeg) && fallbackRefFovDeg > 0) {
    return fallbackRefFovDeg;
  }
  return 10;
}

/**
 * Compute uniform visual scale factor for a 'note' Memo Box relative to the chart FOV
 * at which it was created (or fitted via "현 화각에 맞추기"), matching stereographic projection scale.
 */
export function computeNoteBoxScale(
  obj: AsterismObject,
  currentFovDeg?: number,
  fallbackRefFovDeg?: number
): number {
  if (typeof currentFovDeg !== 'number' || !Number.isFinite(currentFovDeg) || currentFovDeg <= 0) {
    return 1;
  }
  const refFov = resolveNoteRefFovDeg(obj, fallbackRefFovDeg);
  const clampedRef = Math.max(0.02, Math.min(175, refFov));
  const clampedCur = Math.max(0.02, Math.min(175, currentFovDeg));
  const ratio = Math.tan((clampedRef * DEG2RAD) / 4) / Math.tan((clampedCur * DEG2RAD) / 4);
  return Math.max(0.06, Math.min(8.0, ratio));
}

export function computeNoteBoxLayout(
  anchorPt: { x: number; y: number },
  obj: AsterismObject,
  ctx?: CanvasRenderingContext2D | null,
  isEditing = false,
  currentFovDeg?: number,
  fallbackRefFovDeg?: number
): NoteBoxLayout {
  const scale = computeNoteBoxScale(obj, currentFovDeg, fallbackRefFovDeg);
  const baseFontSize = Math.max(8, Math.min(28, Math.round(obj.textSize ?? 11)));
  const baseLineHeight = Math.round(baseFontSize * 1.4);
  const baseMaxWidth = Math.max(110, Math.min(340, Math.round(obj.noteWidthPx ?? 185)));
  const collapsed = Boolean(obj.noteCollapsed);
  const title = (obj.label || '').trim() || '메모';
  const baseHeaderH = 22;
  const baseHeaderFontSize = 10.5;
  const basePaddingX = 9;
  const baseBodyPadTop = 6;
  const baseBodyPadBottom = 7;
  const baseBorderRadius = 6;

  const baseHeaderFont = `600 ${baseHeaderFontSize}px "IBM Plex Sans", "Noto Sans KR", sans-serif`;
  const baseBodyFont = `500 ${baseFontSize}px "IBM Plex Sans", "Noto Sans KR", sans-serif`;

  const bx = anchorPt.x + 11 * scale;
  const by = anchorPt.y - 11 * scale;
  const headerH = baseHeaderH * scale;
  const paddingX = basePaddingX * scale;
  const bodyPadTop = baseBodyPadTop * scale;
  const bodyPadBottom = baseBodyPadBottom * scale;
  const fontSize = baseFontSize * scale;
  const lineHeight = baseLineHeight * scale;
  const headerFontSize = baseHeaderFontSize * scale;
  const borderRadius = baseBorderRadius * scale;

  if (collapsed) {
    const titleW = measureTextWidthSafe(title, baseHeaderFont, ctx);
    const baseCompactW = Math.max(88, Math.min(baseMaxWidth, Math.ceil(titleW + 40)));
    const headerRect: NoteBoxRect = { x: bx, y: by, w: baseCompactW * scale, h: headerH };
    return {
      boxRect: headerRect,
      headerRect,
      lines: [],
      baseWidth: baseCompactW,
      baseHeight: baseHeaderH,
      baseHeaderH,
      baseBodyH: 0,
      baseFontSize,
      baseLineHeight,
      baseHeaderFontSize,
      basePaddingX,
      baseBodyPadTop,
      baseBodyPadBottom,
      baseBorderRadius,
      fontSize,
      lineHeight,
      headerFontSize,
      collapsed: true,
      title,
      paddingX,
      bodyPadTop,
      bodyPadBottom,
      bodyTopY: by + headerH,
      borderRadius,
      scale,
    };
  }

  // Wrap at base (unscaled) metrics so line breaks stay consistent at every zoom level
  const baseContentW = Math.max(60, baseMaxWidth - basePaddingX * 2);
  const rawMemo = obj.memo ?? '';
  const wrapped = wrapNoteParagraphs(rawMemo, baseContentW, baseBodyFont, ctx);
  const minLines = isEditing ? 3 : 1;
  const lineCount = Math.max(minLines, wrapped.length);
  const baseBodyH = baseBodyPadTop + lineCount * baseLineHeight + baseBodyPadBottom;
  const baseHeight = baseHeaderH + baseBodyH;
  const scaledW = baseMaxWidth * scale;
  const scaledBodyH = baseBodyH * scale;
  const headerRect: NoteBoxRect = { x: bx, y: by, w: scaledW, h: headerH };
  const boxRect: NoteBoxRect = { x: bx, y: by, w: scaledW, h: headerH + scaledBodyH };

  return {
    boxRect,
    headerRect,
    lines: wrapped,
    baseWidth: baseMaxWidth,
    baseHeight,
    baseHeaderH,
    baseBodyH,
    baseFontSize,
    baseLineHeight,
    baseHeaderFontSize,
    basePaddingX,
    baseBodyPadTop,
    baseBodyPadBottom,
    baseBorderRadius,
    fontSize,
    lineHeight,
    headerFontSize,
    collapsed: false,
    title,
    paddingX,
    bodyPadTop,
    bodyPadBottom,
    bodyTopY: by + headerH + bodyPadTop,
    borderRadius,
    scale,
  };
}

function drawNoteBoxElement(
  ctx: CanvasRenderingContext2D,
  anchorPt: { x: number; y: number },
  obj: AsterismObject,
  accentColor: string,
  theme: ThemeMode,
  lodAlpha: number,
  isSelected: boolean,
  isHoverPreview: boolean,
  isEditing: boolean,
  currentFovDeg: number,
  fallbackRefFovDeg: number,
  width: number,
  height: number
): void {
  const layout = computeNoteBoxLayout(
    anchorPt,
    obj,
    ctx,
    isEditing,
    currentFovDeg,
    fallbackRefFovDeg
  );
  const {
    boxRect,
    lines,
    baseWidth,
    baseHeight,
    baseHeaderH,
    baseFontSize,
    baseLineHeight,
    baseHeaderFontSize,
    basePaddingX,
    baseBodyPadTop,
    baseBorderRadius,
    collapsed,
    title,
    scale,
  } = layout;

  if (
    boxRect.x > width + 60 ||
    boxRect.x + boxRect.w < -60 ||
    boxRect.y > height + 60 ||
    boxRect.y + boxRect.h < -60
  ) {
    return;
  }

  const rawBg = obj.noteBgColor && /^#[0-9a-fA-F]{6}$/.test(obj.noteBgColor)
    ? obj.noteBgColor
    : '#1E293B';
  const effectiveBgHex = theme === 'red' ? '#240505' : rawBg;
  const isLightBg = theme === 'red' ? false : isLightHexColor(effectiveBgHex);
  const bgAlpha = Math.max(0.15, Math.min(1, (obj.noteBgOpacity ?? 0.92) * lodAlpha));
  const { r, g, b } = parseHexRgb(effectiveBgHex);

  const textColor =
    theme === 'red'
      ? '#FCA5A5'
      : isLightBg
      ? '#1E293B'
      : '#F8FAFC';
  const mutedTextColor =
    theme === 'red'
      ? 'rgba(252,165,165,0.62)'
      : isLightBg
      ? 'rgba(30,41,59,0.58)'
      : 'rgba(226,232,240,0.62)';
  const headerTint =
    theme === 'red'
      ? 'rgba(127,29,29,0.45)'
      : isLightBg
      ? 'rgba(15,23,42,0.085)'
      : 'rgba(255,255,255,0.08)';
  const dividerStroke =
    theme === 'red'
      ? 'rgba(239,68,68,0.35)'
      : isLightBg
      ? 'rgba(15,23,42,0.14)'
      : 'rgba(255,255,255,0.14)';

  // Render in base local space with uniform ctx.scale(scale, scale) around anchorPt
  // so text, card geometry, borders, and pin zoom in exact lockstep with the starfield.
  const lx = 11;
  const ly = -11;

  ctx.save();
  ctx.translate(anchorPt.x, anchorPt.y);
  ctx.scale(scale, scale);
  ctx.setLineDash([]);

  // 1. Anchor pin & short leader connector to header
  ctx.globalAlpha = Math.max(0.2, Math.min(1, lodAlpha));
  ctx.strokeStyle = accentColor;
  ctx.fillStyle = accentColor;
  ctx.lineWidth = isSelected || isHoverPreview ? 1.6 : 1.15;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(lx, ly + baseHeaderH * 0.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, isSelected ? 3.5 : 2.6, 0, Math.PI * 2);
  ctx.fill();

  // 2. Main memo card background & shadow
  ctx.save();
  ctx.shadowColor = isHoverPreview
    ? accentColor
    : theme === 'white'
    ? 'rgba(15,23,42,0.18)'
    : 'rgba(0,0,0,0.52)';
  ctx.shadowBlur = (isHoverPreview ? 12 : 8) * Math.min(1.6, Math.max(0.35, scale));
  ctx.shadowOffsetY = isHoverPreview ? 0 : 2 * Math.min(1.6, Math.max(0.35, scale));
  ctx.fillStyle = `rgba(${r},${g},${b},${bgAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.roundRect(lx, ly, baseWidth, baseHeight, baseBorderRadius);
  ctx.fill();
  ctx.restore();

  // 3. Top header tint strip (clickable fold/unfold zone)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(lx, ly, baseWidth, baseHeight, baseBorderRadius);
  ctx.clip();

  ctx.fillStyle = headerTint;
  ctx.fillRect(lx, ly, baseWidth, baseHeaderH);

  // Left color accent bar inside header
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = Math.max(0.3, Math.min(1, lodAlpha));
  ctx.fillRect(lx, ly, 3.5, baseHeaderH);

  if (!collapsed) {
    ctx.strokeStyle = dividerStroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lx, ly + baseHeaderH + 0.5);
    ctx.lineTo(lx + baseWidth, ly + baseHeaderH + 0.5);
    ctx.stroke();
  }
  ctx.restore();

  // 4. Outer card border
  ctx.globalAlpha = Math.max(0.25, Math.min(1, lodAlpha));
  ctx.strokeStyle =
    isEditing || isSelected || isHoverPreview
      ? accentColor
      : theme === 'red'
      ? 'rgba(239,68,68,0.55)'
      : isLightBg
      ? 'rgba(15,23,42,0.28)'
      : 'rgba(148,163,184,0.42)';
  ctx.lineWidth = isEditing || isSelected || isHoverPreview ? 1.8 : 1.0;
  ctx.beginPath();
  ctx.roundRect(lx, ly, baseWidth, baseHeight, baseBorderRadius);
  ctx.stroke();

  // 5. Header chevron icon + title + collapse state cue
  ctx.globalAlpha = Math.max(0.2, Math.min(1, lodAlpha));
  const chevCx = lx + 11.5;
  const chevCy = ly + baseHeaderH * 0.5;
  ctx.fillStyle = textColor;
  ctx.beginPath();
  if (collapsed) {
    // Right-pointing triangle ▸
    ctx.moveTo(chevCx - 2.2, chevCy - 3.6);
    ctx.lineTo(chevCx + 3.0, chevCy);
    ctx.lineTo(chevCx - 2.2, chevCy + 3.6);
  } else {
    // Down-pointing triangle ▾
    ctx.moveTo(chevCx - 3.6, chevCy - 2.0);
    ctx.lineTo(chevCx + 3.6, chevCy - 2.0);
    ctx.lineTo(chevCx, chevCy + 3.2);
  }
  ctx.closePath();
  ctx.fill();

  const headerFont = `600 ${baseHeaderFontSize}px "IBM Plex Sans", "Noto Sans KR", sans-serif`;
  ctx.font = headerFont;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textColor;
  const maxTitleW = Math.max(12, baseWidth - 30);
  const displayTitle = truncateTextToWidth(title, maxTitleW, headerFont, ctx);
  ctx.fillText(displayTitle, lx + 19, ly + baseHeaderH * 0.5 + 0.5);

  // Subtle folded dot cue on right edge when collapsed and has memo text
  if (collapsed && (obj.memo ?? '').trim().length > 0) {
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(lx + baseWidth - 8, ly + baseHeaderH * 0.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Wrapped multiline memo body when expanded (suppressed while inline HTML textarea is active)
  if (!collapsed && !isEditing) {
    const bodyFont = `500 ${baseFontSize}px "IBM Plex Sans", "Noto Sans KR", sans-serif`;
    const localBodyTopY = ly + baseHeaderH + baseBodyPadTop;
    ctx.font = bodyFont;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    if (lines.length === 0) {
      ctx.fillStyle = mutedTextColor;
      ctx.fillText('클릭하여 메모 입력...', lx + basePaddingX, localBodyTopY);
    } else {
      ctx.fillStyle = textColor;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], lx + basePaddingX, localBodyTopY + i * baseLineHeight);
      }
    }
  }

  ctx.restore();
}

export interface RenderAsterismsOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  currentFovDeg: number;
  theme: ThemeMode;
  projector: AsterismProjector;
  store: AsterismStoreState;
  drawingActive: boolean;
  activeTool?: AsterismTool;
  eyepieceFovDeg?: number;
  finderFovDeg?: number;
  reticleLineWidth?: number;
  reticleOpacity?: number;
  showReticleLabel?: boolean;
  reticleLabelDirection?: OpticsLabelDirection;
  selectedObjectId: string | null;
  editingNoteId?: string | null;
  draft: AsterismDraftState | null;
  hoverSnap: AsterismSnapPreview | null;
  hoverPreview?: ChartHoverPreview | null;
  isInnerClip?: boolean;
  isSensorPhoto?: boolean;
}

/**
 * Render all visible user-drawn Asterisms, Star Chains, Circles, Polygons, Direction Vectors,
 * and Standalone Multiline Text elements, plus interactive draft preview, linked optical circle preview,
 * magnetic snap ring, live PA/separation readout, and vertex/midpoint edit handles.
 */
export function renderAsterismsPass(opts: RenderAsterismsOptions): void {
  const {
    ctx,
    width,
    height,
    currentFovDeg,
    theme,
    projector,
    store,
    drawingActive,
    activeTool = 'select',
    eyepieceFovDeg = 1.2,
    finderFovDeg = 7.0,
    reticleLineWidth = 1.4,
    reticleOpacity = 0.85,
    showReticleLabel = true,
    reticleLabelDirection = 'ne',
    selectedObjectId,
    editingNoteId = null,
    draft,
    hoverSnap,
    hoverPreview,
    isInnerClip,
    isSensorPhoto,
  } = opts;

  if (isSensorPhoto) return;

  const visibleLayerIds = new Set(store.layers.filter((l) => l.visible).map((l) => l.id));
  const asterismMap = new Map<string, AsterismGroup>(store.asterisms.map((g) => [g.id, g]));

  for (const obj of store.objects) {
    const isSelected = drawingActive && obj.id === selectedObjectId;
    const parentGrp = asterismMap.get(obj.asterismId);
    const effectiveLayerId = parentGrp ? parentGrp.layerId : obj.layerId;
    const layerVisible = visibleLayerIds.has(effectiveLayerId);
    const groupVisible = parentGrp ? parentGrp.visible : true;

    const isHoverPreview =
      Boolean(hoverPreview) &&
      ((hoverPreview!.kind === 'asterism_layer' && effectiveLayerId === hoverPreview!.layerId) ||
        (hoverPreview!.kind === 'asterism_group' && obj.asterismId === hoverPreview!.asterismId) ||
        (hoverPreview!.kind === 'asterism_object' && obj.id === hoverPreview!.objectId));

    if ((!layerVisible || !groupVisible) && !isSelected && !isHoverPreview) continue;

    const fovRange = parentGrp ? parentGrp.visibleFovRange : obj.visibleFovRange;
    let lodAlpha = computeLodFadeAlpha(currentFovDeg, fovRange);
    if (lodAlpha <= 0.01) {
      if (isSelected) {
        lodAlpha = 0.4;
      } else if (isHoverPreview) {
        lodAlpha = 0.9;
      } else {
        continue;
      }
    } else if (isHoverPreview) {
      lodAlpha = Math.max(0.88, lodAlpha);
    }

    const color = resolveAsterismColor(obj.color, theme);
    const effAlpha = isHoverPreview
      ? Math.max(0.75, Math.min(1, obj.opacity * lodAlpha))
      : Math.max(0.05, Math.min(1, obj.opacity * lodAlpha));

    const projectedVerts: ({ x: number; y: number } | null)[] = obj.vertices.map((v) =>
      projector.project(v.raDeg, v.decDeg, 260)
    );
    const validPts = projectedVerts.filter((p): p is { x: number; y: number } => p !== null);
    if (validPts.length === 0 && obj.type !== 'circle') continue;

    ctx.save();
    ctx.globalAlpha = effAlpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = isHoverPreview
      ? obj.lineWidth + 1.0
      : isSelected
      ? obj.lineWidth + 0.7
      : obj.lineWidth;
    if (isHoverPreview) {
      ctx.shadowColor = color;
      ctx.shadowBlur = theme === 'white' ? 4 : 9;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (obj.type === 'polyline' && obj.vertices.length >= 2) {
      applyLineDash(ctx, obj.lineStyle, obj.lineWidth);
      if (obj.smooth && validPts.length >= 3 && validPts.length === obj.vertices.length) {
        strokeCatmullRom(ctx, validPts);
      } else {
        for (let i = 0; i < obj.vertices.length - 1; i++) {
          const segPts = projectGreatCircleSegment(obj.vertices[i], obj.vertices[i + 1], projector);
          if (segPts.length < 2) continue;
          ctx.beginPath();
          ctx.moveTo(segPts[0].x, segPts[0].y);
          for (let k = 1; k < segPts.length; k++) {
            if (Math.hypot(segPts[k].x - segPts[k - 1].x, segPts[k].y - segPts[k - 1].y) > 900) {
              ctx.moveTo(segPts[k].x, segPts[k].y);
            } else {
              ctx.lineTo(segPts[k].x, segPts[k].y);
            }
          }
          ctx.stroke();
        }
      }

      ctx.setLineDash([]);
      for (const pt of validPts) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isSelected ? 3.2 : 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (obj.type === 'polygon' && obj.vertices.length >= 3) {
      const polyScreenPts: { x: number; y: number }[] = [];
      for (let i = 0; i < obj.vertices.length; i++) {
        const a = obj.vertices[i];
        const b = obj.vertices[(i + 1) % obj.vertices.length];
        const seg = projectGreatCircleSegment(a, b, projector);
        if (seg.length > 0) {
          for (let k = 0; k < seg.length - 1; k++) polyScreenPts.push(seg[k]);
        }
      }
      if (polyScreenPts.length >= 3) {
        let hasJump = false;
        for (let i = 1; i < polyScreenPts.length; i++) {
          if (
            Math.hypot(
              polyScreenPts[i].x - polyScreenPts[i - 1].x,
              polyScreenPts[i].y - polyScreenPts[i - 1].y
            ) > 900
          ) {
            hasJump = true;
            break;
          }
        }
        if (!hasJump) {
          ctx.beginPath();
          ctx.moveTo(polyScreenPts[0].x, polyScreenPts[0].y);
          for (let i = 1; i < polyScreenPts.length; i++) {
            ctx.lineTo(polyScreenPts[i].x, polyScreenPts[i].y);
          }
          ctx.closePath();

          const fillAlpha = Math.max(0, Math.min(0.45, obj.fillAlpha ?? 0.08));
          if (fillAlpha > 0) {
            ctx.save();
            ctx.globalAlpha = fillAlpha * lodAlpha;
            ctx.fillStyle = color;
            ctx.fill();
            ctx.restore();
          }

          applyLineDash(ctx, obj.lineStyle, obj.lineWidth);
          ctx.stroke();
        }
      }
    } else if (obj.type === 'circle' && obj.vertices.length >= 1) {
      const center = obj.vertices[0];
      const radiusDeg = getCircleRadiusDeg(obj);
      const circleGeom = projectSphericalCircleRuns(
        center.raDeg,
        center.decDeg,
        radiusDeg,
        projector,
        72,
        Math.max(3200, Math.max(width, height) * 4)
      );
      if (circleGeom.runs.length > 0) {
        ctx.beginPath();
        if (circleGeom.closed && circleGeom.runs.length === 1) {
          const ring = circleGeom.runs[0];
          ctx.moveTo(ring[0].x, ring[0].y);
          for (let i = 1; i < ring.length; i++) {
            ctx.lineTo(ring[i].x, ring[i].y);
          }
          ctx.closePath();

          const fillAlpha = Math.max(0, Math.min(0.45, obj.fillAlpha ?? 0));
          if (fillAlpha > 0) {
            ctx.save();
            ctx.globalAlpha = fillAlpha * lodAlpha;
            ctx.fillStyle = color;
            ctx.fill();
            ctx.restore();
          }
        } else {
          for (const run of circleGeom.runs) {
            ctx.moveTo(run[0].x, run[0].y);
            for (let i = 1; i < run.length; i++) {
              ctx.lineTo(run[i].x, run[i].y);
            }
          }
        }

        applyLineDash(ctx, obj.lineStyle, obj.lineWidth);
        ctx.stroke();

        if (obj.linkedTitle && obj.linkedTitle.trim() && circleGeom.allPts.length >= 8) {
          const dir: OpticsLabelDirection = obj.linkedTitleDirection ?? 'ne';
          const anchor = findCircleRimAnchor(circleGeom.allPts, dir);
          if (anchor) {
            drawCircleRimLabel(
              ctx,
              anchor.x,
              anchor.y,
              dir,
              obj.linkedTitle,
              color,
              theme,
              effAlpha
            );
          }
        }
      }
      // Subtle center crosshair when selected
      if (isSelected && projectedVerts[0]) {
        const cp = projectedVerts[0];
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cp.x - 5, cp.y);
        ctx.lineTo(cp.x + 5, cp.y);
        ctx.moveTo(cp.x, cp.y - 5);
        ctx.lineTo(cp.x, cp.y + 5);
        ctx.stroke();
      }
    } else if (obj.type === 'arrow' && obj.vertices.length >= 2) {
      applyLineDash(ctx, obj.lineStyle, obj.lineWidth);
      let firstFrom: { x: number; y: number } | null = null;
      let firstTo: { x: number; y: number } | null = null;
      let lastFrom: { x: number; y: number } | null = null;
      let lastTo: { x: number; y: number } | null = null;

      for (let i = 0; i < obj.vertices.length - 1; i++) {
        const segPts = projectGreatCircleSegment(obj.vertices[i], obj.vertices[i + 1], projector);
        if (segPts.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(segPts[0].x, segPts[0].y);
        for (let k = 1; k < segPts.length; k++) {
          ctx.lineTo(segPts[k].x, segPts[k].y);
        }
        ctx.stroke();
        if (!firstFrom) {
          firstFrom = segPts[0];
          firstTo = segPts[1];
        }
        lastFrom = segPts[segPts.length - 2];
        lastTo = segPts[segPts.length - 1];
      }

      const arrowSize = 9 + Math.min(6, obj.lineWidth) * 1.4;
      const showStartArrow = Boolean(obj.arrowStart);
      const showEndArrow = obj.arrowEnd !== false;

      if (showStartArrow && firstFrom && firstTo) {
        drawArrowhead(ctx, firstTo, firstFrom, arrowSize, color);
      }
      if (showEndArrow && lastFrom && lastTo) {
        drawArrowhead(ctx, lastFrom, lastTo, arrowSize, color);
      }

      const ext = obj.extensionFactor ?? 1;
      if (ext > 1.05 && obj.vertices.length >= 2) {
        const vA = obj.vertices[obj.vertices.length - 2];
        const vB = obj.vertices[obj.vertices.length - 1];
        const baseSep = angularDistanceDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);
        const pa = positionAngleDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);
        const target = destinationPointSpherical(vA.raDeg, vA.decDeg, pa, baseSep * ext);
        const extPts = projectGreatCircleSegment(vB, target, projector);
        if (extPts.length >= 2) {
          ctx.save();
          ctx.globalAlpha = effAlpha * 0.78;
          ctx.setLineDash([3, 4]);
          ctx.lineWidth = Math.max(1, obj.lineWidth * 0.85);
          ctx.beginPath();
          ctx.moveTo(extPts[0].x, extPts[0].y);
          for (let k = 1; k < extPts.length; k++) ctx.lineTo(extPts[k].x, extPts[k].y);
          ctx.stroke();

          // Draw perpendicular tick marks (마디선) and x2, x3... labels at each integer multiple (skip x1)
          const maxIntMult = Math.floor(ext + 1e-6);
          const tickHalfLen = 5.5 + Math.min(4, obj.lineWidth * 0.65);
          const haloColor =
            theme === 'white'
              ? 'rgba(255,255,255,0.88)'
              : theme === 'red'
              ? 'rgba(10,0,0,0.85)'
              : 'rgba(5,9,18,0.82)';

          ctx.setLineDash([]);
          ctx.lineWidth = Math.max(1.2, obj.lineWidth * 0.9);
          ctx.font = '600 9.5px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          for (let mult = 2; mult <= maxIntMult; mult++) {
            // Skip drawing a tick mark at the final arrow tip itself so it never collides with the arrowhead
            if (Math.abs(ext - mult) < 0.08) continue;

            const sepM = baseSep * mult;
            const ptM = destinationPointSpherical(vA.raDeg, vA.decDeg, pa, sepM);
            const projM = projector.project(ptM.raDeg, ptM.decDeg);
            if (!projM) continue;

            // Compute local screen tangent using a small step back along the great-circle ray
            const stepBack = Math.min(baseSep * 0.12, 0.35);
            const ptPrev = destinationPointSpherical(
              vA.raDeg,
              vA.decDeg,
              pa,
              Math.max(0, sepM - stepBack)
            );
            const projPrev = projector.project(ptPrev.raDeg, ptPrev.decDeg);
            let tx = 1;
            let ty = 0;
            if (projPrev) {
              const dx = projM.x - projPrev.x;
              const dy = projM.y - projPrev.y;
              const d = Math.hypot(dx, dy);
              if (d > 1e-4) {
                tx = dx / d;
                ty = dy / d;
              }
            }
            // Perpendicular unit vector (prefer upper/right side for label consistency)
            let nx = -ty;
            let ny = tx;
            if (ny > 0.15) {
              nx = -nx;
              ny = -ny;
            }

            // Perpendicular tick line (마디선)
            ctx.save();
            ctx.globalAlpha = Math.min(1, effAlpha * 0.92);
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.moveTo(projM.x - nx * tickHalfLen, projM.y - ny * tickHalfLen);
            ctx.lineTo(projM.x + nx * tickHalfLen, projM.y + ny * tickHalfLen);
            ctx.stroke();

            // Multiple text (x2, x3, ...)
            const labelDist = tickHalfLen + 9;
            const lx = projM.x + nx * labelDist;
            const ly = projM.y + ny * labelDist;
            const multLabel = `x${mult}`;
            ctx.lineWidth = 3;
            ctx.strokeStyle = haloColor;
            ctx.strokeText(multLabel, lx, ly);
            ctx.fillStyle = color;
            ctx.fillText(multLabel, lx, ly);
            ctx.restore();
          }

          const tipPrev = extPts[extPts.length - 2];
          const tip = extPts[extPts.length - 1];
          const tipArrowSize = 9 + Math.min(6, obj.lineWidth) * 1.3;
          ctx.globalAlpha = Math.min(1, effAlpha);
          if (showEndArrow) {
            drawArrowhead(ctx, tipPrev, tip, tipArrowSize, color);
          }

          const tdx = tip.x - tipPrev.x;
          const tdy = tip.y - tipPrev.y;
          const td = Math.hypot(tdx, tdy) || 1;
          const tux = tdx / td;
          const tuy = tdy / td;

          ctx.setLineDash([]);
          ctx.font = '600 9.5px "IBM Plex Mono", monospace';
          const isExactInt = Math.abs(ext - Math.round(ext)) < 0.08 && ext >= 2;
          const multStr = isExactInt ? `x${Math.round(ext)}` : `x${ext.toFixed(1)}`;
          const tipText = `${multStr} · ${formatAngularSeparation(baseSep * ext)}`;

          const labelOffset = 10;
          const labelX = tip.x + tux * labelOffset;
          const labelY = tip.y + tuy * labelOffset;
          ctx.textAlign = Math.abs(tux) < 0.25 ? 'center' : tux > 0 ? 'left' : 'right';
          ctx.textBaseline =
            Math.abs(tuy) > 0.75 ? (tuy > 0 ? 'top' : 'bottom') : 'middle';

          ctx.save();
          ctx.lineWidth = 3;
          ctx.strokeStyle = haloColor;
          ctx.strokeText(tipText, labelX, labelY);
          ctx.fillStyle = color;
          ctx.fillText(tipText, labelX, labelY);
          ctx.restore();
          ctx.restore();
        }
      }
    } else if (obj.type === 'divider' && obj.vertices.length >= 2) {
      const vA = obj.vertices[0];
      const vB = obj.vertices[obj.vertices.length - 1];
      const segPts = projectGreatCircleSegment(vA, vB, projector);
      if (segPts.length >= 2) {
        applyLineDash(ctx, obj.lineStyle, obj.lineWidth);
        ctx.beginPath();
        ctx.moveTo(segPts[0].x, segPts[0].y);
        for (let k = 1; k < segPts.length; k++) {
          if (Math.hypot(segPts[k].x - segPts[k - 1].x, segPts[k].y - segPts[k - 1].y) > 900) {
            ctx.moveTo(segPts[k].x, segPts[k].y);
          } else {
            ctx.lineTo(segPts[k].x, segPts[k].y);
          }
        }
        ctx.stroke();

        const divCount = Math.max(2, Math.min(12, Math.round(obj.divisionCount ?? 4)));
        const showDivLabels = obj.divisionShowLabels !== false;
        const totalSep = angularDistanceDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);
        const pa = positionAngleDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);
        const tickHalfBase = 5.5 + Math.min(4, obj.lineWidth * 0.65);
        const haloColor =
          theme === 'white'
            ? 'rgba(255,255,255,0.9)'
            : theme === 'red'
            ? 'rgba(10,0,0,0.88)'
            : 'rgba(5,9,18,0.86)';

        const divProjected: ({ x: number; y: number } | null)[] = [];
        for (let k = 0; k <= divCount; k++) {
          const frac = k / divCount;
          const ptCel =
            k === 0
              ? { raDeg: vA.raDeg, decDeg: vA.decDeg }
              : k === divCount
              ? { raDeg: vB.raDeg, decDeg: vB.decDeg }
              : destinationPointSpherical(vA.raDeg, vA.decDeg, pa, totalSep * frac);
          divProjected.push(projector.project(ptCel.raDeg, ptCel.decDeg, 220));
        }

        const pStart = divProjected[0];
        const pEnd = divProjected[divCount];
        const approxSegPx =
          pStart && pEnd ? Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y) / divCount : 0;

        ctx.setLineDash([]);
        ctx.lineWidth = Math.max(1.2, obj.lineWidth * 0.95);
        ctx.font = '600 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (let k = 0; k <= divCount; k++) {
          const pCur = divProjected[k];
          if (!pCur) continue;
          const pPrev = k > 0 ? divProjected[k - 1] : null;
          const pNext = k < divCount ? divProjected[k + 1] : null;
          let tx = 1;
          let ty = 0;
          if (pPrev && pNext) {
            const dx = pNext.x - pPrev.x;
            const dy = pNext.y - pPrev.y;
            const d = Math.hypot(dx, dy);
            if (d > 1e-4) {
              tx = dx / d;
              ty = dy / d;
            }
          } else if (pNext) {
            const dx = pNext.x - pCur.x;
            const dy = pNext.y - pCur.y;
            const d = Math.hypot(dx, dy);
            if (d > 1e-4) {
              tx = dx / d;
              ty = dy / d;
            }
          } else if (pPrev) {
            const dx = pCur.x - pPrev.x;
            const dy = pCur.y - pPrev.y;
            const d = Math.hypot(dx, dy);
            if (d > 1e-4) {
              tx = dx / d;
              ty = dy / d;
            }
          }
          let nx = -ty;
          let ny = tx;
          if (ny > 0.15) {
            nx = -nx;
            ny = -ny;
          }

          const isEndpoint = k === 0 || k === divCount;
          const isMidpoint = divCount % 2 === 0 && k === divCount / 2;
          const tickLen = isEndpoint
            ? tickHalfBase * 1.25
            : isMidpoint
            ? tickHalfBase * 1.12
            : tickHalfBase;

          ctx.strokeStyle = color;
          ctx.beginPath();
          ctx.moveTo(pCur.x - nx * tickLen, pCur.y - ny * tickLen);
          ctx.lineTo(pCur.x + nx * tickLen, pCur.y + ny * tickLen);
          ctx.stroke();

          if (!isEndpoint) {
            ctx.beginPath();
            ctx.arc(pCur.x, pCur.y, Math.max(1.8, Math.min(3.2, obj.lineWidth * 0.9)), 0, Math.PI * 2);
            ctx.fill();
          }

          if (showDivLabels && !isEndpoint && approxSegPx >= 15) {
            const labelDist = tickLen + 8.5;
            const lx = pCur.x + nx * labelDist;
            const ly = pCur.y + ny * labelDist;
            const tickNum = obj.divisionReverseLabels ? divCount - k : k;
            const txt = String(tickNum);
            ctx.save();
            ctx.lineWidth = 2.8;
            ctx.strokeStyle = haloColor;
            ctx.strokeText(txt, lx, ly);
            ctx.fillStyle = color;
            ctx.fillText(txt, lx, ly);
            ctx.restore();
          }
        }
      }
    } else if (obj.type === 'label' && validPts.length >= 1) {
      // Subtle anchor marker for standalone text element (visible mainly in drawing mode or faintly)
      const p = validPts[0];
      const textAlpha = Math.max(
        0.05,
        Math.min(1, (obj.textOpacity ?? obj.opacity ?? 0.95) * lodAlpha)
      );
      ctx.globalAlpha = isSelected ? Math.max(0.6, textAlpha) : textAlpha * 0.65;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    ctx.restore();

    // ONLY render text on canvas for explicit 'label' (텍스트) or 'note' (메모상자) elements
    if (obj.type === 'label' && validPts.length >= 1) {
      drawStandaloneTextElement(ctx, validPts[0], obj, color, theme, lodAlpha, width, height);
    } else if (obj.type === 'note' && validPts.length >= 1) {
      const fallbackRefFov =
        parentGrp?.savedView?.fsz ?? Math.max(0.5, Math.min(15, fovRange[1] * 0.25));
      drawNoteBoxElement(
        ctx,
        validPts[0],
        obj,
        color,
        theme,
        lodAlpha,
        isSelected,
        isHoverPreview,
        !isInnerClip && editingNoteId === obj.id,
        currentFovDeg,
        fallbackRefFov,
        width,
        height
      );
    }

    // Interactive vertex & midpoint handles when selected in Drawing Mode (outer pass only)
    if (isSelected && !isInnerClip) {
      ctx.save();
      if (
        obj.type !== 'label' &&
        obj.type !== 'note' &&
        obj.type !== 'circle' &&
        obj.type !== 'divider' &&
        obj.vertices.length >= 2
      ) {
        const segCount = obj.type === 'polygon' ? obj.vertices.length : obj.vertices.length - 1;
        for (let i = 0; i < segCount; i++) {
          const a = obj.vertices[i];
          const b = obj.vertices[(i + 1) % obj.vertices.length];
          const mid = sphericalMidpoint(a.raDeg, a.decDeg, b.raDeg, b.decDeg);
          const mp = projector.project(mid.raDeg, mid.decDeg, 40);
          if (!mp) continue;
          ctx.fillStyle = theme === 'white' ? '#FFFFFF' : '#0B1120';
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(mp.x, mp.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(mp.x - 2.2, mp.y);
          ctx.lineTo(mp.x + 2.2, mp.y);
          ctx.moveTo(mp.x, mp.y - 2.2);
          ctx.lineTo(mp.x, mp.y + 2.2);
          ctx.stroke();
        }
      }

      // For circle: draw center handle (index 0) and radius edge handle (index 1)
      if (obj.type === 'circle' && obj.vertices.length >= 1) {
        const centerPt = projectedVerts[0];
        if (centerPt) {
          ctx.fillStyle = theme === 'white' ? '#FFFFFF' : '#070B14';
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(centerPt.x, centerPt.y, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        const edgeVertex =
          obj.vertices[1] ??
          destinationPointSpherical(
            obj.vertices[0].raDeg,
            obj.vertices[0].decDeg,
            90,
            getCircleRadiusDeg(obj)
          );
        const edgePt = projector.project(edgeVertex.raDeg, edgeVertex.decDeg, 80);
        if (edgePt) {
          ctx.fillStyle = color;
          ctx.strokeStyle = theme === 'white' ? '#FFFFFF' : '#070B14';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(edgePt.x, edgePt.y, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < projectedVerts.length; i++) {
          const pt = projectedVerts[i];
          if (!pt) continue;
          ctx.fillStyle = theme === 'white' ? '#FFFFFF' : '#070B14';
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Active in-progress draft preview + linked optical circle preview + magnetic snap HUD (outer pass)
  if (drawingActive && !isInnerClip) {
    const activeColor = resolveAsterismColor(store.settings.defaultColor, theme);

    // Live Eyepiece / Finder linked Circle Preview centered on hoverSnap
    if (
      activeTool === 'circle' &&
      !draft &&
      hoverSnap &&
      (store.settings.circleLinkEyepiece || store.settings.circleLinkFinder)
    ) {
      const isEyepiece = store.settings.circleLinkEyepiece;
      const linkedRadiusDeg = isEyepiece
        ? Math.max(0.02, eyepieceFovDeg / 2)
        : Math.max(0.1, finderFovDeg / 2);
      const linkedTitle = formatLinkedReticleTitle(
        isEyepiece ? 'eyepiece' : 'finder',
        linkedRadiusDeg * 2
      );
      const circleGeom = projectSphericalCircleRuns(
        hoverSnap.raDeg,
        hoverSnap.decDeg,
        linkedRadiusDeg,
        projector,
        72,
        Math.max(3200, Math.max(width, height) * 4)
      );
      if (circleGeom.runs.length > 0) {
        const effPreviewWidth = Math.max(0.5, Math.min(6.0, reticleLineWidth));
        const effPreviewAlpha = Math.max(0.1, Math.min(1.0, reticleOpacity));
        ctx.save();
        ctx.strokeStyle = activeColor;
        ctx.fillStyle = activeColor;
        ctx.lineWidth = effPreviewWidth;
        ctx.globalAlpha = effPreviewAlpha;
        applyLineDash(ctx, store.settings.defaultLineStyle, effPreviewWidth);
        ctx.beginPath();
        if (circleGeom.closed && circleGeom.runs.length === 1) {
          const ring = circleGeom.runs[0];
          ctx.moveTo(ring[0].x, ring[0].y);
          for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i].x, ring[i].y);
          ctx.closePath();
          if (store.settings.defaultCircleFillEnabled && store.settings.defaultFillAlpha > 0) {
            ctx.save();
            ctx.globalAlpha = store.settings.defaultFillAlpha;
            ctx.fill();
            ctx.restore();
          }
        } else {
          for (const run of circleGeom.runs) {
            ctx.moveTo(run[0].x, run[0].y);
            for (let i = 1; i < run.length; i++) ctx.lineTo(run[i].x, run[i].y);
          }
        }
        ctx.stroke();

        if (showReticleLabel && circleGeom.allPts.length >= 8) {
          const anchor = findCircleRimAnchor(circleGeom.allPts, reticleLabelDirection);
          if (anchor) {
            drawCircleRimLabel(
              ctx,
              anchor.x,
              anchor.y,
              reticleLabelDirection,
              linkedTitle,
              activeColor,
              theme,
              effPreviewAlpha
            );
          }
        }
        ctx.restore();
      }
    }

    if (draft && draft.vertices.length > 0) {
      ctx.save();
      ctx.strokeStyle = activeColor;
      ctx.fillStyle = activeColor;
      ctx.lineWidth = store.settings.defaultLineWidth;
      ctx.globalAlpha = 0.92;
      applyLineDash(ctx, store.settings.defaultLineStyle, store.settings.defaultLineWidth);

      if (draft.type === 'circle') {
        const center = draft.vertices[0];
        const cp = projector.project(center.raDeg, center.decDeg, 240);
        if (hoverSnap) {
          const rDeg = Math.max(
            0.01,
            angularDistanceDeg(center.raDeg, center.decDeg, hoverSnap.raDeg, hoverSnap.decDeg)
          );
          const circleGeom = projectSphericalCircleRuns(
            center.raDeg,
            center.decDeg,
            rDeg,
            projector,
            72,
            Math.max(3200, Math.max(width, height) * 4)
          );
          if (circleGeom.runs.length > 0) {
            ctx.beginPath();
            if (circleGeom.closed && circleGeom.runs.length === 1) {
              const ring = circleGeom.runs[0];
              ctx.moveTo(ring[0].x, ring[0].y);
              for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i].x, ring[i].y);
              ctx.closePath();
              if (store.settings.defaultCircleFillEnabled && store.settings.defaultFillAlpha > 0) {
                ctx.save();
                ctx.globalAlpha = store.settings.defaultFillAlpha;
                ctx.fill();
                ctx.restore();
              }
            } else {
              for (const run of circleGeom.runs) {
                ctx.moveTo(run[0].x, run[0].y);
                for (let i = 1; i < run.length; i++) ctx.lineTo(run[i].x, run[i].y);
              }
            }
            ctx.stroke();
          }
          if (cp) {
            ctx.setLineDash([3, 3]);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cp.x, cp.y);
            ctx.lineTo(hoverSnap.x, hoverSnap.y);
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.fillStyle = theme === 'white' ? '#FFFFFF' : '#0B1120';
            ctx.beginPath();
            ctx.arc(cp.x, cp.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            const mx = (cp.x + hoverSnap.x) / 2;
            const my = (cp.y + hoverSnap.y) / 2 - 14;
            const txt = `R ${formatAngularSeparation(rDeg)} · Ø ${formatAngularSeparation(rDeg * 2)}`;
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            const tw = ctx.measureText(txt).width;
            ctx.fillStyle =
              theme === 'white'
                ? 'rgba(255,255,255,0.92)'
                : theme === 'red'
                ? 'rgba(18,2,2,0.92)'
                : 'rgba(10,15,28,0.92)';
            ctx.strokeStyle = activeColor;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(mx - tw / 2 - 5, my - 8, tw + 10, 16, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = activeColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(txt, mx, my + 0.5);
          }
        } else if (cp) {
          ctx.setLineDash([]);
          ctx.fillStyle = theme === 'white' ? '#FFFFFF' : '#0B1120';
          ctx.beginPath();
          ctx.arc(cp.x, cp.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        const allDraftVerts: AsterismVertex[] = hoverSnap
          ? [
              ...draft.vertices,
              {
                raDeg: hoverSnap.raDeg,
                decDeg: hoverSnap.decDeg,
                catalogId: hoverSnap.catalogId,
                starName: hoverSnap.starName,
                mag: hoverSnap.mag,
              },
            ]
          : draft.vertices;

        const projectedDraft = allDraftVerts
          .map((v) => projector.project(v.raDeg, v.decDeg, 260))
          .filter((p): p is { x: number; y: number } => p !== null);

        if (draft.type === 'polyline' && store.settings.defaultSmooth && projectedDraft.length >= 3) {
          strokeCatmullRom(ctx, projectedDraft);
        } else if (projectedDraft.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(projectedDraft[0].x, projectedDraft[0].y);
          for (let i = 1; i < projectedDraft.length; i++) {
            ctx.lineTo(projectedDraft[i].x, projectedDraft[i].y);
          }
          if (draft.type === 'polygon' && projectedDraft.length >= 3) {
            ctx.closePath();
            ctx.save();
            ctx.globalAlpha = store.settings.defaultFillAlpha;
            ctx.fill();
            ctx.restore();
          }
          ctx.stroke();

          if (draft.type === 'arrow') {
            if (store.settings.defaultArrowStart) {
              drawArrowhead(ctx, projectedDraft[1], projectedDraft[0], 10, activeColor);
            }
            if (store.settings.defaultArrowEnd) {
              drawArrowhead(
                ctx,
                projectedDraft[projectedDraft.length - 2],
                projectedDraft[projectedDraft.length - 1],
                10,
                activeColor
              );
            }
          } else if (draft.type === 'divider' && allDraftVerts.length >= 2) {
            const vA = allDraftVerts[0];
            const vB = allDraftVerts[allDraftVerts.length - 1];
            const divCount = Math.max(2, Math.min(12, Math.round(store.settings.defaultDivisionCount ?? 4)));
            const totalSep = angularDistanceDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);
            const pa = positionAngleDeg(vA.raDeg, vA.decDeg, vB.raDeg, vB.decDeg);
            const p0 = projectedDraft[0];
            const p1 = projectedDraft[projectedDraft.length - 1];
            const dx = p1.x - p0.x;
            const dy = p1.y - p0.y;
            const dLen = Math.hypot(dx, dy) || 1;
            let nx = -dy / dLen;
            let ny = dx / dLen;
            if (ny > 0.15) {
              nx = -nx;
              ny = -ny;
            }
            ctx.save();
            ctx.setLineDash([]);
            ctx.lineWidth = Math.max(1.2, store.settings.defaultLineWidth * 0.95);
            const showDraftLabels = store.settings.defaultDivisionShowLabels !== false;
            const reverseDraftLabels = Boolean(store.settings.defaultDivisionReverseLabels);
            const approxDraftSegPx = dLen / divCount;
            const draftHaloColor =
              theme === 'white'
                ? 'rgba(255,255,255,0.9)'
                : theme === 'red'
                ? 'rgba(10,0,0,0.88)'
                : 'rgba(5,9,18,0.86)';
            ctx.font = '600 9.5px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (let k = 0; k <= divCount; k++) {
              const frac = k / divCount;
              const ptCel =
                k === 0
                  ? { raDeg: vA.raDeg, decDeg: vA.decDeg }
                  : k === divCount
                  ? { raDeg: vB.raDeg, decDeg: vB.decDeg }
                  : destinationPointSpherical(vA.raDeg, vA.decDeg, pa, totalSep * frac);
              const pp = projector.project(ptCel.raDeg, ptCel.decDeg, 220);
              if (!pp) continue;
              const isEnd = k === 0 || k === divCount;
              const tLen = isEnd ? 7.5 : 5.5;
              ctx.beginPath();
              ctx.moveTo(pp.x - nx * tLen, pp.y - ny * tLen);
              ctx.lineTo(pp.x + nx * tLen, pp.y + ny * tLen);
              ctx.stroke();
              if (showDraftLabels && !isEnd && approxDraftSegPx >= 15) {
                const lx = pp.x + nx * (tLen + 8.5);
                const ly = pp.y + ny * (tLen + 8.5);
                const txt = String(reverseDraftLabels ? divCount - k : k);
                ctx.save();
                ctx.lineWidth = 2.6;
                ctx.strokeStyle = draftHaloColor;
                ctx.strokeText(txt, lx, ly);
                ctx.fillStyle = activeColor;
                ctx.fillText(txt, lx, ly);
                ctx.restore();
              }
            }
            ctx.restore();
          }
        }

        ctx.setLineDash([]);
        for (const v of draft.vertices) {
          const p = projector.project(v.raDeg, v.decDeg, 60);
          if (!p) continue;
          ctx.fillStyle = theme === 'white' ? '#FFFFFF' : '#0B1120';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (hoverSnap && draft.vertices.length >= 1) {
          const prevV = draft.vertices[draft.vertices.length - 1];
          const prevP = projector.project(prevV.raDeg, prevV.decDeg, 200);
          const sepDeg = angularDistanceDeg(
            prevV.raDeg,
            prevV.decDeg,
            hoverSnap.raDeg,
            hoverSnap.decDeg
          );
          const pa = positionAngleDeg(prevV.raDeg, prevV.decDeg, hoverSnap.raDeg, hoverSnap.decDeg);
          if (prevP && sepDeg > 0.0002) {
            const mx = (prevP.x + hoverSnap.x) / 2;
            const my = (prevP.y + hoverSnap.y) / 2 - 14;
            const txt =
              draft.type === 'divider'
                ? (() => {
                    const n = Math.max(2, Math.min(12, Math.round(store.settings.defaultDivisionCount ?? 4)));
                    return `${n}등분 · 간격 ${formatAngularSeparation(sepDeg / n)} (총 ${formatAngularSeparation(sepDeg)})`;
                  })()
                : `${formatAngularSeparation(sepDeg)} · PA ${pa.toFixed(1)}°`;
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            const tw = ctx.measureText(txt).width;
            ctx.fillStyle =
              theme === 'white'
                ? 'rgba(255,255,255,0.92)'
                : theme === 'red'
                ? 'rgba(18,2,2,0.92)'
                : 'rgba(10,15,28,0.92)';
            ctx.strokeStyle = activeColor;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(mx - tw / 2 - 5, my - 8, tw + 10, 16, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = activeColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(txt, mx, my + 0.5);
          }
        }
      }
      ctx.restore();
    }

    // Magnetic Snap Indicator Reticle on cursor
    if (hoverSnap) {
      ctx.save();
      ctx.strokeStyle = hoverSnap.snapped ? activeColor : 'rgba(148,163,184,0.7)';
      ctx.lineWidth = hoverSnap.snapped ? 1.5 : 1;
      if (!hoverSnap.snapped) ctx.setLineDash([2.5, 2.5]);
      ctx.beginPath();
      ctx.arc(hoverSnap.x, hoverSnap.y, hoverSnap.snapped ? 9 : 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (hoverSnap.snapped) {
        ctx.beginPath();
        ctx.moveTo(hoverSnap.x - 13, hoverSnap.y);
        ctx.lineTo(hoverSnap.x - 6, hoverSnap.y);
        ctx.moveTo(hoverSnap.x + 6, hoverSnap.y);
        ctx.lineTo(hoverSnap.x + 13, hoverSnap.y);
        ctx.moveTo(hoverSnap.x, hoverSnap.y - 13);
        ctx.lineTo(hoverSnap.x, hoverSnap.y - 6);
        ctx.moveTo(hoverSnap.x, hoverSnap.y + 6);
        ctx.lineTo(hoverSnap.x, hoverSnap.y + 13);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Hit-test vertices, midpoints (for selected object), and bodies of visible asterisms.
 */
export function hitTestAsterisms(
  px: number,
  py: number,
  store: AsterismStoreState,
  selectedObjectId: string | null,
  currentFovDeg: number,
  projector: AsterismProjector
): AsterismHitResult | null {
  const visibleLayers = new Set(store.layers.filter((l) => l.visible).map((l) => l.id));
  const asterismMap = new Map<string, AsterismGroup>(store.asterisms.map((g) => [g.id, g]));

  // 1. Prioritize vertex & midpoint handles of the currently selected object
  if (selectedObjectId) {
    const sel = store.objects.find((o) => o.id === selectedObjectId);
    if (sel) {
      if (sel.type === 'circle' && sel.vertices.length >= 1) {
        const cPt = projector.project(sel.vertices[0].raDeg, sel.vertices[0].decDeg, 80);
        if (cPt) {
          const d = Math.hypot(px - cPt.x, py - cPt.y);
          if (d <= 12) {
            return { objectId: sel.id, kind: 'vertex', vertexIndex: 0, x: cPt.x, y: cPt.y, distPx: d };
          }
        }
        const edgeV =
          sel.vertices[1] ??
          destinationPointSpherical(
            sel.vertices[0].raDeg,
            sel.vertices[0].decDeg,
            90,
            getCircleRadiusDeg(sel)
          );
        const ePt = projector.project(edgeV.raDeg, edgeV.decDeg, 80);
        if (ePt) {
          const d = Math.hypot(px - ePt.x, py - ePt.y);
          if (d <= 12) {
            return { objectId: sel.id, kind: 'vertex', vertexIndex: 1, x: ePt.x, y: ePt.y, distPx: d };
          }
        }
      } else {
        for (let i = 0; i < sel.vertices.length; i++) {
          const pt = projector.project(sel.vertices[i].raDeg, sel.vertices[i].decDeg, 80);
          if (!pt) continue;
          const d = Math.hypot(px - pt.x, py - pt.y);
          if (d <= 12) {
            return {
              objectId: sel.id,
              kind: 'vertex',
              vertexIndex: i,
              x: pt.x,
              y: pt.y,
              distPx: d,
            };
          }
        }
        if (
          sel.type !== 'label' &&
          sel.type !== 'note' &&
          sel.type !== 'divider' &&
          sel.vertices.length >= 2
        ) {
          const segCount = sel.type === 'polygon' ? sel.vertices.length : sel.vertices.length - 1;
          for (let i = 0; i < segCount; i++) {
            const a = sel.vertices[i];
            const b = sel.vertices[(i + 1) % sel.vertices.length];
            const mid = sphericalMidpoint(a.raDeg, a.decDeg, b.raDeg, b.decDeg);
            const mp = projector.project(mid.raDeg, mid.decDeg, 60);
            if (!mp) continue;
            const d = Math.hypot(px - mp.x, py - mp.y);
            if (d <= 10) {
              return {
                objectId: sel.id,
                kind: 'midpoint',
                segmentIndex: i,
                x: mp.x,
                y: mp.y,
                distPx: d,
              };
            }
          }
        }
      }
    }
  }

  // 2. Hit-test any visible asterism body / circle / label marker
  let best: AsterismHitResult | null = null;
  for (let idx = store.objects.length - 1; idx >= 0; idx--) {
    const obj = store.objects[idx];
    const parentGrp = asterismMap.get(obj.asterismId);
    const effLayerId = parentGrp ? parentGrp.layerId : obj.layerId;
    const isVisible = visibleLayers.has(effLayerId) && (parentGrp ? parentGrp.visible : true);
    if (!isVisible && obj.id !== selectedObjectId) continue;
    const fovRange = parentGrp ? parentGrp.visibleFovRange : obj.visibleFovRange;
    const lod = computeLodFadeAlpha(currentFovDeg, fovRange);
    if (lod <= 0.01 && obj.id !== selectedObjectId) continue;

    if (obj.type === 'circle' && obj.vertices.length >= 1) {
      const center = obj.vertices[0];
      const radiusDeg = getCircleRadiusDeg(obj);
      const circlePts = projectSphericalCircle(center.raDeg, center.decDeg, radiusDeg, projector, 48);
      for (let i = 0; i < circlePts.length; i++) {
        const p1 = circlePts[i];
        const p2 = circlePts[(i + 1) % circlePts.length];
        const d = pointToSegmentDistance(px, py, p1.x, p1.y, p2.x, p2.y);
        if (d <= 10 && (!best || d < best.distPx)) {
          best = {
            objectId: obj.id,
            kind: 'body',
            x: (p1.x + p2.x) / 2,
            y: (p1.y + p2.y) / 2,
            distPx: d,
          };
        }
      }
      continue;
    }

    const pts = obj.vertices.map((v) => projector.project(v.raDeg, v.decDeg, 160));
    if (obj.type === 'label') {
      const p = pts[0];
      if (p) {
        const d = Math.hypot(px - p.x, py - p.y);
        if (d <= 26 && (!best || d < best.distPx)) {
          best = { objectId: obj.id, kind: 'body', x: p.x, y: p.y, distPx: d };
        }
      }
      continue;
    }

    if (obj.type === 'note') {
      const p = pts[0];
      if (p) {
        const fallbackRefFov =
          parentGrp?.savedView?.fsz ?? Math.max(0.5, Math.min(15, fovRange[1] * 0.25));
        const { headerRect, boxRect } = computeNoteBoxLayout(
          p,
          obj,
          null,
          false,
          currentFovDeg,
          fallbackRefFov
        );
        if (
          px >= headerRect.x &&
          px <= headerRect.x + headerRect.w &&
          py >= headerRect.y &&
          py <= headerRect.y + headerRect.h
        ) {
          return {
            objectId: obj.id,
            kind: 'note_header',
            x: headerRect.x + headerRect.w * 0.5,
            y: headerRect.y + headerRect.h * 0.5,
            distPx: 0,
          };
        }
        if (
          px >= boxRect.x &&
          px <= boxRect.x + boxRect.w &&
          py >= boxRect.y &&
          py <= boxRect.y + boxRect.h
        ) {
          const d = 1;
          if (!best || d < best.distPx) {
            best = {
              objectId: obj.id,
              kind: 'body',
              x: boxRect.x + boxRect.w * 0.5,
              y: boxRect.y + boxRect.h * 0.5,
              distPx: d,
            };
          }
        }
      }
      continue;
    }

    const segCount = obj.type === 'polygon' ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      if (!p1 || !p2) continue;
      const d = pointToSegmentDistance(px, py, p1.x, p1.y, p2.x, p2.y);
      if (d <= 10 && (!best || d < best.distPx)) {
        best = {
          objectId: obj.id,
          kind: 'body',
          x: (p1.x + p2.x) / 2,
          y: (p1.y + p2.y) / 2,
          distPx: d,
        };
      }
    }
  }

  return best;
}

/**
 * Hit-test visible 'note' memo boxes distinguishing their top collapsible header bar vs. editable body,
 * enabling fold/unfold and direct inline editing even when Drawing Mode is OFF.
 */
export function hitTestAsterismNote(
  px: number,
  py: number,
  store: AsterismStoreState,
  currentFovDeg: number,
  projector: AsterismProjector,
  editingNoteId: string | null = null
): { objectId: string; zone: 'header' | 'body' } | null {
  if (!store || store.objects.length === 0) return null;
  const visibleLayers = new Set(store.layers.filter((l) => l.visible).map((l) => l.id));
  const asterismMap = new Map<string, AsterismGroup>(store.asterisms.map((g) => [g.id, g]));

  for (let idx = store.objects.length - 1; idx >= 0; idx--) {
    const obj = store.objects[idx];
    if (obj.type !== 'note' || obj.vertices.length === 0) continue;
    const parentGrp = asterismMap.get(obj.asterismId);
    const effLayerId = parentGrp ? parentGrp.layerId : obj.layerId;
    if (!visibleLayers.has(effLayerId) || (parentGrp && !parentGrp.visible)) continue;
    const fovRange = parentGrp ? parentGrp.visibleFovRange : obj.visibleFovRange;
    if (computeLodFadeAlpha(currentFovDeg, fovRange) <= 0.01) continue;

    const p = projector.project(obj.vertices[0].raDeg, obj.vertices[0].decDeg, 160);
    if (!p) continue;
    const fallbackRefFov =
      parentGrp?.savedView?.fsz ?? Math.max(0.5, Math.min(15, fovRange[1] * 0.25));
    const { headerRect, boxRect } = computeNoteBoxLayout(
      p,
      obj,
      null,
      editingNoteId === obj.id,
      currentFovDeg,
      fallbackRefFov
    );
    if (
      px >= headerRect.x &&
      px <= headerRect.x + headerRect.w &&
      py >= headerRect.y &&
      py <= headerRect.y + headerRect.h
    ) {
      return { objectId: obj.id, zone: 'header' };
    }
    if (
      !obj.noteCollapsed &&
      px >= boxRect.x &&
      px <= boxRect.x + boxRect.w &&
      py >= boxRect.y &&
      py <= boxRect.y + boxRect.h
    ) {
      return { objectId: obj.id, zone: 'body' };
    }
  }
  return null;
}

export function hitTestAsterismNoteHeader(
  px: number,
  py: number,
  store: AsterismStoreState,
  currentFovDeg: number,
  projector: AsterismProjector
): string | null {
  const hit = hitTestAsterismNote(px, py, store, currentFovDeg, projector);
  return hit?.zone === 'header' ? hit.objectId : null;
}
