const origin = typeof window !== "undefined" ? window.location.origin : "";

export const SITE_URL = (process.env.REACT_APP_SITE_URL || origin).replace(/\/$/, "");
export const API = `${process.env.REACT_APP_BACKEND_URL || ""}/api`;
export const SITE_NAME = "Obulou Apps";
export const SITE_DESCRIPTION =
  "Five privacy-first utilities in one installable PWA: rel=\"me\" Checker, Offline TOTP Viewer, MutaQR, LLM Model Inspector and ExtraChivo.";
