const OTP_PREFIX = "otpauth://";
const BASE32_PATTERN = /^[A-Z2-7]+$/;

const safeDecode = (v) => {
  try {
    return decodeURIComponent(v);
  } catch (_) {
    return v;
  }
};

const normaliseDigits = (raw) => {
  const n = parseInt(raw, 10);
  return Number.isInteger(n) && n >= 4 && n <= 10 ? n : 6;
};

const normalisePeriod = (raw) => {
  const n = parseInt(raw, 10);
  return Number.isInteger(n) && n > 0 && n <= 86400 ? n : 30;
};

export function parseOtpauthUri(uri, fallbackName) {
  if (typeof uri !== "string") return null;
  const trimmed = uri.trim();
  if (!trimmed.toLowerCase().startsWith(OTP_PREFIX)) return null;
  const rest = trimmed.slice(OTP_PREFIX.length);
  const q = rest.indexOf("?");
  const pathPart = q >= 0 ? rest.slice(0, q) : rest;
  const queryPart = q >= 0 ? rest.slice(q + 1) : "";
  const segments = pathPart.split("/");
  if (segments[0].toLowerCase() !== "totp") return null;

  const label = safeDecode(segments.slice(1).join("/"));
  const params = new URLSearchParams(queryPart);
  const secret = (params.get("secret") || "").replace(/\s+/g, "").replace(/=+$/, "").toUpperCase();
  if (!secret) return null;

  let labelIssuer = "";
  let accountLabel = label.trim();
  if (label.includes(":")) {
    labelIssuer = label.slice(0, label.indexOf(":")).trim();
    accountLabel = label.slice(label.indexOf(":") + 1).trim();
  }
  const issuer = (params.get("issuer") || labelIssuer).trim();
  const cleanFallback = typeof fallbackName === "string" ? fallbackName.trim() : "";
  return {
    name: cleanFallback || issuer || accountLabel || "Unnamed",
    issuer,
    account: accountLabel,
    secret,
    algorithm: (params.get("algorithm") || "SHA1").trim().toUpperCase(),
    digits: normaliseDigits(params.get("digits")),
    period: normalisePeriod(params.get("period")),
  };
}

export function parseTotpField(value, name) {
  if (typeof value !== "string" || !value.trim()) return null;
  if (value.trim().toLowerCase().startsWith(OTP_PREFIX)) return parseOtpauthUri(value, name);
  const compact = value.replace(/[\s-]+/g, "").replace(/=+$/, "").toUpperCase();
  if (compact.length >= 8 && BASE32_PATTERN.test(compact)) {
    return { name: (typeof name === "string" && name.trim()) || "Unnamed", issuer: "", account: "", secret: compact, algorithm: "SHA1", digits: 6, period: 30 };
  }
  return null;
}

export function parseCsvText(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function accountsFromCsv(text) {
  const rows = parseCsvText(text.replace(/^\uFEFF/, ""));
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const hasHeader = header.includes("login_totp") || header.includes("totp") || header.includes("name");
  const nameIdx = header.indexOf("name");
  const totpIdx = header.indexOf("login_totp") >= 0 ? header.indexOf("login_totp") : header.indexOf("totp");
  const out = [];
  for (const row of hasHeader ? rows.slice(1) : rows) {
    const name = nameIdx >= 0 && row[nameIdx] ? row[nameIdx] : "";
    let account = totpIdx >= 0 ? parseTotpField(row[totpIdx], name) : null;
    if (!account) {
      const cell = row.find((c) => c.trim().toLowerCase().startsWith(OTP_PREFIX));
      if (cell) account = parseOtpauthUri(cell, name);
    }
    if (account) out.push(account);
  }
  return out;
}

export function accountsFromJson(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (_) {
    throw new Error("Invalid JSON format.");
  }
  if (data && (data.encrypted === true || data.passwordProtected === true)) {
    throw new Error("This is an encrypted export. Encrypted files are not supported yet. Export as unencrypted JSON.");
  }
  const items = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : [];
  const out = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const raw = (item.login && item.login.totp) || item.totp;
    if (!raw) continue;
    const account = parseTotpField(raw, item.name);
    if (account) out.push(account);
  }
  return out;
}

export function parseExportFile(fileName, text) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".json")) return accountsFromJson(text);
  if (lower.endsWith(".csv")) return accountsFromCsv(text);
  throw new Error(`Unsupported file type: ${fileName}`);
}
