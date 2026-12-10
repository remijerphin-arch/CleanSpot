export const DEFAULT_SUPABASE_URL = 'https://ojefbqmzbmopewpujlpk.supabase.co';
export const SUPABASE_PROJECT_REF = 'ojefbqmzbmopewpujlpk';

export interface SupabaseClientConfig {
  url: string;
  publishableKey: string;
}

export interface SupabaseServerConfig extends SupabaseClientConfig {
  serviceRoleKey: string;
}

export function getPublicSupabaseConfig(env: Record<string, string | undefined> = process.env): SupabaseClientConfig {
  const url =
    env.NEXT_PUBLIC_SUPABASE_URL ??
    env.EXPO_PUBLIC_SUPABASE_URL ??
    env.SUPABASE_URL ??
    DEFAULT_SUPABASE_URL;

  const publishableKey =
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
    env.SUPABASE_PUBLISHABLE_KEY ??
    '';

  return { url, publishableKey };
}

export function getServerSupabaseConfig(env: Record<string, string | undefined> = process.env): SupabaseServerConfig {
  if (typeof window !== 'undefined') {
    throw new Error('SECURITY VIOLATION: Server Supabase configuration must never be accessed in browser/client code.');
  }
  const pub = getPublicSupabaseConfig(env);
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  return {
    url: pub.url,
    publishableKey: pub.publishableKey,
    serviceRoleKey,
  };
}
