import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Cable,
  CircleDot,
  Crosshair,
  Disc3,
  Focus,
  FolderOpen,
  Loader2,
  LocateFixed,
  Minus,
  Network,
  OctagonX,
  Pause,
  Play,
  Plug,
  PlugZap,
  Plus,
  Repeat,
  Search,
  Server,
  Snowflake,
  Square,
  SquareParking,
  Telescope,
  Unplug,
  X,
} from 'lucide-react';
import { useDraggablePanel } from '../hooks/useDraggablePanel';
import {
  EquipmentCameraStatus,
  EquipmentController,
  EquipmentDeviceKind,
  EquipmentDeviceRef,
  EquipmentFilterStatus,
  EquipmentFocuserStatus,
  EquipmentMountStatus,
  EquipmentProtocol,
  EquipmentRole,
  ROLE_KIND,
  loadSavedEquipmentRefs,
} from '../hooks/useEquipmentController';
import { ObserverConfig, SelectedItem, ThemeMode } from '../types/astronomy';
import { equatorialToHorizontal, formatDec, formatRA, getCompassDirection, getLSTDeg } from '../utils/astronomy';
import { formatObjectDisplayName } from '../utils/catalogNames';
import { resolveSelectedCenterCoords } from '../utils/solarSystem';
import { getNightActiveClass, getUiTheme } from '../utils/themeClasses';
import { IconTile } from './DwarfIconTile';

type DriverTab = 'dwarf' | EquipmentProtocol;

const ROLE_META: Record<EquipmentRole, { label: string; icon: React.ReactNode }> = {
  mount: { label: '마운트', icon: <Telescope className="w-4 h-4" /> },
  camera: { label: '카메라', icon: <Camera className="w-4 h-4" /> },
  finder: { label: '파인더', icon: <Crosshair className="w-4 h-4" /> },
  focuser: { label: '포커서', icon: <Focus className="w-4 h-4" /> },
  filterwheel: { label: '필터', icon: <Disc3 className="w-4 h-4" /> },
};
const ROLES: EquipmentRole[] = ['mount', 'camera', 'finder', 'focuser', 'filterwheel'];

const KIND_LABEL: Record<EquipmentDeviceKind, string> = {
  telescope: '마운트',
  camera: '카메라',
  focuser: '포커서',
  filterwheel: '필터휠',
};

const SPEEDS = [
  { label: '미세', value: 0.02 },
  { label: '느림', value: 0.1 },
  { label: '보통', value: 0.4 },
  { label: '최대', value: 1 },
];

const TAB_KEY = 'noxchart_equipment_tab_v1';

export interface EquipmentControlWindowProps {
  theme: ThemeMode;
  open: boolean;
  onClose: () => void;
  ctl: EquipmentController;
  observer: ObserverConfig;
  selected: SelectedItem | null;
  /** Open NoxChart's built-in DWARF control window */
  onOpenDwarf: () => void;
  dwarfConnected: boolean;
  /** Center the chart on the mount (optional) */
  onCenterChart?: (raDeg: number, decDeg: number) => void;
}

function selectedLabel(selected: SelectedItem): string {
  if (selected.kind === 'dso') return selected.data.koName ? `${selected.data.id} ${selected.data.koName}` : selected.data.id;
  if (selected.kind === 'planet') return selected.data.koName || selected.data.name || selected.data.id;
  if (selected.kind === 'double') {
    return formatObjectDisplayName(selected.data.name || selected.data.bayer || selected.data.disc, selected.data.koName, 'ko');
  }
  return formatObjectDisplayName(selected.data.name || selected.data.bayer || selected.data.id, selected.data.koName, 'ko');
}

function fmtNum(v: number | null | undefined, digits = 1, unit = ''): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(digits)}${unit}` : '—';
}

export function EquipmentControlWindow({
  theme,
  open,
  onClose,
  ctl,
  observer,
  selected,
  onOpenDwarf,
  dwarfConnected,
  onCenterChart,
}: EquipmentControlWindowProps) {
  const ui = getUiTheme(theme);
  const act = getNightActiveClass(theme);
  const drag = useDraggablePanel('equipment-control-window');
  const [tab, setTab] = useState<DriverTab>(() => {
    try {
      return (localStorage.getItem(TAB_KEY) as DriverTab) || 'alpaca';
    } catch {
      return 'alpaca';
    }
  });
  const [role, setRole] = useState<EquipmentRole>('mount');
  const [found, setFound] = useState<EquipmentDeviceRef[]>([]);
  const [alpacaHost, setAlpacaHost] = useState('');
  const [alpacaPort, setAlpacaPort] = useState('11111');
  const [indiHost, setIndiHost] = useState('localhost');
  const [indiPort, setIndiPort] = useState('7624');
  const [speed, setSpeed] = useState<number>(SPEEDS[2].value);
  const [focusTarget, setFocusTarget] = useState('');
  const pressingRef = React.useRef(false);
  const mountMoveRef = React.useRef(ctl.mountMove);
  mountMoveRef.current = ctl.mountMove;
  // Never leave the mount moving if the window closes or the app loses focus mid-press.
  useEffect(() => {
    const stop = () => {
      if (!pressingRef.current) return;
      pressingRef.current = false;
      void mountMoveRef.current(null, 0);
    };
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('blur', stop);
      stop();
    };
  }, [open]);
  const [camForm, setCamForm] = useState<
    Record<'camera' | 'finder', { duration: string; gain: string; bin: number; light: boolean; loop: boolean; save: boolean; coolTarget: string }>
  >({
    camera: { duration: '10', gain: '', bin: 1, light: true, loop: false, save: true, coolTarget: '-10' },
    finder: { duration: '2', gain: '', bin: 1, light: true, loop: true, save: false, coolTarget: '-10' },
  });
  const { snapshot, busy, notice } = ctl;
  const saved = useMemo(() => loadSavedEquipmentRefs(), [snapshot]);

  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      // ignore
    }
  }, [tab]);

  const site = useMemo(() => ({ latDeg: observer.lat, lonDeg: observer.lon }), [observer.lat, observer.lon]);

  const target = useMemo(() => {
    if (!selected) return null;
    const ms = observer.useLiveTime ? Date.now() : observer.timestampMs;
    const c = resolveSelectedCenterCoords(selected, ms);
    return { label: selectedLabel(selected), raDeg: c.ra, raHours: (((c.ra / 15) % 24) + 24) % 24, decDeg: c.dec };
  }, [selected, observer.useLiveTime, observer.timestampMs]);

  if (!open) return null;

  const runDiscover = async (protocol: EquipmentProtocol, opts: Parameters<EquipmentController['discover']>[1] = {}) => {
    const list = await ctl.discover(protocol, opts);
    if (list) setFound(list);
  };

  const connectRef = (r: EquipmentRole, ref: EquipmentDeviceRef) => {
    void ctl.connect(r, ref, r === 'mount' ? site : undefined).then((okRes) => {
      if (okRes) setRole(r);
    });
  };

  const connectAllFrom = async (list: EquipmentDeviceRef[]) => {
    const pick = (kind: EquipmentDeviceKind) => list.find((d) => d.kind === kind);
    const plan: Array<[EquipmentRole, EquipmentDeviceRef | undefined]> = [
      ['mount', pick('telescope')],
      ['camera', pick('camera')],
      ['focuser', pick('focuser')],
      ['filterwheel', pick('filterwheel')],
    ];
    for (const [r, ref] of plan) {
      if (ref) await ctl.connect(r, ref, r === 'mount' ? site : undefined);
    }
    setRole('mount');
  };

  const isBusy = (key: string) => busy === key;

  const smallBtn = (opts: {
    icon: React.ReactNode;
    label?: string;
    title: string;
    onClick: () => void;
    disabled?: boolean;
    active?: boolean;
    danger?: boolean;
  }) => (
    <button
      type="button"
      onClick={opts.onClick}
      disabled={opts.disabled}
      title={opts.title}
      aria-label={opts.title}
      className={`h-7 px-2 border inline-flex items-center justify-center gap-1 text-[10px] font-medium shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        opts.active ? act : opts.danger ? `${ui.buttonIdle} hover:text-rose-400` : ui.buttonIdle
      }`}
      style={{ borderRadius: '5px' }}
    >
      {opts.icon}
      {opts.label && <span className="whitespace-nowrap">{opts.label}</span>}
    </button>
  );

  // ── Connection panel per driver tab ───────────────────────────────────────
  const deviceList = (list: EquipmentDeviceRef[]) =>
    list.length === 0 ? null : (
      <div className={`border divide-y ${ui.border} ${ui.divider}`} style={{ borderRadius: '6px' }}>
        {list.map((d) => {
          const roles = ROLES.filter((r) => ROLE_KIND[r] === d.kind);
          return (
            <div key={d.id} className="flex items-center gap-1.5 px-2 py-1.5">
              <span className={`shrink-0 ${ui.accentText}`}>
                {d.kind === 'telescope' ? (
                  <Telescope className="w-3.5 h-3.5" />
                ) : d.kind === 'camera' ? (
                  <Camera className="w-3.5 h-3.5" />
                ) : d.kind === 'focuser' ? (
                  <Focus className="w-3.5 h-3.5" />
                ) : (
                  <Disc3 className="w-3.5 h-3.5" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[10.5px] font-medium truncate ${ui.textPrimary}`} title={d.name}>
                  {d.name}
                </span>
                <span className={`block text-[9px] font-mono truncate ${ui.textMuted}`}>
                  {KIND_LABEL[d.kind]} · {d.protocol === 'ascom' ? d.progId : `${d.host}:${d.port}`}
                  {d.serverName ? ` · ${d.serverName}` : ''}
                </span>
              </span>
              {roles.map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => connectRef(r, d)}
                  title={`${ROLE_META[r].label}(으)로 연결`}
                  className={`h-6 px-1.5 border text-[9.5px] inline-flex items-center gap-0.5 shrink-0 disabled:opacity-40 ${
                    snapshot.roles[r].connected && snapshot.roles[r].device?.id === d.id ? act : ui.buttonIdle
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  {isBusy(`connect:${r}`) ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plug className="w-3 h-3" />}
                  {roles.length > 1 ? ROLE_META[r].label : '연결'}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    );

  const inputCls = `h-7 px-1.5 border text-[10.5px] font-mono min-w-0 ${ui.input}`;

  const connectionPanel = () => {
    if (tab === 'dwarf') {
      const dwarfAlpDevices = found.filter(
        (d) => d.protocol === 'alpaca' && (/dwarf/i.test(d.serverName ?? '') || /dwarf/i.test(d.name))
      );
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1">
            <IconTile
              ui={ui}
              act={act}
              active={dwarfConnected}
              icon={<Telescope className="w-4 h-4" />}
              label={dwarfConnected ? 'DWARF 제어창' : 'DWARF 연결'}
              title={
                dwarfConnected
                  ? 'DWARF 작은 제어창 열기 (실시간 화면·스태킹·초점 등)'
                  : 'DWARF 작은 제어창에서 망원경에 바로 연결 (같은 Wi-Fi)'
              }
              onClick={onOpenDwarf}
            />
            <IconTile
              ui={ui}
              act={act}
              disabled={busy !== null}
              icon={isBusy('discover') ? <Loader2 className="w-4 h-4 animate-spin" /> : <Server className="w-4 h-4" />}
              label="dwarfAlp 찾기"
              title="같은 PC/네트워크에서 실행 중인 dwarfAlp(ASCOM Alpaca 브리지)를 찾습니다"
              onClick={() => void runDiscover('alpaca')}
            />
          </div>
          <p className={`text-[9.5px] leading-snug break-keep ${ui.textMuted}`}>
            <b>DWARF 연결</b>은 NoxChart가 망원경에 직접 연결하는 작은 제어창을 엽니다. NINA 같은 프로그램과 함께 쓰려면
            dwarfAlp를 실행하고 <b>Start server</b>를 누르면 DWARF mini가 Alpaca 마운트·카메라·포커서·필터휠로 잡힙니다
            (기본 포트 11111). DWARF는 한 번에 한 프로그램만 제어할 수 있어, dwarfAlp로 연결할 때는 NoxChart의 내장 DWARF
            연결을 끊어 두세요.
          </p>
          {dwarfConnected && (
            <div className="text-[9.5px] px-2 py-1 border border-amber-500/40 text-amber-300 bg-amber-500/10" style={{ borderRadius: '5px' }}>
              지금 내장 DWARF 연결이 켜져 있습니다. dwarfAlp와 동시에 쓰면 명령이 충돌할 수 있습니다.
            </div>
          )}
          {dwarfAlpDevices.length > 0 && (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void connectAllFrom(dwarfAlpDevices)}
                className={`w-full h-8 border text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40 ${act}`}
                style={{ borderRadius: '6px' }}
              >
                <PlugZap className="w-3.5 h-3.5" />
                DWARF 장치 모두 연결 ({dwarfAlpDevices.length})
              </button>
              {deviceList(dwarfAlpDevices)}
            </>
          )}
          {found.length > 0 && dwarfAlpDevices.length === 0 && (
            <p className={`text-[9.5px] ${ui.textMuted}`}>Alpaca 서버는 찾았지만 dwarfAlp 장치가 없습니다. Alpaca 탭에서 확인하세요.</p>
          )}
        </div>
      );
    }
    if (tab === 'alpaca') {
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-1">
            <input
              value={alpacaHost}
              onChange={(e) => setAlpacaHost(e.target.value)}
              placeholder="주소 (비우면 자동 검색)"
              aria-label="Alpaca 서버 주소"
              className={`${inputCls} flex-1`}
              style={{ borderRadius: '5px' }}
            />
            <input
              value={alpacaPort}
              onChange={(e) => setAlpacaPort(e.target.value.replace(/[^\d]/g, ''))}
              aria-label="Alpaca 포트"
              className={`${inputCls} w-[58px]`}
              style={{ borderRadius: '5px' }}
            />
            {smallBtn({
              icon: isBusy('discover') ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />,
              label: '검색',
              title: alpacaHost.trim() ? '이 서버의 장치 목록 가져오기' : '네트워크에서 Alpaca 서버 자동 검색 (UDP 32227)',
              disabled: busy !== null,
              onClick: () =>
                void runDiscover('alpaca', alpacaHost.trim() ? { host: alpacaHost.trim(), port: Number(alpacaPort) || 11111 } : {}),
            })}
          </div>
          {deviceList(found.filter((d) => d.protocol === 'alpaca'))}
        </div>
      );
    }
    if (tab === 'ascom') {
      const winOnly = snapshot.platform && snapshot.platform !== 'win32';
      return (
        <div className="space-y-2">
          {winOnly ? (
            <p className={`text-[9.5px] ${ui.textMuted}`}>
              ASCOM(COM) 드라이버는 Windows에서만 쓸 수 있습니다. 다른 OS에서는 Alpaca나 INDI를 사용하세요.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-1">
                {(['telescope', 'camera', 'focuser', 'filterwheel'] as const).map((k) => (
                  <IconTile
                    key={k}
                    ui={ui}
                    act={act}
                    disabled={busy !== null}
                    icon={
                      k === 'telescope' ? (
                        <Telescope className="w-4 h-4" />
                      ) : k === 'camera' ? (
                        <Camera className="w-4 h-4" />
                      ) : k === 'focuser' ? (
                        <Focus className="w-4 h-4" />
                      ) : (
                        <Disc3 className="w-4 h-4" />
                      )
                    }
                    label={`${KIND_LABEL[k]} 선택`}
                    title={`ASCOM 선택창(Chooser)에서 ${KIND_LABEL[k]} 드라이버 고르기`}
                    onClick={async () => {
                      const dev = await ctl.chooseAscom(k);
                      if (dev) setFound((prev) => [dev, ...prev.filter((p) => p.id !== dev.id)]);
                    }}
                  />
                ))}
              </div>
              {smallBtn({
                icon: isBusy('discover') ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />,
                label: '설치된 ASCOM 드라이버 목록',
                title: 'ASCOM Profile에 등록된 드라이버 모두 보기',
                disabled: busy !== null,
                onClick: () => void runDiscover('ascom'),
              })}
              <p className={`text-[9.5px] leading-snug break-keep ${ui.textMuted}`}>
                ASCOM Platform이 설치되어 있어야 합니다. 선택창이 NoxChart 뒤에 열릴 수 있습니다.
              </p>
            </>
          )}
          {deviceList(found.filter((d) => d.protocol === 'ascom'))}
        </div>
      );
    }
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-1">
          <input
            value={indiHost}
            onChange={(e) => setIndiHost(e.target.value)}
            placeholder="localhost"
            aria-label="INDI 서버 주소"
            className={`${inputCls} flex-1`}
            style={{ borderRadius: '5px' }}
          />
          <input
            value={indiPort}
            onChange={(e) => setIndiPort(e.target.value.replace(/[^\d]/g, ''))}
            aria-label="INDI 포트"
            className={`${inputCls} w-[58px]`}
            style={{ borderRadius: '5px' }}
          />
          {smallBtn({
            icon: isBusy('discover') ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />,
            label: '검색',
            title: 'INDI 서버(indiserver)의 장치 목록 가져오기',
            disabled: busy !== null,
            onClick: () => void runDiscover('indi', { host: indiHost.trim() || 'localhost', port: Number(indiPort) || 7624 }),
          })}
        </div>
        {deviceList(found.filter((d) => d.protocol === 'indi'))}
      </div>
    );
  };

  // ── Role control panels ───────────────────────────────────────────────────
  const rs = snapshot.roles[role];

  const notConnected = () => {
    const last = saved[role];
    return (
      <div className={`text-[10px] space-y-1.5 ${ui.textMuted}`}>
        <p>{ROLE_META[role].label}이(가) 연결되어 있지 않습니다. 위에서 장치를 찾아 연결하세요.</p>
        {last && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => connectRef(role, last)}
            className={`w-full h-7 border text-[10px] inline-flex items-center justify-center gap-1 disabled:opacity-40 ${ui.buttonIdle}`}
            style={{ borderRadius: '5px' }}
          >
            <Repeat className="w-3 h-3" /> 지난 장치 다시 연결: {last.name}
          </button>
        )}
      </div>
    );
  };

  const mountPanel = () => {
    const st = rs.status as EquipmentMountStatus | undefined;
    if (!st) return <p className={`text-[10px] ${ui.textMuted}`}>상태를 읽는 중…</p>;
    let altDeg = st.altDeg;
    let azDeg = st.azDeg;
    if ((altDeg === null || azDeg === null) && st.raHours !== null && st.decDeg !== null) {
      const ms = Date.now();
      const hz = equatorialToHorizontal(st.raHours * 15, st.decDeg, getLSTDeg(ms, observer.lon), observer.lat);
      altDeg = hz.altDeg;
      azDeg = hz.azDeg;
    }
    return (
      <div className="space-y-2">
        <div className={`grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums ${ui.textSecondary}`}>
          <span>RA {st.raHours !== null ? formatRA(st.raHours * 15) : '—'}</span>
          <span>Dec {st.decDeg !== null ? formatDec(st.decDeg) : '—'}</span>
          <span>고도 {fmtNum(altDeg, 1, '°')}</span>
          <span>
            방위 {fmtNum(azDeg, 1, '°')} {azDeg !== null ? getCompassDirection(azDeg, 'ko') : ''}
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {[
            st.slewing ? '이동 중' : null,
            st.tracking === true ? '추적 중' : st.tracking === false ? '추적 꺼짐' : null,
            st.atPark ? '파킹됨' : null,
            st.pierSide ? `피어 ${st.pierSide === 'east' ? '동' : '서'}` : null,
          ]
            .filter(Boolean)
            .map((t) => (
              <span key={t!} className={`text-[9px] px-1.5 py-0.5 border ${ui.border} ${ui.textMuted}`} style={{ borderRadius: '4px' }}>
                {t}
              </span>
            ))}
        </div>
        <div className={`text-[9.5px] truncate ${ui.textMuted}`} title={target?.label}>
          대상: {target ? `${target.label} · ${formatRA(target.raDeg)} ${formatDec(target.decDeg)}` : '성도에서 천체를 선택하세요'}
        </div>
        <div className="grid grid-cols-4 gap-1">
          <IconTile
            ui={ui}
            act={act}
            active
            disabled={!target || busy !== null}
            icon={isBusy('mount:goto') ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
            label="GoTo"
            title={target ? `${target.label}(으)로 이동` : '성도에서 천체를 먼저 선택하세요'}
            onClick={() => target && void ctl.mount('goto', { raHours: target.raHours, decDeg: target.decDeg }, `${target.label}(으)로 이동 시작`)}
          />
          <IconTile
            ui={ui}
            act={act}
            disabled={!target || !st.canSync || busy !== null}
            icon={<LocateFixed className="w-4 h-4" />}
            label="동기화"
            title={st.canSync ? '마운트의 현재 위치를 선택한 천체 좌표로 맞추기(Sync)' : '이 마운트는 동기화를 지원하지 않습니다'}
            onClick={() => target && void ctl.mount('sync', { raHours: target.raHours, decDeg: target.decDeg }, '동기화 완료')}
          />
          <IconTile
            ui={ui}
            act={act}
            disabled={!st.canSetTracking || busy !== null}
            active={st.tracking === true}
            icon={st.tracking ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            label={st.tracking ? '추적 끄기' : '추적 켜기'}
            title="항성시 추적 켜기/끄기"
            onClick={() => void ctl.mount('tracking', { on: !st.tracking })}
          />
          <IconTile
            ui={ui}
            act={act}
            icon={<OctagonX className="w-4 h-4" />}
            label="정지"
            title="모든 이동 즉시 정지"
            onClick={() => void ctl.mount('abort')}
          />
        </div>
        {/* Direction pad */}
        <div className="flex items-center gap-2">
          <div className="grid grid-cols-3 gap-1 w-[108px] shrink-0">
            {[
              null,
              { d: 'N' as const, icon: <ArrowUp className="w-4 h-4" />, t: '북' },
              null,
              { d: 'E' as const, icon: <ArrowLeft className="w-4 h-4" />, t: '동' },
              { d: null, icon: <Square className="w-3 h-3" />, t: '정지' },
              { d: 'W' as const, icon: <ArrowRight className="w-4 h-4" />, t: '서' },
              null,
              { d: 'S' as const, icon: <ArrowDown className="w-4 h-4" />, t: '남' },
              null,
            ].map((cell, i) =>
              cell ? (
                <button
                  key={i}
                  type="button"
                  disabled={!st.canMoveAxis}
                  title={cell.d ? `${cell.t}쪽으로 이동 (누르고 있는 동안)` : '방향 이동 정지'}
                  aria-label={cell.t}
                  onPointerDown={(e) => {
                    if (!cell.d) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    pressingRef.current = true;
                    void ctl.mountMove(cell.d, speed);
                  }}
                  onPointerUp={() => {
                    if (!cell.d) return;
                    pressingRef.current = false;
                    void ctl.mountMove(null, 0);
                  }}
                  onPointerCancel={() => {
                    if (!cell.d) return;
                    pressingRef.current = false;
                    void ctl.mountMove(null, 0);
                  }}
                  onLostPointerCapture={() => {
                    // e.g. the button became disabled or was re-rendered mid-press
                    if (!cell.d || !pressingRef.current) return;
                    pressingRef.current = false;
                    void ctl.mountMove(null, 0);
                  }}
                  onClick={() => {
                    if (cell.d) return;
                    pressingRef.current = false;
                    void ctl.mountMove(null, 0);
                  }}
                  className={`h-8 border flex items-center justify-center select-none touch-none disabled:opacity-40 ${ui.buttonIdle}`}
                  style={{ borderRadius: '6px' }}
                >
                  {cell.icon}
                </button>
              ) : (
                <span key={i} />
              )
            )}
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className={`text-[9px] ${ui.textMuted}`}>이동 속도</div>
            <div className="grid grid-cols-2 gap-1">
              {SPEEDS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setSpeed(s.value)}
                  className={`h-6 border text-[9.5px] ${speed === s.value ? act : ui.buttonIdle}`}
                  style={{ borderRadius: '4px' }}
                  title={st.slewRateLabels?.length ? `INDI 속도 단계: ${st.slewRateLabels.join(' · ')}` : undefined}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {st.canPark &&
            smallBtn({
              icon: <SquareParking className="w-3.5 h-3.5" />,
              label: '파킹',
              title: '파킹 위치로 이동',
              disabled: busy !== null || st.atPark === true,
              onClick: () => void ctl.mount('park', {}, '파킹 명령을 보냈습니다'),
            })}
          {st.canUnpark &&
            smallBtn({
              icon: <Play className="w-3.5 h-3.5" />,
              label: '파킹 해제',
              title: '파킹 해제',
              disabled: busy !== null || st.atPark === false,
              onClick: () => void ctl.mount('unpark'),
            })}
          {onCenterChart &&
            st.raHours !== null &&
            st.decDeg !== null &&
            smallBtn({
              icon: <CircleDot className="w-3.5 h-3.5" />,
              label: '성도 이동',
              title: '성도를 망원경이 가리키는 곳으로 이동',
              onClick: () => onCenterChart(st.raHours! * 15, st.decDeg!),
            })}
        </div>
      </div>
    );
  };

  const cameraPanel = (r: 'camera' | 'finder') => {
    const st = rs.status as EquipmentCameraStatus | undefined;
    const exp = rs.exposure;
    const li = rs.lastImage;
    const shooting = !!exp && ['exposing', 'downloading', 'saving'].includes(exp.state);
    const elapsed = exp && exp.state === 'exposing' ? Math.min(exp.durationSec, (Date.now() - exp.startedAt) / 1000) : 0;
    const form = camForm[r];
    const setForm = (patch: Partial<typeof form>) => setCamForm((prev) => ({ ...prev, [r]: { ...prev[r], ...patch } }));
    const gainHint =
      st && st.gainMin !== null && st.gainMax !== null ? `${st.gainMin}~${st.gainMax}` : st?.gainNames?.length ? `0~${st.gainNames.length - 1}` : '';
    return (
      <div className="space-y-2">
        <div className={`flex flex-wrap gap-x-2 gap-y-0.5 text-[9.5px] font-mono ${ui.textMuted}`}>
          <span>{st?.widthPx && st?.heightPx ? `${st.widthPx}×${st.heightPx}` : '—'}</span>
          {st?.pixelSizeUm ? <span>{st.pixelSizeUm}µm</span> : null}
          <span>온도 {fmtNum(st?.ccdTempC, 1, '°C')}</span>
          <span>게인 {st?.gain ?? '—'}</span>
          <span>{st?.state ?? ''}</span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <label className="space-y-0.5">
            <span className={`block text-[9px] ${ui.textMuted}`}>노출(초)</span>
            <input
              value={form.duration}
              onChange={(e) => setForm({ duration: e.target.value.replace(/[^\d.]/g, '') })}
              className={`${inputCls} w-full`}
              style={{ borderRadius: '5px' }}
              inputMode="decimal"
            />
          </label>
          <label className="space-y-0.5">
            <span className={`block text-[9px] ${ui.textMuted}`}>게인 {gainHint && `(${gainHint})`}</span>
            <input
              value={form.gain}
              onChange={(e) => setForm({ gain: e.target.value.replace(/[^\d]/g, '') })}
              placeholder={st?.gain !== null && st?.gain !== undefined ? String(st.gain) : '기본'}
              className={`${inputCls} w-full`}
              style={{ borderRadius: '5px' }}
              inputMode="numeric"
            />
          </label>
          <label className="space-y-0.5">
            <span className={`block text-[9px] ${ui.textMuted}`}>비닝</span>
            <select
              value={form.bin}
              onChange={(e) => setForm({ bin: Number(e.target.value) })}
              className={`${inputCls} w-full`}
              style={{ borderRadius: '5px' }}
            >
              {Array.from({ length: Math.max(1, st?.maxBin ?? 1) }, (_, i) => i + 1).map((b) => (
                <option key={b} value={b}>
                  {b}×{b}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-4 gap-1">
          <IconTile
            ui={ui}
            act={act}
            active={form.light}
            icon={form.light ? <Camera className="w-4 h-4" /> : <CircleDot className="w-4 h-4" />}
            label={form.light ? '라이트' : '다크'}
            title="라이트/다크 프레임 전환"
            onClick={() => setForm({ light: !form.light })}
          />
          <IconTile
            ui={ui}
            act={act}
            active={form.loop}
            icon={<Repeat className="w-4 h-4" />}
            label="연속"
            title="연속 촬영 (정지할 때까지 반복)"
            onClick={() => setForm({ loop: !form.loop })}
          />
          <IconTile
            ui={ui}
            act={act}
            active={form.save}
            icon={<FolderOpen className="w-4 h-4" />}
            label="FITS 저장"
            title={`찍은 사진을 FITS로 저장 (${snapshot.saveDir || '사진 저장 폴더'}\\날짜)`}
            onClick={() => setForm({ save: !form.save })}
          />
          {shooting ? (
            <IconTile
              ui={ui}
              act={act}
              active
              icon={<Square className="w-4 h-4" />}
              label="중지"
              title="촬영 중지"
              onClick={() => void ctl.camera(r, 'abort')}
            />
          ) : (
            <IconTile
              ui={ui}
              act={act}
              active
              disabled={busy !== null || !(Number(form.duration) > 0)}
              icon={isBusy(`${r}:expose`) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              label="촬영"
              title="촬영 시작"
              onClick={() =>
                void ctl.camera(r, 'expose', {
                  durationSec: Number(form.duration),
                  gain: form.gain === '' ? null : Number(form.gain),
                  bin: form.bin,
                  light: form.light,
                  loop: form.loop,
                  save: form.save,
                  target: target?.label ?? null,
                  raDeg: target?.raDeg ?? null,
                  decDeg: target?.decDeg ?? null,
                })
              }
            />
          )}
        </div>
        {exp && (
          <div className="space-y-0.5">
            <div className={`flex justify-between text-[9.5px] ${ui.textMuted}`}>
              <span>
                {exp.state === 'exposing'
                  ? `노출 중 ${elapsed.toFixed(0)}/${exp.durationSec}s`
                  : exp.state === 'downloading'
                  ? '이미지 받는 중'
                  : exp.state === 'saving'
                  ? '저장 중'
                  : exp.state === 'error'
                  ? '실패'
                  : exp.state === 'aborted'
                  ? '중지됨'
                  : '완료'}
              </span>
              <span>{exp.frames > 0 ? `${exp.frames}장` : ''}</span>
            </div>
            <div className="h-1 rounded-full bg-slate-500/20 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-500"
                style={{ width: `${exp.state === 'exposing' ? (elapsed / Math.max(0.1, exp.durationSec)) * 100 : shooting ? 100 : 0}%` }}
              />
            </div>
            {exp.error && <div className="text-[9.5px] text-rose-400 break-keep">{exp.error}</div>}
          </div>
        )}
        {st?.canSetCcdTemp || st?.coolerOn !== null ? (
          <div className="flex items-center gap-1">
            {smallBtn({
              icon: <Snowflake className="w-3.5 h-3.5" />,
              label: st?.coolerOn ? '냉각 끄기' : '냉각 켜기',
              title: '센서 냉각',
              active: !!st?.coolerOn,
              onClick: () => void ctl.camera(r, 'cooler', { on: !st?.coolerOn, targetC: Number(form.coolTarget) }),
            })}
            {st?.canSetCcdTemp && (
              <input
                value={form.coolTarget}
                onChange={(e) => setForm({ coolTarget: e.target.value.replace(/[^\d.-]/g, '') })}
                aria-label="목표 온도"
                className={`${inputCls} w-[60px]`}
                style={{ borderRadius: '5px' }}
              />
            )}
            {st?.canSetCcdTemp && <span className={`text-[9px] ${ui.textMuted}`}>°C 목표</span>}
          </div>
        ) : null}
        {li && (
          <figure className="space-y-0.5">
            <img
              src={`/api/equipment/camera/${r}/preview.png?v=${encodeURIComponent(ctl.previewVersion[r] ?? li.id)}`}
              alt="마지막 촬영 미리보기"
              className={`w-full border ${ui.border}`}
              style={{ borderRadius: '5px', aspectRatio: `${li.previewWidth} / ${li.previewHeight}` }}
            />
            <figcaption className={`text-[9px] font-mono break-all ${ui.textMuted}`}>
              {li.width}×{li.height} · {li.durationSec}s · {li.light ? 'Light' : 'Dark'}
              {li.savedPath ? ` · ${li.savedPath}` : ''}
            </figcaption>
          </figure>
        )}
      </div>
    );
  };

  const focuserPanel = () => {
    const st = rs.status as EquipmentFocuserStatus | undefined;
    return (
      <div className="space-y-2">
        <div className={`flex gap-3 text-[10px] font-mono ${ui.textSecondary}`}>
          <span>위치 {st?.position ?? (st?.absolute === false ? '상대식' : '—')}</span>
          {st?.maxStep ? <span>최대 {st.maxStep}</span> : null}
          <span>온도 {fmtNum(st?.tempC, 1, '°C')}</span>
          {st?.isMoving && <span className={ui.accentText}>이동 중</span>}
        </div>
        <div className="grid grid-cols-6 gap-1">
          {[-1000, -100, -10, 10, 100, 1000].map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy !== null}
              onClick={() => void ctl.focuser('step', { steps: n })}
              className={`h-7 border text-[9.5px] font-mono inline-flex items-center justify-center gap-0.5 disabled:opacity-40 ${ui.buttonIdle}`}
              style={{ borderRadius: '5px' }}
              title={`${n > 0 ? '바깥쪽' : '안쪽'} ${Math.abs(n)} 스텝`}
            >
              {n < 0 ? <Minus className="w-2.5 h-2.5" /> : <Plus className="w-2.5 h-2.5" />}
              {Math.abs(n)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <input
            value={focusTarget}
            onChange={(e) => setFocusTarget(e.target.value.replace(/[^\d]/g, ''))}
            placeholder={st?.position !== null && st?.position !== undefined ? String(st.position) : '위치'}
            disabled={st?.absolute === false}
            aria-label="포커서 목표 위치"
            className={`${inputCls} flex-1`}
            style={{ borderRadius: '5px' }}
          />
          {smallBtn({
            icon: <Focus className="w-3.5 h-3.5" />,
            label: '이동',
            title: '절대 위치로 이동',
            disabled: busy !== null || focusTarget === '' || st?.absolute === false,
            onClick: () => void ctl.focuser('move', { position: Number(focusTarget) }),
          })}
          {smallBtn({
            icon: <OctagonX className="w-3.5 h-3.5" />,
            label: '정지',
            title: '포커서 정지',
            danger: true,
            onClick: () => void ctl.focuser('halt'),
          })}
        </div>
      </div>
    );
  };

  const filterPanel = () => {
    const st = rs.status as EquipmentFilterStatus | undefined;
    const names = st?.names?.length ? st.names : [];
    return (
      <div className="space-y-1.5">
        {names.length === 0 ? (
          <p className={`text-[10px] ${ui.textMuted}`}>필터 이름을 읽는 중…</p>
        ) : (
          <div className="grid grid-cols-3 gap-1">
            {names.map((n, i) => (
              <button
                key={`${i}-${n}`}
                type="button"
                disabled={busy !== null}
                onClick={() => void ctl.setFilter(i)}
                className={`h-8 border text-[10px] font-medium truncate px-1 disabled:opacity-40 ${st?.position === i ? act : ui.buttonIdle}`}
                style={{ borderRadius: '5px' }}
                title={`${i + 1}번 필터: ${n}`}
              >
                {i + 1}. {n}
              </button>
            ))}
          </div>
        )}
        {st?.position === -1 && <p className={`text-[9.5px] ${ui.accentText}`}>필터 이동 중…</p>}
      </div>
    );
  };

  return (
    <section
      ref={drag.panelRef}
      aria-label="장비 제어"
      className={`no-print absolute z-30 top-3 right-3 w-[352px] max-w-[calc(100vw-24px)] max-h-[calc(100%-24px)] flex flex-col border shadow-2xl backdrop-blur-sm ${ui.hudOverlay}`}
      style={{ borderRadius: '9px', ...drag.transformStyle }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <header
        {...drag.handleProps}
        title={drag.handleTitle}
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 border-b shrink-0 ${ui.divider}`}
      >
        <span className={`flex items-center gap-1.5 text-[12px] font-semibold ${ui.textPrimary}`}>
          <Cable className={`w-4 h-4 ${ui.accentText}`} />
          장비 제어
        </span>
        <span className="flex items-center gap-1">
          {Object.values(snapshot.roles).some((r) => r.connected) && (
            <button
              type="button"
              onClick={() => void ctl.disconnect('all')}
              title="모든 장비 연결 끊기"
              aria-label="모든 장비 연결 끊기"
              className={`p-1 border ${ui.buttonIdle} hover:text-rose-400`}
              style={{ borderRadius: '4px' }}
            >
              <Unplug className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="장비 제어 닫기"
            className={`p-1 border ${ui.buttonIdle}`}
            style={{ borderRadius: '4px' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </span>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
        {/* Driver selection */}
        <div className="grid grid-cols-4 gap-1" role="tablist" aria-label="연결 방식">
          {(
            [
              ['ascom', <Plug key="c" className="w-4 h-4" />, 'ASCOM', '클래식 ASCOM 드라이버 (Windows)'],
              ['alpaca', <Network key="a" className="w-4 h-4" />, 'Alpaca', 'ASCOM Alpaca (네트워크, 모든 OS)'],
              ['indi', <Server key="i" className="w-4 h-4" />, 'INDI', 'INDI 서버 (indiserver, 기본 7624)'],
              ['dwarf', <Telescope key="d" className="w-4 h-4" />, 'DWARF', 'DWARF 스마트 망원경 (내장 제어 또는 dwarfAlp)'],
            ] as const
          ).map(([id, icon, label, title]) => (
            <IconTile
              key={id}
              ui={ui}
              act={act}
              role="tab"
              active={tab === id}
              icon={icon}
              label={label}
              title={title}
              onClick={() => {
                setTab(id);
                // DWARF mini: open its own small control window (connection panel when not connected)
                if (id === 'dwarf') onOpenDwarf();
              }}
            />
          ))}
        </div>

        {connectionPanel()}

        {/* Roles */}
        <div className={`pt-2 border-t space-y-2 ${ui.divider}`}>
          <div className="grid grid-cols-5 gap-1" role="tablist" aria-label="장비">
            {ROLES.map((r) => (
              <div key={r} className="relative grid">
                <IconTile
                  ui={ui}
                  act={act}
                  role="tab"
                  active={role === r}
                  icon={ROLE_META[r].icon}
                  label={ROLE_META[r].label}
                  title={snapshot.roles[r].connected ? `${ROLE_META[r].label}: ${snapshot.roles[r].device?.name}` : `${ROLE_META[r].label} (연결 안 됨)`}
                  onClick={() => setRole(r)}
                />
                <span
                  className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full pointer-events-none ${
                    snapshot.roles[r].connected ? (snapshot.roles[r].error ? 'bg-amber-400' : 'bg-emerald-400') : 'bg-slate-500/40'
                  }`}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>

          {rs.connected ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className={`text-[10px] font-medium truncate ${ui.textPrimary}`} title={rs.device?.name}>
                  {rs.device?.name}
                  <span className={`ml-1 font-mono text-[9px] ${ui.textMuted}`}>{rs.device?.protocol.toUpperCase()}</span>
                </span>
                {smallBtn({
                  icon: isBusy(`disconnect:${role}`) ? <Loader2 className="w-3 h-3 animate-spin" /> : <Unplug className="w-3 h-3" />,
                  title: `${ROLE_META[role].label} 연결 끊기`,
                  danger: true,
                  onClick: () => void ctl.disconnect(role),
                })}
              </div>
              {rs.error && <div className="text-[9.5px] text-amber-400 break-keep">상태 읽기 오류: {rs.error}</div>}
              {role === 'mount'
                ? mountPanel()
                : role === 'camera' || role === 'finder'
                ? cameraPanel(role)
                : role === 'focuser'
                ? focuserPanel()
                : filterPanel()}
            </div>
          ) : (
            notConnected()
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`mx-2.5 mb-2 text-[10px] px-2 py-1 border break-keep ${
            notice.kind === 'error' ? 'border-rose-500/40 text-rose-300 bg-rose-500/10' : `${ui.border} ${ui.textSecondary}`
          }`}
          style={{ borderRadius: '5px' }}
        >
          {notice.text}
        </div>
      )}
    </section>
  );
}
