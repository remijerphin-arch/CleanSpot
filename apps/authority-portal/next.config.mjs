import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function readRootPublicEnv() {
  const envPath = resolve(process.cwd(), '../../.env');
  const out = {};
  if (!existsSync(envPath)) return out;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key.startsWith('NEXT_PUBLIC_') && val) out[key] = val;
  }
  return out;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: '/authority',
  env: readRootPublicEnv(),
  eslint: {
    ignoreDuringBuilds: true,
  },
  experimental: {
    externalDir: true,
  },
};

export default nextConfig;
