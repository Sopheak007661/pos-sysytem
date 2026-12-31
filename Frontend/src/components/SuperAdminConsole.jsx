import React, { useEffect, useRef, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    Bell,
    Bot,
    Building2,
    CheckCircle2,
    ExternalLink,
    FileDown,
    FileText,
    Image as ImageIcon,
    LogOut,
    Pencil,
    Plus,
    Printer,
    RefreshCw,
    RotateCcw,
    Send,
    ShieldAlert,
    ShieldCheck,
    Store,
    Trash2,
    Upload,
    Webhook,
    X
} from 'lucide-react';
import { api, assetUrl } from '../services/api';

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

function ShopLogoThumb({ logoUrl, name }) {
    const [failed, setFailed] = useState(false);
    const src = logoUrl ? assetUrl(logoUrl) : '';
    useEffect(() => setFailed(false), [src]);
    if (src && !failed) {
        return <img src={src} alt={name || 'Shop logo'} className="saas-shop-thumb" onError={() => setFailed(true)} />;
    }
    return (
        <span className="saas-shop-thumb saas-shop-thumb-fallback" aria-hidden="true">
            {String(name || 'S').trim().charAt(0).toUpperCase() || 'S'}
        </span>
    );
}

function formatDateInput(iso) {
    if (!iso) return '';
    return String(iso).slice(0, 10);
}

function ShopStatusBadge({ status, tUI }) {
    const normalized = String(status || 'active').toLowerCase();
    const label = normalized === 'active' ? 'Active' : normalized === 'suspended' ? 'Suspended' : 'Expired';
    return (
        <span className={`saas-status-badge is-${normalized}`}>
            {tUI ? tUI(label) : label}
        </span>
    );
}

function PlanBadge({ plan }) {
    const isPro = String(plan || 'starter').toLowerCase() === 'pro';
    return (
        <span className={`saas-plan-badge${isPro ? ' is-pro' : ''}`}>
            {isPro ? 'Pro' : 'Starter'}
        </span>
    );
}

export default function SuperAdminConsole({ app }) {
    const { notify, tUI, language, onEnterShop, openRoleProfile } = app;
    const [tab, setTab] = useState('shops');
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState(null);
    const [shops, setShops] = useState([]);
    const [botDirectory, setBotDirectory] = useState({ platformBot: null, shops: [] });
    const [telegramLogs, setTelegramLogs] = useState([]);
    const [auditLogs, setAuditLogs] = useState([]);
    const [auditSummary, setAuditSummary] = useState({
        totalRecords: 0,
        totalAllEvents: 0,
        totalLogins: 0,
        successLogins: 0,
        errorLogins: 0,
        otherEvents: 0,
        truncated: false
    });
    const [auditShopFilter, setAuditShopFilter] = useState('');
    const [auditFromDate, setAuditFromDate] = useState('');
    const [auditToDate, setAuditToDate] = useState('');
    const [auditScope, setAuditScope] = useState('all');
    const [auditLoading, setAuditLoading] = useState(false);
    const [auditPrintOpen, setAuditPrintOpen] = useState(false);
    const [clearingLogins, setClearingLogins] = useState(false);
    const [search, setSearch] = useState('');
    const [planFilter, setPlanFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [draft, setDraft] = useState(null);
    const [saving, setSaving] = useState(false);
    const [testingShopId, setTestingShopId] = useState(null);
    const [verifyingShopId, setVerifyingShopId] = useState(null);
    const [botDraft, setBotDraft] = useState(null);
    const [savingBot, setSavingBot] = useState(false);
    const [customerBotBusy, setCustomerBotBusy] = useState('');
    const [pendingLogoFile, setPendingLogoFile] = useState(null);
    const [logoPreview, setLogoPreview] = useState('');
    const [logoBusy, setLogoBusy] = useState(false);
    const logoPreviewRef = useRef('');
    const modalLogoInputRef = useRef(null);

    useEffect(() => () => {
        if (logoPreviewRef.current) URL.revokeObjectURL(logoPreviewRef.current);
    }, []);

    function clearModalLogoPreview() {
        if (logoPreviewRef.current) URL.revokeObjectURL(logoPreviewRef.current);
        logoPreviewRef.current = '';
        setLogoPreview('');
        setPendingLogoFile(null);
        if (modalLogoInputRef.current) modalLogoInputRef.current.value = '';
    }

    function buildAuditQuery(overrides = {}) {
        const params = new URLSearchParams();
        const shopId = overrides.shopId !== undefined ? overrides.shopId : auditShopFilter;
        const from = overrides.from !== undefined ? overrides.from : auditFromDate;
        const to = overrides.to !== undefined ? overrides.to : auditToDate;
        const scope = overrides.scope !== undefined ? overrides.scope : auditScope;
        if (shopId) params.set('shopId', shopId);
        if (from) params.set('from', from);
        if (to) params.set('to', to);
        if (scope && scope !== 'all') params.set('scope', scope);
        if (from || to) params.set('limit', '1000');
        return params.toString() ? `?${params.toString()}` : '';
    }

    async function loadAuditLogs(overrides = {}) {
        const nextFrom = overrides.from !== undefined ? overrides.from : auditFromDate;
        const nextTo = overrides.to !== undefined ? overrides.to : auditToDate;
        if (nextFrom && nextTo && nextTo < nextFrom) {
            notify(tUI('Finish date must be on or after start date.'));
            return;
        }
        setAuditLoading(true);
        try {
            const auditRes = await api.get(`/super-admin/audit-logs${buildAuditQuery(overrides)}`);
            setAuditLogs(auditRes?.data || []);
            if (auditRes?.summary) {
                setAuditSummary(auditRes.summary);
            } else {
                const rows = auditRes?.data || [];
                const successLogins = rows.filter(r => r.action === 'login_success').length;
                const errorLogins = rows.filter(r => ['login_failed', 'login_blocked_disabled', 'login_blocked_shop_inactive'].includes(r.action)).length;
                setAuditSummary({
                    totalRecords: rows.length,
                    totalAllEvents: rows.length,
                    totalLogins: successLogins + errorLogins,
                    successLogins,
                    errorLogins,
                    otherEvents: Math.max(0, rows.length - successLogins - errorLogins),
                    truncated: false
                });
            }
        } catch (error) {
            notify(error.message || tUI('Unable to load platform data.'));
        } finally {
            setAuditLoading(false);
        }
    }

    async function loadData() {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (search.trim()) params.set('search', search.trim());
            if (planFilter) params.set('plan', planFilter);
            if (statusFilter) params.set('status', statusFilter);

            const [dash, shopRes, tgRes, auditRes, botsRes] = await Promise.all([
                api.get('/super-admin/dashboard'),
                api.get(`/super-admin/shops${params.toString() ? `?${params.toString()}` : ''}`),
                api.get('/super-admin/telegram-logs'),
                api.get(`/super-admin/audit-logs${buildAuditQuery()}`),
                api.get('/super-admin/bots').catch(() => null)
            ]);
            setStats(dash);
            setShops(shopRes?.data || []);
            setTelegramLogs(tgRes?.data || []);
            setAuditLogs(auditRes?.data || []);
            if (botsRes) {
                setBotDirectory({
                    platformBot: botsRes.platformBot || null,
                    shops: botsRes.shops || botsRes.data || []
                });
            }
            if (auditRes?.summary) {
                setAuditSummary(auditRes.summary);
            } else {
                const rows = auditRes?.data || [];
                const successLogins = rows.filter(r => r.action === 'login_success').length;
                const errorLogins = rows.filter(r => ['login_failed', 'login_blocked_disabled', 'login_blocked_shop_inactive'].includes(r.action)).length;
                setAuditSummary({
                    totalRecords: rows.length,
                    totalAllEvents: rows.length,
                    totalLogins: successLogins + errorLogins,
                    successLogins,
                    errorLogins,
                    otherEvents: Math.max(0, rows.length - successLogins - errorLogins),
                    truncated: false
                });
            }
        } catch (error) {
            notify(error.message || tUI('Unable to load platform data.'));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadData();
    }, [planFilter, statusFilter]);

    useEffect(() => {
        loadAuditLogs();
    }, [auditShopFilter, auditFromDate, auditToDate, auditScope]);

    function openCreateModal() {
        clearModalLogoPreview();
        setDraft({
            mode: 'create',
            name: '',
            slug: '',
            logoUrl: '',
            plan: 'starter',
            status: 'active',
            expiresAt: '',
            telegramChatId: '',
            telegramDailyEnabled: false,
            telegramBotToken: '',
            telegramBotUsername: '',
            telegramBotId: '',
            telegramBotEnabled: false,
            hasTelegramBotToken: false,
            clearTelegramBotToken: false,
            allowOnlineOrder: false,
            allowFinanceModule: false,
            allowStaffManagement: false,
            requirePhoneOtp: false,
            otpChannel: 'none',
            taxRate: 10,
            exchangeRate: 4000,
            adminId: null,
            adminName: '',
            adminEmail: '',
            adminPassword: '',
            adminActive: true
        });
    }

    function openEditModal(shop) {
        clearModalLogoPreview();
        setDraft({
            mode: 'edit',
            id: shop.id,
            name: shop.name || '',
            slug: shop.slug || '',
            logoUrl: shop.logoUrl || '',
            plan: shop.plan || 'starter',
            status: shop.status || 'active',
            expiresAt: formatDateInput(shop.expiresAt),
            telegramChatId: shop.telegramChatId || '',
            telegramDailyEnabled: Boolean(shop.telegramDailyEnabled),
            telegramBotToken: '',
            telegramBotUsername: shop.telegramBotUsername || '',
            telegramBotId: shop.telegramBotId || '',
            telegramBotEnabled: Boolean(shop.telegramBotEnabled),
            hasTelegramBotToken: Boolean(shop.hasTelegramBotToken),
            clearTelegramBotToken: false,
            allowOnlineOrder: Boolean(shop.allowOnlineOrder),
            allowFinanceModule: Boolean(shop.allowFinanceModule),
            allowStaffManagement: shop.plan === 'pro' && Boolean(shop.allowStaffManagement),
            requirePhoneOtp: Boolean(shop.requirePhoneOtp),
            otpChannel: shop.otpChannel || 'none',
            taxRate: shop.taxRate ?? 10,
            exchangeRate: shop.exchangeRate ?? 4000,
            adminId: shop.primaryAdmin?.id ?? null,
            adminName: shop.primaryAdmin?.name || '',
            adminEmail: shop.primaryAdmin?.email || '',
            adminPassword: '',
            adminActive: shop.primaryAdmin ? shop.primaryAdmin.active !== false : true
        });
    }

    function closeDraftModal() {
        clearModalLogoPreview();
        setDraft(null);
    }

    async function handleModalLogoUpload(event) {
        const file = event.target.files?.[0];
        if (!file || !draft) return;
        if (logoPreviewRef.current) URL.revokeObjectURL(logoPreviewRef.current);
        logoPreviewRef.current = URL.createObjectURL(file);
        setLogoPreview(logoPreviewRef.current);

        if (draft.mode === 'create') {
            setPendingLogoFile(file);
            return;
        }

        const formData = new FormData();
        formData.append('logo', file);
        setLogoBusy(true);
        try {
            const res = await api.postForm(`/super-admin/shops/${draft.id}/logo`, formData);
            const nextLogo = res?.shop?.logoUrl || res?.logoUrl || '';
            setDraft(prev => prev ? { ...prev, logoUrl: nextLogo } : prev);
            clearModalLogoPreview();
            notify(tUI('Shop logo uploaded.'));
            await loadData();
        } catch (error) {
            clearModalLogoPreview();
            notify(error.message || tUI('Could not upload shop logo.'));
        } finally {
            setLogoBusy(false);
        }
    }

    async function handleModalLogoRemove() {
        if (!draft) return;
        if (draft.mode === 'create') {
            clearModalLogoPreview();
            setDraft(prev => prev ? { ...prev, logoUrl: '' } : prev);
            return;
        }
        setLogoBusy(true);
        try {
            await api.delete(`/super-admin/shops/${draft.id}/logo`);
            clearModalLogoPreview();
            setDraft(prev => prev ? { ...prev, logoUrl: '' } : prev);
            notify(tUI('Shop logo removed.'));
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not remove shop logo.'));
        } finally {
            setLogoBusy(false);
        }
    }

    async function handleSaveShop(event) {
        event.preventDefault();
        if (!draft || saving) return;
        if (!isValidImageInput(draft.logoUrl)) {
            notify(tUI('Please enter a valid http(s):// or /storage/ image URL.'));
            return;
        }
        setSaving(true);
        try {
            const payload = {
                name: draft.name.trim(),
                slug: draft.slug.trim() || undefined,
                logoUrl: draft.logoUrl.trim() || null,
                plan: draft.plan,
                status: draft.status,
                expiresAt: draft.expiresAt ? `${draft.expiresAt}T23:59:59+07:00` : null,
                telegramChatId: draft.telegramChatId.trim() || null,
                telegramDailyEnabled: Boolean(draft.telegramDailyEnabled),
                telegramBotUsername: String(draft.telegramBotUsername || '').trim().replace(/^@/, '') || null,
                telegramBotId: String(draft.telegramBotId || '').trim() || null,
                telegramBotEnabled: Boolean(draft.telegramBotEnabled),
                allowOnlineOrder: draft.plan === 'pro' && Boolean(draft.allowOnlineOrder),
                allowFinanceModule: Boolean(draft.allowFinanceModule),
                allowStaffManagement: draft.plan === 'pro' && Boolean(draft.allowStaffManagement),
                requirePhoneOtp: draft.plan === 'pro' && Boolean(draft.requirePhoneOtp),
                otpChannel: draft.plan === 'pro' ? (draft.otpChannel || 'none') : 'none',
                taxRate: Number(draft.taxRate || 0),
                exchangeRate: Number(draft.exchangeRate || 4000)
            };
            if (draft.clearTelegramBotToken) {
                payload.clearTelegramBotToken = true;
            } else if (draft.telegramBotToken?.trim()) {
                payload.telegramBotToken = draft.telegramBotToken.trim();
            }

            if (draft.mode === 'create') {
                payload.adminName = draft.adminName.trim();
                payload.adminEmail = draft.adminEmail.trim().toLowerCase();
                payload.adminPassword = draft.adminPassword;
                const created = await api.post('/super-admin/shops', payload);
                const newShopId = created?.shop?.id ?? created?.id;
                if (pendingLogoFile && newShopId) {
                    const formData = new FormData();
                    formData.append('logo', pendingLogoFile);
                    await api.postForm(`/super-admin/shops/${newShopId}/logo`, formData).catch(err => {
                        notify(err.message || tUI('Shop created, but logo upload failed.'));
                    });
                }
                notify(tUI('Shop and initial admin account created.'));
            } else {
                const email = draft.adminEmail.trim().toLowerCase();
                const name = draft.adminName.trim();
                const password = draft.adminPassword;

                if (draft.adminId) {
                    payload.adminId = draft.adminId;
                    if (name) payload.adminName = name;
                    if (email) payload.adminEmail = email;
                    if (password) payload.adminPassword = password;
                    payload.adminActive = Boolean(draft.adminActive);
                } else if (email || password) {
                    payload.adminName = name || `${draft.name.trim()} Admin`;
                    payload.adminEmail = email;
                    payload.adminPassword = password;
                    payload.adminActive = Boolean(draft.adminActive);
                }

                await api.put(`/super-admin/shops/${draft.id}`, payload);
                notify(tUI('Shop updated successfully.'));
            }

            closeDraftModal();
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not save shop.'));
        } finally {
            setSaving(false);
        }
    }

    function openBotModal(shop) {
        setBotDraft({
            id: shop.id,
            name: shop.name || '',
            slug: shop.slug || '',
            plan: shop.plan || 'starter',
            logoUrl: shop.logoUrl || '',
            telegramBotToken: '',
            hasTelegramBotToken: Boolean(shop.hasTelegramBotToken),
            clearTelegramBotToken: false,
            telegramBotUsername: shop.telegramBotUsername || '',
            telegramBotId: shop.telegramBotId || '',
            telegramChatId: shop.telegramChatId || '',
            telegramBotEnabled: Boolean(shop.telegramBotEnabled),
            telegramDailyEnabled: Boolean(shop.telegramDailyEnabled),
            customerBotToken: '',
            hasCustomerBotToken: Boolean(shop.hasCustomerBotToken),
            clearCustomerBotToken: false,
            customerBotUsername: shop.customerBotUsername || '',
            customerBotAdminChatId: shop.customerBotAdminChatId || '',
            customerBotEnabled: Boolean(shop.customerBotEnabled),
            customerBotMenuBaseUrl: shop.customerBotMenuBaseUrl || '',
            customerBotSubscribersCount: Number(shop.customerBotSubscribersCount || 0)
        });
    }

    async function handleSaveBot(event) {
        event.preventDefault();
        if (!botDraft || savingBot) return;
        setSavingBot(true);
        try {
            const isProDraft = String(botDraft.plan || '').trim().toLowerCase() === 'pro';
            const payload = {
                telegramBotUsername: String(botDraft.telegramBotUsername || '').trim().replace(/^@/, '') || null,
                telegramBotId: String(botDraft.telegramBotId || '').trim() || null,
                telegramChatId: String(botDraft.telegramChatId || '').trim() || null,
                telegramBotEnabled: isProDraft && Boolean(botDraft.telegramBotEnabled),
                telegramDailyEnabled: isProDraft && Boolean(botDraft.telegramDailyEnabled),
                customerBotUsername: String(botDraft.customerBotUsername || '').trim().replace(/^@/, '') || null,
                customerBotAdminChatId: String(botDraft.customerBotAdminChatId || '').trim() || null,
                customerBotEnabled: isProDraft && Boolean(botDraft.customerBotEnabled),
                customerBotMenuBaseUrl: String(botDraft.customerBotMenuBaseUrl || '').trim() || null
            };
            if (botDraft.clearTelegramBotToken) {
                payload.clearTelegramBotToken = true;
            } else if (botDraft.telegramBotToken?.trim()) {
                payload.telegramBotToken = botDraft.telegramBotToken.trim();
            }
            if (botDraft.clearCustomerBotToken) {
                payload.clearCustomerBotToken = true;
            } else if (botDraft.customerBotToken?.trim()) {
                payload.customerBotToken = botDraft.customerBotToken.trim();
            }
            await api.put(`/super-admin/shops/${botDraft.id}/bot`, payload);
            notify(tUI('Shop bot settings saved.'));
            setBotDraft(null);
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not save shop bot settings.'));
        } finally {
            setSavingBot(false);
        }
    }

    async function handleToggleFinanceModule(shop) {
        const nextEnabled = !Boolean(shop.allowFinanceModule);
        try {
            await api.patch(`/super-admin/shops/${shop.id}/finance-module`, {
                allowFinanceModule: nextEnabled
            });
            notify(`${tUI(nextEnabled ? 'Finance module enabled for' : 'Finance module disabled for')} ${shop.name}.`);
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not update finance module setting.'));
        }
    }

    async function handleToggleStaffManagement(shop) {
        if (String(shop.plan || '').toLowerCase() !== 'pro') {
            notify(tUI('Staff management and QR attendance are available for Pro shops only.'));
            return;
        }
        const nextEnabled = !Boolean(shop.allowStaffManagement);
        try {
            await api.patch(`/super-admin/shops/${shop.id}/staff-management`, {
                allowStaffManagement: nextEnabled
            });
            notify(`${tUI(nextEnabled ? 'Staff management enabled for' : 'Staff management disabled for')} ${shop.name}.`);
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not update staff management setting.'));
        }
    }

    async function handleVerifyBot(shop) {
        setVerifyingShopId(shop.id);
        try {
            const res = await api.post(`/super-admin/shops/${shop.id}/bot/verify`, {});
            const username = res?.bot?.username || res?.shop?.telegramBotUsername || '';
            const botId = res?.bot?.id || res?.shop?.telegramBotId || '';
            if (botDraft && botDraft.id === shop.id) {
                setBotDraft(prev => prev ? {
                    ...prev,
                    telegramBotUsername: username || prev.telegramBotUsername,
                    telegramBotId: botId ? String(botId) : prev.telegramBotId
                } : prev);
            }
            notify(username
                ? `${tUI('Bot verified')}: @${username}${botId ? ` (ID: ${botId})` : ''}`
                : tUI('Bot verified.'));
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not verify Telegram bot.'));
        } finally {
            setVerifyingShopId(null);
        }
    }

    async function handleCustomerBotAction(action) {
        if (!botDraft || customerBotBusy) return;
        setCustomerBotBusy(action);
        try {
            const baseUrl = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '').replace(/\/api$/i, '');
            if (action === 'verify') {
                const res = await api.post(`/super-admin/shops/${botDraft.id}/customer-bot/verify`, {});
                if (res?.botUsername) {
                    setBotDraft(prev => prev ? { ...prev, customerBotUsername: res.botUsername } : prev);
                }
                notify(res?.botUsername
                    ? `${tUI('Bot verified')}: @${res.botUsername}`
                    : tUI('Bot verified.'));
            } else if (action === 'webhook') {
                const payload = {
                    ...(baseUrl && /^https:\/\//i.test(baseUrl) ? { baseUrl } : {}),
                    ...(botDraft.customerBotMenuBaseUrl?.trim() ? { customerBotMenuBaseUrl: botDraft.customerBotMenuBaseUrl.trim() } : {})
                };
                await api.post(`/super-admin/shops/${botDraft.id}/customer-bot/webhook`, payload);
                notify(tUI('Webhook connected for customer menu bot.'));
            } else if (action === 'sync') {
                const res = await api.post(`/super-admin/shops/${botDraft.id}/customer-bot/sync`, {
                    ...(botDraft.customerBotMenuBaseUrl?.trim() ? { customerBotMenuBaseUrl: botDraft.customerBotMenuBaseUrl.trim() } : {})
                });
                setBotDraft(prev => prev ? { ...prev, customerBotSubscribersCount: Number(res?.subscriberCount ?? prev.customerBotSubscribersCount) } : prev);
                notify(res?.newSubscribers > 0
                    ? `${tUI('New customers synced')}: ${res.newSubscribers}`
                    : tUI('No new customers found yet.'));
            }
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not update customer bot.'));
        } finally {
            setCustomerBotBusy('');
        }
    }

    async function handleSuspendShop(shop) {
        if (!window.confirm(`${tUI('Suspend')} "${shop.name}" ${tUI('and sign out its staff?')}`)) return;
        try {
            await api.delete(`/super-admin/shops/${shop.id}`);
            notify(tUI('Shop suspended.'));
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not suspend shop.'));
        }
    }

    async function handleTestTelegram(shop) {
        setTestingShopId(shop.id);
        try {
            const res = await api.post(`/super-admin/shops/${shop.id}/test-telegram`, { language: language === 'en' ? 'en' : 'km' });
            const statusText = res.status === 'sent' ? tUI('Sent') : res.status === 'failed' ? tUI('Failed') : res.status;
            notify(`${tUI('Telegram PDF report sent for')} ${shop.name} (${statusText}).`);
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Telegram PDF report failed.'));
            await loadData();
        } finally {
            setTestingShopId(null);
        }
    }

    async function handleDownloadShopPdf(shop) {
        try {
            const slug = String(shop.slug || shop.id || 'shop').replace(/[^a-zA-Z0-9_-]/g, '');
            const lang = language === 'en' ? 'en' : 'km';
            await api.download(`/super-admin/shops/${shop.id}/report-pdf?language=${encodeURIComponent(lang)}`, `sales-report-${slug}.pdf`);
            notify(`${tUI('PDF report downloaded for')} ${shop.name}.`);
        } catch (error) {
            notify(error.message || tUI('Could not download PDF report.'));
        }
    }

    async function handleClearShopLogins(shop) {
        if (!window.confirm(`${tUI('Clear all active logins for')} "${shop.name}"? ${tUI('Every user in this shop must sign in again.')}`)) return;
        setClearingLogins(true);
        try {
            const res = await api.post(`/super-admin/shops/${shop.id}/clear-logins`);
            notify(`${tUI('Cleared logins for')} ${shop.name} (${res.revokedSessions ?? 0} ${tUI('sessions')}).`);
            await loadAuditLogs();
        } catch (error) {
            notify(error.message || tUI('Could not clear logins.'));
        } finally {
            setClearingLogins(false);
        }
    }

    async function handleClearAllLogins() {
        const selectedShop = auditShopFilter && auditShopFilter !== 'platform'
            ? shops.find(s => String(s.id) === String(auditShopFilter))
            : null;
        if (selectedShop) {
            return handleClearShopLogins(selectedShop);
        }
        if (!window.confirm(tUI('Clear all active logins for EVERY shop? All shop admins and cashiers must sign in again (you will stay signed in).'))) return;
        setClearingLogins(true);
        try {
            const res = await api.post('/super-admin/clear-all-logins');
            notify(`${tUI('All shop logins cleared')} (${res.revokedSessions ?? 0} ${tUI('sessions')}).`);
            await loadAuditLogs();
        } catch (error) {
            notify(error.message || tUI('Could not clear logins.'));
        } finally {
            setClearingLogins(false);
        }
    }

    function resetAuditFilters() {
        setAuditShopFilter('');
        setAuditFromDate('');
        setAuditToDate('');
        setAuditScope('all');
    }

    const selectedAuditShopLabel = auditShopFilter === 'platform'
        ? tUI('Platform')
        : auditShopFilter
            ? (shops.find(s => String(s.id) === String(auditShopFilter))?.name || `#${auditShopFilter}`)
            : tUI('All Shops');

    const auditDateRangeLabel = auditFromDate || auditToDate
        ? `${auditFromDate || '—'} → ${auditToDate || '—'}`
        : tUI('All dates');

    const auditScopeLabel = auditScope === 'login'
        ? tUI('All Logins')
        : auditScope === 'login_success'
            ? tUI('Login Success')
            : auditScope === 'login_error'
                ? tUI('Login Errors')
                : tUI('All Events');

    function getAuditStatus(log) {
        if (log.isError || ['login_failed', 'login_blocked_disabled', 'login_blocked_shop_inactive'].includes(log.action)) {
            return { key: 'suspended', label: tUI('Error') };
        }
        if (log.isLoginSuccess || log.action === 'login_success') {
            return { key: 'active', label: tUI('Success') };
        }
        return { key: 'neutral', label: tUI('Info') };
    }

    function getActorLabel(log) {
        if (log.actorName || log.actorEmail) {
            return `${log.actorName || log.actorEmail}`;
        }
        if (log.attemptedEmail) {
            return log.attemptedEmail;
        }
        return tUI('System');
    }

    const filteredShops = shops.filter(shop => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return (
            String(shop.name || '').toLowerCase().includes(q)
            || String(shop.slug || '').toLowerCase().includes(q)
            || String(shop.primaryAdmin?.email || '').toLowerCase().includes(q)
        );
    });

    return (
        <section className="saas-console">
            <div className="page-heading page-heading-row">
                <div>
                    <span className="eyebrow">{tUI('MULTI-TENANT PLATFORM')}</span>
                    <h1>{tUI('Super Admin Console')}</h1>
                    <p>{tUI('Manage shops, Starter/Pro subscriptions, Telegram daily reports, and platform health.')}</p>
                </div>
                <div className="dashboard-actions">
                    <button type="button" className="button button-outline" onClick={loadData} disabled={loading}>
                        <RefreshCw size={16} strokeWidth={2} />
                        <span>{tUI('Refresh')}</span>
                    </button>
                    <button type="button" className="button button-primary" onClick={openCreateModal}>
                        <Plus size={16} strokeWidth={2.2} />
                        <span>{tUI('New Shop')}</span>
                    </button>
                </div>
            </div>

            <div className="metric-grid saas-kpi-grid">
                <article className="metric-card">
                    <span className="metric-icon metric-green"><Building2 size={20} /></span>
                    <span className="metric-label">{tUI('TOTAL SHOPS')}</span>
                    <strong>{stats?.totalShops ?? 0}</strong>
                    <small>{stats?.proShops ?? 0} Pro · {stats?.starterShops ?? 0} Starter</small>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-blue"><CheckCircle2 size={20} /></span>
                    <span className="metric-label">{tUI('ACTIVE SHOPS')}</span>
                    <strong>{stats?.activeShops ?? 0}</strong>
                    <small>{stats?.suspendedShops ?? 0} {tUI('suspended')}</small>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-peach"><AlertTriangle size={20} /></span>
                    <span className="metric-label">{tUI('EXPIRING SOON')}</span>
                    <strong>{stats?.expiringSoonShops ?? 0}</strong>
                    <small>{stats?.expiredShops ?? 0} {tUI('already expired')}</small>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-lilac"><Activity size={20} /></span>
                    <span className="metric-label">{tUI('ORDERS TODAY')}</span>
                    <strong>{stats?.ordersToday ?? 0}</strong>
                    <small>${Number(stats?.salesTodayUsd ?? 0).toFixed(2)} {tUI('across all shops')}</small>
                </article>
            </div>

            <div className="saas-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'shops'} className={`saas-tab${tab === 'shops' ? ' active' : ''}`} onClick={() => setTab('shops')}>
                    <Store size={15} /> {tUI('Shops')} ({shops.length})
                </button>
                <button type="button" role="tab" aria-selected={tab === 'bots'} className={`saas-tab${tab === 'bots' ? ' active' : ''}`} onClick={() => setTab('bots')}>
                    <Bot size={15} /> {tUI('Bot Service')} ({botDirectory.shops.length || shops.length})
                </button>
                <button type="button" role="tab" aria-selected={tab === 'telegram'} className={`saas-tab${tab === 'telegram' ? ' active' : ''}`} onClick={() => setTab('telegram')}>
                    <Send size={15} /> {tUI('Telegram Logs')} ({telegramLogs.length})
                </button>
                <button type="button" role="tab" aria-selected={tab === 'audit'} className={`saas-tab${tab === 'audit' ? ' active' : ''}`} onClick={() => setTab('audit')}>
                    <ShieldAlert size={15} /> {tUI('Audit Logs')} ({auditLogs.length})
                </button>
            </div>

            {tab === 'shops' && (
                <>
                    <div className="admin-toolbar saas-toolbar">
                        <div className="search-wrap admin-search">
                            <input
                                type="search"
                                value={search}
                                onChange={event => setSearch(event.target.value)}
                                placeholder={tUI('Search shop name, slug, or admin email...')}
                            />
                        </div>
                        <select className="text-field saas-filter-select" value={planFilter} onChange={event => setPlanFilter(event.target.value)}>
                            <option value="">{tUI('All Plans')}</option>
                            <option value="starter">Starter</option>
                            <option value="pro">Pro</option>
                        </select>
                        <select className="text-field saas-filter-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
                            <option value="">{tUI('All Status')}</option>
                            <option value="active">{tUI('Active')}</option>
                            <option value="suspended">{tUI('Suspended')}</option>
                            <option value="expired">{tUI('Expired')}</option>
                        </select>
                    </div>

                    <div className="table-card">
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('SHOP')}</th>
                                        <th>{tUI('PLAN')}</th>
                                        <th>{tUI('STATUS')}</th>
                                        <th>{tUI('EXPIRES')}</th>
                                        <th>{tUI('ADMIN')}</th>
                                        <th>{tUI('ORDERS')}</th>
                                        <th>{tUI('FINANCE')}</th>
                                        <th>{tUI('STAFF')}</th>
                                        <th>{tUI('TELEGRAM')}</th>
                                        <th>{tUI('ACTIONS')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredShops.map(shop => (
                                        <tr key={shop.id}>
                                            <td>
                                                <div className="saas-shop-identity">
                                                    <ShopLogoThumb logoUrl={shop.logoUrl} name={shop.name} />
                                                    <div className="saas-shop-cell">
                                                        <strong>{shop.name}</strong>
                                                        <small>
                                                            <a href={`/m/${shop.slug}`} target="_blank" rel="noreferrer" className="saas-slug-link">
                                                                /m/{shop.slug} <ExternalLink size={11} />
                                                            </a>
                                                        </small>
                                                    </div>
                                                </div>
                                            </td>
                                            <td><PlanBadge plan={shop.plan} /></td>
                                            <td><ShopStatusBadge status={shop.status} tUI={tUI} /></td>
                                            <td>{shop.expiresAt ? formatDateInput(shop.expiresAt) : tUI('Never')}</td>
                                            <td>
                                                {shop.primaryAdmin ? (
                                                    <div className="saas-shop-cell">
                                                        <span>{shop.primaryAdmin.name}</span>
                                                        <small>{shop.primaryAdmin.email}</small>
                                                    </div>
                                                ) : (
                                                    <span className="muted-copy">—</span>
                                                )}
                                            </td>
                                            <td>{shop.ordersCount ?? 0}</td>
                                            <td>
                                                <button
                                                    type="button"
                                                    className={`finance-sa-toggle${shop.allowFinanceModule ? ' is-on' : ''}`}
                                                    onClick={() => handleToggleFinanceModule(shop)}
                                                    title={tUI('Enable Income & Spending module (Financial Tracking & Profit Analysis)')}
                                                    aria-pressed={Boolean(shop.allowFinanceModule)}
                                                >
                                                    {shop.allowFinanceModule ? tUI('On') : tUI('Off')}
                                                </button>
                                            </td>
                                            <td>
                                                {String(shop.plan || '').toLowerCase() === 'pro' ? (
                                                    <button
                                                        type="button"
                                                        className={`finance-sa-toggle${shop.allowStaffManagement ? ' is-on' : ''}`}
                                                        onClick={() => handleToggleStaffManagement(shop)}
                                                        title={tUI('Enable Staff Management & QR Attendance page (Pro only)')}
                                                        aria-pressed={Boolean(shop.allowStaffManagement)}
                                                    >
                                                        {shop.allowStaffManagement ? tUI('On') : tUI('Off')}
                                                    </button>
                                                ) : (
                                                    <span className="saas-plan-muted" title={tUI('Pro plan only')}>Pro</span>
                                                )}
                                            </td>
                                            <td>
                                                <span className={`saas-tg-pill${shop.telegramBotEnabled || (shop.telegramDailyEnabled && shop.hasTelegramChatId) ? ' is-on' : ''}`}>
                                                    {shop.telegramBotReady
                                                        ? tUI('Ready')
                                                        : shop.telegramDailyEnabled && shop.hasTelegramChatId
                                                            ? tUI('On')
                                                            : tUI('Off')}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="row-actions">
                                                    <button
                                                        type="button"
                                                        className="button button-outline button-small"
                                                        onClick={() => onEnterShop?.(shop)}
                                                        title={tUI('Open shop for support')}
                                                    >
                                                        {tUI('Open')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-button"
                                                        onClick={() => handleDownloadShopPdf(shop)}
                                                        title={tUI('Download PDF Report')}
                                                        aria-label={tUI('Download PDF Report')}
                                                    >
                                                        <FileDown size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-button"
                                                        onClick={() => handleTestTelegram(shop)}
                                                        disabled={testingShopId === shop.id || !shop.hasTelegramChatId}
                                                        title={tUI('Send PDF Report to Telegram')}
                                                        aria-label={tUI('Send PDF Report to Telegram')}
                                                    >
                                                        <Send size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-button"
                                                        onClick={() => openEditModal(shop)}
                                                        title={tUI('Edit shop')}
                                                        aria-label={tUI('Edit shop')}
                                                    >
                                                        <Pencil size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-button"
                                                        onClick={() => handleClearShopLogins(shop)}
                                                        disabled={clearingLogins}
                                                        title={tUI('Clear Login')}
                                                        aria-label={tUI('Clear Login')}
                                                    >
                                                        <LogOut size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-button danger-icon"
                                                        onClick={() => handleSuspendShop(shop)}
                                                        title={tUI('Suspend shop')}
                                                        aria-label={tUI('Suspend shop')}
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {!loading && filteredShops.length === 0 && (
                            <div className="empty-table">{tUI('No shops match your filter.')}</div>
                        )}
                    </div>
                </>
            )}

            {tab === 'bots' && (() => {
                const platformBot = botDirectory.platformBot;
                const botRows = botDirectory.shops.length > 0 ? botDirectory.shops : shops;
                return (
                    <div className="saas-bot-service">
                        <div className="panel-card saas-bot-summary">
                            <div className="saas-bot-summary-main">
                                <span className="metric-icon metric-green"><Bot size={20} /></span>
                                <div>
                                    <div className="saas-card-head">
                                        <h3>{tUI('Platform Default Bot')}</h3>
                                        <span className={`saas-status-badge is-${platformBot?.configured ? 'active' : 'neutral'}`}>
                                            {tUI(platformBot?.configured ? 'Configured' : 'Not configured')}
                                        </span>
                                    </div>
                                    <p className="muted-copy">
                                        {platformBot?.username ? `@${String(platformBot.username).replace(/^@/, '')}` : tUI('No global username set')}
                                        {platformBot?.botId ? ` · ID: ${platformBot.botId}` : ''}
                                        {' · '}{tUI('Shops without a dedicated bot token will fall back to this bot when enabled.')}
                                    </p>
                                </div>
                            </div>
                            <button type="button" className="button button-outline button-small" onClick={() => openRoleProfile?.()}>
                                {tUI('Edit in Owner Profile')}
                            </button>
                        </div>

                        <div className="table-card">
                            <div className="table-scroll">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>{tUI('SHOP')}</th>
                                            <th>{tUI('REPORT BOT')}</th>
                                            <th>{tUI('TOKEN SOURCE')}</th>
                                            <th>{tUI('CHAT ID')}</th>
                                            <th>{tUI('CUSTOMER BOT & JOIN ALERT')}</th>
                                            <th>{tUI('DAILY REPORT')}</th>
                                            <th>{tUI('ACTIONS')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {botRows.map(shop => {
                                            const isShopPro = String(shop.plan || '').trim().toLowerCase() === 'pro';
                                            const tokenSource = shop.hasTelegramBotToken
                                                ? tUI('Custom Token')
                                                : platformBot?.configured
                                                    ? tUI('Default Bot')
                                                    : tUI('Missing');
                                            const isReady = isShopPro && Boolean(shop.telegramBotEnabled);
                                            const hasToken = Boolean(shop.hasTelegramBotToken || platformBot?.configured);
                                            const custReady = isShopPro && Boolean(shop.customerBotReady || (shop.customerBotEnabled && shop.hasCustomerBotToken));
                                            return (
                                                <tr key={shop.id}>
                                                    <td>
                                                        <div className="saas-shop-identity">
                                                            <ShopLogoThumb logoUrl={shop.logoUrl} name={shop.name} />
                                                            <div className="saas-shop-cell">
                                                                <strong>{shop.name}</strong>
                                                                <small>/m/{shop.slug} · <PlanBadge plan={shop.plan} /></small>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <div className="saas-shop-cell">
                                                            <span>
                                                                {shop.telegramBotUsername
                                                                    ? `@${String(shop.telegramBotUsername).replace(/^@/, '')}`
                                                                    : tUI('Default Bot')}
                                                            </span>
                                                            <small>
                                                                <span className={`saas-status-badge is-${isReady ? 'active' : 'neutral'}`}>
                                                                    {!isShopPro ? tUI('Pro Only') : tUI(isReady ? 'Ready' : 'Disabled')}
                                                                </span>
                                                            </small>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span className={`saas-status-badge is-${shop.hasTelegramBotToken ? 'active' : platformBot?.configured ? 'neutral' : 'suspended'}`}>
                                                            {tokenSource}
                                                        </span>
                                                    </td>
                                                    <td>{shop.telegramChatId || '—'}</td>
                                                    <td>
                                                        {isShopPro ? (
                                                            <div className="saas-shop-cell">
                                                                <span>
                                                                    {shop.customerBotUsername
                                                                        ? `@${String(shop.customerBotUsername).replace(/^@/, '')}`
                                                                        : tUI('Not configured')}
                                                                </span>
                                                                <small>
                                                                    <span className={`saas-status-badge is-${custReady ? 'active' : 'neutral'}`}>
                                                                        {tUI(custReady ? 'Ready' : 'Disabled')}
                                                                    </span>{' '}
                                                                    {shop.customerBotAdminChatId ? `• ${tUI('Alert')}: ${shop.customerBotAdminChatId}` : `• ${tUI('No alert ID')}`}
                                                                </small>
                                                            </div>
                                                        ) : (
                                                            <span className="saas-status-badge is-neutral">{tUI('Pro Only')}</span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <span className={`saas-tg-pill${isShopPro && shop.telegramDailyEnabled && shop.hasTelegramChatId ? ' is-on' : ''}`}>
                                                            {isShopPro && shop.telegramDailyEnabled && shop.hasTelegramChatId ? tUI('On') : tUI('Off')}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div className="row-actions">
                                                            <button
                                                                type="button"
                                                                className="button button-primary button-small"
                                                                onClick={() => openBotModal(shop)}
                                                            >
                                                                <Bot size={14} /> {tUI('Configure Bot')}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="button button-outline button-small"
                                                                onClick={() => handleVerifyBot(shop)}
                                                                disabled={verifyingShopId === shop.id || !hasToken}
                                                                title={tUI('Verify Bot')}
                                                            >
                                                                <ShieldCheck size={14} /> {verifyingShopId === shop.id ? tUI('Checking...') : tUI('Verify')}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="icon-button"
                                                                onClick={() => handleDownloadShopPdf(shop)}
                                                                title={tUI('Download PDF Report')}
                                                                aria-label={tUI('Download PDF Report')}
                                                            >
                                                                <FileDown size={15} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="icon-button"
                                                                onClick={() => handleTestTelegram(shop)}
                                                                disabled={testingShopId === shop.id || !shop.hasTelegramChatId}
                                                                title={tUI('Send PDF Report to Telegram')}
                                                                aria-label={tUI('Send PDF Report to Telegram')}
                                                            >
                                                                <Send size={15} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {!loading && botRows.length === 0 && (
                                <div className="empty-table">{tUI('No shops yet.')}</div>
                            )}
                        </div>
                    </div>
                );
            })()}

            {tab === 'telegram' && (
                <div className="table-card">
                    <div className="table-scroll">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>{tUI('DATE')}</th>
                                    <th>{tUI('SHOP')}</th>
                                    <th>{tUI('STATUS')}</th>
                                    <th>{tUI('SENT AT')}</th>
                                    <th>{tUI('ERROR / NOTE')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {telegramLogs.map(log => (
                                    <tr key={log.id}>
                                        <td>{log.reportDate || '—'}</td>
                                        <td><strong>{log.shopName || `#${log.shopId}`}</strong></td>
                                        <td>
                                            <span className={`saas-status-badge is-${log.status === 'sent' ? 'active' : 'suspended'}`}>
                                                {log.status === 'sent' ? tUI('Sent') : log.status === 'failed' ? tUI('Failed') : log.status}
                                            </span>
                                        </td>
                                        <td>{log.sentAt ? new Date(log.sentAt).toLocaleString() : '—'}</td>
                                        <td>{log.error || tUI('Delivered')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {!loading && telegramLogs.length === 0 && (
                        <div className="empty-table">{tUI('No Telegram daily reports have been sent yet.')}</div>
                    )}
                </div>
            )}

            {tab === 'audit' && (
                <div className="saas-audit-section">
                    <div className="saas-audit-toolbar">
                        <label className="field-label saas-audit-field">
                            <span>{tUI('Shop')}</span>
                            <select
                                className="text-field"
                                value={auditShopFilter}
                                onChange={event => setAuditShopFilter(event.target.value)}
                            >
                                <option value="">{tUI('All Shops')}</option>
                                <option value="platform">{tUI('Platform')}</option>
                                {shops.map(shop => (
                                    <option key={shop.id} value={String(shop.id)}>{shop.name}</option>
                                ))}
                            </select>
                        </label>
                        <label className="field-label saas-audit-field">
                            <span>{tUI('Start Date')}</span>
                            <input
                                type="date"
                                className="text-field"
                                value={auditFromDate}
                                max={auditToDate || undefined}
                                onChange={event => setAuditFromDate(event.target.value)}
                            />
                        </label>
                        <label className="field-label saas-audit-field">
                            <span>{tUI('Finish Date')}</span>
                            <input
                                type="date"
                                className="text-field"
                                value={auditToDate}
                                min={auditFromDate || undefined}
                                onChange={event => setAuditToDate(event.target.value)}
                            />
                        </label>
                        <label className="field-label saas-audit-field">
                            <span>{tUI('Event Type')}</span>
                            <select
                                className="text-field"
                                value={auditScope}
                                onChange={event => setAuditScope(event.target.value)}
                            >
                                <option value="all">{tUI('All Events')}</option>
                                <option value="login">{tUI('All Logins')}</option>
                                <option value="login_success">{tUI('Login Success')}</option>
                                <option value="login_error">{tUI('Login Errors')}</option>
                            </select>
                        </label>
                        <div className="saas-audit-actions">
                            <button
                                type="button"
                                className="button button-outline button-small"
                                onClick={resetAuditFilters}
                                title={tUI('Reset filters')}
                            >
                                <RotateCcw size={15} />
                                <span>{tUI('Clear')}</span>
                            </button>
                            <button
                                type="button"
                                className="button button-outline button-small"
                                onClick={() => setAuditPrintOpen(true)}
                            >
                                <Printer size={15} />
                                <span>{tUI('Print Report')}</span>
                            </button>
                            <button
                                type="button"
                                className="button button-danger-soft button-small"
                                onClick={handleClearAllLogins}
                                disabled={clearingLogins}
                            >
                                <LogOut size={15} />
                                <span>
                                    {auditShopFilter && auditShopFilter !== 'platform'
                                        ? tUI('Clear Login')
                                        : tUI('Clear all logins')}
                                </span>
                            </button>
                        </div>
                    </div>

                    <div className="metric-grid saas-audit-kpis">
                        <article className="metric-card">
                            <span className="metric-label">{tUI('TOTAL RECORDS')}</span>
                            <strong>{auditSummary.totalRecords ?? auditLogs.length}</strong>
                            <small>{auditDateRangeLabel}</small>
                        </article>
                        <article className="metric-card">
                            <span className="metric-label">{tUI('TOTAL LOGINS')}</span>
                            <strong>{auditSummary.totalLogins ?? 0}</strong>
                            <small>{selectedAuditShopLabel}</small>
                        </article>
                        <article className="metric-card">
                            <span className="metric-label">{tUI('SUCCESS (NO ERROR)')}</span>
                            <strong className="saas-kpi-success">{auditSummary.successLogins ?? 0}</strong>
                            <small>{tUI('Login Success')}</small>
                        </article>
                        <article className="metric-card">
                            <span className="metric-label">{tUI('ERROR / FAILED')}</span>
                            <strong className="saas-kpi-error">{auditSummary.errorLogins ?? 0}</strong>
                            <small>{tUI('Login Errors')}</small>
                        </article>
                    </div>

                    {auditSummary.truncated && (
                        <p className="muted-copy saas-audit-truncated">
                            {tUI('Showing the newest')} {auditLogs.length} {tUI('of')} {auditSummary.totalRecords} {tUI('records')}.
                        </p>
                    )}

                    <div className="table-card">
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('TIME')}</th>
                                        <th>{tUI('ACTION')}</th>
                                        <th>{tUI('STATUS')}</th>
                                        <th>{tUI('ACTOR')}</th>
                                        <th>{tUI('SHOP')}</th>
                                        <th>{tUI('IP')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {auditLogs.map(log => {
                                        const statusInfo = getAuditStatus(log);
                                        return (
                                            <tr key={log.id}>
                                                <td>{log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}</td>
                                                <td><code className="saas-code-chip">{log.action}</code></td>
                                                <td>
                                                    <span className={`saas-status-badge is-${statusInfo.key}`}>
                                                        {statusInfo.label}
                                                    </span>
                                                </td>
                                                <td>
                                                    {getActorLabel(log)}{' '}
                                                    <small>({log.role ? tUI(log.role) : '—'})</small>
                                                </td>
                                                <td>{log.shopName || tUI('Platform')}</td>
                                                <td>{log.ipAddress || '—'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {!(loading || auditLoading) && auditLogs.length === 0 && (
                            <div className="empty-table">{tUI('No audit events recorded yet.')}</div>
                        )}
                    </div>
                </div>
            )}

            {draft && (
                <div
                    className="modal-backdrop saas-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onMouseDown={event => { if (event.target === event.currentTarget) closeDraftModal(); }}
                >
                    <section className="modal-card saas-shop-modal">
                        <div className="modal-heading">
                            <div>
                                <span className="eyebrow">{draft.mode === 'create' ? tUI('ONBOARD TENANT') : tUI('UPDATE TENANT')}</span>
                                <h2>{draft.mode === 'create' ? tUI('Create New Shop') : `${tUI('Edit')} ${draft.name}`}</h2>
                            </div>
                            <button type="button" className="icon-button" onClick={closeDraftModal}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveShop}>
                            <div className="form-grid">
                                <div className="field-full saas-logo-upload-row">
                                    <div className="saas-logo-preview">
                                        {(logoPreview || (isValidImageInput(draft.logoUrl) && draft.logoUrl)) ? (
                                            <img src={logoPreview || assetUrl(draft.logoUrl)} alt={draft.name || 'Shop logo'} />
                                        ) : (
                                            <ImageIcon size={22} strokeWidth={1.6} aria-hidden="true" />
                                        )}
                                    </div>
                                    <div className="saas-media-meta">
                                        <strong>{tUI('Shop Logo')}</strong>
                                        <p className="profile-photo-hint">{tUI('Upload JPG, PNG, or WebP (max 2 MB) or enter a Logo URL.')}</p>
                                        <div className="profile-photo-controls">
                                            <label className="button button-outline button-small">
                                                <Upload size={14} /> {tUI(logoBusy ? 'Saving...' : 'Upload Logo')}
                                                <input
                                                    ref={modalLogoInputRef}
                                                    type="file"
                                                    accept="image/jpeg,image/png,image/webp"
                                                    onChange={handleModalLogoUpload}
                                                    disabled={logoBusy || saving}
                                                    hidden
                                                />
                                            </label>
                                            {(logoPreview || draft.logoUrl) && (
                                                <button type="button" className="button button-outline button-small" onClick={handleModalLogoRemove} disabled={logoBusy || saving}>
                                                    <Trash2 size={14} /> {tUI('Remove Logo')}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <label className="field-label">
                                    {tUI('Shop Name')}
                                    <input className="text-field" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} required />
                                </label>
                                <label className="field-label">
                                    {tUI('Slug (URL /m/{slug})')}
                                    <input className="text-field" value={draft.slug} onChange={e => setDraft({ ...draft, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} placeholder="coffee-house" />
                                </label>
                                <label className="field-label">
                                    {tUI('Plan')}
                                    <select className="text-field" value={draft.plan} onChange={e => setDraft({ ...draft, plan: e.target.value })}>
                                        <option value="starter">Starter</option>
                                        <option value="pro">Pro</option>
                                    </select>
                                </label>
                                <label className="field-label">
                                    {tUI('Status')}
                                    <select className="text-field" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}>
                                        <option value="active">{tUI('Active')}</option>
                                        <option value="suspended">{tUI('Suspended')}</option>
                                        <option value="expired">{tUI('Expired')}</option>
                                    </select>
                                </label>
                                <label className="field-label">
                                    {tUI('Expires On (optional)')}
                                    <input className="text-field" type="date" value={draft.expiresAt} onChange={e => setDraft({ ...draft, expiresAt: e.target.value })} />
                                </label>
                                <label className="field-label">
                                    {tUI('Logo URL (optional)')}
                                    <input className="text-field" type="text" value={draft.logoUrl} onChange={e => setDraft({ ...draft, logoUrl: e.target.value })} placeholder="https://... or /storage/..." />
                                </label>
                                <label className="field-label">
                                    {tUI('Tax Rate (%)')}
                                    <input className="text-field" type="number" step="0.01" min="0" max="100" value={draft.taxRate} onChange={e => setDraft({ ...draft, taxRate: e.target.value })} />
                                </label>
                                <label className="field-label">
                                    {tUI('Exchange Rate (KHR / 1 USD)')}
                                    <input className="text-field" type="number" step="1" min="1" value={draft.exchangeRate} onChange={e => setDraft({ ...draft, exchangeRate: e.target.value })} />
                                </label>

                                <div className="field-full saas-divider-heading">
                                    {tUI('Telegram Bot Service (Super Admin Only)')}
                                </div>
                                <label className="field-label field-full">
                                    {tUI('Bot Token (optional — blank uses saved or platform default)')}
                                    <input
                                        className="text-field"
                                        type="password"
                                        autoComplete="new-password"
                                        disabled={draft.clearTelegramBotToken}
                                        value={draft.telegramBotToken}
                                        onChange={e => setDraft({ ...draft, telegramBotToken: e.target.value })}
                                        placeholder={draft.hasTelegramBotToken ? tUI('Leave blank to keep saved token') : tUI('Paste Telegram bot token')}
                                    />
                                </label>
                                {draft.mode === 'edit' && draft.hasTelegramBotToken && (
                                    <label className="checkbox-label field-full">
                                        <input
                                            type="checkbox"
                                            checked={Boolean(draft.clearTelegramBotToken)}
                                            onChange={e => setDraft({
                                                ...draft,
                                                clearTelegramBotToken: e.target.checked,
                                                telegramBotToken: e.target.checked ? '' : draft.telegramBotToken
                                            })}
                                        />
                                        {tUI('Remove dedicated bot token (use platform default)')}
                                    </label>
                                )}
                                <label className="field-label">
                                    {tUI('Bot Username')}
                                    <input className="text-field" value={draft.telegramBotUsername} onChange={e => setDraft({ ...draft, telegramBotUsername: e.target.value })} placeholder="your_shop_bot" />
                                </label>
                                <label className="field-label">
                                    {tUI('Bot ID')}
                                    <input className="text-field" value={draft.telegramBotId} onChange={e => setDraft({ ...draft, telegramBotId: e.target.value })} placeholder="123456789" />
                                </label>
                                <label className="field-label field-full">
                                    {tUI('Telegram Chat ID (Pro Daily Report)')}
                                    <input className="text-field" value={draft.telegramChatId} onChange={e => setDraft({ ...draft, telegramChatId: e.target.value })} placeholder="-1001234567890" />
                                </label>
                                <label className="checkbox-label field-full">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(draft.telegramBotEnabled)}
                                        onChange={e => setDraft({ ...draft, telegramBotEnabled: e.target.checked })}
                                    />
                                    {tUI('Bot Ready (allow this shop to use the configured Telegram bot)')}
                                </label>
                                <label className="checkbox-label field-full">
                                    <input
                                        type="checkbox"
                                        checked={draft.telegramDailyEnabled}
                                        onChange={e => setDraft({ ...draft, telegramDailyEnabled: e.target.checked })}
                                    />
                                    {tUI('Enable daily Telegram sales report at 22:00 (Asia/Phnom_Penh)')}
                                </label>

                                <div className="field-full saas-divider-heading">
                                    {tUI('Public Online Ordering & OTP')}
                                </div>
                                {draft.plan === 'pro' ? (
                                    <>
                                        <label className="checkbox-label field-full">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(draft.allowOnlineOrder)}
                                                onChange={e => setDraft({ ...draft, allowOnlineOrder: e.target.checked })}
                                            />
                                            {tUI('Allow guest online orders on /m/{slug} (no login required)')}
                                        </label>
                                        <label className="checkbox-label field-full">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(draft.requirePhoneOtp)}
                                                onChange={e => setDraft({
                                                    ...draft,
                                                    requirePhoneOtp: e.target.checked,
                                                    otpChannel: e.target.checked && draft.otpChannel === 'none' ? 'sms' : draft.otpChannel
                                                })}
                                            />
                                            {tUI('Require phone OTP verification before placing guest orders')}
                                        </label>
                                        <label className="field-label field-full">
                                            {tUI('OTP Delivery Channel')}
                                            <select
                                                className="text-field"
                                                value={draft.otpChannel || 'none'}
                                                onChange={e => setDraft({ ...draft, otpChannel: e.target.value })}
                                            >
                                                <option value="none">{tUI('None')}</option>
                                                <option value="sms">{tUI('SMS Webhook')}</option>
                                                <option value="telegram">{tUI('Telegram')}</option>
                                            </select>
                                        </label>
                                    </>
                                ) : (
                                    <p className="field-full muted-copy">
                                        {tUI('Available on Pro plan only. Switch this shop to Pro to enable public online ordering and OTP verification.')}
                                    </p>
                                )}

                                <div className="field-full saas-divider-heading">
                                    {tUI('Finance Module (Pro)')}
                                </div>
                                <label className="checkbox-label field-full">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(draft.allowFinanceModule)}
                                        onChange={e => setDraft({ ...draft, allowFinanceModule: e.target.checked })}
                                    />
                                    {tUI('Enable Income & Spending module (Financial Tracking & Profit Analysis)')}
                                </label>

                                <div className="field-full saas-divider-heading">
                                    {tUI('Staff Management & QR Attendance (Pro)')}
                                </div>
                                {draft.plan === 'pro' ? (
                                    <label className="checkbox-label field-full">
                                        <input
                                            type="checkbox"
                                            checked={Boolean(draft.allowStaffManagement)}
                                            onChange={e => setDraft({ ...draft, allowStaffManagement: e.target.checked })}
                                        />
                                        {tUI('Enable Staff Management & no-login QR Attendance page (/attendance/{slug})')}
                                    </label>
                                ) : (
                                    <p className="field-full muted-copy">
                                        {tUI('Available on Pro plan only. Switch this shop to Pro to enable staff management and attendance QR scanning.')}
                                    </p>
                                )}

                                <div className="field-full saas-divider-heading">
                                    {draft.mode === 'create' ? tUI('Initial Shop Admin Account') : tUI('Shop Admin Account')}
                                </div>
                                {draft.mode === 'edit' && !draft.adminId && (
                                    <p className="field-full muted-copy">
                                        {tUI('No admin account yet — enter email and password to create one.')}
                                    </p>
                                )}
                                <label className="field-label">
                                    {tUI('Admin Name')}
                                    <input
                                        className="text-field"
                                        value={draft.adminName}
                                        onChange={e => setDraft({ ...draft, adminName: e.target.value })}
                                        required={draft.mode === 'create' || Boolean(draft.adminId)}
                                    />
                                </label>
                                <label className="field-label">
                                    {tUI('Admin Email')}
                                    <input
                                        className="text-field"
                                        type="email"
                                        autoComplete="off"
                                        value={draft.adminEmail}
                                        onChange={e => setDraft({ ...draft, adminEmail: e.target.value })}
                                        required={draft.mode === 'create' || Boolean(draft.adminId) || Boolean(draft.adminPassword)}
                                    />
                                </label>
                                <label className="field-label field-full">
                                    {draft.mode === 'create' ? tUI('Admin Initial Password') : tUI('New Admin Password')}
                                    <input
                                        className="text-field"
                                        type="password"
                                        autoComplete="new-password"
                                        minLength={6}
                                        value={draft.adminPassword}
                                        onChange={e => setDraft({ ...draft, adminPassword: e.target.value })}
                                        placeholder={draft.mode === 'edit' && draft.adminId ? tUI('Leave blank to keep current password') : tUI('At least 6 characters')}
                                        required={draft.mode === 'create' || (!draft.adminId && Boolean(draft.adminEmail.trim()))}
                                    />
                                </label>
                                {draft.mode === 'edit' && draft.adminId && (
                                    <label className="checkbox-label field-full">
                                        <input
                                            type="checkbox"
                                            checked={draft.adminActive !== false}
                                            onChange={e => setDraft({ ...draft, adminActive: e.target.checked })}
                                        />
                                        {tUI('Account can sign in')}
                                    </label>
                                )}
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="button button-outline" onClick={closeDraftModal}>{tUI('Cancel')}</button>
                                <button type="submit" className="button button-primary" disabled={saving || logoBusy}>
                                    {saving ? tUI('Saving...') : (draft.mode === 'create' ? tUI('Create Shop & Admin') : tUI('Save Changes'))}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}

            {botDraft && (
                <div
                    className="modal-backdrop saas-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onMouseDown={event => { if (event.target === event.currentTarget) setBotDraft(null); }}
                >
                    <section className="modal-card saas-bot-modal">
                        <div className="modal-heading">
                            <div className="saas-shop-identity">
                                <ShopLogoThumb logoUrl={botDraft.logoUrl} name={botDraft.name} />
                                <div>
                                    <span className="eyebrow">{tUI('BOT SERVICE')}</span>
                                    <h2>{tUI('Configure Bot')} — {botDraft.name} <PlanBadge plan={botDraft.plan} /></h2>
                                </div>
                            </div>
                            <button type="button" className="icon-button" onClick={() => setBotDraft(null)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveBot}>
                            {String(botDraft.plan || '').trim().toLowerCase() !== 'pro' ? (
                                <div className="saas-locked-notice">
                                    <span>{tUI('Telegram bots require the Pro plan. Upgrade this shop to Pro to enable both bots and customer join alerts.')}</span>
                                </div>
                            ) : (
                                <>
                                    <div className="saas-bot-section">
                                        <div className="saas-card-head">
                                            <strong className="icon-text-inline">
                                                <FileText size={16} aria-hidden="true" />
                                                <span>{tUI('Daily Sales Report Bot')}</span>
                                            </strong>
                                            <button
                                                type="button"
                                                className="button button-outline button-small"
                                                onClick={() => handleVerifyBot(botDraft)}
                                                disabled={verifyingShopId === botDraft.id}
                                            >
                                                <ShieldCheck size={14} /> {verifyingShopId === botDraft.id ? tUI('Checking...') : tUI('Verify')}
                                            </button>
                                        </div>
                                        <div className="form-grid">
                                            <label className="field-label field-full">
                                                {tUI('Bot Token')}
                                                <input
                                                    className="text-field"
                                                    type="password"
                                                    autoComplete="new-password"
                                                    disabled={botDraft.clearTelegramBotToken}
                                                    value={botDraft.telegramBotToken}
                                                    onChange={e => setBotDraft({ ...botDraft, telegramBotToken: e.target.value })}
                                                    placeholder={botDraft.hasTelegramBotToken ? tUI('Leave blank to keep saved token') : tUI('Paste Telegram bot token')}
                                                />
                                            </label>
                                            {botDraft.hasTelegramBotToken && (
                                                <label className="checkbox-label field-full">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(botDraft.clearTelegramBotToken)}
                                                        onChange={e => setBotDraft({
                                                            ...botDraft,
                                                            clearTelegramBotToken: e.target.checked,
                                                            telegramBotToken: e.target.checked ? '' : botDraft.telegramBotToken
                                                        })}
                                                    />
                                                    {tUI('Remove dedicated bot token (use platform default)')}
                                                </label>
                                            )}
                                            <label className="field-label">
                                                {tUI('Bot Username')}
                                                <input
                                                    className="text-field"
                                                    value={botDraft.telegramBotUsername}
                                                    onChange={e => setBotDraft({ ...botDraft, telegramBotUsername: e.target.value })}
                                                    placeholder="your_shop_report_bot"
                                                />
                                            </label>
                                            <label className="field-label">
                                                {tUI('Bot ID')}
                                                <input
                                                    className="text-field"
                                                    value={botDraft.telegramBotId}
                                                    onChange={e => setBotDraft({ ...botDraft, telegramBotId: e.target.value })}
                                                    placeholder="123456789"
                                                />
                                            </label>
                                            <label className="field-label field-full">
                                                {tUI('Telegram Chat ID')}
                                                <input
                                                    className="text-field"
                                                    value={botDraft.telegramChatId}
                                                    onChange={e => setBotDraft({ ...botDraft, telegramChatId: e.target.value })}
                                                    placeholder="-1001234567890"
                                                />
                                            </label>
                                            <label className="checkbox-label field-full">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(botDraft.telegramBotEnabled)}
                                                    onChange={e => setBotDraft({ ...botDraft, telegramBotEnabled: e.target.checked })}
                                                />
                                                {tUI('Bot Ready (allow this shop to use the configured Telegram bot)')}
                                            </label>
                                            <label className="checkbox-label field-full">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(botDraft.telegramDailyEnabled)}
                                                    onChange={e => setBotDraft({ ...botDraft, telegramDailyEnabled: e.target.checked })}
                                                />
                                                {tUI('Enable daily Telegram sales report at 22:00 (Asia/Phnom_Penh)')}
                                            </label>
                                        </div>
                                    </div>

                                    <div className="saas-bot-section">
                                        <div className="saas-card-head">
                                            <strong className="icon-text-inline">
                                                <Bot size={16} aria-hidden="true" />
                                                <span>{tUI('Customer Order & Receipt Bot')}</span>
                                            </strong>
                                            <span className="saas-status-badge is-neutral">
                                                {tUI('Joined customers')}: {botDraft.customerBotSubscribersCount || 0}
                                            </span>
                                        </div>
                                        <div className="form-grid">
                                            <label className="field-label field-full">
                                                {tUI('Customer Bot Token')}
                                                <input
                                                    className="text-field"
                                                    type="password"
                                                    autoComplete="new-password"
                                                    disabled={botDraft.clearCustomerBotToken}
                                                    value={botDraft.customerBotToken}
                                                    onChange={e => setBotDraft({ ...botDraft, customerBotToken: e.target.value })}
                                                    placeholder={botDraft.hasCustomerBotToken ? tUI('Saved (enter new token to replace)') : '123456789:AA...'}
                                                />
                                            </label>
                                            {botDraft.hasCustomerBotToken && (
                                                <label className="checkbox-label field-full">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(botDraft.clearCustomerBotToken)}
                                                        onChange={e => setBotDraft({
                                                            ...botDraft,
                                                            clearCustomerBotToken: e.target.checked,
                                                            customerBotToken: e.target.checked ? '' : botDraft.customerBotToken
                                                        })}
                                                    />
                                                    {tUI('Remove Token')}
                                                </label>
                                            )}
                                            <label className="field-label">
                                                {tUI('Bot Username')}
                                                <input
                                                    className="text-field"
                                                    value={botDraft.customerBotUsername}
                                                    onChange={e => setBotDraft({ ...botDraft, customerBotUsername: e.target.value })}
                                                    placeholder="my_shop_menu_bot"
                                                />
                                            </label>
                                            <label className="field-label">
                                                <span className="icon-text-inline">
                                                    <Bell size={13} aria-hidden="true" />
                                                    {tUI('Admin Alert Chat ID')}
                                                </span>
                                                <input
                                                    className="text-field"
                                                    value={botDraft.customerBotAdminChatId}
                                                    onChange={e => setBotDraft({ ...botDraft, customerBotAdminChatId: e.target.value })}
                                                    placeholder="123456789 or -100123456789"
                                                />
                                                <small className="muted-copy">{tUI('Receive an alert in Telegram when a new customer joins this bot.')}</small>
                                            </label>
                                            <label className="field-label field-full">
                                                {tUI('Public Menu Website URL')}
                                                <input
                                                    className="text-field"
                                                    type="url"
                                                    value={botDraft.customerBotMenuBaseUrl}
                                                    onChange={e => setBotDraft({ ...botDraft, customerBotMenuBaseUrl: e.target.value })}
                                                    placeholder="https://sopheak.spstech.space"
                                                />
                                            </label>
                                            <label className="checkbox-label field-full">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(botDraft.customerBotEnabled)}
                                                    onChange={e => setBotDraft({ ...botDraft, customerBotEnabled: e.target.checked })}
                                                />
                                                {tUI('Enable customer menu bot')}
                                            </label>
                                        </div>
                                        <div className="customer-bot-actions">
                                            <button
                                                type="button"
                                                className="button button-outline button-small"
                                                onClick={() => handleCustomerBotAction('verify')}
                                                disabled={!botDraft.hasCustomerBotToken || Boolean(customerBotBusy)}
                                            >
                                                <CheckCircle2 size={14} /> {customerBotBusy === 'verify' ? tUI('Verifying...') : tUI('Verify')}
                                            </button>
                                            <button
                                                type="button"
                                                className="button button-outline button-small"
                                                onClick={() => handleCustomerBotAction('webhook')}
                                                disabled={!botDraft.hasCustomerBotToken || Boolean(customerBotBusy)}
                                            >
                                                <Webhook size={14} /> {customerBotBusy === 'webhook' ? tUI('Connecting...') : tUI('Set Webhook')}
                                            </button>
                                            <button
                                                type="button"
                                                className="button button-outline button-small"
                                                onClick={() => handleCustomerBotAction('sync')}
                                                disabled={!botDraft.hasCustomerBotToken || Boolean(customerBotBusy)}
                                            >
                                                <RefreshCw size={14} /> {customerBotBusy === 'sync' ? tUI('Syncing...') : tUI('Sync')}
                                            </button>
                                        </div>
                                    </div>
                                </>
                            )}
                            <div className="modal-actions">
                                <button type="button" className="button button-outline" onClick={() => setBotDraft(null)}>{tUI('Cancel')}</button>
                                {String(botDraft.plan || '').trim().toLowerCase() === 'pro' && (
                                    <button type="submit" className="button button-primary" disabled={savingBot}>
                                        {savingBot ? tUI('Saving...') : tUI('Save Bot')}
                                    </button>
                                )}
                            </div>
                        </form>
                    </section>
                </div>
            )}

            {auditPrintOpen && (
                <div
                    className="modal-backdrop record-print-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onMouseDown={event => { if (event.target === event.currentTarget) setAuditPrintOpen(false); }}
                >
                    <section className="record-print-card saas-audit-print-card">
                        <div className="record-print-heading">
                            <div className="record-print-heading-content">
                                <span className="eyebrow">{tUI('Report Summary')}</span>
                                <h2>{tUI('Login & Activity Report')}</h2>
                                <p className="record-print-page-meta">
                                    <strong>{tUI('Shop')}:</strong> {selectedAuditShopLabel} ·{' '}
                                    <strong>{tUI('Date Range')}:</strong> {auditDateRangeLabel} ·{' '}
                                    <strong>{tUI('Event Type')}:</strong> {auditScopeLabel} ·{' '}
                                    <strong>{tUI('Generated')}:</strong> {new Date().toLocaleString()}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="icon-button no-print"
                                onClick={() => setAuditPrintOpen(false)}
                                aria-label={tUI('Close')}
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="saas-audit-print-kpis">
                            <div className="saas-audit-print-kpi">
                                <span>{tUI('TOTAL RECORDS')}</span>
                                <strong>{auditSummary.totalRecords ?? auditLogs.length}</strong>
                            </div>
                            <div className="saas-audit-print-kpi">
                                <span>{tUI('TOTAL LOGINS')}</span>
                                <strong>{auditSummary.totalLogins ?? 0}</strong>
                            </div>
                            <div className="saas-audit-print-kpi is-success">
                                <span>{tUI('SUCCESS (NO ERROR)')}</span>
                                <strong>{auditSummary.successLogins ?? 0}</strong>
                            </div>
                            <div className="saas-audit-print-kpi is-error">
                                <span>{tUI('ERROR / FAILED')}</span>
                                <strong>{auditSummary.errorLogins ?? 0}</strong>
                            </div>
                        </div>

                        <div className="record-order-table-wrap">
                            <table className="data-table saas-audit-print-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('No.')}</th>
                                        <th>{tUI('TIME')}</th>
                                        <th>{tUI('ACTION')}</th>
                                        <th>{tUI('STATUS')}</th>
                                        <th>{tUI('ACTOR')}</th>
                                        <th>{tUI('SHOP')}</th>
                                        <th>{tUI('IP')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {auditLogs.map((log, index) => {
                                        const statusInfo = getAuditStatus(log);
                                        return (
                                            <tr key={log.id}>
                                                <td>{index + 1}</td>
                                                <td>{log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}</td>
                                                <td>{log.action}</td>
                                                <td>{statusInfo.label}</td>
                                                <td>
                                                    {getActorLabel(log)}
                                                    {log.role ? ` (${tUI(log.role)})` : ''}
                                                </td>
                                                <td>{log.shopName || tUI('Platform')}</td>
                                                <td>{log.ipAddress || '—'}</td>
                                            </tr>
                                        );
                                    })}
                                    {auditLogs.length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="empty-table">{tUI('No audit events recorded yet.')}</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <div className="modal-actions no-print">
                            <button type="button" className="button button-outline" onClick={() => setAuditPrintOpen(false)}>
                                {tUI('Close')}
                            </button>
                            <button type="button" className="button button-primary" onClick={() => window.print()}>
                                <Printer size={16} />
                                <span>{tUI('Print')}</span>
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </section>
    );
}
