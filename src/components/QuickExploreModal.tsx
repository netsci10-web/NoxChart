import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CornerDownLeft,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { CatalogSnapshot } from '../data/catalogLoader';
import {
  ChartViewState,
  Constellation,
  DeepSkyObject,
  DoubleStarSystem,
  LayerSettings,
  ObserverConfig,
  SelectedItem,
  SolarSystemBody,
  Star,
  ThemeMode,
} from '../types/astronomy';
import {
  angularDistanceDeg,
  equatorialToHorizontal,
  formatDec,
  formatRA,
  getDsoTypeLabel,
  getLSTDeg,
} from '../utils/astronomy';
import {
  formatCatalogCode,
  formatConstellationDisplayName,
  formatObjectDisplayName,
} from '../utils/catalogNames';
import { getSolarSystemBodies } from '../utils/solarSystem';
import { getUiTheme } from '../utils/themeClasses';

type QuickCategory =
  | 'all'
  | 'star'
  | 'supernova'
  | 'messier'
  | 'caldwell'
  | 'ngcic'
  | 'solar'
  | 'constellation';

type QuickResultItem =
  | { kind: 'star'; key: string; title: string; subtitle: string; badge: string; mag?: number; ra: number; dec: number; data: Star; score: number }
  | { kind: 'dso'; key: string; title: string; subtitle: string; badge: string; mag?: number; ra: number; dec: number; data: DeepSkyObject; score: number }
  | { kind: 'planet'; key: string; title: string; subtitle: string; badge: string; mag?: number; ra: number; dec: number; data: SolarSystemBody; score: number }
  | { kind: 'double'; key: string; title: string; subtitle: string; badge: string; mag?: number; ra: number; dec: number; data: DoubleStarSystem; score: number }
  | { kind: 'constellation'; key: string; title: string; subtitle: string; badge: string; mag?: number; ra: number; dec: number; data: Constellation; score: number }
  | { kind: 'coord'; key: string; title: string; subtitle: string; badge: string; mag?: number; ra: number; dec: number; score: number };

interface QuickExploreModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSidebarExplore: () => void;
  theme: ThemeMode;
  view: ChartViewState;
  layers: LayerSettings;
  observer: ObserverConfig;
  catalogs: CatalogSnapshot;
  onChangeView: (updater: (prev: ChartViewState) => ChartViewState) => void;
  onChangeLayers: (updater: (prev: LayerSettings) => LayerSettings) => void;
  onSelect: (item: SelectedItem | null, options?: { forceOpenDetail?: boolean }) => void;
  onUnlockCenter?: () => void;
}

const CATEGORIES: { id: QuickCategory; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'star', label: '별' },
  { id: 'supernova', label: '초신성' },
  { id: 'messier', label: '메시에' },
  { id: 'caldwell', label: '콜드웰' },
  { id: 'ngcic', label: 'NGC/IC' },
  { id: 'solar', label: '태양계' },
  { id: 'constellation', label: '별자리' },
];

function parseCoordinateQuery(raw: string): { raDeg: number; decDeg: number } | null {
  const s = raw.trim();
  if (!s) return null;

  // Format: "05h 35m 17s -05° 23' 28"" or "5 35 -5 23"
  const hmsDms =
    /^(\d{1,2})\s*[h시:\s]\s*(\d{1,2})(?:\s*[m분:\s]\s*(\d{1,2}(?:\.\d+)?)\s*s?)?\s*[,/\s]+\s*([+-]?\d{1,2})\s*[°d도:\s]\s*(\d{1,2})(?:\s*['′분:\s]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?)?$/i.exec(
      s
    );
  if (hmsDms) {
    const rh = Number(hmsDms[1]);
    const rm = Number(hmsDms[2]);
    const rs = hmsDms[3] ? Number(hmsDms[3]) : 0;
    const decStr = hmsDms[4];
    const ddAbs = Math.abs(Number(decStr));
    const dm = Number(hmsDms[5]);
    const ds = hmsDms[6] ? Number(hmsDms[6]) : 0;
    const sign = decStr.startsWith('-') ? -1 : 1;
    if (rh >= 0 && rh < 24 && rm >= 0 && rm < 60 && ddAbs <= 90 && dm >= 0 && dm < 60) {
      const raDeg = (rh + rm / 60 + rs / 3600) * 15;
      const decDeg = sign * (ddAbs + dm / 60 + ds / 3600);
      if (Math.abs(decDeg) <= 90) return { raDeg, decDeg };
    }
  }

  // Decimal degrees: "83.82, -5.39" or "83.82 -5.39"
  const decPair = /^(\d{1,3}(?:\.\d+)?)\s*[,/\s]+\s*([+-]?\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (decPair) {
    const raDeg = Number(decPair[1]);
    const decDeg = Number(decPair[2]);
    if (Number.isFinite(raDeg) && Number.isFinite(decDeg) && raDeg >= 0 && raDeg <= 360 && Math.abs(decDeg) <= 90) {
      return { raDeg, decDeg };
    }
  }
  return null;
}

function scoreTextMatch(candidates: (string | undefined)[], q: string, qCompact: string): number {
  let best = 0;
  for (const raw of candidates) {
    if (!raw) continue;
    const low = raw.toLowerCase();
    const compact = low.replace(/\s+/g, '');
    if (low === q || compact === qCompact) return 1000;
    if (compact.startsWith(qCompact) || low.startsWith(q)) {
      best = Math.max(best, 720);
    } else if (low.includes(q) || compact.includes(qCompact)) {
      best = Math.max(best, 420);
    }
  }
  return best;
}

export const QuickExploreModal: React.FC<QuickExploreModalProps> = ({
  open,
  onClose,
  onOpenSidebarExplore,
  theme,
  view,
  layers,
  observer,
  catalogs,
  onChangeView,
  onChangeLayers,
  onSelect,
  onUnlockCenter,
}) => {
  const ui = getUiTheme(theme);
  const nameLang = layers.starLabelLanguage ?? 'ko';
  const [category, setCategory] = useState<QuickCategory>('all');
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const lstDeg = useMemo(
    () => getLSTDeg(observer.timestampMs, observer.lon),
    [observer.timestampMs, observer.lon]
  );

  const solarBodies = useMemo(
    () => (open ? getSolarSystemBodies(observer.timestampMs) : []),
    [open, observer.timestampMs]
  );

  const conByAbbr = useMemo(() => {
    const map = new Map<string, Constellation>();
    for (const c of catalogs.constellations) {
      map.set(c.abbr.toLowerCase(), c);
    }
    return map;
  }, [catalogs.constellations]);

  const caldwellByDsoId = useMemo(() => {
    const map = new Map<string, { num: number; code: string; koName?: string; name?: string }>();
    for (const c of catalogs.caldwell) {
      const entry = {
        num: c.caldwellNumber,
        code: c.caldwellId,
        koName: c.koName,
        name: c.name,
      };
      map.set(c.id.replace(/\s+/g, '').toUpperCase(), entry);
      if (c.altId) {
        map.set(c.altId.replace(/\s+/g, '').toUpperCase(), entry);
      }
    }
    return map;
  }, [catalogs.caldwell]);

  const results = useMemo<QuickResultItem[]>(() => {
    if (!open) return [];
    const clean = query.replace(/[\u200B-\u200D\uFEFF\u3164]/g, '').trim();
    const q = clean.toLowerCase();
    const qCompact = q.replace(/\s+/g, '');
    const items: QuickResultItem[] = [];

    // Direct coordinate jump
    if (clean.length > 0) {
      const parsedCoord = parseCoordinateQuery(clean);
      if (parsedCoord) {
        items.push({
          kind: 'coord',
          key: `coord:${parsedCoord.raDeg.toFixed(4)}:${parsedCoord.decDeg.toFixed(4)}`,
          title: `좌표 이동 · ${formatRA(parsedCoord.raDeg)} / ${formatDec(parsedCoord.decDeg)}`,
          subtitle: '지정한 적경·적위 좌표로 바로 이동',
          badge: '좌표',
          ra: parsedCoord.raDeg,
          dec: parsedCoord.decDeg,
          score: 1200,
        });
      }
    }

    const wantSolar = category === 'all' || category === 'solar';
    const wantStar = category === 'all' || category === 'star';
    const wantSupernova = category === 'all' || category === 'supernova' || category === 'star';
    const wantMessier = category === 'all' || category === 'messier';
    const wantCaldwell = category === 'all' || category === 'caldwell';
    const wantNgcIc = category === 'all' || category === 'ngcic';
    const wantConstellation = category === 'all' || category === 'constellation';

    // 1. Solar system
    if (wantSolar) {
      for (const body of solarBodies) {
        const display = formatObjectDisplayName(body.koName, body.name, body.id, nameLang);
        const s =
          q.length === 0
            ? body.group === 'planet' || body.group === 'star' || body.id === 'Moon'
              ? 600 - body.mag
              : body.group === 'comet'
              ? 420 - body.mag
              : category === 'solar'
              ? 280 - body.mag
              : 0
            : scoreTextMatch([body.koName, body.name, body.id, display], q, qCompact);
        if (s <= 0) continue;
        const groupLabel =
          body.group === 'comet'
            ? '혜성'
            : body.group === 'asteroid'
            ? '소행성'
            : body.group === 'dwarf'
            ? '왜행성'
            : body.group === 'moon'
            ? '위성'
            : '태양계';
        items.push({
          kind: 'planet',
          key: `planet:${body.id}`,
          title: `${body.symbol ? `${body.symbol} ` : ''}${display}`,
          subtitle: body.koName && body.name !== body.koName ? `${body.name} · ${groupLabel}` : groupLabel,
          badge: groupLabel,
          mag: body.mag,
          ra: body.ra,
          dec: body.dec,
          data: body,
          score: s + (body.group === 'planet' || body.group === 'star' ? 50 : 0),
        });
      }
    }

    // 2. Supernovae
    if (wantSupernova && catalogs.supernovae.length > 0) {
      for (const sn of catalogs.supernovae) {
        const snInfo = sn.supernova;
        const host = snInfo?.hostGalaxy || '';
        const s =
          q.length === 0
            ? category === 'supernova'
              ? 600 - sn.mag * 10
              : 0
            : scoreTextMatch(
                [sn.name, sn.koName, sn.id, host, snInfo?.snType, '초신성', 'supernova'],
                q,
                qCompact
              );
        if (s <= 0) continue;
        items.push({
          kind: 'star',
          key: `sn:${sn.id}`,
          title: sn.name || sn.id,
          subtitle: [host ? `모은하 ${host}` : null, snInfo?.snType ? `Type ${snInfo.snType}` : null]
            .filter(Boolean)
            .join(' · ') || '초신성',
          badge: '초신성',
          mag: sn.mag,
          ra: sn.ra,
          dec: sn.dec,
          data: sn,
          score: s + (category === 'supernova' ? 80 : 20),
        });
      }
    }

    // 3. Stars (bright + deep)
    if (wantStar) {
      const seenStar = new Set<string>();
      const checkStar = (st: Star, isBright: boolean) => {
        if (seenStar.has(st.id)) return;
        const display = formatObjectDisplayName(st.koName, st.name, st.bayer || st.id, nameLang);
        const hipStr = st.hip ? `HIP ${st.hip}` : '';
        const hipCompact = st.hip ? `hip${st.hip}` : '';
        const conObj = st.con ? conByAbbr.get(st.con.toLowerCase()) : undefined;
        let s = 0;
        if (q.length === 0) {
          if (!isBright || (!st.koName && !st.name) || st.mag > 2.2) return;
          s = 500 - st.mag * 30;
        } else {
          s = scoreTextMatch(
            [st.koName, st.name, st.bayer, st.flamsteed, st.id, hipStr, hipCompact, display],
            q,
            qCompact
          );
          if (s <= 0) return;
        }
        seenStar.add(st.id);
        const conLabel = conObj ? formatConstellationDisplayName(conObj, nameLang) : st.con || '';
        const subParts = [
          st.name && st.koName && st.name !== st.koName ? st.name : null,
          st.bayer || null,
          conLabel || null,
          hipStr || null,
        ].filter(Boolean);
        items.push({
          kind: 'star',
          key: `star:${st.id}`,
          title: display,
          subtitle: subParts.join(' · '),
          badge: '항성',
          mag: st.mag,
          ra: st.ra,
          dec: st.dec,
          data: st,
          score: s + Math.max(0, 12 - st.mag) * 4,
        });
      };

      for (const st of catalogs.brightStars) checkStar(st, true);
      if (q.length >= 2) {
        let deepHits = 0;
        for (const st of catalogs.deepStars) {
          if (deepHits > 40) break;
          const before = items.length;
          checkStar(st, false);
          if (items.length > before) deepHits++;
        }
      }
    }

    // 4. DSOs (Messier, Caldwell, NGC/IC)
    if (wantMessier || wantCaldwell || wantNgcIc) {
      const seenDso = new Set<string>();
      const checkDso = (dso: DeepSkyObject) => {
        const upId = dso.id.replace(/\s+/g, '').toUpperCase();
        if (seenDso.has(upId)) return;
        const upAlt = dso.altId ? dso.altId.replace(/\s+/g, '').toUpperCase() : '';
        const isMessier = /^M\d+$/i.test(upId) || /^M\d+$/i.test(upAlt);
        const calEntry = caldwellByDsoId.get(upId) ?? (upAlt ? caldwellByDsoId.get(upAlt) : undefined);
        const isCaldwell = Boolean(calEntry);
        const isNgcIc = /^(NGC|IC)/i.test(upId) || /^(NGC|IC)/i.test(upAlt);

        if (category === 'messier' && !isMessier) return;
        if (category === 'caldwell' && !isCaldwell) return;
        if (category === 'ngcic' && !isNgcIc) return;

        const code = formatCatalogCode(dso.id);
        const calCode = calEntry?.code;
        const displayName = formatObjectDisplayName(
          dso.koName || calEntry?.koName,
          dso.name || calEntry?.name,
          code,
          nameLang
        );
        const primaryCode = category === 'caldwell' && calCode ? calCode : code;
        const title =
          displayName && displayName.toLowerCase() !== primaryCode.toLowerCase()
            ? `${primaryCode} · ${displayName}`
            : primaryCode;

        let s = 0;
        if (q.length === 0) {
          if (category === 'all' && !isMessier) return;
          if (category === 'ngcic' && dso.mag > 10.5) return;
          s = 480 - (Number.isFinite(dso.mag) ? dso.mag * 12 : 150);
          if (isMessier) s += 40;
        } else {
          s = scoreTextMatch(
            [
              dso.id,
              code,
              dso.altId,
              dso.altId ? formatCatalogCode(dso.altId) : undefined,
              calCode,
              calEntry?.koName,
              calEntry?.name,
              dso.koName,
              dso.name,
              displayName,
            ],
            q,
            qCompact
          );
          if (s <= 0) return;
        }

        seenDso.add(upId);
        const conObj = dso.con ? conByAbbr.get(dso.con.toLowerCase()) : undefined;
        const conLabel = conObj ? formatConstellationDisplayName(conObj, nameLang) : dso.con || '';
        const typeLabel = getDsoTypeLabel(dso.type);
        const subParts = [
          calCode && primaryCode !== calCode ? calCode : null,
          dso.altId && upAlt !== upId ? formatCatalogCode(dso.altId) : null,
          typeLabel,
          conLabel || null,
        ].filter(Boolean);
        items.push({
          kind: 'dso',
          key: `dso:${upId}`,
          title,
          subtitle: subParts.join(' · '),
          badge: isMessier ? '메시에' : isCaldwell ? '콜드웰' : 'DSO',
          mag: Number.isFinite(dso.mag) ? dso.mag : undefined,
          ra: dso.ra,
          dec: dso.dec,
          data: dso,
          score: s + (isMessier ? 35 : isCaldwell ? 20 : 0) + Math.max(0, 15 - (dso.mag || 15)) * 2,
        });
      };

      for (const dso of catalogs.dsosBright) checkDso(dso);
      if (category === 'caldwell') {
        for (const cal of catalogs.caldwell) checkDso(cal);
      }
      if (q.length >= 2 || category === 'ngcic' || category === 'caldwell') {
        let deepDsoHits = 0;
        for (const dso of catalogs.dsosDeep) {
          if (q.length === 0 && deepDsoHits > 60) break;
          const before = items.length;
          checkDso(dso);
          if (items.length > before) deepDsoHits++;
        }
      }
    }

    // 5. Double stars (in 'all' or 'star' when searching)
    if (wantStar && q.length >= 2 && catalogs.doubleStars.length > 0) {
      for (const dbl of catalogs.doubleStars) {
        const display = formatObjectDisplayName(dbl.koName, dbl.name, dbl.disc || dbl.id, nameLang);
        const s = scoreTextMatch([dbl.koName, dbl.name, dbl.bayer, dbl.disc, dbl.wdsId, dbl.id, display], q, qCompact);
        if (s <= 0) continue;
        items.push({
          kind: 'double',
          key: `double:${dbl.id}`,
          title: display,
          subtitle: `${dbl.disc || dbl.wdsId} · 각거리 ${dbl.sep.toFixed(1)}"`,
          badge: '이중성',
          mag: dbl.mag,
          ra: dbl.ra,
          dec: dbl.dec,
          data: dbl,
          score: s,
        });
      }
    }

    // 6. Constellations
    if (wantConstellation) {
      for (const con of catalogs.constellations) {
        const display = formatConstellationDisplayName(con, nameLang);
        const s =
          q.length === 0
            ? category === 'constellation'
              ? 400
              : 0
            : scoreTextMatch([con.koName, con.name, con.abbr, display], q, qCompact);
        if (s <= 0) continue;
        items.push({
          kind: 'constellation',
          key: `con:${con.abbr}`,
          title: display,
          subtitle: `${con.name} (${con.abbr})`,
          badge: '별자리',
          ra: con.ra,
          dec: con.dec,
          data: con,
          score: s + 15,
        });
      }
    }

    items.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.mag ?? 99) - (b.mag ?? 99);
    });

    return items.slice(0, 60);
  }, [open, query, category, solarBodies, catalogs, conByAbbr, caldwellByDsoId, nameLang]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, category]);

  const handleChoose = (item: QuickResultItem) => {
    onUnlockCenter?.();

    if (item.kind === 'coord') {
      onChangeView((p) => ({
        ...p,
        ra: ((item.ra / 15) % 24 + 24) % 24,
        dec: item.dec,
        fsz: Math.min(p.fsz, 18),
      }));
      onClose();
      return;
    }

    if (item.kind === 'constellation') {
      onChangeView((p) => ({
        ...p,
        ra: ((item.ra / 15) % 24 + 24) % 24,
        dec: item.dec,
        fsz: 45,
      }));
      onClose();
      return;
    }

    if (item.kind === 'dso') {
      const dso = item.data;
      onChangeView((p) => ({
        ...p,
        ra: ((dso.ra / 15) % 24 + 24) % 24,
        dec: dso.dec,
        fsz: Math.max(2.5, Math.min(20, (dso.majAx / 60) * 6)),
      }));
      onSelect({ kind: 'dso', data: dso });
      onClose();
      return;
    }

    if (item.kind === 'planet') {
      const body = item.data;
      const targetFsz =
        body.id === 'Sun' || body.id === 'Moon'
          ? 24
          : body.group === 'moon'
          ? body.parentId === 'Pluto'
            ? 0.015
            : body.parentId === 'Mars' || body.parentId === 'Uranus' || body.parentId === 'Neptune'
            ? 0.06
            : body.parentId === 'Saturn'
            ? 0.35
            : 0.9
          : body.group === 'comet'
          ? 8
          : body.group === 'dwarf' || body.group === 'asteroid'
          ? 10
          : 18;
      onChangeLayers((p) => {
        const subKey =
          body.group === 'star'
            ? 'showSolarSun'
            : body.group === 'planet'
            ? 'showSolarPlanets'
            : body.group === 'moon'
            ? 'showSolarMoons'
            : body.group === 'dwarf'
            ? 'showSolarDwarfs'
            : body.group === 'asteroid'
            ? 'showSolarAsteroids'
            : body.group === 'comet'
            ? 'showSolarComets'
            : null;
        if (!subKey) return p;
        if (p.showSolarSystem && (p[subKey] ?? true)) return p;
        return { ...p, showSolarSystem: true, [subKey]: true };
      });
      onChangeView((p) => ({
        ...p,
        ra: ((body.ra / 15) % 24 + 24) % 24,
        dec: body.dec,
        fsz: targetFsz,
      }));
      onSelect({ kind: 'planet', data: body });
      onClose();
      return;
    }

    if (item.kind === 'double') {
      const sys = item.data;
      onChangeLayers((p) => (p.showDoubleStars ? p : { ...p, showDoubleStars: true }));
      onChangeView((p) => ({
        ...p,
        ra: ((sys.ra / 15) % 24 + 24) % 24,
        dec: sys.dec,
        fsz: Math.max(0.18, Math.min(8, (sys.sep / 3600) * 140)),
      }));
      onSelect({ kind: 'double', data: sys });
      onClose();
      return;
    }

    if (item.kind === 'star') {
      const star = item.data;
      if (star.supernova) {
        onChangeLayers((p) => {
          const curMax = p.supernovaMaxMag ?? 17.5;
          const needEnable = !(p.showSupernovae ?? true);
          const needMag = star.mag > curMax;
          const needUnhideStale = Boolean(p.supernovaHideStale && star.supernova?.isStaleOverMonth);
          if (!needEnable && !needMag && !needUnhideStale) return p;
          return {
            ...p,
            showSupernovae: true,
            supernovaMaxMag: needMag ? Math.min(19.0, Math.ceil((star.mag + 0.5) * 2) / 2) : curMax,
            supernovaHideStale: needUnhideStale ? false : p.supernovaHideStale,
          };
        });
        onChangeView((p) => ({
          ...p,
          ra: ((star.ra / 15) % 24 + 24) % 24,
          dec: star.dec,
          fsz: 3.5,
        }));
        onSelect({ kind: 'star', data: star });
        onClose();
        return;
      }

      const targetFsz =
        star.mag <= 8.0
          ? 12
          : Math.max(
              0.04,
              Math.min(12, 60 * Math.pow(10, -(star.mag + 0.7 - layers.magOffset - 6.0) / 3.65))
            );
      onChangeView((p) => {
        const curRaDeg = ((p.ra * 15) % 360 + 360) % 360;
        const inCurrentFrame = angularDistanceDeg(curRaDeg, p.dec, star.ra, star.dec) <= p.fsz * 0.95;
        return {
          ...p,
          ra: ((star.ra / 15) % 24 + 24) % 24,
          dec: star.dec,
          fsz: inCurrentFrame ? Math.min(p.fsz, targetFsz) : targetFsz,
        };
      });
      onSelect({ kind: 'star', data: star });
      onClose();
    }
  };

  if (!open) return null;

  return (
    <div
      className="no-print absolute inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="천체 빠른 탐색"
        className={`w-full max-w-[460px] max-h-[min(540px,82%)] flex flex-col rounded-xl border shadow-2xl overflow-hidden bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-text-primary)]`}
      >
        {/* Header + Search Input */}
        <div className={`px-3 pt-2.5 pb-2 border-b space-y-2 shrink-0 ${ui.divider}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Search className={`w-4 h-4 shrink-0 ${ui.accentText}`} />
              <span className="text-xs font-bold tracking-tight">천체 탐색</span>
              <span className={`text-[10px] truncate ${ui.textMuted}`}>
                별 · 초신성 · 메시에 · NGC/IC · 태양계 · 별자리 · 좌표
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="닫기 (Esc)"
              aria-label="탐색 창 닫기"
              className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${ui.textMuted} hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-text-primary)]`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="relative">
            <Search className={`w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${ui.textMuted}`} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((prev) =>
                    results.length > 0 ? (prev + 1) % results.length : 0
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((prev) =>
                    results.length > 0 ? (prev - 1 + results.length) % results.length : 0
                  );
                } else if (e.key === 'Enter' && results[activeIndex]) {
                  e.preventDefault();
                  handleChoose(results[activeIndex]);
                }
              }}
              placeholder="이름·코드·좌표 입력 (예: M31, 안드로메다, 시리우스, SN 2026, 05 35 -05 23)"
              className={`w-full pl-8 ${query ? 'pr-7' : 'pr-3'} py-2 border rounded-lg text-xs ${ui.input}`}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="검색어 지우기"
                className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded cursor-pointer ${ui.textMuted} hover:text-[var(--ui-text-primary)]`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Category Filter Bar */}
          <div className="flex items-center gap-1 overflow-x-auto header-scroll pb-0.5">
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                      : 'bg-[var(--ui-bg-surface)] border-[var(--ui-border)] text-[var(--ui-text-secondary)] hover:bg-[var(--ui-bg-hover)] hover:text-[var(--ui-text-primary)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="flex-1 min-h-0 overflow-y-auto astro-scroll p-2 space-y-1"
        >
          {results.length === 0 ? (
            <div className={`py-10 text-center text-xs ${ui.textMuted}`}>
              검색 결과가 없습니다. 다른 천체 이름이나 목록 코드를 입력해 보세요.
            </div>
          ) : (
            results.map((item, idx) => {
              const hz = equatorialToHorizontal(item.ra, item.dec, lstDeg, observer.lat);
              const altRounded = Math.round(hz.altDeg);
              const isAbove = hz.altDeg >= 0;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleChoose(item)}
                  className={`w-full px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[var(--ui-bg-hover)] border-[var(--ui-accent)]'
                      : 'bg-[var(--ui-bg-surface)] border-transparent hover:border-[var(--ui-border)] hover:bg-[var(--ui-bg-hover)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold shrink-0 border ${
                        item.badge === '초신성'
                          ? theme === 'white'
                            ? 'bg-fuchsia-50 border-fuchsia-300 text-fuchsia-700'
                            : 'bg-fuchsia-500/15 border-fuchsia-400/50 text-fuchsia-300'
                          : item.badge === '태양계' || item.badge === '혜성'
                          ? theme === 'white'
                            ? 'bg-amber-50 border-amber-300 text-amber-700'
                            : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                          : 'bg-[var(--ui-bg-main)] border-[var(--ui-border)] text-[var(--ui-accent-text)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold truncate text-[var(--ui-text-primary)]">
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div className={`text-[10px] truncate ${ui.textMuted}`}>
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-right font-mono tabular-nums">
                    {typeof item.mag === 'number' && Number.isFinite(item.mag) && (
                      <span className={`text-[10.5px] font-semibold ${ui.textSecondary}`}>
                        {item.mag.toFixed(1)}m
                      </span>
                    )}
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        isAbove
                          ? theme === 'white'
                            ? 'bg-emerald-50 text-emerald-700'
                            : theme === 'red'
                            ? 'bg-[#2A0505] text-[#FCA5A5]'
                            : 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-black/15 text-[var(--ui-text-muted)]'
                      }`}
                    >
                      {isAbove ? `+${altRounded}°` : `${altRounded}°`}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-3 py-2 border-t flex items-center justify-between gap-2 text-[10.5px] shrink-0 bg-[var(--ui-bg-surface)] ${ui.divider}`}
        >
          <span className={`flex items-center gap-2 ${ui.textMuted}`}>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="w-3 h-3" />
              이동
            </span>
            <span>·</span>
            <span>ESC 닫기</span>
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSidebarExplore();
            }}
            className={`px-2 py-1 rounded-md border flex items-center gap-1 font-medium transition-colors cursor-pointer ${ui.buttonIdle}`}
          >
            <PanelLeftOpen className="w-3 h-3 shrink-0" />
            <span>상세 탐색 패널 열기</span>
          </button>
        </div>
      </div>
    </div>
  );
};
