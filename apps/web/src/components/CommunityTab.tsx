'use client';

import React, { useState } from 'react';
import type {
  AdoptedLocation,
  CleanupEvent,
  CommunityPost,
  Profile,
} from '../../../../shared/types/domain.ts';
import { apiFetch, formatRelativeTime, ROLE_LABELS } from '../../../../shared/web-ui/client-helpers.ts';
import { MapPinIcon, UsersIcon } from '../../../../shared/web-ui/Icons.tsx';

export function CommunityTab({
  token,
  profile,
  events,
  adoptedStreets,
  posts,
  onUpdated,
  onToast,
}: {
  token: string | null;
  profile: Profile | null;
  events: CleanupEvent[];
  adoptedStreets: AdoptedLocation[];
  posts: CommunityPost[];
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [streetName, setStreetName] = useState('');
  const [neighbourhood, setNeighbourhood] = useState('Indiranagar');

  async function toggleRsvp(eventId: string) {
    if (!token) return onToast('Sign in first.');
    const res = await apiFetch<{ joined: boolean }>(`/api/v1/events/${encodeURIComponent(eventId)}/rsvp`, {
      method: 'POST',
      token,
    });
    if (!res.ok) return onToast(res.error?.message ?? 'RSVP failed.');
    onToast(res.data?.joined ? 'RSVP confirmed for cleanup drive!' : 'RSVP cancelled.');
    await onUpdated();
  }

  async function toggleLike(postId: string) {
    if (!token) return onToast('Sign in first.');
    const res = await apiFetch(`/api/v1/community/posts/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
      token,
    });
    if (res.ok) await onUpdated();
  }

  async function publishPost(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return onToast('Sign in first.');
    const res = await apiFetch('/api/v1/community/posts', {
      method: 'POST',
      token,
      body: { title: postTitle, body: postBody, tag: 'cleanup_win' },
    });
    if (!res.ok) return onToast(res.error?.message ?? 'Could not publish update.');
    setPostTitle('');
    setPostBody('');
    onToast('Community story published!');
    await onUpdated();
  }

  async function adoptStreet(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return onToast('Sign in first.');
    const res = await apiFetch('/api/v1/adopted-streets', {
      method: 'POST',
      token,
      body: { streetName, neighbourhood },
    });
    if (!res.ok) return onToast(res.error?.message ?? 'Could not adopt street.');
    setStreetName('');
    onToast('Street stewardship pledged!');
    await onUpdated();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="cs-split-main">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form className="cs-card" onSubmit={(e) => void publishPost(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 className="cs-card-title">Share a Cleanup Story or Tip</h2>
            <input
              className="cs-input"
              placeholder="Headline (e.g. Cleared 14 kg plastic near Ulsoor gate)"
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              required
            />
            <textarea
              className="cs-textarea"
              rows={2}
              placeholder="Tell neighbours how the spot looks now or share segregation tips..."
              value={postBody}
              onChange={(e) => setPostBody(e.target.value)}
              required
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="cs-btn cs-btn-primary cs-btn-sm">
                Publish Update
              </button>
            </div>
          </form>

          {posts.map((post) => {
            const liked = profile ? post.likedByUserIds.includes(profile.id) : false;
            return (
              <article key={post.id} className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{post.title}</div>
                    <div style={{ fontSize: '0.78rem', color: '#6C8076' }}>
                      {post.authorName} ({ROLE_LABELS[post.authorRole]}) · {formatRelativeTime(post.createdAt)}
                    </div>
                  </div>
                  <span className="cs-badge cs-badge-green">{post.tag.replace(/_/g, ' ')}</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#243830', lineHeight: 1.5 }}>{post.body}</p>
                <div>
                  <button
                    type="button"
                    className={`cs-btn cs-btn-sm ${liked ? 'cs-btn-primary' : 'cs-btn-outline'}`}
                    onClick={() => void toggleLike(post.id)}
                  >
                    ♥ Applaud ({post.likesCount})
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="cs-card-header" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="cs-card-title">Upcoming Cleanup Drives</h3>
                <p className="cs-card-subtitle">NGO-organized weekend group cleanups</p>
              </div>
              <UsersIcon size={18} />
            </div>

            {events.map((ev) => {
              const joined = profile ? ev.rsvpUserIds.includes(profile.id) : false;
              const pct = Math.min(100, Math.round((ev.rsvpUserIds.length / ev.volunteerCapacity) * 100));
              return (
                <div key={ev.id} style={{ border: '1px solid #DCE5DF', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{ev.title}</div>
                  <div style={{ fontSize: '0.78rem', color: '#455A50' }}>
                    {ev.organizerNgoName} · <MapPinIcon size={12} /> {ev.address}
                  </div>
                  <div className="cs-progress-track">
                    <div className="cs-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.76rem', color: '#6C8076' }}>
                      {ev.rsvpUserIds.length} / {ev.volunteerCapacity} volunteers
                    </span>
                    <button
                      type="button"
                      className={`cs-btn cs-btn-sm ${joined ? 'cs-btn-dark' : 'cs-btn-primary'}`}
                      onClick={() => void toggleRsvp(ev.id)}
                    >
                      {joined ? 'RSVP’d ✓ (Leave)' : 'Join Cleanup Drive'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="cs-card-title">Adopt-a-Street Stewardship</h3>
            <form onSubmit={(e) => void adoptStreet(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                className="cs-input"
                placeholder="Street or park segment name"
                value={streetName}
                onChange={(e) => setStreetName(e.target.value)}
                required
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="cs-input"
                  placeholder="Neighbourhood"
                  value={neighbourhood}
                  onChange={(e) => setNeighbourhood(e.target.value)}
                />
                <button type="submit" className="cs-btn cs-btn-primary cs-btn-sm">
                  Adopt Street
                </button>
              </div>
            </form>

            {adoptedStreets.map((st) => (
              <div key={st.id} style={{ background: '#F6F8F6', borderRadius: 10, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{st.streetName}</div>
                  <div style={{ fontSize: '0.76rem', color: '#455A50' }}>
                    Steward: {st.adopterName} · {st.neighbourhood}
                  </div>
                </div>
                <span className={`cs-badge ${st.status === 'active' ? 'cs-badge-green' : 'cs-badge-amber'}`}>
                  {st.status === 'active' ? 'Active' : 'Inspect Due'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
