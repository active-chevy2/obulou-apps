import { createTheme, alpha } from "@mui/material/styles";

export const FONT_HEAD = '"Space Grotesk", "Plus Jakarta Sans", sans-serif';
export const FONT_BODY = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
export const FONT_MONO = '"JetBrains Mono", "Fira Code", "Roboto Mono", monospace';

const TOKENS = {
  dark: {
    bg: "#0b0f17",
    paper: "#111827",
    subtle: "#162032",
    border: "#223249",
    text: "#f8fafc",
    textSecondary: "#94a3b8",
    primary: "#38bdf8",
    primaryDark: "#0284c7",
    contrast: "#04121c",
  },
  light: {
    bg: "#f8fafc",
    paper: "#ffffff",
    subtle: "#f1f5f9",
    border: "#e2e8f0",
    text: "#0f172a",
    textSecondary: "#475569",
    primary: "#0284c7",
    primaryDark: "#0369a1",
    contrast: "#ffffff",
  },
};

export const getTheme = (mode) => {
  const t = TOKENS[mode];
  return createTheme({
    palette: {
      mode,
      primary: { main: t.primary, dark: t.primaryDark, contrastText: t.contrast },
      background: { default: t.bg, paper: t.paper },
      text: { primary: t.text, secondary: t.textSecondary },
      divider: t.border,
      success: { main: mode === "dark" ? "#34d399" : "#059669" },
      warning: { main: mode === "dark" ? "#fbbf24" : "#d97706" },
      error: { main: mode === "dark" ? "#f87171" : "#dc2626" },
      subtle: t.subtle,
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: FONT_BODY,
      h1: { fontFamily: FONT_HEAD, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.08 },
      h2: { fontFamily: FONT_HEAD, fontWeight: 700, letterSpacing: "-0.02em" },
      h3: { fontFamily: FONT_HEAD, fontWeight: 700, letterSpacing: "-0.02em" },
      h4: { fontFamily: FONT_HEAD, fontWeight: 700, letterSpacing: "-0.02em" },
      h5: { fontFamily: FONT_HEAD, fontWeight: 600 },
      h6: { fontFamily: FONT_HEAD, fontWeight: 600 },
      button: { textTransform: "none", fontWeight: 600 },
      overline: { fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.18em", fontSize: "0.72rem" },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: { scrollbarWidth: "thin" },
          "::selection": { backgroundColor: alpha(t.primary, 0.35) },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 8, paddingInline: 18, transition: "transform .15s ease, background-color .2s ease, border-color .2s ease" },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: { backgroundImage: "none", border: `1px solid ${t.border}`, borderRadius: 12 },
        },
      },
      MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
      MuiAppBar: {
        styleOverrides: {
          root: {
            backgroundColor: alpha(t.bg, 0.86),
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            borderBottom: `1px solid ${t.border}`,
            boxShadow: "none",
            color: t.text,
          },
        },
      },
      MuiChip: { styleOverrides: { root: { fontFamily: FONT_MONO, fontSize: "0.72rem", fontWeight: 600, borderRadius: 6 } } },
      MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: alpha(t.subtle, mode === "dark" ? 0.6 : 0.5) } } },
      MuiTooltip: { styleOverrides: { tooltip: { fontSize: "0.75rem" } } },
    },
  });
};
