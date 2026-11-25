import { createProtectedContactHost } from "./protected-contact-host.mjs";
import { createGroundHttpServer } from "./ground-breakers-routes.mjs";
import { groundContactDependencies } from "./ground-breakers-contact-adapter.mjs";
import { groundInboxDependencies } from "./ground-breakers-inbox-adapter.mjs";
import { reconcileGroundPhotos } from "./ground-breakers-photo-cleanup.mjs";
import { groundStaffDependencies } from "./ground-breakers-staff.mjs";

export function createGroundBreakersHost(options = {}) {
  return createProtectedContactHost(options, {
    name: "Ground Breakers", bucket: "ground-breakers-quote-photos",
    reserveRpc: "ground_breakers_contact_reserve_attempt",
    protectedAccess(settings, hostOptions) {
      const inbox = groundInboxDependencies(settings);
      const staffAccess = groundStaffDependencies({ ...settings, enabled: hostOptions.staffEnabled === true,
        timeZone: hostOptions.staffTimeZone });
      if (hostOptions.staffEnabled === true && !staffAccess.enabled) return { enabled: false };
      return { ...inbox, staffAccess };
    },
    contact: groundContactDependencies,
    reconcile: reconcileGroundPhotos, createServer: createGroundHttpServer
  });
}
