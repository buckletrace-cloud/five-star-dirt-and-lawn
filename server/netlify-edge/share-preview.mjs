// Link previews: when a portal link such as https://bbblogistics.org/?page=load-log is shared,
// apps like Facebook, iMessage and Slack read the page's share tags without running any JavaScript.
// This swaps the default BBB Logistics tags in index.html for the portal named by ?page=.
import { LOAD_LOG_DOMAIN, isLoadLogHost } from "../load-log-domain.mjs";

const SITE = "https://bbblogistics.org";

const PORTALS = {
  loadLog: {
    title: "BBB Load Log",
    description: "Log loads from your phone. Weights, PIDs and haul times, totaled for you.",
    image: "/assets/share-load-log.jpg",
  },
  groundBreakers: {
    title: "Ground Breakers Construction LLC",
    description: "Ground Breakers Construction LLC portal.",
    image: "/assets/share-ground-breakers.jpg",
  },
  fiveStar: {
    title: "Five Star Dirt and Lawn",
    description: "Five Star Dirt and Lawn portal.",
    image: "/assets/share-five-star.jpg",
  },
};

const PAGES = {
  "load-log": "loadLog", "load-sign-in": "loadLog", "load-sign-up": "loadLog",
  "ground-breakers": "groundBreakers", "ground-breakers-login": "groundBreakers",
  "five-star": "fiveStar", "five-star-crew": "fiveStar",
};

const escape = value => value.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// On the Load Log's own domain, every page is the Load Log and its home has no ?page=.
export function sharePreviewTags(page, site = SITE, loadLogSite = false) {
  if (loadLogSite) page = PAGES[page] === "loadLog" ? page : "load-log";
  const portal = PORTALS[PAGES[page]];
  if (!portal) return null;
  const title = escape(portal.title), description = escape(portal.description);
  const path = loadLogSite && page === "load-log" ? "/" : `/?page=${encodeURIComponent(page)}`;
  const url = escape(site + path), image = escape(site + portal.image);
  return [
    "<!-- share-preview:start -->",
    `<meta name="description" content="${description}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${loadLogSite ? "BBB Load Log" : "BBB Logistics"}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${image}">`,
    "<!-- share-preview:end -->",
  ].join("\n  ");
}

export function applySharePreview(html, page, site = SITE, loadLogSite = false) {
  const tags = sharePreviewTags(page, site, loadLogSite);
  if (!tags) return html;
  const start = html.indexOf("<!-- share-preview:start");
  const endMarker = "<!-- share-preview:end -->";
  const end = html.indexOf(endMarker, start);
  if (start < 0 || end < 0) return html;
  let result = html.slice(0, start) + tags + html.slice(end + endMarker.length);
  if (loadLogSite) result = result.replace("<title>BBB Logistics</title>", "<title>BBB Load Log</title>");
  return result;
}

export default async function sharePreview(request, context) {
  const url = new URL(request.url);
  const page = url.searchParams.get("page") || "";
  const loadLogSite = isLoadLogHost(url.hostname);
  if ((!PAGES[page] && !loadLogSite) || !["GET", "HEAD"].includes(request.method)) return;
  const response = await context.next();
  if (!(response.headers.get("content-type") || "").includes("text/html")) return response;
  const site = loadLogSite ? `https://${LOAD_LOG_DOMAIN}` : SITE;
  const html = applySharePreview(await response.text(), page, site, loadLogSite);
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  return new Response(request.method === "HEAD" ? null : html, { status: response.status, headers });
}

// Only link-preview bots and crawlers read these tags (people's browsers run app.js, which sets the
// title itself). Matching on Netlify's user-agent category keeps the edge function off ordinary visits,
// so the home page is served straight from the CDN for people. If the category header were ever
// missing, bots would simply get the default BBB Logistics tags already in index.html.
export const config = {
  path: ["/", "/index.html"],
  header: { "netlify-agent-category": "page-preview|crawler|ai-agent|tooling|other" },
  onError: "bypass",
};
