import { handleGroundNetlifyEvent } from "../ground-breakers-netlify.mjs";
import { createGroundNetlifyGateway } from "../ground-breakers-netlify-gateway.mjs";

export const handler = event => handleGroundNetlifyEvent(event, { gateway: createGroundNetlifyGateway() });
