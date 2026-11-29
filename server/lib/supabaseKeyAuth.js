// TEAM P01 | STEP P01-013 | Review this file, then remove this marker only.
/**
 * Validate API-key authentication for Supabase Edge Function requests.
 * New sb_* API keys belong in the apikey header. Legacy JWT keys may still
 * arrive as an Authorization bearer token during the migration window.
 */
export function isSupabaseApiKeyAuthorized(request, expectedKey) {
    const expected = String(expectedKey ?? '').trim();
    if (!expected) return false;

    const apiKey = String(request.headers.get('apikey') ?? '').trim();
    if (apiKey) return apiKey === expected;

    if (expected.startsWith('eyJ')) {
        const authorization = String(request.headers.get('authorization') ?? '').trim();
        const match = authorization.match(/^Bearer\s+(.+)$/i);
        return Boolean(match && match[1] === expected);
    }

    return false;
}
