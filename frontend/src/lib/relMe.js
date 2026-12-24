export function normaliseInputUrl(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function resolveHref(rawHref, baseUrl) {
  if (!rawHref) return { displayHref: "(no href)", resolvedUrl: null, isHttp: false, protocol: "" };
  try {
    const parsed = new URL(rawHref, baseUrl);
    return {
      displayHref: rawHref,
      resolvedUrl: parsed.href,
      isHttp: parsed.protocol === "http:" || parsed.protocol === "https:",
      protocol: parsed.protocol,
    };
  } catch (_) {
    return { displayHref: rawHref, resolvedUrl: null, isHttp: false, protocol: "" };
  }
}

export function extractRelMe(html, finalUrl) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  let base = finalUrl;
  const baseEl = doc.querySelector("base[href]");
  if (baseEl) {
    try {
      base = new URL((baseEl.getAttribute("href") || "").trim(), finalUrl).href;
    } catch (_) {}
  }
  const seen = new Set();
  const matches = [];
  doc.querySelectorAll("a[rel], link[rel]").forEach((el) => {
    const rawRel = el.getAttribute("rel") || "";
    if (!rawRel.toLowerCase().trim().split(/\s+/).includes("me")) return;
    const resolved = resolveHref((el.getAttribute("href") || "").trim(), base);
    const key = resolved.resolvedUrl || resolved.displayHref;
    const isDuplicate = seen.has(key);
    seen.add(key);
    matches.push({
      tag: el.tagName.toLowerCase(),
      rel: rawRel.trim(),
      text: el.textContent.replace(/\s+/g, " ").trim(),
      title: (el.getAttribute("title") || "").trim(),
      type: (el.getAttribute("type") || "").trim(),
      isDuplicate,
      ...resolved,
    });
  });
  return matches;
}
