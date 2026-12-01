import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Maximize2, Minimize2, X } from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import {
  AsterismStoreState,
  ChartViewState,
  DeepSkyObject,
  LayerSettings,
  ObserverConfig,
  OpticsSettings,
  SelectedItem,
  ThemeMode,
} from '../types/astronomy';
import {
  bvToStarColor,
  createProjectionParams,
  DEG2RAD,
  getHorizonSensorScreenAngleDeg,
  getLSTDeg,
  getStarRadiusPogson,
  getStereographicRadiusPx,
  projectStereographic,
  projectStereographicRaw,
  ProjectionParams,
  unprojectStereographic,
} from '../utils/astronomy';
import { formatCatalogCode, formatObjectDisplayName } from '../utils/catalogNames';
import { getThemePalette } from '../utils/chartRenderer';
import { LabelPlacer } from '../utils/labelPlacer';
import { getUiTheme } from '../utils/themeClasses';

export interface WideFieldInsetProps {
  view: ChartViewState;
  theme: ThemeMode;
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

type InsetFovPreset = 'auto' | 15 | 30 | 50;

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
  const [fovPreset, setFovPreset] = useState<InsetFovPreset>('auto');
  const [customFovDeg, setCustomFovDeg] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isCompact = mainSize.width > 0 && mainSize.width < 640;
  const canvasW = isCompact ? 178 : 232;
  const canvasH = isCompact ? 136 : 176;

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

  // Compute wide-field inset FOV (always meaningfully wider than main chart & active optical footprint)
  const effectiveInsetFov = useMemo(() => {
    const opticalSpan = Math.max(
      optics.showEyepiece ? optics.eyepieceFovDeg : 0,
      optics.showSensorBox ? Math.max(sensorDims.effW, sensorDims.effH) : 0,
      optics.showFinder7x50 ? optics.finderFovDeg ?? 7.0 : 0
    );

    if (customFovDeg !== null) {
      return clamp(customFovDeg, 6, 115);
    }
    if (fovPreset !== 'auto') {
      return clamp(Math.max(fovPreset, view.fsz * 1.35), 8, 115);
    }
    // Auto mode: ~5.2x main FOV or ~7.5x optical footprint, clamped to comfortable wide-field finder range
    const autoTarget = Math.max(view.fsz * 5.2, opticalSpan * 7.5, 22);
    return clamp(Math.max(autoTarget, view.fsz * 1.45), 14, 95);
  }, [
    customFovDeg,
    fovPreset,
    view.fsz,
    optics.showEyepiece,
    optics.eyepieceFovDeg,
    optics.showSensorBox,
    optics.showFinder7x50,
    optics.finderFovDeg,
    sensorDims.effW,
    sensorDims.effH,
  ]);

  // Render the lightweight wide-field finder canvas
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
    const palette = getThemePalette(theme);
    const lstDeg = getLSTDeg(observer.timestampMs, observer.lon);

    // Always project the wide-field inset upright (unflipped true sky) for reliable star-hopping orientation
    const insetView: ChartViewState = {
      ...view,
      fsz: effectiveInsetFov,
      flipH: false,
      flipV: false,
    };
    const insetProj = createProjectionParams(insetView, w, h, lstDeg, observer.lat, 0);
    projRef.current = insetProj;

    // 1. Sky background
    ctx.fillStyle = palette.skyCircleBg;
    ctx.fillRect(0, 0, w, h);

    // 2. Subtle Milky Way backdrop for immediate galactic context
    if (layers.showMilkyWay && catalogs.milkyWay.length > 0) {
      ctx.save();
      ctx.fillStyle = palette.milkyWayFill;
      ctx.globalAlpha = theme === 'white' ? 0.5 : 0.65;
      for (let li = 0; li < catalogs.milkyWay.length; li++) {
        const mwLayer = catalogs.milkyWay[li];
        for (let pi = 0; pi < mwLayer.polys.length; pi++) {
          const poly = mwLayer.polys[pi];
          if (poly.length < 3) continue;
          // Quick stride sampling for speed in compact minimap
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

    // 3. Subtle finder range guide ring (half inset radius)
    ctx.save();
    ctx.strokeStyle =
      theme === 'white'
        ? 'rgba(100, 116, 139, 0.16)'
        : theme === 'red'
        ? 'rgba(185, 28, 28, 0.18)'
        : 'rgba(148, 163, 184, 0.13)';
    ctx.lineWidth = 0.75;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(w, h) * 0.38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 4. Constellation stick figures
    const useTraditional = layers.constellationLineStyle === 'traditional';
    const conLabelCandidates: { x: number; y: number; text: string }[] = [];
    if (catalogs.constellations.length > 0) {
      ctx.save();
      ctx.strokeStyle = palette.constellationLine;
      ctx.globalAlpha = theme === 'white' ? 0.65 : 0.72;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let i = 0; i < catalogs.constellations.length; i++) {
        const con = catalogs.constellations[i];
        const segs =
          useTraditional && con.traditionalLines && con.traditionalLines.length > 0
            ? con.traditionalLines
            : con.lines;
        for (let s = 0; s < segs.length; s++) {
          const [ra1, dec1, ra2, dec2] = segs[s];
          const p1 = projectStereographicRaw(ra1, dec1, insetProj, 0.05);
          const p2 = projectStereographicRaw(ra2, dec2, insetProj, 0.05);
          if (!p1 || !p2) continue;
          if (
            (p1.x < -30 && p2.x < -30) ||
            (p1.x > w + 30 && p2.x > w + 30) ||
            (p1.y < -30 && p2.y < -30) ||
            (p1.y > h + 30 && p2.y > h + 30)
          ) {
            continue;
          }
          if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > Math.max(w, h) * 1.1) continue;
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
        }

        const cPt = projectStereographic(con.ra, con.dec, insetProj, -8);
        if (cPt) {
          const conText =
            layers.starLabelLanguage === 'en' ? con.abbr : con.koName.replace(/자리$/, '');
          conLabelCandidates.push({ x: cPt.x, y: cPt.y, text: conText });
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
        if (obj.type === 'label' || obj.vertices.length === 0) continue;

        ctx.strokeStyle = theme === 'red' ? '#EF4444' : obj.color || '#38BDF8';
        ctx.globalAlpha = clamp((obj.opacity ?? 0.8) * 0.65, 0.25, 0.8);
        ctx.lineWidth = 1.0;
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
            const rPx = getStereographicRadiusPx(obj.radiusDeg * 2, effectiveInsetFov, w, h);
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

    // 6. Stars (bright + medium stars up to inset magnitude limit)
    const insetMagLimit = clamp(9.1 - Math.log2(effectiveInsetFov / 9) * 1.15, 5.4, 8.6);
    const labelPlacer = new LabelPlacer();
    // Reserve North compass zone (top-left) and center optical reticle from label overlap
    labelPlacer.registerObstacle(16, 16, 15);
    labelPlacer.registerObstacle(cx, cy, 12);

    const starLabelCandidates: {
      x: number;
      y: number;
      r: number;
      mag: number;
      text: string;
    }[] = [];

    const drawStarSet = (stars: CatalogSnapshot['brightStars'], collectLabels: boolean) => {
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (s.mag > insetMagLimit) continue;
        const pt = projectStereographic(s.ra, s.dec, insetProj, 6);
        if (!pt) continue;
        const rawR = getStarRadiusPogson(s.mag, insetMagLimit, effectiveInsetFov) * 0.72;
        const r = clamp(rawR, 0.65, 3.6);
        ctx.fillStyle = bvToStarColor(s.bv, theme, layers.showStarColors);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();

        if (r >= 2.2) {
          labelPlacer.registerObstacle(pt.x, pt.y, r + 1);
        }

        if (collectLabels && s.mag <= Math.min(4.2, insetMagLimit - 1.5)) {
          const lang = layers.starLabelLanguage ?? 'ko';
          const name = formatObjectDisplayName(s.koName, s.name, s.bayer || '', lang);
          if (name) {
            const shortName = name.length > 12 ? (s.bayer || name.slice(0, 11)) : name;
            starLabelCandidates.push({
              x: pt.x,
              y: pt.y,
              r,
              mag: s.mag,
              text: shortName,
            });
          }
        }
      }
    };

    drawStarSet(catalogs.brightStars, true);
    if (effectiveInsetFov <= 24 && catalogs.deepStars.length > 0) {
      drawStarSet(catalogs.deepStars, false);
    }

    // 7. Bright DSOs (Messier + bright NGC/IC + selected DSO)
    const insetDsoMagLimit = clamp(10.8 - Math.log2(effectiveInsetFov / 12) * 1.0, 7.8, 11.2);
    const dsoLabelCandidates: {
      x: number;
      y: number;
      r: number;
      mag: number;
      isMessier: boolean;
      isSelected: boolean;
      text: string;
    }[] = [];

    const selectedDsoId = selected?.kind === 'dso' ? selected.data.id : null;
    const renderDsoMarker = (dso: DeepSkyObject, forceShow: boolean) => {
      const isMessier = /^M\d+/i.test(dso.id);
      if (!forceShow && !isMessier && dso.mag > insetDsoMagLimit) return;
      const pt = projectStereographic(dso.ra, dso.dec, insetProj, 8);
      if (!pt) return;

      const color = palette.dsoColor[dso.type] || palette.dsoLabel;
      const symR = isMessier ? 3.2 : 2.4;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = isMessier ? 1.15 : 0.9;
      ctx.globalAlpha = isMessier || forceShow ? 0.92 : 0.72;

      if (dso.type === 'GX') {
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, symR * 1.25, symR * 0.7, 0.4, 0, Math.PI * 2);
        ctx.stroke();
      } else if (dso.type === 'OC' || dso.type === 'AST') {
        ctx.setLineDash([1.6, 1.4]);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, symR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (dso.type === 'GC') {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, symR, 0, Math.PI * 2);
        ctx.moveTo(pt.x - symR, pt.y);
        ctx.lineTo(pt.x + symR, pt.y);
        ctx.moveTo(pt.x, pt.y - symR);
        ctx.lineTo(pt.x, pt.y + symR);
        ctx.stroke();
      } else if (dso.type === 'DN' || dso.type === 'SNR') {
        ctx.strokeRect(pt.x - symR, pt.y - symR, symR * 2, symR * 2);
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, symR * 0.85, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      if (isMessier || forceShow || dso.mag <= insetDsoMagLimit - 1.2) {
        dsoLabelCandidates.push({
          x: pt.x,
          y: pt.y,
          r: symR,
          mag: dso.mag,
          isMessier,
          isSelected: forceShow,
          text: formatCatalogCode(dso.id) || dso.id,
        });
      }
    };

    let selectedDsoRendered = false;
    for (let i = 0; i < catalogs.dsosBright.length; i++) {
      const d = catalogs.dsosBright[i];
      const isSel = selectedDsoId === d.id;
      if (isSel) selectedDsoRendered = true;
      renderDsoMarker(d, isSel);
    }
    if (selected?.kind === 'dso' && !selectedDsoRendered) {
      renderDsoMarker(selected.data, true);
    }

    // 8. Selected target highlight marker (helps keep bearings toward target while hopping)
    const selTarget = getSelectedRaDec(selected);
    if (selTarget) {
      const selPt = projectStereographic(selTarget.ra, selTarget.dec, insetProj, 10);
      if (selPt) {
        ctx.save();
        ctx.strokeStyle = palette.selectionRing;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([2.5, 2]);
        ctx.beginPath();
        ctx.arc(selPt.x, selPt.y, 6.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9. Smart non-overlapping labels (DSOs, landmark stars, faint constellations)
    ctx.save();
    ctx.textBaseline = 'top';

    // 9a. Top DSO labels (max 6)
    dsoLabelCandidates.sort((a, b) => {
      if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
      if (a.isMessier !== b.isMessier) return a.isMessier ? -1 : 1;
      return a.mag - b.mag;
    });
    ctx.font = '500 9px "IBM Plex Mono", "Pretendard", monospace';
    ctx.fillStyle = palette.dsoLabel;
    let dsoLabeled = 0;
    for (let i = 0; i < dsoLabelCandidates.length && dsoLabeled < 6; i++) {
      const c = dsoLabelCandidates[i];
      const textW = ctx.measureText(c.text).width;
      const pos = labelPlacer.placeLabel(c.x, c.y, c.r + 1, textW, 10, w, h, 'horizontalSides');
      if (pos) {
        ctx.globalAlpha = c.isSelected ? 1 : 0.88;
        ctx.fillText(c.text, pos.x, pos.y);
        dsoLabeled++;
      }
    }

    // 9b. Top landmark star labels (max 5)
    starLabelCandidates.sort((a, b) => a.mag - b.mag);
    ctx.font = '500 9px "Pretendard", sans-serif';
    ctx.fillStyle = palette.starLabel;
    let starLabeled = 0;
    for (let i = 0; i < starLabelCandidates.length && starLabeled < 5; i++) {
      const c = starLabelCandidates[i];
      const textW = ctx.measureText(c.text).width;
      const pos = labelPlacer.placeLabel(c.x, c.y, c.r + 1, textW, 10, w, h, 'horizontalSides');
      if (pos) {
        ctx.globalAlpha = 0.84;
        ctx.fillText(c.text, pos.x, pos.y);
        starLabeled++;
      }
    }

    // 9c. Faint constellation names (max 4)
    ctx.font = '500 8.5px "Pretendard", sans-serif';
    ctx.fillStyle = palette.constellationName;
    let conLabeled = 0;
    for (let i = 0; i < conLabelCandidates.length && conLabeled < 4; i++) {
      const c = conLabelCandidates[i];
      const textW = ctx.measureText(c.text).width;
      const pos = labelPlacer.placeLabel(c.x, c.y, 1, textW, 9, w, h, 'default');
      if (pos) {
        ctx.globalAlpha = 0.52;
        ctx.fillText(c.text, pos.x, pos.y);
        conLabeled++;
      }
    }
    ctx.restore();

    // 10. Current Main Viewport Footprint Box (dashed subtle boundary)
    if (mainSize.width > 40 && mainSize.height > 40 && view.fsz < effectiveInsetFov * 0.92) {
      const mainProj = createProjectionParams(
        { ...view, flipH: false, flipV: false },
        mainSize.width,
        mainSize.height,
        lstDeg,
        observer.lat,
        0
      );
      const samplesPerEdge = 6;
      const edgePoints: { x: number; y: number }[] = [];
      const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
        for (let k = 0; k < samplesPerEdge; k++) {
          const t = k / samplesPerEdge;
          const mx = x0 + (x1 - x0) * t;
          const my = y0 + (y1 - y0) * t;
          const eq = unprojectStereographic(mx, my, mainProj);
          if (!eq) continue;
          const ip = projectStereographicRaw(eq.raDeg, eq.decDeg, insetProj, 0.05);
          if (ip) edgePoints.push({ x: ip.x, y: ip.y });
        }
      };
      addEdge(0, 0, mainSize.width, 0);
      addEdge(mainSize.width, 0, mainSize.width, mainSize.height);
      addEdge(mainSize.width, mainSize.height, 0, mainSize.height);
      addEdge(0, mainSize.height, 0, 0);

      if (edgePoints.length >= 4) {
        ctx.save();
        ctx.strokeStyle =
          theme === 'white'
            ? 'rgba(15, 23, 42, 0.42)'
            : theme === 'red'
            ? 'rgba(248, 113, 113, 0.42)'
            : 'rgba(226, 232, 240, 0.40)';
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

    // 11. Optical FOV Footprints at Center (Finder 7x50, Eyepiece, Camera Sensor)
    // 11a. Finder circle (if enabled alongside eyepiece/sensor)
    if (optics.showFinder7x50) {
      const finderFov = optics.finderFovDeg ?? 7.0;
      const fRadius = getStereographicRadiusPx(finderFov, effectiveInsetFov, w, h);
      if (fRadius >= 2 && fRadius < Math.max(w, h) * 0.95) {
        ctx.save();
        ctx.strokeStyle =
          theme === 'red'
            ? 'rgba(239, 68, 68, 0.55)'
            : optics.finderColor || (theme === 'white' ? '#0284C7' : '#38BDF8');
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1.0;
        ctx.setLineDash([3, 2.5]);
        ctx.beginPath();
        ctx.arc(cx, cy, fRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 11b. Eyepiece circular footprint
    if (optics.showEyepiece) {
      const epRadius = getStereographicRadiusPx(optics.eyepieceFovDeg, effectiveInsetFov, w, h);
      const epColor =
        theme === 'white' ? '#D97706' : theme === 'red' ? '#EF4444' : '#F59E0B';
      ctx.save();
      const clampedR = Math.max(2.2, Math.min(epRadius, Math.max(w, h) * 0.9));

      // Translucent highlight fill inside eyepiece circle
      ctx.fillStyle = epColor;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.arc(cx, cy, clampedR, 0, Math.PI * 2);
      ctx.fill();

      // Crisp eyepiece border
      ctx.strokeStyle = epColor;
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, clampedR, 0, Math.PI * 2);
      ctx.stroke();

      // Locator reticle brackets when eyepiece is very small (high magnification)
      if (epRadius < 5.5) {
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.1;
        const gap = Math.max(clampedR + 2.5, 6);
        const len = 4.5;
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

      // Eyepiece rotation tick if rotated
      const normEpRot = ((optics.eyepieceRotationDeg % 360) + 360) % 360;
      if (normEpRot > 0.05 && normEpRot < 359.95 && clampedR >= 7) {
        const tickAng = -Math.PI / 2 + normEpRot * DEG2RAD;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(tickAng) * (clampedR - 2), cy + Math.sin(tickAng) * (clampedR - 2));
        ctx.lineTo(cx + Math.cos(tickAng) * (clampedR + 3.5), cy + Math.sin(tickAng) * (clampedR + 3.5));
        ctx.stroke();
      }
      ctx.restore();
    }

    // 11c. Camera Sensor / Mosaic rectangle footprint
    if (optics.showSensorBox) {
      const wPx = getStereographicRadiusPx(sensorDims.effW, effectiveInsetFov, w, h) * 2;
      const hPx = getStereographicRadiusPx(sensorDims.effH, effectiveInsetFov, w, h) * 2;
      const baseWPx = getStereographicRadiusPx(optics.sensorWidthDeg, effectiveInsetFov, w, h) * 2;
      const baseHPx = getStereographicRadiusPx(optics.sensorHeightDeg, effectiveInsetFov, w, h) * 2;

      const rawSensorRot = optics.sensorRotationLocked ? 0 : (optics.sensorRotationDeg ?? 0);
      const normSensorRot = ((rawSensorRot % 360) + 360) % 360;
      const { screenDeg: screenSensorRotDeg } = getHorizonSensorScreenAngleDeg(
        insetProj,
        normSensorRot
      );

      const drawW = Math.max(4, Math.min(wPx, w * 1.4));
      const drawH = Math.max(3, Math.min(hPx, h * 1.4));

      ctx.save();
      ctx.translate(cx, cy);
      if (screenSensorRotDeg > 0.05 && screenSensorRotDeg < 359.95) {
        ctx.rotate(screenSensorRotDeg * DEG2RAD);
      }

      // Soft highlight fill
      ctx.fillStyle = palette.reticleSensor;
      ctx.globalAlpha = 0.16;
      ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);

      // Inner single-frame dashed outline if mosaic is active
      if (sensorDims.isMosaicExpanded && baseWPx >= 5 && baseHPx >= 5) {
        ctx.save();
        ctx.strokeStyle = palette.reticleSensor;
        ctx.globalAlpha = 0.48;
        ctx.lineWidth = 0.85;
        ctx.setLineDash([2.5, 2]);
        ctx.strokeRect(-baseWPx / 2, -baseHPx / 2, baseWPx, baseHPx);
        ctx.restore();
      }

      // Outer active sensor box
      ctx.strokeStyle = palette.reticleSensor;
      ctx.globalAlpha = 0.96;
      ctx.lineWidth = 1.55;
      ctx.strokeRect(-drawW / 2, -drawH / 2, drawW, drawH);

      // Top orientation tick on sensor box
      if (drawH >= 8) {
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -drawH / 2);
        ctx.lineTo(0, -drawH / 2 - 3.5);
        ctx.stroke();
      }
      ctx.restore();

      // Outer locator cross-ticks when sensor footprint is tiny
      if (Math.max(wPx, hPx) < 7) {
        ctx.save();
        ctx.strokeStyle = palette.reticleSensor;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.1;
        const gap = 7;
        const len = 4.5;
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

    // 12. Subtle perimeter center tick marks (4 edges)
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

    // 13. North Compass Indicator (top-left corner of canvas)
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
    // Arrowhead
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
        // Grab-and-pan: dragging the sky by (dx, dy) brings the point originally at (cx - dx, cy - dy) to center
        const nextCenter = unprojectStereographic(
          drag.startProj.width / 2 - dx,
          drag.startProj.height / 2 - dy,
          drag.startProj
        );
        if (nextCenter && Number.isFinite(nextCenter.raDeg) && Number.isFinite(nextCenter.decDeg)) {
          onPanTo(nextCenter.raDeg, clamp(nextCenter.decDeg, -89.9, 89.9));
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
        return clamp(base * factor, 6, 115);
      });
    },
    [effectiveInsetFov]
  );

  // Only render when Eyepiece or Sensor FOV is enabled AND inset option is active
  if ((!optics.showEyepiece && !optics.showSensorBox) || optics.showFinderInset === false) {
    return null;
  }

  const isMainFlipped = view.flipH || view.flipV;

  if (minimized) {
    return (
      <div
        className={`no-print absolute z-20 flex items-center gap-1.5 border px-2 py-1 text-[11px] backdrop-blur-sm shadow-lg transition-[left] duration-200 ease-out ${ui.hudOverlay}`}
        style={{
          left: `${hudLeftPx}px`,
          bottom: '48px',
          borderRadius: '6px',
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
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
    { id: 15, label: '15°' },
    { id: 30, label: '30°' },
    { id: 50, label: '50°' },
  ];

  return (
    <div
      className={`no-print absolute z-20 border backdrop-blur-sm shadow-xl overflow-hidden select-none transition-[left] duration-200 ease-out ${ui.hudOverlay}`}
      style={{
        left: `${hudLeftPx}px`,
        bottom: '48px',
        borderRadius: '8px',
        width: `${canvasW + 2}px`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Compact Header Bar */}
      <div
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
                    ? '메인 화각과 장비 시야에 맞춰 광시야 자동 조절'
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
            title="광시야 파인더 인셋 끄기 (시야·광학 설정에서 다시 켤 수 있습니다)"
            aria-label="광시야 파인더 인셋 닫기"
            className={`p-0.5 rounded hover:bg-white/10 cursor-pointer ${ui.textMuted}`}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Interactive Wide-Field Minimap Canvas */}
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
          title="클릭하여 즉시 이동 · 드래그하여 광시야 패닝 · 휠로 인셋 배율 조절"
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
        </div>
      </div>
    </div>
  );
};
