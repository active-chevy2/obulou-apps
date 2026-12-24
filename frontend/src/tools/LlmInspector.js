import React, { useMemo, useState } from "react";
import {
  Alert, Box, Button, Card, Checkbox, Chip, FormControl, FormControlLabel, IconButton, InputAdornment, InputLabel, LinearProgress, ListSubheader, Menu,
  MenuItem, Select, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography, alpha,
} from "@mui/material";
import CloudDownloadRounded from "@mui/icons-material/CloudDownloadRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import FileDownloadRounded from "@mui/icons-material/FileDownloadRounded";
import PrintRounded from "@mui/icons-material/PrintRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import { ToolLayout } from "../components/ToolLayout";
import { CopyButton } from "../components/CopyButton";
import { downloadBlob } from "../lib/clipboard";
import { FONT_MONO } from "../theme";
import { PRESETS, buildExport, buildExportData, categoriesOf, mapModels, normalizeBase, sortModels } from "../lib/llm";

const ACCENT = "#22d3ee";
const buttonSx = { bgcolor: "#0891b2", "&:hover": { bgcolor: "#0e7490" }, color: "#fff" };

function PrintDocument({ data, endpoint }) {
  const generated = `${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`;
  return (
    <Box className="print-doc" aria-hidden="true" sx={{ display: "none", "@media print": { display: "block", color: "#111", bgcolor: "#fff", p: 0, fontFamily: "Georgia, serif" } }}>
      <h1 style={{ margin: "0 0 6px" }}>API Models Directory</h1>
      <div style={{ fontSize: 12, marginBottom: 16 }}>
        <div><b>Endpoint:</b> {endpoint}</div>
        <div><b>Scope:</b> {data.scopeLabel}</div>
        <div><b>Total Models:</b> {data.models.length}</div>
        <div><b>Generated:</b> {generated}</div>
      </div>
      {data.groups.filter((g) => g.models.length).map((g) => (
        <section key={g.category} style={{ breakInside: "avoid-page", marginBottom: 18 }}>
          {data.grouped && <h2 style={{ fontSize: 15, margin: "0 0 6px" }}>{g.category} ({g.models.length})</h2>}
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr>{["#", "Model ID", ...(data.grouped ? [] : ["Category"]), "Owner", "Created"].map((h) => <th key={h} style={{ textAlign: "left", borderBottom: "1px solid #333", padding: "3px 6px" }}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {g.models.map((m, i) => (
                <tr key={m.id}>
                  <td style={{ padding: "2px 6px" }}>{i + 1}</td>
                  <td style={{ padding: "2px 6px", fontFamily: "monospace" }}>{m.id}</td>
                  {!data.grouped && <td style={{ padding: "2px 6px" }}>{m.provider}</td>}
                  <td style={{ padding: "2px 6px" }}>{m.owner}</td>
                  <td style={{ padding: "2px 6px" }}>{m.created}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </Box>
  );
}

export default function LlmInspector() {
  const [baseUrl, setBaseUrl] = useState(() => new URLSearchParams(window.location.search).get("url") || "");
  const [autoV1, setAutoV1] = useState(true);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState([]);
  const [endpoint, setEndpoint] = useState("");
  const [status, setStatus] = useState(null);
  const [errorText, setErrorText] = useState("");
  const [curl, setCurl] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [provider, setProvider] = useState("");
  const [sortMode, setSortMode] = useState("id-asc");
  const [scope, setScope] = useState("all-grouped");
  const [exportAnchor, setExportAnchor] = useState(null);
  const [exportMsg, setExportMsg] = useState(null);
  const [testModel, setTestModel] = useState("");
  const [testPrompt, setTestPrompt] = useState("");
  const [testOut, setTestOut] = useState("");
  const [testMeta, setTestMeta] = useState("");
  const [testBusy, setTestBusy] = useState(false);

  const base = normalizeBase(baseUrl, autoV1);
  const categories = useMemo(() => categoriesOf(models), [models]);
  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return sortModels(
      models.filter((m) => (!provider || m.provider === provider) && (!q || m.id.toLowerCase().includes(q) || m.owner.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q))),
      sortMode
    );
  }, [models, filter, provider, sortMode]);

  const authHeaders = (extra = {}) => (apiKey.trim() ? { ...extra, Authorization: `Bearer ${apiKey.trim()}` } : extra);

  const fetchModels = async () => {
    if (!base) {
      setStatus({ type: "error", msg: "Enter a base URL first." });
      return;
    }
    setBusy(true);
    setErrorText("");
    setStatus({ type: "info", msg: "Fetching…" });
    const url = `${base}/models`;
    try {
      const res = await fetch(url, { headers: authHeaders() });
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch (_) { throw new Error(`Response was not valid JSON.\n\nPreview:\n${text.slice(0, 400)}`); }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}\n\n${JSON.stringify(json, null, 2).slice(0, 900)}`);
      const raw = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : Array.isArray(json) ? json : [];
      if (!raw.length) throw new Error(`Endpoint responded OK (HTTP ${res.status}) but returned zero models.\n\nRaw:\n${text.slice(0, 500)}`);
      const mapped = mapModels(raw);
      setModels(mapped);
      setEndpoint(url);
      setFilter("");
      setProvider("");
      setScope("all-grouped");
      setTestModel(mapped[0].id);
      setStatus({ type: "success", msg: `${mapped.length} models loaded` });
    } catch (err) {
      setModels([]);
      const msg = String((err && err.message) || err);
      let hint = "";
      if (/failed to fetch|networkerror|load failed/i.test(msg)) hint = "\n\nHint: Browser request failed. This is usually CORS blocked by the provider, an unreachable local port, or mixed HTTP/HTTPS content. Test with cURL below:";
      else if (/\b(401|403)\b/.test(msg)) hint = "\n\nHint: Authentication failed. Check that your API key is valid and active.";
      else if (/\b404\b/.test(msg)) hint = "\n\nHint: Endpoint not found. Verify whether this provider expects /v1 or a custom subpath.";
      const c = apiKey.trim() ? `curl -sS "${base}/models" -H "Authorization: Bearer YOUR_API_KEY"` : `curl -sS "${base}/models"`;
      setCurl(c);
      setErrorText(`${msg}${hint}\n\ncURL equivalent:\n${c}`);
      setStatus({ type: "error", msg: "Failed. See error details below." });
    } finally {
      setBusy(false);
    }
  };

  const filterNote = [provider && `Category: ${provider}`, filter.trim() && `Query: "${filter.trim()}"`].filter(Boolean).join(", ");
  const exportData = () => buildExportData({ scope, models, filtered, sortMode, filterNote });

  const doExport = (format) => {
    setExportAnchor(null);
    if (!models.length) return setExportMsg({ type: "error", text: "Fetch models first before exporting." });
    const data = exportData();
    if (!data.models.length) return setExportMsg({ type: "error", text: "No models in the selected scope to export." });
    const out = buildExport(format, data, endpoint || `${base}/models`);
    downloadBlob(new Blob([out.content], { type: out.mime }), `${data.slug}-${new Date().toISOString().slice(0, 10)}.${out.ext}`);
    setExportMsg({ type: "success", text: `Exported ${data.slug}.${out.ext}` });
  };

  const doPrint = () => {
    if (!models.length) return setExportMsg({ type: "error", text: "Fetch models first before printing or saving as PDF." });
    if (!exportData().models.length) return setExportMsg({ type: "error", text: "No models in the selected scope to print." });
    setExportMsg({ type: "info", text: "Opening print / Save as PDF dialog…" });
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  const runTest = async () => {
    if (!base || !testModel) return;
    setTestBusy(true);
    setTestOut("Sending chat completion…");
    setTestMeta("");
    const started = performance.now();
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ model: testModel, messages: [{ role: "user", content: testPrompt.trim() || "Reply with only the word: ready" }], max_tokens: 150 }),
      });
      const ms = Math.round(performance.now() - started);
      const raw = await res.text();
      let json;
      try { json = JSON.parse(raw); } catch (_) { throw new Error(`HTTP ${res.status} ${res.statusText} (non-JSON response):\n${raw.slice(0, 500)}`); }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}\n${JSON.stringify(json, null, 2).slice(0, 900)}`);
      const choice = json.choices && json.choices[0];
      const reply = (choice && (choice.message?.content ?? choice.message?.reasoning_content ?? choice.text)) ?? JSON.stringify(json, null, 2);
      const u = json.usage;
      setTestOut(`${reply}${u ? `\n\nTokens: ${u.prompt_tokens ?? "?"} prompt + ${u.completion_tokens ?? "?"} completion = ${u.total_tokens ?? "?"} total` : ""}`);
      setTestMeta(`Responded in ${ms} ms`);
    } catch (err) {
      setTestOut(`Error: ${(err && err.message) || err}\n\nNote: The model may be listed in /models without chat permissions for your key, or CORS may block POST /chat/completions.`);
      setTestMeta("Test failed");
    } finally {
      setTestBusy(false);
    }
  };

  return (
    <ToolLayout toolId="llm-model-inspector" note="Requests go straight from your browser; keys stay in memory">
      <Card sx={{ p: { xs: 2, md: 3 } }} className="no-print">
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <TextField
              label="Base URL"
              placeholder="api.openai.com or http://localhost:11434"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchModels()}
              fullWidth
              helperText={base ? `GET ${base}/models` : " "}
              slotProps={{ htmlInput: { "data-testid": "llm-base-url-input" }, formHelperText: { sx: { fontFamily: FONT_MONO } } }}
            />
            <TextField
              label="API key (optional)"
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchModels()}
              fullWidth
              autoComplete="off"
              helperText="Kept in memory only. Never stored or sent to our server."
              slotProps={{
                htmlInput: { "data-testid": "llm-api-key-input" },
                input: { endAdornment: <InputAdornment position="end"><IconButton onClick={() => setShowKey((s) => !s)} aria-label="Toggle key visibility" data-testid="llm-toggle-key-button">{showKey ? <VisibilityOffRounded /> : <VisibilityRounded />}</IconButton></InputAdornment> },
              }}
            />
          </Stack>
          <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }} data-testid="llm-preset-list">
            {PRESETS.map(([name, url]) => <Chip key={name} label={name} size="small" variant="outlined" onClick={() => setBaseUrl(url)} data-testid={`llm-preset-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} />)}
          </Box>
          <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Button variant="contained" startIcon={<CloudDownloadRounded />} onClick={fetchModels} disabled={busy} data-testid="llm-fetch-models-button" sx={buttonSx}>Fetch models</Button>
            <FormControlLabel control={<Checkbox checked={autoV1} onChange={(e) => setAutoV1(e.target.checked)} />} label="Auto-append /v1" data-testid="llm-auto-v1" />
          </Stack>
        </Stack>
        {busy && <LinearProgress sx={{ mt: 2 }} />}
      </Card>

      {status && <Alert severity={status.type} sx={{ mt: 2 }} className="no-print" data-testid="llm-status">{status.msg}</Alert>}
      {errorText && (
        <Card sx={{ mt: 2, p: 2, borderColor: "error.main" }} className="no-print" data-testid="llm-error-panel">
          <Box component="pre" sx={{ m: 0, whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: "0.78rem", fontFamily: FONT_MONO }}>{errorText}</Box>
          <Box sx={{ mt: 1.5 }}><CopyButton text={curl} label="Copy cURL" data-testid="llm-copy-curl-button" /></Box>
        </Card>
      )}

      {models.length > 0 && (
        <Box className="no-print" data-testid="llm-results">
          <Card sx={{ mt: 3, p: 2 }}>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" } }}>
              <TextField
                size="small"
                placeholder="Filter by ID, owner or category"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                sx={{ flex: 1 }}
                slotProps={{ htmlInput: { "data-testid": "llm-model-search-input" }, input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }}
              />
              <FormControl size="small" sx={{ minWidth: 190 }}>
                <InputLabel id="llm-cat" shrink>Category</InputLabel>
                <Select labelId="llm-cat" label="Category" displayEmpty notched value={provider} onChange={(e) => setProvider(e.target.value)} data-testid="llm-provider-filter">
                  <MenuItem value="">All categories ({models.length})</MenuItem>
                  {categories.map((c) => <MenuItem key={c} value={c}>{c} ({models.filter((m) => m.provider === c).length})</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 170 }}>
                <InputLabel id="llm-sort">Sort</InputLabel>
                <Select labelId="llm-sort" label="Sort" value={sortMode} onChange={(e) => setSortMode(e.target.value)} data-testid="llm-sort-select">
                  <MenuItem value="id-asc">ID A-Z</MenuItem>
                  <MenuItem value="id-desc">ID Z-A</MenuItem>
                  <MenuItem value="created-desc">Newest first</MenuItem>
                  <MenuItem value="provider-asc">Category</MenuItem>
                </Select>
              </FormControl>
              <Typography variant="body2" color="text.secondary" data-testid="llm-count" sx={{ fontFamily: FONT_MONO, whiteSpace: "nowrap" }}>{filtered.length} / {models.length} models</Typography>
            </Stack>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 1.5, flexWrap: "wrap", alignItems: "center" }}>
              <CopyButton getText={() => filtered.map((m) => m.id).join("\n")} label="Copy IDs" data-testid="llm-copy-ids-button" />
              <CopyButton getText={() => JSON.stringify(filtered.map((m) => m.id), null, 2)} label="Copy JSON" data-testid="llm-copy-json-button" />
              <FormControl size="small" sx={{ minWidth: 240 }}>
                <InputLabel id="llm-scope">Export scope</InputLabel>
                <Select labelId="llm-scope" label="Export scope" value={scope} onChange={(e) => setScope(e.target.value)} data-testid="llm-export-scope">
                  <MenuItem value="all-grouped">All models, by category ({models.length})</MenuItem>
                  <MenuItem value="all-flat">All models, single list ({models.length})</MenuItem>
                  <MenuItem value="filtered">Current filtered view</MenuItem>
                  <ListSubheader>Specific category</ListSubheader>
                  {categories.map((c) => <MenuItem key={c} value={`cat:${c}`}>Category: {c}</MenuItem>)}
                </Select>
              </FormControl>
              <Button variant="outlined" size="small" startIcon={<FileDownloadRounded />} onClick={(e) => setExportAnchor(e.currentTarget)} data-testid="llm-export-dropdown-button">Export</Button>
              <Menu anchorEl={exportAnchor} open={Boolean(exportAnchor)} onClose={() => setExportAnchor(null)}>
                {[["md", "Markdown (.md)"], ["csv", "CSV (.csv)"], ["json", "JSON (.json)"], ["txt", "Plain text (.txt)"]].map(([f, l]) => <MenuItem key={f} onClick={() => doExport(f)} data-testid={`llm-export-${f}`}>{l}</MenuItem>)}
              </Menu>
              <Button variant="outlined" size="small" startIcon={<PrintRounded />} onClick={doPrint} data-testid="llm-print-button">Print / PDF</Button>
            </Stack>
            {exportMsg && <Alert severity={exportMsg.type} sx={{ mt: 1.5 }} onClose={() => setExportMsg(null)} data-testid="llm-export-status">{exportMsg.text}</Alert>}
          </Card>

          <Card sx={{ mt: 2 }}>
            <TableContainer sx={{ maxHeight: 520 }}>
              <Table size="small" stickyHeader data-testid="llm-models-table">
                <TableHead>
                  <TableRow>{["Model ID", "Category", "Owner", "Created", ""].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}</TableRow>
                </TableHead>
                <TableBody>
                  {filtered.map((m, i) => (
                    <TableRow key={m.id} hover data-testid={`llm-model-row-${i}`}>
                      <TableCell sx={{ fontFamily: FONT_MONO, fontSize: "0.8rem", wordBreak: "break-all" }}>{m.id}</TableCell>
                      <TableCell><Chip size="small" label={m.provider} sx={{ bgcolor: alpha(m.color, 0.18), color: "text.primary", border: `1px solid ${alpha(m.color, 0.5)}` }} /></TableCell>
                      <TableCell>{m.owner}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{m.created}</TableCell>
                      <TableCell align="right"><CopyButton text={m.id} variant="text" /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {filtered.length === 0 && <Typography sx={{ p: 3 }} color="text.secondary" data-testid="llm-empty">No models match your filters.</Typography>}
          </Card>

          <Card sx={{ mt: 3, p: 2.5 }} data-testid="llm-tester">
            <Typography variant="h6" sx={{ mb: 1.5 }}>Completion tester</Typography>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
              <FormControl size="small" sx={{ minWidth: 260 }}>
                <InputLabel id="llm-test-model">Model</InputLabel>
                <Select labelId="llm-test-model" label="Model" value={filtered.some((m) => m.id === testModel) ? testModel : ""} onChange={(e) => setTestModel(e.target.value)} data-testid="llm-test-model-select">
                  {filtered.map((m) => <MenuItem key={m.id} value={m.id}>{m.id}</MenuItem>)}
                </Select>
              </FormControl>
              <TextField size="small" fullWidth placeholder="Reply with only the word: ready" value={testPrompt} onChange={(e) => setTestPrompt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && runTest()} slotProps={{ htmlInput: { "data-testid": "llm-test-prompt-input" } }} />
              <Button variant="contained" startIcon={<SendRounded />} onClick={runTest} disabled={testBusy || !testModel} data-testid="llm-test-prompt-button" sx={{ ...buttonSx, whiteSpace: "nowrap" }}>Send test</Button>
            </Stack>
            {testOut && (
              <Box sx={{ mt: 2 }}>
                <Box component="pre" data-testid="llm-test-output" sx={{ m: 0, p: 1.5, borderRadius: 1, bgcolor: "action.hover", whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: "0.8rem", fontFamily: FONT_MONO }}>{testOut}</Box>
                {testMeta && <Typography variant="caption" color="text.secondary" data-testid="llm-test-meta">{testMeta}</Typography>}
              </Box>
            )}
          </Card>
        </Box>
      )}
      {models.length > 0 && <PrintDocument data={exportData()} endpoint={endpoint} />}
    </ToolLayout>
  );
}
