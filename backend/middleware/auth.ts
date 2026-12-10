import type { RoleKey } from '../../shared/constants/report-lifecycle.ts';
import type { CleanSpotRepository } from '../database/repository.ts';
import type { SupabaseHttpClient } from '../../integrations/supabase/rest-client.ts';

export interface AuthContext {
  userId: string;
  role: RoleKey;
  roles: RoleKey[];
  isSuspended: boolean;
}

export interface TokenVerifier {
  verify(token: string): Promise<string | null>;
}

export class SupabaseTokenVerifier implements TokenVerifier {
  private readonly client: SupabaseHttpClient;
  constructor(client: SupabaseHttpClient) {
    this.client = client;
  }
  async verify(token: string): Promise<string | null> {
    const user = await this.client.verifyAccessToken(token);
    return user?.id ?? null;
  }
}

export async function resolveAuthContext(
  authHeader: string | undefined,
  verifier: TokenVerifier,
  repo: CleanSpotRepository,
): Promise<AuthContext | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const userId = await verifier.verify(token);
  if (!userId) return null;

  const profile = await repo.getProfileById(userId);
  if (!profile) return null;

  return {
    userId: profile.id,
    role: profile.primaryRole,
    roles: profile.roles.length > 0 ? profile.roles : [profile.primaryRole],
    isSuspended: profile.isSuspended,
  };
}

export function hasAnyRole(auth: AuthContext | null, allowed: readonly RoleKey[]): boolean {
  if (!auth || auth.isSuspended) return false;
  return allowed.some((r) => auth.role === r || auth.roles.includes(r));
}
