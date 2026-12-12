/**
 * Print page layouts: paper size (A4 / B4 / A3) and arrangement
 *  - 'landscape': the chart fills a landscape sheet
 *  - 'portrait-notes': portrait sheet, chart on the upper half, an observation-notes box below
 *
 * A- and B-series sheets share the √2 aspect ratio, so the landscape chart image fits
 * exactly into the upper half of a portrait sheet of the same paper.
 */
export type PrintPaper = 'A4' | 'B4' | 'A3';
export type PrintLayout = 'landscape' | 'portrait-notes';

/** Portrait dimensions in mm (B4 = JIS B4, the common Korean/Japanese office size). */
export const PRINT_PAPER_MM: Record<PrintPaper, { w: number; h: number; label: string }> = {
  A4: { w: 210, h: 297, label: 'A4' },
  B4: { w: 257, h: 364, label: 'B4' },
  A3: { w: 297, h: 420, label: 'A3' },
};

export interface PrintPageOptions {
  paper: PrintPaper;
  layout: PrintLayout;
  /** Optional typed text printed on the note lines */
  notes?: string;
  /** Shown in the notes box header */
  title?: string;
}

/** Sheet size in mm for the chosen orientation. */
export function printSheetMm(paper: PrintPaper, layout: PrintLayout): { w: number; h: number } {
  const p = PRINT_PAPER_MM[paper];
  return layout === 'landscape' ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('인쇄 이미지를 불러오지 못했습니다.'));
    img.src = src;
  });
}

const FONT = "'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', system-ui, sans-serif";

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r/g, '').split('\n')) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    let line = '';
    for (const ch of Array.from(para)) {
      const next = line + ch;
      if (ctx.measureText(next).width > maxW && line) {
        // prefer breaking at the last space for Latin/Korean word spacing
        const sp = line.lastIndexOf(' ');
        if (sp > line.length * 0.6) {
          out.push(line.slice(0, sp));
          line = line.slice(sp + 1) + ch;
        } else {
          out.push(line);
          line = ch;
        }
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * Builds the final page image. For the landscape layout the chart image is returned as is
 * (it already has the sheet's aspect ratio).
 */
export async function composePrintPage(chartDataUrl: string, opts: PrintPageOptions): Promise<string> {
  if (opts.layout === 'landscape') return chartDataUrl;
  const sheet = printSheetMm(opts.paper, opts.layout);
  const W = 2480; // ≈300 dpi on A4 width
  const H = Math.round((W * sheet.h) / sheet.w);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return chartDataUrl;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // ── Upper half: chart (contain-fit) ──
  const img = await loadImage(chartDataUrl);
  const areaH = Math.round(H / 2);
  const s = Math.min(W / img.width, areaH / img.height);
  const dw = Math.round(img.width * s);
  const dh = Math.round(img.height * s);
  ctx.drawImage(img, Math.round((W - dw) / 2), 0, dw, dh);

  // ── Lower half: observation notes box ──
  const ink = '#1F2937';
  const soft = '#6B7280';
  const line = '#9CA3AF';
  const pad = 40;
  const top = dh + 46;
  const left = pad;
  const right = W - pad;
  const bottom = H - pad;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(left, top, right - left, bottom - top);

  // header
  const headH = 104;
  ctx.fillStyle = '#F3F4F6';
  ctx.fillRect(left + 2, top + 2, right - left - 4, headH - 2);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, top + headH);
  ctx.lineTo(right, top + headH);
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.font = `700 50px ${FONT}`;
  ctx.fillText('관측 기록', left + 32, top + headH / 2 + 2);
  if (opts.title) {
    ctx.font = `500 34px ${FONT}`;
    ctx.fillStyle = soft;
    let t = opts.title;
    const maxTitleW = right - left - 420;
    while (t.length > 4 && ctx.measureText(t).width > maxTitleW) t = t.slice(0, -2);
    if (t !== opts.title) t = `${t.trimEnd()}…`;
    ctx.textAlign = 'right';
    ctx.fillText(t, right - 32, top + headH / 2 + 2);
    ctx.textAlign = 'left';
  }

  // field rows: 날짜 / 시간 / 장소, 장비 / 시상 / 투명도
  const rowH = 108;
  const fieldsTop = top + headH;
  const colW = (right - left) / 3;
  const drawField = (row: number, col: number, label: string, scale?: boolean) => {
    const x = left + col * colW;
    const y = fieldsTop + row * rowH;
    ctx.font = `600 32px ${FONT}`;
    ctx.fillStyle = soft;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 28, y + rowH / 2);
    const labelW = ctx.measureText(label).width;
    if (scale) {
      // 1 2 3 4 5 check boxes
      const bx0 = x + 28 + labelW + 26;
      const box = 38;
      const gap = Math.min(30, (colW - (bx0 - x) - 5 * box - 24) / 4);
      ctx.font = `500 26px ${FONT}`;
      for (let i = 0; i < 5; i++) {
        const bx = bx0 + i * (box + gap);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, y + (rowH - box) / 2, box, box);
        ctx.fillStyle = soft;
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), bx + box / 2, y + rowH / 2 + 1);
        ctx.textAlign = 'left';
      }
    } else {
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 28 + labelW + 20, y + rowH / 2 + 24);
      ctx.lineTo(x + colW - 28, y + rowH / 2 + 24);
      ctx.stroke();
    }
  };
  drawField(0, 0, '날짜');
  drawField(0, 1, '시간');
  drawField(0, 2, '장소');
  drawField(1, 0, '장비');
  drawField(1, 1, '시상', true);
  drawField(1, 2, '투명도', true);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, fieldsTop + rowH * 2);
  ctx.lineTo(right, fieldsTop + rowH * 2);
  ctx.stroke();

  // description lines (+ optional typed notes)
  const descTop = fieldsTop + rowH * 2;
  ctx.font = `600 32px ${FONT}`;
  ctx.fillStyle = soft;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('설명 · 관측 내용', left + 28, descTop + 58);
  const lineGap = 92;
  const firstLine = descTop + 58 + lineGap;
  const textLeft = left + 34;
  const textW = right - left - 68;
  ctx.font = `500 40px ${FONT}`;
  const typed = opts.notes?.trim() ? wrapLines(ctx, opts.notes.trim(), textW) : [];
  let li = 0;
  for (let y = firstLine; y < bottom - 28; y += lineGap, li++) {
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + 28, y);
    ctx.lineTo(right - 28, y);
    ctx.stroke();
    if (li < typed.length && typed[li]) {
      ctx.fillStyle = ink;
      ctx.fillText(typed[li], textLeft, y - 14);
    }
  }

  return canvas.toDataURL('image/png');
}
