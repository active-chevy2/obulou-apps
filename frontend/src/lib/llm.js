const PROVIDERS = [
  ["OpenAI", /^(openai\/)?(gpt-|o1($|-)|o3($|-)|o4($|-)|chatgpt-|dall-e|whisper|tts-|text-embedding|davinci|babbage|codex)/i, "#10a37f"],
  ["Anthropic", /^(anthropic\/)?claude/i, "#d97757"],
  ["Google", /^(google\/)?(gemini|gemma|imagen|veo|palm|learnlm)/i, "#4285f4"],
  ["Meta", /^(meta-llama\/|meta\/)?(llama|codellama)/i, "#0668e1"],
  ["DeepSeek", /^(deepseek\/)?deepseek/i, "#4d6bfe"],
  ["Qwen", /^(qwen\/|alibaba\/)?(qwen|qwq)/i, "#7c3aed"],
  ["Mistral", /^(mistralai\/|mistral\/)?(mistral|mixtral|codestral|pixtral|ministral|devstral|magistral)/i, "#f59e0b"],
  ["xAI", /^(x-ai\/|xai\/)?grok/i, "#64748b"],
  ["Cohere", /^(cohere\/)?(command|cohere|c4ai|embed-)/i, "#39594d"],
  ["Microsoft", /^(microsoft\/)?(phi-|wizardlm)/i, "#00a4ef"],
];

export function guessProvider(id) {
  const s = String(id || "");
  for (const [name, re, color] of PROVIDERS) if (re.test(s)) return { provider: name, color };
  return { provider: "Other", color: "#94a3b8" };
}

export const PRESETS = [
  ["OpenAI", "https://api.openai.com/v1"],
  ["OpenRouter", "https://openrouter.ai/api/v1"],
  ["Groq", "https://api.groq.com/openai/v1"],
  ["Google AI Studio", "https://generativelanguage.googleapis.com/v1beta/openai"],
  ["DeepSeek", "https://api.deepseek.com"],
  ["Mistral", "https://api.mistral.ai/v1"],
  ["Together AI", "https://api.together.xyz/v1"],
  ["Ollama", "http://localhost:11434/v1"],
  ["LM Studio", "http://localhost:1234/v1"],
];

function isLocalHost(url) {
  const hostPort = url.split("/")[0].toLowerCase();
  const host = hostPort.startsWith("[") ? hostPort.slice(0, hostPort.indexOf("]") + 1) : hostPort.split(":")[0];
  return ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(host) || host.endsWith(".local");
}

export function normalizeBase(raw, autoV1 = true) {
  let url = String(raw || "").trim().replace(/\/+$/, "");
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = (isLocalHost(url) ? "http://" : "https://") + url;
  if (autoV1 && !/\/v\d+(alpha|beta)?$/i.test(url) && !/\/openai$/i.test(url)) url += "/v1";
  return url;
}

export function formatCreated(raw) {
  if (raw === null || raw === undefined || raw === "") return "—";
  const num = Number(raw);
  if (Number.isFinite(num)) {
    if (num <= 0) return "—";
    const d = new Date((num > 1e11 ? Math.floor(num / 1000) : num) * 1000);
    const y = d.getUTCFullYear();
    return !Number.isNaN(d.getTime()) && y >= 2000 && y <= 2100 ? d.toISOString().slice(0, 10) : "—";
  }
  const parsed = new Date(String(raw));
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toISOString().slice(0, 10);
}

export function mapModels(rawList) {
  return rawList.map((m) => {
    const obj = typeof m === "object" && m !== null;
    const id = typeof m === "string" ? m : String(m.id || m.name || "");
    const { provider, color } = guessProvider(id);
    const createdNum = obj && Number.isFinite(Number(m.created)) ? Number(m.created) : 0;
    return {
      id,
      provider,
      color,
      owner: obj ? String(m.owned_by || m.owner || "—") : "—",
      created: obj ? formatCreated(m.created) : "—",
      createdSort: createdNum > 1e11 ? Math.floor(createdNum / 1000) : createdNum,
    };
  });
}

export function sortModels(list, mode) {
  return [...list].sort((a, b) => {
    switch (mode) {
      case "id-desc": return b.id.localeCompare(a.id);
      case "created-desc": return b.createdSort - a.createdSort || a.id.localeCompare(b.id);
      case "provider-asc": return a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id);
      default: return a.id.localeCompare(b.id);
    }
  });
}

export function categoriesOf(models) {
  return Array.from(new Set(models.map((m) => m.provider))).sort((a, b) => (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b)));
}

/** scope: all-grouped | all-flat | filtered | cat:<name> */
export function buildExportData({ scope, models, filtered, sortMode, filterNote }) {
  if (scope === "all-flat") {
    const list = sortModels(models, sortMode);
    return { slug: "all-models", scopeLabel: "All Models (Single List)", grouped: false, models: list, groups: [{ category: "All Models", models: list }] };
  }
  if (scope === "filtered") {
    return { slug: "filtered-models", scopeLabel: `Filtered Models${filterNote ? ` (${filterNote})` : ""}`, grouped: false, models: filtered, groups: [{ category: "Filtered Models", models: filtered }] };
  }
  if (scope.startsWith("cat:")) {
    const category = scope.slice(4);
    const list = sortModels(models.filter((m) => m.provider === category), sortMode);
    const slug = category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "category";
    return { slug: `category-${slug}`, scopeLabel: `Category: ${category}`, grouped: false, models: list, groups: [{ category, models: list }] };
  }
  const groups = categoriesOf(models).map((category) => ({ category, models: sortModels(models.filter((m) => m.provider === category), sortMode) }));
  return { slug: "all-models-by-category", scopeLabel: "All Models (Grouped by Category)", grouped: true, models: groups.flatMap((g) => g.models), groups };
}

const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const mdCell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

export function buildExport(format, data, endpoint) {
  const now = new Date().toISOString();
  const mapped = (m) => ({ id: m.id, category: m.provider, owner: m.owner, created: m.created });
  if (format === "json") {
    const base = { endpoint, scope: data.scopeLabel, exportedAt: now, totalModels: data.models.length };
    const body = data.grouped
      ? { ...base, categories: Object.fromEntries(data.groups.map((g) => [g.category, g.models.map(mapped)])) }
      : { ...base, models: data.models.map(mapped) };
    return { content: JSON.stringify(body, null, 2) + "\n", mime: "application/json;charset=utf-8", ext: "json" };
  }
  if (format === "csv") {
    const rows = [["model_id", "category", "owner", "created"], ...data.models.map((m) => [m.id, m.provider, m.owner, m.created])];
    return { content: "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n", mime: "text/csv;charset=utf-8", ext: "csv" };
  }
  if (format === "txt") {
    const lines = [`Endpoint: ${endpoint}`, `Scope: ${data.scopeLabel}`, `Total Models: ${data.models.length}`, `Generated: ${now}`, ""];
    if (data.grouped) {
      for (const g of data.groups) {
        if (!g.models.length) continue;
        lines.push(`[${g.category}] (${g.models.length})`, ...g.models.map((m) => m.id), "");
      }
    } else lines.push(...data.models.map((m) => m.id), "");
    return { content: lines.join("\n"), mime: "text/plain;charset=utf-8", ext: "txt" };
  }
  const lines = ["# API Models Directory", "", `- **Endpoint:** \`${endpoint}\``, `- **Scope:** ${data.scopeLabel}`, `- **Total Models:** ${data.models.length}`, `- **Generated:** ${now}`, ""];
  for (const g of data.groups) {
    if (!g.models.length) continue;
    if (data.grouped) {
      lines.push(`## ${g.category} (${g.models.length})`, "", "| # | Model ID | Owner | Created |", "| --- | --- | --- | --- |");
      g.models.forEach((m, i) => lines.push(`| ${i + 1} | \`${mdCell(m.id)}\` | ${mdCell(m.owner)} | ${mdCell(m.created)} |`));
    } else {
      lines.push("| # | Model ID | Category | Owner | Created |", "| --- | --- | --- | --- | --- |");
      g.models.forEach((m, i) => lines.push(`| ${i + 1} | \`${mdCell(m.id)}\` | ${mdCell(m.provider)} | ${mdCell(m.owner)} | ${mdCell(m.created)} |`));
    }
    lines.push("");
  }
  return { content: lines.join("\n"), mime: "text/markdown;charset=utf-8", ext: "md" };
}
