import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CssBaseline, ThemeProvider, useMediaQuery } from "@mui/material";
import { getTheme } from "./theme";

const STORAGE_KEY = "obulou_theme_mode";
const ORDER = ["system", "light", "dark"];
const ColorModeContext = createContext({ mode: "dark", resolved: "dark", cycle: () => {} });

const readStored = () => {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return ORDER.includes(v) ? v : "dark";
  } catch (_) {
    return "dark";
  }
};

export function ColorModeProvider({ children }) {
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const [mode, setMode] = useState(readStored);
  const resolved = mode === "system" ? (prefersDark ? "dark" : "light") : mode;
  const theme = useMemo(() => getTheme(resolved), [resolved]);

  const cycle = useCallback(() => {
    setMode((prev) => {
      const next = ORDER[(ORDER.indexOf(prev) + 1) % ORDER.length];
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch (_) {}
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    document.documentElement.style.colorScheme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme.palette.background.paper);
  }, [resolved, theme]);

  const value = useMemo(() => ({ mode, resolved, cycle }), [mode, resolved, cycle]);

  return (
    <ColorModeContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
}

export const useColorMode = () => useContext(ColorModeContext);
