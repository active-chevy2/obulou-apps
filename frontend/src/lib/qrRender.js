import QRCode from "qrcode";

const PINK = "#ec4899";
const QUIET_ZONE = 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const NATIONAL_BAR_TEXT = "MALAYSIA NATIONAL QR";
const LABEL_FONT_SIZE = 44;
const LABEL_MIN_FONT = 32;
const LABEL_CHAR_RATIO = 0.5;

const makeCanvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

export function buildMatrix(payload) {
  const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const dark = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) dark[r * n + c] = qr.modules.get(r, c) ? 1 : 0;
  return { n, dark };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawQr(ctx, matrix, x, y, size, style) {
  const cell = size / (matrix.n + QUIET_ZONE * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = PINK;
  for (let row = 0; row < matrix.n; row++) {
    for (let col = 0; col < matrix.n; col++) {
      if (!matrix.dark[row * matrix.n + col]) continue;
      const cx = x + (col + QUIET_ZONE) * cell;
      const cy = y + (row + QUIET_ZONE) * cell;
      if (style === "rounded") {
        roundRect(ctx, cx, cy, cell, cell, cell * 0.4);
        ctx.fill();
      } else {
        const x1 = Math.round(cx);
        const y1 = Math.round(cy);
        ctx.fillRect(x1, y1, Math.round(cx + cell) - x1, Math.round(cy + cell) - y1);
      }
    }
  }
}

function wrapWords(text, maxChars) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word.length > maxChars ? word.slice(0, maxChars) : word;
  }
  if (current) lines.push(current);
  return lines;
}

function layoutLabel(text, maxWidth) {
  for (let size = LABEL_FONT_SIZE; size >= LABEL_MIN_FONT; size -= 2) {
    const lines = wrapWords(text, Math.max(8, Math.floor(maxWidth / (size * LABEL_CHAR_RATIO))));
    if (lines.length <= 2) return { lines, fontSize: size };
  }
  const lines = wrapWords(text, Math.max(8, Math.floor(maxWidth / (LABEL_MIN_FONT * LABEL_CHAR_RATIO))));
  return { lines: lines.length <= 2 ? lines : [lines[0], lines.slice(1).join(" ")], fontSize: LABEL_MIN_FONT };
}

function placeCardLabels(merchantName, bankName, maxWidth) {
  const merchant = merchantName && merchantName.trim() ? layoutLabel(merchantName, maxWidth) : null;
  const bank = bankName && bankName.trim() ? layoutLabel(bankName, maxWidth) : null;
  if (!merchant && !bank) return { area: 0, lines: [] };
  const single = (l) => !l || (l.lines.length === 1 && l.fontSize === LABEL_FONT_SIZE);
  if (merchant && bank && single(merchant) && single(bank)) {
    return { area: 110, lines: [{ text: merchant.lines[0], y: 22, fontSize: LABEL_FONT_SIZE }, { text: bank.lines[0], y: 78, fontSize: LABEL_FONT_SIZE }] };
  }
  if (merchant && !bank && single(merchant)) return { area: 80, lines: [{ text: merchant.lines[0], y: 40, fontSize: LABEL_FONT_SIZE }] };
  if (!merchant && bank && single(bank)) return { area: 80, lines: [{ text: bank.lines[0], y: 40, fontSize: LABEL_FONT_SIZE }] };
  const placed = [];
  let cursor = 22;
  for (const label of [merchant, bank]) {
    if (!label) continue;
    if (placed.length > 0) cursor += 8;
    const step = Math.round(label.fontSize * 1.2);
    label.lines.forEach((text, i) => placed.push({ text, y: cursor + i * step, fontSize: label.fontSize }));
    cursor += label.lines.length * step;
  }
  return { area: placed[placed.length - 1].y + 32, lines: placed };
}

function renderPlain(matrix, style) {
  const size = 1000;
  const pad = Math.round(size * 0.08);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  drawQr(ctx, matrix, pad, pad, size - pad * 2, style);
  return canvas;
}

function renderDuitnow(matrix, opts) {
  const tall = opts.ratio === "3:4";
  const W = tall ? 900 : 1000;
  const H = tall ? 1200 : 1000;
  const PAD_X = 36, PAD_Y = 24, BORDER = 20, BAR = 100, RADIUS = 16;
  const contentW = W - PAD_X * 2;
  const contentH = H - PAD_Y * 2;
  const frame = Math.min(contentW, contentH);
  const frameX = PAD_X + (contentW - frame) / 2;
  const frameY = PAD_Y + (contentH - frame) / 2;
  const innerW = frame - BORDER * 2;
  const whiteH = frame - BORDER - BAR;
  const labels = opts.merchant || opts.bank ? placeCardLabels(opts.merchant, opts.bank, Math.max(120, innerW - 48)) : { area: 0, lines: [] };
  const qrSize = Math.min(innerW - PAD_Y * 2, whiteH - PAD_Y * 2 - labels.area);
  const qrX = frameX + BORDER + (innerW - qrSize) / 2;
  const qrY = frameY + BORDER + PAD_Y;

  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext("2d");
  if (opts.bg === "white") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = PINK;
  roundRect(ctx, frameX, frameY, frame, frame, RADIUS + BORDER);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, frameX + BORDER, frameY + BORDER, innerW, whiteH, RADIUS);
  ctx.fill();
  drawQr(ctx, matrix, qrX, qrY, qrSize, opts.style);

  const centreX = frameX + BORDER + innerW / 2;
  const top = qrY + qrSize;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#000000";
  for (const line of labels.lines) {
    ctx.font = `600 ${line.fontSize}px ${FONT}`;
    ctx.fillText(line.text, centreX, top + line.y);
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 44px ${FONT}`;
  ctx.fillText(NATIONAL_BAR_TEXT, centreX, frameY + frame - BAR / 2);
  return canvas;
}

/** info = { merchant, bank }; bank is only drawn when settings.showBank is on. */
export function renderItem(payload, info, settings) {
  const matrix = buildMatrix(payload);
  if (settings.layout === "plain") return renderPlain(matrix, settings.style);
  return renderDuitnow(matrix, {
    merchant: info.merchant,
    bank: settings.showBank ? info.bank : null,
    ratio: settings.ratio,
    bg: settings.bg,
    style: settings.style,
  });
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}

/** Vector (SVG) version of the plain QR. */
export function buildQrSvg(payload, style) {
  const { n, dark } = buildMatrix(payload);
  const total = n + QUIET_ZONE * 2;
  const r = style === "rounded" ? 0.4 : 0;
  let rects = "";
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (dark[row * n + col]) rects += `<rect x="${col + QUIET_ZONE}" y="${row + QUIET_ZONE}" width="1" height="1" rx="${r}"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="1024" height="1024" shape-rendering="${r ? "geometricPrecision" : "crispEdges"}"><rect width="${total}" height="${total}" fill="#fff"/><g fill="${PINK}">${rects}</g></svg>`;
}
