import { createProtectedContactHost } from "./protected-contact-host.mjs";
import { createFiveStarPrivateServer, fiveStarPhotoDependencies } from "./five-star-private-routes.mjs";
import { fiveStarContactDependencies } from "./ground-breakers-contact-adapter.mjs";
import { reconcileFiveStarPhotos } from "./ground-breakers-photo-cleanup.mjs";

export function createFiveStarPrivateHost(options = {}) {
  return createProtectedContactHost(options, {
    name: "Five Star", bucket: "Quote Photos", reserveRpc: "five_star_contact_reserve_attempt",
    protectedAccess: fiveStarPhotoDependencies, contact: fiveStarContactDependencies,
    reconcile: reconcileFiveStarPhotos, createServer: createFiveStarPrivateServer
  });
}
