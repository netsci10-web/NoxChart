import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  Eye,
  Loader2,
  PictureInPicture2,
  RefreshCw,
} from 'lucide-react';
import { ThemeMode } from '../types/astronomy';
import { getUiTheme } from '../utils/themeClasses';
import type { DwarfTelemetrySnapshot } from '../hooks/useDwarfController';

export interface DwarfLiveMonitorViewProps {
  theme: ThemeMode;
  compact?: boolean;
  status: DwarfTelemetrySnapshot;
  exposureLabel: string;
  gainValue: number;
  targetStackCount: number;
  wideExposureLabel?: string;
  wideGainValue?: number;
  wideTargetStackCount?: number;
  mainChannel?: 'tele' | 'wide';
  onMainChannelChange?: (next: 'tele' | 'wide') => Promise<boolean> | void;
  streamRefreshToken?: number;
  busyAction?: string | null;
  onOpenCameraStream?: (
    channel: 'tele' | 'wide' | 'both',
    silent?: boolean,
    applyParams?: boolean
  ) => Promise<boolean>;
  onSaveLiveSnapshot?: (channel: 'tele' | 'wide') => Promise<boolean>;
}

export function DwarfLiveMonitorView({
  theme,
  compact = false,
  status,
  exposureLabel,
  gainValue,
  targetStackCount,
  wideExposureLabel,
  wideGainValue,
  wideTargetStackCount,
  mainChannel: controlledMainChannel,
  onMainChannelChange,
  streamRefreshToken = 0,
  busyAction = null,
  onOpenCameraStream,
  onSaveLiveSnapshot,
}: DwarfLiveMonitorViewProps) {
  const ui = getUiTheme(theme);
  const isConnected = status.connectionState === 'connected';

  // Main + PIP dual-camera layout (synced with parent camera channel when controlled)
  const [internalMainChannel, setInternalMainChannel] = useState<'tele' | 'wide'>('tele');
  const mainChannel: 'tele' | 'wide' = controlledMainChannel ?? internalMainChannel;
  const pipChannel: 'tele' | 'wide' = mainChannel === 'tele' ? 'wide' : 'tele';
  const [showPip, setShowPip] = useState(true);

  const activeExposureLabel =
    mainChannel === 'wide' ? wideExposureLabel ?? exposureLabel : exposureLabel;
  const activeGainValue =
    mainChannel === 'wide' ? wideGainValue ?? gainValue : gainValue;
  const activeTargetStackCount =
    mainChannel === 'wide' ? wideTargetStackCount ?? targetStackCount : targetStackCount;

  const [feedMode, setFeedMode] = useState<'stream' | 'poll'>('stream');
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

  const consecutiveErrorsRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const mainPollSeqRef = useRef(0);
  const pipPollSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const effectiveMainMode: 'stream' | 'poll' = status.isSimulated ? 'poll' : feedMode;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  // Reset feeds cleanly on disconnect
  useEffect(() => {
    if (!isConnected) {
      consecutiveErrorsRef.current = 0;
      setMainReady(false);
      setMainReconnecting(false);
      setAutoFallbackNotice(false);
      setMainPollUrl(null);
      setMainFrameCount(0);
      setPipUrl(null);
      setPipReady(false);
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    }
  }, [isConnected]);

  // On connect (real hardware), wake BOTH Tele & Wide cameras and apply saved parameters
  useEffect(() => {
    if (!isConnected || status.isSimulated) return;
    let cancelled = false;
    consecutiveErrorsRef.current = 0;
    setMainReconnecting(true);

    const wakeBoth = async () => {
      if (onOpenCameraStream) {
        await onOpenCameraStream('both', true, true).catch(() => false);
      }
      if (!cancelled && mountedRef.current) {
        setStreamNonce((n) => n + 1);
      }
    };
    void wakeBoth();

    return () => {
      cancelled = true;
    };
  }, [isConnected, status.isSimulated, onOpenCameraStream]);

  // Immediately reconnect / redraw Main & PIP whenever Tele or Wide parameters are applied
  useEffect(() => {
    if (!isConnected || streamRefreshToken <= 0) return;
    consecutiveErrorsRef.current = 0;
    setAutoFallbackNotice(false);
    if (effectiveMainMode === 'stream') {
      setMainReconnecting(true);
      setStreamNonce((n) => n + 1);
    } else {
      const seq = ++mainPollSeqRef.current;
      setMainPollUrl(`/api/dwarf/stream-snapshot/${mainChannel}?t=${Date.now()}_${seq}`);
    }
    if (showPip) {
      const pSeq = ++pipPollSeqRef.current;
      setPipUrl(`/api/dwarf/stream-snapshot/${pipChannel}?t=${Date.now()}_${pSeq}`);
    }
  }, [isConnected, streamRefreshToken, effectiveMainMode, mainChannel, pipChannel, showPip]);

  // Continuous non-overlapping polling for Main (when simulated OR in stable polling mode)
  useEffect(() => {
    if (!isConnected || effectiveMainMode !== 'poll') return;
    let cancelled = false;
    let timerId: number | null = null;
    let pollFailures = 0;

    const loadNextMainFrame = async () => {
      if (cancelled || !mountedRef.current) return;
      const seq = ++mainPollSeqRef.current;
      const url = `/api/dwarf/stream-snapshot/${mainChannel}?t=${Date.now()}_${seq}`;

      await new Promise<void>((resolve) => {
        const img = new Image();
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          resolve();
        };
        const guard = window.setTimeout(() => {
          img.onload = null;
          img.onerror = null;
          done();
        }, 6500);

        img.onload = () => {
          window.clearTimeout(guard);
          if (!cancelled && mountedRef.current) {
            pollFailures = 0;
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
          }
          done();
        };
        img.src = url;
      });

      if (cancelled || !mountedRef.current) return;
      if (pollFailures > 0 && pollFailures % 3 === 0 && !status.isSimulated && onOpenCameraStream) {
        await onOpenCameraStream(mainChannel, true, true).catch(() => false);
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
    };
  }, [isConnected, effectiveMainMode, mainChannel, status.isSimulated, onOpenCameraStream]);

  // Continuous lightweight flicker-free polling for PIP secondary camera
  useEffect(() => {
    if (!isConnected || !showPip) return;
    let cancelled = false;
    let timerId: number | null = null;
    let pipFailures = 0;

    const loadNextPipFrame = async () => {
      if (cancelled || !mountedRef.current) return;
      const seq = ++pipPollSeqRef.current;
      const url = `/api/dwarf/stream-snapshot/${pipChannel}?t=${Date.now()}_${seq}`;

      await new Promise<void>((resolve) => {
        const img = new Image();
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          resolve();
        };
        const guard = window.setTimeout(() => {
          img.onload = null;
          img.onerror = null;
          done();
        }, 6000);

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
      if (pipFailures > 0 && pipFailures % 2 === 0 && !status.isSimulated && onOpenCameraStream) {
        // Wake secondary camera (e.g. wide) & re-apply its saved params if its :8092 stream wasn't active yet
        await onOpenCameraStream(pipChannel, true, true).catch(() => false);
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
    }, 350);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isConnected, showPip, pipChannel, status.isSimulated, onOpenCameraStream]);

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

  // Auto-reconnect MJPEG Main stream on drop, with automatic stable polling fallback
  const handleMainStreamError = useCallback(() => {
    if (!isConnected || effectiveMainMode !== 'stream') return;
    consecutiveErrorsRef.current += 1;
    setMainReconnecting(true);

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
      if (onOpenCameraStream) {
        await onOpenCameraStream(mainChannel, true, true).catch(() => false);
      }
      if (mountedRef.current) {
        setStreamNonce((n) => n + 1);
      }
    }, 1400);
  }, [isConnected, effectiveMainMode, mainChannel, onOpenCameraStream]);

  const swapMainAndPip = useCallback(() => {
    const nextMain: 'tele' | 'wide' = mainChannel === 'tele' ? 'wide' : 'tele';
    consecutiveErrorsRef.current = 0;
    setAutoFallbackNotice(false);
    // Keep existing PIP frame as instant placeholder while swapping so there is zero harsh flash
    const prevMainPoll = mainPollUrl;
    const prevPip = pipUrl;
    if (controlledMainChannel === undefined) {
      setInternalMainChannel(nextMain);
    }
    if (effectiveMainMode === 'poll') {
      setMainPollUrl(prevPip);
      setMainReady(Boolean(prevPip));
    } else {
      setMainReady(false);
      setMainReconnecting(true);
    }
    setPipUrl(prevMainPoll);
    setPipReady(Boolean(prevMainPoll));
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    const applyAndReconnect = async () => {
      if (onMainChannelChange) {
        await Promise.resolve(onMainChannelChange(nextMain)).catch(() => undefined);
      } else if (isConnected && !status.isSimulated && onOpenCameraStream) {
        await onOpenCameraStream(nextMain, true, true).catch(() => false);
      }
      if (mountedRef.current) {
        setStreamNonce((n) => n + 1);
      }
    };
    void applyAndReconnect();
  }, [
    mainChannel,
    controlledMainChannel,
    onMainChannelChange,
    mainPollUrl,
    pipUrl,
    effectiveMainMode,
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
        await onOpenCameraStream('both', true, true).catch(() => false);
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

  const activeMainSrc =
    effectiveMainMode === 'poll'
      ? mainPollUrl
      : `/api/dwarf/stream/${mainChannel}?n=${streamNonce}`;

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
            title={showPip ? 'PIP 보조 화면 숨기기' : 'PIP 보조 화면 표시 (망원/광각 동시 보기)'}
            className={`px-1.5 py-0.5 border font-medium flex items-center gap-0.5 cursor-pointer ${
              compact ? 'text-[9px]' : 'text-[9.5px]'
            } ${showPip ? ui.buttonActive : ui.buttonIdle}`}
            style={{ borderRadius: '3px' }}
          >
            <PictureInPicture2 className="w-2.5 h-2.5" />
            <span>PIP</span>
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

      {/* Main Viewport + DWARF Mini-style Interactive PIP Overlay */}
      <div
        className={`relative w-full aspect-video bg-[#040711] border overflow-hidden flex items-center justify-center ${ui.border}`}
        style={{ borderRadius: compact ? '4px' : '5px' }}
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
                src={activeMainSrc}
                alt={`DWARF ${mainChannel === 'tele' ? '망원' : '광각'} 메인 모니터`}
                onLoad={() => {
                  consecutiveErrorsRef.current = 0;
                  setMainReady(true);
                  setMainReconnecting(false);
                }}
                onError={effectiveMainMode === 'stream' ? handleMainStreamError : undefined}
                className="w-full h-full object-contain"
              />
            )}

            {!mainReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/70 px-3 text-center">
                <Loader2 className="w-4 h-4 animate-spin text-sky-300" />
                <span className={`${compact ? 'text-[10px]' : 'text-[11px]'} text-slate-200`}>
                  {mainChannel === 'tele' ? '망원' : '광각'} 카메라 스트림(:8092) 연결 중...
                </span>
              </div>
            )}

            {/* Top-left Main Camera Tag */}
            <div
              className={`pointer-events-none absolute ${
                compact
                  ? 'top-1 left-1 px-1.5 text-[9px]'
                  : 'top-2 left-2 px-2 text-[10px] border border-white/15'
              } py-0.5 bg-black/70 font-mono tabular-nums text-slate-100`}
              style={{ borderRadius: '3px' }}
            >
              {mainChannel === 'tele' ? 'TELE 망원' : 'WIDE 광각'}
              {!compact && status.activeTargetName ? ` · ${status.activeTargetName}` : ''}
            </div>

            {/* Top-right Focus Position HUD */}
            {status.focusPosition !== null && (
              <div
                className={`pointer-events-none absolute ${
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
              className={`pointer-events-none absolute ${
                compact
                  ? 'bottom-1 left-1 px-1.5 text-[9px]'
                  : 'bottom-2 left-2 px-2 text-[10px] border border-white/15'
              } py-0.5 bg-black/70 font-mono tabular-nums text-emerald-300 max-w-[62%] truncate`}
              style={{ borderRadius: '3px' }}
            >
              {status.gotoState === 1
                ? `GoTo 이동 (${Math.round((status.gotoProgress ?? 0) * 100)}%)`
                : status.captureState === 1
                ? compact
                  ? `스태킹 ${status.stackedCount}/${status.totalFrameCount || activeTargetStackCount}`
                  : `라이브 스태킹 ${status.stackedCount}/${status.totalFrameCount || activeTargetStackCount}매 · ${activeExposureLabel}s G${activeGainValue}`
                : status.trackingState === 1
                ? `추적 중 · ${activeExposureLabel}s G${activeGainValue}`
                : status.isSimulated
                ? `시뮬레이션 (#${mainFrameCount}) · ${activeExposureLabel}s G${activeGainValue}`
                : mainReconnecting
                ? '스트림 자동 재연결 중...'
                : autoFallbackNotice
                ? `안정 폴링 (#${mainFrameCount}) · ${activeExposureLabel}s G${activeGainValue}`
                : effectiveMainMode === 'poll'
                ? `실시간 폴링 (#${mainFrameCount}) · ${activeExposureLabel}s G${activeGainValue}`
                : `LIVE · ${activeExposureLabel}s G${activeGainValue}`}
            </div>

            {/* Bottom-right Interactive PIP Thumbnail (Click to Swap Main ↔ PIP) */}
            {showPip && (
              <button
                type="button"
                onClick={swapMainAndPip}
                title={`클릭하여 ${pipChannel === 'wide' ? '광각' : '망원'} 화면을 메인으로 전환`}
                aria-label={`PIP ${pipChannel === 'wide' ? '광각' : '망원'} 화면 — 클릭하여 메인과 전환`}
                className={`group absolute ${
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
      </div>
    </div>
  );
}
