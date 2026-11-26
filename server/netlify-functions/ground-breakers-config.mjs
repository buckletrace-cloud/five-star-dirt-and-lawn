import { groundBreakersBrowserConfig } from "../ground-breakers-netlify-config.mjs";

export const handler = async () => ({
  statusCode: 200,
  headers: {
    "Cache-Control": "no-store",
    "Content-Type": "application/javascript; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  },
  body: groundBreakersBrowserConfig()
});
