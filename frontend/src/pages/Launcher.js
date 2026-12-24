import React, { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Card, CardActionArea, Chip, Container, Typography, alpha } from "@mui/material";
import ArrowOutwardRounded from "@mui/icons-material/ArrowOutwardRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import CancelRounded from "@mui/icons-material/CancelRounded";
import { Seo } from "../components/Seo";
import { TOOLS } from "../toolIcons";
import { FONT_MONO } from "../theme";

function StatusPill({ ok, label, testId }) {
  return (
    <Chip
      data-testid={testId}
      size="small"
      variant="outlined"
      icon={ok ? <CheckCircleRounded /> : <CancelRounded />}
      color={ok ? "success" : "default"}
      label={label}
    />
  );
}

function ToolTile({ tool, index }) {
  const { id, route, title, subtitle, description, accent, accentDark, Icon, badge, tags } = tool;
  return (
    <Card
      data-testid={`launcher-tile-${id}`}
      sx={(theme) => {
        const color = theme.palette.mode === "dark" ? accentDark : accent;
        return {
          height: "100%",
          animation: "tileIn .5s ease both",
          animationDelay: `${index * 70}ms`,
          transition: "transform .2s ease, border-color .2s ease, box-shadow .2s ease",
          "&:hover": { transform: "translateY(-4px)", borderColor: color, boxShadow: `0 10px 30px ${alpha(color, 0.18)}` },
          "&:hover .tile-arrow": { transform: "translate(3px,-3px)", opacity: 1 },
          "@media (prefers-reduced-motion: reduce)": { animation: "none", transition: "none" },
        };
      }}
    >
      <CardActionArea component={RouterLink} to={route} sx={{ height: "100%", p: 3, display: "flex", flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start" }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 2.5 }}>
          <Box
            sx={(theme) => {
              const color = theme.palette.mode === "dark" ? accentDark : accent;
              return { width: 52, height: 52, borderRadius: "12px", display: "grid", placeItems: "center", color, bgcolor: alpha(accent, theme.palette.mode === "dark" ? 0.16 : 0.1), border: `1px solid ${alpha(accent, 0.35)}` };
            }}
          >
            <Icon sx={{ fontSize: 28 }} />
          </Box>
          <ArrowOutwardRounded className="tile-arrow" sx={{ opacity: 0.45, transition: "transform .2s ease, opacity .2s ease" }} />
        </Box>
        <Typography variant="overline" sx={{ color: (t) => (t.palette.mode === "dark" ? accentDark : accent), mb: 0.5 }}>
          {badge}
        </Typography>
        <Typography variant="h5" sx={{ mb: 0.5 }}>{title}</Typography>
        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1.25 }} color="text.secondary">{subtitle}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, flex: 1 }}>{description}</Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {tags.map((tag) => (
            <Chip key={tag} size="small" label={tag} variant="outlined" sx={{ borderColor: alpha(accent, 0.4) }} />
          ))}
        </Box>
      </CardActionArea>
    </Card>
  );
}

export default function Launcher() {
  const [caps, setCaps] = useState({ crypto: false, sw: false, offline: false });

  useEffect(() => {
    const crypto = Boolean(window.crypto && window.crypto.subtle);
    const sw = "serviceWorker" in navigator;
    setCaps({ crypto, sw, offline: false });
    if (sw) {
      navigator.serviceWorker.getRegistration().then((reg) => setCaps((c) => ({ ...c, offline: Boolean(reg && reg.active) })));
    }
  }, []);

  return (
    <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 9 }, "@keyframes tileIn": { from: { opacity: 0, transform: "translateY(14px)" }, to: { opacity: 1, transform: "none" } } }}>
      <Seo path="/" title="" />
      <Box sx={{ maxWidth: 820, mb: { xs: 5, md: 7 } }}>
        <Typography variant="overline" color="primary" data-testid="hero-overline">Obulou Apps suite · client utilities</Typography>
        <Typography variant="h1" data-testid="hero-title" sx={{ fontSize: { xs: "2.4rem", sm: "3.2rem", lg: "4rem" }, mt: 1.5, mb: 2.5 }}>
          Modular, offline-first <Box component="span" sx={{ color: "primary.main" }}>privacy utilities</Box>.
        </Typography>
        <Typography color="text.secondary" sx={{ fontSize: { xs: "0.95rem", md: "1.1rem" }, maxWidth: 640, mb: 3 }}>
          Five precision tools in a single installable app. No trackers, no accounts, and almost everything runs right in your browser.
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }} data-testid="system-status-bar">
          <StatusPill ok={caps.crypto} label="Web Crypto" testId="status-crypto" />
          <StatusPill ok={caps.sw} label="Service worker supported" testId="status-sw" />
          <StatusPill ok={caps.offline} label={caps.offline ? "Offline ready" : "Offline cache pending"} testId="status-offline" />
        </Box>
      </Box>

      <Box
        data-testid="launcher-grid"
        sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" } }}
      >
        {TOOLS.map((tool, i) => (
          <ToolTile key={tool.id} tool={tool} index={i} />
        ))}
        <Box
          sx={{ border: 1, borderStyle: "dashed", borderColor: "divider", borderRadius: "12px", p: 3, display: "flex", flexDirection: "column", justifyContent: "center", gap: 1 }}
        >
          <Typography variant="overline" color="text.secondary">Good to know</Typography>
          <Typography variant="body2" color="text.secondary">
            Only the <b style={{ fontFamily: FONT_MONO }}>rel="me" Checker</b> talks to a server (it has to fetch pages for you). Every other tool never uploads your data.
          </Typography>
        </Box>
      </Box>
    </Container>
  );
}
