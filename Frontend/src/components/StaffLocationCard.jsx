import React, { useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    ExternalLink,
    LocateFixed,
    MapPin,
    RefreshCw,
    Save
} from 'lucide-react';
import { api } from '../services/api';
import { formatDistanceMeters, validateLocationSettings } from '../utils/staffAttendanceUtils';

const RADIUS_PRESETS = [50, 100, 200, 500];

export default function StaffLocationCard({ locationSettings, onSaved, tUI, notify }) {
    const [required, setRequired] = useState(Boolean(locationSettings?.required));
    const [label, setLabel] = useState(locationSettings?.label || '');
    const [latitude, setLatitude] = useState(
        locationSettings?.latitude !== null && locationSettings?.latitude !== undefined
            ? String(locationSettings.latitude)
            : ''
    );
    const [longitude, setLongitude] = useState(
        locationSettings?.longitude !== null && locationSettings?.longitude !== undefined
            ? String(locationSettings.longitude)
            : ''
    );
    const [radiusMeters, setRadiusMeters] = useState(String(locationSettings?.radiusMeters || 100));
    const [errors, setErrors] = useState({});
    const [locating, setLocating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [geoHint, setGeoHint] = useState(null);

    useEffect(() => {
        if (!locationSettings) return;
        setRequired(Boolean(locationSettings.required));
        setLabel(locationSettings.label || '');
        setLatitude(
            locationSettings.latitude !== null && locationSettings.latitude !== undefined
                ? String(locationSettings.latitude)
                : ''
        );
        setLongitude(
            locationSettings.longitude !== null && locationSettings.longitude !== undefined
                ? String(locationSettings.longitude)
                : ''
        );
        setRadiusMeters(String(locationSettings.radiusMeters || 100));
    }, [locationSettings]);

    const parsedCoords = useMemo(() => {
        const rawLat = String(latitude).trim();
        const rawLng = String(longitude).trim();
        if (rawLat === '' || rawLng === '') return null;
        const lat = Number(rawLat);
        const lng = Number(rawLng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            return null;
        }
        return { lat, lng };
    }, [latitude, longitude]);

    const mapPreviewUrl = useMemo(() => {
        if (!parsedCoords) return '';
        const lat = encodeURIComponent(parsedCoords.lat.toFixed(6));
        const lng = encodeURIComponent(parsedCoords.lng.toFixed(6));
        return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;
    }, [parsedCoords]);

    function handleUseCurrentLocation() {
        if (!navigator?.geolocation) {
            setGeoHint({ tone: 'error', text: tUI('Geolocation is not supported on this browser.') });
            return;
        }
        setLocating(true);
        setGeoHint(null);
        navigator.geolocation.getCurrentPosition(
            position => {
                const nextLat = position.coords.latitude.toFixed(7);
                const nextLng = position.coords.longitude.toFixed(7);
                const acc = Math.round(position.coords.accuracy || 0);
                setLatitude(nextLat);
                setLongitude(nextLng);
                setErrors(prev => ({ ...prev, latitude: undefined, longitude: undefined }));
                setGeoHint({
                    tone: 'success',
                    text: acc > 0
                        ? `${tUI('Current location captured')} (±${acc} m)`
                        : tUI('Current location captured')
                });
                setLocating(false);
            },
            err => {
                const message = err?.code === 1
                    ? tUI('Location permission was denied. Please allow location access in your browser.')
                    : err?.code === 3
                        ? tUI('Location request timed out. Try again outdoors or near a window.')
                        : tUI('Could not read your current location. Check GPS settings and try again.');
                setGeoHint({ tone: 'error', text: message });
                setLocating(false);
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
    }

    async function handleSubmit(event) {
        event.preventDefault();
        const draft = {
            required,
            latitude: String(latitude).trim(),
            longitude: String(longitude).trim(),
            radiusMeters: Number(radiusMeters)
        };
        const check = validateLocationSettings(draft);
        if (!check.valid) {
            setErrors(check.errors);
            return;
        }
        setErrors({});
        setSaving(true);
        try {
            const payload = {
                required,
                latitude: draft.latitude === '' ? null : Number(draft.latitude),
                longitude: draft.longitude === '' ? null : Number(draft.longitude),
                radiusMeters: Math.round(Number(draft.radiusMeters)),
                label: label.trim() || null
            };
            const res = await api.put('/staff/location', payload);
            notify?.(tUI('Attendance location settings saved.'));
            onSaved?.(res?.location || {
                ...payload,
                configured: payload.latitude !== null && payload.longitude !== null
            });
        } catch (err) {
            notify?.(err?.message || tUI('Could not save location settings.'));
        } finally {
            setSaving(false);
        }
    }

    const activeRadius = Number(radiusMeters) || 100;
    const isConfigured = Boolean(parsedCoords);
    const statusTone = required ? (isConfigured ? 'is-success' : 'is-warning') : 'is-neutral';
    const statusLabel = required
        ? (isConfigured
            ? `${tUI('GPS Required')} · ${formatDistanceMeters(activeRadius)}`
            : tUI('GPS Not Set'))
        : tUI('Optional');

    return (
        <form className="staff-location-card" onSubmit={handleSubmit} noValidate>
            <div className="staff-location-head">
                <div className="staff-location-title">
                    <span className="staff-location-icon" aria-hidden="true">
                        <MapPin size={20} strokeWidth={1.9} />
                    </span>
                    <div>
                        <h2>{tUI('Shop Attendance Location')}</h2>
                        <p>{tUI('Restrict staff QR check-in and check-out to devices physically within your allowed distance from the shop.')}</p>
                    </div>
                </div>
                <span className={`staff-status-badge ${statusTone}`}>{statusLabel}</span>
            </div>

            <label className="staff-location-toggle">
                <input
                    type="checkbox"
                    checked={required}
                    onChange={e => setRequired(e.target.checked)}
                />
                <span>
                    <strong>{tUI('Require GPS location when staff scan attendance')}</strong>
                    <small>{tUI('If enabled, staff must turn on location access and stand inside the allowed radius before scanning or uploading a QR code.')}</small>
                </span>
            </label>

            <div className="staff-location-grid">
                <label className="field-block staff-location-full">
                    <span>{tUI('Location Label')}</span>
                    <input
                        type="text"
                        className="text-field"
                        maxLength={120}
                        value={label}
                        onChange={e => setLabel(e.target.value)}
                        placeholder={tUI('e.g. Main Counter – Phnom Penh')}
                    />
                </label>

                <label className="field-block">
                    <span>{tUI('Latitude')}</span>
                    <input
                        type="number"
                        step="any"
                        className={`text-field${errors.latitude ? ' is-invalid' : ''}`}
                        value={latitude}
                        onChange={e => { setLatitude(e.target.value); setErrors(prev => ({ ...prev, latitude: undefined })); }}
                        placeholder="11.5563738"
                    />
                    {errors.latitude && <small className="field-error">{tUI(errors.latitude)}</small>}
                </label>

                <label className="field-block">
                    <span>{tUI('Longitude')}</span>
                    <input
                        type="number"
                        step="any"
                        className={`text-field${errors.longitude ? ' is-invalid' : ''}`}
                        value={longitude}
                        onChange={e => { setLongitude(e.target.value); setErrors(prev => ({ ...prev, longitude: undefined })); }}
                        placeholder="104.9282099"
                    />
                    {errors.longitude && <small className="field-error">{tUI(errors.longitude)}</small>}
                </label>
            </div>

            <div className="staff-location-tools">
                <button
                    type="button"
                    className="button button-outline"
                    onClick={handleUseCurrentLocation}
                    disabled={locating}
                >
                    {locating
                        ? <RefreshCw size={15} strokeWidth={2} className="spin-icon" />
                        : <LocateFixed size={15} strokeWidth={2} />}
                    {tUI(locating ? 'Getting location...' : 'Use Current Location')}
                </button>
                {mapPreviewUrl && (
                    <a
                        className="button button-outline"
                        href={mapPreviewUrl}
                        target="_blank"
                        rel="noreferrer"
                    >
                        <ExternalLink size={15} strokeWidth={1.9} />
                        {tUI('Preview on Map')}
                    </a>
                )}
            </div>

            {geoHint && (
                <div className={`staff-location-hint is-${geoHint.tone}`} role={geoHint.tone === 'error' ? 'alert' : 'status'}>
                    {geoHint.tone === 'success'
                        ? <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
                        : <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />}
                    <span>{geoHint.text}</span>
                </div>
            )}

            <div className="staff-location-radius-section">
                <label className="field-block staff-radius-input-wrap">
                    <span>{tUI('Allowed Distance (meters)')}</span>
                    <input
                        type="number"
                        min={10}
                        max={5000}
                        step={1}
                        className={`text-field${errors.radiusMeters ? ' is-invalid' : ''}`}
                        value={radiusMeters}
                        onChange={e => { setRadiusMeters(e.target.value); setErrors(prev => ({ ...prev, radiusMeters: undefined })); }}
                    />
                    {errors.radiusMeters && <small className="field-error">{tUI(errors.radiusMeters)}</small>}
                </label>
                <div className="staff-radius-presets" role="group" aria-label={tUI('Quick distance presets')}>
                    {RADIUS_PRESETS.map(preset => (
                        <button
                            key={preset}
                            type="button"
                            className={`staff-radius-chip${Number(radiusMeters) === preset ? ' is-active' : ''}`}
                            onClick={() => { setRadiusMeters(String(preset)); setErrors(prev => ({ ...prev, radiusMeters: undefined })); }}
                        >
                            {preset} m
                        </button>
                    ))}
                </div>
                <small className="staff-location-note">
                    {tUI('Recommended: 50–150 meters for indoor cafes and shops to account for phone GPS accuracy. Exact shop coordinates are never shown on the public scan page.')}
                </small>
            </div>

            <div className="staff-location-footer">
                <button type="submit" className="button button-primary" disabled={saving}>
                    {saving
                        ? <RefreshCw size={16} strokeWidth={2} className="spin-icon" />
                        : <Save size={16} strokeWidth={2} />}
                    {tUI(saving ? 'Saving...' : 'Save Location Settings')}
                </button>
            </div>
        </form>
    );
}
