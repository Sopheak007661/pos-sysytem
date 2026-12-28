import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    AlertTriangle, Bell, Bot, CheckCircle2, Copy, Download, ExternalLink, Eye, EyeOff, Link2, Phone,
    Printer, QrCode, RefreshCw, Save, Share2, ShieldCheck, Trash2, Users, Webhook, X
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { api, assetUrl } from '../services/api';

function resolveBackendBaseUrl() {
    const raw = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
    if (!raw || !/^https:\/\//i.test(raw)) return '';
    return raw.replace(/\/api$/i, '');
}

function isPublicOrigin(origin) {
    try {
        const parsed = new URL(origin);
        const host = parsed.hostname.toLowerCase();
        return parsed.protocol === 'https:' && host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.run.app');
    } catch {
        return false;
    }
}

export default function CustomerMenuBotCard({ app }) {
    const { currentUser, tUI, windowOrigin, activeShop, onUpgradeClick, notify, language } = app;
    const isSuperAdmin = currentUser?.role === 'super_admin';
    const shopId = activeShop?.id ?? null;
    const canvasRef = useRef(null);
    const posterCanvasRef = useRef(null);
    const notifyRef = useRef(notify);
    const tUIRef = useRef(tUI);
    notifyRef.current = notify;
    tUIRef.current = tUI;

    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [reloadKey, setReloadKey] = useState(0);
    const [saving, setSaving] = useState(false);
    const [busyAction, setBusyAction] = useState('');
    const [settings, setSettings] = useState(null);
    const [subscribers, setSubscribers] = useState([]);
    const [subscriberTotal, setSubscriberTotal] = useState(0);
    const [printPosterOpen, setPrintPosterOpen] = useState(false);

    const [botToken, setBotToken] = useState('');
    const [showToken, setShowToken] = useState(false);
    const [botUsername, setBotUsername] = useState('');
    const [adminChatId, setAdminChatId] = useState('');
    const [menuBaseUrl, setMenuBaseUrl] = useState(() => (isPublicOrigin(windowOrigin) ? windowOrigin : ''));
    const [botEnabled, setBotEnabled] = useState(false);

    const applySettings = useCallback((data) => {
        if (!data) return;
        setSettings(data);
        setBotUsername(data.customerBotUsername || '');
        setAdminChatId(data.customerBotAdminChatId || '');
        const serverUrl = String(data.menuBaseUrl || '').trim();
        if (serverUrl && !serverUrl.includes('.workers.dev')) {
            setMenuBaseUrl(serverUrl);
        } else if (isPublicOrigin(window.location.origin)) {
            setMenuBaseUrl(window.location.origin);
        } else if (serverUrl) {
            setMenuBaseUrl(serverUrl);
        }
        setBotEnabled(Boolean(data.customerBotEnabled));
    }, []);

    const activePlanIsPro = String(activeShop?.plan || '').trim().toLowerCase() === 'pro';

    useEffect(() => {
        if (!activePlanIsPro) {
            setSettings(null);
            setSubscribers([]);
            setSubscriberTotal(0);
            setLoadError('');
            setLoading(false);
            return undefined;
        }
        let active = true;
        setLoading(true);
        setLoadError('');
        Promise.all([
            api.get('/admin/customer-bot'),
            api.get('/admin/customer-bot/subscribers')
        ])
            .then(([cfg, subs]) => {
                if (!active) return;
                applySettings(cfg);
                setSubscribers(Array.isArray(subs?.subscribers) ? subs.subscribers : []);
                setSubscriberTotal(Number(subs?.total || 0));
            })
            .catch(error => {
                if (!active) return;
                const message = error?.message || 'Unable to load customer menu bot settings.';
                setLoadError(message);
                notifyRef.current?.(tUIRef.current ? tUIRef.current(message) : message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [shopId, activePlanIsPro, reloadKey, applySettings]);

    const isShopPro = String(settings?.plan || activeShop?.plan || '').trim().toLowerCase() === 'pro';

    const slug = settings?.shopSlug || activeShop?.slug || '';
    const shopName = settings?.shopName || activeShop?.name || '';
    const shopLogo = activeShop?.logoUrl ? assetUrl(activeShop.logoUrl) : '';
    const hubPath = slug ? `/menu-hub/${encodeURIComponent(slug)}` : '';
    const hubUrl = hubPath ? `${windowOrigin}${hubPath}` : '';
    const safeBotUsername = String(settings?.customerBotUsername || '').replace(/^@/, '');
    const botReady = Boolean(settings?.customerBotReady);

    async function handleSave(event) {
        event.preventDefault();
        setSaving(true);
        try {
            const payload = {
                customerBotUsername: botUsername.trim(),
                customerBotAdminChatId: adminChatId.trim(),
                menuBaseUrl: menuBaseUrl.trim() || (isPublicOrigin(windowOrigin) ? windowOrigin : ''),
                customerBotEnabled: botEnabled
            };
            if (botToken.trim()) {
                payload.customerBotToken = botToken.trim();
            }
            const updated = await api.put('/admin/customer-bot', payload);
            applySettings(updated);
            setBotToken('');
            setShowToken(false);
            setLoadError('');
            notify(tUI('Customer menu bot settings saved.'));
        } catch (error) {
            notify(tUI(error.message));
        } finally {
            setSaving(false);
        }
    }

    async function handleVerify() {
        setBusyAction('verify');
        try {
            const result = await api.post('/admin/customer-bot/verify');
            if (result?.settings) applySettings(result.settings);
            notify(`${tUI('Bot verified')}: @${result?.botUsername || ''}`);
        } catch (error) {
            notify(tUI(error.message));
        } finally {
            setBusyAction('');
        }
    }

    async function handleSetWebhook() {
        setBusyAction('webhook');
        try {
            const baseUrl = resolveBackendBaseUrl();
            const liveMenuBase = menuBaseUrl.trim() || (isPublicOrigin(windowOrigin) ? windowOrigin : '');
            const payload = {
                ...(baseUrl ? { baseUrl } : {}),
                ...(liveMenuBase ? { menuBaseUrl: liveMenuBase } : {})
            };
            const result = await api.post('/admin/customer-bot/webhook', payload);
            if (result?.settings) applySettings(result.settings);
            notify(tUI('Webhook connected for customer menu bot.'));
        } catch (error) {
            notify(tUI(error.message));
        } finally {
            setBusyAction('');
        }
    }

    async function handleSync() {
        setBusyAction('sync');
        try {
            const liveMenuBase = menuBaseUrl.trim() || (isPublicOrigin(windowOrigin) ? windowOrigin : '');
            const result = await api.post('/admin/customer-bot/sync', { menuBaseUrl: liveMenuBase });
            notify(result?.newSubscribers > 0
                ? `${tUI('New customers synced')}: ${result.newSubscribers}`
                : tUI('No new customers found yet.'));
            const subs = await api.get('/admin/customer-bot/subscribers');
            setSubscribers(Array.isArray(subs?.subscribers) ? subs.subscribers : []);
            setSubscriberTotal(Number(subs?.total || 0));
        } catch (error) {
            notify(tUI(error.message));
        } finally {
            setBusyAction('');
        }
    }

    async function handleRemoveToken() {
        setBusyAction('remove');
        try {
            const updated = await api.delete('/admin/customer-bot/token');
            applySettings(updated);
            setBotToken('');
            setShowToken(false);
            notify(tUI('Customer bot token removed.'));
        } catch (error) {
            notify(tUI(error.message));
        } finally {
            setBusyAction('');
        }
    }

    function copyHubLink() {
        if (!hubUrl) return;
        navigator.clipboard?.writeText(hubUrl)
            .then(() => notify(tUI('Menu QR link copied.')))
            .catch(() => notify(tUI('Could not copy the link.')));
    }

    async function shareHubLink() {
        if (!hubUrl) return;
        if (navigator.share) {
            try {
                await navigator.share({
                    title: shopName || tUI('Online Menu'),
                    text: tUI('Scan or open this link to view our menu online or on Telegram.'),
                    url: hubUrl
                });
                return;
            } catch (error) {
                if (error?.name === 'AbortError') return;
            }
        }
        copyHubLink();
    }

    function downloadQrPng() {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `${slug || 'shop'}-menu-qr.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    }

    function openPrintPoster() {
        setPrintPosterOpen(true);
        window.setTimeout(() => {
            window.print();
        }, 120);
    }

    return (
        <div className="online-card customer-bot-card">
            <div className="saas-card-head">
                <span className="eyebrow icon-text-inline">
                    <Bot size={13} strokeWidth={2} aria-hidden="true" />
                    {tUI('CUSTOMER MENU BOT')}
                </span>
                <span className={`saas-status-badge is-${isShopPro && botReady ? 'active' : 'neutral'}`}>
                    {!isShopPro ? tUI('Pro Only') : tUI(botReady ? 'Bot Ready' : 'Not Ready')}
                </span>
            </div>

            <h2>{tUI('Customer Menu & Telegram Bot')}</h2>
            <p className="muted-copy">
                {tUI('Manage your own customer Telegram bot for no-login menu browsing, join alerts, and sending invoices by phone number.')}
            </p>

            {!isShopPro ? (
                <div className="saas-locked-notice">
                    <span>{tUI('Upgrade to Pro to enable the Customer Menu & Telegram Bot.')}</span>
                    {!isSuperAdmin && (
                        <button type="button" className="button button-outline button-small" onClick={() => onUpgradeClick?.({ message: 'Customer Menu & Telegram Bot requires the Pro plan.' })}>
                            {tUI('See Pro Features')}
                        </button>
                    )}
                </div>
            ) : (
                <>
            {loadError && !loading && (
                <div className="customer-bot-error" role="alert">
                    <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{tUI(loadError)}</span>
                    <button type="button" className="button button-utility" onClick={() => setReloadKey(key => key + 1)}>
                        <RefreshCw size={14} strokeWidth={1.9} aria-hidden="true" />
                        {tUI('Retry')}
                    </button>
                </div>
            )}

            {loading ? (
                <p className="muted-copy">{tUI('Loading...')}</p>
            ) : (
                <div className="customer-bot-layout">
                    {isSuperAdmin ? (
                    <form className="customer-bot-form" autoComplete="off" onSubmit={handleSave}>
                        <label className="field-label">
                            {tUI('Customer Bot Token')}
                            <div className="token-input-wrap">
                                <input
                                    className={`text-field${showToken ? '' : ' is-masked-token'}`}
                                    type="text"
                                    name="customer_bot_api_token"
                                    inputMode="text"
                                    autoComplete="off"
                                    autoCorrect="off"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    data-lpignore="true"
                                    data-1p-ignore="true"
                                    value={botToken}
                                    onChange={event => setBotToken(event.target.value)}
                                    placeholder={settings?.hasToken ? tUI('Saved (enter new token to replace)') : '123456789:AA...'}
                                />
                                <button
                                    type="button"
                                    className="icon-button token-visibility-btn"
                                    onClick={() => setShowToken(prev => !prev)}
                                    aria-label={tUI(showToken ? 'Hide token' : 'Show token')}
                                    title={tUI(showToken ? 'Hide token' : 'Show token')}
                                >
                                    {showToken ? <EyeOff size={16} strokeWidth={1.85} aria-hidden="true" /> : <Eye size={16} strokeWidth={1.85} aria-hidden="true" />}
                                </button>
                            </div>
                            <small className="muted-copy icon-text-inline">
                                <ShieldCheck size={13} aria-hidden="true" />
                                <span>{settings?.hasToken ? tUI('Token stored securely and never shown again.') : tUI('Separate from the Super Admin daily report bot.')}</span>
                            </small>
                        </label>

                        <label className="field-label">
                            {tUI('Bot username')}
                            <div className="telegram-input">
                                <span>t.me/</span>
                                <input
                                    className="text-field"
                                    name="customer_bot_handle"
                                    autoComplete="off"
                                    autoCorrect="off"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    value={botUsername}
                                    onChange={event => setBotUsername(event.target.value)}
                                    placeholder="my_shop_menu_bot"
                                />
                            </div>
                        </label>

                        <label className="field-label">
                            <span className="icon-text-inline">
                                <Bell size={13} aria-hidden="true" />
                                {tUI('Admin Alert Chat ID')}
                            </span>
                            <input
                                className="text-field"
                                value={adminChatId}
                                onChange={event => setAdminChatId(event.target.value)}
                                placeholder="e.g. 123456789 or -100123456789"
                            />
                            <small className="muted-copy">{tUI('Receive an alert in Telegram when a new customer joins this bot.')}</small>
                        </label>

                        <label className="field-label">
                            {tUI('Public Menu Website URL')}
                            <input
                                className="text-field"
                                type="url"
                                name="customer_menu_base_url"
                                autoComplete="off"
                                value={menuBaseUrl}
                                onChange={event => setMenuBaseUrl(event.target.value)}
                                placeholder="https://sopheak.spstech.space"
                            />
                            <small className="muted-copy">{tUI('The link customers open when they tap Open Online Menu inside your Telegram bot.')}</small>
                        </label>

                        <label className="checkbox-label">
                            <input
                                type="checkbox"
                                checked={botEnabled}
                                onChange={event => setBotEnabled(event.target.checked)}
                            />
                            {tUI('Enable customer menu bot')}
                        </label>

                        <div className="customer-bot-actions">
                            <button type="submit" className="button button-primary" disabled={saving || Boolean(busyAction)}>
                                <Save size={16} strokeWidth={1.85} aria-hidden="true" />
                                {tUI(saving ? 'Saving...' : 'Save')}
                            </button>
                            <button type="button" className="button button-utility" onClick={handleVerify} disabled={!settings?.hasToken || Boolean(busyAction)}>
                                <CheckCircle2 size={16} strokeWidth={1.85} aria-hidden="true" />
                                {tUI(busyAction === 'verify' ? 'Verifying...' : 'Verify')}
                            </button>
                            <button type="button" className="button button-utility" onClick={handleSetWebhook} disabled={!settings?.hasToken || Boolean(busyAction)}>
                                <Webhook size={16} strokeWidth={1.85} aria-hidden="true" />
                                {tUI(busyAction === 'webhook' ? 'Connecting...' : 'Set Webhook')}
                            </button>
                            <button type="button" className="button button-utility" onClick={handleSync} disabled={!settings?.hasToken || Boolean(busyAction)}>
                                <RefreshCw size={16} strokeWidth={1.85} aria-hidden="true" />
                                {tUI(busyAction === 'sync' ? 'Syncing...' : 'Sync')}
                            </button>
                            {settings?.hasToken && (
                                <button type="button" className="button button-danger-soft" onClick={handleRemoveToken} disabled={Boolean(busyAction)}>
                                    <Trash2 size={16} strokeWidth={1.85} aria-hidden="true" />
                                    {tUI('Remove Token')}
                                </button>
                            )}
                        </div>
                        {safeBotUsername && botReady && (
                            <a className="button button-outline" href={settings?.botDeepLink || `https://t.me/${safeBotUsername}`} target="_blank" rel="noreferrer">
                                <ExternalLink size={16} strokeWidth={1.85} aria-hidden="true" />
                                @{safeBotUsername}
                            </a>
                        )}
                    </form>
                    ) : (
                        <div className="customer-bot-form">
                            <div className="saas-bot-status">
                                <p className="muted-copy icon-text-inline">
                                    <ShieldCheck size={15} aria-hidden="true" />
                                    <span>{tUI('Managed by Super Admin. Shop admins cannot change customer bot settings.')}</span>
                                </p>
                                <div className="saas-bot-ready-row">
                                    <span className={`saas-tg-pill${botEnabled ? ' is-on' : ''}`}>
                                        {tUI('Bot Status')}: {botReady ? tUI('Bot Ready') : tUI('Not Ready')}
                                    </span>
                                    {safeBotUsername && (
                                        <a href={settings?.botDeepLink || `https://t.me/${safeBotUsername}`} target="_blank" rel="noreferrer" className="saas-slug-link">
                                            @{safeBotUsername} <ExternalLink size={12} />
                                        </a>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="customer-bot-qr-panel">
                        <div className="saas-card-head">
                            <span className="eyebrow icon-text-inline">
                                <QrCode size={13} strokeWidth={2} aria-hidden="true" />
                                {tUI('MENU & BOT QR')}
                            </span>
                            {hubPath && (
                                <a className="text-button icon-text-inline" href={hubPath} target="_blank" rel="noreferrer">
                                    <Link2 size={14} aria-hidden="true" />
                                    {tUI('Open page')}
                                </a>
                            )}
                        </div>
                        <p className="muted-copy">
                            {tUI('Customers scan this QR to open a landing page with two options: Online Menu and Telegram Bot.')}
                        </p>
                        {hubUrl ? (
                            <>
                                <div className="customer-bot-qr-box">
                                    <QRCodeCanvas
                                        ref={canvasRef}
                                        value={hubUrl}
                                        size={196}
                                        level="M"
                                        marginSize={4}
                                        title={`${shopName} menu QR`}
                                    />
                                </div>
                                <small className="customer-bot-url">{hubUrl}</small>
                                <div className="customer-bot-qr-actions">
                                    <button type="button" className="button button-utility" onClick={copyHubLink}>
                                        <Copy size={15} strokeWidth={1.85} aria-hidden="true" />
                                        {tUI('Copy Link')}
                                    </button>
                                    <button type="button" className="button button-utility" onClick={shareHubLink}>
                                        <Share2 size={15} strokeWidth={1.85} aria-hidden="true" />
                                        {tUI('Share')}
                                    </button>
                                    <button type="button" className="button button-utility" onClick={downloadQrPng}>
                                        <Download size={15} strokeWidth={1.85} aria-hidden="true" />
                                        {tUI('PNG')}
                                    </button>
                                    <button type="button" className="button button-primary" onClick={openPrintPoster}>
                                        <Printer size={15} strokeWidth={1.85} aria-hidden="true" />
                                        {tUI('Print')}
                                    </button>
                                </div>
                            </>
                        ) : (
                            <p className="muted-copy">{tUI('Shop slug is missing. Set a shop slug first.')}</p>
                        )}
                    </div>
                </div>
            )}

            {!loading && (
                <div className="customer-bot-subscribers">
                    <div className="saas-card-head">
                        <strong className="icon-text-inline">
                            <Users size={15} strokeWidth={1.9} aria-hidden="true" />
                            <span>{tUI('Joined customers')} ({subscriberTotal})</span>
                        </strong>
                    </div>
                    {subscribers.length === 0 ? (
                        <p className="muted-copy">{tUI('No customers have joined this bot yet.')}</p>
                    ) : (
                        <div className="customer-bot-sub-list">
                            {subscribers.map(sub => (
                                <div className="customer-bot-sub-row" key={sub.id}>
                                    <div className="customer-bot-sub-info">
                                        <strong>{sub.name}</strong>
                                        {sub.telegramUsername && <small className="muted-copy">@{sub.telegramUsername}</small>}
                                    </div>
                                    <div className="customer-bot-sub-meta">
                                        {sub.hasPhone ? (
                                            <span className="saas-status-badge is-active icon-text-inline">
                                                <Phone size={11} aria-hidden="true" />
                                                {sub.phone}
                                            </span>
                                        ) : (
                                            <span className="saas-status-badge is-neutral">{tUI('No phone yet')}</span>
                                        )}
                                        {sub.joinedAt && (
                                            <small className="muted-copy">
                                                {new Date(sub.joinedAt).toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US')}
                                            </small>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
                </>
            )}

            {isShopPro && printPosterOpen && createPortal(
                <div className="modal-backdrop qr-modal-backdrop qr-print-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPrintPosterOpen(false); }}>
                    <section className="modal-card qr-modal-card customer-bot-poster" role="dialog" aria-modal="true">
                        <div className="modal-heading no-print">
                            <div>
                                <span className="eyebrow">{tUI('PRINT POSTER')}</span>
                                <h2>{shopName}</h2>
                            </div>
                            <button type="button" className="icon-button" onClick={() => setPrintPosterOpen(false)} aria-label={tUI('Close')}>
                                <X size={18} strokeWidth={1.85} />
                            </button>
                        </div>
                        <div className="product-qr-print-heading customer-bot-poster-head">
                            {shopLogo && <img className="customer-bot-poster-logo" src={shopLogo} alt={shopName} />}
                            <h2>{shopName}</h2>
                            <p>{tUI('Scan to open our Online Menu or Telegram Bot')}</p>
                        </div>
                        <div className="product-qr-image">
                            <QRCodeCanvas
                                ref={posterCanvasRef}
                                value={hubUrl}
                                size={260}
                                level="M"
                                marginSize={4}
                                title={`${shopName} menu hub QR`}
                            />
                        </div>
                        <p className="customer-bot-poster-hint">
                            {tUI('1. Open Menu Online')} · {tUI('2. Open Menu on Telegram Bot')}
                        </p>
                        <small className="customer-bot-url">{hubUrl}</small>
                        <div className="modal-actions no-print">
                            <button type="button" className="button button-outline" onClick={() => setPrintPosterOpen(false)}>{tUI('Close')}</button>
                            <button type="button" className="button button-primary" onClick={() => window.print()}>
                                <Printer size={16} strokeWidth={1.85} aria-hidden="true" />
                                {tUI('Print')}
                            </button>
                        </div>
                    </section>
                </div>,
                document.body
            )}
        </div>
    );
}
