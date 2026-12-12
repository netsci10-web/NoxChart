/**
 * AstroPlate(플레이트 솔빙 앱) 연동
 *
 * DWARF 가 지금 향한 좌표(RA/Dec)와 현재 화면을 AstroPlate 로 넘겨,
 * 그 좌표 주변을 먼저 탐색하도록 한다 (전천 블라인드 탐색보다 빠르고 실패가 적음).
 *
 * 동작
 *  1) AstroPlate 를 새 창으로 연다: ?ra=<deg>&dec=<deg>&target=<이름>
 *  2) 영상이 있으면 AstroPlate 가 보내는 { type: 'astroplate:ready' } 를 기다렸다가
 *     { type: 'astroplate:solve', imageDataUrl, ra, dec, target, filename } 를 postMessage 로 보낸다
 *
 * AstroPlate 주소는 VITE_ASTROPLATE_URL 환경변수로 바꿀 수 있다.
 */

const DEFAULT_ASTROPLATE_URL = 'https://netsci10-web.github.io/AstroPlate/';

export function getAstroPlateUrl(): string {
  const env = (import.meta as any).env?.VITE_ASTROPLATE_URL;
  return typeof env === 'string' && env.trim() ? env.trim() : DEFAULT_ASTROPLATE_URL;
}

export interface AstroPlateSolveRequest {
  raDeg?: number | null;
  decDeg?: number | null;
  target?: string | null;
  /** 영상 data URL (또는 그것을 만드는 Promise — 팝업 차단을 피하려고 창을 먼저 연 뒤 받아온다) */
  imageDataUrl?: string | null | Promise<string | null>;
  filename?: string;
}

export function openInAstroPlate(req: AstroPlateSolveRequest): Window | null {
  const base = getAstroPlateUrl();
  const url = new URL(base, window.location.href);
  if (typeof req.raDeg === 'number' && typeof req.decDeg === 'number') {
    url.searchParams.set('ra', req.raDeg.toFixed(5));
    url.searchParams.set('dec', req.decDeg.toFixed(5));
  }
  if (req.target) url.searchParams.set('target', req.target);

  const win = window.open(url.toString(), '_blank');
  if (!win || !req.imageDataUrl) return win;

  const targetOrigin = url.origin;
  const payloadBase = {
    type: 'astroplate:solve',
    ra: req.raDeg ?? undefined,
    dec: req.decDeg ?? undefined,
    target: req.target ?? undefined,
    filename: req.filename || `dwarf_${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`,
  };
  const imagePromise = Promise.resolve(req.imageDataUrl);
  const onMessage = async (ev: MessageEvent) => {
    if (ev.source !== win || ev.origin !== targetOrigin) return;
    if (ev.data?.type === 'astroplate:ready') {
      window.removeEventListener('message', onMessage);
      const imageDataUrl = await imagePromise.catch(() => null);
      if (imageDataUrl) win.postMessage({ ...payloadBase, imageDataUrl }, targetOrigin);
    }
  };
  window.addEventListener('message', onMessage);
  // 30초 안에 응답이 없으면 정리 (좌표 힌트는 URL 로 이미 전달됨)
  window.setTimeout(() => window.removeEventListener('message', onMessage), 60000);
  return win;
}

/** NoxChart 서버의 DWARF 스냅샷을 원본 크기 그대로 data URL 로 받는다 (연결되어 있지 않으면 null) */
export async function fetchDwarfSnapshotDataUrl(channel: 'tele' | 'wide'): Promise<string | null> {
  try {
    const resp = await fetch(`/api/dwarf/stream-snapshot/${channel}?t=${Date.now()}`, { cache: 'no-store' });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (!blob.type.startsWith('image/')) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
