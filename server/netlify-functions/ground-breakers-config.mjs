import { groundBreakersBrowserConfig } from "../ground-breakers-netlify-config.mjs";
import { isApprovedGroundBreakersEnvironment } from "../isolated-preview-projects.mjs";

export const handler = async () => ({
  statusCode: 200,
  headers: {
    "Cache-Control": "no-store",
    "Content-Type": "application/javascript; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  },
  body: groundBreakersBrowserConfig(isApprovedGroundBreakersEnvironment(process.env) ? process.env : {})
});
