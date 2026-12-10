'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Report } from '../types/domain.ts';
import { WASTE_CATEGORY_METADATA } from '../constants/waste-categories.ts';
import { SEVERITY_COLOR_MAP, STATUS_BADGE_MAP } from './client-helpers.ts';
import { DustbinIcon, MapPinIcon, ShieldAlertIcon } from './Icons.tsx';

interface HotspotMapProps {
  reports: Report[];
  selectedReportId?: string | null;
  onSelectReport?: (report: Report) => void;
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  mapsConfigured?: boolean;
}

declare global {
  interface Window {
    google?: {
      maps?: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
          addListener: (ev: string, cb: (e: { latLng?: { lat: () => number; lng: () => number } }) => void) => void;
          panTo: (pos: { lat: number; lng: number }) => void;
          setZoom: (z: number) => void;
        };
        Marker: new (opts: Record<string, unknown>) => {
          setMap: (m: unknown) => void;
          addListener: (ev: string, cb: () => void) => void;
        };
        InfoWindow: new (opts: Record<string, unknown>) => {
          open: (map: unknown, marker: unknown) => void;
        };
        Size: new (w: number, h: number) => unknown;
        Point: new (x: number, y: number) => unknown;
      };
    };
  }
}

function buildDustbinSvgDataUrl(fillColor: string, badgeSymbol: string, isYellowHighlight = false): string {
  const stroke = '#171e19';
  const bodyColor = isYellowHighlight ? '#ffe17c' : fillColor;
  const iconStroke = isYellowHighlight ? '#171e19' : '#ffffff';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="52" viewBox="0 0 44 52">
    <path d="M22 50 C22 50 40 33 40 19 C40 9.06 31.94 1 22 1 C12.06 1 4 9.06 4 19 C4 33 22 50 22 50 Z" fill="${bodyColor}" stroke="${stroke}" stroke-width="2.2"/>
    <path d="M14 14 H30 M19 14 V11.5 H25 V14 M16 14 L17 26.5 H27 L28 14 M20 17.5 V23.5 M24 17.5 V23.5" fill="none" stroke="${iconStroke}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="34" cy="9" r="7" fill="#171e19" stroke="#ffffff" stroke-width="1.5"/>
    <text x="34" y="12.5" text-anchor="middle" font-family="sans-serif" font-size="9" font-weight="800" fill="#ffe17c">${badgeSymbol}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 };

export function HotspotMap({
  reports,
  selectedReportId,
  onSelectReport,
  pickMode = false,
  pickedCoords = null,
  onPickCoords,
  mapsConfigured = false,
}: HotspotMapProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'hazardous' | 'completed'>('all');
  const googleApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';
  const hasKey = Boolean(googleApiKey) || mapsConfigured;
  const [mapMode, setMapMode] = useState<'google' | 'grid'>(hasKey ? 'google' : 'grid');
  const [googleReady, setGoogleReady] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<InstanceType<NonNullable<NonNullable<Window['google']>['maps']>['Map']> | null>(null);
  const markersRef = useRef<Array<{ setMap: (m: unknown) => void }>>([]);

  const visibleReports = useMemo(() => {
    return reports.filter((r) => {
      if (filterMode === 'hazardous') return r.hazardLevel === 'hazardous_authority_only' || r.escalatedToAuthority;
      if (filterMode === 'completed') return r.status === 'COMPLETED';
      if (filterMode === 'active') return r.status !== 'COMPLETED' && r.status !== 'REJECTED' && r.status !== 'CANCELLED';
      return true;
    });
  }, [reports, filterMode]);

  const selected = visibleReports.find((r) => r.id === selectedReportId) ?? visibleReports[0] ?? null;

  // Load Google Maps JavaScript API when key is configured
  useEffect(() => {
    if (mapMode !== 'google' || !googleApiKey) return;
    if (window.google?.maps) {
      setGoogleReady(true);
      return;
    }

    const existing = document.querySelector('script[data-cleanspot-gmaps="1"]');
    if (existing) {
      const check = setInterval(() => {
        if (window.google?.maps) {
          setGoogleReady(true);
          clearInterval(check);
        }
      }, 200);
      return () => clearInterval(check);
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleApiKey)}`;
    script.async = true;
    script.defer = true;
    script.dataset.cleanspotGmaps = '1';
    script.onload = () => {
      if (window.google?.maps) setGoogleReady(true);
    };
    script.onerror = () => {
      setGoogleError('Google Maps JS could not load; switched to interactive Dustbin Grid.');
      setMapMode('grid');
    };
    document.head.appendChild(script);
  }, [mapMode, googleApiKey]);

  // Render Google Map & Dustbin Markers
  useEffect(() => {
    if (mapMode !== 'google' || !googleReady || !mapContainerRef.current || !window.google?.maps) return;
    const gmaps = window.google.maps;

    const initialCenter = pickedCoords
      ? { lat: pickedCoords.lat, lng: pickedCoords.lng }
      : visibleReports[0]
        ? { lat: visibleReports[0].latitude, lng: visibleReports[0].longitude }
        : DEFAULT_CENTER;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = new gmaps.Map(mapContainerRef.current, {
        center: initialCenter,
        zoom: 12,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
      });
    }

    const map = mapInstanceRef.current;

    if (pickMode && onPickCoords) {
      map.addListener('click', (e) => {
        if (!e.latLng) return;
        onPickCoords({
          lat: Number(e.latLng.lat().toFixed(5)),
          lng: Number(e.latLng.lng().toFixed(5)),
        });
      });
    }

    for (const m of markersRef.current) m.setMap(null);
    markersRef.current = [];

    for (const report of visibleReports) {
      const isHazard = report.hazardLevel === 'hazardous_authority_only';
      const isClean = report.status === 'COMPLETED';
      const pinColor = isClean ? '#1D7A57' : SEVERITY_COLOR_MAP[report.severity];
      const badgeSymbol = isHazard ? '!' : isClean ? '✓' : 'B';

      const marker = new gmaps.Marker({
        position: { lat: report.latitude, lng: report.longitude },
        map,
        title: `${WASTE_CATEGORY_METADATA[report.wasteCategory].label} — ${report.address}`,
        icon: {
          url: buildDustbinSvgDataUrl(pinColor, badgeSymbol, false),
          scaledSize: new gmaps.Size(40, 48),
          anchor: new gmaps.Point(20, 48),
        },
      });

      const info = new gmaps.InfoWindow({
        content: `<div style="font-family:sans-serif;max-width:240px;color:#171e19;">
          <strong style="font-size:13px;">🗑 ${WASTE_CATEGORY_METADATA[report.wasteCategory].label}</strong>
          <div style="font-size:12px;margin:4px 0;">${report.address}</div>
          <div style="font-size:11px;font-weight:700;">Status: ${STATUS_BADGE_MAP[report.status].label} · ${report.severity.toUpperCase()}</div>
        </div>`,
      });

      marker.addListener('click', () => {
        info.open(map, marker);
        onSelectReport?.(report);
      });

      markersRef.current.push(marker);
    }

    if (pickMode && pickedCoords) {
      const pickMarker = new gmaps.Marker({
        position: { lat: pickedCoords.lat, lng: pickedCoords.lng },
        map,
        title: 'Selected Waste Dustbin Pin',
        icon: {
          url: buildDustbinSvgDataUrl('#ffe17c', '+', true),
          scaledSize: new gmaps.Size(44, 52),
          anchor: new gmaps.Point(22, 52),
        },
      });
      markersRef.current.push(pickMarker);
    }
  }, [mapMode, googleReady, visibleReports, pickMode, pickedCoords, onPickCoords, onSelectReport]);

  // Dynamic spatial grid bounds centered around visible reports or default
  const gridBounds = useMemo(() => {
    const pts = [
      ...visibleReports.map((r) => ({ lat: r.latitude, lng: r.longitude })),
      ...(pickedCoords ? [pickedCoords] : []),
    ];
    if (pts.length === 0) {
      return { minLat: 12.92, maxLat: 13.02, minLng: 77.54, maxLng: 77.66 };
    }
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const minLat = Math.min(...lats) - 0.02;
    const maxLat = Math.max(...lats) + 0.02;
    const minLng = Math.min(...lngs) - 0.025;
    const maxLng = Math.max(...lngs) + 0.025;
    return { minLat, maxLat, minLng, maxLng };
  }, [visibleReports, pickedCoords]);

  function project(lat: number, lng: number) {
    const x = ((lng - gridBounds.minLng) / Math.max(0.01, gridBounds.maxLng - gridBounds.minLng)) * 100;
    const y = (1 - (lat - gridBounds.minLat) / Math.max(0.01, gridBounds.maxLat - gridBounds.minLat)) * 100;
    return { xPct: Math.max(8, Math.min(92, x)), yPct: Math.max(12, Math.min(88, y)) };
  }

  function handleGridClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!pickMode || !onPickCoords) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const yRatio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const lng = Number((gridBounds.minLng + xRatio * (gridBounds.maxLng - gridBounds.minLng)).toFixed(5));
    const lat = Number((gridBounds.maxLat - yRatio * (gridBounds.maxLat - gridBounds.minLat)).toFixed(5));
    onPickCoords({ lat, lng });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['all', 'active', 'hazardous', 'completed'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`cs-btn cs-btn-sm ${filterMode === mode ? 'cs-btn-primary' : 'cs-btn-outline'}`}
            >
              {mode === 'all' ? `All Dustbins (${reports.length})` : mode === 'active' ? 'Open Waste' : mode === 'hazardous' ? 'Hazardous' : 'Cleaned'}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {hasKey && (
            <button
              type="button"
              onClick={() => setMapMode('google')}
              className={`cs-btn cs-btn-sm ${mapMode === 'google' ? 'cs-btn-accent' : 'cs-btn-outline'}`}
            >
              Google Map Dustbins
            </button>
          )}
          <button
            type="button"
            onClick={() => setMapMode('grid')}
            className={`cs-btn cs-btn-sm ${mapMode === 'grid' ? 'cs-btn-accent' : 'cs-btn-outline'}`}
          >
            Spatial Dustbin Grid
          </button>
        </div>
      </div>

      {googleError && <div className="cs-alert cs-alert-warn">{googleError}</div>}

      {mapMode === 'google' && hasKey ? (
        <div className="cs-map-stage">
          <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />
          {!googleReady && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(23,30,25,0.08)',
                fontWeight: 700,
              }}
            >
              Loading Google Maps Dustbin Pins…
            </div>
          )}
          {pickMode && (
            <div
              style={{
                position: 'absolute',
                left: 12,
                bottom: 12,
                background: '#171e19',
                color: '#ffe17c',
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: '0.78rem',
                fontWeight: 700,
                border: '1px solid #ffe17c',
              }}
            >
              Click anywhere on Google Maps to drop your Waste Dustbin pin
            </div>
          )}
        </div>
      ) : (
        <div
          className="cs-map-stage cs-grid-bg"
          onClick={handleGridClick}
          style={{ cursor: pickMode ? 'crosshair' : 'default' }}
          role="region"
          aria-label="Interactive dustbin hotspot map"
        >
          {visibleReports.length === 0 && !pickMode && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: 24,
                color: 'rgba(23,30,25,0.6)',
              }}
            >
              <DustbinIcon size={36} />
              <strong style={{ marginTop: 10, color: '#171e19' }}>No waste dustbin pins reported yet</strong>
              <span style={{ fontSize: '0.84rem', marginTop: 4 }}>
                Submitted reports will immediately appear here and on Google Maps as Dustbin pins.
              </span>
            </div>
          )}

          {visibleReports.map((report) => {
            const pos = project(report.latitude, report.longitude);
            const isSelected = selected?.id === report.id;
            const isHazard = report.hazardLevel === 'hazardous_authority_only';
            const isClean = report.status === 'COMPLETED';
            const pinColor = isClean ? '#1D7A57' : SEVERITY_COLOR_MAP[report.severity];

            return (
              <button
                key={report.id}
                type="button"
                className={`cs-map-pin ${isSelected ? 'is-selected' : ''}`}
                style={{ left: `${pos.xPct}%`, top: `${pos.yPct}%` }}
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSelectReport?.(report);
                }}
                title={`${WASTE_CATEGORY_METADATA[report.wasteCategory].label} — ${report.address}`}
              >
                <div
                  style={{
                    width: isSelected ? 40 : 34,
                    height: isSelected ? 40 : 34,
                    borderRadius: '12px',
                    background: pinColor,
                    color: '#ffffff',
                    border: isSelected ? '3px solid #ffe17c' : '2px solid #171e19',
                    boxShadow: '0 8px 18px rgba(0,0,0,0.22)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                  }}
                >
                  <DustbinIcon size={18} color="#ffffff" />
                  {isHazard && (
                    <span
                      style={{
                        position: 'absolute',
                        top: -6,
                        right: -6,
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        background: '#ffe17c',
                        color: '#171e19',
                        fontSize: '0.68rem',
                        fontWeight: 900,
                        border: '1px solid #171e19',
                      }}
                    >
                      !
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {pickMode && pickedCoords && (
            (() => {
              const p = project(pickedCoords.lat, pickedCoords.lng);
              return (
                <div
                  style={{
                    position: 'absolute',
                    left: `${p.xPct}%`,
                    top: `${p.yPct}%`,
                    transform: 'translate(-50%, -100%)',
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    border: '2px solid #171e19',
                    background: '#ffe17c',
                    color: '#171e19',
                    boxShadow: '0 0 0 6px rgba(255,225,124,0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <DustbinIcon size={20} color="#171e19" />
                </div>
              );
            })()
          )}

          {pickMode && (
            <div
              style={{
                position: 'absolute',
                left: 12,
                bottom: 12,
                background: '#171e19',
                color: '#ffe17c',
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: '0.78rem',
                fontWeight: 700,
              }}
            >
              Click map to drop Dustbin pin
            </div>
          )}
        </div>
      )}

      {selected && (
        <div
          style={{
            background: '#f8f9fa',
            border: '1px solid rgba(23,30,25,0.12)',
            borderRadius: 12,
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ color: selected.hazardLevel === 'hazardous_authority_only' ? '#a8182e' : '#171e19' }}>
              {selected.hazardLevel === 'hazardous_authority_only' ? <ShieldAlertIcon size={18} /> : <MapPinIcon size={18} />}
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                {WASTE_CATEGORY_METADATA[selected.wasteCategory].label} · {selected.address}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'rgba(23,30,25,0.65)' }} className="cs-mono">
                {selected.latitude.toFixed(5)}, {selected.longitude.toFixed(5)} · Severity: {selected.severity.toUpperCase()}
              </div>
            </div>
          </div>
          <span className={`cs-badge cs-badge-${STATUS_BADGE_MAP[selected.status].tone}`}>
            {STATUS_BADGE_MAP[selected.status].label}
          </span>
        </div>
      )}
    </div>
  );
}
