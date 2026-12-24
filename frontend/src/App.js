import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";
import { ColorModeProvider } from "./ColorModeContext";
import AppShell from "./components/AppShell";
import Launcher from "./pages/Launcher";
import { Seo } from "./components/Seo";
import { TOOLS } from "./toolIcons";

const PAGES = {
  "rel-me-checker": lazy(() => import("./tools/RelMeChecker")),
  totp: lazy(() => import("./tools/TotpViewer")),
  mutaqr: lazy(() => import("./tools/MutaQr")),
  "llm-model-inspector": lazy(() => import("./tools/LlmInspector")),
  extrachivo: lazy(() => import("./tools/ExtraChivo")),
};

const Loading = () => (
  <Box sx={{ display: "grid", placeItems: "center", py: 12 }}>
    <CircularProgress data-testid="page-loading" />
  </Box>
);

export default function App() {
  return (
    <ColorModeProvider>
      <BrowserRouter>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<Launcher />} />
              {TOOLS.map((tool) => {
                const Page = PAGES[tool.id];
                return (
                  <Route
                    key={tool.id}
                    path={tool.route}
                    element={
                      <>
                        <Seo title={tool.title} description={tool.ogDescription} path={tool.route} />
                        <Page />
                      </>
                    }
                  />
                );
              })}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ColorModeProvider>
  );
}
