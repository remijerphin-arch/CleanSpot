'use client';

import React, { useState } from 'react';
import type { CleanlinessScore, Report } from '../../../../shared/types/domain.ts';
import { AbstractMockup } from '../../../../shared/web-ui/AbstractMockup.tsx';
import { TubesBackground } from '../../../../shared/web-ui/TubesBackground.tsx';
import {
  CheckCircleIcon,
  DustbinIcon,
  StarIcon,
  XCircleIcon,
} from '../../../../shared/web-ui/Icons.tsx';

export function LandingSection({
  reports,
  cleanliness,
  onStartEmailOtp,
  onOpenUserLogin,
  onOpenAdminLogin,
  onExploreMap,
}: {
  reports: Report[];
  cleanliness: CleanlinessScore | null;
  onStartEmailOtp: (email: string) => void;
  onOpenUserLogin: () => void;
  onOpenAdminLogin: () => void;
  onExploreMap: () => void;
}) {
  const [heroEmail, setHeroEmail] = useState('');
  const [ctaEmail, setCtaEmail] = useState('');

  const verifiedCount = reports.filter((r) => r.status === 'COMPLETED').length;

  return (
    <div>
      {/* 1. HERO SECTION (40px Grid + Anton + 15deg #ffe17c highlight) */}
      <section className="cs-hero-section cs-grid-bg">
        <div className="cs-container" style={{ textAlign: 'center' }}>
          <div className="cs-hero-badge">
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: '#ffe17c',
                border: '1px solid #171e19',
              }}
            />
            <span>REAL-TIME GOOGLE MAPS DUSTBIN TELEMETRY</span>
          </div>

          <h1 className="cs-hero-headline">
            TURN WASTE REPORTS INTO VERIFIED{' '}
            <span className="cs-highlight-wrap">CLEANING.</span>
          </h1>

          <p
            style={{
              margin: '0 auto 32px',
              maxWidth: 620,
              fontSize: '1.15rem',
              lineHeight: 1.6,
              color: 'rgba(23, 30, 25, 0.72)',
              fontWeight: 500,
            }}
          >
            Pin overflowing dumps directly onto Google Maps with custom Dustbin markers, dispatch safe
            volunteer cleanups with before-and-after proof, and reward real environmental impact.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onStartEmailOtp(heroEmail);
            }}
            style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'stretch',
              gap: 12,
              flexWrap: 'wrap',
              maxWidth: 620,
              margin: '0 auto 20px',
            }}
          >
            <input
              type="email"
              className="cs-input"
              style={{ flex: '1 1 280px', padding: '14px 20px', fontSize: '1rem' }}
              placeholder="Enter your email for OTP login..."
              value={heroEmail}
              onChange={(e) => setHeroEmail(e.target.value)}
              required
            />
            <button type="submit" className="cs-btn cs-btn-yellow-anton">
              GET OTP & START
            </button>
          </form>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 18, flexWrap: 'wrap', fontSize: '0.86rem', fontWeight: 600 }}>
            <button
              type="button"
              onClick={onExploreMap}
              style={{ background: 'none', border: 0, cursor: 'pointer', textDecoration: 'underline', color: '#171e19' }}
            >
              Inspect Live Google Dustbin Map ({reports.length} pins)
            </button>
            <span style={{ color: 'rgba(23,30,25,0.35)' }}>•</span>
            <button
              type="button"
              onClick={onOpenUserLogin}
              style={{ background: 'none', border: 0, cursor: 'pointer', textDecoration: 'underline', color: '#171e19' }}
            >
              Password Login
            </button>
            <span style={{ color: 'rgba(23,30,25,0.35)' }}>•</span>
            <button
              type="button"
              onClick={onOpenAdminLogin}
              style={{ background: 'none', border: 0, cursor: 'pointer', textDecoration: 'underline', color: '#171e19' }}
            >
              Admin Command Gate
            </button>
          </div>
        </div>
      </section>

      {/* 2. INTERACTIVE 3D TUBES STAGE + ABSTRACT UI MOCKUP */}
      <section style={{ padding: '48px 24px', background: '#ffffff' }}>
        <div className="cs-container" style={{ padding: 0 }}>
          <TubesBackground>
            <div style={{ padding: '36px clamp(20px, 4vw, 48px)', display: 'flex', flexDirection: 'column', gap: 28 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
                <div>
                  <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 10 }}>
                    Interactive 3D Field Canvas · Click Anywhere To Shift Spectrum
                  </span>
                  <h2 className="cs-display" style={{ margin: 0, fontSize: 'clamp(2.2rem, 4.5vw, 3.6rem)', color: '#ffffff' }}>
                    LIVE CIVIC COMMAND & DUSTBIN DISPATCH
                  </h2>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(183,198,194,0.2)', borderRadius: 12, padding: '10px 16px', color: '#fff' }}>
                    <div className="cs-display" style={{ fontSize: '1.8rem', color: '#ffe17c' }}>{reports.length}</div>
                    <div style={{ fontSize: '0.74rem', color: '#b7c6c2' }}>Live Dustbin Pins</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(183,198,194,0.2)', borderRadius: 12, padding: '10px 16px', color: '#fff' }}>
                    <div className="cs-display" style={{ fontSize: '1.8rem', color: '#ffe17c' }}>{verifiedCount}</div>
                    <div style={{ fontSize: '0.74rem', color: '#b7c6c2' }}>Verified Cleanups</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(183,198,194,0.2)', borderRadius: 12, padding: '10px 16px', color: '#fff' }}>
                    <div className="cs-display" style={{ fontSize: '1.8rem', color: '#ffe17c' }}>
                      {cleanliness ? Math.round(cleanliness.score) : '—'}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#b7c6c2' }}>Cleanliness Index</div>
                  </div>
                </div>
              </div>

              <AbstractMockup reportsCount={reports.length} cleanupsCount={verifiedCount} />
            </div>
          </TubesBackground>
        </div>
      </section>

      {/* 3. PROBLEM-SOLUTION CONTRAST */}
      <section className="cs-problem-solution">
        <div className="cs-ps-old">
          <span className="cs-badge cs-badge-red" style={{ marginBottom: 14 }}>Broken Civic Loops</span>
          <h2 className="cs-display" style={{ fontSize: 'clamp(2.6rem, 4.5vw, 4rem)', margin: '0 0 24px', color: '#ffffff' }}>
            THE OLD WAY
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              'Citizens flood portals with unverified complaints that vanish into spreadsheets.',
              'Multiple volunteers travel to the same dump because tasks are never exclusively claimed.',
              'Volunteers accidentally approach toxic medical or industrial waste with zero hazard triage.',
              'Points get farmed from duplicate photos instead of verified environmental cleanup.',
            ].map((item) => (
              <div key={item} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, color: '#b7c6c2', fontSize: '1rem', lineHeight: 1.5 }}>
                <span style={{ flex: 'none', marginTop: 3 }}>
                  <XCircleIcon size={20} color="#ef4444" />
                </span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="cs-ps-new">
          <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 14 }}>Verified Impact Engine</span>
          <h2 className="cs-display" style={{ fontSize: 'clamp(2.6rem, 4.5vw, 4rem)', margin: '0 0 24px', color: '#ffffff' }}>
            THE CLEANSPOT WAY
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              'Every waste report drops a color-coded Dustbin marker directly onto Google Maps with SHA-256 photo proof.',
              'Hazardous medical & industrial reports auto-escalate to licensed municipal authorities—never to volunteers.',
              'Exclusive task locking + mandatory GPS-tagged Before & After evidence prevent fraud and double work.',
              'EcoPoints credit atomically on an append-only ledger ONLY after cleanup verification passes.',
            ].map((item) => (
              <div key={item} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, color: '#ffffff', fontSize: '1rem', lineHeight: 1.5, fontWeight: 500 }}>
                <span style={{ flex: 'none', marginTop: 3 }}>
                  <CheckCircleIcon size={20} color="#ffe17c" />
                </span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. BENTO FEATURE GRID */}
      <section id="features" style={{ padding: '80px 0', background: '#ffffff' }}>
        <div className="cs-container">
          <div style={{ marginBottom: 40, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 10 }}>Architecture</span>
              <h2 className="cs-display" style={{ margin: 0, fontSize: 'clamp(2.8rem, 5vw, 4.4rem)' }}>
                BUILT FOR REAL <span className="cs-highlight-wrap">ACCOUNTABILITY.</span>
              </h2>
            </div>
            <p style={{ maxWidth: 400, margin: 0, color: 'rgba(23,30,25,0.7)', fontSize: '0.96rem' }}>
              Separate authentication for citizens, NGOs, municipal authorities, sponsors, and dedicated admin verification.
            </p>
          </div>

          <div className="cs-bento-grid">
            {/* Feature 1 (Span 2) */}
            <div className="cs-card cs-card-hover cs-bento-span-2" style={{ background: '#f8f9fa', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <span className="cs-badge cs-badge-yellow">Google Maps Integration</span>
                  <span className="cs-mono" style={{ fontSize: '0.76rem', color: 'rgba(23,30,25,0.6)' }}>PIN_TYPE: DUSTBIN_SVG</span>
                </div>
                <h3 className="cs-display" style={{ margin: '0 0 10px', fontSize: '2.2rem' }}>
                  LIVE GOOGLE MAPS DUSTBIN RADAR
                </h3>
                <p style={{ margin: 0, color: 'rgba(23,30,25,0.72)', maxWidth: 580, lineHeight: 1.55 }}>
                  Every citizen report renders immediately on Google Maps as an interactive Dustbin pin—color-coded
                  by severity and biohazard tier, flipping green with a verification seal once cleaned.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
                {[
                  { label: 'Active Waste Bin', bg: '#d94826' },
                  { label: 'Biohazard Authority Bin', bg: '#a8182e' },
                  { label: 'Verified Clean Bin', bg: '#1d7a57' },
                ].map((pin) => (
                  <div key={pin.label} style={{ background: '#ffffff', border: '1px solid rgba(23,30,25,0.12)', borderRadius: 12, padding: '10px 14px', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 28, height: 28, borderRadius: 8, background: pin.bg, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      <DustbinIcon size={15} color="#ffffff" />
                    </span>
                    <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>{pin.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Feature 2 (Dark) */}
            <div className="cs-card-dark cs-card-hover" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 12 }}>Email OTP + Scrypt</span>
                <h3 className="cs-display" style={{ margin: '0 0 10px', fontSize: '2.1rem', color: '#ffffff' }}>
                  VERIFIED EMAIL OTP ONBOARDING
                </h3>
                <p style={{ margin: 0, color: '#b7c6c2', lineHeight: 1.55, fontSize: '0.92rem' }}>
                  Register via 6-digit email OTP, then personalize your full name, password, date of birth, and address.
                </p>
              </div>
              <div className="cs-mono" style={{ background: '#272727', borderRadius: 10, padding: 12, fontSize: '0.75rem', color: '#ffe17c', border: '1px solid rgba(255,225,124,0.25)' }}>
                POST /api/v1/auth/otp/verify → 200 OK
                <br />
                scrypt(password, salt) + HMAC-SHA256
              </div>
            </div>

            {/* Feature 3 */}
            <div className="cs-card cs-card-hover" style={{ background: '#f8f9fa', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <span className="cs-badge cs-badge-slate" style={{ marginBottom: 12 }}>Hazard Guardrail</span>
                <h3 className="cs-display" style={{ margin: '0 0 10px', fontSize: '2.1rem' }}>
                  ZERO VOLUNTEER BIOHAZARD RISK
                </h3>
                <p style={{ margin: 0, color: 'rgba(23,30,25,0.72)', lineHeight: 1.55, fontSize: '0.92rem' }}>
                  Medical & industrial reports lock out volunteer claiming and route directly to municipal authority teams.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#a8182e', boxShadow: '0 0 0 6px rgba(168,24,46,0.18)' }} />
                <span className="cs-mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>AUTHORITY_DISPATCH_ONLY</span>
              </div>
            </div>

            {/* Feature 4 (Span 2 Dark) */}
            <div className="cs-card-dark cs-card-hover cs-bento-span-2" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 12 }}>Immutable Ledger</span>
                <h3 className="cs-display" style={{ margin: '0 0 10px', fontSize: '2.2rem', color: '#ffffff' }}>
                  ATOMIC ECOREWARDS & BEFORE/AFTER PROOF
                </h3>
                <p style={{ margin: 0, color: '#b7c6c2', maxWidth: 580, lineHeight: 1.55 }}>
                  SHA-256 media deduplication stops photo reuse. Once our Admin verification gate approves the
                  before/after pair, EcoPoints credit atomically with an auditable ledger certificate.
                </p>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  {['CT', 'VL', 'NG', 'AU', 'AD'].map((initials, idx) => (
                    <span
                      key={initials}
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: '50%',
                        background: idx % 2 === 0 ? '#ffe17c' : '#272727',
                        color: idx % 2 === 0 ? '#171e19' : '#ffffff',
                        border: '2px solid #171e19',
                        marginLeft: idx === 0 ? 0 : -10,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                      }}
                    >
                      {initials}
                    </span>
                  ))}
                  <span style={{ marginLeft: 12, fontSize: '0.84rem', color: '#b7c6c2', fontWeight: 600 }}>
                    5 Role Portals · Separate Admin Gate
                  </span>
                </div>
                <span className="cs-mono" style={{ color: '#ffe17c', fontSize: '0.8rem' }}>
                  idempotencyKey: cleanup_verified
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. HOW IT WORKS (1:2 Sticky Anton + 8xl hover numerals) */}
      <section id="how-it-works" style={{ background: '#171e19', color: '#ffffff', padding: '88px 0' }}>
        <div className="cs-container">
          <div className="cs-how-grid">
            <div className="cs-how-sticky">
              <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 14 }}>3-Step Workflow</span>
              <h2 className="cs-display" style={{ margin: 0, fontSize: 'clamp(3.2rem, 6vw, 5.2rem)', color: '#ffffff' }}>
                HOW IT WORKS.
              </h2>
              <p style={{ margin: '16px 0 0', color: '#b7c6c2', lineHeight: 1.6, fontSize: '1rem' }}>
                No fake metrics. Every pin, claim, and EcoPoint traces directly back to a real email-verified user and real photo hashes.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {[
                {
                  num: '01',
                  title: 'VERIFY EMAIL WITH OTP & SET PROFILE',
                  body: 'Enter your email, receive your 6-digit OTP code, and complete your profile with your full name, password, date of birth, and address.',
                },
                {
                  num: '02',
                  title: 'DROP A DUSTBIN PIN ON GOOGLE MAPS',
                  body: 'Select the waste category, snap a photo (SHA-256 fingerprinted in-browser), and place your Dustbin marker directly onto Google Maps.',
                },
                {
                  num: '03',
                  title: 'CLAIM, CLEAN & VERIFY BEFORE/AFTER PROOF',
                  body: 'Volunteers claim safe tasks exclusively and upload GPS-tagged before/after photos. Admin verification unlocks EcoPoints & certificates.',
                },
              ].map((step) => (
                <div key={step.num} className="cs-step-card">
                  <div className="cs-step-num">{step.num}</div>
                  <div>
                    <h3 className="cs-display" style={{ margin: '0 0 8px', fontSize: '1.9rem', color: '#ffffff' }}>
                      {step.title}
                    </h3>
                    <p style={{ margin: 0, color: '#b7c6c2', lineHeight: 1.6, fontSize: '0.96rem' }}>
                      {step.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 6. TESTIMONIAL HIGH-CONTRAST CARDS */}
      <section style={{ padding: '88px 0 104px', background: '#ffffff' }}>
        <div className="cs-container">
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 10 }}>Built For Civic Teams</span>
            <h2 className="cs-display" style={{ margin: 0, fontSize: 'clamp(2.6rem, 5vw, 4.2rem)' }}>
              DESIGNED FOR EVERY STAKEHOLDER.
            </h2>
          </div>

          <div className="cs-testimonials-grid">
            {[
              {
                name: 'CITIZEN REPORTERS',
                role: 'Neighbourhood Watch',
                quote:
                  'Dropping a Dustbin pin on Google Maps takes 20 seconds, and hazardous dumps automatically trigger municipal alerts without putting volunteers at risk.',
                center: false,
                initials: 'CR',
              },
              {
                name: 'VOLUNTEER & NGO CREWS',
                role: 'Field Cleanup Teams',
                quote:
                  'Exclusive task claiming means our volunteers never show up to a site already cleaned. Before-and-after verification keeps every reward fair and transparent.',
                center: true,
                initials: 'VN',
              },
              {
                name: 'ADMIN & MUNICIPAL COMMAND',
                role: 'Service Governance',
                quote:
                  'Dedicated admin credentials, audit logs, and reset OTP controls keep moderation strictly separated from citizen reporting and sponsor analytics.',
                center: false,
                initials: 'AM',
              },
            ].map((card) => (
              <article
                key={card.name}
                className={`cs-card ${card.center ? 'cs-testimonial-center' : ''}`}
                style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 20 }}
              >
                <div>
                  <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
                    {[0, 1, 2, 3, 4].map((i) => (
                      <StarIcon key={i} size={20} color="#ffe17c" />
                    ))}
                  </div>
                  <p style={{ margin: 0, fontSize: '1.08rem', fontWeight: 500, lineHeight: 1.55 }}>
                    “{card.quote}”
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: '50%',
                      background: card.center ? '#272727' : '#e5e7eb',
                      color: card.center ? '#ffe17c' : '#171e19',
                      filter: 'grayscale(100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: 'var(--cs-font-display)',
                      fontSize: '1.15rem',
                      border: '1px solid rgba(183,198,194,0.35)',
                    }}
                  >
                    {card.initials}
                  </div>
                  <div>
                    <div className="cs-display" style={{ fontSize: '1.15rem' }}>{card.name}</div>
                    <div style={{ fontSize: '0.8rem', opacity: 0.72 }}>{card.role}</div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 7. FINAL CTA (#ffe17c background + 10% Anton overlays) */}
      <section className="cs-final-cta">
        <div
          aria-hidden="true"
          className="cs-display"
          style={{
            position: 'absolute',
            inset: 0,
            fontSize: 'clamp(6rem, 18vw, 15rem)',
            color: 'rgba(23, 30, 25, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          CLEANSPOT. CLEANSPOT.
        </div>

        <div className="cs-container" style={{ position: 'relative', zIndex: 2, textAlign: 'center' }}>
          <h2 className="cs-display" style={{ margin: '0 auto 16px', fontSize: 'clamp(3.2rem, 7vw, 6rem)', maxWidth: 920 }}>
            READY TO CLEAN YOUR BLOCK?
          </h2>
          <p style={{ margin: '0 auto 28px', maxWidth: 640, fontSize: '1.25rem', lineHeight: 1.5, fontWeight: 500 }}>
            Sign up with your email OTP in seconds, drop your first Google Maps Dustbin pin, or enter the Admin Command portal.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onStartEmailOtp(ctaEmail);
            }}
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 12,
              flexWrap: 'wrap',
              maxWidth: 580,
              margin: '0 auto',
            }}
          >
            <input
              type="email"
              className="cs-input"
              style={{ flex: '1 1 260px', padding: '14px 20px', border: '2px solid #171e19' }}
              placeholder="Enter email for instant OTP..."
              value={ctaEmail}
              onChange={(e) => setCtaEmail(e.target.value)}
              required
            />
            <button
              type="submit"
              className="cs-btn"
              style={{
                background: '#171e19',
                color: '#ffffff',
                fontFamily: 'var(--cs-font-display)',
                fontSize: '1.25rem',
                padding: '14px 32px',
                borderRadius: 10,
                boxShadow: '0 16px 32px rgba(23, 30, 25, 0.25)',
              }}
            >
              JOIN WITH OTP
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
