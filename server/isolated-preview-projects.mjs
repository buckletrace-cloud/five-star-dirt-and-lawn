export const BBB_TEST_URL = "https://zjpyzzewgpffjjsjsypy.supabase.co";
export const GROUND_BREAKERS_TEST_URL = "https://zsnjuqipjzvfzidxokaw.supabase.co";
// Live pairing: the main Ground Breakers project, with BBB owners signing in through the Five Star project.
export const BBB_PRODUCTION_OWNER_URL = "https://gffdczcokrhhkrpubacx.supabase.co";
export const GROUND_BREAKERS_PRODUCTION_URL = "https://gnfpdjrdrktnqeuoided.supabase.co";

export function isIsolatedPreviewEnvironment(env) {
  return env.BBB_OWNER_AUTH_URL === BBB_TEST_URL && env.GB_SUPABASE_URL === GROUND_BREAKERS_TEST_URL;
}

export function isProductionEnvironment(env) {
  return env.BBB_OWNER_AUTH_URL === BBB_PRODUCTION_OWNER_URL && env.GB_SUPABASE_URL === GROUND_BREAKERS_PRODUCTION_URL;
}

// The Ground Breakers server only runs on one of the two exact pairings; a mixed or unknown setup is refused.
export function isApprovedGroundBreakersEnvironment(env) {
  return isIsolatedPreviewEnvironment(env) || isProductionEnvironment(env);
}
