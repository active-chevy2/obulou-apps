import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
  FormControl, IconButton, InputAdornment, InputLabel, MenuItem, Select, Snackbar, Stack, TextField, Tooltip, Typography,
} from "@mui/material";
import SearchRounded from "@mui/icons-material/SearchRounded";
import DeleteSweepRounded from "@mui/icons-material/DeleteSweepRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import ScienceRounded from "@mui/icons-material/ScienceRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import { ToolLayout } from "../components/ToolLayout";
import { Dropzone } from "../components/Dropzone";
import { copyText } from "../lib/clipboard";
import { generateTOTP, clearKeyCache } from "../lib/totp";
import { parseExportFile } from "../lib/totpParser";
import { FONT_MONO } from "../theme";

const ACCENT = "#34d399";

const DEMO_VAULT = JSON.stringify({
  encrypted: false,
  items: [
    { name: "Demo GitHub", login: { totp: "otpauth://totp/GitHub:demo@example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=GitHub" } },
    { name: "Demo Mastodon", login: { totp: "otpauth://totp/Mastodon:demo?secret=JBSWY3DPEHPK3PXP&issuer=Mastodon&digits=8" } },
    { name: "Demo Cloud (SHA256, 60s)", login: { totp: "otpauth://totp/Cloud:demo?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA&algorithm=SHA256&period=60" } },
  ],
});

const formatCode = (code) => {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
};

function CodeCard({ account, state, onCopy, index }) {
  const remaining = state ? state.remaining : account.period;
  const pct = (remaining / account.period) * 100;
  const expiring = remaining <= 5;
  return (
    <Card data-testid={`totp-code-card-${index}`} sx={{ borderColor: expiring ? "warning.main" : "divider", transition: "border-color .2s ease" }}>
      <CardContent sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="subtitle1" noWrap sx={{ fontWeight: 700 }}>{account.name}</Typography>
          <Typography variant="body2" color="text.secondary" noWrap>{account.account || account.issuer || "\u00a0"}</Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
            <Box
              component="button"
              type="button"
              onClick={() => onCopy(state && state.code)}
              title="Click to copy code"
              data-testid={`totp-code-value-${index}`}
              sx={{ all: "unset", cursor: "pointer", fontFamily: FONT_MONO, fontWeight: 700, fontSize: { xs: "1.6rem", sm: "1.9rem" }, letterSpacing: "0.08em", color: expiring ? "warning.main" : ACCENT, "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 } }}
            >
              {state ? (state.error ? "Error" : formatCode(state.code)) : "--- ---"}
            </Box>
            <Tooltip title="Copy code">
              <IconButton size="small" onClick={() => onCopy(state && state.code)} data-testid={`totp-copy-button-${index}`} aria-label="Copy code">
                <ContentCopyRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
          {state && state.error && <Typography variant="caption" color="error">{state.error}</Typography>}
        </Box>
        <Box sx={{ position: "relative", display: "inline-flex" }}>
          <CircularProgress variant="determinate" value={100} size={48} thickness={4} sx={{ color: "action.hover" }} />
          <CircularProgress variant="determinate" value={pct} size={48} thickness={4} sx={{ position: "absolute", left: 0, color: expiring ? "warning.main" : ACCENT, "& .MuiCircularProgress-circle": { transition: "stroke-dashoffset .5s linear" } }} />
          <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
            <Typography variant="caption" sx={{ fontFamily: FONT_MONO, fontWeight: 600 }}>{remaining}</Typography>
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
}

export default function TotpViewer() {
  const [accounts, setAccounts] = useState([]);
  const [states, setStates] = useState({});
  const [message, setMessage] = useState(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("original");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastOpen, setToastOpen] = useState(false);
  const setToast = (m) => { setToastMsg(m); setToastOpen(true); };
  const nextId = useRef(1);
  const seen = useRef(new Set());

  useEffect(() => {
    if (!accounts.length) return undefined;
    let cancelled = false;
    const tick = async () => {
      const now = Date.now();
      const updates = {};
      await Promise.all(
        accounts.map(async (acc) => {
          try {
            const r = await generateTOTP(acc, now);
            updates[acc.id] = { code: r.code, remaining: r.remaining, counter: r.counter };
          } catch (err) {
            updates[acc.id] = { code: "", remaining: acc.period, error: err.message };
          }
        })
      );
      if (!cancelled) setStates(updates);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [accounts]);

  const addAccounts = (loaded) => {
    const fresh = [];
    for (const acc of loaded) {
      const key = `${acc.secret}|${acc.name}|${acc.account}`;
      if (seen.current.has(key)) continue;
      seen.current.add(key);
      fresh.push({ ...acc, id: nextId.current++ });
    }
    if (fresh.length) setAccounts((prev) => [...prev, ...fresh]);
    return fresh.length;
  };

  const onFiles = async (files) => {
    const loaded = [];
    const problems = [];
    for (const file of files) {
      try {
        loaded.push(...parseExportFile(file.name, await file.text()));
      } catch (err) {
        problems.push(`${file.name}: ${err.message}`);
      }
    }
    const added = addAccounts(loaded);
    if (problems.length) setMessage({ type: "error", text: problems.join(" | ") });
    else if (added) setMessage({ type: "success", text: `Loaded ${added} new 2FA account(s).` });
    else if (loaded.length) setMessage({ type: "info", text: "All accounts in the selected file(s) are already loaded." });
    else setMessage({ type: "warning", text: "No 2FA codes found in these files. Make sure they are Bitwarden Authenticator exports." });
  };

  const loadDemo = () => {
    const added = addAccounts(parseExportFile("demo.json", DEMO_VAULT));
    setMessage({ type: "info", text: added ? "Loaded demo vault (fake accounts, not real secrets)." : "Demo vault already loaded." });
  };

  const wipe = () => {
    setAccounts([]);
    setStates({});
    seen.current.clear();
    clearKeyCache();
    setQuery("");
    setConfirmOpen(false);
    setMessage({ type: "success", text: "Cleared all secrets from memory." });
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = accounts.filter((a) => !q || `${a.name} ${a.account} ${a.issuer}`.toLowerCase().includes(q));
    if (sort === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    if (sort === "account") return [...list].sort((a, b) => (a.account || a.name).localeCompare(b.account || b.name, undefined, { sensitivity: "base" }));
    if (sort === "expiry") return [...list].sort((a, b) => (states[a.id]?.remaining ?? 99) - (states[b.id]?.remaining ?? 99));
    return list;
  }, [accounts, query, sort, states]);

  const onCopy = async (code) => {
    if (!code) return;
    setToast((await copyText(code)) ? "Code copied" : "Copy failed");
  };

  return (
    <ToolLayout toolId="totp" note="Secrets are never stored or transmitted">
      <Alert icon={<LockRounded />} severity="success" variant="outlined" sx={{ mb: 3 }} data-testid="totp-privacy-banner">
        100% in-memory and client-side. Files are read in your browser, never uploaded, and wiped when you close the tab or clear secrets. Treat your export like a password.
      </Alert>

      <Dropzone
        testId="totp-file-dropzone"
        accept=".json,.csv,application/json,text/csv"
        accent={ACCENT}
        title="Drop your Bitwarden Authenticator export here"
        hint="Unencrypted .json or .csv export (Android). Or click to choose files."
        onFiles={onFiles}
      >
        <Button variant="outlined" startIcon={<ScienceRounded />} onClick={loadDemo} data-testid="totp-load-demo-button">Load demo vault</Button>
      </Dropzone>

      {message && <Alert severity={message.type} sx={{ mt: 2 }} onClose={() => setMessage(null)} data-testid="totp-message">{message.text}</Alert>}

      {accounts.length > 0 && (
        <Box sx={{ mt: 4 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2, alignItems: { sm: "center" } }}>
            <TextField
              size="small"
              placeholder="Search name, issuer or account"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ flex: 1 }}
              slotProps={{
                htmlInput: { "data-testid": "totp-search-input" },
                input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> },
              }}
            />
            <FormControl size="small" sx={{ minWidth: 170 }}>
              <InputLabel id="totp-sort-label">Sort</InputLabel>
              <Select labelId="totp-sort-label" label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} data-testid="totp-sort-select">
                <MenuItem value="original">Original order</MenuItem>
                <MenuItem value="name">Name A-Z</MenuItem>
                <MenuItem value="account">Account A-Z</MenuItem>
                <MenuItem value="expiry">Expiring soonest</MenuItem>
              </Select>
            </FormControl>
            <Typography variant="body2" color="text.secondary" data-testid="totp-count" sx={{ fontFamily: FONT_MONO }}>
              {visible.length === accounts.length ? accounts.length : `${visible.length} / ${accounts.length}`} accounts
            </Typography>
            <Button color="error" variant="outlined" startIcon={<DeleteSweepRounded />} onClick={() => setConfirmOpen(true)} data-testid="totp-clear-vault-button">
              Clear secrets
            </Button>
          </Stack>

          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" } }} data-testid="totp-cards">
            {visible.map((acc, i) => <CodeCard key={acc.id} account={acc} state={states[acc.id]} onCopy={onCopy} index={i} />)}
          </Box>
          {visible.length === 0 && <Typography color="text.secondary" sx={{ mt: 3 }}>No accounts match your search.</Typography>}
        </Box>
      )}

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} data-testid="totp-confirm-dialog">
        <DialogTitle>Clear all secrets?</DialogTitle>
        <DialogContent><DialogContentText>This removes every loaded account from memory. You will need to load the export file again.</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={wipe} data-testid="totp-confirm-clear-button">Clear</Button>
        </DialogActions>
      </Dialog>
      <Snackbar open={toastOpen} autoHideDuration={1800} onClose={() => setToastOpen(false)} message={toastMsg} />
    </ToolLayout>
  );
}
