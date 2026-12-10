'use client';

import React, { useState } from 'react';
import type { LeaderboardEntry, Profile, RewardCatalogItem } from '../../../../shared/types/domain.ts';
import { apiFetch, formatRelativeTime, ROLE_LABELS } from '../../../../shared/web-ui/client-helpers.ts';
import type { WalletData } from '../../../../shared/web-ui/useCleanSpotWorkspace.ts';
import { AwardIcon, CheckCircleIcon } from '../../../../shared/web-ui/Icons.tsx';

export function RewardsTab({
  token,
  profile,
  wallet,
  catalog,
  leaderboard,
  onRedeemed,
  onToast,
}: {
  token: string | null;
  profile: Profile | null;
  wallet: WalletData | null;
  catalog: RewardCatalogItem[];
  leaderboard: LeaderboardEntry[];
  onRedeemed: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [redeemingId, setRedeemingId] = useState<string | null>(null);

  async function redeemItem(item: RewardCatalogItem) {
    if (!token) return onToast('Sign in first.');
    setRedeemingId(item.id);
    try {
      const res = await apiFetch<{ transaction: { redemptionCode: string } }>('/api/v1/rewards/redeem', {
        method: 'POST',
        token,
        body: { rewardId: item.id },
      });
      if (!res.ok || !res.data) {
        onToast(res.error?.message ?? 'Redemption failed.');
        return;
      }
      onToast(`Redeemed! Voucher Code: ${res.data.transaction.redemptionCode}`);
      await onRedeemed();
    } finally {
      setRedeemingId(null);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="cs-grid-3">
        <div className="cs-kpi-card">
          <span className="cs-kpi-label">EcoPoints Balance</span>
          <span className="cs-kpi-value">{wallet?.balance ?? profile?.pointsBalance ?? 0}</span>
          <span className="cs-kpi-foot">Earned strictly from verified environmental impact</span>
        </div>
        <div className="cs-kpi-card">
          <span className="cs-kpi-label">Verified Cleanups</span>
          <span className="cs-kpi-value">{wallet?.verifiedCleanupsCount ?? profile?.verifiedCleanupsCount ?? 0}</span>
          <span className="cs-kpi-foot">Before & after evidence approved</span>
        </div>
        <div className="cs-kpi-card">
          <span className="cs-kpi-label">Issued Reward Vouchers</span>
          <span className="cs-kpi-value">{wallet?.transactions.length ?? 0}</span>
          <span className="cs-kpi-foot">Audited on append-only points ledger</span>
        </div>
      </div>

      <div className="cs-card">
        <div className="cs-card-header">
          <div>
            <h2 className="cs-card-title">Eco-Rewards Catalog</h2>
            <p className="cs-card-subtitle">Redeem EcoPoints for transit passes, native tree planting, and zero-waste gear.</p>
          </div>
        </div>
        <div className="cs-grid-2">
          {catalog.map((item) => {
            const balance = wallet?.balance ?? profile?.pointsBalance ?? 0;
            const canAfford = balance >= item.pointsCost && item.stockRemaining > 0;
            return (
              <div
                key={item.id}
                style={{
                  border: '1px solid #DCE5DF',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>{item.title}</div>
                    <div style={{ fontSize: '0.78rem', color: '#6C8076' }}>{item.partnerName}</div>
                  </div>
                  <span className="cs-badge cs-badge-green">{item.pointsCost} pts</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#455A50', lineHeight: 1.45 }}>
                  {item.description}
                </p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                  <span style={{ fontSize: '0.76rem', color: '#6C8076' }}>{item.stockRemaining} left in stock</span>
                  <button
                    type="button"
                    className="cs-btn cs-btn-primary cs-btn-sm"
                    disabled={!canAfford || redeemingId === item.id}
                    onClick={() => void redeemItem(item)}
                  >
                    {redeemingId === item.id ? 'Redeeming…' : canAfford ? 'Redeem Reward' : 'Need More Points'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="cs-grid-2">
        <div className="cs-card">
          <div className="cs-card-header">
            <div>
              <h3 className="cs-card-title">Achievement Badges</h3>
              <p className="cs-card-subtitle">Automatic milestones unlocked by verified cleanups</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(wallet?.badges ?? []).map((b) => (
              <div key={b.code} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <AwardIcon size={15} /> {b.name}
                  </span>
                  <span className={`cs-badge ${b.earned ? 'cs-badge-green' : 'cs-badge-slate'}`}>
                    {b.earned ? (
                      <>
                        <CheckCircleIcon size={12} /> Unlocked
                      </>
                    ) : (
                      `${b.progress} / ${b.threshold}`
                    )}
                  </span>
                </div>
                <div className="cs-progress-track">
                  <div
                    className="cs-progress-fill"
                    style={{ width: `${Math.min(100, Math.round((b.progress / b.threshold) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="cs-card">
          <div className="cs-card-header">
            <div>
              <h3 className="cs-card-title">Verified Contributors Leaderboard</h3>
              <p className="cs-card-subtitle">Ranked by verified environmental cleanups</p>
            </div>
          </div>
          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Contributor</th>
                  <th>Role</th>
                  <th>Cleanups</th>
                  <th>EcoPoints</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((entry, idx) => (
                  <tr key={entry.userId}>
                    <td>
                      <strong>#{idx + 1}</strong> {entry.displayName}
                    </td>
                    <td>{ROLE_LABELS[entry.primaryRole]}</td>
                    <td>{entry.verifiedCleanupsCount}</td>
                    <td>
                      <strong>{entry.pointsBalance}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="cs-card">
        <div className="cs-card-header">
          <div>
            <h3 className="cs-card-title">Immutable Points Ledger & Vouchers</h3>
            <p className="cs-card-subtitle">Append-only audit trail for every credit and redemption</p>
          </div>
        </div>
        {wallet && wallet.transactions.length > 0 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            {wallet.transactions.map((tx) => (
              <div key={tx.id} className="cs-alert cs-alert-success" style={{ padding: '8px 12px' }}>
                <span className="cs-mono">
                  <strong>{tx.redemptionCode}</strong> · -{tx.pointsSpent} pts ({tx.status})
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Delta</th>
                <th>Balance After</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {(wallet?.ledger ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ color: '#6C8076' }}>
                    No ledger entries yet for this persona. Complete & verify a cleanup to earn EcoPoints.
                  </td>
                </tr>
              ) : (
                wallet!.ledger.map((row) => (
                  <tr key={row.id}>
                    <td>{row.reason}</td>
                    <td>
                      <strong style={{ color: row.pointsDelta > 0 ? '#1D7A57' : '#A8182E' }}>
                        {row.pointsDelta > 0 ? `+${row.pointsDelta}` : row.pointsDelta}
                      </strong>
                    </td>
                    <td>{row.balanceAfter}</td>
                    <td>{formatRelativeTime(row.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
