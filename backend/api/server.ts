import { createServer } from 'node:http';
import { join } from 'node:path';
import { LocalFileCleanSpotRepository } from '../database/local-file-repository.ts';
import { SupabaseCleanSpotRepository } from '../database/supabase-repository.ts';
import { SupabaseHttpClient } from '../../integrations/supabase/rest-client.ts';
import { getPublicSupabaseConfig } from '../../integrations/supabase/config.ts';
import { SupabaseTokenVerifier, type TokenVerifier } from '../middleware/auth.ts';
import { GeminiVisionProvider } from '../../integrations/ai-providers/gemini-vision-provider.ts';
import { UnconfiguredVisionProvider } from '../../integrations/ai-providers/provider-interface.ts';
import { ResendEmailProvider } from '../../integrations/email-providers/email-adapter.ts';
import {
  AuthService,
  HmacSessionTokenVerifier,
  type SupabaseAuthBridgeConfig,
} from '../services/auth-service.ts';
import { createCleanSpotHandler } from './router.ts';

const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
const isProduction = process.env.APP_ENV === 'production';
const repositoryDriver = process.env.CLEANSPOT_REPOSITORY_DRIVER ?? (isProduction ? 'supabase' : 'memory');
const pubCfg = getPublicSupabaseConfig();

let supabaseBridge: SupabaseAuthBridgeConfig | undefined;

const repo = (() => {
  if (repositoryDriver === 'memory') {
    if (isProduction) {
      throw new Error('CONFIGURATION_REQUIRED: CLEANSPOT_REPOSITORY_DRIVER=memory is prohibited in production.');
    }
    const dbPath = join(process.cwd(), '.data', 'cleanspot-db.json');
    console.info(`[CleanSpot API] Using persistent local store (${dbPath}) — zero fake data.`);
    return new LocalFileCleanSpotRepository(dbPath);
  }
  if (repositoryDriver !== 'supabase') {
    throw new Error(`CONFIGURATION_REQUIRED: Unsupported CLEANSPOT_REPOSITORY_DRIVER '${repositoryDriver}'.`);
  }
  if (!pubCfg.publishableKey) {
    throw new Error('CONFIGURATION_REQUIRED: Supabase repository requires SUPABASE_PUBLISHABLE_KEY (or a client anon key).');
  }
  const bridgeSecret = (process.env.SUPABASE_AUTH_BRIDGE_SECRET ?? '').trim();
  if (!bridgeSecret) {
    throw new Error('CONFIGURATION_REQUIRED: SUPABASE_AUTH_BRIDGE_SECRET is required when using Supabase driver.');
  }
  const supaClient = SupabaseHttpClient.createPublic();
  supabaseBridge = { client: supaClient, bridgeSecret };
  console.info(`[CleanSpot API] Connected to live Supabase PostgreSQL (${pubCfg.url}).`);
  return new SupabaseCleanSpotRepository(supaClient);
})();

const emailProvider = new ResendEmailProvider();
const authService = new AuthService(repo, emailProvider, supabaseBridge);
await authService.ensureAdminAccount();

const verifier: TokenVerifier = supabaseBridge
  ? new SupabaseTokenVerifier(supabaseBridge.client)
  : new HmacSessionTokenVerifier();

const geminiProvider = new GeminiVisionProvider();
const visionProvider = geminiProvider.isConfigured() ? geminiProvider : new UnconfiguredVisionProvider();

const handler = createCleanSpotHandler({
  repo,
  tokenVerifier: verifier,
  visionProvider,
  emailProvider,
  supabaseBridge,
});

const server = createServer((req, res) => {
  void handler(req, res);
});

server.listen(port, () => {
  console.info(`[CleanSpot API] Listening on http://localhost:${port}`);
});
