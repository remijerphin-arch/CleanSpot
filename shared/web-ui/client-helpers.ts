'use client';

import type { ReportStatus, RoleKey } from '../constants/report-lifecycle.ts';
import type { ApiResponse } from '../types/api.ts';
import type { BadgeProgress, Profile, ReportSeverity } from '../types/domain.ts';

export const DEFAULT_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  (typeof window === 'undefined' ? 'http://localhost:4000' : '/api');

export const STATUS_BADGE_MAP: Record<
  ReportStatus,
  { label: string; tone: 'green' | 'amber' | 'red' | 'slate' }
> = {
  NEW: { label: 'New', tone: 'slate' },
  AI_REVIEW: { label: 'AI / Mod Review', tone: 'amber' },
  VERIFIED: { label: 'Verified Hotspot', tone: 'amber' },
  OPEN_FOR_CLEANUP: { label: 'Open for Cleanup', tone: 'green' },
  CLAIMED: { label: 'Claimed', tone: 'amber' },
  CLEANING: { label: 'Cleaning Active', tone: 'amber' },
  CLEANUP_SUBMITTED: { label: 'Evidence Submitted', tone: 'amber' },
  VERIFICATION_PENDING: { label: 'Verification Pending', tone: 'amber' },
  COMPLETED: { label: 'Verified Clean', tone: 'green' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  DUPLICATE: { label: 'Duplicate', tone: 'slate' },
  DISPUTED: { label: 'Disputed', tone: 'red' },
  CANCELLED: { label: 'Cancelled', tone: 'slate' },
  REOPENED: { label: 'Reopened', tone: 'red' },
};

export const SEVERITY_COLOR_MAP: Record<ReportSeverity, string> = {
  low: '#2A8C68',
  medium: '#D98218',
  high: '#D94826',
  critical: '#A8182E',
};

export const ROLE_LABELS: Record<RoleKey, string> = {
  citizen: 'Citizen',
  volunteer: 'Volunteer',
  ngo_coordinator: 'NGO Coordinator',
  authority_officer: 'Authority Officer',
  sponsor_manager: 'CSR Sponsor',
  moderator: 'Moderator',
  admin: 'Administrator',
};

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null; baseUrl?: string } = {},
): Promise<ApiResponse<T>> {
  const base = (options.baseUrl ?? DEFAULT_API_BASE_URL).replace(/\/+$/, '');
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  return (await res.json()) as ApiResponse<T>;
}

export function resolveMediaUrl(storagePath: string, baseUrl = DEFAULT_API_BASE_URL): string {
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://') || storagePath.startsWith('data:')) {
    return storagePath;
  }
  if (storagePath.startsWith('/')) {
    return `${baseUrl.replace(/\/+$/, '')}${storagePath}`;
  }
  return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#171e19"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#ffe17c" font-family="sans-serif" font-size="20">Field Media Reference</text></svg>');
}

export async function sha256HexFromBuffer(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic 64-hex hash if subtle crypto unavailable in non-HTTPS context
  const bytes = new Uint8Array(buffer);
  let acc = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    acc ^= bytes[i]!;
    acc = Math.imul(acc, 0x01000193) >>> 0;
  }
  return acc.toString(16).padStart(8, '0').repeat(8);
}

export async function prepareImageUpload(file: File): Promise<{
  dataUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
}> {
  const buffer = await file.arrayBuffer();
  const sha256Hash = await sha256HexFromBuffer(buffer);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
  return {
    dataUrl,
    mimeType: file.type || 'image/jpeg',
    fileSizeBytes: file.size || 1024,
    sha256Hash,
  };
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  const mins = Math.max(0, Math.round(diffMs / 60_000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export interface DevPersonaOption {
  id: string;
  displayName: string;
  fullName: string;
  primaryRole: RoleKey;
  pointsBalance: number;
  verifiedCleanupsCount: number;
}

export interface SessionState {
  token: string | null;
  profile: Profile | null;
  badges: BadgeProgress[];
  unreadNotifications: number;
}
