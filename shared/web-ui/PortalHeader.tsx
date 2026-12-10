'use client';

import React from 'react';
import type { Profile, SupportedLocale } from '../types/domain.ts';
import { ROLE_LABELS } from './client-helpers.ts';
import { RefreshIcon } from './Icons.tsx';

export interface NavTab {
  key: string;
  label: string;
}

const LOCALE_OPTIONS: Array<{ code: SupportedLocale; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'ml', label: 'മലയാളം' },
];

export function PortalHeader({
  portalTitle,
  tabs,
  activeTab,
  onSelectTab,
  locale,
  onChangeLocale,
  profile,
  onOpenUserLogin,
  onOpenAdminLogin,
  onLogout,
  apiHealthy,
  onRefresh,
  unreadNotifications = 0,
  primaryCtaLabel = 'Get Started',
  onPrimaryCta,
}: {
  portalTitle?: string;
  tabs: NavTab[];
  activeTab: string;
  onSelectTab: (key: string) => void;
  locale: SupportedLocale;
  onChangeLocale: (loc: SupportedLocale) => void;
  profile: Profile | null;
  onOpenUserLogin?: () => void;
  onOpenAdminLogin?: () => void;
  onLogout?: () => void;
  apiHealthy: boolean | null;
  onRefresh: () => void;
  unreadNotifications?: number;
  primaryCtaLabel?: string;
  onPrimaryCta?: () => void;
}) {
  return (
    <header className="cs-nav-fixed">
      <div className="cs-nav-inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            className="cs-brand-anton"
            onClick={() => onSelectTab(tabs[0]?.key ?? 'home')}
          >
            <span>CLEANSPOT</span>
            <span className="cs-brand-dot">.</span>
          </button>
          {portalTitle && <span className="cs-badge cs-badge-slate">{portalTitle}</span>}
          <span
            className={`cs-badge ${apiHealthy === false ? 'cs-badge-red' : 'cs-badge-yellow'}`}
            title="Live Backend Status"
          >
            {apiHealthy === null ? 'Sync' : apiHealthy ? 'Live' : 'Offline'}
          </span>
        </div>

        <nav className="cs-nav-links" aria-label="Primary navigation">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => onSelectTab(tab.key)}
              className={`cs-nav-link ${activeTab === tab.key ? 'is-active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="cs-nav-actions">
          <select
            aria-label="Language"
            className="cs-select"
            style={{ width: 'auto', padding: '6px 10px', fontSize: '0.78rem' }}
            value={locale}
            onChange={(e) => onChangeLocale(e.target.value as SupportedLocale)}
          >
            {LOCALE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>

          {!profile ? (
            <>
              {onOpenUserLogin && (
                <button type="button" className="cs-nav-link" onClick={onOpenUserLogin}>
                  Login
                </button>
              )}
              {onOpenAdminLogin && (
                <button type="button" className="cs-nav-link" onClick={onOpenAdminLogin}>
                  Admin
                </button>
              )}
              {onPrimaryCta && (
                <button type="button" className="cs-btn cs-btn-pill-dark" onClick={onPrimaryCta}>
                  {primaryCtaLabel}
                </button>
              )}
            </>
          ) : (
            <>
              <span className="cs-badge cs-badge-yellow" title={profile.email ?? ''}>
                {profile.displayName} · {ROLE_LABELS[profile.primaryRole]}
                {profile.pointsBalance > 0 ? ` · ${profile.pointsBalance} pts` : ''}
                {unreadNotifications > 0 ? ` · ${unreadNotifications}` : ''}
              </span>
              <button
                type="button"
                className="cs-btn cs-btn-outline cs-btn-sm"
                onClick={onRefresh}
                title="Refresh"
              >
                <RefreshIcon size={13} />
              </button>
              {onLogout && (
                <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={onLogout}>
                  Logout
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
