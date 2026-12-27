import React, { useEffect, useRef, useState } from 'react';
import { Bot, Save, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { api } from '../services/api';
import UserAvatar from './UserAvatar';

function isValidImageInput(value) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return true;
    if (trimmed.startsWith('/storage/')) return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

export default function SuperAdminProfilePage({ app }) {
    const { currentUser, profileSaved, notify, tUI } = app;
    const [profile, setProfile] = useState({
        name: currentUser?.name || '',
        email: currentUser?.email || '',
        profileImageUrl: currentUser?.profileImage || '',
        currentPassword: '',
        password: '',
        password_confirmation: ''
    });
    const [platformSettings, setPlatformSettings] = useState({
        platformName: 'Goodday SaaS POS',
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
    const [savingSettings, setSavingSettings] = useState(false);
    const [photoPreview, setPhotoPreview] = useState('');
    const previewRef = useRef('');
    const fileInputRef = useRef(null);

    useEffect(() => () => {
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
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
        setSavingSettings(true);
        try {
            const payload = {
                platformName: platformSettings.platformName,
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
            notify(tUI('Platform settings saved.'));
        } catch (error) {
            notify(error.message || 'Could not save platform settings.');
        } finally {
            setSavingSettings(false);
        }
    }

    const effectiveProfileUrl = photoPreview || (isValidImageInput(profile.profileImageUrl) ? profile.profileImageUrl.trim() : currentUser?.profileImage);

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
