export const BBB_TEST_URL = "https://zjpyzzewgpffjjsjsypy.supabase.co";
export const GROUND_BREAKERS_TEST_URL = "https://zsnjuqipjzvfzidxokaw.supabase.co";

export function isIsolatedPreviewEnvironment(env) {
  return env.BBB_OWNER_AUTH_URL === BBB_TEST_URL && env.GB_SUPABASE_URL === GROUND_BREAKERS_TEST_URL;
}
