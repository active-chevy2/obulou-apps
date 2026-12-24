import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, LinearProgress, Snackbar,
  Stack, Switch, Tab, Tabs, ToggleButton, ToggleButtonGroup, Typography,
} from "@mui/material";
import SettingsRounded from "@mui/icons-material/SettingsRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import ShareRounded from "@mui/icons-material/ShareRounded";
import ContentPasteRounded from "@mui/icons-material/ContentPasteRounded";
import PhotoCameraRounded from "@mui/icons-material/PhotoCameraRounded";
import ImageRounded from "@mui/icons-material/ImageRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ScienceRounded from "@mui/icons-material/ScienceRounded";
import FolderZipRounded from "@mui/icons-material/FolderZipRounded";
import { ToolLayout } from "../components/ToolLayout";
import { Dropzone } from "../components/Dropzone";
import { downloadBlob } from "../lib/clipboard";
import { decodeCanvas } from "../lib/qrDecode";
import { buildQrSvg, canvasToBlob, renderItem } from "../lib/qrRender";
import { buildSamplePayload, formatBaseName, parseBankName, parseMerchantName, validatePayload } from "../lib/duitnow";
import { buildZipBlob, dedupeEntries } from "../lib/zip";
import { translate } from "./mutaqr-i18n";

const ACCENT = "#fbbf24";
const MAX_BATCH = 10;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_DIM = 2048;
const HARD_MAX_DIM = 4096;
const IMAGE_TYPE = /^image\/(jpeg|png|gif|webp|bmp|avif|tiff|heic|heif)$/i;
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|bmp|avif|tiff?|heic|heif)$/i;
const SETTINGS_KEY = "mutaqr-settings";
const LOCALE_KEY = "mutaqr-locale";
const DEFAULTS = { layout: "duitnow", style: "classic", showBank: true, bg: "white", ratio: "1:1" };

const read = (key) => {
  try { return localStorage.getItem(key); } catch (_) { return null; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, value); } catch (_) {}
};

function sanitize(input) {
  const o = { ...DEFAULTS, ...input };
  if (!["duitnow", "plain"].includes(o.layout)) o.layout = DEFAULTS.layout;
  if (!["classic", "rounded"].includes(o.style)) o.style = DEFAULTS.style;
  if (!["white", "transparent"].includes(o.bg)) o.bg = DEFAULTS.bg;
  if (!["1:1", "3:4"].includes(o.ratio)) o.ratio = DEFAULTS.ratio;
  o.showBank = o.showBank !== false;
  if (o.layout === "plain") { o.ratio = "1:1"; o.bg = "white"; }
  return o;
}

const loadSettings = () => {
  try { return sanitize(JSON.parse(read(SETTINGS_KEY) || "{}") || {}); } catch (_) { return { ...DEFAULTS }; }
};

const makeCanvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("load failed")); };
    img.src = url;
  });
}

function makeThumb(source) {
  const scale = Math.min(1, 88 / Math.max(source.width, source.height));
  const c = makeCanvas(Math.max(1, Math.round(source.width * scale)), Math.max(1, Math.round(source.height * scale)));
  c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

const fileNameFor = (item, index, ext = "png") => `${formatBaseName(item.merchant)}_${stamp()}${index ? `_${index}` : ""}.${ext}`;

function QrCanvas({ item, settings, testId, onError }) {
  const ref = useRef(null);
  useEffect(() => {
    try {
      const canvas = renderItem(item.payload, item, settings);
      canvas.style.cssText = "width:100%;height:auto;display:block;border-radius:8px";
      if (ref.current) ref.current.replaceChildren(canvas);
    } catch (_) {
      onError && onError();
    }
  }, [item, settings, onError]);
  const checker = settings.bg === "transparent" && settings.layout === "duitnow";
  return (
    <Box
      ref={ref}
      data-testid={testId}
      sx={{ width: "100%", borderRadius: 1, ...(checker && { backgroundImage: "linear-gradient(45deg,#8883 25%,transparent 25%,transparent 75%,#8883 75%),linear-gradient(45deg,#8883 25%,transparent 25%,transparent 75%,#8883 75%)", backgroundSize: "20px 20px", backgroundPosition: "0 0,10px 10px" }) }}
    />
  );
}

export default function MutaQr() {
  const [locale, setLocale] = useState(() => (read(LOCALE_KEY) === "ms" ? "ms" : "en"));
  const [tab, setTab] = useState("upload");
  const [items, setItems] = useState([]);
  const [settings, setSettings] = useState(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastOpen, setToastOpen] = useState(false);
  const setToast = useCallback((m) => { setToastMsg(m); setToastOpen(true); }, []);
  const [tick, setTick] = useState(0);
  const processing = useRef(false);
  const successes = useRef(0);
  const cameraRef = useRef(null);
  const resultsRef = useRef(null);
  const t = useCallback((key, params) => translate(locale, key, params), [locale]);

  const changeLocale = (_, next) => {
    if (!next) return;
    setLocale(next);
    write(LOCALE_KEY, next);
  };

  const updateSettings = (patch) => {
    setSettings((prev) => {
      const next = sanitize({ ...prev, ...patch });
      write(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const decodeItem = useCallback(async (item, patch) => {
    patch({ status: "decoding", progress: 10 });
    const fail = (key) => patch({ status: "failed", progress: 100, error: key });
    let img;
    try {
      img = await loadImage(item.file);
    } catch (_) {
      return fail(/\.(heic|heif)$/i.test(item.file.name) || /hei[cf]/i.test(item.file.type) ? "errHeic" : "errLoad");
    }
    patch({ progress: 25 });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return fail("errLoad");
    if (w > HARD_MAX_DIM || h > HARD_MAX_DIM) return fail("errTooBig");
    const scale = Math.min(1, MAX_DIM / Math.max(w, h));
    const canvas = makeCanvas(Math.round(w * scale), Math.round(h * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    patch({ progress: 40 });
    const payload = await decodeCanvas(canvas);
    if (!payload) return fail("errNoQr");
    const check = validatePayload(payload);
    if (!check.valid) return fail(check.reason);
    successes.current += 1;
    return patch({ status: "done", progress: 100, error: "", payload, merchant: parseMerchantName(payload), bank: parseBankName(payload), thumb: makeThumb(canvas) });
  }, []);

  useEffect(() => {
    if (processing.current) return;
    const next = items.find((i) => i.status === "pending");
    if (!next) {
      if (successes.current > 0) {
        setToast(t("toastDecodedOk", { n: successes.current }));
        successes.current = 0;
        setTimeout(() => resultsRef.current && resultsRef.current.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      }
      return;
    }
    processing.current = true;
    const patch = (p) => setItems((prev) => prev.map((i) => (i.id === next.id ? { ...i, ...p } : i)));
    decodeItem(next, patch)
      .catch(() => patch({ status: "failed", progress: 100, error: "errLoad" }))
      .finally(() => {
        processing.current = false;
        setTick((n) => n + 1);
      });
  }, [items, tick, decodeItem, t, setToast]);

  const addFiles = useCallback((files) => {
    setItems((prev) => {
      const room = MAX_BATCH - prev.length;
      if (room <= 0) { setToast(t("toastBatch")); return prev; }
      const accepted = [];
      for (const file of files) {
        if (!(IMAGE_TYPE.test(file.type || "") || IMAGE_EXT.test(file.name || ""))) { setToast(t("toastUnsupported")); continue; }
        if (file.size > MAX_FILE_BYTES) { setToast(t("toastTooLarge")); continue; }
        accepted.push(file);
      }
      if (accepted.length > room) setToast(t("toastBatch"));
      const batch = accepted.slice(0, room).map((file) => ({
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`,
        file, name: file.name || "image", status: "pending", progress: 0, error: "", payload: null, merchant: null, bank: null, thumb: null,
      }));
      return [...prev, ...batch];
    });
  }, [t, setToast]);

  useEffect(() => {
    const onPaste = (e) => {
      const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
      if (files.length) addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const pasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.read();
      const files = [];
      for (const entry of clip) {
        const type = entry.types.find((x) => x.startsWith("image/"));
        if (type) files.push(new File([await entry.getType(type)], `pasted.${type.split("/")[1]}`, { type }));
      }
      files.length ? addFiles(files) : setToast(t("toastPaste"));
    } catch (_) {
      setToast(t("toastPasteBlocked"));
    }
  };

  const loadSample = async () => {
    const info = { merchant: parseMerchantName(buildSamplePayload()), bank: parseBankName(buildSamplePayload()) };
    const blob = await canvasToBlob(renderItem(buildSamplePayload(), info, { ...DEFAULTS, layout: "plain" }));
    addFiles([new File([blob], "sample-duitnow-qr.png", { type: "image/png" })]);
  };

  const done = useMemo(() => items.filter((i) => i.status === "done"), [items]);
  const single = done.length === 1 ? done[0] : null;
  const statusText = (item) => (item.status === "pending" ? t("statusPending") : item.status === "decoding" ? t("statusDecoding") : item.status === "done" ? item.merchant || t("statusDone") : t(item.error || "errNoQr"));
  const renderError = useCallback(() => setToast(translate(locale, "errRender")), [locale, setToast]);

  const pngBlob = (item) => canvasToBlob(renderItem(item.payload, item, settings));
  const onDownload = async (item, index) => {
    try {
      downloadBlob(await pngBlob(item), fileNameFor(item, index));
      setToast(t("toastDownloaded"));
    } catch (_) { setToast(t("errRender")); }
  };
  const onDownloadSvg = (item) => {
    downloadBlob(new Blob([buildQrSvg(item.payload, settings.style)], { type: "image/svg+xml" }), fileNameFor(item, 0, "svg"));
    setToast(t("toastDownloaded"));
  };
  const onDownloadZip = async () => {
    try {
      const entries = [];
      for (let i = 0; i < done.length; i++) entries.push({ filename: fileNameFor(done[i], i + 1), ext: "png", bytes: new Uint8Array(await (await pngBlob(done[i])).arrayBuffer()) });
      downloadBlob(buildZipBlob(dedupeEntries(entries)), `mutaqr_${stamp()}.zip`);
      setToast(t("toastZip", { n: done.length }));
    } catch (_) { setToast(t("errRender")); }
  };
  const canCopy = Boolean(navigator.clipboard && window.ClipboardItem && navigator.clipboard.write);
  const onCopy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": await pngBlob(single) })]);
      setToast(t("toastCopied"));
    } catch (_) { setToast(t("toastCopyFail")); }
  };
  const canShare = (() => {
    try { return typeof navigator.share === "function" && navigator.canShare && navigator.canShare({ files: [new File(["x"], "p.png", { type: "image/png" })] }); } catch (_) { return false; }
  })();
  const onShare = async () => {
    try {
      const blob = await pngBlob(single);
      await navigator.share({ files: [new File([blob], fileNameFor(single, 0), { type: "image/png" })], title: t("shareTitle") });
    } catch (e) {
      if (e && e.name !== "AbortError") setToast(t("toastShareFail"));
    }
  };

  const group = (label, value, onChange, options, testId) => (
    <Box>
      <Typography variant="overline" color="text.secondary">{label}</Typography>
      <ToggleButtonGroup exclusive size="small" value={value} onChange={(_, v) => v && onChange(v)} fullWidth data-testid={testId} sx={{ mt: 0.5 }}>
        {options.map(([v, l]) => <ToggleButton key={v} value={v}>{l}</ToggleButton>)}
      </ToggleButtonGroup>
    </Box>
  );

  return (
    <ToolLayout toolId="mutaqr" note="Images never leave your device">
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2, gap: 1, flexWrap: "wrap" }}>
        <ToggleButtonGroup exclusive size="small" value={locale} onChange={changeLocale} data-testid="mutaqr-lang-switch">
          <ToggleButton value="en" data-testid="mutaqr-lang-en">EN</ToggleButton>
          <ToggleButton value="ms" data-testid="mutaqr-lang-my">BM</ToggleButton>
        </ToggleButtonGroup>
        <Button size="small" startIcon={<SettingsRounded />} onClick={() => setSettingsOpen(true)} data-testid="mutaqr-settings-button">{t("settings")}</Button>
      </Box>

      <Card sx={{ p: { xs: 1.5, md: 2.5 } }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} textColor="inherit" slotProps={{ indicator: { sx: { bgcolor: ACCENT } } }}>
          <Tab value="upload" label={t("tabUpload")} icon={<ImageRounded />} iconPosition="start" data-testid="mutaqr-tab-upload" />
          <Tab value="camera" label={t("tabCamera")} icon={<PhotoCameraRounded />} iconPosition="start" data-testid="mutaqr-tab-camera" />
        </Tabs>
        {tab === "upload" ? (
          <Dropzone testId="mutaqr-file-upload" accept="image/*,.heic,.heif" accent={ACCENT} title={t("dropTitle")} hint={t("dropHint")} onFiles={addFiles}>
            <Button variant="contained" startIcon={<ImageRounded />} onClick={() => document.querySelector('[data-testid="mutaqr-file-upload-input"]').click()} data-testid="mutaqr-choose-button" sx={{ bgcolor: "#d97706", "&:hover": { bgcolor: "#b45309" } }}>{t("chooseBtn")}</Button>
            <Button variant="outlined" startIcon={<ContentPasteRounded />} onClick={pasteFromClipboard} data-testid="mutaqr-paste-button">{t("pasteBtn")}</Button>
            <Button variant="outlined" startIcon={<ScienceRounded />} onClick={loadSample} data-testid="mutaqr-demo-load-button">{t("sampleBtn")}</Button>
          </Dropzone>
        ) : (
          <Box sx={{ p: { xs: 2, md: 4 }, border: "2px dashed", borderColor: "divider", borderRadius: "14px" }}>
            <PhotoCameraRounded sx={{ fontSize: 36, color: ACCENT }} />
            <Typography variant="h6">{t("cameraTitle")}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{t("cameraHint")}</Typography>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(Array.from(e.target.files || [])); e.target.value = ""; }} data-testid="mutaqr-camera-input" />
            <Button variant="contained" startIcon={<PhotoCameraRounded />} onClick={() => cameraRef.current.click()} data-testid="mutaqr-camera-toggle" sx={{ bgcolor: "#d97706", "&:hover": { bgcolor: "#b45309" } }}>{t("cameraBtn")}</Button>
          </Box>
        )}
      </Card>

      {items.length > 0 && (
        <Card sx={{ mt: 3, p: 2 }} data-testid="mutaqr-queue-card">
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
            <Typography variant="subtitle2" data-testid="mutaqr-queue-count">{t("imagesCount", { n: items.length })}</Typography>
            <Button size="small" color="error" onClick={() => setItems([])} data-testid="mutaqr-clear-all-button">{t("clearAll")}</Button>
          </Box>
          <Stack spacing={1}>
            {items.map((item) => (
              <Box key={item.id} data-testid={`mutaqr-queue-item-${item.status}`} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1, borderRadius: 1.5, bgcolor: "action.hover" }}>
                <Box sx={{ width: 44, height: 44, borderRadius: 1, bgcolor: "background.paper", overflow: "hidden", flexShrink: 0 }}>
                  {item.thumb && <img src={item.thumb} alt="" width="44" height="44" style={{ objectFit: "cover" }} />}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{item.name}</Typography>
                  <Typography variant="caption" color={item.status === "failed" ? "error" : "text.secondary"}>{statusText(item)}</Typography>
                  {(item.status === "pending" || item.status === "decoding") && <LinearProgress variant="determinate" value={item.progress} sx={{ mt: 0.5 }} />}
                </Box>
                <IconButton size="small" aria-label={t("remove")} onClick={() => setItems((p) => p.filter((i) => i.id !== item.id))}><DeleteOutlineRounded fontSize="small" /></IconButton>
              </Box>
            ))}
          </Stack>
        </Card>
      )}

      {done.length > 0 && (
        <Box ref={resultsRef} sx={{ mt: 4 }} data-testid="mutaqr-results">
          <Typography variant="h5">{t("resultsTitle")}</Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>{t("resultsDesc")}</Typography>
          <Alert severity="warning" sx={{ mb: 3 }}>
            <b>{t("warnTitle")}</b>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}><li>{t("warn1")}</li><li>{t("warn2")}</li><li>{t("warn3")}</li></ul>
          </Alert>
          {single ? (
            <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "minmax(0,380px) 1fr" }, alignItems: "start" }}>
              <QrCanvas item={single} settings={settings} testId="mutaqr-single-preview" onError={renderError} />
              <Stack spacing={1.5}>
                {single.merchant && <Chip label={`${t("merchant")}: ${single.merchant}`} data-testid="mutaqr-merchant-chip" sx={{ alignSelf: "flex-start", height: "auto", "& .MuiChip-label": { whiteSpace: "normal", py: 0.5 } }} />}
                {single.bank && <Chip variant="outlined" label={`${t("bank")}: ${single.bank}`} data-testid="mutaqr-bank-chip" sx={{ alignSelf: "flex-start", height: "auto", "& .MuiChip-label": { whiteSpace: "normal", py: 0.5 } }} />}
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                  <Button variant="contained" startIcon={<DownloadRounded />} onClick={() => onDownload(single, 0)} data-testid="mutaqr-download-png-button" sx={{ bgcolor: "#d97706", "&:hover": { bgcolor: "#b45309" } }}>{t("download")} PNG</Button>
                  <Button variant="outlined" startIcon={<DownloadRounded />} onClick={() => onDownloadSvg(single)} data-testid="mutaqr-download-svg-button">{t("downloadSvg")}</Button>
                  {canCopy && <Button variant="outlined" startIcon={<ContentCopyRounded />} onClick={onCopy} data-testid="mutaqr-copy-button">{t("copy")}</Button>}
                  {canShare && <Button variant="outlined" startIcon={<ShareRounded />} onClick={onShare} data-testid="mutaqr-share-button">{t("share")}</Button>}
                </Stack>
              </Stack>
            </Box>
          ) : (
            <>
              <Button variant="contained" startIcon={<FolderZipRounded />} onClick={onDownloadZip} data-testid="mutaqr-download-zip-button" sx={{ mb: 2, bgcolor: "#d97706", "&:hover": { bgcolor: "#b45309" } }}>{t("downloadAll")}</Button>
              <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2,1fr)", md: "repeat(3,1fr)" } }} data-testid="mutaqr-grid">
                {done.map((item, i) => (
                  <Card key={item.id} sx={{ p: 1.5 }}>
                    <QrCanvas item={item} settings={settings} onError={renderError} />
                    <Typography variant="body2" noWrap sx={{ my: 1, fontWeight: 600 }}>{item.merchant || item.name}</Typography>
                    <Button size="small" variant="outlined" startIcon={<DownloadRounded />} onClick={() => onDownload(item, i + 1)}>{t("download")}</Button>
                  </Card>
                ))}
              </Box>
            </>
          )}
        </Box>
      )}

      <Card sx={{ mt: 5, p: 3 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>{t("howTitle")}</Typography>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          {["step1", "step2", "step3"].map((k) => <li key={k}><Typography variant="body2" color="text.secondary">{t(k)}</Typography></li>)}
        </ol>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>{t("privacyTitle")}</Typography>
        <Typography variant="body2" color="text.secondary">{t("privacy")}</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
          Based in part on Tukar QR by Sharul Estar (MIT). Not endorsed by its author.
        </Typography>
      </Card>

      <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} fullWidth maxWidth="xs" data-testid="mutaqr-settings-dialog">
        <DialogTitle>{t("settingsTitle")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {group(t("optLayout"), settings.layout, (v) => updateSettings({ layout: v }), [["duitnow", t("layoutDuitnow")], ["plain", t("layoutPlain")]], "mutaqr-opt-layout")}
            {group(t("optStyle"), settings.style, (v) => updateSettings({ style: v }), [["classic", t("styleClassic")], ["rounded", t("styleRounded")]], "mutaqr-opt-style")}
            {settings.layout === "duitnow" && (
              <>
                {group(t("optBg"), settings.bg, (v) => updateSettings({ bg: v }), [["white", t("bgWhite")], ["transparent", t("bgTransparent")]], "mutaqr-opt-bg")}
                {group(t("optRatio"), settings.ratio, (v) => updateSettings({ ratio: v }), [["1:1", "1:1"], ["3:4", "3:4"]], "mutaqr-opt-ratio")}
                <FormControlLabel control={<Switch checked={settings.showBank} onChange={(e) => updateSettings({ showBank: e.target.checked })} />} label={t("showBank")} data-testid="mutaqr-opt-showbank" />
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setSettingsOpen(false)} data-testid="mutaqr-settings-done">{t("done")}</Button></DialogActions>
      </Dialog>
      <Snackbar open={toastOpen} autoHideDuration={3000} onClose={() => setToastOpen(false)} message={toastMsg} data-testid="mutaqr-toast" />
    </ToolLayout>
  );
}
