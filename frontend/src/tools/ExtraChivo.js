import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert, Box, Button, Card, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel, IconButton,
  InputLabel, MenuItem, Select, Stack, Switch, TextField, Tooltip, Typography,
} from "@mui/material";
import FolderZipRounded from "@mui/icons-material/FolderZipRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import ScienceRounded from "@mui/icons-material/ScienceRounded";
import DeleteSweepRounded from "@mui/icons-material/DeleteSweepRounded";
import ZoomInRounded from "@mui/icons-material/ZoomInRounded";
import { ToolLayout } from "../components/ToolLayout";
import { Dropzone } from "../components/Dropzone";
import { downloadBlob, formatBytes } from "../lib/clipboard";
import { TINY_THRESHOLD_BYTES, extractImagesFromMhtml } from "../lib/mhtml";
import { buildZipBlob, dedupeEntries } from "../lib/zip";
import { FONT_MONO } from "../theme";

const ACCENT = "#f472b6";
const buttonSx = { bgcolor: "#db2777", "&:hover": { bgcolor: "#be185d" }, color: "#fff" };

const SORTERS = {
  "name-asc": (a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: "base" }),
  "name-desc": (a, b) => b.filename.localeCompare(a.filename, undefined, { numeric: true, sensitivity: "base" }),
  "size-asc": (a, b) => a.size - b.size,
  "size-desc": (a, b) => b.size - a.size,
  "format-asc": (a, b) => a.badge.localeCompare(b.badge) || a.filename.localeCompare(b.filename, undefined, { numeric: true }),
};

function demoCanvas(label, c1, c2, mime) {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 200;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 320, 200);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 320, 200);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.35})`;
    ctx.fillRect(Math.random() * 320, Math.random() * 200, 6 + Math.random() * 24, 6 + Math.random() * 24);
  }
  ctx.fillStyle = "#fff";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText(label, 24, 110);
  return c.toDataURL(mime, 0.9).split(",")[1];
}

function buildDemoFile() {
  const parts = [
    ["demo-one.png", "image/png", demoCanvas("ExtraChivo", "#db2777", "#7c3aed", "image/png")],
    ["demo-two.jpg", "image/jpeg", demoCanvas("Sample 2", "#0891b2", "#059669", "image/jpeg")],
    ["demo-three.png", "image/png", demoCanvas("Sample 3", "#f59e0b", "#ef4444", "image/png")],
  ];
  const B = "----=_ExtraChivoDemoBoundary";
  let out = `From: <Saved by ExtraChivo>\r\nSubject: Demo archive\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${B}"; type="text/html"\r\n\r\n`;
  out += `--${B}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\nContent-Location: https://example.com/\r\n\r\n<html><body><h1>Demo</h1></body></html>\r\n`;
  for (const [name, mime, b64] of parts) {
    out += `--${B}\r\nContent-Type: ${mime}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: https://example.com/img/${name}\r\n\r\n${b64.replace(/(.{76})/g, "$1\r\n")}\r\n`;
  }
  out += `--${B}--\r\n`;
  return new File([out], "demo-archive.mhtml", { type: "multipart/related" });
}

export default function ExtraChivo() {
  const [images, setImages] = useState([]);
  const [archives, setArchives] = useState([]);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [includeInline, setIncludeInline] = useState(true);
  const [skipTiny, setSkipTiny] = useState(true);
  const [sortBy, setSortBy] = useState("default");
  const [format, setFormat] = useState("ALL");
  const [lightboxId, setLightboxId] = useState(null);
  const urls = useRef(new Set());
  const uid = useRef(1);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const processFiles = async (files) => {
    setBusy(true);
    setStatus({ type: "info", title: "Parsing web archives…", detail: `Reading ${files.length} file(s) locally in your browser.` });
    await new Promise((r) => setTimeout(r, 30));
    const warnings = [];
    const newImages = [];
    const newArchives = [];
    for (const file of files) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const archiveId = `arch-${uid.current++}`;
        const parts = extractImagesFromMhtml(bytes, file.name);
        const enriched = parts.map((p) => {
          const url = URL.createObjectURL(new Blob([p.bytes], { type: p.mime }));
          urls.current.add(url);
          return { ...p, id: `img-${uid.current++}`, archiveId, archiveName: file.name, size: p.bytes.length, objectUrl: url, isTiny: p.bytes.length < TINY_THRESHOLD_BYTES, selected: true, width: null, height: null };
        });
        newArchives.push({ id: archiveId, name: file.name, count: enriched.length });
        newImages.push(...enriched);
        if (!enriched.length) warnings.push(`No images found in "${file.name}".`);
      } catch (err) {
        warnings.push(`Failed to parse "${file.name}": ${err.message}`);
      }
    }
    setImages((p) => [...p, ...newImages]);
    setArchives((p) => [...p, ...newArchives]);
    setBusy(false);
    if (newImages.length) {
      const tiny = skipTiny ? newImages.filter((i) => i.isTiny).length : 0;
      setStatus({ type: "success", title: "Extraction complete", detail: [`Extracted ${newImages.length} image(s) from ${newArchives.length} archive(s).`, tiny ? `${tiny} tiny pixel(s) (< 1 KB) hidden by filter.` : "", ...warnings].filter(Boolean).join(" ") });
    } else {
      setStatus({ type: "warning", title: "No images extracted", detail: warnings.join(" ") || "The selected file(s) did not contain recognisable MIME image parts or inline data URIs." });
    }
  };

  const clearAll = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current.clear();
    setImages([]);
    setArchives([]);
    setStatus(null);
    setFormat("ALL");
  };

  const patchImage = (id, patch) => setImages((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const base = useMemo(() => images.filter((i) => (includeInline || i.sourceType !== "inline") && (!skipTiny || !i.isTiny)), [images, includeInline, skipTiny]);
  const formats = useMemo(() => {
    const counts = new Map();
    base.forEach((i) => counts.set(i.badge, (counts.get(i.badge) || 0) + 1));
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [base]);
  const activeFormat = format === "ALL" || formats.some(([f]) => f === format) ? format : "ALL";
  const visible = useMemo(() => {
    const list = base.filter((i) => activeFormat === "ALL" || i.badge === activeFormat);
    return SORTERS[sortBy] ? [...list].sort(SORTERS[sortBy]) : list;
  }, [base, activeFormat, sortBy]);
  const selected = visible.filter((i) => i.selected);
  const selectedBytes = selected.reduce((n, i) => n + i.size, 0);
  const lightbox = images.find((i) => i.id === lightboxId);
  const inlineTotal = images.filter((i) => i.sourceType === "inline").length;
  const tinyTotal = images.filter((i) => i.isTiny).length;

  const setAllVisible = (value) => {
    const ids = new Set(visible.map((i) => i.id));
    setImages((prev) => prev.map((i) => (ids.has(i.id) ? { ...i, selected: value } : i)));
  };

  const downloadZip = () => {
    const zip = buildZipBlob(dedupeEntries(selected));
    downloadBlob(zip, `extrachivo-${new Date().toISOString().slice(0, 10)}.zip`);
  };

  return (
    <ToolLayout toolId="extrachivo" maxWidth="xl" note="Files are parsed locally, never uploaded">
      <Dropzone
        testId="extrachivo-file-dropzone"
        accept=".mht,.mhtml,multipart/related,message/rfc822"
        accent={ACCENT}
        title="Drop .mht or .mhtml web archives here"
        hint="Saved from Chrome / Edge as 'Webpage, Single File'. Click to choose files."
        onFiles={processFiles}
      >
        <Button variant="outlined" startIcon={<ScienceRounded />} onClick={() => processFiles([buildDemoFile()])} data-testid="extrachivo-load-demo-button">Load sample archive</Button>
      </Dropzone>

      {status && (
        <Alert severity={status.type} sx={{ mt: 2 }} onClose={() => setStatus(null)} data-testid="extrachivo-status">
          <b>{status.title}</b> {status.detail}
        </Alert>
      )}

      {archives.length > 0 && (
        <Box sx={{ mt: 2, display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }} data-testid="extrachivo-archives">
          {archives.map((a) => <Chip key={a.id} icon={<DescriptionRounded />} label={`${a.name} (${a.count})`} variant="outlined" />)}
          <Button size="small" color="error" startIcon={<DeleteSweepRounded />} onClick={clearAll} data-testid="extrachivo-clear-all-button">Clear all</Button>
        </Box>
      )}

      {images.length > 0 && (
        <>
          <Card sx={{ mt: 3, p: 2 }} data-testid="extrachivo-controls">
            <Stack direction={{ xs: "column", lg: "row" }} spacing={2} sx={{ alignItems: { lg: "center" }, justifyContent: "space-between" }}>
              <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
                <FormControlLabel control={<Switch checked={includeInline} onChange={(e) => setIncludeInline(e.target.checked)} />} label={`Include inline data: URIs (${inlineTotal})`} data-testid="extrachivo-include-inline" />
                <FormControlLabel control={<Switch checked={skipTiny} onChange={(e) => setSkipTiny(e.target.checked)} />} label={`Skip tiny < 1 KB (${tinyTotal})`} data-testid="extrachivo-skip-tiny" />
                <FormControl size="small" sx={{ minWidth: 160 }}>
                  <InputLabel id="ec-sort">Sort</InputLabel>
                  <Select labelId="ec-sort" label="Sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)} data-testid="extrachivo-sort-select">
                    <MenuItem value="default">Archive order</MenuItem>
                    <MenuItem value="name-asc">Name A-Z</MenuItem>
                    <MenuItem value="name-desc">Name Z-A</MenuItem>
                    <MenuItem value="size-desc">Largest first</MenuItem>
                    <MenuItem value="size-asc">Smallest first</MenuItem>
                    <MenuItem value="format-asc">Format</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                <Typography variant="body2" color="text.secondary" data-testid="extrachivo-selection-summary" sx={{ fontFamily: FONT_MONO }}>{selected.length} of {visible.length} shown selected</Typography>
                <Button size="small" onClick={() => setAllVisible(true)} data-testid="extrachivo-select-all">Select all</Button>
                <Button size="small" onClick={() => setAllVisible(false)} data-testid="extrachivo-deselect-all">Deselect</Button>
                <Button variant="contained" startIcon={<FolderZipRounded />} disabled={!selected.length} onClick={downloadZip} data-testid="extrachivo-download-zip-button" sx={buttonSx}>
                  Download ZIP ({selected.length}{selected.length ? ` • ${formatBytes(selectedBytes)}` : ""})
                </Button>
              </Stack>
            </Stack>
            <Stack direction="row" spacing={0.75} useFlexGap sx={{ mt: 1.5, flexWrap: "wrap" }} data-testid="extrachivo-format-filter">
              <Chip label={`All (${base.length})`} color={activeFormat === "ALL" ? "primary" : "default"} variant={activeFormat === "ALL" ? "filled" : "outlined"} onClick={() => setFormat("ALL")} />
              {formats.map(([f, n]) => <Chip key={f} label={`${f} (${n})`} color={activeFormat === f ? "primary" : "default"} variant={activeFormat === f ? "filled" : "outlined"} onClick={() => setFormat(f)} />)}
            </Stack>
          </Card>

          {visible.length === 0 ? (
            <Alert severity="info" sx={{ mt: 2 }} data-testid="extrachivo-empty-filter">
              No images match the current filters.
              <Button size="small" onClick={() => { setIncludeInline(true); setSkipTiny(false); setFormat("ALL"); }} sx={{ ml: 1 }}>Reset filters</Button>
            </Alert>
          ) : (
            <Box sx={{ mt: 2, display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2,1fr)", md: "repeat(3,1fr)", lg: "repeat(4,1fr)", xl: "repeat(5,1fr)" } }} data-testid="extrachivo-gallery">
              {visible.map((img, idx) => (
                <Card key={img.id} data-testid={`extrachivo-image-card-${idx}`} sx={{ display: "flex", flexDirection: "column", borderColor: img.selected ? ACCENT : "divider" }}>
                  <Box sx={{ position: "relative", height: 170, bgcolor: "action.hover", backgroundImage: "linear-gradient(45deg,#8882 25%,transparent 25%,transparent 75%,#8882 75%),linear-gradient(45deg,#8882 25%,transparent 25%,transparent 75%,#8882 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" }}>
                    <Box component="img" src={img.objectUrl} alt={img.filename} loading="lazy" onClick={() => setLightboxId(img.id)}
                      onLoad={(e) => patchImage(img.id, { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
                      sx={{ width: "100%", height: "100%", objectFit: "contain", cursor: "zoom-in" }} />
                    <Checkbox checked={img.selected} onChange={(e) => patchImage(img.id, { selected: e.target.checked })} sx={{ position: "absolute", top: 2, left: 2, bgcolor: "background.paper", borderRadius: 1, p: 0.5 }} slotProps={{ input: { "aria-label": "Select image" } }} data-testid={`extrachivo-select-${idx}`} />
                    <Chip size="small" label={img.badge} sx={{ position: "absolute", top: 8, right: 8, bgcolor: "background.paper" }} />
                  </Box>
                  <Box sx={{ p: 1.5, display: "flex", flexDirection: "column", gap: 1 }}>
                    <TextField size="small" value={img.filename} onChange={(e) => patchImage(img.id, { filename: e.target.value })} slotProps={{ htmlInput: { "aria-label": "File name", "data-testid": `extrachivo-rename-${idx}`, style: { fontSize: 13 } } }} />
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: FONT_MONO }}>
                      {formatBytes(img.size)} · {img.width && img.height ? `${img.width} × ${img.height}` : img.badge === "SVG" ? "Vector SVG" : "…"} · {img.sourceType}
                    </Typography>
                    <Stack direction="row" spacing={1}>
                      <Button size="small" startIcon={<ZoomInRounded />} onClick={() => setLightboxId(img.id)} data-testid={`extrachivo-view-${idx}`}>View</Button>
                      <Button size="small" startIcon={<DownloadRounded />} onClick={() => downloadBlob(new Blob([img.bytes], { type: img.mime }), img.filename)} data-testid={`extrachivo-download-${idx}`}>Save</Button>
                    </Stack>
                  </Box>
                </Card>
              ))}
            </Box>
          )}
        </>
      )}

      <Dialog open={Boolean(lightbox)} onClose={() => setLightboxId(null)} maxWidth="lg" fullWidth data-testid="extrachivo-lightbox-dialog">
        {lightbox && (
          <>
            <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1, pr: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="h6" noWrap>{lightbox.filename}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontFamily: FONT_MONO }}>{lightbox.badge} · {formatBytes(lightbox.size)}{lightbox.width ? ` · ${lightbox.width} × ${lightbox.height}` : ""}</Typography>
              </Box>
              <Tooltip title="Close"><IconButton onClick={() => setLightboxId(null)} aria-label="Close" data-testid="extrachivo-lightbox-close"><CloseRounded /></IconButton></Tooltip>
            </DialogTitle>
            <DialogContent sx={{ display: "grid", placeItems: "center", bgcolor: "action.hover" }}>
              <Box component="img" src={lightbox.objectUrl} alt={lightbox.filename} sx={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }} />
            </DialogContent>
            <DialogActions>
              <Button startIcon={<DownloadRounded />} onClick={() => downloadBlob(new Blob([lightbox.bytes], { type: lightbox.mime }), lightbox.filename)} data-testid="extrachivo-lightbox-download">Download</Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </ToolLayout>
  );
}
