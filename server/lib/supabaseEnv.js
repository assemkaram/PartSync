// TEAM P01 | STEP P01-012 | Review this file, then remove this marker only.
/**
 * Central Supabase environment reader. New API keys are preferred; legacy
 * anon/service_role JWT keys remain supported during migration.
 */
export function readSupabaseConfig(env = process.env) {
    return {
        url: String(env.SUPABASE_URL ?? '').trim().replace(/\/+$/, ''),
        publishableKey: String(env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY ?? '').trim(),
        secretKey: String(env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
    };
}

/** Build API-key headers without treating new sb_* keys as JWT access tokens. */
export function supabaseApiKeyHeaders(apiKey, { accessToken } = {}) {
    const key = String(apiKey ?? '').trim();
    const headers = { apikey: key };
    if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
    } else if (key.startsWith('eyJ')) {
        // Legacy anon/service_role keys are JWTs and also act as bearer tokens.
        headers.Authorization = `Bearer ${key}`;
    }
    return headers;
}
