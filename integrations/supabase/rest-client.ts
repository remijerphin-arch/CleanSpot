import { getPublicSupabaseConfig, getServerSupabaseConfig } from './config.ts';

export interface SupabaseAuthUser {
  id: string;
  email?: string;
  role?: string;
}

export class SupabaseHttpClient {
  private readonly url: string;
  private readonly apiKey: string;
  private readonly isServiceRole: boolean;

  constructor(options: { url: string; apiKey: string; isServiceRole?: boolean }) {
    this.url = options.url.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.isServiceRole = Boolean(options.isServiceRole);
  }

  static createPublic(): SupabaseHttpClient {
    const cfg = getPublicSupabaseConfig();
    if (!cfg.publishableKey) {
      throw new Error('CONFIGURATION_REQUIRED: Set NEXT_PUBLIC_SUPABASE_ANON_KEY or EXPO_PUBLIC_SUPABASE_ANON_KEY.');
    }
    return new SupabaseHttpClient({ url: cfg.url, apiKey: cfg.publishableKey, isServiceRole: false });
  }

  static createServiceRole(): SupabaseHttpClient {
    const cfg = getServerSupabaseConfig();
    if (!cfg.serviceRoleKey) {
      throw new Error('CONFIGURATION_REQUIRED: Set SUPABASE_SERVICE_ROLE_KEY on the server.');
    }
    return new SupabaseHttpClient({ url: cfg.url, apiKey: cfg.serviceRoleKey, isServiceRole: true });
  }

  isConfigured(): boolean {
    return Boolean(this.url && this.apiKey);
  }

  async verifyAccessToken(accessToken: string): Promise<SupabaseAuthUser | null> {
    if (!this.apiKey || !accessToken) return null;
    const res = await fetch(`${this.url}/auth/v1/user`, {
      headers: {
        apikey: this.apiKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string; email?: string; role?: string };
    if (!data.id) return null;
    return { id: data.id, email: data.email, role: data.role };
  }

  async signInWithPassword(email: string, password: string): Promise<{ accessToken: string; userId: string }> {
    const res = await fetch(`${this.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: this.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`UNAUTHORIZED: Supabase auth token exchange failed (${res.status}): ${errText}`);
    }
    const data = (await res.json()) as { access_token?: string; user?: { id?: string } };
    if (!data.access_token || !data.user?.id) {
      throw new Error('UNAUTHORIZED: Supabase returned incomplete session payload.');
    }
    return { accessToken: data.access_token, userId: data.user.id };
  }

  async rpc<T>(fnName: string, params: Record<string, unknown>, bearerToken?: string): Promise<T> {
    const token = bearerToken ?? (this.isServiceRole ? this.apiKey : '');
    const res = await fetch(`${this.url}/rest/v1/rpc/${encodeURIComponent(fnName)}`, {
      method: 'POST',
      headers: {
        apikey: this.apiKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase RPC ${fnName} failed (${res.status}): ${errText}`);
    }
    return (await res.json()) as T;
  }

  /**
   * Minimal PostgREST wrapper.  Callers must pass the end-user JWT for any
   * request that is expected to be evaluated by RLS.  Deliberately do not
   * default this to a service-role token: this client is also used by the API.
   */
  async request<T>(options: {
    table: string;
    method?: 'GET' | 'POST' | 'PATCH';
    query?: Record<string, string>;
    body?: unknown;
    bearerToken?: string;
    prefer?: string;
  }): Promise<T> {
    const query = new URLSearchParams(options.query ?? {});
    const token = options.bearerToken ?? (this.isServiceRole ? this.apiKey : '');
    const response = await fetch(`${this.url}/rest/v1/${encodeURIComponent(options.table)}${query.size ? `?${query}` : ''}`, {
      method: options.method ?? 'GET',
      headers: {
        apikey: this.apiKey,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.prefer ? { Prefer: options.prefer } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Supabase ${options.method ?? 'GET'} ${options.table} failed (${response.status}): ${details}`);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
}
