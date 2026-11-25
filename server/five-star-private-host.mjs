import { createFiveStarPrivateServer, fiveStarPhotoDependencies } from "./five-star-private-routes.mjs";
import { fiveStarContactDependencies } from "./ground-breakers-contact-adapter.mjs";
import { reconcileFiveStarPhotos } from "./ground-breakers-photo-cleanup.mjs";

const sweepInterval = 5 * 60 * 1000;
const maxSweepAge = 15 * 60 * 1000;

// The host must supply a real, non-bypassable gateway adapter; browser headers are not an identity.
export function createFiveStarPrivateHost(options = {}) {
  const { enabled, projectUrl, anonKey, serviceKey, siteKey, captchaApiKey, createClient, gateway,
    verifyFetch = fetch, now = Date.now } = options;
  if (enabled !== true || typeof gateway?.authorizeIncoming !== "function" ||
      typeof gateway?.reserveAttempt !== "function" || typeof createClient !== "function" ||
      typeof now !== "function") throw new Error("Five Star private host is not configured.");
  const settings = { enabled: true, projectUrl, anonKey, serviceKey, siteKey, captchaApiKey,
    createClient, privateBucket: "Quote Photos", verifyFetch };
  const photos = fiveStarPhotoDependencies(settings);
  if (!photos.enabled) throw new Error("Five Star photo access is not configured.");
  let lastSweep = null, sweepRunning = false, server = null, timer = null, generation = 0;
  const cleanupReady = () => {
    const age = now() - lastSweep;
    return lastSweep !== null && Number.isFinite(age) && age >= 0 && age <= maxSweepAge;
  };
  async function sweep() {
    if (sweepRunning) return false;
    sweepRunning = true;
    const currentGeneration = generation;
    try {
      const client = createClient(projectUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      await reconcileFiveStarPhotos(client, "Quote Photos", new Date(now()));
      if (currentGeneration === generation) lastSweep = now();
      return true;
    } catch (error) {
      if (currentGeneration === generation) lastSweep = null;
      throw error;
    } finally { sweepRunning = false; }
  }
  async function reserveAttempt(request) {
    if (await gateway.reserveAttempt(request) !== true) return false;
    const client = createClient(projectUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const result = await client.rpc("five_star_contact_reserve_attempt");
    if (result.error || typeof result.data !== "boolean") throw new Error("Shared attempt budget unavailable.");
    return result.data;
  }
  const contact = fiveStarContactDependencies({ ...settings, cleanupReady, reserveAttempt });
  if (!contact.enabled) throw new Error("Five Star submission is not configured.");
  const dependencies = { ...photos, enabled: true, contact, cleanupReady,
    authorizeIncoming: request => gateway.authorizeIncoming(request) };
  return {
    cleanupReady,
    async sweep() { return sweep(); },
    async start({ port = 0 } = {}) {
      if (server) throw new Error("Five Star private host is already running.");
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid port.");
      if (await sweep() !== true || !cleanupReady()) throw new Error("Photo cleanup is unavailable.");
      const next = createFiveStarPrivateServer(dependencies);
      await new Promise((resolve, reject) => {
        next.once("error", reject);
        next.listen(port, "127.0.0.1", () => { next.removeListener("error", reject); resolve(); });
      });
      server = next;
      timer = setInterval(() => {
        sweep().catch(() => console.error("Five Star photo cleanup unavailable."));
      }, sweepInterval);
      return next.address();
    },
    async stop() {
      if (timer) { clearInterval(timer); timer = null; }
      const current = server; server = null; lastSweep = null; generation++;
      if (current) await new Promise((resolve, reject) => current.close(error => error ? reject(error) : resolve()));
    }
  };
}
