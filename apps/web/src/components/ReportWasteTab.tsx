'use client';

import React, { useState } from 'react';
import {
  WASTE_CATEGORIES,
  WASTE_CATEGORY_METADATA,
  isHazardousCategory,
  type WasteCategory,
} from '../../../../shared/constants/waste-categories.ts';
import type { Report, ReportSeverity } from '../../../../shared/types/domain.ts';
import { HotspotMap } from '../../../../shared/web-ui/HotspotMap.tsx';
import { apiFetch, prepareImageUpload } from '../../../../shared/web-ui/client-helpers.ts';
import { DustbinIcon, MapPinIcon, ShieldAlertIcon, SparklesIcon } from '../../../../shared/web-ui/Icons.tsx';

export function ReportWasteTab({
  token,
  reports,
  mapsConfigured,
  onRequireLogin,
  onSubmitted,
  onToast,
}: {
  token: string | null;
  reports: Report[];
  mapsConfigured: boolean;
  onRequireLogin: () => void;
  onSubmitted: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({ lat: 12.9716, lng: 77.5946 });
  const [address, setAddress] = useState('');
  const [wasteCategory, setWasteCategory] = useState<WasteCategory>('plastic_waste');
  const [severity, setSeverity] = useState<ReportSeverity>('medium');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<{
    dataUrl: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
  } | null>(null);
  const [aiAdvisory, setAiAdvisory] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const catMeta = WASTE_CATEGORY_METADATA[wasteCategory];
  const hazardous = isHazardousCategory(wasteCategory);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareImageUpload(file);
      setPhoto(prepared);
      onToast(`Image SHA-256 computed (${prepared.sha256Hash.slice(0, 12)}…)`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to read image');
    }
  }

  function useCurrentGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onToast('Browser geolocation unavailable; click the Google Map to drop a Dustbin pin.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setCoords({ lat, lng });
        void runReverseGeocode(lat, lng);
        onToast('Updated coordinates from device GPS.');
      },
      () => onToast('Location permission denied; click the Google Map to set coordinates.'),
    );
  }

  async function runReverseGeocode(lat: number, lng: number) {
    const res = await apiFetch<{ formattedAddress: string }>('/api/v1/geocode/reverse', {
      method: 'POST',
      body: { latitude: lat, longitude: lng },
    });
    if (res.ok && res.data?.formattedAddress) {
      setAddress(res.data.formattedAddress);
    }
  }

  async function runAiCheck() {
    if (!token) return onRequireLogin();
    const res = await apiFetch<{ configured: boolean; predictedCategory: WasteCategory; note?: string }>(
      '/api/v1/ai/classify',
      {
        method: 'POST',
        token,
        body: {
          imageBase64OrUrl: photo?.dataUrl ?? '',
          mimeType: photo?.mimeType ?? 'image/jpeg',
          userSelectedCategory: wasteCategory,
        },
      },
    );
    if (res.ok && res.data) {
      setAiAdvisory(
        res.data.configured
          ? `AI suggests category: ${WASTE_CATEGORY_METADATA[res.data.predictedCategory].label}`
          : res.data.note ?? 'AI unconfigured — human moderator rules apply.',
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      onRequireLogin();
      return;
    }
    if (!photo) {
      onToast('Please upload a real photo of the waste site.');
      return;
    }
    if (address.trim().length < 4) {
      onToast('Please enter the street/landmark address or click Lookup on the map.');
      return;
    }
    if (description.trim().length < 10) {
      onToast('Description must be at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ report: Report; duplicateDetected: boolean }>('/api/v1/reports', {
        method: 'POST',
        token,
        body: {
          latitude: coords.lat,
          longitude: coords.lng,
          address,
          wasteCategory,
          severity,
          description,
          images: [
            {
              storagePath: photo.dataUrl,
              mimeType: photo.mimeType,
              fileSizeBytes: photo.fileSizeBytes,
              widthPx: 1280,
              heightPx: 960,
              sha256Hash: photo.sha256Hash,
              exifLatitude: coords.lat,
              exifLongitude: coords.lng,
              capturedAt: new Date().toISOString(),
            },
          ],
        },
      });

      if (!res.ok || !res.data) {
        onToast(res.error?.message ?? 'Failed to submit waste report.');
        return;
      }

      onToast(
        res.data.duplicateDetected
          ? 'Nearby active hotspot detected — linked as duplicate.'
          : `Dustbin pin added to Google Maps (${res.data.report.status})!`,
      );
      setDescription('');
      setPhoto(null);
      await onSubmitted();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cs-split-main">
      <form className="cs-card" onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="cs-card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="cs-display" style={{ margin: 0, fontSize: '1.85rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <DustbinIcon size={22} /> REPORT WASTE ON GOOGLE MAPS
            </h2>
            <p className="cs-card-subtitle">
              Your report immediately drops a Dustbin marker onto the live Google Map.
            </p>
          </div>
          {!token && (
            <button type="button" className="cs-btn cs-btn-accent cs-btn-sm" onClick={onRequireLogin}>
              Login Required
            </button>
          )}
        </div>

        <div className="cs-grid-2">
          <div className="cs-field">
            <label className="cs-label" htmlFor="waste-cat">Waste Category</label>
            <select
              id="waste-cat"
              className="cs-select"
              value={wasteCategory}
              onChange={(e) => setWasteCategory(e.target.value as WasteCategory)}
            >
              {WASTE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {WASTE_CATEGORY_METADATA[cat].label}
                </option>
              ))}
            </select>
          </div>

          <div className="cs-field">
            <label className="cs-label" htmlFor="waste-sev">Severity Level</label>
            <select
              id="waste-sev"
              className="cs-select"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as ReportSeverity)}
            >
              <option value="low">Low — Minor roadside litter</option>
              <option value="medium">Medium — Overflowing bin / pile</option>
              <option value="high">High — Drain blockage / heavy dump</option>
              <option value="critical">Critical — Biohazard / urgent</option>
            </select>
          </div>
        </div>

        <div className={`cs-alert ${hazardous ? 'cs-alert-danger' : 'cs-alert-warn'}`}>
          <ShieldAlertIcon size={18} />
          <div>
            <strong>{hazardous ? 'AUTHORITY-ONLY HAZARDOUS WASTE:' : 'Safety & Segregation:'}</strong>{' '}
            {catMeta.safetyWarning}
          </div>
        </div>

        <div className="cs-field">
          <label className="cs-label" htmlFor="report-addr">Street / Landmark Address</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="report-addr"
              className="cs-input"
              style={{ flex: 1, minWidth: 200 }}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Click map or enter street address"
              required
            />
            <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={useCurrentGps}>
              <MapPinIcon size={14} /> Use My GPS
            </button>
            <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={() => void runReverseGeocode(coords.lat, coords.lng)}>
              Lookup Address
            </button>
          </div>
        </div>

        <div className="cs-grid-2">
          <div className="cs-field">
            <label className="cs-label" htmlFor="rep-lat">Latitude</label>
            <input
              id="rep-lat"
              type="number"
              step="0.00001"
              className="cs-input cs-mono"
              value={coords.lat}
              onChange={(e) => setCoords((c) => ({ ...c, lat: Number(e.target.value) }))}
            />
          </div>
          <div className="cs-field">
            <label className="cs-label" htmlFor="rep-lng">Longitude</label>
            <input
              id="rep-lng"
              type="number"
              step="0.00001"
              className="cs-input cs-mono"
              value={coords.lng}
              onChange={(e) => setCoords((c) => ({ ...c, lng: Number(e.target.value) }))}
            />
          </div>
        </div>

        <div className="cs-field">
          <label className="cs-label" htmlFor="rep-desc">Observation Notes (min 10 chars)</label>
          <textarea
            id="rep-desc"
            rows={3}
            className="cs-textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe waste type, access notes, or nearby landmarks..."
            required
          />
        </div>

        <div className="cs-field">
          <label className="cs-label">Upload Waste Photo (JPEG/PNG/WebP · SHA-256 Verified)</label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void handleFileSelect(e)} />
            <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={() => void runAiCheck()}>
              <SparklesIcon size={14} /> AI Pre-Check
            </button>
          </div>
          {aiAdvisory && <div className="cs-alert cs-alert-info" style={{ marginTop: 6 }}>{aiAdvisory}</div>}
          {photo && (
            <div style={{ marginTop: 8 }}>
              <img src={photo.dataUrl} alt="Upload preview" className="cs-img-frame" style={{ maxHeight: 190 }} />
              <div className="cs-mono" style={{ fontSize: '0.73rem', opacity: 0.72, marginTop: 4 }}>
                SHA-256: {photo.sha256Hash}
              </div>
            </div>
          )}
        </div>

        <button type="submit" className="cs-btn cs-btn-yellow-anton" disabled={submitting}>
          {submitting ? 'Pinning Dustbin…' : 'Drop Dustbin Pin & Submit'}
        </button>
      </form>

      <div className="cs-card">
        <div className="cs-card-header">
          <div>
            <h3 className="cs-card-title">Click Google Map to Drop Dustbin Pin</h3>
            <p className="cs-card-subtitle">Pin exact coordinates where the waste is located</p>
          </div>
        </div>
        <HotspotMap
          reports={reports}
          pickMode
          pickedCoords={coords}
          onPickCoords={(c) => {
            setCoords(c);
            void runReverseGeocode(c.lat, c.lng);
          }}
          mapsConfigured={mapsConfigured}
        />
      </div>
    </div>
  );
}
