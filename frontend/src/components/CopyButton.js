import React, { useRef, useState } from "react";
import { Button } from "@mui/material";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import { copyText } from "../lib/clipboard";

export function CopyButton({ text, label = "Copy", getText, size = "small", variant = "outlined", ...rest }) {
  const [state, setState] = useState("idle");
  const timer = useRef(0);

  const onClick = async () => {
    const ok = await copyText(getText ? getText() : text);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 1500);
  };

  return (
    <Button
      size={size}
      variant={variant}
      color={state === "copied" ? "success" : state === "failed" ? "error" : "primary"}
      startIcon={state === "copied" ? <CheckRounded /> : <ContentCopyRounded />}
      onClick={onClick}
      {...rest}
    >
      {state === "copied" ? "Copied!" : state === "failed" ? "Failed" : label}
    </Button>
  );
}
