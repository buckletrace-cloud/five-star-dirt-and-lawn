// BBB Load Log's own domain (without "www."), e.g. "bbbloadlog.com". Must match LOAD_LOG_DOMAIN in app.js.
// Empty until the domain is bought and added to the Netlify site.
export const LOAD_LOG_DOMAIN = "";

export function isLoadLogHost(hostname, domain = LOAD_LOG_DOMAIN) {
  return Boolean(domain) && String(hostname || "").toLowerCase().replace(/^www\./, "") === domain;
}
