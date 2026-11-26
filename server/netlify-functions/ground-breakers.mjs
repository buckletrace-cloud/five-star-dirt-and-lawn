import { handleGroundNetlifyEvent } from "../ground-breakers-netlify.mjs";

export const handler = event => handleGroundNetlifyEvent(event);
