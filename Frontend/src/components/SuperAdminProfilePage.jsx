import React, { useEffect, useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';

export default function SuperAdminProfilePage({ app }) {
    const { currentUser, profileSaved, notify, tUI } = app;
    const [profile, setProfile] = useState({
        name: currentUser?.name || '',
        email: currentUser?.email || '',
        currentPassword: '',
        password: '',
        password_confirmation: ''
    });
    const [platformSettings, setPlatformSettings] = useState({
        platformName: 'Goodday SaaS POS',
        supportContact: '',
        defaultTrialDays: 30,
        telegramConfigured: false
    });
    const [savingProfile, setSavingProfile] = useState(false);
    const [savingSettings, setSavingSettings] = useState(false);

    useEffect(() => {
        api.get('/super-admin/settings')
            .then(res => setPlatformSettings(prev => ({ ...prev, ...res })))
            .catch(() => {});
    }, []);

    async function saveProfile(event) {
        event.preventDefault();
        setSavingProfile(true);
        try {
            const payload = {
                name: profile.name.trim(),
                email: profile.email.trim().toLowerCase()
            };
            if (profile.password) {
                payload.currentPassword = profile.currentPassword;
                payload.password = profile.password;
                payload.password_confirmation = profile.password_confirmation;
            }
            const updated = await api.put('/profile', payload);
            profileSaved(updated);
            setProfile(prev => ({ ...prev, currentPassword: '', password: '', password_confirmation: '' }));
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
            const updated = await api.put('/super-admin/settings', {
                platformName: platformSettings.platformName,
                supportContact: platformSettings.supportContact,
                defaultTrialDays: Number(platformSettings.defaultTrialDays || 30)
            });
            setPlatformSettings(updated);
            notify(tUI('Platform settings saved.'));
        } catch (error) {
            notify(error.message || 'Could not save platform settings.');
        } finally {
            setSavingSettings(false);
        }
    }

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
                    <div className="notice">
                        <strong>{tUI('Telegram Bot Token')}:</strong>{' '}
                        {platformSettings.telegramConfigured ? tUI('Configured via server env') : tUI('Not configured (set TELEGRAM_BOT_TOKEN on Railway)')}
                    </div>
                    <button type="submit" className="button button-outline" disabled={savingSettings}>
                        <Save size={16} /> {savingSettings ? tUI('Saving...') : tUI('Save Platform Settings')}
                    </button>
                </form>
            </div>
        </section>
    );
}
