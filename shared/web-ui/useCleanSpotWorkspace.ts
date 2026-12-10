'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  AdoptedLocation,
  CleanupEvent,
  CleanupTask,
  CleanlinessScore,
  CommunityPost,
  Hotspot,
  LeaderboardEntry,
  NotificationItem,
  Profile,
  Report,
  RewardCatalogItem,
  SponsorshipCampaign,
  SupportedLocale,
} from '../types/domain.ts';
import type { HotspotRiskPrediction } from '../../ai/hotspot-prediction/hotspot-predictor.ts';
import { apiFetch, DEFAULT_API_BASE_URL } from './client-helpers.ts';

export type EnrichedHotspot = Hotspot & { prediction: HotspotRiskPrediction };

export interface WalletData {
  balance: number;
  verifiedCleanupsCount: number;
  ledger: Array<{
    id: string;
    txType: string;
    pointsDelta: number;
    balanceAfter: number;
    reason: string;
    createdAt: string;
  }>;
  transactions: Array<{
    id: string;
    rewardId: string;
    pointsSpent: number;
    redemptionCode: string;
    status: string;
    createdAt: string;
  }>;
  badges: Array<{
    code: string;
    name: string;
    description: string;
    threshold: number;
    progress: number;
    earned: boolean;
  }>;
}

export function useCleanSpotWorkspace(storageKey = 'cleanspot_user_token') {
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [mapsConfigured, setMapsConfigured] = useState(false);
  const [aiVisionConfigured, setAiVisionConfigured] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [tasks, setTasks] = useState<CleanupTask[]>([]);
  const [hotspots, setHotspots] = useState<EnrichedHotspot[]>([]);
  const [cleanliness, setCleanliness] = useState<CleanlinessScore | null>(null);
  const [catalog, setCatalog] = useState<RewardCatalogItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [events, setEvents] = useState<CleanupEvent[]>([]);
  const [adoptedStreets, setAdoptedStreets] = useState<AdoptedLocation[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [campaigns, setCampaigns] = useState<SponsorshipCampaign[]>([]);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 4500);
  }, []);

  const setAuthenticatedSession = useCallback(
    (nextToken: string, nextProfile: Profile, onboarding = false) => {
      setToken(nextToken);
      setProfile(nextProfile);
      setNeedsOnboarding(onboarding);
      setLocale(nextProfile.preferredLocale || 'en');
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(storageKey, nextToken);
      }
    },
    [storageKey],
  );

  const logout = useCallback(() => {
    setToken(null);
    setProfile(null);
    setNeedsOnboarding(false);
    setWallet(null);
    setNotifications([]);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(storageKey);
    }
    showToast('Signed out.');
  }, [storageKey, showToast]);

  const refreshAll = useCallback(
    async (activeToken?: string | null) => {
      const tok = activeToken !== undefined ? activeToken : token;
      try {
        const [
          healthRes,
          reportsRes,
          cleanupsRes,
          scoreRes,
          hotspotsRes,
          catalogRes,
          lbRes,
          eventsRes,
          adoptedRes,
          postsRes,
          campaignsRes,
        ] = await Promise.all([
          apiFetch<{
            status: string;
            integrations: {
              maps: { configured: boolean };
              aiVisionConfigured: boolean;
              emailConfigured: boolean;
            };
          }>('/health'),
          apiFetch<{ items: Report[] }>('/api/v1/reports'),
          apiFetch<{ items: CleanupTask[] }>('/api/v1/cleanups'),
          apiFetch<CleanlinessScore>('/api/v1/analytics/cleanliness'),
          apiFetch<{ items: EnrichedHotspot[] }>('/api/v1/hotspots'),
          apiFetch<{ items: RewardCatalogItem[] }>('/api/v1/rewards/catalog'),
          apiFetch<{ items: LeaderboardEntry[] }>('/api/v1/leaderboard'),
          apiFetch<{ items: CleanupEvent[] }>('/api/v1/events'),
          apiFetch<{ items: AdoptedLocation[] }>('/api/v1/adopted-streets'),
          apiFetch<{ items: CommunityPost[] }>('/api/v1/community/posts'),
          apiFetch<{ items: SponsorshipCampaign[] }>('/api/v1/campaigns'),
        ]);

        setApiHealthy(Boolean(healthRes.ok));
        setMapsConfigured(Boolean(healthRes.data?.integrations?.maps?.configured));
        setAiVisionConfigured(Boolean(healthRes.data?.integrations?.aiVisionConfigured));
        setEmailConfigured(Boolean(healthRes.data?.integrations?.emailConfigured));
        setReports(reportsRes.data?.items ?? []);
        setTasks(cleanupsRes.data?.items ?? []);
        setCleanliness(scoreRes.data ?? null);
        setHotspots(hotspotsRes.data?.items ?? []);
        setCatalog(catalogRes.data?.items ?? []);
        setLeaderboard(lbRes.data?.items ?? []);
        setEvents(eventsRes.data?.items ?? []);
        setAdoptedStreets(adoptedRes.data?.items ?? []);
        setPosts(postsRes.data?.items ?? []);
        setCampaigns(campaignsRes.data?.items ?? []);

        if (tok) {
          const meRes = await apiFetch<{ profile: Profile; needsOnboarding: boolean }>(
            '/api/v1/auth/me',
            { token: tok },
          );
          if (meRes.ok && meRes.data?.profile) {
            setProfile(meRes.data.profile);
            setNeedsOnboarding(Boolean(meRes.data.needsOnboarding));
            const [walletRes, notifRes] = await Promise.all([
              apiFetch<WalletData>('/api/v1/rewards/wallet', { token: tok }),
              apiFetch<{ items: NotificationItem[] }>('/api/v1/notifications', { token: tok }),
            ]);
            if (walletRes.ok && walletRes.data) setWallet(walletRes.data);
            if (notifRes.ok && notifRes.data) setNotifications(notifRes.data.items);
          } else {
            // Token expired or invalid
            setToken(null);
            setProfile(null);
            if (typeof window !== 'undefined') window.localStorage.removeItem(storageKey);
          }
        }
      } catch {
        setApiHealthy(false);
      } finally {
        setLoading(false);
      }
    },
    [token, storageKey],
  );

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(storageKey) : null;
    if (saved) setToken(saved);
    void refreshAll(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (token) {
      void refreshAll(token);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const changeLocale = useCallback(
    async (next: SupportedLocale) => {
      setLocale(next);
      if (token) {
        await apiFetch('/api/v1/profile/locale', {
          method: 'PATCH',
          token,
          body: { locale: next },
        });
      }
    },
    [token],
  );

  return {
    apiBaseUrl: DEFAULT_API_BASE_URL,
    apiHealthy,
    mapsConfigured,
    aiVisionConfigured,
    emailConfigured,
    locale,
    changeLocale,
    token,
    profile,
    needsOnboarding,
    setAuthenticatedSession,
    logout,
    reports,
    tasks,
    hotspots,
    cleanliness,
    catalog,
    leaderboard,
    events,
    adoptedStreets,
    posts,
    campaigns,
    wallet,
    notifications,
    loading,
    toast,
    showToast,
    refreshAll,
  };
}
