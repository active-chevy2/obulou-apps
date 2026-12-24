import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Card, CardContent, Chip, IconButton, LinearProgress, Stack, TextField, Tooltip, Typography, alpha } from "@mui/material";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import { ToolLayout } from "../components/ToolLayout";
import { CopyButton } from "../components/CopyButton";
import { API } from "../config";
import { extractRelMe, normaliseInputUrl } from "../lib/relMe";
import { FONT_MONO } from "../theme";

const ACCENT = "#a78bfa";
const SNIPPET = '<a rel="me" href="https://mastodon.social/@yourname">Mastodon</a>';

function MatchItem({ item, index }) {
  return (
    <Card variant="outlined" data-testid={`rel-me-result-${index}`} sx={{ borderLeft: 4, borderLeftColor: ACCENT }}>
      <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Chip size="small" label={`<${item.tag}>`} />
            <Chip size="small" label={`rel="${item.rel}"`} />
            {item.protocol === "http:" && <Chip size="small" color="warning" label="HTTP (non-HTTPS)" />}
            {item.isDuplicate && <Chip size="small" variant="outlined" label="Duplicate URL" />}
          </Stack>
          {item.resolvedUrl && <CopyButton text={item.resolvedUrl} label="Copy URL" data-testid={`rel-me-copy-link-${index}`} />}
        </Box>
        <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
          <b>URL: </b>
          {item.isHttp && item.resolvedUrl ? (
            <a href={item.resolvedUrl} target="_blank" rel="noopener noreferrer" style={{ color: ACCENT }}>
              {item.resolvedUrl} <OpenInNewRounded sx={{ fontSize: 14, verticalAlign: "middle" }} />
            </a>
          ) : (
            item.resolvedUrl || item.displayHref
          )}
        </Typography>
        {item.resolvedUrl && item.displayHref !== item.resolvedUrl && (
          <Typography variant="body2"><b>Raw href: </b><code>{item.displayHref}</code></Typography>
        )}
        {item.text && <Typography variant="body2"><b>Link text: </b>{item.text}</Typography>}
        {item.title && <Typography variant="body2"><b>Title attribute: </b>{item.title}</Typography>}
        {item.type && <Typography variant="body2"><b>Type attribute: </b><code>{item.type}</code></Typography>}
      </CardContent>
    </Card>
  );
}

export default function RelMeChecker() {
  const [url, setUrl] = useState("");
  const [captcha, setCaptcha] = useState(null);
  const [answer, setAnswer] = useState("");
  const [hp, setHp] = useState("");
  const [status, setStatus] = useState(null);
  const [meta, setMeta] = useState("");
  const [matches, setMatches] = useState([]);
  const [busy, setBusy] = useState(false);
  const urlRef = useRef(null);

  const loadCaptcha = useCallback(async () => {
    try {
      const res = await fetch(`${API}/challenge`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || "Failed to load anti-bot challenge.");
      setCaptcha(data);
      setAnswer("");
    } catch (err) {
      setCaptcha(null);
      setStatus({ type: "error", msg: `Anti-bot error: ${err.message}` });
    }
  }, []);

  useEffect(() => {
    loadCaptcha();
  }, [loadCaptcha]);

  const reset = () => {
    setStatus(null);
    setMeta("");
    setMatches([]);
  };

  const submit = async (e) => {
    e.preventDefault();
    reset();
    const target = normaliseInputUrl(url);
    if (!target) {
      setStatus({ type: "error", msg: "Please enter a valid URL." });
      return;
    }
    if (!captcha) {
      setStatus({ type: "info", msg: "Loading anti-bot challenge…" });
      await loadCaptcha();
      return;
    }
    if (!answer.trim()) {
      setStatus({ type: "error", msg: "Please solve the anti-bot math check before submitting." });
      return;
    }
    setUrl(target);
    setBusy(true);
    setStatus({ type: "info", msg: "Fetching webpage…" });
    try {
      const params = new URLSearchParams({ url: target, captchaToken: captcha.token, captchaAnswer: answer.trim(), hp });
      const res = await fetch(`${API}/check?${params.toString()}`);
      const data = await res.json().catch(() => ({ error: `Server returned HTTP ${res.status}` }));
      if (!res.ok || data.error) throw new Error(data.error || `Server returned HTTP ${res.status}`);
      const found = extractRelMe(data.html, data.finalUrl || target);
      setMeta(`Inspected: ${data.finalUrl || target} (HTTP ${data.status})`);
      setMatches(found);
      setStatus(
        found.length
          ? { type: "success", msg: `Found ${found.length} rel="me" link(s).` }
          : { type: "warning", msg: `Page loaded (HTTP ${data.status}), but no rel="me" links were found.` }
      );
    } catch (err) {
      setStatus({ type: "error", msg: `Error: ${err.message}` });
    } finally {
      setBusy(false);
      loadCaptcha();
    }
  };

  const clear = () => {
    setUrl("");
    reset();
    loadCaptcha();
    urlRef.current && urlRef.current.focus();
  };

  return (
    <ToolLayout toolId="rel-me-checker" maxWidth="md" note="Fetches pages server-side to avoid CORS">
      <Card component="form" onSubmit={submit} data-testid="rel-me-form" sx={{ p: { xs: 2, md: 3 } }}>
        <Stack spacing={2.5}>
          <TextField
            inputRef={urlRef}
            label="Website URL"
            placeholder="https://example.com or mastodon.social/@you"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            fullWidth
            autoComplete="off"
            slotProps={{ htmlInput: { "data-testid": "rel-me-url-input" } }}
          />
          <input type="text" name="website" value={hp} onChange={(e) => setHp(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }} data-testid="rel-me-honeypot" />
          <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
            <Box sx={{ borderRadius: 1.5, overflow: "hidden", border: 1, borderColor: "divider", height: 42, width: 156, bgcolor: "#f8fafc" }}>
              {captcha && <img src={captcha.image} alt="Anti-bot math challenge" width={156} height={42} data-testid="rel-me-captcha-image" />}
            </Box>
            <Tooltip title="New challenge">
              <span>
                <IconButton onClick={() => { loadCaptcha(); }} disabled={busy} data-testid="rel-me-refresh-captcha-button" aria-label="Refresh challenge">
                  <RefreshRounded />
                </IconButton>
              </span>
            </Tooltip>
            <TextField
              label="Answer"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              size="small"
              autoComplete="off"
              sx={{ width: 120 }}
              slotProps={{ htmlInput: { inputMode: "numeric", "data-testid": "rel-me-captcha-input" } }}
            />
          </Box>
          <Stack direction="row" spacing={1.5}>
            <Button type="submit" variant="contained" disabled={busy} startIcon={<SearchRounded />} data-testid="rel-me-submit-button" sx={{ bgcolor: "#7c3aed", "&:hover": { bgcolor: "#6d28d9" } }}>
              Inspect rel="me" links
            </Button>
            <Button variant="outlined" onClick={clear} disabled={busy} data-testid="rel-me-clear-button">Clear</Button>
          </Stack>
        </Stack>
        {busy && <LinearProgress sx={{ mt: 2 }} />}
      </Card>

      <Box aria-live="polite" sx={{ mt: 3 }}>
        {status && <Alert severity={status.type} data-testid="rel-me-status">{status.msg}</Alert>}
        {meta && <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, fontFamily: FONT_MONO, wordBreak: "break-all" }} data-testid="rel-me-meta">{meta}</Typography>}
      </Box>

      {matches.length > 0 && (
        <Stack spacing={1.5} sx={{ mt: 2 }} data-testid="rel-me-results-list">
          {matches.map((m, i) => <MatchItem key={`${m.resolvedUrl}-${i}`} item={m} index={i} />)}
        </Stack>
      )}

      <Card sx={{ mt: 5, p: 3, bgcolor: (t) => alpha(ACCENT, t.palette.mode === "dark" ? 0.08 : 0.05) }} data-testid="rel-me-explainer">
        <Typography variant="h6" sx={{ mb: 1 }}>How rel="me" verification works</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Add a link with <code>rel="me"</code> on your website pointing to your Mastodon profile, then add your website to the profile's metadata. The profile checks that the page links back to it, and shows a verified tick.
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
          <Box component="code" sx={{ p: 1, borderRadius: 1, bgcolor: "action.hover", fontSize: "0.8rem", wordBreak: "break-all" }}>{SNIPPET}</Box>
          <CopyButton text={SNIPPET} label="Copy snippet" data-testid="rel-me-copy-snippet" />
        </Box>
      </Card>
    </ToolLayout>
  );
}
