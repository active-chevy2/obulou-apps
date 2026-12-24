export const TINY_THRESHOLD_BYTES = 1024;

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp", "avif", "tif", "tiff", "apng"]);

const MIME_TO_EXT = {
  "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/pjpeg": "jpg", "image/webp": "webp",
  "image/gif": "gif", "image/svg+xml": "svg", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico",
  "image/bmp": "bmp", "image/x-ms-bmp": "bmp", "image/avif": "avif", "image/tiff": "tiff", "image/apng": "apng",
};

function bytesToLatin1(bytes) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 0x8000) chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
  return chunks.join("");
}

function latin1ToBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

export function decodeBase64ToBytes(b64) {
  let cleaned = b64.replace(/[\r\n\s]/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
  if (!cleaned) return new Uint8Array(0);
  const rem = cleaned.length % 4;
  if (rem === 2) cleaned += "==";
  else if (rem === 3) cleaned += "=";
  else if (rem === 1) cleaned = cleaned.slice(0, -1);
  try {
    return latin1ToBytes(atob(cleaned));
  } catch (_) {
    const bytes = [];
    for (let i = 0; i < cleaned.length; i += 4) {
      try {
        const bin = atob(cleaned.slice(i, i + 4));
        for (let j = 0; j < bin.length; j++) bytes.push(bin.charCodeAt(j));
      } catch (__) {}
    }
    return new Uint8Array(bytes);
  }
}

function decodeQuotedPrintableToBytes(qp) {
  const s = qp.replace(/=[ \t]*\r?\n/g, "");
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && i + 2 < s.length && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(s.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(bytes);
}

function decodeRfc2047(text) {
  if (!text || text.indexOf("=?") === -1) return text;
  return text.replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, charset, enc, payload) => {
    try {
      const bytes = enc.toUpperCase() === "B" ? decodeBase64ToBytes(payload) : decodeQuotedPrintableToBytes(payload.replace(/_/g, " "));
      return new TextDecoder(charset.trim(), { fatal: false }).decode(bytes);
    } catch (_) {
      return payload;
    }
  });
}

export function sniffImageFormat(b) {
  if (!b || b.length < 4) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", mime: "image/png", badge: "PNG" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg", badge: "JPG" };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return { ext: "gif", mime: "image/gif", badge: "GIF" };
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return { ext: "webp", mime: "image/webp", badge: "WEBP" };
  if (b[0] === 0x00 && b[1] === 0x00 && (b[2] === 0x01 || b[2] === 0x02) && b[3] === 0x00) return { ext: "ico", mime: "image/x-icon", badge: "ICO" };
  if (b[0] === 0x42 && b[1] === 0x4d) return { ext: "bmp", mime: "image/bmp", badge: "BMP" };
  if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 && b[8] === 0x61 && b[9] === 0x76 && b[10] === 0x69 && b[11] === 0x66)
    return { ext: "avif", mime: "image/avif", badge: "AVIF" };
  const head = bytesToLatin1(b.subarray(0, Math.min(b.length, 512))).trimStart();
  if (/^(\xef\xbb\xbf)?(<svg[\s>]|<\?xml[^>]*>[\s\S]*?<svg[\s>])/i.test(head)) return { ext: "svg", mime: "image/svg+xml", badge: "SVG" };
  return null;
}

function parseMimeHeaders(block) {
  const headers = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    if (!(key in headers)) headers[key] = line.slice(i + 1).trim();
  }
  return headers;
}

function headerParam(value, name) {
  if (!value) return null;
  const ext = value.match(new RegExp(`(?:^|;)\\s*${name}\\*\\s*=\\s*([^;]+)`, "i"));
  if (ext) {
    const raw = ext[1].trim().replace(/^["']|["']$/g, "");
    const parts = raw.split("''");
    const encoded = parts.length === 2 ? parts[1] : raw;
    try {
      return decodeURIComponent(encoded);
    } catch (_) {
      return encoded;
    }
  }
  const std = value.match(new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^;\\s]+))`, "i"));
  if (std) return decodeRfc2047((std[1] ?? std[2] ?? std[3] ?? "").trim());
  return null;
}

function deriveFilename(headers, fallbackBase, ext) {
  let candidate = headerParam(headers["content-disposition"], "filename") || headerParam(headers["content-type"], "name");
  if (!candidate && headers["content-location"]) {
    const loc = decodeRfc2047(headers["content-location"].trim().replace(/^<|>$/g, ""));
    const segs = loc.split(/[?#]/)[0].split("/").filter(Boolean);
    if (segs.length) {
      try {
        candidate = decodeURIComponent(segs[segs.length - 1]);
      } catch (_) {
        candidate = segs[segs.length - 1];
      }
    }
  }
  if (!candidate && headers["content-id"]) {
    const local = headers["content-id"].trim().replace(/^<|>$/g, "").split("@")[0];
    if (local && local.length <= 64) candidate = local;
  }
  if (candidate) candidate = candidate.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/^\.+/, "").trim();
  if (!candidate || candidate === "." || candidate === "..") candidate = `${fallbackBase}.${ext}`;
  const dot = candidate.lastIndexOf(".");
  if (dot > 0) {
    if (!IMAGE_EXTENSIONS.has(candidate.slice(dot + 1).toLowerCase())) candidate = `${candidate}.${ext}`;
  } else candidate = `${candidate}.${ext}`;
  return candidate;
}

function splitMultipartRanges(body, boundary) {
  const ranges = [];
  const marker = "--" + boundary;
  let first = -1;
  if (body.startsWith(marker)) first = 0;
  else {
    const crlf = body.indexOf("\r\n" + marker);
    const lf = body.indexOf("\n" + marker);
    if (crlf !== -1 && (lf === -1 || crlf <= lf)) first = crlf + 2;
    else if (lf !== -1) first = lf + 1;
  }
  if (first === -1) return ranges;
  const lineEnd = body.indexOf("\n", first);
  if (lineEnd === -1) return ranges;
  let pos = lineEnd + 1;
  while (pos < body.length) {
    const next = body.indexOf("\n" + marker, pos);
    if (next === -1) {
      if (pos < body.length) ranges.push({ start: pos, end: body.length });
      break;
    }
    let end = next;
    if (end > pos && body[end - 1] === "\r") end -= 1;
    if (end > pos) ranges.push({ start: pos, end });
    const after = next + 1 + marker.length;
    if (body.startsWith("--", after)) break;
    const nl = body.indexOf("\n", after);
    if (nl === -1) break;
    pos = nl + 1;
  }
  return ranges;
}

function extractInlineDataUris(text, base, startCounter) {
  const results = [];
  const re = /data:image\/([a-zA-Z0-9.+-]+)((?:;[a-zA-Z0-9._=-]+)*),([A-Za-z0-9+/=_%.,!~*'()-]+)/gi;
  let m;
  let counter = startCounter;
  while ((m = re.exec(text)) !== null) {
    const subtype = m[1].toLowerCase();
    const params = (m[2] || "").toLowerCase();
    const payload = m[3];
    if (!payload || payload.length < 8) continue;
    let bytes;
    if (params.includes(";base64")) bytes = decodeBase64ToBytes(payload);
    else {
      try {
        bytes = new TextEncoder().encode(decodeURIComponent(payload));
      } catch (_) {
        bytes = new TextEncoder().encode(payload);
      }
    }
    if (!bytes || bytes.length === 0) continue;
    const declared = `image/${subtype}`;
    const sniffed = sniffImageFormat(bytes);
    const ext = sniffed ? sniffed.ext : MIME_TO_EXT[declared] || subtype.replace(/[^a-z0-9]/g, "") || "png";
    results.push({
      bytes,
      mime: sniffed ? sniffed.mime : declared,
      ext,
      badge: sniffed ? sniffed.badge : ext.toUpperCase(),
      filename: `${base}-inline-${String(counter++).padStart(2, "0")}.${ext}`,
      sourceType: "inline",
      contentLocation: "Inline HTML/CSS data: URI",
    });
  }
  return results;
}

function parseMimeEntity(rawBytes, base, counters) {
  const extracted = [];
  const raw = bytesToLatin1(rawBytes);
  let sep = raw.indexOf("\r\n\r\n");
  let sepLen = 4;
  const lfSep = raw.indexOf("\n\n");
  if (lfSep !== -1 && (sep === -1 || lfSep < sep)) {
    sep = lfSep;
    sepLen = 2;
  }
  if (sep === -1) return extracted;

  const bodyStart = sep + sepLen;
  const headers = parseMimeHeaders(raw.slice(0, sep));
  const contentType = headers["content-type"] || "";
  const mimeType = contentType.split(";")[0].trim().toLowerCase();
  const transfer = (headers["content-transfer-encoding"] || "7bit").trim().toLowerCase();

  let boundary = headerParam(contentType, "boundary");
  if (!boundary && (mimeType.startsWith("multipart/") || !mimeType)) {
    const m = raw.slice(bodyStart, bodyStart + 4096).match(/(?:^|\r?\n)--([^\r\n]{4,120})\r?\nContent-/i);
    if (m) boundary = m[1];
  }

  if (boundary) {
    const body = raw.slice(bodyStart);
    for (const r of splitMultipartRanges(body, boundary)) {
      extracted.push(...parseMimeEntity(rawBytes.subarray(bodyStart + r.start, bodyStart + r.end), base, counters));
    }
    return extracted;
  }

  const bodyBytes = rawBytes.subarray(bodyStart);
  const bodyRaw = raw.slice(bodyStart);
  const decodePayload = () =>
    transfer === "base64" ? decodeBase64ToBytes(bodyRaw) : transfer === "quoted-printable" ? decodeQuotedPrintableToBytes(bodyRaw) : new Uint8Array(bodyBytes);

  if (mimeType === "text/html" || mimeType === "application/xhtml+xml" || mimeType === "text/css") {
    const decoded = decodePayload();
    const charset = headerParam(contentType, "charset") || "utf-8";
    let text;
    try {
      text = new TextDecoder(charset, { fatal: false }).decode(decoded);
    } catch (_) {
      text = new TextDecoder("utf-8", { fatal: false }).decode(decoded);
    }
    const inline = extractInlineDataUris(text, base, counters.inline);
    counters.inline += inline.length;
    return inline;
  }

  const isImage = mimeType.startsWith("image/");
  const guessName = headerParam(headers["content-disposition"], "filename") || headerParam(headers["content-type"], "name") || (headers["content-location"] || "").split(/[?#]/)[0];
  const guessExt = guessName.includes(".") ? guessName.split(".").pop().toLowerCase() : "";
  const isOctetImage = (mimeType === "application/octet-stream" || mimeType === "binary/octet-stream" || !mimeType) && IMAGE_EXTENSIONS.has(guessExt);

  if (isImage || isOctetImage) {
    const decoded = decodePayload();
    if (!decoded || decoded.length === 0) return extracted;
    const sniffed = sniffImageFormat(decoded);
    const ext = sniffed ? sniffed.ext : MIME_TO_EXT[mimeType] || (IMAGE_EXTENSIONS.has(guessExt) ? guessExt : "png");
    const mime = sniffed ? sniffed.mime : isImage ? mimeType : `image/${ext === "jpg" ? "jpeg" : ext}`;
    const idx = String(counters.mime++).padStart(2, "0");
    extracted.push({
      bytes: decoded,
      mime,
      ext,
      badge: sniffed ? sniffed.badge : ext.toUpperCase(),
      filename: deriveFilename(headers, `${base}-img-${idx}`, ext),
      sourceType: "mime",
      contentLocation: headers["content-location"] || headers["content-id"] || "MIME attachment",
    });
  }
  return extracted;
}

/** Returns the list of images found in an .mht/.mhtml file. */
export function extractImagesFromMhtml(bytes, archiveName) {
  const base = archiveName.replace(/\.[^.]+$/, "") || "archive";
  return parseMimeEntity(bytes, base, { mime: 1, inline: 1 });
}
