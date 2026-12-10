import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Aperture,
  ArrowLeftRight,
  Battery,
  Crosshair,
  Download,
  Eye,
  Frame,
  HardDrive,
  Loader2,
  PictureInPicture2,
  RefreshCw,
  RotateCcw,
  Sun,
  Thermometer,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';
import type {
  DwarfExposureMode,
  DwarfGeneralSubMode,
  DwarfShootingModeKey,
  DwarfTelemetrySnapshot,
} from '../hooks/useDwarfController';

const MODE_SHORT_LABEL: Record<DwarfShootingModeKey, string> = {
  general: '일반',
  deep_sky: '딥 스카이',
  solar_system: '태양계',
  milky_way: '은하수',
  star_trails: '별 궤적',
};

const GENERAL_SUB_SHORT_LABEL: Record<DwarfGeneralSubMode, string> = {
  photo: '촬영',
  burst: '연사',
  video: '동영상',
  timelapse: '타임랩스',
};

function formatFilterShortLabel(filterKey?: string): string {
  if (filterKey === 'duo') return '듀오밴드';
  if (filterKey === 'vis') return 'VIS';
  return '천체';
}

// 1×1 transparent GIF. Pointing an <img>/Image() at it aborts the browser's pending request.
const BLANK_IMAGE_SRC =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Stop an image's network request. Chromium (and Electron) keep a multipart MJPEG request
 * open after the <img> is removed from the DOM, and Image() polls keep loading after we stop
 * waiting for them. Those leftovers fill the browser's 6-connections-per-host limit, after
 * which every other /api/dwarf/* control request just waits in the queue.
 */
function releaseImageRequest(img: HTMLImageElement): void {
  img.onload = null;
  img.onerror = null;
  if (img.src && img.src !== BLANK_IMAGE_SRC) {
    img.src = BLANK_IMAGE_SRC;
  }
}

/** Grab the frame currently shown by an <img> (same-origin MJPEG/snapshot) as a data URL. */
function captureImageFrame(img: HTMLImageElement | null): string | null {
  if (!img || !img.complete || img.naturalWidth < 2 || img.naturalHeight < 2) return null;
  try {
    const scale = Math.min(1, 640 / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(2, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return null;
  }
}

/** Auto (non-manual) camera restarts per channel are limited to one per this window. */
const AUTO_RESTART_COOLDOWN_MS = 15000;

function formatClockHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface DwarfLiveMonitorViewProps {
  theme: ThemeMode;
  compact?: boolean;
  status: DwarfTelemetrySnapshot;
  exposureLabel: string;
  expMode?: DwarfExposureMode;
  gainValue: number;
  filterKey?: string;
  targetStackCount: number;
  wideExposureLabel?: string;
  wideExpMode?: DwarfExposureMode;
  wideGainValue?: number;
  wideTargetStackCount?: number;
  activeMode?: DwarfShootingModeKey;
  generalSubMode?: DwarfGeneralSubMode;
  starTrailDurationMin?: number;
  mainChannel?: 'tele' | 'wide';
  onMainChannelChange?: (next: 'tele' | 'wide') => Promise<boolean> | void;
  onToggleExpMode?: (channel: 'tele' | 'wide') => Promise<boolean> | void;
  streamRefreshToken?: number;
  teleRefreshToken?: number;
  wideRefreshToken?: number;
  busyAction?: string | null;
  onOpenCameraStream?: (
    channel: 'tele' | 'wide' | 'both',
    silent?: boolean,
    applyParams?: boolean,
    restart?: boolean,
    wake?: boolean
  ) => Promise<boolean>;
  onSaveLiveSnapshot?: (channel: 'tele' | 'wide') => Promise<boolean>;
  onCenterByOffset?: (
    channel: 'wide' | 'tele',
    normX: number,
    normY: number
  ) => Promise<boolean> | void;
}

export function DwarfLiveMonitorView({
  theme,
  compact = false,
  status,
  exposureLabel,
  expMode = 'manual',
  gainValue,
  filterKey = 'astro',
  targetStackCount,
  wideExposureLabel,
  wideExpMode = 'manual',
  wideGainValue,
  wideTargetStackCount,
  activeMode,
  generalSubMode,
  starTrailDurationMin,
  mainChannel: controlledMainChannel,
  onMainChannelChange,
  onToggleExpMode,
  streamRefreshToken = 0,
  teleRefreshToken,
  wideRefreshToken,
  busyAction = null,
  onOpenCameraStream,
  onSaveLiveSnapshot,
  onCenterByOffset,
}: DwarfLiveMonitorViewProps) {
  const ui = getUiTheme(theme);
  const isConnected = status.connectionState === 'connected';

  // Main + PIP dual-camera layout (synced with parent camera channel when controlled)
  const [internalMainChannel, setInternalMainChannel] = useState<'tele' | 'wide'>('tele');
  const mainChannel: 'tele' | 'wide' = controlledMainChannel ?? internalMainChannel;
  const pipChannel: 'tele' | 'wide' = mainChannel === 'tele' ? 'wide' : 'tele';
  const [showPip, setShowPip] = useState(true);
  const [showCrosshair, setShowCrosshair] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('noxchart.dwarf.liveCrosshair') === '1';
    } catch {
      return false;
    }
  });
  const [showFrameOverlay, setShowFrameOverlay] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('noxchart.dwarf.liveFrameBorder') === '1';
    } catch {
      return false;
    }
  });
  const [clockText, setClockText] = useState<string>(() => formatClockHHMM(new Date()));

  const toggleCrosshair = useCallback(() => {
    setShowCrosshair((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('noxchart.dwarf.liveCrosshair', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const toggleFrameOverlay = useCallback(() => {
    setShowFrameOverlay((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('noxchart.dwarf.liveFrameBorder', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const tick = () => setClockText(formatClockHHMM(new Date()));
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const appliedTele = status.lastCaptureParams;
  const appliedWide = status.lastWideCaptureParams;
  const activeExpMode: DwarfExposureMode =
    mainChannel === 'wide'
      ? appliedWide?.expMode ?? wideExpMode
      : appliedTele?.expMode ?? expMode;
  const activeExposureLabel =
    mainChannel === 'wide'
      ? appliedWide?.exposureName ?? wideExposureLabel ?? exposureLabel
      : appliedTele?.exposureName ?? exposureLabel;
  const activeGainValue =
    mainChannel === 'wide'
      ? appliedWide?.gain ?? wideGainValue ?? gainValue
      : appliedTele?.gain ?? gainValue;
  const activeFilterKey = appliedTele?.filterKey ?? filterKey;
  const activeTargetStackCount =
    mainChannel === 'wide'
      ? appliedWide?.stackCount ?? wideTargetStackCount ?? targetStackCount
      : appliedTele?.stackCount ?? targetStackCount;
  const resolvedMode: DwarfShootingModeKey = isConnected
    ? status.activeMode
    : activeMode ?? status.activeMode ?? 'deep_sky';
  const resolvedGeneralSub: DwarfGeneralSubMode = isConnected
    ? status.generalSubMode
    : generalSubMode ?? status.generalSubMode ?? 'photo';
  const resolvedStarTrailMin = isConnected
    ? status.starTrailDurationMin
    : starTrailDurationMin ?? status.starTrailDurationMin ?? 120;
  const activeShutterDisplay =
    activeExpMode === 'auto' ? 'AE' : `${activeExposureLabel}s`;
  const activeTempC =
    mainChannel === 'wide'
      ? status.cmosTempWideC ?? status.temperatureC
      : status.cmosTempTeleC ?? status.temperatureC;
  const storageGbText =
    status.sdAvailableMb !== null && status.sdAvailableMb > 0
      ? status.sdAvailableMb >= 1024
        ? `${(status.sdAvailableMb / 1024).toFixed(1)}GB`
        : `${Math.round(status.sdAvailableMb)}MB`
      : null;

  const [feedMode, setFeedMode] = useState<'stream' | 'poll'>('stream');
  // Last frame of the camera that is becoming Main, shown instantly while its stream connects.
  const [swapPlaceholder, setSwapPlaceholder] = useState<string | null>(null);
  const [streamNonce, setStreamNonce] = useState(1);
  const [mainReady, setMainReady] = useState(false);
  const [mainReconnecting, setMainReconnecting] = useState(false);
  const [autoFallbackNotice, setAutoFallbackNotice] = useState(false);
  const [mainPollUrl, setMainPollUrl] = useState<string | null>(null);
  const [mainFrameCount, setMainFrameCount] = useState(0);

  // PIP always uses flicker-free snapshot polling so Main keeps full bandwidth/FPS
  // without overloading DWARF mini's :8092 MJPEG server.
  const [pipUrl, setPipUrl] = useState<string | null>(null);
  const [pipReady, setPipReady] = useState(false);
  const [restartingChannel, setRestartingChannel] = useState<'tele' | 'wide' | null>(null);
  const [streamDiagReason, setStreamDiagReason] = useState<string | null>(null);
  const [clickTargetMarker, setClickTargetMarker] = useState<{
    xPct: number;
    yPct: number;
    id: number;
  } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const clickMarkerTimerRef = useRef<number | null>(null);

  const consecutiveErrorsRef = useRef(0);
  const mainImgRef = useRef<HTMLImageElement | null>(null);
  const lastAutoRestartAtRef = useRef<{ tele: number; wide: number }>({ tele: 0, wide: 0 });
  const retryTimerRef = useRef<number | null>(null);
  const mainPollSeqRef = useRef(0);
  const pipPollSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const effectiveMainMode: 'stream' | 'poll' = status.isSimulated ? 'poll' : feedMode;
  const isRtspModel = status.modelKey === 'dwarfmini' || status.modelKey === 'dwarf3';
  const streamPortHint =
    isRtspModel && !(mainChannel === 'tele' && status.captureState === 1)
      ? 'RTSP :554 / :8092'
      : ':8092';

  const fetchStreamDiag = useCallback(async () => {
    if (!isConnected || status.isSimulated) return;
    try {
      const resp = await fetch('/api/dwarf/stream/diag');
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => ({}))) as { reason?: string | null };
      if (mountedRef.current) {
        setStreamDiagReason(typeof data.reason === 'string' && data.reason ? data.reason : null);
      }
    } catch {
      // non-fatal diagnostic fetch
    }
  }, [isConnected, status.isSimulated]);

  // Automatic recovery restarts. Main poll, PIP poll and the MJPEG error handler each used to
  // restart on their own counters; a restart drops the channel's RTSP worker that the other
  // view is reading, which caused more failures and more restarts (a restart storm). One
  // shared cooldown per channel, and no exposure/gain re-apply on an automatic restart.
  const autoRestartChannel = useCallback(
    async (targetChannel: 'tele' | 'wide'): Promise<void> => {
      if (!onOpenCameraStream || status.isSimulated) return;
      const now = Date.now();
      if (now - lastAutoRestartAtRef.current[targetChannel] < AUTO_RESTART_COOLDOWN_MS) return;
      lastAutoRestartAtRef.current[targetChannel] = now;
      // wake=false: restart only NoxChart's FFmpeg reader. Sending wake commands for one
      // camera disturbed the other camera's stream and the two recoveries kept flipping.
      await onOpenCameraStream(targetChannel, true, false, true, false).catch(() => false);
    },
    [onOpenCameraStream, status.isSimulated]
  );

  const attachMainImg = useCallback((el: HTMLImageElement | null) => {
    const prev = mainImgRef.current;
    if (prev && prev !== el) releaseImageRequest(prev);
    mainImgRef.current = el;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (clickMarkerTimerRef.current !== null) {
        window.clearTimeout(clickMarkerTimerRef.current);
        clickMarkerTimerRef.current = null;
      }
    };
  }, []);

  // Reset feeds cleanly on disconnect
  useEffect(() => {
    if (!isConnected) {
      consecutiveErrorsRef.current = 0;
      setSwapPlaceholder(null);
      setMainReady(false);
      setMainReconnecting(false);
      setAutoFallbackNotice(false);
      setMainPollUrl(null);
      setMainFrameCount(0);
      setPipUrl(null);
      setPipReady(false);
      setRestartingChannel(null);
      setStreamDiagReason(null);
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    }
  }, [isConnected]);

  // On connect (real hardware), server.ts / dwarfClient.ts already opens both cameras & applies initial params;
  // avoid redundantly re-opening the encoder and immediately connect the live stream cleanly.
  useEffect(() => {
    if (!isConnected || status.isSimulated) return;
    consecutiveErrorsRef.current = 0;
    setStreamDiagReason(null);
    setMainReconnecting(true);
    setStreamNonce((n) => n + 1);
  }, [isConnected, status.isSimulated]);

  const prevTeleTokenRef = useRef<number>(teleRefreshToken ?? 0);
  const prevWideTokenRef = useRef<number>(wideRefreshToken ?? 0);
  const prevCombinedTokenRef = useRef<number>(streamRefreshToken);

  const refreshChannelView = useCallback(
    (targetChannel: 'tele' | 'wide') => {
      consecutiveErrorsRef.current = 0;
      setAutoFallbackNotice(false);
      if (mainChannel === targetChannel) {
        if (effectiveMainMode === 'stream') {
          setMainReconnecting(true);
          setStreamNonce((n) => n + 1);
        } else {
          const seq = ++mainPollSeqRef.current;
          setMainPollUrl(`/api/dwarf/stream-snapshot/${mainChannel}?t=${Date.now()}_${seq}`);
        }
      }
      if (showPip && pipChannel === targetChannel) {
        const pSeq = ++pipPollSeqRef.current;
        setPipUrl(`/api/dwarf/stream-snapshot/${pipChannel}?t=${Date.now()}_${pSeq}`);
      }
    },
    [effectiveMainMode, mainChannel, pipChannel, showPip]
  );

  // Immediately reconnect / redraw ONLY the specific lens channel whose parameters were applied
  useEffect(() => {
    if (teleRefreshToken !== undefined || wideRefreshToken !== undefined) {
      const nextTele = teleRefreshToken ?? 0;
      const nextWide = wideRefreshToken ?? 0;
      const teleChanged = nextTele !== prevTeleTokenRef.current;
      const wideChanged = nextWide !== prevWideTokenRef.current;
      prevTeleTokenRef.current = nextTele;
      prevWideTokenRef.current = nextWide;
      if (!isConnected) return;
      if (teleChanged) refreshChannelView('tele');
      if (wideChanged) refreshChannelView('wide');
      return;
    }
    const combinedChanged = streamRefreshToken !== prevCombinedTokenRef.current;
    prevCombinedTokenRef.current = streamRefreshToken;
    if (!isConnected || !combinedChanged || streamRefreshToken <= 0) return;
    refreshChannelView('tele');
    refreshChannelView('wide');
  }, [
    isConnected,
    teleRefreshToken,
    wideRefreshToken,
    streamRefreshToken,
    refreshChannelView,
  ]);

  // Continuous non-overlapping polling for Main (when simulated OR in stable polling mode)
  useEffect(() => {
    if (!isConnected || effectiveMainMode !== 'poll') return;
    let cancelled = false;
    let timerId: number | null = null;
    let pollFailures = 0;
    let inflight: HTMLImageElement | null = null;

    const loadNextMainFrame = async () => {
      if (cancelled || !mountedRef.current) return;
      const seq = ++mainPollSeqRef.current;
      const url = `/api/dwarf/stream-snapshot/${mainChannel}?t=${Date.now()}_${seq}`;

      await new Promise<void>((resolve) => {
        const img = new Image();
        inflight = img;
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          if (inflight === img) inflight = null;
          resolve();
        };
        const guard = window.setTimeout(() => {
          releaseImageRequest(img);
          if (!cancelled && mountedRef.current) pollFailures += 1;
          done();
        }, 15000);

        img.onload = () => {
          window.clearTimeout(guard);
          if (!cancelled && mountedRef.current) {
            pollFailures = 0;
            setStreamDiagReason(null);
            setMainPollUrl(url);
            setMainReady(true);
            setMainReconnecting(false);
            setMainFrameCount((c) => c + 1);
          }
          done();
        };
        img.onerror = () => {
          window.clearTimeout(guard);
          if (!cancelled && mountedRef.current) {
            pollFailures += 1;
            setMainReconnecting(true);
            if (pollFailures === 1 || pollFailures % 3 === 0) {
              void fetchStreamDiag();
            }
          }
          done();
        };
        img.src = url;
      });

      if (cancelled || !mountedRef.current) return;
      if (pollFailures > 0 && pollFailures % 3 === 0) {
        await autoRestartChannel(mainChannel);
      }
      const nextDelay =
        pollFailures > 0
          ? Math.min(3500, 1200 + pollFailures * 600)
          : status.isSimulated
          ? 1000
          : 850;
      timerId = window.setTimeout(() => {
        void loadNextMainFrame();
      }, nextDelay);
    };

    void loadNextMainFrame();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (inflight) releaseImageRequest(inflight);
    };
  }, [isConnected, effectiveMainMode, mainChannel, status.isSimulated, autoRestartChannel, fetchStreamDiag]);

  // Continuous lightweight flicker-free polling for PIP secondary camera
  useEffect(() => {
    if (!isConnected || !showPip) return;
    let cancelled = false;
    let timerId: number | null = null;
    let pipFailures = 0;
    let inflight: HTMLImageElement | null = null;

    const loadNextPipFrame = async () => {
      if (cancelled || !mountedRef.current) return;
      const seq = ++pipPollSeqRef.current;
      const url = `/api/dwarf/stream-snapshot/${pipChannel}?t=${Date.now()}_${seq}`;

      await new Promise<void>((resolve) => {
        const img = new Image();
        inflight = img;
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          if (inflight === img) inflight = null;
          resolve();
        };
        const guard = window.setTimeout(() => {
          releaseImageRequest(img);
          if (!cancelled && mountedRef.current) pipFailures += 1;
          done();
        }, 12000);

        img.onload = () => {
          window.clearTimeout(guard);
          if (!cancelled && mountedRef.current) {
            pipFailures = 0;
            setPipUrl(url);
            setPipReady(true);
          }
          done();
        };
        img.onerror = () => {
          window.clearTimeout(guard);
          if (!cancelled && mountedRef.current) {
            pipFailures += 1;
          }
          done();
        };
        img.src = url;
      });

      if (cancelled || !mountedRef.current) return;
      if (pipFailures > 0 && pipFailures % 4 === 0) {
        await autoRestartChannel(pipChannel);
      }
      const nextDelay =
        pipFailures > 0
          ? Math.min(4500, 1800 + pipFailures * 700)
          : status.isSimulated
          ? 1400
          : 1300;
      timerId = window.setTimeout(() => {
        void loadNextPipFrame();
      }, nextDelay);
    };

    // Slight stagger on mount so Main camera establishes first
    timerId = window.setTimeout(() => {
      void loadNextPipFrame();
    }, 60);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (inflight) releaseImageRequest(inflight);
    };
  }, [isConnected, showPip, pipChannel, status.isSimulated, autoRestartChannel]);

  // Instant simulator redraw on focus or stacking change
  useEffect(() => {
    if (!isConnected || !status.isSimulated || effectiveMainMode !== 'poll') return;
    const seq = ++mainPollSeqRef.current;
    const url = `/api/dwarf/stream-snapshot/${mainChannel}?t=${Date.now()}_${seq}`;
    const img = new Image();
    img.onload = () => {
      if (mountedRef.current) {
        setMainPollUrl(url);
        setMainReady(true);
      }
    };
    img.src = url;
  }, [
    isConnected,
    status.isSimulated,
    effectiveMainMode,
    mainChannel,
    status.focusPosition,
    status.stackedCount,
  ]);

  // Auto-reconnect MJPEG/RTSP Main stream on drop, with automatic stable polling fallback
  const handleMainStreamError = useCallback(() => {
    if (!isConnected || effectiveMainMode !== 'stream') return;
    consecutiveErrorsRef.current += 1;
    setMainReconnecting(true);
    void fetchStreamDiag();

    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    if (consecutiveErrorsRef.current >= 2) {
      setFeedMode('poll');
      setAutoFallbackNotice(true);
      return;
    }

    retryTimerRef.current = window.setTimeout(async () => {
      retryTimerRef.current = null;
      if (!mountedRef.current || !isConnected) return;
      await autoRestartChannel(mainChannel);
      if (mountedRef.current) {
        setStreamNonce((n) => n + 1);
      }
    }, 1600);
  }, [isConnected, effectiveMainMode, mainChannel, autoRestartChannel, fetchStreamDiag]);

  const swapMainAndPip = useCallback(() => {
    const nextMain: 'tele' | 'wide' = mainChannel === 'tele' ? 'wide' : 'tele';
    consecutiveErrorsRef.current = 0;
    // An automatic fall back to polling (after stream errors) shouldn't stick across swaps:
    // try the faster continuous stream again for the new Main camera.
    const nextMode: 'stream' | 'poll' =
      autoFallbackNotice && !status.isSimulated ? 'stream' : effectiveMainMode;
    if (nextMode !== effectiveMainMode) setFeedMode(nextMode);
    setAutoFallbackNotice(false);
    // Swap the last frames immediately so the switch is visible at once: the PIP frame becomes
    // the Main placeholder and the current Main frame becomes the PIP image.
    const prevMainFrame =
      effectiveMainMode === 'poll' ? mainPollUrl : captureImageFrame(mainImgRef.current);
    const prevPip = pipUrl;
    if (controlledMainChannel === undefined) {
      setInternalMainChannel(nextMain);
    }
    if (nextMode === 'poll') {
      setMainPollUrl(prevPip);
      setMainReady(Boolean(prevPip));
      setSwapPlaceholder(null);
    } else {
      setSwapPlaceholder(prevPip);
      setMainReady(false);
      setMainReconnecting(true);
    }
    setPipUrl(prevMainFrame);
    setPipReady(Boolean(prevMainFrame));
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    // The channel change itself remounts the Main stream <img> (its key includes the channel),
    // so no extra nonce bump here — that used to open a second MJPEG request for the same
    // channel right after the first one.
    const notifyChannelChange = async () => {
      if (onMainChannelChange) {
        await Promise.resolve(onMainChannelChange(nextMain)).catch(() => undefined);
      } else if (isConnected && !status.isSimulated && onOpenCameraStream) {
        await onOpenCameraStream(nextMain, true, false).catch(() => false);
      }
    };
    void notifyChannelChange();
  }, [
    mainChannel,
    controlledMainChannel,
    onMainChannelChange,
    mainPollUrl,
    pipUrl,
    effectiveMainMode,
    autoFallbackNotice,
    isConnected,
    status.isSimulated,
    onOpenCameraStream,
  ]);

  const handleManualRefresh = () => {
    if (!isConnected) return;
    consecutiveErrorsRef.current = 0;
    setAutoFallbackNotice(false);
    setMainReconnecting(true);
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    const run = async () => {
      if (onOpenCameraStream && !status.isSimulated) {
        await onOpenCameraStream('both', true, true, true).catch(() => false);
      }
      if (!mountedRef.current) return;
      if (effectiveMainMode === 'stream') {
        setStreamNonce((n) => n + 1);
      } else {
        const seq = ++mainPollSeqRef.current;
        setMainPollUrl(`/api/dwarf/stream-snapshot/${mainChannel}?t=${Date.now()}_${seq}`);
      }
      if (showPip) {
        const pSeq = ++pipPollSeqRef.current;
        setPipUrl(`/api/dwarf/stream-snapshot/${pipChannel}?t=${Date.now()}_${pSeq}`);
      }
    };
    void run();
  };

  const handleRestartChannelStream = useCallback(
    async (targetChannel: 'tele' | 'wide') => {
      if (!isConnected || restartingChannel) return;
      setRestartingChannel(targetChannel);
      consecutiveErrorsRef.current = 0;
      setAutoFallbackNotice(false);
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      const isTargetMain = mainChannel === targetChannel;
      if (isTargetMain) {
        if (!status.isSimulated) {
          setFeedMode('stream');
        }
        setMainReady(false);
        setMainReconnecting(true);
      }
      if (showPip && pipChannel === targetChannel) {
        setPipReady(false);
      }
      try {
        if (onOpenCameraStream && !status.isSimulated) {
          await onOpenCameraStream(targetChannel, false, true, true).catch(() => false);
        }
        if (!mountedRef.current) return;
        if (isTargetMain) {
          if (status.isSimulated) {
            const seq = ++mainPollSeqRef.current;
            setMainPollUrl(`/api/dwarf/stream-snapshot/${targetChannel}?t=${Date.now()}_${seq}`);
          } else {
            setStreamNonce((n) => n + 1);
          }
        }
        if (showPip && pipChannel === targetChannel) {
          const pSeq = ++pipPollSeqRef.current;
          setPipUrl(`/api/dwarf/stream-snapshot/${targetChannel}?t=${Date.now()}_${pSeq}`);
        }
      } finally {
        if (mountedRef.current) {
          setRestartingChannel(null);
        }
      }
    },
    [
      isConnected,
      restartingChannel,
      mainChannel,
      pipChannel,
      showPip,
      status.isSimulated,
      onOpenCameraStream,
    ]
  );

  const activeMainSrc =
    effectiveMainMode === 'poll'
      ? mainPollUrl
      : `/api/dwarf/stream/${mainChannel}?n=${streamNonce}`;

  const canDoubleClickWideCenter = Boolean(
    isConnected && mainChannel === 'wide' && onCenterByOffset
  );

  const handleViewportDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!canDoubleClickWideCenter || !onCenterByOffset) return;
      if ((e.target as HTMLElement).closest('button')) return;
      const box = viewportRef.current;
      if (!box) return;
      const boxRect = box.getBoundingClientRect();
      if (boxRect.width <= 0 || boxRect.height <= 0) return;

      const img = mainImgRef.current;
      const targetRect = img ? img.getBoundingClientRect() : boxRect;
      const natW = img && img.naturalWidth > 0 ? img.naturalWidth : targetRect.width;
      const natH = img && img.naturalHeight > 0 ? img.naturalHeight : targetRect.height;
      const rectAspect = targetRect.width / Math.max(1, targetRect.height);
      const imgAspect = natW / Math.max(1, natH);
      let renderW = targetRect.width;
      let renderH = targetRect.height;
      let offsetX = 0;
      let offsetY = 0;
      if (imgAspect > rectAspect) {
        renderH = targetRect.width / imgAspect;
        offsetY = (targetRect.height - renderH) / 2;
      } else if (imgAspect < rectAspect) {
        renderW = targetRect.height * imgAspect;
        offsetX = (targetRect.width - renderW) / 2;
      }

      const relX = (e.clientX - targetRect.left - offsetX) / Math.max(1, renderW);
      const relY = (e.clientY - targetRect.top - offsetY) / Math.max(1, renderH);
      if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return;

      const normX = Math.max(-0.5, Math.min(0.5, relX - 0.5));
      const normY = Math.max(-0.5, Math.min(0.5, relY - 0.5));
      const xPct = Math.max(0, Math.min(100, ((e.clientX - boxRect.left) / boxRect.width) * 100));
      const yPct = Math.max(0, Math.min(100, ((e.clientY - boxRect.top) / boxRect.height) * 100));

      setClickTargetMarker({ xPct, yPct, id: Date.now() });
      if (clickMarkerTimerRef.current !== null) {
        window.clearTimeout(clickMarkerTimerRef.current);
      }
      clickMarkerTimerRef.current = window.setTimeout(() => {
        clickMarkerTimerRef.current = null;
        if (mountedRef.current) setClickTargetMarker(null);
      }, 1400);

      void onCenterByOffset('wide', normX, normY);
    },
    [canDoubleClickWideCenter, onCenterByOffset]
  );

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div
          className={`font-semibold flex items-center gap-1 ${
            compact ? 'text-[10px]' : 'text-[10.5px]'
          } ${ui.textSecondary}`}
        >
          <Eye className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          <span>{compact ? '라이브 모니터' : '실시간 모니터 · 라이브 스태킹 뷰'}</span>
          {isConnected && (
            <span
              className={`font-mono text-[9px] tabular-nums ${
                mainReconnecting ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {mainReconnecting ? '· 재연결 중' : '· LIVE'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={!isConnected}
            onClick={swapMainAndPip}
            title="메인 화면과 PIP 화면 전환 (망원 ↔ 광각)"
            className={`px-1.5 py-0.5 border font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
              compact ? 'text-[9.5px]' : 'text-[10px]'
            } ${ui.buttonActive}`}
            style={{ borderRadius: '3px' }}
          >
            <ArrowLeftRight className="w-2.5 h-2.5" />
            <span>{mainChannel === 'tele' ? '망원 메인' : '광각 메인'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPip((v) => !v)}
            aria-pressed={showPip}
            title={showPip ? 'PIP 보조 화면 숨기기' : 'PIP 보조 화면 표시 (망원/광각 동시 보기)'}
            className={`px-1.5 py-0.5 border font-medium flex items-center gap-0.5 cursor-pointer ${
              compact ? 'text-[9px]' : 'text-[9.5px]'
            } ${showPip ? ui.buttonActive : ui.buttonIdle}`}
            style={{ borderRadius: '3px' }}
          >
            <PictureInPicture2 className="w-2.5 h-2.5" />
            <span>PIP</span>
          </button>

          <button
            type="button"
            onClick={toggleCrosshair}
            aria-pressed={showCrosshair}
            title={showCrosshair ? '라이브 뷰 십자선 숨기기' : '라이브 뷰 중앙 정렬 십자선 표시'}
            className={`px-1.5 py-0.5 border font-medium flex items-center gap-0.5 cursor-pointer ${
              compact ? 'text-[9px]' : 'text-[9.5px]'
            } ${showCrosshair ? ui.buttonActive : ui.buttonIdle}`}
            style={{ borderRadius: '3px' }}
          >
            <Crosshair className="w-2.5 h-2.5" />
            <span>십자선</span>
          </button>

          <button
            type="button"
            onClick={toggleFrameOverlay}
            aria-pressed={showFrameOverlay}
            title={showFrameOverlay ? '라이브 뷰 프레이밍 테두리 숨기기' : '라이브 뷰 프레이밍 테두리 표시'}
            className={`px-1.5 py-0.5 border font-medium flex items-center gap-0.5 cursor-pointer ${
              compact ? 'text-[9px]' : 'text-[9.5px]'
            } ${showFrameOverlay ? ui.buttonActive : ui.buttonIdle}`}
            style={{ borderRadius: '3px' }}
          >
            <Frame className="w-2.5 h-2.5" />
            <span>테두리</span>
          </button>

          {!status.isSimulated && (
            <button
              type="button"
              disabled={!isConnected}
              onClick={() => {
                consecutiveErrorsRef.current = 0;
                setAutoFallbackNotice(false);
                setFeedMode((m) => (m === 'stream' ? 'poll' : 'stream'));
                setStreamNonce((n) => n + 1);
              }}
              title={
                feedMode === 'stream'
                  ? '현재 연속 MJPEG 스트림 · 클릭하여 안정 폴링으로 전환'
                  : '현재 안정 스냅샷 폴링 · 클릭하여 연속 MJPEG로 전환'
              }
              className={`px-1.5 py-0.5 border font-mono cursor-pointer disabled:opacity-45 ${
                compact ? 'text-[9px]' : 'text-[9.5px]'
              } ${ui.buttonIdle}`}
              style={{ borderRadius: '3px' }}
            >
              {feedMode === 'stream' ? 'MJPEG' : '폴링'}
            </button>
          )}

          <button
            type="button"
            disabled={!isConnected}
            onClick={handleManualRefresh}
            title="망원·광각 카메라 스트림 다시 열기"
            className={`border flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
              compact ? 'p-1' : 'px-1.5 py-0.5 text-[10px]'
            } ${ui.buttonIdle}`}
            style={{ borderRadius: '3px' }}
          >
            <RefreshCw className={`w-2.5 h-2.5 ${mainReconnecting ? 'animate-spin' : ''}`} />
            {!compact && <span>새로고침</span>}
          </button>

          {onSaveLiveSnapshot && (
            <button
              type="button"
              disabled={!isConnected || Boolean(busyAction)}
              onClick={() => void onSaveLiveSnapshot(mainChannel)}
              title="현재 메인 라이브 프레임 저장"
              className={`px-1.5 py-0.5 border font-semibold flex items-center gap-0.5 cursor-pointer disabled:opacity-45 ${
                compact ? 'text-[9.5px]' : 'text-[10px]'
              } ${ui.buttonSave}`}
              style={{ borderRadius: '3px' }}
            >
              <Download className="w-2.5 h-2.5" />
              <span>{compact ? '저장' : '화면 저장'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Viewport + Attached DWARF mini Key Parameter Bar (§2.7) */}
      <div
        className={`w-full border overflow-hidden ${ui.border}`}
        style={{ borderRadius: compact ? '4px' : '5px' }}
      >
        <div
          ref={viewportRef}
          onDoubleClick={handleViewportDoubleClick}
          title={
            canDoubleClickWideCenter
              ? '광각 화면의 원하는 지점을 더블클릭하면 망원경이 그 지점을 중심으로 이동합니다'
              : undefined
          }
          className={`relative w-full aspect-video bg-[#040711] overflow-hidden flex items-center justify-center ${
            canDoubleClickWideCenter ? 'cursor-crosshair' : ''
          }`}
        >
          {!isConnected ? (
            <span
              className={`px-3 text-center ${compact ? 'text-[10px]' : 'text-[11px]'} ${ui.textMuted}`}
            >
              {compact
                ? '망원경 연결 후 망원(메인)·광각(PIP) 실시간 영상이 표시됩니다.'
                : 'DWARF 망원경(또는 시뮬레이션)에 연결하면 망원·광각 메인/PIP 화면과 스태킹 결과를 보며 조이스틱·초점을 실시간 조정할 수 있습니다.'}
            </span>
          ) : (
            <>
              {activeMainSrc && (
                <img
                  key={
                    effectiveMainMode === 'stream'
                      ? `${mainChannel}-mjpeg-${streamNonce}`
                      : `${mainChannel}-poll`
                  }
                  ref={attachMainImg}
                  src={activeMainSrc}
                  alt={`DWARF ${mainChannel === 'tele' ? '망원' : '광각'} 메인 모니터`}
                  onLoad={(e) => {
                    // A released stale element "loads" the blank placeholder — ignore it.
                    if (e.currentTarget !== mainImgRef.current) return;
                    consecutiveErrorsRef.current = 0;
                    setSwapPlaceholder(null);
                    setStreamDiagReason(null);
                    setMainReady(true);
                    setMainReconnecting(false);
                  }}
                  onError={
                    effectiveMainMode === 'stream'
                      ? (e) => {
                          // Ignore errors from a replaced (stale) stream element.
                          if (e.currentTarget !== mainImgRef.current) return;
                          handleMainStreamError();
                        }
                      : undefined
                  }
                  className="w-full h-full object-contain"
                />
              )}

              {!mainReady && swapPlaceholder && (
                <img
                  src={swapPlaceholder}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-contain"
                />
              )}
              {!mainReady && (
                <div
                  className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-3 text-center ${
                    swapPlaceholder ? 'bg-black/25' : 'bg-black/70'
                  }`}
                >
                  <Loader2 className="w-4 h-4 animate-spin text-sky-300" />
                  <span className={`${compact ? 'text-[10px]' : 'text-[11px]'} text-slate-200`}>
                    {mainChannel === 'tele' ? '망원' : '광각'} 카메라 스트림({streamPortHint}) 연결 중...
                  </span>
                  {streamDiagReason && (
                    <span
                      className={`max-w-[90%] leading-snug ${
                        compact ? 'text-[9px]' : 'text-[10px]'
                      } text-amber-300/95`}
                    >
                      {streamDiagReason}
                    </span>
                  )}
                </div>
              )}

              {/* Top-left Main Camera Tag */}
              <div
                className={`pointer-events-none absolute z-[2] ${
                  compact
                    ? 'top-1 left-1 px-1.5 text-[9px]'
                    : 'top-2 left-2 px-2 text-[10px] border border-white/15'
                } py-0.5 bg-black/70 font-mono tabular-nums text-slate-100`}
                style={{ borderRadius: '3px' }}
              >
                {mainChannel === 'tele' ? 'TELE 망원' : 'WIDE 광각'}
                {!compact && mainChannel === 'wide' && canDoubleClickWideCenter
                  ? ' · 더블클릭 중심이동'
                  : !compact && status.activeTargetName
                  ? ` · ${status.activeTargetName}`
                  : ''}
              </div>

              {/* Top-right Focus Position HUD */}
              {status.focusPosition !== null && (
                <div
                  className={`pointer-events-none absolute z-[2] ${
                    compact
                      ? 'top-1 right-1 px-1.5 text-[9.5px]'
                      : 'top-2 right-2 px-2 text-[10px] border border-white/15'
                  } py-0.5 bg-black/70 font-mono tabular-nums text-sky-300`}
                  style={{ borderRadius: '3px' }}
                >
                  초점 {status.focusPosition}
                  {status.focusMoving ? ' · 이동' : ''}
                </div>
              )}

              {/* Bottom-left Live Operation Readout */}
              <div
                className={`pointer-events-none absolute z-[2] ${
                  compact
                    ? 'bottom-1 left-1 px-1.5 text-[9px]'
                    : 'bottom-2 left-2 px-2 text-[10px] border border-white/15'
                } py-0.5 bg-black/70 font-mono tabular-nums text-emerald-300 max-w-[62%] truncate`}
                style={{ borderRadius: '3px' }}
              >
                {status.isRecording
                  ? '● REC 동영상 녹화 중'
                  : status.isBursting
                  ? '● 연사(Burst) 촬영 중'
                  : status.isTimelapsing
                  ? '● 타임랩스 촬영 중'
                  : status.gotoState === 1
                  ? `GoTo 이동 (${Math.round((status.gotoProgress ?? 0) * 100)}%)`
                  : status.captureState === 1
                  ? compact
                    ? `스태킹 ${status.stackedCount}/${status.totalFrameCount || activeTargetStackCount}`
                    : `라이브 스태킹 ${status.stackedCount}/${status.totalFrameCount || activeTargetStackCount}매 · ${activeShutterDisplay} G${activeGainValue}`
                  : status.trackingState === 1
                  ? `추적 중 · ${activeShutterDisplay} G${activeGainValue}`
                  : status.isSimulated
                  ? `시뮬레이션 (#${mainFrameCount}) · ${activeShutterDisplay} G${activeGainValue}`
                  : mainReconnecting
                  ? '스트림 자동 재연결 중...'
                  : autoFallbackNotice
                  ? `안정 폴링 (#${mainFrameCount}) · ${activeShutterDisplay} G${activeGainValue}`
                  : effectiveMainMode === 'poll'
                  ? `실시간 폴링 (#${mainFrameCount}) · ${activeShutterDisplay} G${activeGainValue}`
                  : `LIVE · ${activeShutterDisplay} G${activeGainValue}`}
              </div>

              {/* Bottom-right Interactive PIP Thumbnail (Click to Swap Main ↔ PIP) */}
              {showPip && (
                <button
                  type="button"
                  onClick={swapMainAndPip}
                  title={`클릭하여 ${pipChannel === 'wide' ? '광각' : '망원'} 화면을 메인으로 전환`}
                  aria-label={`PIP ${pipChannel === 'wide' ? '광각' : '망원'} 화면 — 클릭하여 메인과 전환`}
                  className={`group absolute z-[2] ${
                    compact
                      ? 'bottom-1.5 right-1.5 w-[34%] min-w-[88px] max-w-[116px]'
                      : 'bottom-2 right-2 w-[31%] min-w-[112px] max-w-[176px]'
                  } aspect-video bg-[#070d1b] border border-white/35 hover:border-sky-300 shadow-lg overflow-hidden flex items-center justify-center cursor-pointer transition-colors`}
                  style={{ borderRadius: '4px' }}
                >
                  {pipUrl ? (
                    <img
                      src={pipUrl}
                      alt={`DWARF ${pipChannel === 'wide' ? '광각' : '망원'} PIP 화면`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-0.5 text-[9px] text-slate-300 px-1">
                      <Loader2 className="w-3 h-3 animate-spin text-sky-300" />
                      <span>{pipChannel === 'wide' ? '광각 준비' : '망원 준비'}</span>
                    </div>
                  )}

                  <span
                    className="pointer-events-none absolute top-0.5 left-0.5 px-1 py-[1px] bg-black/75 font-mono text-[8.5px] font-semibold text-slate-100"
                    style={{ borderRadius: '2px' }}
                  >
                    {pipChannel === 'wide' ? '광각' : '망원'}
                  </span>

                  <span
                    className="pointer-events-none absolute bottom-0.5 right-0.5 p-0.5 bg-black/75 text-sky-300 opacity-80 group-hover:opacity-100"
                    style={{ borderRadius: '2px' }}
                  >
                    <ArrowLeftRight className="w-2.5 h-2.5" />
                  </span>

                  {!pipReady && pipUrl && (
                    <span className="sr-only">PIP 로딩 중</span>
                  )}
                </button>
              )}
            </>
          )}

          {/* Framing Border Overlay (테두리) */}
          {showFrameOverlay && (
            <svg
              aria-hidden="true"
              viewBox="0 0 320 180"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full z-[1]"
            >
              {/* Outer viewport border highlight */}
              <rect
                x={1.5}
                y={1.5}
                width={317}
                height={177}
                fill="none"
                stroke={theme === 'red' ? '#f87171' : '#38bdf8'}
                strokeOpacity={0.85}
                strokeWidth={1.6}
              />
              {/* Inner composition safety frame */}
              <rect
                x={20}
                y={12}
                width={280}
                height={156}
                fill="none"
                stroke={theme === 'red' ? '#fca5a5' : '#bae6fd'}
                strokeOpacity={0.45}
                strokeWidth={0.8}
                strokeDasharray="4 4"
              />
              {/* Four crisp corner L-brackets */}
              <path
                d="M10 24 L10 8 L26 8 M294 8 L310 8 L310 24 M10 156 L10 172 L26 172 M294 172 L310 172 L310 156"
                fill="none"
                stroke={theme === 'red' ? '#f87171' : '#38bdf8'}
                strokeOpacity={0.95}
                strokeWidth={1.6}
              />
            </svg>
          )}

          {/* Center Alignment Crosshair Reticle Overlay (십자선) */}
          {showCrosshair && (
            <svg
              aria-hidden="true"
              viewBox="0 0 320 180"
              preserveAspectRatio="xMidYMid meet"
              className="pointer-events-none absolute inset-0 w-full h-full z-[1]"
            >
              {/* Subtle dark contrast halo for bright Moon/Sun visibility */}
              <g
                fill="none"
                stroke="rgba(0,0,0,0.65)"
                strokeWidth={2}
              >
                <line x1={0} y1={90} x2={150} y2={90} />
                <line x1={170} y1={90} x2={320} y2={90} />
                <line x1={160} y1={0} x2={160} y2={80} />
                <line x1={160} y1={100} x2={160} y2={180} />
                <circle cx={160} cy={90} r={10} />
              </g>
              {/* Primary reticle lines & centering rings */}
              <g
                fill="none"
                stroke={theme === 'red' ? '#f87171' : '#38bdf8'}
                strokeOpacity={0.85}
                strokeWidth={0.95}
              >
                <line x1={0} y1={90} x2={150} y2={90} />
                <line x1={170} y1={90} x2={320} y2={90} />
                <line x1={160} y1={0} x2={160} y2={80} />
                <line x1={160} y1={100} x2={160} y2={180} />
                {/* Fine tick marks along axes */}
                <line x1={120} y1={87} x2={120} y2={93} strokeOpacity={0.65} />
                <line x1={200} y1={87} x2={200} y2={93} strokeOpacity={0.65} />
                <line x1={157} y1={50} x2={163} y2={50} strokeOpacity={0.65} />
                <line x1={157} y1={130} x2={163} y2={130} strokeOpacity={0.65} />
                <circle cx={160} cy={90} r={10} />
                <circle cx={160} cy={90} r={28} strokeDasharray="3 3" strokeOpacity={0.55} />
              </g>
            </svg>
          )}

          {/* Double-click centering marker feedback */}
          {clickTargetMarker && (
            <div
              key={clickTargetMarker.id}
              aria-hidden="true"
              className="pointer-events-none absolute z-[3] -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${clickTargetMarker.xPct}%`,
                top: `${clickTargetMarker.yPct}%`,
              }}
            >
              <div
                className={`w-7 h-7 rounded-full border-2 animate-ping opacity-75 ${
                  theme === 'red' ? 'border-red-400' : 'border-sky-400'
                }`}
              />
              <div
                className={`absolute inset-1.5 rounded-full border ${
                  theme === 'red' ? 'border-red-300' : 'border-sky-300'
                }`}
              />
            </div>
          )}
        </div>

        {/* Official DWARF mini Key Parameter Bar (§2.7) — directly below main viewport */}
        <div
          aria-label="현재 화면 키 파라미터 바"
          className={`px-2.5 py-1.5 border-t flex items-center justify-between gap-2 font-mono tabular-nums ${
            compact ? 'text-[9.5px]' : 'text-[10.5px]'
          } ${
            theme === 'white'
              ? 'bg-slate-900 text-slate-100 border-slate-300'
              : theme === 'red'
              ? 'bg-[#120405] text-red-100 border-red-900/60'
              : 'bg-[#070b14] text-slate-100 border-white/10'
          }`}
        >
          {/* Left: Current Main Camera Key Parameters (Shutter/AE · Gain · Tele Filter · Mode) */}
          <div className="flex items-center gap-2 min-w-0 overflow-hidden whitespace-nowrap">
            {onToggleExpMode ? (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void onToggleExpMode(mainChannel)}
                title={
                  activeExpMode === 'auto'
                    ? '자동 노출(AE) 활성 — 클릭하여 수동 셔터로 전환'
                    : `수동 셔터(${activeExposureLabel}s) — 클릭하여 자동 노출(AE)로 전환`
                }
                className={`inline-flex items-center gap-1 font-semibold cursor-pointer hover:opacity-80 disabled:opacity-50 ${
                  activeExpMode === 'auto'
                    ? theme === 'red'
                      ? 'text-red-300'
                      : 'text-emerald-300'
                    : ''
                }`}
              >
                <Aperture className="w-3 h-3 shrink-0 opacity-85" />
                <span>{activeShutterDisplay}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold">
                <Aperture className="w-3 h-3 shrink-0 opacity-85" />
                <span>{activeShutterDisplay}</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1">
              <Sun className="w-3 h-3 shrink-0 opacity-80" />
              <span>{activeGainValue}</span>
            </span>

            {mainChannel === 'tele' && (
              <span className="font-sans font-semibold opacity-90">
                {formatFilterShortLabel(activeFilterKey)}
              </span>
            )}

            {resolvedMode === 'star_trails' && (
              <span className="opacity-80">{resolvedStarTrailMin}min</span>
            )}

            <span aria-hidden="true" className="opacity-30">|</span>
            <span className="font-sans text-[10px] opacity-80 truncate">
              {resolvedMode === 'general'
                ? `${MODE_SHORT_LABEL.general}·${GENERAL_SUB_SHORT_LABEL[resolvedGeneralSub]}`
                : MODE_SHORT_LABEL[resolvedMode]}
            </span>
          </div>

          {/* Right: Device Status Bar (Temp · Battery · Storage · Clock) */}
          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap opacity-90">
            <span
              className="inline-flex items-center gap-0.5"
              title="활성 센서/본체 온도"
            >
              <Thermometer className="w-2.5 h-2.5 shrink-0 opacity-75" />
              <span>{activeTempC !== null ? `${activeTempC}°C` : '—'}</span>
            </span>
            <span
              className="inline-flex items-center gap-0.5"
              title="망원경 배터리 잔량"
            >
              <Battery className="w-3 h-3 shrink-0 opacity-75" />
              <span>{status.batteryPct !== null ? `${status.batteryPct}%` : '—'}</span>
            </span>
            {!compact && storageGbText && (
              <span
                className="hidden sm:inline-flex items-center gap-0.5"
                title="남은 저장 공간"
              >
                <HardDrive className="w-2.5 h-2.5 shrink-0 opacity-75" />
                <span>{storageGbText}</span>
              </span>
            )}
            {!compact && (
              <>
                <span aria-hidden="true" className="hidden sm:inline opacity-30">|</span>
                <span className="hidden sm:inline opacity-80" title="현재 로컬 시각">
                  {clockText}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Dedicated Manual Video Stream Restart Controls (Telephoto & Wide channels) */}
        <div
          aria-label="카메라 비디오 스트림 수동 재시작"
          className={`px-2 py-1.5 border-t grid grid-cols-2 gap-1.5 ${ui.border} ${ui.panel}`}
        >
          {(
            [
              {
                channel: 'tele' as const,
                compactLabel: '망원 스트림 재시작',
                fullLabel: '망원(Tele) 스트림 재시작',
                busyLabel: '망원 재시작 중...',
                tooltip:
                  '망원(Telephoto) 카메라 비디오 스트림 수동 재시작 (화면 멈춤·검은 화면 복구)',
                ariaLabel: '망원 비디오 스트림 재시작 (Restart Telephoto Video Stream)',
                isRestarting:
                  restartingChannel === 'tele' || busyAction === 'restartStreamTele',
              },
              {
                channel: 'wide' as const,
                compactLabel: '광각 스트림 재시작',
                fullLabel: '광각(Wide) 스트림 재시작',
                busyLabel: '광각 재시작 중...',
                tooltip:
                  '광각(Wide-angle) 카메라 비디오 스트림 수동 재시작 (화면 멈춤·검은 화면 복구)',
                ariaLabel: '광각 비디오 스트림 재시작 (Restart Wide Video Stream)',
                isRestarting:
                  restartingChannel === 'wide' || busyAction === 'restartStreamWide',
              },
            ] as const
          ).map((item) => {
            const isMain = mainChannel === item.channel;
            const disabled =
              !isConnected ||
              Boolean(restartingChannel) ||
              busyAction === 'restartStreamTele' ||
              busyAction === 'restartStreamWide';
            return (
              <button
                key={item.channel}
                type="button"
                disabled={disabled}
                onClick={() => void handleRestartChannelStream(item.channel)}
                title={item.tooltip}
                aria-label={item.ariaLabel}
                className={`px-2 py-1 border font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap transition-colors ${
                  compact ? 'text-[9.5px]' : 'text-[10px]'
                } ${item.isRestarting ? ui.buttonActive : ui.buttonIdle}`}
                style={{ borderRadius: '4px' }}
              >
                <RotateCcw
                  className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0 ${
                    item.isRestarting ? 'animate-spin' : ''
                  }`}
                />
                <span className="truncate">
                  {item.isRestarting
                    ? item.busyLabel
                    : compact
                    ? item.compactLabel
                    : item.fullLabel}
                </span>
                {isConnected && isMain && !item.isRestarting && (
                  <span className="font-mono text-[8.5px] opacity-65 shrink-0">MAIN</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
