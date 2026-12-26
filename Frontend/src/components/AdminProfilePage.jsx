import React, { useEffect, useState } from 'react';
import { Crown, ExternalLink, Save, Store } from 'lucide-react';
import { api } from '../services/api';

export default function AdminProfilePage({ app }) {
    const { currentUser, activeShop, profileSaved, onShopUpdated, onUpgradeClick, notify, tUI } = app;
    const isPro = activeShop?.plan === 'pro' || currentUser?.role === 'super_admin';

    const [profile, setProfile] = useState({
        name: currentUser?.name || '',
        email: currentUser?.email || '',
        currentPassword: '',
        password: '',
        password_confirmation: ''
    });
    const [shopForm, setShopForm] = useState({
        name: activeShop?.name || '',
        logoUrl: activeShop?.logoUrl || '',
        taxRate: activeShop?.taxRate ?? 10,
        exchangeRate: activeShop?.exchangeRate ?? 4000,
        allowOnlineOrder: Boolean(activeShop?.allowOnlineOrder),
        requirePhoneOtp: Boolean(activeShop?.requirePhoneOtp),
        otpChannel: activeShop?.otpChannel || 'none',
        telegramChatId: '',
        telegramDailyEnabled: false
    });
    const [savingProfile, setSavingProfile] = useState(false);
    const [savingShop, setSavingShop] = useState(false);

    useEffect(() => {
        api.get('/admin/shop')
            .then(res => {
                const s = res?.shop;
                if (!s) return;
                setShopForm({
                    name: s.name || '',
                    logoUrl: s.logoUrl || '',
                    taxRate: s.taxRate ?? 10,
                    exchangeRate: s.exchangeRate ?? 4000,
                    allowOnlineOrder: Boolean(s.allowOnlineOrder),
                    requirePhoneOtp: Boolean(s.requirePhoneOtp),
                    otpChannel: s.otpChannel || 'none',
                    telegramChatId: s.telegramChatId || '',
                    telegramDailyEnabled: Boolean(s.telegramDailyEnabled)
                });
                onShopUpdated?.(s);
            })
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
            notify(tUI('Profile updated.'));
        } catch (error) {
            notify(error.message || 'Could not update profile.');
        } finally {
            setSavingProfile(false);
        }
    }

    async function saveShop(event) {
        event.preventDefault();
        setSavingShop(true);
        try {
            const payload = {
                name: shopForm.name.trim(),
                logoUrl: shopForm.logoUrl.trim() || null,
                taxRate: Number(shopForm.taxRate || 0),
                exchangeRate: Number(shopForm.exchangeRate || 4000),
                allowOnlineOrder: Boolean(shopForm.allowOnlineOrder),
                requirePhoneOtp: Boolean(shopForm.requirePhoneOtp),
                otpChannel: shopForm.requirePhoneOtp ? (shopForm.otpChannel || 'none') : (shopForm.otpChannel || 'none')
            };
            if (isPro) {
                payload.telegramChatId = shopForm.telegramChatId.trim() || null;
                payload.telegramDailyEnabled = Boolean(shopForm.telegramDailyEnabled);
            }
            const res = await api.put('/admin/shop', payload);
            if (res?.shop) onShopUpdated?.(res.shop);
            notify(tUI('Shop branding and settings saved.'));
        } catch (error) {
            notify(error.message || 'Could not update shop settings.');
        } finally {
            setSavingShop(false);
        }
    }

    return (
        <section className="saas-profile-page">
            <div className="page-heading page-heading-row">
                <div>
                    <span className="eyebrow">{tUI('SHOP ADMIN')}</span>
                    <h1>{tUI('Profile & Shop Branding')}</h1>
                    <p>{tUI('Manage your admin credentials, shop identity, tax/exchange rate, and daily reports.')}</p>
                </div>
                {activeShop?.slug && (
                    <a className="button button-outline" href={`/m/${activeShop.slug}`} target="_blank" rel="noreferrer">
                        <ExternalLink size={15} /> /m/{activeShop.slug}
                    </a>
                )}
            </div>

            <div className="saas-profile-grid">
                <form className="panel-card saas-form-card" onSubmit={saveProfile}>
                    <h2>{tUI('Admin Account')}</h2>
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

                <form className="panel-card saas-form-card" onSubmit={saveShop}>
                    <div className="saas-card-head">
                        <Store size={20} />
                        <h2>{tUI('Shop Settings')}</h2>
                        <span className={`saas-plan-badge${activeShop?.plan === 'pro' ? ' is-pro' : ''}`}>
                            {activeShop?.plan === 'pro' ? 'Pro' : 'Starter'}
                        </span>
                    </div>
                    <label className="field-label">
                        {tUI('Shop Name')}
                        <input className="text-field" value={shopForm.name} onChange={e => setShopForm({ ...shopForm, name: e.target.value })} required />
                    </label>
                    <label className="field-label">
                        {tUI('Logo URL')}
                        <input className="text-field" type="url" value={shopForm.logoUrl} onChange={e => setShopForm({ ...shopForm, logoUrl: e.target.value })} placeholder="https://..." />
                    </label>
                    <div className="form-grid">
                        <label className="field-label">
                            {tUI('Tax Rate (%)')}
                            <input className="text-field" type="number" step="0.01" min="0" max="100" value={shopForm.taxRate} onChange={e => setShopForm({ ...shopForm, taxRate: e.target.value })} />
                        </label>
                        <label className="field-label">
                            {tUI('Exchange Rate (KHR)')}
                            <input className="text-field" type="number" step="1" min="1" value={shopForm.exchangeRate} onChange={e => setShopForm({ ...shopForm, exchangeRate: e.target.value })} />
                        </label>
                    </div>

                    <div className="saas-pro-section">
                        <div className="saas-card-head">
                            <strong>{tUI('Public Online Ordering & OTP')}</strong>
                        </div>
                        <label className="checkbox-label">
                            <input
                                type="checkbox"
                                checked={shopForm.allowOnlineOrder}
                                onChange={e => setShopForm({ ...shopForm, allowOnlineOrder: e.target.checked })}
                            />
                            {tUI('Allow guest online orders on /m/{slug} (no login required)')}
                        </label>
                        <label className="checkbox-label">
                            <input
                                type="checkbox"
                                checked={shopForm.requirePhoneOtp}
                                onChange={e => setShopForm({
                                    ...shopForm,
                                    requirePhoneOtp: e.target.checked,
                                    otpChannel: e.target.checked && shopForm.otpChannel === 'none' ? 'sms' : shopForm.otpChannel
                                })}
                            />
                            {tUI('Require phone OTP verification before placing guest orders')}
                        </label>
                        <label className="field-label">
                            {tUI('OTP Delivery Channel')}
                            <select
                                className="text-field"
                                value={shopForm.otpChannel}
                                onChange={e => setShopForm({ ...shopForm, otpChannel: e.target.value })}
                            >
                                <option value="none">{tUI('None')}</option>
                                <option value="sms">{tUI('SMS Webhook')}</option>
                                <option value="telegram">{tUI('Telegram')}</option>
                            </select>
                        </label>
                    </div>

                    <div className="saas-pro-section">
                        <div className="saas-card-head">
                            <Crown size={16} />
                            <strong>{tUI('Telegram Daily Report (22:00 ICT)')}</strong>
                        </div>
                        {isPro ? (
                            <>
                                <label className="field-label">
                                    {tUI('Telegram Chat ID')}
                                    <input className="text-field" value={shopForm.telegramChatId} onChange={e => setShopForm({ ...shopForm, telegramChatId: e.target.value })} placeholder="-1001234567890" />
                                </label>
                                <label className="checkbox-label">
                                    <input type="checkbox" checked={shopForm.telegramDailyEnabled} onChange={e => setShopForm({ ...shopForm, telegramDailyEnabled: e.target.checked })} />
                                    {tUI('Send automatic daily summary every night at 22:00')}
                                </label>
                            </>
                        ) : (
                            <div className="saas-locked-notice">
                                <span>{tUI('Upgrade to Pro to enable automated Telegram daily sales reports.')}</span>
                                <button type="button" className="button button-outline button-small" onClick={() => onUpgradeClick?.({ message: 'Automated Telegram daily reports require the Pro plan.' })}>
                                    {tUI('See Pro Features')}
                                </button>
                            </div>
                        )}
                    </div>

                    <button type="submit" className="button button-primary" disabled={savingShop}>
                        <Save size={16} /> {savingShop ? tUI('Saving...') : tUI('Save Shop Settings')}
                    </button>
                </form>
            </div>
        </section>
    );
}
