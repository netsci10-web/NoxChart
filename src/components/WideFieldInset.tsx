import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, GripVertical, Maximize2, Minimize2, X } from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import { useDraggablePanel } from '../hooks/useDraggablePanel';
import {
  AsterismStoreState,
  ChartViewState,
  LayerSettings,
  ObserverConfig,
  OpticsSettings,
  SelectedItem,
  ThemeMode,
  UiThemePresetId,
} from '../types/astronomy';
import {
  createProjectionParams,
  DEG2RAD,
  getHorizonSensorScreenAngleDeg,
  getLSTDeg,
  getProjectionPerspectiveD,
  getStereographicRadiusPx,
  panProjectionCenter,
  projectRadialFactor,
  projectStereographic,
  projectStereographicRaw,
  ProjectionParams,
  RAD2DEG,
  unprojectRadialAngle,
  unprojectStereographic,
} from '../utils/astronomy';
import { formatCatalogCode } from '../utils/catalogNames';
import { getThemePalette } from '../utils/chartRenderer';
import { LabelPlacer } from '../utils/labelPlacer';
import { getUiTheme } from '../utils/themeClasses';

export interface WideFieldInsetProps {
  view: ChartViewState;
  theme: ThemeMode;
  uiThemePreset?: UiThemePresetId;
  layers: LayerSettings;
  optics: OpticsSettings;
  observer: ObserverConfig;
  catalogs: CatalogSnapshot;
  selected: SelectedItem | null;
  asterismStore?: AsterismStoreState;
  mainSize: { width: number; height: number };
  hudLeftPx: number;
  onPanTo: (raDeg: number, decDeg: number) => void;
  onCloseInset: () => void;
}

type InsetFovPreset = 'auto' | 30 | 60 | 90;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatFovCompact(deg: number): string {
  if (deg >= 10) return `${Math.round(deg)}°`;
  if (deg >= 1) return `${deg.toFixed(1)}°`;
  const arcmin = deg * 60;
  return arcmin >= 10 ? `${Math.round(arcmin)}′` : `${arcmin.toFixed(1)}′`;
}

function getSelectedRaDec(selected: SelectedItem | null): { ra: number; dec: number; label: string } | null {
  if (!selected) return null;
  if (selected.kind === 'star') {
    return {
      ra: selected.data.ra,
      dec: selected.data.dec,
      label: selected.data.koName || selected.data.name || selected.data.bayer || selected.data.id,
    };
  }
  if (selected.kind === 'dso') {
    return {
      ra: selected.data.ra,
      dec: selected.data.dec,
      label: formatCatalogCode(selected.data.id) || selected.data.id,
    };
  }
  if (selected.kind === 'double') {
    return {
      ra: selected.data.ra,
      dec: selected.data.dec,
      label: selected.data.koName || selected.data.name || selected.data.disc,
    };
  }
  if (selected.kind === 'planet') {
    return {
      ra: selected.data.ra,
      dec: selected.data.dec,
      label: selected.data.koName || selected.data.name,
    };
  }
  return null;
}

export const WideFieldInset: React.FC<WideFieldInsetProps> = ({
  view,
  theme,
  uiThemePreset,
  layers,
  optics,
  observer,
  catalogs,
  selected,
  asterismStore,
  mainSize,
  hudLeftPx,
  onPanTo,
  onCloseInset,
}) => {
  const ui = getUiTheme(theme);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projRef = useRef<ProjectionParams | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startProj: ProjectionParams;
    moved: boolean;
  } | null>(null);

  const [minimized, setMinimized] = useState(false);
  const drag = useDraggablePanel('wide-field-inset');
  const [fovPreset, setFovPreset] = useState<InsetFovPreset>('auto');
  const [customFovDeg, setCustomFovDeg] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isCompact = mainSize.width > 0 && mainSize.width < 640;
  const canvasW = isCompact ? 184 : 236;
  const canvasH = isCompact ? 140 : 180;

  // Effective camera sensor dimensions (accounting for mosaic multipliers)
  const sensorDims = useMemo(() => {
    const mosaicSupported = Boolean(optics.sensorMosaicSupported);
    const mosaicMax = clamp(optics.sensorMosaicMaxScale ?? 2.0, 1.2, 4.0);
    const scaleW = mosaicSupported ? clamp(optics.sensorMosaicScaleW ?? 1.0, 1.0, mosaicMax) : 1.0;
    const scaleH = mosaicSupported ? clamp(optics.sensorMosaicScaleH ?? 1.0, 1.0, mosaicMax) : 1.0;
    return {
      scaleW,
      scaleH,
      isMosaicExpanded: mosaicSupported && (scaleW > 1.001 || scaleH > 1.001),
      effW: optics.sensorWidthDeg * scaleW,
      effH: optics.sensorHeightDeg * scaleH,
    };
  }, [
    optics.sensorMosaicSupported,
    optics.sensorMosaicMaxScale,
    optics.sensorMosaicScaleW,
    optics.sensorMosaicScaleH,
    optics.sensorWidthDeg,
    optics.sensorHeightDeg,
  ]);

  // Exact angular dimensions of the main viewport (accounting for main canvas aspect ratio)
  const mainViewportSpan = useMemo(() => {
    const mw = Math.max(1, mainSize.width);
    const mh = Math.max(1, mainSize.height);
    const minDim = Math.min(mw, mh);
    const projection = view.projection ?? 'hybrid';
    const projD = getProjectionPerspectiveD(view.fsz, projection);
    const halfShortRho = projectRadialFactor((view.fsz * DEG2RAD) / 2, projD, projection);
    const vertFovDeg =
      2 * unprojectRadialAngle(halfShortRho * (mh / minDim), projD, projection) * RAD2DEG;
    const horizFovDeg =
      2 * unprojectRadialAngle(halfShortRho * (mw / minDim), projD, projection) * RAD2DEG;
    return { vertFovDeg, horizFovDeg };
  }, [mainSize.width, mainSize.height, view.fsz, view.projection]);

  // Compute constellation-centered wide-field inset FOV (short-axis FOV, exact match to hybrid projection)
  const effectiveInsetFov = useMemo(() => {
    if (customFovDeg !== null) {
      return clamp(customFovDeg, 10, 145);
    }
    if (fovPreset !== 'auto') {
      // Honor explicit user preset exactly so selected angle and displayed scale always match
      return fovPreset;
    }

    // Auto mode: constellation-scale context (at least ~48°) while always comfortably containing
    // both vertical and horizontal bounds of the main viewport and active optical reticles
    const insetAspect = canvasW / canvasH;
    const minForMainVert = mainViewportSpan.vertFovDeg * 1.45;
    const mainHorizHalfTan = Math.tan((Math.min(165, mainViewportSpan.horizFovDeg) * DEG2RAD) / 4);
    const minForMainHoriz =
      4 * Math.atan((mainHorizHalfTan * 1.35) / insetAspect) * RAD2DEG;

    const opticalSpan = Math.max(
      optics.showEyepiece ? optics.eyepieceFovDeg : 0,
      optics.showSensorBox ? Math.max(sensorDims.effW, sensorDims.effH) : 0,
      optics.showFinder7x50 ? optics.finderFovDeg ?? 7.0 : 0
    );
    const constellationBase = Math.max(48, opticalSpan * 12);
    return clamp(Math.max(constellationBase, minForMainVert, minForMainHoriz), 35, 140);
  }, [
    customFovDeg,
    fovPreset,
    canvasW,
    canvasH,
    mainViewportSpan.vertFovDeg,
    mainViewportSpan.horizFovDeg,
    optics.showEyepiece,
    optics.eyepieceFovDeg,
    optics.showSensorBox,
    optics.showFinder7x50,
    optics.finderFovDeg,
    sensorDims.effW,
    sensorDims.effH,
  ]);

  // Render the constellation-centered wide-field finder canvas (no stars)
  useEffect(() => {
    if (minimized) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(canvasW * dpr);
    const targetH = Math.round(canvasH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = canvasW;
    const h = canvasH;
    const cx = w / 2;
    const cy = h / 2;
    const palette = getThemePalette(theme, uiThemePreset);
    const lstDeg = getLSTDeg(observer.timestampMs, observer.lon);

    // Always project upright (unflipped true sky) so orientation stays clear even when eyepiece is flipped
    const insetView: ChartViewState = {
      ...view,
      fsz: effectiveInsetFov,
      flipH: false,
      flipV: false,
    };
    const insetProj = createProjectionParams(insetView, w, h, lstDeg, observer.lat, 0);
    projRef.current = insetProj;

    // Exact stereographic angular-diameter-to-radius helper matching chartRenderer.ts
    const insetStereoRadiusPx = (diameterDeg: number) =>
      getStereographicRadiusPx(diameterDeg, effectiveInsetFov, w, h);

    // 1. Sky background
    ctx.fillStyle = palette.skyCircleBg;
    ctx.fillRect(0, 0, w, h);

    // 2. Subtle Milky Way backdrop for immediate galactic context
    if (layers.showMilkyWay && catalogs.milkyWay.length > 0) {
      ctx.save();
      ctx.fillStyle = palette.milkyWayFill;
      ctx.globalAlpha = theme === 'white' ? 0.36 : 0.48;
      for (let li = 0; li < catalogs.milkyWay.length; li++) {
        const mwLayer = catalogs.milkyWay[li];
        for (let pi = 0; pi < mwLayer.polys.length; pi++) {
          const poly = mwLayer.polys[pi];
          if (poly.length < 3) continue;
          const step = poly.length > 60 ? 2 : 1;
          let started = false;
          let anyInBounds = false;
          let prevX = 0;
          let prevY = 0;
          ctx.beginPath();
          for (let i = 0; i < poly.length; i += step) {
            const [ra, dec] = poly[i];
            const pt = projectStereographicRaw(ra, dec, insetProj, -0.05);
            if (!pt) {
              started = false;
              continue;
            }
            if (pt.x >= -20 && pt.x <= w + 20 && pt.y >= -20 && pt.y <= h + 20) {
              anyInBounds = true;
            }
            if (!started) {
              ctx.moveTo(pt.x, pt.y);
              started = true;
            } else if (Math.hypot(pt.x - prevX, pt.y - prevY) < Math.max(w, h) * 0.65) {
              ctx.lineTo(pt.x, pt.y);
            } else {
              ctx.moveTo(pt.x, pt.y);
            }
            prevX = pt.x;
            prevY = pt.y;
          }
          if (anyInBounds) {
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    // 3. Subtle IAU Constellation Boundaries
    if (catalogs.constellationBoundaries.length > 0) {
      ctx.save();
      ctx.strokeStyle = palette.constellationBoundary;
      ctx.globalAlpha = theme === 'white' ? 0.32 : 0.28;
      ctx.lineWidth = 0.7;
      ctx.setLineDash([2.5, 2.5]);
      ctx.beginPath();
      for (let i = 0; i < catalogs.constellationBoundaries.length; i++) {
        const poly = catalogs.constellationBoundaries[i];
        if (poly.length < 2) continue;
        let prevPt: { x: number; y: number } | null = null;
        for (let j = 0; j < poly.length; j++) {
          const [ra, dec] = poly[j];
          const pt = projectStereographicRaw(ra, dec, insetProj, 0.02);
          if (!pt) {
            prevPt = null;
            continue;
          }
          if (prevPt) {
            const outOfBounds =
              (prevPt.x < -30 && pt.x < -30) ||
              (prevPt.x > w + 30 && pt.x > w + 30) ||
              (prevPt.y < -30 && pt.y < -30) ||
              (prevPt.y > h + 30 && pt.y > h + 30);
            if (!outOfBounds && Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y) < Math.max(w, h) * 0.85) {
              ctx.moveTo(prevPt.x, prevPt.y);
              ctx.lineTo(pt.x, pt.y);
            }
          }
          prevPt = pt;
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Primary Constellation Stick Figures (centerpiece of the wide-field inset)
    const useTraditional = layers.constellationLineStyle === 'traditional';
    const conLabelCandidates: { x: number; y: number; distSq: number; text: string }[] = [];
    if (catalogs.constellations.length > 0) {
      ctx.save();
      ctx.strokeStyle =
        theme !== 'red' &&
        layers.constellationLineColor &&
        /^#[0-9A-Fa-f]{6}$/.test(layers.constellationLineColor.trim())
          ? layers.constellationLineColor.trim()
          : palette.constellationLine;
      ctx.globalAlpha = theme === 'white' ? 0.85 : 0.9;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < catalogs.constellations.length; i++) {
        const con = catalogs.constellations[i];
        const segs =
          useTraditional && con.traditionalLines && con.traditionalLines.length > 0
            ? con.traditionalLines
            : con.lines;
        for (let s = 0; s < segs.length; s++) {
          const [ra1, dec1, ra2, dec2] = segs[s];
          const p1 = projectStereographicRaw(ra1, dec1, insetProj, 0.02);
          const p2 = projectStereographicRaw(ra2, dec2, insetProj, 0.02);
          if (!p1 || !p2) continue;
          if (
            (p1.x < -35 && p2.x < -35) ||
            (p1.x > w + 35 && p2.x > w + 35) ||
            (p1.y < -35 && p2.y < -35) ||
            (p1.y > h + 35 && p2.y > h + 35)
          ) {
            continue;
          }
          if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > Math.max(w, h) * 1.15) continue;
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
        }

        const cPt = projectStereographic(con.ra, con.dec, insetProj, -6);
        if (cPt) {
          const conText =
            layers.starLabelLanguage === 'en' ? con.abbr : con.koName.replace(/자리$/, '');
          const dx = cPt.x - cx;
          const dy = cPt.y - cy;
          conLabelCandidates.push({
            x: cPt.x,
            y: cPt.y,
            distSq: dx * dx + dy * dy,
            text: conText,
          });
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 5. Visible user drawing / star-hopping paths preview (lightweight)
    if (asterismStore && asterismStore.objects.length > 0) {
      const visibleLayers = new Set(
        asterismStore.layers.filter((l) => l.visible).map((l) => l.id)
      );
      const visibleGroups = new Set(
        asterismStore.asterisms.filter((g) => g.visible).map((g) => g.id)
      );
      ctx.save();
      for (let i = 0; i < asterismStore.objects.length; i++) {
        const obj = asterismStore.objects[i];
        if (!visibleLayers.has(obj.layerId) || !visibleGroups.has(obj.asterismId)) continue;
        if (obj.type === 'label' || obj.type === 'note' || obj.vertices.length === 0) continue;

        ctx.strokeStyle = theme === 'red' ? '#EF4444' : obj.color || '#38BDF8';
        ctx.globalAlpha = clamp((obj.opacity ?? 0.8) * 0.72, 0.28, 0.85);
        ctx.lineWidth = 1.05;
        if (obj.lineStyle === 'dashed') ctx.setLineDash([3, 2]);
        else if (obj.lineStyle === 'dashdot') ctx.setLineDash([4, 2, 1, 2]);
        else ctx.setLineDash([]);

        if (obj.type === 'circle' && obj.radiusDeg && obj.radiusDeg > 0) {
          const centerPt = projectStereographic(
            obj.vertices[0].raDeg,
            obj.vertices[0].decDeg,
            insetProj,
            24
          );
          if (centerPt) {
            const rPx = insetStereoRadiusPx(obj.radiusDeg * 2);
            if (rPx >= 1.5 && rPx <= Math.max(w, h) * 1.2) {
              ctx.beginPath();
              ctx.arc(centerPt.x, centerPt.y, rPx, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
          continue;
        }

        if (obj.vertices.length >= 2) {
          const pts: { x: number; y: number }[] = [];
          for (let vi = 0; vi < obj.vertices.length; vi++) {
            const v = obj.vertices[vi];
            const pt = projectStereographicRaw(v.raDeg, v.decDeg, insetProj, 0.05);
            if (pt) pts.push({ x: pt.x, y: pt.y });
          }
          if (pts.length >= 2) {
            const inBounds = pts.some(
              (p) => p.x >= -15 && p.x <= w + 15 && p.y >= -15 && p.y <= h + 15
            );
            if (inBounds) {
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].y);
              for (let pi = 1; pi < pts.length; pi++) {
                ctx.lineTo(pts[pi].x, pts[pi].y);
              }
              if (obj.type === 'polygon') ctx.closePath();
              ctx.stroke();
            }
          }
        }
      }
      ctx.restore();
    }

    // 6. Selected target highlight marker (helps keep bearings toward target while hopping)
    const selTarget = getSelectedRaDec(selected);
    if (selTarget) {
      const selPt = projectStereographic(selTarget.ra, selTarget.dec, insetProj, 10);
      if (selPt) {
        ctx.save();
        ctx.strokeStyle = palette.selectionRing;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([2.5, 2]);
        ctx.beginPath();
        ctx.arc(selPt.x, selPt.y, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. Prominent non-overlapping Constellation Names (prioritized from center outward)
    const labelPlacer = new LabelPlacer();
    // Reserve North compass zone (top-left) and center optical reticle from label overlap
    labelPlacer.registerObstacle(16, 17, 16);
    labelPlacer.registerObstacle(cx, cy, 11);

    conLabelCandidates.sort((a, b) => a.distSq - b.distSq);
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.font = '600 9.5px "Pretendard", sans-serif';
    ctx.fillStyle = palette.constellationName;
    let conLabeled = 0;
    for (let i = 0; i < conLabelCandidates.length && conLabeled < 12; i++) {
      const c = conLabelCandidates[i];
      const textW = ctx.measureText(c.text).width;
      const pos = labelPlacer.placeLabel(c.x, c.y, 1, textW, 11, w, h, 'default');
      if (pos) {
        ctx.globalAlpha = i === 0 ? 0.94 : 0.78;
        ctx.fillText(c.text, pos.x, pos.y);
        conLabeled++;
      }
    }
    ctx.restore();

    // 8. Exact Current Main Viewport Footprint Polygon (stereographically projected main canvas edges)
    if (mainSize.width > 40 && mainSize.height > 40) {
      const mainProj = createProjectionParams(
        { ...view, flipH: false, flipV: false },
        mainSize.width,
        mainSize.height,
        lstDeg,
        observer.lat,
        0
      );
      const samplesPerEdge = 10;
      const edgePoints: { x: number; y: number }[] = [];
      let allOutsideInset = true;
      const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
        for (let k = 0; k < samplesPerEdge; k++) {
          const t = k / samplesPerEdge;
          const mx = x0 + (x1 - x0) * t;
          const my = y0 + (y1 - y0) * t;
          const eq = unprojectStereographic(mx, my, mainProj);
          if (!eq) continue;
          const ip = projectStereographicRaw(eq.raDeg, eq.decDeg, insetProj, -0.15);
          if (ip) {
            edgePoints.push({ x: ip.x, y: ip.y });
            if (ip.x >= -4 && ip.x <= w + 4 && ip.y >= -4 && ip.y <= h + 4) {
              allOutsideInset = false;
            }
          }
        }
      };
      addEdge(0, 0, mainSize.width, 0);
      addEdge(mainSize.width, 0, mainSize.width, mainSize.height);
      addEdge(mainSize.width, mainSize.height, 0, mainSize.height);
      addEdge(0, mainSize.height, 0, 0);

      if (edgePoints.length >= 4 && !allOutsideInset) {
        ctx.save();
        ctx.strokeStyle =
          theme === 'white'
            ? 'rgba(15, 23, 42, 0.48)'
            : theme === 'red'
            ? 'rgba(248, 113, 113, 0.48)'
            : 'rgba(226, 232, 240, 0.46)';
        ctx.lineWidth = 1.0;
        ctx.setLineDash([3, 2.5]);
        ctx.beginPath();
        ctx.moveTo(edgePoints[0].x, edgePoints[0].y);
        for (let i = 1; i < edgePoints.length; i++) {
          ctx.lineTo(edgePoints[i].x, edgePoints[i].y);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9. Exact True-to-Scale Optical FOV Footprints at Center (Finder 7x50, Eyepiece, Camera Sensor)
    // 9a. Finder circle (if enabled alongside eyepiece/sensor)
    if (optics.showFinder7x50) {
      const finderFov = optics.finderFovDeg ?? 7.0;
      const fRadius = insetStereoRadiusPx(finderFov);
      if (fRadius >= 1.5 && fRadius < Math.max(w, h) * 1.1) {
        ctx.save();
        ctx.strokeStyle =
          theme !== 'red' &&
          optics.finderColor &&
          /^#[0-9a-fA-F]{6}$/.test(optics.finderColor.trim())
            ? optics.finderColor.trim()
            : theme === 'red'
            ? 'rgba(239, 68, 68, 0.55)'
            : theme === 'white'
            ? '#0284C7'
            : '#38BDF8';
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 1.0;
        ctx.setLineDash([3, 2.5]);
        ctx.beginPath();
        ctx.arc(cx, cy, fRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9b. Eyepiece circular footprint (exact stereographic radius — never falsely inflated)
    if (optics.showEyepiece) {
      const epRadius = insetStereoRadiusPx(optics.eyepieceFovDeg);
      const epColor =
        theme !== 'red' &&
        optics.eyepieceColor &&
        /^#[0-9a-fA-F]{6}$/.test(optics.eyepieceColor.trim())
          ? optics.eyepieceColor.trim()
          : theme === 'white'
          ? '#D97706'
          : theme === 'red'
          ? '#EF4444'
          : '#F59E0B';
      ctx.save();

      if (epRadius < 1.5) {
        // Sub-pixel true FOV: crisp center dot + outer locator crosshair brackets
        ctx.fillStyle = epColor;
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.arc(cx, cy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const clampedR = Math.min(epRadius, Math.max(w, h) * 1.1);
        ctx.fillStyle = epColor;
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        ctx.arc(cx, cy, clampedR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = epColor;
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.arc(cx, cy, clampedR, 0, Math.PI * 2);
        ctx.stroke();

        // Eyepiece rotation tick if rotated
        const normEpRot = ((optics.eyepieceRotationDeg % 360) + 360) % 360;
        if (normEpRot > 0.05 && normEpRot < 359.95 && clampedR >= 7) {
          const tickAng = -Math.PI / 2 + normEpRot * DEG2RAD;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(tickAng) * (clampedR - 2), cy + Math.sin(tickAng) * (clampedR - 2));
          ctx.lineTo(cx + Math.cos(tickAng) * (clampedR + 3.5), cy + Math.sin(tickAng) * (clampedR + 3.5));
          ctx.stroke();
        }
      }

      // Separate outer locator reticle ticks when true eyepiece circle is small (high mag on wide constellation map)
      if (epRadius < 6) {
        ctx.strokeStyle = epColor;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 1.1;
        const gap = Math.max(epRadius + 3.5, 6.5);
        const len = 5;
        ctx.beginPath();
        ctx.moveTo(cx - gap - len, cy);
        ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy);
        ctx.lineTo(cx + gap + len, cy);
        ctx.moveTo(cx, cy - gap - len);
        ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap);
        ctx.lineTo(cx, cy + gap + len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 9c. Camera Sensor / Mosaic rectangle footprint (exact stereographic size & aspect ratio)
    if (optics.showSensorBox) {
      const wPx = insetStereoRadiusPx(sensorDims.effW) * 2;
      const hPx = insetStereoRadiusPx(sensorDims.effH) * 2;
      const baseWPx = insetStereoRadiusPx(optics.sensorWidthDeg) * 2;
      const baseHPx = insetStereoRadiusPx(optics.sensorHeightDeg) * 2;

      const rawSensorRot = optics.sensorRotationLocked ? 0 : (optics.sensorRotationDeg ?? 0);
      const normSensorRot = ((rawSensorRot % 360) + 360) % 360;
      const { screenDeg: screenSensorRotDeg } = getHorizonSensorScreenAngleDeg(
        insetProj,
        normSensorRot
      );

      const sensorCol =
        theme !== 'red' &&
        optics.sensorBoxColor &&
        /^#[0-9a-fA-F]{6}$/.test(optics.sensorBoxColor.trim())
          ? optics.sensorBoxColor.trim()
          : palette.reticleSensor;

      ctx.save();
      ctx.translate(cx, cy);
      if (screenSensorRotDeg > 0.05 && screenSensorRotDeg < 359.95) {
        ctx.rotate(screenSensorRotDeg * DEG2RAD);
      }

      if (Math.max(wPx, hPx) < 2.2) {
        ctx.fillStyle = sensorCol;
        ctx.globalAlpha = 0.96;
        ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
      } else {
        const drawW = Math.max(1.2, Math.min(wPx, w * 1.5));
        const drawH = Math.max(1.2, Math.min(hPx, h * 1.5));

        ctx.fillStyle = sensorCol;
        ctx.globalAlpha = 0.16;
        ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);

        if (sensorDims.isMosaicExpanded && baseWPx >= 4 && baseHPx >= 4) {
          ctx.save();
          ctx.strokeStyle = sensorCol;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 0.8;
          ctx.setLineDash([2.5, 2]);
          ctx.strokeRect(-baseWPx / 2, -baseHPx / 2, baseWPx, baseHPx);
          ctx.restore();
        }

        ctx.strokeStyle = sensorCol;
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 1.45;
        ctx.strokeRect(-drawW / 2, -drawH / 2, drawW, drawH);

        if (drawH >= 8) {
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(0, -drawH / 2);
          ctx.lineTo(0, -drawH / 2 - 3.5);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Separate outer locator cross-ticks when true sensor rectangle is small
      if (Math.max(wPx, hPx) < 9) {
        ctx.save();
        ctx.strokeStyle = sensorCol;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 1.1;
        const gap = Math.max(Math.max(wPx, hPx) / 2 + 3.5, 6.5);
        const len = 5;
        ctx.beginPath();
        ctx.moveTo(cx - gap - len, cy);
        ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy);
        ctx.lineTo(cx + gap + len, cy);
        ctx.moveTo(cx, cy - gap - len);
        ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap);
        ctx.lineTo(cx, cy + gap + len);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 10. Subtle perimeter center tick marks (4 edges)
    ctx.save();
    ctx.strokeStyle =
      theme === 'white'
        ? 'rgba(51, 65, 85, 0.35)'
        : theme === 'red'
        ? 'rgba(239, 68, 68, 0.38)'
        : 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, 4);
    ctx.moveTo(cx, h - 4);
    ctx.lineTo(cx, h);
    ctx.moveTo(0, cy);
    ctx.lineTo(4, cy);
    ctx.moveTo(w - 4, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();
    ctx.restore();

    // 11. North Compass Indicator (top-left corner of canvas)
    ctx.save();
    const compX = 16;
    const compY = 17;
    const northRad = insetProj.northAngleDeg * DEG2RAD;
    ctx.fillStyle =
      theme === 'white'
        ? 'rgba(255, 255, 255, 0.78)'
        : theme === 'red'
        ? 'rgba(20, 3, 3, 0.75)'
        : 'rgba(9, 14, 26, 0.72)';
    ctx.beginPath();
    ctx.arc(compX, compY, 11.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(compX, compY);
    ctx.rotate(northRad);
    ctx.strokeStyle =
      theme === 'white' ? '#0284C7' : theme === 'red' ? '#EF4444' : '#38BDF8';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 5.5);
    ctx.lineTo(0, -6.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(-2.6, -3.5);
    ctx.lineTo(2.6, -3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.font = '700 8px "IBM Plex Mono", monospace';
    ctx.fillStyle =
      theme === 'white' ? '#0369A1' : theme === 'red' ? '#FCA5A5' : '#7DD3FC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', compX, compY + 15.5);
    ctx.restore();

    ctx.restore();
  }, [
    minimized,
    canvasW,
    canvasH,
    view,
    theme,
    uiThemePreset,
    layers,
    optics,
    observer.timestampMs,
    observer.lat,
    observer.lon,
    catalogs,
    selected,
    asterismStore,
    mainSize.width,
    mainSize.height,
    effectiveInsetFov,
    sensorDims,
  ]);

  // Direct click-to-jump and drag-to-pan navigation on the wide-field inset
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const canvas = canvasRef.current;
    const proj = projRef.current;
    if (!canvas || !proj) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    canvas.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: x,
      startY: y,
      startProj: proj,
      moved: false,
    };
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const dx = x - drag.startX;
      const dy = y - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 3.5) {
        drag.moved = true;
        setIsDragging(true);
      }
      if (drag.moved) {
        const nextCenter = panProjectionCenter(drag.startProj, dx, dy);
        if (Number.isFinite(nextCenter.raDeg) && Number.isFinite(nextCenter.decDeg)) {
          onPanTo(nextCenter.raDeg, clamp(nextCenter.decDeg, -89.99, 89.99));
        }
      }
    },
    [onPanTo]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      dragRef.current = null;
      setIsDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }

      if (!drag.moved) {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const target = unprojectStereographic(x, y, drag.startProj);
        if (target && Number.isFinite(target.raDeg) && Number.isFinite(target.decDeg)) {
          onPanTo(target.raDeg, clamp(target.decDeg, -89.9, 89.9));
        }
      }
    },
    [onPanTo]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      setCustomFovDeg((prev) => {
        const base = prev ?? effectiveInsetFov;
        return clamp(base * factor, 10, 145);
      });
    },
    [effectiveInsetFov]
  );

  // Render directly according to explicit Wide-Field Inset toggle state
  if (!optics.showFinderInset) {
    return null;
  }

  const isMainFlipped = view.flipH || view.flipV;

  if (minimized) {
    return (
      <div
        ref={drag.panelRef}
        className={`no-print absolute z-20 flex items-center gap-1.5 border pl-1 pr-2 py-1 text-[11px] backdrop-blur-sm shadow-lg transition-[left] duration-200 ease-out ${ui.hudOverlay}`}
        style={{
          left: `${hudLeftPx}px`,
          bottom: '48px',
          borderRadius: '6px',
          ...drag.transformStyle,
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <span
          {...drag.handleProps}
          title={drag.handleTitle}
          className={`self-stretch flex items-center px-0.5 ${ui.textMuted}`}
          aria-hidden="true"
        >
          <GripVertical className="w-3 h-3" />
        </span>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          title="광시야 파인더 인셋 펼치기"
          className="flex items-center gap-1.5 cursor-pointer"
        >
          <Compass className={`w-3.5 h-3.5 shrink-0 ${ui.accentText}`} />
          <span className={`font-semibold tracking-[-0.03em] ${ui.textPrimary}`}>광시야 인셋</span>
          <span className={`font-mono text-[10px] tabular-nums ${ui.textMuted}`}>
            {formatFovCompact(effectiveInsetFov)}
          </span>
          <Maximize2 className={`w-3 h-3 shrink-0 ${ui.textMuted}`} />
        </button>
        <button
          type="button"
          onClick={onCloseInset}
          title="광시야 파인더 인셋 끄기"
          aria-label="광시야 파인더 인셋 끄기"
          className={`p-0.5 rounded hover:bg-white/10 cursor-pointer ${ui.textMuted}`}
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  }

  const presetOptions: { id: InsetFovPreset; label: string }[] = [
    { id: 'auto', label: '자동' },
    { id: 30, label: '30°' },
    { id: 60, label: '60°' },
    { id: 90, label: '90°' },
  ];

  return (
    <div
      ref={drag.panelRef}
      className={`no-print absolute z-20 border backdrop-blur-sm shadow-xl overflow-hidden select-none transition-[left] duration-200 ease-out ${ui.hudOverlay}`}
      style={{
        left: `${hudLeftPx}px`,
        bottom: '48px',
        borderRadius: '8px',
        width: `${canvasW + 2}px`,
        ...drag.transformStyle,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Compact Header Bar (drag handle) */}
      <div
        {...drag.handleProps}
        title={drag.handleTitle}
        className={`flex items-center justify-between gap-1 px-2 py-1 border-b ${ui.divider}`}
      >
        <div className="flex items-center gap-1 min-w-0">
          <Compass className={`w-3 h-3 shrink-0 ${ui.accentText}`} />
          <span className={`text-[10.5px] font-semibold truncate tracking-[-0.04em] ${ui.textPrimary}`}>
            광시야 인셋
          </span>
          {isMainFlipped && (
            <span
              title="메인 성도가 반전되어 있어도 광시야 인셋은 실제 하늘 기준 정립상으로 표시됩니다."
              className={`px-1 py-px text-[9px] font-medium rounded border shrink-0 ${
                theme === 'white'
                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                  : theme === 'red'
                  ? 'bg-[#2A0707] text-[#FCA5A5] border-[#6B1515]'
                  : 'bg-sky-950/70 text-sky-300 border-sky-700/60'
              }`}
            >
              정립
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {presetOptions.map((opt) => {
            const active = customFovDeg === null && fovPreset === opt.id;
            return (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => {
                  setCustomFovDeg(null);
                  setFovPreset(opt.id);
                }}
                title={
                  opt.id === 'auto'
                    ? '메인 화면과 별자리 크기에 맞춰 광시야 자동 조절'
                    : `광시야 인셋 ${opt.label} 고정`
                }
                className={`px-1 py-0.5 text-[9.5px] font-mono leading-none rounded transition-colors cursor-pointer ${
                  active
                    ? ui.buttonActive
                    : `${ui.textMuted} hover:bg-white/10`
                }`}
              >
                {opt.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title="최소화"
            aria-label="광시야 파인더 인셋 최소화"
            className={`ml-0.5 p-0.5 rounded hover:bg-white/10 cursor-pointer ${ui.textMuted}`}
          >
            <Minimize2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onCloseInset}
            title="광시야 파인더 인셋 닫기 (비활성화)"
            aria-label="광시야 파인더 인셋 닫기"
            className={`p-0.5 rounded hover:bg-white/10 cursor-pointer ${ui.textMuted}`}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Interactive Constellation-Centered Wide-Field Canvas */}
      <div className="relative leading-none">
        <canvas
          ref={canvasRef}
          style={{ width: `${canvasW}px`, height: `${canvasH}px`, display: 'block' }}
          className={isDragging ? 'cursor-grabbing' : 'cursor-crosshair'}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          title="클릭하여 즉시 이동 · 드래그하여 광시야 패닝 · 휠로 인셋 시야각 조절"
        />
      </div>

      {/* Compact Footer Legend Strip */}
      <div
        className={`flex items-center justify-between gap-1.5 px-2 py-1 border-t text-[9.5px] font-mono tabular-nums ${ui.divider}`}
      >
        <span className={`shrink-0 ${ui.textMuted}`}>
          시야 {formatFovCompact(effectiveInsetFov)}
        </span>
        <div className="flex items-center gap-2 min-w-0 truncate">
          {optics.showEyepiece && (
            <span className="flex items-center gap-1 shrink-0">
              <span
                className={`w-2 h-2 rounded-full border-[1.5px] inline-block ${
                  theme === 'red' ? 'border-[#EF4444]' : 'border-amber-400'
                }`}
              />
              <span className={ui.textSecondary}>{formatFovCompact(optics.eyepieceFovDeg)}</span>
            </span>
          )}
          {optics.showSensorBox && (
            <span className="flex items-center gap-1 shrink-0">
              <span
                className={`w-2.5 h-2 rounded-[1px] border-[1.5px] inline-block ${
                  theme === 'red' ? 'border-[#EF4444]' : 'border-emerald-400'
                }`}
              />
              <span className={ui.textSecondary}>
                {sensorDims.effW.toFixed(1)}°×{sensorDims.effH.toFixed(1)}°
              </span>
            </span>
          )}
          {!optics.showEyepiece && !optics.showSensorBox && (
            <span className={ui.textMuted}>
              메인 {formatFovCompact(view.fsz)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
