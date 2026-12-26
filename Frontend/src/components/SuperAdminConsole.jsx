import React, { useEffect, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    Building2,
    CheckCircle2,
    ExternalLink,
    LogOut,
    Pencil,
    Plus,
    Printer,
    RefreshCw,
    RotateCcw,
    Send,
    ShieldAlert,
    Store,
    Trash2,
    X
} from 'lucide-react';
import { api } from '../services/api';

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
    const { notify, tUI, onEnterShop } = app;
    const [tab, setTab] = useState('shops');
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState(null);
    const [shops, setShops] = useState([]);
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

            const [dash, shopRes, tgRes, auditRes] = await Promise.all([
                api.get('/super-admin/dashboard'),
                api.get(`/super-admin/shops${params.toString() ? `?${params.toString()}` : ''}`),
                api.get('/super-admin/telegram-logs'),
                api.get(`/super-admin/audit-logs${buildAuditQuery()}`)
            ]);
            setStats(dash);
            setShops(shopRes?.data || []);
            setTelegramLogs(tgRes?.data || []);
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
            allowOnlineOrder: false,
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
            allowOnlineOrder: Boolean(shop.allowOnlineOrder),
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

    async function handleSaveShop(event) {
        event.preventDefault();
        if (!draft || saving) return;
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
                allowOnlineOrder: Boolean(draft.allowOnlineOrder),
                requirePhoneOtp: Boolean(draft.requirePhoneOtp),
                otpChannel: draft.otpChannel || 'none',
                taxRate: Number(draft.taxRate || 0),
                exchangeRate: Number(draft.exchangeRate || 4000)
            };

            if (draft.mode === 'create') {
                payload.adminName = draft.adminName.trim();
                payload.adminEmail = draft.adminEmail.trim().toLowerCase();
                payload.adminPassword = draft.adminPassword;
                await api.post('/super-admin/shops', payload);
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

            setDraft(null);
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Could not save shop.'));
        } finally {
            setSaving(false);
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
            const res = await api.post(`/super-admin/shops/${shop.id}/test-telegram`);
            const statusText = res.status === 'sent' ? tUI('Sent') : res.status === 'failed' ? tUI('Failed') : res.status;
            notify(`${tUI('Telegram test sent for')} ${shop.name} (${statusText}).`);
            await loadData();
        } catch (error) {
            notify(error.message || tUI('Telegram test failed.'));
            await loadData();
        } finally {
            setTestingShopId(null);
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
                                        <th>{tUI('TELEGRAM')}</th>
                                        <th>{tUI('ACTIONS')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredShops.map(shop => (
                                        <tr key={shop.id}>
                                            <td>
                                                <div className="saas-shop-cell">
                                                    <strong>{shop.name}</strong>
                                                    <small>
                                                        <a href={`/m/${shop.slug}`} target="_blank" rel="noreferrer" className="saas-slug-link">
                                                            /m/{shop.slug} <ExternalLink size={11} />
                                                        </a>
                                                    </small>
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
                                                <span className={`saas-tg-pill${shop.telegramDailyEnabled && shop.hasTelegramChatId ? ' is-on' : ''}`}>
                                                    {shop.telegramDailyEnabled && shop.hasTelegramChatId ? tUI('On') : tUI('Off')}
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
                                                        onClick={() => handleTestTelegram(shop)}
                                                        disabled={testingShopId === shop.id || !shop.hasTelegramChatId}
                                                        title={tUI('Test Telegram Report')}
                                                        aria-label={tUI('Test Telegram Report')}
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
                    onMouseDown={event => { if (event.target === event.currentTarget) setDraft(null); }}
                >
                    <section className="modal-card saas-shop-modal">
                        <div className="modal-heading">
                            <div>
                                <span className="eyebrow">{draft.mode === 'create' ? tUI('ONBOARD TENANT') : tUI('UPDATE TENANT')}</span>
                                <h2>{draft.mode === 'create' ? tUI('Create New Shop') : `${tUI('Edit')} ${draft.name}`}</h2>
                            </div>
                            <button type="button" className="icon-button" onClick={() => setDraft(null)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveShop}>
                            <div className="form-grid">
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
                                    <input className="text-field" type="url" value={draft.logoUrl} onChange={e => setDraft({ ...draft, logoUrl: e.target.value })} placeholder="https://..." />
                                </label>
                                <label className="field-label">
                                    {tUI('Tax Rate (%)')}
                                    <input className="text-field" type="number" step="0.01" min="0" max="100" value={draft.taxRate} onChange={e => setDraft({ ...draft, taxRate: e.target.value })} />
                                </label>
                                <label className="field-label">
                                    {tUI('Exchange Rate (KHR / 1 USD)')}
                                    <input className="text-field" type="number" step="1" min="1" value={draft.exchangeRate} onChange={e => setDraft({ ...draft, exchangeRate: e.target.value })} />
                                </label>
                                <label className="field-label field-full">
                                    {tUI('Telegram Chat ID (Pro Daily Report)')}
                                    <input className="text-field" value={draft.telegramChatId} onChange={e => setDraft({ ...draft, telegramChatId: e.target.value })} placeholder="-1001234567890" />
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
                                <button type="button" className="button button-outline" onClick={() => setDraft(null)}>{tUI('Cancel')}</button>
                                <button type="submit" className="button button-primary" disabled={saving}>
                                    {saving ? tUI('Saving...') : (draft.mode === 'create' ? tUI('Create Shop & Admin') : tUI('Save Changes'))}
                                </button>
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
