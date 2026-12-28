import React, { useEffect, useRef, useState } from 'react';
import { Bot, Monitor, Save, ShieldCheck, Smartphone, Trash2, Upload } from 'lucide-react';
import { api } from '../services/api';
import UserAvatar from './UserAvatar';
import {
    isValidBrandingImageUrl as isValidImageInput,
    normalizeAppBranding,
    resolveHomeScreenIconSrc
} from '../utils/appBranding';

export default function SuperAdminProfilePage({ app }) {
    const { currentUser, profileSaved, notify, tUI, appBranding, onAppBrandingChange } = app;
    const [profile, setProfile] = useState({
        name: currentUser?.name || '',
        email: currentUser?.email || '',
        profileImageUrl: currentUser?.profileImage || '',
        currentPassword: '',
        password: '',
        password_confirmation: ''
    });
    const [platformSettings, setPlatformSettings] = useState({
        platformName: appBranding?.platformName || 'Goodday SaaS POS',
        appShortName: appBranding?.shortName || 'Goodday POS',
        appLogoUrl: appBranding?.appLogoUrl || '',
        appThemeColor: appBranding?.themeColor || '#009944',
        appBackgroundColor: appBranding?.backgroundColor || '#08120c',
        appLogoUpdatedAt: appBranding?.updatedAt || '',
        supportContact: '',
        defaultTrialDays: 30,
        telegramConfigured: false,
        hasCustomTelegramToken: false,
        telegramBotUsername: '',
        telegramBotId: '',
        telegramBotToken: '',
        clearTelegramBotToken: false
    });
    const [savingProfile, setSavingProfile] = useState(false);
    const [savingPhoto, setSavingPhoto] = useState(false);
    const [savingAppLogo, setSavingAppLogo] = useState(false);
    const [savingSettings, setSavingSettings] = useState(false);
    const [photoPreview, setPhotoPreview] = useState('');
    const [appLogoPreview, setAppLogoPreview] = useState('');
    const previewRef = useRef('');
    const appLogoPreviewRef = useRef('');
    const fileInputRef = useRef(null);
    const appLogoInputRef = useRef(null);

    useEffect(() => () => {
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        if (appLogoPreviewRef.current) URL.revokeObjectURL(appLogoPreviewRef.current);
    }, []);

    useEffect(() => {
        setProfile(prev => ({
            ...prev,
            name: currentUser?.name || prev.name,
            email: currentUser?.email || prev.email,
            profileImageUrl: currentUser?.profileImage || ''
        }));
    }, [currentUser?.id, currentUser?.profileImage]);

    useEffect(() => {
        api.get('/super-admin/settings')
            .then(res => setPlatformSettings(prev => ({
                ...prev,
                ...res,
                telegramBotToken: '',
                clearTelegramBotToken: false
            })))
            .catch(() => {});
    }, []);

    function setLocalPreview(file) {
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        previewRef.current = file ? URL.createObjectURL(file) : '';
        setPhotoPreview(previewRef.current);
    }

    function setLocalAppLogoPreview(file) {
        if (appLogoPreviewRef.current) URL.revokeObjectURL(appLogoPreviewRef.current);
        appLogoPreviewRef.current = file ? URL.createObjectURL(file) : '';
        setAppLogoPreview(appLogoPreviewRef.current);
    }

    async function handleUploadAppLogo(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        setLocalAppLogoPreview(file);
        const formData = new FormData();
        formData.append('logo', file);
        setSavingAppLogo(true);
        try {
            const res = await api.postForm('/super-admin/app-logo', formData);
            const nextBranding = normalizeAppBranding(res?.branding || {
                ...platformSettings,
                appLogoUrl: res?.appLogoUrl || '',
                updatedAt: res?.appLogoUpdatedAt || ''
            });
            setPlatformSettings(prev => ({
                ...prev,
                appLogoUrl: nextBranding.appLogoUrl,
                appLogoUpdatedAt: nextBranding.updatedAt
            }));
            if (onAppBrandingChange) onAppBrandingChange(nextBranding);
            setLocalAppLogoPreview(null);
            notify(tUI('Home screen logo updated.'));
        } catch (error) {
            setLocalAppLogoPreview(null);
            notify(error.message || tUI('Could not upload home screen logo.'));
        } finally {
            setSavingAppLogo(false);
            if (appLogoInputRef.current) appLogoInputRef.current.value = '';
        }
    }

    async function handleRemoveAppLogo() {
        setSavingAppLogo(true);
        try {
            const res = await api.delete('/super-admin/app-logo');
            const nextBranding = normalizeAppBranding(res?.branding || {
                ...platformSettings,
                appLogoUrl: '',
                updatedAt: res?.appLogoUpdatedAt || '',
                iconsReady: false
            });
            setPlatformSettings(prev => ({
                ...prev,
                appLogoUrl: '',
                appLogoUpdatedAt: nextBranding.updatedAt
            }));
            if (onAppBrandingChange) onAppBrandingChange(nextBranding);
            setLocalAppLogoPreview(null);
            notify(tUI('Home screen logo reset to default.'));
        } catch (error) {
            notify(error.message || tUI('Could not remove home screen logo.'));
        } finally {
            setSavingAppLogo(false);
        }
    }

    async function handleUploadPhoto(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        setLocalPreview(file);
        const formData = new FormData();
        formData.append('profileImage', file);
        setSavingPhoto(true);
        try {
            const updated = await api.postForm('/profile/photo', formData);
            profileSaved(updated);
            setProfile(prev => ({ ...prev, profileImageUrl: updated?.profileImage || '' }));
            setLocalPreview(null);
            notify(tUI('Profile picture updated.'));
        } catch (error) {
            setLocalPreview(null);
            notify(error.message || 'Could not upload photo.');
        } finally {
            setSavingPhoto(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    }

    async function handleRemovePhoto() {
        setSavingPhoto(true);
        try {
            const updated = await api.delete('/profile/photo');
            profileSaved(updated);
            setProfile(prev => ({ ...prev, profileImageUrl: '' }));
            setLocalPreview(null);
            notify(tUI('Profile picture removed.'));
        } catch (error) {
            notify(error.message || 'Could not remove photo.');
        } finally {
            setSavingPhoto(false);
        }
    }

    async function saveProfile(event) {
        event.preventDefault();
        if (!isValidImageInput(profile.profileImageUrl)) {
            notify(tUI('Please enter a valid http(s):// or /storage/ image URL.'));
            return;
        }
        setSavingProfile(true);
        try {
            const payload = {
                name: profile.name.trim(),
                email: profile.email.trim().toLowerCase(),
                profileImageUrl: profile.profileImageUrl.trim()
            };
            if (profile.password) {
                payload.currentPassword = profile.currentPassword;
                payload.password = profile.password;
                payload.password_confirmation = profile.password_confirmation;
            }
            const updated = await api.put('/profile', payload);
            profileSaved(updated);
            setProfile(prev => ({
                ...prev,
                profileImageUrl: updated?.profileImage || '',
                currentPassword: '',
                password: '',
                password_confirmation: ''
            }));
            notify(tUI('Super Admin profile updated.'));
        } catch (error) {
            notify(error.message || 'Could not update profile.');
        } finally {
            setSavingProfile(false);
        }
    }

    async function savePlatform(event) {
        event.preventDefault();
        const trimmedAppLogo = String(platformSettings.appLogoUrl || '').trim();
        if (!isValidImageInput(trimmedAppLogo)) {
            notify(tUI('Please enter a valid http(s):// or /storage/ image URL.'));
            return;
        }
        setSavingSettings(true);
        try {
            const payload = {
                platformName: platformSettings.platformName,
                appShortName: String(platformSettings.appShortName || '').trim(),
                appLogoUrl: trimmedAppLogo,
                appThemeColor: /^#[0-9a-fA-F]{6}$/.test(String(platformSettings.appThemeColor || ''))
                    ? String(platformSettings.appThemeColor).toLowerCase()
                    : '#009944',
                appBackgroundColor: /^#[0-9a-fA-F]{6}$/.test(String(platformSettings.appBackgroundColor || ''))
                    ? String(platformSettings.appBackgroundColor).toLowerCase()
                    : '#08120c',
                supportContact: platformSettings.supportContact,
                defaultTrialDays: Number(platformSettings.defaultTrialDays || 30),
                telegramBotUsername: String(platformSettings.telegramBotUsername || '').trim().replace(/^@/, ''),
                telegramBotId: String(platformSettings.telegramBotId || '').trim()
            };
            if (platformSettings.clearTelegramBotToken) {
                payload.clearTelegramBotToken = true;
            } else if (platformSettings.telegramBotToken.trim()) {
                payload.telegramBotToken = platformSettings.telegramBotToken.trim();
            }
            const updated = await api.put('/super-admin/settings', payload);
            setPlatformSettings(prev => ({
                ...prev,
                ...updated,
                telegramBotToken: '',
                clearTelegramBotToken: false
            }));
            if (onAppBrandingChange) {
                onAppBrandingChange(normalizeAppBranding({
                    platformName: updated?.platformName || payload.platformName,
                    shortName: updated?.appShortName || payload.appShortName,
                    appLogoUrl: updated?.appLogoUrl ?? payload.appLogoUrl,
                    themeColor: updated?.appThemeColor || payload.appThemeColor,
                    backgroundColor: updated?.appBackgroundColor || payload.appBackgroundColor,
                    updatedAt: updated?.appLogoUpdatedAt || String(Date.now())
                }));
            }
            notify(tUI('Platform settings saved.'));
        } catch (error) {
            notify(error.message || 'Could not save platform settings.');
        } finally {
            setSavingSettings(false);
        }
    }

    const effectiveProfileUrl = photoPreview || (isValidImageInput(profile.profileImageUrl) ? profile.profileImageUrl.trim() : currentUser?.profileImage);
    const previewBranding = normalizeAppBranding({
        platformName: platformSettings.platformName,
        shortName: platformSettings.appShortName,
        appLogoUrl: isValidImageInput(platformSettings.appLogoUrl) ? platformSettings.appLogoUrl : '',
        themeColor: platformSettings.appThemeColor,
        backgroundColor: platformSettings.appBackgroundColor,
        updatedAt: platformSettings.appLogoUpdatedAt
    });
    const effectiveAppLogoUrl = appLogoPreview || resolveHomeScreenIconSrc(previewBranding, '180.png');
    const previewShortName = previewBranding.shortName || 'Goodday POS';

    return (
        <section className="saas-profile-page">
            <div className="page-heading">
                <span className="eyebrow">{tUI('PLATFORM OWNER')}</span>
                <h1>{tUI('Super Admin Profile & Settings')}</h1>
                <p>{tUI('Update your credentials and global SaaS platform defaults.')}</p>
            </div>

            <div className="saas-profile-grid">
                <form className="panel-card saas-form-card" onSubmit={saveProfile}>
                    <div className="saas-card-head">
                        <ShieldCheck size={20} />
                        <h2>{tUI('Account Security')}</h2>
                    </div>
                    <div className="profile-photo-row">
                        <UserAvatar
                            user={{ ...currentUser, profileImage: effectiveProfileUrl }}
                            className="profile-photo-avatar"
                        />
                        <div className="saas-media-meta">
                            <strong>{tUI('Profile Photo')}</strong>
                            <p className="profile-photo-hint">{tUI('Upload JPG, PNG, or WebP (max 2 MB) or paste an image link below.')}</p>
                            <div className="profile-photo-controls">
                                <label className="button button-outline button-small">
                                    <Upload size={14} /> {tUI(savingPhoto ? 'Saving...' : 'Upload Photo')}
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        onChange={handleUploadPhoto}
                                        disabled={savingPhoto}
                                        hidden
                                    />
                                </label>
                                {(currentUser?.profileImage || profile.profileImageUrl) && (
                                    <button type="button" className="button button-outline button-small" onClick={handleRemovePhoto} disabled={savingPhoto}>
                                        <Trash2 size={14} /> {tUI('Remove')}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                    <label className="field-label">
                        {tUI('Photo URL (optional)')}
                        <input
                            className="text-field"
                            type="text"
                            value={profile.profileImageUrl}
                            onChange={e => setProfile({ ...profile, profileImageUrl: e.target.value })}
                            placeholder="https://... or /storage/..."
                        />
                    </label>
                    <label className="field-label">
                        {tUI('Full Name')}
                        <input className="text-field" value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} required />
                    </label>
                    <label className="field-label">
                        {tUI('Email')}
                        <input className="text-field" type="email" value={profile.email} onChange={e => setProfile({ ...profile, email: e.target.value })} required />
                    </label>
                    <div className="saas-divider-heading">{tUI('Change Password (optional)')}</div>
                    <label className="field-label">
                        {tUI('Current Password')}
                        <input className="text-field" type="password" value={profile.currentPassword} onChange={e => setProfile({ ...profile, currentPassword: e.target.value })} />
                    </label>
                    <label className="field-label">
                        {tUI('New Password')}
                        <input className="text-field" type="password" minLength={6} value={profile.password} onChange={e => setProfile({ ...profile, password: e.target.value })} />
                    </label>
                    <label className="field-label">
                        {tUI('Confirm New Password')}
                        <input className="text-field" type="password" minLength={6} value={profile.password_confirmation} onChange={e => setProfile({ ...profile, password_confirmation: e.target.value })} />
                    </label>
                    <button type="submit" className="button button-primary" disabled={savingProfile}>
                        <Save size={16} /> {savingProfile ? tUI('Saving...') : tUI('Save Profile')}
                    </button>
                </form>

                <form className="panel-card saas-form-card" onSubmit={savePlatform}>
                    <h2>{tUI('Platform Defaults')}</h2>
                    <label className="field-label">
                        {tUI('Platform Name')}
                        <input className="text-field" value={platformSettings.platformName} onChange={e => setPlatformSettings({ ...platformSettings, platformName: e.target.value })} />
                    </label>
                    <label className="field-label">
                        {tUI('Support Contact (Phone / Telegram)')}
                        <input className="text-field" value={platformSettings.supportContact} onChange={e => setPlatformSettings({ ...platformSettings, supportContact: e.target.value })} placeholder="@support_handle" />
                    </label>
                    <label className="field-label">
                        {tUI('Default Trial Days')}
                        <input className="text-field" type="number" min={1} max={365} value={platformSettings.defaultTrialDays} onChange={e => setPlatformSettings({ ...platformSettings, defaultTrialDays: e.target.value })} />
                    </label>

                    <div className="saas-pro-section app-branding-section">
                        <div className="saas-card-head">
                            <Smartphone size={17} />
                            <strong>{tUI('Home Screen & App Logo')}</strong>
                        </div>
                        <p className="muted-copy">
                            {tUI('Shown when users add this app to their home screen on iPhone, Android, or Desktop.')}
                        </p>

                        <div className="saas-logo-upload-row app-branding-upload-row">
                            <div
                                className="app-branding-preview-main"
                                style={{ backgroundColor: previewBranding.backgroundColor }}
                            >
                                <img src={effectiveAppLogoUrl} alt={previewShortName} />
                            </div>
                            <div className="saas-media-meta">
                                <strong>{tUI('App Icon (PNG, JPG, WebP)')}</strong>
                                <p className="profile-photo-hint">
                                    {tUI('Use a square image (512×512 recommended, max 4 MB). Automatically sized for iPhone, Android, and Desktop.')}
                                </p>
                                <div className="profile-photo-controls">
                                    <label className="button button-outline button-small">
                                        <Upload size={14} /> {tUI(savingAppLogo ? 'Saving...' : 'Upload Logo')}
                                        <input
                                            ref={appLogoInputRef}
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            onChange={handleUploadAppLogo}
                                            disabled={savingAppLogo}
                                            hidden
                                        />
                                    </label>
                                    {platformSettings.appLogoUrl && (
                                        <button
                                            type="button"
                                            className="button button-outline button-small"
                                            onClick={handleRemoveAppLogo}
                                            disabled={savingAppLogo}
                                        >
                                            <Trash2 size={14} /> {tUI('Reset Default')}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        <label className="field-label">
                            {tUI('Home Screen Logo URL (optional)')}
                            <input
                                className="text-field"
                                type="text"
                                value={platformSettings.appLogoUrl || ''}
                                onChange={e => setPlatformSettings({ ...platformSettings, appLogoUrl: e.target.value })}
                                placeholder="https://... or /storage/..."
                            />
                        </label>

                        <label className="field-label">
                            {tUI('Home Screen Short Name (max 12 chars)')}
                            <input
                                className="text-field"
                                maxLength={20}
                                value={platformSettings.appShortName || ''}
                                onChange={e => setPlatformSettings({ ...platformSettings, appShortName: e.target.value })}
                                placeholder="Goodday POS"
                            />
                            <small>{tUI('Short labels prevent "..." truncation under the icon on iPhone and Android.')}</small>
                        </label>

                        <div className="form-grid">
                            <label className="field-label">
                                {tUI('Theme Color')}
                                <div className="color-field-row">
                                    <input
                                        type="color"
                                        className="color-swatch-input"
                                        value={previewBranding.themeColor}
                                        onChange={e => setPlatformSettings({ ...platformSettings, appThemeColor: e.target.value })}
                                        aria-label={tUI('Theme Color')}
                                    />
                                    <input
                                        className="text-field"
                                        value={platformSettings.appThemeColor || ''}
                                        onChange={e => setPlatformSettings({ ...platformSettings, appThemeColor: e.target.value })}
                                        placeholder="#009944"
                                        maxLength={7}
                                    />
                                </div>
                            </label>
                            <label className="field-label">
                                {tUI('Icon Background Color')}
                                <div className="color-field-row">
                                    <input
                                        type="color"
                                        className="color-swatch-input"
                                        value={previewBranding.backgroundColor}
                                        onChange={e => setPlatformSettings({ ...platformSettings, appBackgroundColor: e.target.value })}
                                        aria-label={tUI('Icon Background Color')}
                                    />
                                    <input
                                        className="text-field"
                                        value={platformSettings.appBackgroundColor || ''}
                                        onChange={e => setPlatformSettings({ ...platformSettings, appBackgroundColor: e.target.value })}
                                        placeholder="#08120c"
                                        maxLength={7}
                                    />
                                </div>
                            </label>
                        </div>

                        <div className="app-icon-device-previews" aria-label={tUI('Home screen icon previews')}>
                            <div className="app-icon-preview-item">
                                <div className="app-icon-shape is-ios" style={{ backgroundColor: previewBranding.backgroundColor }}>
                                    <img src={effectiveAppLogoUrl} alt="" />
                                </div>
                                <span className="app-icon-preview-label">{previewShortName}</span>
                                <small>{tUI('iPhone')}</small>
                            </div>
                            <div className="app-icon-preview-item">
                                <div className="app-icon-shape is-android" style={{ backgroundColor: previewBranding.backgroundColor }}>
                                    <img src={effectiveAppLogoUrl} alt="" />
                                </div>
                                <span className="app-icon-preview-label">{previewShortName}</span>
                                <small>{tUI('Android')}</small>
                            </div>
                            <div className="app-icon-preview-item">
                                <div className="app-icon-shape is-desktop" style={{ backgroundColor: previewBranding.backgroundColor }}>
                                    <img src={effectiveAppLogoUrl} alt="" />
                                </div>
                                <span className="app-icon-preview-label"><Monitor size={11} aria-hidden="true" /> {tUI('Desktop')}</span>
                                <small>{tUI('Tab / Dock')}</small>
                            </div>
                        </div>
                    </div>

                    <div className="saas-pro-section">
                        <div className="saas-card-head">
                            <Bot size={17} />
                            <strong>{tUI('Platform Default Bot')}</strong>
                            <span className={`saas-status-badge is-${platformSettings.telegramConfigured ? 'active' : 'neutral'}`}>
                                {tUI(platformSettings.telegramConfigured ? 'Configured' : 'Not configured')}
                            </span>
                        </div>
                        <p className="muted-copy">
                            {tUI('Fallback bot used by shops that do not have their own dedicated bot token.')}
                        </p>
                        <label className="field-label">
                            {tUI('Bot Token')}
                            <input
                                className="text-field"
                                type="password"
                                autoComplete="new-password"
                                value={platformSettings.telegramBotToken}
                                disabled={platformSettings.clearTelegramBotToken}
                                onChange={e => setPlatformSettings({ ...platformSettings, telegramBotToken: e.target.value })}
                                placeholder={platformSettings.hasCustomTelegramToken ? tUI('Leave blank to keep saved token') : tUI('Paste Telegram bot token')}
                            />
                        </label>
                        {platformSettings.hasCustomTelegramToken && (
                            <label className="checkbox-label">
                                <input
                                    type="checkbox"
                                    checked={Boolean(platformSettings.clearTelegramBotToken)}
                                    onChange={e => setPlatformSettings({
                                        ...platformSettings,
                                        clearTelegramBotToken: e.target.checked,
                                        telegramBotToken: e.target.checked ? '' : platformSettings.telegramBotToken
                                    })}
                                />
                                {tUI('Remove saved custom bot token')}
                            </label>
                        )}
                        <div className="form-grid">
                            <label className="field-label">
                                {tUI('Bot Username')}
                                <input
                                    className="text-field"
                                    value={platformSettings.telegramBotUsername || ''}
                                    onChange={e => setPlatformSettings({ ...platformSettings, telegramBotUsername: e.target.value })}
                                    placeholder="your_platform_bot"
                                />
                            </label>
                            <label className="field-label">
                                {tUI('Bot ID')}
                                <input
                                    className="text-field"
                                    value={platformSettings.telegramBotId || ''}
                                    onChange={e => setPlatformSettings({ ...platformSettings, telegramBotId: e.target.value })}
                                    placeholder="123456789"
                                />
                            </label>
                        </div>
                    </div>

                    <button type="submit" className="button button-primary" disabled={savingSettings}>
                        <Save size={16} /> {savingSettings ? tUI('Saving...') : tUI('Save Platform Settings')}
                    </button>
                </form>
            </div>
        </section>
    );
}
