import React, { useEffect, useRef, useState } from 'react';
import { Crown, ExternalLink, Image as ImageIcon, Save, ShieldCheck, Store, Trash2, Upload } from 'lucide-react';
import { api, assetUrl } from '../services/api';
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

export default function AdminProfilePage({ app }) {
    const { currentUser, activeShop, profileSaved, onShopUpdated, onUpgradeClick, notify, tUI } = app;
    const isSuperAdmin = currentUser?.role === 'super_admin';
    const isPro = activeShop?.plan === 'pro' || isSuperAdmin;

    const [profile, setProfile] = useState({
        name: currentUser?.name || '',
        email: currentUser?.email || '',
        profileImageUrl: currentUser?.profileImage || '',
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
    const [shopSnapshot, setShopSnapshot] = useState(activeShop || null);
    const [savingProfile, setSavingProfile] = useState(false);
    const [savingProfilePhoto, setSavingProfilePhoto] = useState(false);
    const [savingShop, setSavingShop] = useState(false);
    const [savingLogo, setSavingLogo] = useState(false);
    const [photoPreview, setPhotoPreview] = useState('');
    const [logoPreview, setLogoPreview] = useState('');
    const [logoImgFailed, setLogoImgFailed] = useState(false);
    const photoPreviewRef = useRef('');
    const logoPreviewRef = useRef('');
    const photoInputRef = useRef(null);
    const logoInputRef = useRef(null);

    useEffect(() => () => {
        if (photoPreviewRef.current) URL.revokeObjectURL(photoPreviewRef.current);
        if (logoPreviewRef.current) URL.revokeObjectURL(logoPreviewRef.current);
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
        api.get('/admin/shop')
            .then(res => {
                const s = res?.shop;
                if (!s) return;
                setShopSnapshot(s);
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

    const effectiveLogoUrl = logoPreview || (isValidImageInput(shopForm.logoUrl) ? assetUrl(shopForm.logoUrl) : '');
    useEffect(() => setLogoImgFailed(false), [effectiveLogoUrl]);

    const effectiveProfileUrl = photoPreview || (isValidImageInput(profile.profileImageUrl) ? profile.profileImageUrl.trim() : currentUser?.profileImage);

    function setLocalPhotoPreview(file) {
        if (photoPreviewRef.current) URL.revokeObjectURL(photoPreviewRef.current);
        photoPreviewRef.current = file ? URL.createObjectURL(file) : '';
        setPhotoPreview(photoPreviewRef.current);
    }

    function setLocalLogoPreview(file) {
        if (logoPreviewRef.current) URL.revokeObjectURL(logoPreviewRef.current);
        logoPreviewRef.current = file ? URL.createObjectURL(file) : '';
        setLogoPreview(logoPreviewRef.current);
    }

    async function handleUploadProfilePhoto(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        setLocalPhotoPreview(file);
        const formData = new FormData();
        formData.append('profileImage', file);
        setSavingProfilePhoto(true);
        try {
            const updated = await api.postForm('/profile/photo', formData);
            profileSaved(updated);
            setProfile(prev => ({ ...prev, profileImageUrl: updated?.profileImage || '' }));
            setLocalPhotoPreview(null);
            notify(tUI('Profile picture updated.'));
        } catch (error) {
            setLocalPhotoPreview(null);
            notify(error.message || 'Could not upload photo.');
        } finally {
            setSavingProfilePhoto(false);
            if (photoInputRef.current) photoInputRef.current.value = '';
        }
    }

    async function handleRemoveProfilePhoto() {
        setSavingProfilePhoto(true);
        try {
            const updated = await api.delete('/profile/photo');
            profileSaved(updated);
            setProfile(prev => ({ ...prev, profileImageUrl: '' }));
            setLocalPhotoPreview(null);
            notify(tUI('Profile picture removed.'));
        } catch (error) {
            notify(error.message || 'Could not remove photo.');
        } finally {
            setSavingProfilePhoto(false);
        }
    }

    async function handleUploadShopLogo(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        setLocalLogoPreview(file);
        const formData = new FormData();
        formData.append('logo', file);
        setSavingLogo(true);
        try {
            const res = await api.postForm('/admin/shop/logo', formData);
            const updatedShop = res?.shop;
            if (updatedShop) {
                setShopSnapshot(updatedShop);
                setShopForm(prev => ({ ...prev, logoUrl: updatedShop.logoUrl || '' }));
                onShopUpdated?.(updatedShop);
            }
            setLocalLogoPreview(null);
            notify(tUI('Shop logo uploaded.'));
        } catch (error) {
            setLocalLogoPreview(null);
            notify(error.message || 'Could not upload shop logo.');
        } finally {
            setSavingLogo(false);
            if (logoInputRef.current) logoInputRef.current.value = '';
        }
    }

    async function handleRemoveShopLogo() {
        setSavingLogo(true);
        try {
            const res = await api.delete('/admin/shop/logo');
            const updatedShop = res?.shop;
            if (updatedShop) {
                setShopSnapshot(updatedShop);
                setShopForm(prev => ({ ...prev, logoUrl: '' }));
                onShopUpdated?.(updatedShop);
            } else {
                setShopForm(prev => ({ ...prev, logoUrl: '' }));
            }
            setLocalLogoPreview(null);
            notify(tUI('Shop logo removed.'));
        } catch (error) {
            notify(error.message || 'Could not remove shop logo.');
        } finally {
            setSavingLogo(false);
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
            notify(tUI('Profile updated.'));
        } catch (error) {
            notify(error.message || 'Could not update profile.');
        } finally {
            setSavingProfile(false);
        }
    }

    async function saveShop(event) {
        event.preventDefault();
        if (isSuperAdmin && !isValidImageInput(shopForm.logoUrl)) {
            notify(tUI('Please enter a valid http(s):// or /storage/ image URL.'));
            return;
        }
        const shopIsPro = (shopSnapshot?.plan || activeShop?.plan) === 'pro';
        setSavingShop(true);
        try {
            const payload = {
                taxRate: Number(shopForm.taxRate || 0),
                exchangeRate: Number(shopForm.exchangeRate || 4000)
            };
            if (isSuperAdmin) {
                payload.name = shopForm.name.trim();
                payload.logoUrl = shopForm.logoUrl.trim() || null;
                payload.telegramChatId = shopForm.telegramChatId.trim() || null;
                payload.telegramDailyEnabled = Boolean(shopForm.telegramDailyEnabled);
                if (shopIsPro) {
                    payload.allowOnlineOrder = Boolean(shopForm.allowOnlineOrder);
                    payload.requirePhoneOtp = Boolean(shopForm.requirePhoneOtp);
                    payload.otpChannel = shopForm.otpChannel || 'none';
                }
            }
            const res = await api.put('/admin/shop', payload);
            if (res?.shop) {
                setShopSnapshot(res.shop);
                onShopUpdated?.(res.shop);
            }
            notify(tUI(isSuperAdmin ? 'Shop branding and settings saved.' : 'Shop settings saved.'));
        } catch (error) {
            notify(error.message || 'Could not update shop settings.');
        } finally {
            setSavingShop(false);
        }
    }

    const botUsername = String(shopSnapshot?.telegramBotUsername || activeShop?.telegramBotUsername || '').replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '');
    const botReady = Boolean(shopSnapshot?.telegramBotReady || activeShop?.telegramBotReady);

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
                                    <Upload size={14} /> {tUI(savingProfilePhoto ? 'Saving...' : 'Upload Photo')}
                                    <input
                                        ref={photoInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        onChange={handleUploadProfilePhoto}
                                        disabled={savingProfilePhoto}
                                        hidden
                                    />
                                </label>
                                {(currentUser?.profileImage || profile.profileImageUrl) && (
                                    <button type="button" className="button button-outline button-small" onClick={handleRemoveProfilePhoto} disabled={savingProfilePhoto}>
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

                <form className="panel-card saas-form-card" onSubmit={saveShop}>
                    <div className="saas-card-head">
                        <Store size={20} />
                        <h2>{tUI('Shop Settings')}</h2>
                        <span className={`saas-plan-badge${activeShop?.plan === 'pro' ? ' is-pro' : ''}`}>
                            {activeShop?.plan === 'pro' ? 'Pro' : 'Starter'}
                        </span>
                    </div>
                    {isSuperAdmin ? (
                        <>
                            <div className="saas-logo-upload-row">
                                <div className="saas-logo-preview">
                                    {effectiveLogoUrl && !logoImgFailed ? (
                                        <img src={effectiveLogoUrl} alt={shopForm.name || 'Shop logo'} onError={() => setLogoImgFailed(true)} />
                                    ) : (
                                        <ImageIcon size={22} strokeWidth={1.6} aria-hidden="true" />
                                    )}
                                </div>
                                <div className="saas-media-meta">
                                    <strong>{tUI('Shop Logo')}</strong>
                                    <p className="profile-photo-hint">{tUI('Upload JPG, PNG, or WebP (max 2 MB) or enter a Logo URL.')}</p>
                                    <div className="profile-photo-controls">
                                        <label className="button button-outline button-small">
                                            <Upload size={14} /> {tUI(savingLogo ? 'Saving...' : 'Upload Logo')}
                                            <input
                                                ref={logoInputRef}
                                                type="file"
                                                accept="image/jpeg,image/png,image/webp"
                                                onChange={handleUploadShopLogo}
                                                disabled={savingLogo}
                                                hidden
                                            />
                                        </label>
                                        {(shopSnapshot?.logoUrl || shopForm.logoUrl) && (
                                            <button type="button" className="button button-outline button-small" onClick={handleRemoveShopLogo} disabled={savingLogo}>
                                                <Trash2 size={14} /> {tUI('Remove Logo')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                            <label className="field-label">
                                {tUI('Shop Name')}
                                <input className="text-field" value={shopForm.name} onChange={e => setShopForm({ ...shopForm, name: e.target.value })} required />
                            </label>
                            <label className="field-label">
                                {tUI('Logo URL')}
                                <input
                                    className="text-field"
                                    type="text"
                                    value={shopForm.logoUrl}
                                    onChange={e => setShopForm({ ...shopForm, logoUrl: e.target.value })}
                                    placeholder="https://... or /storage/..."
                                />
                            </label>
                        </>
                    ) : (
                        <div className="saas-logo-upload-row">
                            <div className="saas-logo-preview">
                                {effectiveLogoUrl && !logoImgFailed ? (
                                    <img src={effectiveLogoUrl} alt={shopForm.name || 'Shop logo'} onError={() => setLogoImgFailed(true)} />
                                ) : (
                                    <ImageIcon size={22} strokeWidth={1.6} aria-hidden="true" />
                                )}
                            </div>
                            <div className="saas-media-meta">
                                <strong>{shopForm.name || activeShop?.name || '-'}</strong>
                                <p className="muted-copy icon-text-inline">
                                    <ShieldCheck size={15} aria-hidden="true" />
                                    <span>{tUI('Managed by Super Admin. Shop admins cannot change shop name or logo.')}</span>
                                </p>
                            </div>
                        </div>
                    )}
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
                            <Crown size={16} />
                            <strong>{tUI('Public Online Ordering & OTP')}</strong>
                            <span className={`saas-status-badge is-${(shopSnapshot?.plan || activeShop?.plan) === 'pro' ? (shopForm.allowOnlineOrder ? 'active' : 'neutral') : 'neutral'}`}>
                                {(shopSnapshot?.plan || activeShop?.plan) === 'pro'
                                    ? tUI(shopForm.allowOnlineOrder ? 'On' : 'Off')
                                    : tUI('Pro Only')}
                            </span>
                        </div>
                        {(shopSnapshot?.plan || activeShop?.plan) !== 'pro' ? (
                            <div className="saas-locked-notice">
                                <span>{tUI('Upgrade to Pro to enable public online ordering and phone OTP verification.')}</span>
                                {!isSuperAdmin && (
                                    <button type="button" className="button button-outline button-small" onClick={() => onUpgradeClick?.({ message: 'Public online ordering and OTP verification require the Pro plan.' })}>
                                        {tUI('See Pro Features')}
                                    </button>
                                )}
                            </div>
                        ) : isSuperAdmin ? (
                            <>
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
                            </>
                        ) : (
                            <div className="saas-bot-status">
                                <p className="muted-copy icon-text-inline">
                                    <ShieldCheck size={15} aria-hidden="true" />
                                    <span>{tUI('Managed by Super Admin. Shop admins cannot change online ordering or OTP settings.')}</span>
                                </p>
                                <div className="saas-bot-ready-row">
                                    <span className={`saas-tg-pill${shopForm.allowOnlineOrder ? ' is-on' : ''}`}>
                                        {tUI('Guest Orders')}: {shopForm.allowOnlineOrder ? tUI('On') : tUI('Off')}
                                    </span>
                                    <span className={`saas-tg-pill${shopForm.requirePhoneOtp ? ' is-on' : ''}`}>
                                        {tUI('Phone OTP')}: {shopForm.requirePhoneOtp ? tUI('On') : tUI('Off')}
                                    </span>
                                    {shopForm.requirePhoneOtp && (
                                        <span className="saas-tg-pill">
                                            {tUI('Channel')}: {shopForm.otpChannel === 'telegram' ? tUI('Telegram') : shopForm.otpChannel === 'sms' ? tUI('SMS Webhook') : tUI('None')}
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="saas-pro-section">
                        <div className="saas-card-head">
                            <Crown size={16} />
                            <strong>{tUI('Telegram Daily Report (22:00 ICT)')}</strong>
                            <span className={`saas-status-badge is-${botReady ? 'active' : 'neutral'}`}>
                                {tUI(botReady ? 'Bot Ready' : 'Waiting for Super Admin')}
                            </span>
                        </div>
                        {isSuperAdmin ? (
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
                            <div className="saas-bot-status">
                                <p className="muted-copy icon-text-inline">
                                    <ShieldCheck size={15} aria-hidden="true" />
                                    <span>{tUI('Managed by Super Admin. Shop admins cannot change bot settings.')}</span>
                                </p>
                                {botReady ? (
                                    <div className="saas-bot-ready-row">
                                        {botUsername && (
                                            <a href={`https://t.me/${botUsername}`} target="_blank" rel="noreferrer" className="saas-slug-link">
                                                @{botUsername} <ExternalLink size={12} />
                                            </a>
                                        )}
                                        <span className={`saas-tg-pill${shopForm.telegramDailyEnabled ? ' is-on' : ''}`}>
                                            {tUI('Daily Report')}: {shopForm.telegramDailyEnabled ? tUI('On') : tUI('Off')}
                                        </span>
                                    </div>
                                ) : !isPro ? (
                                    <div className="saas-locked-notice">
                                        <span>{tUI('Upgrade to Pro to enable automated Telegram daily sales reports.')}</span>
                                        <button type="button" className="button button-outline button-small" onClick={() => onUpgradeClick?.({ message: 'Automated Telegram daily reports require the Pro plan.' })}>
                                            {tUI('See Pro Features')}
                                        </button>
                                    </div>
                                ) : (
                                    <p className="muted-copy">{tUI('Your Telegram bot is waiting for Super Admin activation.')}</p>
                                )}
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
