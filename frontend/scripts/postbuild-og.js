/* Writes one index.html per tool route into build/ with route-specific Open Graph tags,
   and updates sitemap.xml / robots.txt to match REACT_APP_SITE_URL when set. */
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const buildDir = process.env.BUILD_PATH
  ? path.resolve(process.env.BUILD_PATH)
  : path.join(__dirname, "..", "build");
const tools = require("../src/tools-meta.json");
const site = (process.env.REACT_APP_SITE_URL || "").replace(/\/$/, "");
const baseHtml = fs.readFileSync(path.join(buildDir, "index.html"), "utf8");

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const setMeta = (html, attr, key, value) =>
  html.replace(
    new RegExp(
      `(<meta\\s+${attr}=["']?${key}["']?\\s+content=)(?:"[^"]*"|'[^']*'|[^\\s>]+)`
    ),
    (_, prefix) => `${prefix}"${esc(value)}"`
  );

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
  if (site) {
    html = setMeta(html, "property", "og:image", `${site}/og-image.png`);
    html = setMeta(html, "name", "twitter:image", `${site}/og-image.png`);
  }
  html = html.replace(
    /(<link\s+rel=["']?canonical["']?\s+href=)(?:"[^"]*"|'[^']*'|[^\s>]+)/,
    (_, prefix) => `${prefix}"${esc(url)}"`
  );
  const dir = path.join(buildDir, tool.route.replace(/^\//, ""));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
  console.log(`og: ${tool.route}/index.html`);
}

if (site) {
  const routes = ["/", ...tools.map((t) => t.route)];
  const sitemap =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    routes.map((route) => `  <url><loc>${esc(site + route)}</loc></url>`).join("\n") +
    `\n</urlset>\n`;
  fs.writeFileSync(path.join(buildDir, "sitemap.xml"), sitemap);

  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`;
  fs.writeFileSync(path.join(buildDir, "robots.txt"), robots);
  console.log(`seo: sitemap.xml and robots.txt -> ${site}`);
}
