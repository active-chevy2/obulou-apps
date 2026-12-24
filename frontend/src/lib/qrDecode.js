import jsQR from "jsqr";

const BASE_SCALES = [1, 0.5, 0.2, 2, 3, 4];
const FILTERS = ["grayscale(1)", "contrast(1.3)", "contrast(1.5) brightness(0.95)"];
const THRESHOLDS = [100, 128, 150];
const MAX_SIDE = 3000;

const pause = () => new Promise((r) => setTimeout(r, 0));

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

const fits = (w, h) => w >= 16 && h >= 16 && w <= MAX_SIDE && h <= MAX_SIDE;

function readQr(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const found = jsQR(image.data, canvas.width, canvas.height, { inversionAttempts: "attemptBoth" });
  return found && found.data ? found.data : null;
}

function drawScaled(source, w, h, filter) {
  const out = makeCanvas(w, h);
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (filter) ctx.filter = filter;
  ctx.drawImage(source, 0, 0, w, h);
  ctx.filter = "none";
  return out;
}

function centerSquare(source) {
  const size = Math.min(source.width, source.height);
  const out = makeCanvas(size, size);
  out.getContext("2d").drawImage(source, Math.floor((source.width - size) / 2), Math.floor((source.height - size) / 2), size, size, 0, 0, size, size);
  return out;
}

function mapPixels(source, fn) {
  const out = drawScaled(source, source.width, source.height, null);
  const ctx = out.getContext("2d", { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, out.width, out.height);
  fn(image.data);
  ctx.putImageData(image, 0, 0);
  return out;
}

const luma = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

function stretchContrast(source) {
  return mapPixels(source, (d) => {
    let min = 255;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = luma(d, i);
      if (l < min) min = l;
      if (l > max) max = l;
    }
    const range = max - min || 1;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.round(((luma(d, i) - min) / range) * 255);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  });
}

function binarize(source, threshold) {
  return mapPixels(source, (d) => {
    for (let i = 0; i < d.length; i += 4) {
      const v = luma(d, i) >= threshold ? 255 : 0;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  });
}

function buildScales(ratio) {
  const extra = [];
  if (ratio < 0.9) extra.push(0.75, 1.33, 1.5);
  if (ratio > 1.1) extra.push(0.75, 1.33);
  return [...new Set([...BASE_SCALES, ...extra])];
}

/** Returns the decoded text, or null if no QR code was found. */
export async function decodeCanvas(canvas) {
  const ratio = canvas.width / canvas.height;
  const scales = buildScales(ratio);

  async function attempt(source, scale, filter) {
    const w = Math.round(source.width * scale);
    const h = Math.round(source.height * scale);
    if (!fits(w, h)) return null;
    const result = readQr(drawScaled(source, w, h, filter));
    await pause();
    return result;
  }

  const sources = ratio > 0.8 && ratio < 1.2 ? [canvas] : [centerSquare(canvas), canvas];
  for (const source of sources) {
    for (const scale of scales) {
      const found = await attempt(source, scale, null);
      if (found) return found;
    }
    for (const filter of FILTERS) {
      for (const scale of scales) {
        const found = await attempt(source, scale, filter);
        if (found) return found;
      }
    }
    for (const scale of scales) {
      const found = await attempt(source, scale, "blur(0.5px)");
      if (found) return found;
    }
  }

  for (const scale of scales) {
    const w = Math.round(canvas.width * scale);
    const h = Math.round(canvas.height * scale);
    if (!fits(w, h)) continue;
    const found = readQr(stretchContrast(drawScaled(canvas, w, h, null)));
    await pause();
    if (found) return found;
  }

  for (const scale of [1, 2, 3]) {
    const w = Math.round(canvas.width * scale);
    const h = Math.round(canvas.height * scale);
    if (!fits(w, h)) continue;
    const stretched = stretchContrast(drawScaled(canvas, w, h, null));
    for (const threshold of THRESHOLDS) {
      const found = readQr(binarize(stretched, threshold));
      await pause();
      if (found) return found;
    }
  }
  return null;
}
