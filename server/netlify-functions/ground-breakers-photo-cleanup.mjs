import { sweepGroundPhotos } from "../ground-breakers-netlify.mjs";
import { isApprovedGroundBreakersEnvironment } from "../isolated-preview-projects.mjs";

// Scheduled (see netlify.toml): removes photos from abandoned quote uploads and records that cleanup ran.
export const handler = async () => {
  if (!isApprovedGroundBreakersEnvironment(process.env) || process.env.GB_CONTACT_ENABLED !== "true") {
    return { statusCode: 204, body: "" };
  }
  try {
    await sweepGroundPhotos();
    return { statusCode: 200, body: "" };
  } catch {
    console.error("Ground Breakers scheduled photo cleanup failed.");
    return { statusCode: 500, body: "" };
  }
};
