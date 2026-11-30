import { handleGroundNetlifyEvent } from "../ground-breakers-netlify.mjs";
import { createGroundNetlifyGateway } from "../ground-breakers-netlify-gateway.mjs";
import { isApprovedGroundBreakersEnvironment } from "../isolated-preview-projects.mjs";

export const handler = event => isApprovedGroundBreakersEnvironment(process.env)
  ? handleGroundNetlifyEvent(event, { gateway: createGroundNetlifyGateway() })
  : { statusCode: 503, headers: { "Cache-Control": "no-store" }, body: "Preview is not configured." };
