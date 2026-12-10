'use client';

import React, { useState } from 'react';
import { getLocaleDictionary } from '../../../modules/multilingual-support/translator.ts';
import {
  AdminAuthPanel,
  UserAuthModal,
  UserOnboardingModal,
} from '../../../shared/web-ui/AuthModals.tsx';
import { PortalHeader } from '../../../shared/web-ui/PortalHeader.tsx';
import { useCleanSpotWorkspace } from '../../../shared/web-ui/useCleanSpotWorkspace.ts';
import { LandingSection } from '../src/components/LandingSection.tsx';
import { OverviewTab } from '../src/components/OverviewTab.tsx';
import { ReportWasteTab } from '../src/components/ReportWasteTab.tsx';
import { CleanupHubTab } from '../src/components/CleanupHubTab.tsx';
import { RewardsTab } from '../src/components/RewardsTab.tsx';
import { CommunityTab } from '../src/components/CommunityTab.tsx';
import { OperationsTab } from '../src/components/OperationsTab.tsx';

export default function CleanSpotWebApp() {
  const [activeTab, setActiveTab] = useState('home');
  const [showUserAuth, setShowUserAuth] = useState(false);
  const [showAdminAuth, setShowAdminAuth] = useState(false);
  const [prefillEmail, setPrefillEmail] = useState('');
  const ws = useCleanSpotWorkspace('cleanspot_user_token');
  const dict = getLocaleDictionary(ws.locale);

  const tabs = [
    { key: 'home', label: 'Home' },
    { key: 'overview', label: dict.nav.map },
    { key: 'report', label: dict.nav.report },
    { key: 'cleanups', label: dict.nav.cleanups },
    { key: 'rewards', label: dict.nav.rewards },
    { key: 'community', label: dict.nav.community },
    { key: 'operations', label: 'Portals' },
  ];

  const unreadCount = ws.notifications.filter((n) => !n.isRead).length;

  function openOtpWithEmail(email: string) {
    setPrefillEmail(email);
    setShowUserAuth(true);
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PortalHeader
        tabs={tabs}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        locale={ws.locale}
        onChangeLocale={(loc) => void ws.changeLocale(loc)}
        profile={ws.profile}
        onOpenUserLogin={() => {
          setPrefillEmail('');
          setShowUserAuth(true);
        }}
        onOpenAdminLogin={() => setShowAdminAuth(true)}
        onLogout={ws.logout}
        apiHealthy={ws.apiHealthy}
        onRefresh={() => void ws.refreshAll()}
        unreadNotifications={unreadCount}
        primaryCtaLabel="Report Waste"
        onPrimaryCta={() => setActiveTab('report')}
      />

      {activeTab === 'home' ? (
        <LandingSection
          reports={ws.reports}
          cleanliness={ws.cleanliness}
          onStartEmailOtp={openOtpWithEmail}
          onOpenUserLogin={() => {
            setPrefillEmail('');
            setShowUserAuth(true);
          }}
          onOpenAdminLogin={() => setShowAdminAuth(true)}
          onExploreMap={() => setActiveTab('overview')}
        />
      ) : (
        <main className="cs-main">
          {ws.apiHealthy === false && (
            <div className="cs-alert cs-alert-danger">
              <strong>Backend API Offline:</strong> Start the API server with{' '}
              <code className="cs-mono">npm run backend:dev</code>.
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewTab
              locale={ws.locale}
              reports={ws.reports}
              tasks={ws.tasks}
              hotspots={ws.hotspots}
              cleanliness={ws.cleanliness}
              mapsConfigured={ws.mapsConfigured}
              aiVisionConfigured={ws.aiVisionConfigured}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'report' && (
            <ReportWasteTab
              token={ws.token}
              reports={ws.reports}
              mapsConfigured={ws.mapsConfigured}
              onRequireLogin={() => setShowUserAuth(true)}
              onSubmitted={async () => {
                await ws.refreshAll();
                setActiveTab('overview');
              }}
              onToast={ws.showToast}
            />
          )}

          {activeTab === 'cleanups' && (
            <CleanupHubTab
              token={ws.token}
              profile={ws.profile}
              reports={ws.reports}
              tasks={ws.tasks}
              onRequireLogin={() => setShowUserAuth(true)}
              onUpdated={async () => {
                await ws.refreshAll();
              }}
              onToast={ws.showToast}
            />
          )}

          {activeTab === 'rewards' && (
            <RewardsTab
              token={ws.token}
              profile={ws.profile}
              wallet={ws.wallet}
              catalog={ws.catalog}
              leaderboard={ws.leaderboard}
              onRedeemed={async () => {
                await ws.refreshAll();
              }}
              onToast={ws.showToast}
            />
          )}

          {activeTab === 'community' && (
            <CommunityTab
              token={ws.token}
              profile={ws.profile}
              events={ws.events}
              adoptedStreets={ws.adoptedStreets}
              posts={ws.posts}
              onUpdated={async () => {
                await ws.refreshAll();
              }}
              onToast={ws.showToast}
            />
          )}

          {activeTab === 'operations' && (
            <OperationsTab
              profile={ws.profile}
              notifications={ws.notifications}
              onOpenAdminLogin={() => setShowAdminAuth(true)}
              onOpenUserLogin={() => setShowUserAuth(true)}
            />
          )}
        </main>
      )}

      {showUserAuth && (
        <UserAuthModal
          initialEmail={prefillEmail}
          onClose={() => setShowUserAuth(false)}
          onAuthenticated={(tok, prof, onboarding) => {
            ws.setAuthenticatedSession(tok, prof, onboarding);
            setShowUserAuth(false);
            if (!onboarding && activeTab === 'home') {
              setActiveTab('overview');
            }
          }}
          onToast={ws.showToast}
        />
      )}

      {ws.token && ws.profile && ws.needsOnboarding && (
        <UserOnboardingModal
          profile={ws.profile}
          token={ws.token}
          onCompleted={(tok, updated) => {
            ws.setAuthenticatedSession(tok, updated, false);
            setActiveTab('overview');
          }}
          onToast={ws.showToast}
        />
      )}

      {showAdminAuth && (
        <div className="cs-modal-backdrop" role="dialog" aria-modal="true" aria-label="Admin Command Login">
          <AdminAuthPanel
            onClose={() => setShowAdminAuth(false)}
            onAuthenticated={(tok, prof) => {
              if (typeof window !== 'undefined') {
                window.localStorage.setItem('cleanspot_admin_token', tok);
              }
              ws.setAuthenticatedSession(tok, prof, false);
              setShowAdminAuth(false);
              setActiveTab('overview');
            }}
            onToast={ws.showToast}
          />
        </div>
      )}

      {ws.toast && <div className="cs-toast">{ws.toast}</div>}
    </div>
  );
}
