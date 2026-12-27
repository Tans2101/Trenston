import fs from "node:fs";
import path from "node:path";

const SITE = "https://www.trenston.com";
const pages = JSON.parse(fs.readFileSync(new URL("./src/lib/pages.json", import.meta.url), "utf8"));
const safe = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const WHO = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE}/#org`, name: "Trenston", url: `${SITE}/`, logo: `${SITE}/icon-512.png`, description: "Where people in the Philippines give things they no longer use to someone who needs them, for free.",
      email: "tansherdhawan@gmail.com", address: { "@type": "PostalAddress", addressLocality: "Taguig", addressCountry: "PH" }, areaServed: "PH",
      founder: { "@type": "Person", name: "Tansher Dhawan", url: `${SITE}/about`, sameAs: ["https://www.linkedin.com/in/tansherdhawan/"] },
      sameAs: ["https://www.linkedin.com/company/trenston/", "https://www.instagram.com/usetrenston/"] },
    { "@type": "WebSite", "@id": `${SITE}/#site`, name: "Trenston", url: `${SITE}/`, publisher: { "@id": `${SITE}/#org` }, inLanguage: "en-PH" },
  ],
};

/** After a build, give each public page its own title, description and address, so search engines and link previews
 *  don't see the same page everywhere. app.html serves everything else, such as items, and claims no address. */
export default function search() {
  let out;
  return {
    name: "search-pages",
    apply: "build",
    configResolved(c) { out = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      const base = fs.readFileSync(path.join(out, "index.html"), "utf8");
      fs.writeFileSync(path.join(out, "app.html"), base);
      const open = Object.entries(pages).filter(([, p]) => !p.private);
      for (const [url, p] of open) {
        const html = base
          .replace(/<title>.*?<\/title>/, `<title>${safe(p.title)}</title>`)
          .replace(/(<meta name="description" content=")[^"]*/, `$1${safe(p.about)}`)
          .replace(/(<meta property="og:title" content=")[^"]*/, `$1${safe(url === "/" ? "Give it to someone who needs it" : p.title)}`)
          .replace(/(<meta property="og:description" content=")[^"]*/, `$1${safe(p.about)}`)
          .replace("</head>", `  <link rel="canonical" href="${SITE}${url}" />\n    <meta property="og:url" content="${SITE}${url}" />\n${["/", "/about"].includes(url) ? `    <script type="application/ld+json">${JSON.stringify(WHO)}</script>\n` : ""}  </head>`)
          .replace("<body>", `<body>\n    <noscript><h1>${safe(p.title)}</h1><p>${safe(p.about)}</p></noscript>`);
        fs.writeFileSync(path.join(out, url === "/" ? "index.html" : `${url.slice(1)}.html`), html);
      }
      const day = new Date().toISOString().slice(0, 10);
      fs.writeFileSync(path.join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${open.map(([u]) => `  <url><loc>${SITE}${u}</loc><lastmod>${day}</lastmod></url>`).join("\n")}\n</urlset>\n`);
    },
  };
}
