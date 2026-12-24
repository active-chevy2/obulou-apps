import React, { useRef, useState } from "react";
import { Box, Typography, alpha } from "@mui/material";
import UploadFileRounded from "@mui/icons-material/UploadFileRounded";

export function Dropzone({ onFiles, accept, multiple = true, title, hint, testId, accent = "#38bdf8", children }) {
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);

  const handle = (list) => {
    const files = Array.from(list || []);
    if (files.length) onFiles(files);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <Box
      data-testid={testId}
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current && inputRef.current.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current && inputRef.current.click()}
      onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { e.preventDefault(); setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer && e.dataTransfer.files); }}
      sx={{
        cursor: "pointer",
        p: { xs: 3, md: 5 },
        borderRadius: "14px",
        border: "2px dashed",
        borderColor: over ? accent : "divider",
        bgcolor: over ? alpha(accent, 0.1) : "transparent",
        transition: "border-color .2s ease, background-color .2s ease",
        "&:hover, &:focus-visible": { borderColor: accent, outline: "none" },
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 1,
      }}
    >
      <input ref={inputRef} type="file" hidden multiple={multiple} accept={accept} data-testid={`${testId}-input`} onChange={(e) => handle(e.target.files)} />
      <UploadFileRounded sx={{ fontSize: 36, color: accent }} />
      <Typography variant="h6">{title}</Typography>
      <Typography variant="body2" color="text.secondary">{hint}</Typography>
      {children && (
        <Box onClick={(e) => e.stopPropagation()} sx={{ mt: 1.5, display: "flex", gap: 1, flexWrap: "wrap" }}>
          {children}
        </Box>
      )}
    </Box>
  );
}
