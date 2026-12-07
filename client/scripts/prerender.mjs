import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { createServer } from "vite";

if (!process.env.NODE_ENV) process.env.NODE_ENV = "production";

const CLIENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_DIR = path.join(CLIENT_DIR, "dist");
const SITE_URL = (process.env.VITE_SITE_URL || "https://0x00space.vercel.app").replace(/\/$/, "");
const STATIC_ROUTES = [
  "/",
  "/videos",
  "/materials",
  "/events",
  "/guides",
  "/seeds",
  "/about",
  "/faq",
  "/contacts",
  "/privacy",
];

const [{ default: React }, { renderToPipeableStream }, { QueryClient, QueryClientProvider }] =
  await Promise.all([import("react"), import("react-dom/server"), import("@tanstack/react-query")]);

const vite = await createServer({
  configFile: path.join(CLIENT_DIR, "vite.config.js"),
  root: CLIENT_DIR,
  mode: "production",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const [
    { AppRoutes },
    { SeoContext },
    { MemoryRouter },
    { videoSchema },
    { LATEST_VIDEOS_QUERY_KEY },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/App.jsx"),
    vite.ssrLoadModule("/src/components/SeoContext.js"),
    vite.ssrLoadModule("react-router-dom"),
    vite.ssrLoadModule("/src/lib/schemas.js"),
    vite.ssrLoadModule("/src/services/api.js"),
  ]);
  const template = await readFile(path.join(DIST_DIR, "index.html"), "utf8");
  const videos = await loadVideos(videoSchema);
  const routes = [
    ...STATIC_ROUTES.map((route) => ({ route })),
    ...videos.map((video) => ({ route: `/videos/${video.video_id}`, video })),
  ];

  for (const { route, video } of routes) {
    const seoState = { current: null };
    const queryClient = new QueryClient();
    queryClient.setQueryData(LATEST_VIDEOS_QUERY_KEY, videos);
    if (video) {
      queryClient.setQueryData(["video", video.video_id], {
        video,
        related: videos.filter((item) => item.video_id !== video.video_id).slice(0, 3),
      });
    }
    const app = React.createElement(
      MemoryRouter,
      { initialEntries: [route] },
      React.createElement(
        SeoContext.Provider,
        { value: seoState },
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(AppRoutes),
        ),
      ),
    );
    const markup = await renderApp(app);

    if (!seoState.current) {
      throw new Error(`SEO metadata was not rendered for route ${route}`);
    }
    if (markup.includes("Нет подключения к интернету.")) {
      throw new Error(`Offline notice was rendered while prerendering ${route}`);
    }

    const html = injectPage(template, markup, seoState.current);
    if (route === "/") {
      await writeFile(path.join(DIST_DIR, "index.html"), html);
    } else {
      const routeDir = path.join(DIST_DIR, route.slice(1));
      await mkdir(routeDir, { recursive: true });
      await writeFile(path.join(routeDir, "index.html"), html);
    }
    queryClient.clear();
  }
  await writeSitemap(videos);
} finally {
  await vite.close();
}

async function loadVideos(videoSchema) {
  const apiBase = (process.env.VITE_API_BASE_URL || `${SITE_URL}/api`).replace(/\/$/, "");
  try {
    const response = await globalThis.fetch(`${apiBase}/youtube/latest?limit=50`, {
      signal: globalThis.AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      throw new Error(`Video API returned HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!Array.isArray(data)) {
      throw new Error("Video API returned a non-array response");
    }

    return data.flatMap((item) => {
      const parsed = videoSchema.safeParse(item);
      if (!parsed.success || !/^[A-Za-z0-9_-]{11}$/.test(parsed.data?.video_id || "")) {
        warn("Skipping invalid video record while prerendering SEO pages.");
        return [];
      }
      if (!Number.isFinite(Date.parse(parsed.data.published_at))) {
        warn(`Skipping video ${parsed.data.video_id}: invalid published_at date.`);
        return [];
      }
      return [parsed.data];
    });
  } catch (error) {
    warn(
      `Could not fetch videos for prerendering; static pages will still be generated. ${error.message}`,
    );
    return [];
  }
}

function warn(message) {
  process.stderr.write(`${message}\n`);
}

function renderApp(app) {
  return new Promise((resolve, reject) => {
    let markup = "";
    let stream;
    stream = renderToPipeableStream(app, {
      onAllReady() {
        const output = new PassThrough();
        output.on("data", (chunk) => {
          markup += chunk.toString();
        });
        output.on("error", reject);
        output.on("end", () => resolve(markup));
        stream.pipe(output);
      },
      onShellError: reject,
    });
  });
}

function injectPage(template, markup, seo) {
  const rootPattern = /<div id="root">[\s\S]*?<\/div>/;
  if (!rootPattern.test(template)) {
    throw new Error("Vite output is missing the #root element");
  }
  let html = template.replace(rootPattern, `<div id="root">${markup}</div>`);
  const canonical = new URL(seo.path, `${SITE_URL}/`).href;
  const robots = seo.noindex
    ? "noindex, nofollow"
    : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  const metadata = [
    ["title", seo.title, /<title\b[^>]*>[\s\S]*?<\/title>/i],
    ["description", seo.description, /<meta\b(?=[^>]*\bname=["']description["'])[^>]*>/i, "name"],
    ["robots", robots, /<meta\b(?=[^>]*\bname=["']robots["'])[^>]*>/i, "name"],
    ["og:title", seo.title, /<meta\b(?=[^>]*\bproperty=["']og:title["'])[^>]*>/i, "property"],
    [
      "og:description",
      seo.description,
      /<meta\b(?=[^>]*\bproperty=["']og:description["'])[^>]*>/i,
      "property",
    ],
    ["og:type", seo.type, /<meta\b(?=[^>]*\bproperty=["']og:type["'])[^>]*>/i, "property"],
    ["og:url", canonical, /<meta\b(?=[^>]*\bproperty=["']og:url["'])[^>]*>/i, "property"],
    ["og:image", seo.image, /<meta\b(?=[^>]*\bproperty=["']og:image["'])[^>]*>/i, "property"],
    ["twitter:title", seo.title, /<meta\b(?=[^>]*\bname=["']twitter:title["'])[^>]*>/i, "name"],
    [
      "twitter:description",
      seo.description,
      /<meta\b(?=[^>]*\bname=["']twitter:description["'])[^>]*>/i,
      "name",
    ],
    ["twitter:image", seo.image, /<meta\b(?=[^>]*\bname=["']twitter:image["'])[^>]*>/i, "name"],
  ];

  for (const [name, content, pattern, attribute = "name"] of metadata) {
    const tag =
      name === "title"
        ? `<title>${escapeHtml(content)}</title>`
        : `<meta ${attribute}="${name}" content="${escapeHtml(content)}" />`;
    html = replaceOrInsert(html, pattern, tag);
  }

  const canonicalTag = `<link rel="canonical" href="${escapeHtml(canonical)}" />`;
  html = replaceOrInsert(html, /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/i, canonicalTag);

  if (seo.structuredData) {
    const jsonLd = JSON.stringify(seo.structuredData).replace(/</g, "\\u003c");
    html = html.replace(
      "</head>",
      `  <script type="application/ld+json" data-prerender-seo="true">${jsonLd}</script>\n  </head>`,
    );
  }
  return html;
}

function replaceOrInsert(html, pattern, tag) {
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace("</head>", `  ${tag}\n  </head>`);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function writeSitemap(videos) {
  const urls = STATIC_ROUTES.map(
    (route) => `  <url><loc>${escapeXml(new URL(route, `${SITE_URL}/`).href)}</loc></url>`,
  );
  for (const video of videos) {
    const pageUrl = new URL(`/videos/${video.video_id}`, `${SITE_URL}/`).href;
    const publicationDate = new Date(video.published_at).toISOString();
    const description = String(video.description || video.title).slice(0, 2048);
    urls.push(
      [
        "  <url>",
        `    <loc>${escapeXml(pageUrl)}</loc>`,
        "    <video:video>",
        `      <video:thumbnail_loc>${escapeXml(video.thumbnail_url)}</video:thumbnail_loc>`,
        `      <video:title>${escapeXml(String(video.title).slice(0, 100))}</video:title>`,
        `      <video:description>${escapeXml(description)}</video:description>`,
        `      <video:player_loc allow_embed="yes">https://www.youtube.com/embed/${video.video_id}</video:player_loc>`,
        `      <video:publication_date>${publicationDate}</video:publication_date>`,
        ...(Number.isInteger(video.duration_seconds) && video.duration_seconds > 0
          ? [`      <video:duration>${video.duration_seconds}</video:duration>`]
          : []),
        "    </video:video>",
        "  </url>",
      ].join("\n"),
    );
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
  await writeFile(path.join(DIST_DIR, "sitemap.xml"), xml);
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
