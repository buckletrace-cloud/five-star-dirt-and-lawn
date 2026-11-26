import { createProtectedContactHost } from "./protected-contact-host.mjs";
import { createGroundHttpServer } from "./ground-breakers-routes.mjs";
import { groundContactDependencies } from "./ground-breakers-contact-adapter.mjs";
import { groundInboxDependencies } from "./ground-breakers-inbox-adapter.mjs";
import { reconcileGroundPhotos } from "./ground-breakers-photo-cleanup.mjs";
import { groundStaffDependencies } from "./ground-breakers-staff.mjs";
import { groundLoginDependencies } from "./ground-breakers-login.mjs";
import { createBbbOwnerVerifier, groundOwnerAccountDependencies } from "./ground-breakers-owner-accounts.mjs";
import { groundOwnerDeleteDependencies } from "./ground-breakers-owner-delete.mjs";

export function createGroundBreakersHost(options = {}) {
  return createProtectedContactHost(options, {
    name: "Ground Breakers", bucket: "ground-breakers-quote-photos", allowContactDisabled: true,
    reserveRpc: "ground_breakers_contact_reserve_attempt",
    protectedAccess(settings, hostOptions) {
      if (hostOptions.loginEnabled === true && hostOptions.staffEnabled !== true) return { enabled: false };
      const inbox = groundInboxDependencies(settings);
      const staffAccess = groundStaffDependencies({ ...settings, enabled: hostOptions.staffEnabled === true,
        timeZone: hostOptions.staffTimeZone, pinPepper: hostOptions.pinPepper });
      if (hostOptions.staffEnabled === true && !staffAccess.enabled) return { enabled: false };
      const login = groundLoginDependencies({ ...settings, enabled: hostOptions.loginEnabled === true,
        pinPepper: hostOptions.pinPepper,
        reserveAttempt: typeof hostOptions.gateway?.reserveSignInAttempt === "function"
          ? request => hostOptions.gateway.reserveSignInAttempt(request) : undefined });
      if (hostOptions.loginEnabled === true && !login.enabled) return { enabled: false };
      const ownerVerifier = hostOptions.verifyBbbOwner || createBbbOwnerVerifier({
        ownerAuthUrl: hostOptions.bbbOwnerAuthUrl, ownerAuthPublicKey: hostOptions.bbbOwnerAuthPublicKey,
        createClient: hostOptions.createOwnerClient || hostOptions.createClient
      });
      const ownerAccounts = groundOwnerAccountDependencies({ ...settings, enabled: hostOptions.ownerAccountsEnabled === true,
        verifyBbbOwner: ownerVerifier,
        reserveAttempt: typeof hostOptions.gateway?.reserveOwnerAttempt === "function"
          ? request => hostOptions.gateway.reserveOwnerAttempt(request) : undefined });
      if (hostOptions.ownerAccountsEnabled === true && !ownerAccounts.enabled) return { enabled: false };
      const ownerDelete = groundOwnerDeleteDependencies({ ...settings, enabled: hostOptions.ownerDeleteEnabled === true,
        ownerId: hostOptions.designatedBbbOwnerId, verifyBbbOwner: ownerVerifier,
        reserveAttempt: typeof hostOptions.gateway?.reserveOwnerAttempt === "function"
          ? request => hostOptions.gateway.reserveOwnerAttempt(request) : undefined });
      if (hostOptions.ownerDeleteEnabled === true && !ownerDelete.enabled) return { enabled: false };
      return { ...inbox, staffAccess, login, ownerAccounts, ownerDelete };
    },
    contact: groundContactDependencies,
    reconcile: reconcileGroundPhotos, createServer: createGroundHttpServer
  });
}
