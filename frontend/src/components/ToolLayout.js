import React from "react";
import { Box, Chip, Container, Typography, alpha } from "@mui/material";
import { findTool, TOOLS } from "../toolIcons";

export function ToolLayout({ toolId, children, maxWidth = "lg", note }) {
  const tool = TOOLS.find((t) => t.id === toolId) || findTool("");
  return (
    <Container maxWidth={maxWidth} sx={{ pt: { xs: 3, md: 5 }, pb: 2 }} data-testid={`tool-page-${toolId}`}>
      <Box className="no-print" sx={{ mb: 4, pl: 2.5, borderLeft: 4, borderColor: (t) => (t.palette.mode === "dark" ? tool.accentDark : tool.accent) }}>
        <Typography variant="overline" sx={{ color: (t) => (t.palette.mode === "dark" ? tool.accentDark : tool.accent) }}>
          {tool.badge}
        </Typography>
        <Typography variant="h3" component="h1" sx={{ fontSize: { xs: "1.8rem", md: "2.4rem" }, mb: 1 }}>
          {tool.title}
        </Typography>
        <Typography color="text.secondary" sx={{ maxWidth: 720, fontSize: { xs: "0.9rem", md: "1rem" } }}>
          {tool.description}
        </Typography>
        {note && (
          <Chip size="small" label={note} sx={{ mt: 1.5, bgcolor: alpha(tool.accent, 0.12), border: `1px solid ${alpha(tool.accent, 0.4)}` }} />
        )}
      </Box>
      {children}
    </Container>
  );
}
