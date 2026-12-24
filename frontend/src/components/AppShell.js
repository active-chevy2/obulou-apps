import React, { useState } from "react";
import { Link as RouterLink, Outlet, useLocation } from "react-router-dom";
import {
  AppBar, Box, Button, Container, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Link,
  ListItemIcon, ListItemText, Menu, MenuItem, Toolbar, Tooltip, Typography, alpha, useMediaQuery, useTheme,
} from "@mui/material";
import AppsRounded from "@mui/icons-material/AppsRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import DarkModeRounded from "@mui/icons-material/DarkModeRounded";
import LightModeRounded from "@mui/icons-material/LightModeRounded";
import BrightnessAutoRounded from "@mui/icons-material/BrightnessAutoRounded";
import InstallMobileRounded from "@mui/icons-material/InstallMobileRounded";
import { TOOLS, findTool } from "../toolIcons";
import { useColorMode } from "../ColorModeContext";
import { usePwaInstall } from "../usePwaInstall";
import { FONT_HEAD, FONT_MONO } from "../theme";

const MODE_ICON = { system: BrightnessAutoRounded, light: LightModeRounded, dark: DarkModeRounded };

function ThemeToggle() {
  const { mode, cycle } = useColorMode();
  const Icon = MODE_ICON[mode];
  return (
    <Tooltip title={`Theme: ${mode} (click to change)`}>
      <IconButton data-testid="theme-toggle-button" onClick={cycle} aria-label={`Theme: ${mode}`}>
        <Icon />
      </IconButton>
    </Tooltip>
  );
}

function InstallButton() {
  const { canPrompt, installed, ios, install } = usePwaInstall();
  const [open, setOpen] = useState(false);
  const compact = useMediaQuery((t) => t.breakpoints.down("sm"));
  if (installed) return null;
  const onClick = () => (canPrompt ? install() : setOpen(true));
  return (
    <>
      {compact ? (
        <Tooltip title="Install app">
          <IconButton data-testid="pwa-install-button" onClick={onClick} aria-label="Install app">
            <InstallMobileRounded />
          </IconButton>
        </Tooltip>
      ) : (
        <Button data-testid="pwa-install-button" size="small" variant="outlined" startIcon={<InstallMobileRounded />} onClick={onClick}>
          Install app
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} data-testid="pwa-install-dialog">
        <DialogTitle>Install Obulou Apps</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {ios
              ? "On iPhone or iPad, tap the Share button in Safari, then choose \"Add to Home Screen\"."
              : "Use your browser's menu and choose \"Install app\" (Chrome / Edge) or \"Add to Home Screen\" (Android). Installing needs HTTPS and a supported browser."}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function ToolSwitcher() {
  const [anchor, setAnchor] = useState(null);
  return (
    <>
      <Tooltip title="Switch app">
        <IconButton data-testid="tool-switcher-button" onClick={(e) => setAnchor(e.currentTarget)} aria-label="Switch app">
          <AppsRounded />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} slotProps={{ paper: { sx: { bgcolor: "background.paper", minWidth: 260 } } }}>
        <MenuItem component={RouterLink} to="/" onClick={() => setAnchor(null)} data-testid="tool-switcher-home">
          <ListItemIcon><AppsRounded fontSize="small" /></ListItemIcon>
          <ListItemText>All apps</ListItemText>
        </MenuItem>
        {TOOLS.map(({ id, route, title, Icon, accent }) => (
          <MenuItem key={id} component={RouterLink} to={route} onClick={() => setAnchor(null)} data-testid={`tool-switcher-${id}`}>
            <ListItemIcon><Icon fontSize="small" sx={{ color: accent }} /></ListItemIcon>
            <ListItemText>{title}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function Brand() {
  return (
    <Link
      component={RouterLink}
      to="/"
      underline="none"
      color="inherit"
      data-testid="brand-link"
      sx={{ display: "flex", alignItems: "center", gap: 1.25, fontFamily: FONT_HEAD, fontWeight: 700, fontSize: "1.15rem", letterSpacing: "-0.02em" }}
    >
      <Box sx={{ width: 30, height: 30, borderRadius: "8px", bgcolor: "primary.main", color: "primary.contrastText", display: "grid", placeItems: "center" }}>
        <AppsRounded sx={{ fontSize: 19 }} />
      </Box>
      Obulou Apps
    </Link>
  );
}

function Header() {
  const { pathname } = useLocation();
  const tool = findTool(pathname);
  return (
    <AppBar position="sticky" className="no-print" data-testid="app-header">
      <Toolbar sx={{ gap: 1, minHeight: 64 }}>
        {tool ? (
          <>
            <Button component={RouterLink} to="/" startIcon={<ArrowBackRounded />} color="inherit" data-testid="back-to-launcher-button" sx={{ mr: { xs: 0, sm: 1 }, minWidth: 0 }}>
              <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>Launcher</Box>
            </Button>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flex: 1 }}>
              <tool.Icon sx={{ color: (t) => (t.palette.mode === "dark" ? tool.accentDark : tool.accent) }} />
              <Typography variant="h6" noWrap data-testid="tool-header-title" sx={{ fontSize: { xs: "1rem", sm: "1.15rem" } }}>
                {tool.title}
              </Typography>
            </Box>
          </>
        ) : (
          <Box sx={{ flex: 1 }}><Brand /></Box>
        )}
        <InstallButton />
        <ToolSwitcher />
        <ThemeToggle />
      </Toolbar>
    </AppBar>
  );
}

function Footer() {
  const theme = useTheme();
  return (
    <Box component="footer" className="no-print" data-testid="app-footer" sx={{ mt: 8, borderTop: 1, borderColor: "divider", bgcolor: alpha(theme.palette.background.paper, 0.6) }}>
      <Container maxWidth="lg" sx={{ py: 4, display: "flex", flexDirection: { xs: "column", md: "row" }, gap: 2, justifyContent: "space-between" }}>
        <Box>
          <Typography variant="overline" color="text.secondary">Obulou Apps · apps.obulou.com</Typography>
          <Typography variant="body2" color="text.secondary">
            Zero telemetry. Tools run in your browser. Installable and offline-ready.
          </Typography>
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
          {TOOLS.map((t) => (
            <Link key={t.id} component={RouterLink} to={t.route} underline="hover" color="text.secondary" variant="body2" sx={{ fontFamily: FONT_MONO, fontSize: "0.78rem" }}>
              {t.title}
            </Link>
          ))}
        </Box>
      </Container>
    </Box>
  );
}

export default function AppShell() {
  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Header />
      <Box component="main" sx={{ flex: 1 }}>
        <Outlet />
      </Box>
      <Footer />
    </Box>
  );
}
