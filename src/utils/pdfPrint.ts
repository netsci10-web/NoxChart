/**
 * Pure-browser A4 Landscape PDF generator for printable star charts.
 * Wraps a rendered chart image data URL into a valid single-page PDF 1.4
 * document with 8 mm margins so users can save or print cleanly even when
 * embedded preview iframes block `window.print()`.
 */

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('인쇄 이미지를 불러오지 못했습니다.'));
    img.src = src;
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function encodePdfAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function encodePdfUtf16HexTitle(title: string): string {
  // UTF-16BE BOM (FEFF) + hex encoded code units for full Korean/Unicode title support in PDF viewers
  let hex = 'FEFF';
  for (let i = 0; i < title.length; i++) {
    hex += title.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return `<${hex}>`;
}

export interface PrintPdfOptions {
  title?: string;
  /** Sheet width in millimeters (defaults to A4 landscape: 297 mm) */
  widthMm?: number;
  /** Sheet height in millimeters (defaults to A4 landscape: 210 mm) */
  heightMm?: number;
  /** Uniform page margin in millimeters (defaults to 8 mm) */
  marginMm?: number;
}

const MM_TO_PT = 72 / 25.4;

export async function createPrintPdfBlob(
  dataUrl: string,
  options: PrintPdfOptions = {}
): Promise<Blob> {
  const {
    title = 'NoxChart Star Chart',
    widthMm = 297,
    heightMm = 210,
    marginMm = 8,
  } = options;
  const img = await loadImageElement(dataUrl);
  const imgW = Math.max(1, img.naturalWidth || img.width);
  const imgH = Math.max(1, img.naturalHeight || img.height);

  // Flatten onto a crisp white sheet and encode as high-quality JPEG (native PDF /DCTDecode)
  const canvas = document.createElement('canvas');
  canvas.width = imgW;
  canvas.height = imgH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('PDF 생성용 캔버스를 초기화하지 못했습니다.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, imgW, imgH);
  ctx.drawImage(img, 0, 0, imgW, imgH);

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const commaIdx = jpegDataUrl.indexOf(',');
  if (commaIdx < 0) {
    throw new Error('JPEG 인코딩에 실패했습니다.');
  }
  const jpegBytes = base64ToUint8Array(jpegDataUrl.slice(commaIdx + 1));

  // Page size in PDF points (72 pt = 25.4 mm)
  const pageW = Math.max(72, widthMm * MM_TO_PT);
  const pageH = Math.max(72, heightMm * MM_TO_PT);
  const margin = Math.max(0, Math.min(marginMm * MM_TO_PT, Math.min(pageW, pageH) * 0.2));
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2;

  const scale = Math.min(availW / imgW, availH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const drawX = (pageW - drawW) / 2;
  const drawY = (pageH - drawH) / 2;

  const contentStream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
  const contentBytes = encodePdfAscii(contentStream);

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk);
    offset += chunk.length;
  };
  const pushStr = (s: string) => push(encodePdfAscii(s));

  // PDF header with binary marker comment
  pushStr('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets: number[] = [0]; // object 0 is the free head entry

  // 1: Catalog
  offsets.push(offset);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(offset);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets.push(offset);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(
      2
    )}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (JPEG)
  offsets.push(offset);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  push(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page Content Stream
  offsets.push(offset);
  pushStr(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  push(contentBytes);
  pushStr('endstream\nendobj\n');

  // 6: Document Info
  offsets.push(offset);
  const safeTitle = title.trim().slice(0, 120) || 'NoxChart';
  pushStr(
    `6 0 obj\n<< /Title ${encodePdfUtf16HexTitle(safeTitle)} /Creator (NoxChart) /Producer (NoxChart) >>\nendobj\n`
  );

  // Cross-reference table
  const xrefOffset = offset;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }

  return new Blob([out], { type: 'application/pdf' });
}

export function createA4LandscapePdfBlob(
  dataUrl: string,
  title = 'NoxChart Star Chart'
): Promise<Blob> {
  return createPrintPdfBlob(dataUrl, { title, widthMm: 297, heightMm: 210, marginMm: 8 });
}

/**
 * Invokes `window.print()` and detects whether the browser actually opened
 * the print dialog or silently ignored it (as happens inside sandboxed
 * preview iframes without `allow-modals`).
 */
export function tryBrowserWindowPrint(): boolean {
  let beforePrintFired = false;
  const onBeforePrint = () => {
    beforePrintFired = true;
  };
  window.addEventListener('beforeprint', onBeforePrint, { once: true });
  const t0 = performance.now();
  try {
    window.print();
  } catch {
    window.removeEventListener('beforeprint', onBeforePrint);
    return false;
  }
  const elapsedMs = performance.now() - t0;
  window.removeEventListener('beforeprint', onBeforePrint);

  // When blocked by an iframe sandbox, `window.print()` returns synchronously in < 2 ms without firing `beforeprint`.
  return beforePrintFired || elapsedMs >= 40;
}
