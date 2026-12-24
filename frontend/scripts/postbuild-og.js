/* Writes one index.html per tool route into build/ with route-specific Open Graph tags. */
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const buildDir = process.env.BUILD_PATH ? path.resolve(process.env.BUILD_PATH) : path.join(__dirname, "..", "build");
const tools = require("../src/tools-meta.json");
const site = (process.env.REACT_APP_SITE_URL || "").replace(/\/$/, "");
const baseHtml = fs.readFileSync(path.join(buildDir, "index.html"), "utf8");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const setMeta = (html, attr, key, value) =>
  html.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`), (_, a, b) => `${a}${esc(value)}${b}`);

for (const tool of tools) {
  const title = `${tool.title} | Obulou Apps`;
  const url = `${site}${tool.route}`;
  let html = baseHtml.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = setMeta(html, "name", "description", tool.ogDescription);
  html = setMeta(html, "property", "og:title", title);
  html = setMeta(html, "property", "og:description", tool.ogDescription);
  html = setMeta(html, "property", "og:url", url);
  html = setMeta(html, "name", "twitter:title", title);
  html = setMeta(html, "name", "twitter:description", tool.ogDescription);
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
  const dir = path.join(buildDir, tool.route.replace(/^\//, ""));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
  console.log(`og: ${tool.route}/index.html`);
}
