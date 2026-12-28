import React, { useCallback, useEffect, useState } from 'react';
import { Check, Clock, DollarSign, FileText, Gift, Plus, QrCode, RefreshCw, Save, Search, Send, Star, X } from 'lucide-react';
import { api } from '../services/api';
import { DeleteIcon, EditIcon } from './common';
import Pagination from './Pagination';
import LoyaltyCardModal from './LoyaltyCardModal';
import LoyaltyCardQrModal from './LoyaltyCardQrModal';
import LoyaltyCardDetailsModal from './LoyaltyCardDetailsModal';
import LoyaltyCampaignModal from './LoyaltyCampaignModal';
import LoyaltyVisitRecorder from './LoyaltyVisitRecorder';
import LoyaltyRuleModal from './LoyaltyRuleModal';

const emptyPage = { data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 };

function toPaginatedList(pageObj, fallbackItems, currentPage, pageSize = 10) {
    if (pageObj && Array.isArray(pageObj.data)) {
        return pageObj;
    }
    const items = Array.isArray(fallbackItems) ? fallbackItems : [];
    const total = items.length;
    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(Math.max(1, currentPage), lastPage);
    const start = (safePage - 1) * pageSize;
    const data = items.slice(start, start + pageSize);
    return {
        data,
        current_page: safePage,
        last_page: lastPage,
        total,
        from: total ? start + 1 : 0,
        to: total ? start + data.length : 0
    };
}

function LoyaltyAdminSummary({ summary, tUI, money, onOpenCard, customersPage, visitsPage, rewardsPage, onCustomersPageChange, onVisitsPageChange, onRewardsPageChange }) {
    if (!summary) return null;

    const topCustomers = toPaginatedList(summary.topCustomersPage, summary.topCustomers, customersPage);
    const recentVisits = toPaginatedList(summary.recentVisitsPage, summary.recentVisits, visitsPage);
    const recentRewards = toPaginatedList(summary.recentRewardsPage, summary.recentRewards, rewardsPage);

    return <>
        <div className="metric-grid metric-grid-compact">
            <article className="metric-card">
                <span className="metric-icon metric-peach"><Star size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('SAVE POINTS CUSTOMERS')}</span>
                <strong>{summary.customerCount}</strong>
                <small>{summary.customersWithVisits} {tUI('with visits')}</small>
            </article>
            <article className="metric-card">
                <span className="metric-icon metric-green"><Clock size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('TOTAL VISITS')}</span>
                <strong>{summary.totalVisits}</strong>
                <small>{summary.visitsToday} {tUI('visits today')}</small>
            </article>
            <article className="metric-card">
                <span className="metric-icon metric-blue"><DollarSign size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('CUSTOMER SPENDING')}</span>
                <strong>{money(summary.totalSpent)}</strong>
                <small>{money(summary.spendToday)} {tUI('today')}</small>
            </article>
            <article className="metric-card">
                <span className="metric-icon metric-lilac"><Gift size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('REWARDS & DISCOUNTS')}</span>
                <strong>{summary.rewardsAvailable}</strong>
                <small>{summary.rewardsUsed} {tUI('used')} · {money(summary.rewardDiscountTotal)} {tUI('saved')}</small>
            </article>
        </div>
        <div className="loyalty-analytics-grid">
            <article className="chart-card">
                <div className="card-heading"><div><h2>{tUI('Top save points customers')}</h2><p>{tUI('By total spending and visits')}</p></div></div>
                <div className="ranking-list">
                    {topCustomers.data.map((customer, index) => <button type="button" className="ranking-row loyalty-ranking-button" key={customer.id} onClick={() => onOpenCard(customer.id)}>
                        <span className="ranking-number">{(topCustomers.from || 1) + index}</span>
                        <span className="ranking-copy"><strong>{customer.name}</strong><small>{customer.code} · {customer.totalVisits} {tUI('visits')}</small></span>
                        <strong className="ranking-value">{money(customer.totalSpent)}</strong>
                    </button>)}
                    {!topCustomers.data.length && <p className="empty-popular">{tUI('Customer spending analytics appear after the first visit.')}</p>}
                </div>
                <Pagination page={topCustomers.current_page} lastPage={topCustomers.last_page} total={topCustomers.total} from={topCustomers.from} to={topCustomers.to} onPageChange={onCustomersPageChange} tUI={tUI} />
            </article>
            <article className="chart-card">
                <div className="card-heading"><div><h2>{tUI('Recent visits')}</h2><p>{tUI('Latest QR scans and check-ins')}</p></div></div>
                <div className="ranking-list">
                    {recentVisits.data.map(visit => <div className="ranking-row" key={visit.id}>
                        <span className="ranking-copy"><strong>{visit.customerName || visit.cardCode}</strong><small>{visit.cardCode} · {visit.visitedAt ? new Date(visit.visitedAt).toLocaleString() : '—'}</small></span>
                        <strong className="ranking-value">{money(visit.amount)}</strong>
                    </div>)}
                    {!recentVisits.data.length && <p className="empty-popular">{tUI('No visits recorded yet.')}</p>}
                </div>
                <Pagination page={recentVisits.current_page} lastPage={recentVisits.last_page} total={recentVisits.total} from={recentVisits.from} to={recentVisits.to} onPageChange={onVisitsPageChange} tUI={tUI} />
            </article>
            <article className="chart-card">
                <div className="card-heading"><div><h2>{tUI('Recent rewards')}</h2><p>{tUI('Earned discounts and special offers')}</p></div></div>
                <div className="ranking-list">
                    {recentRewards.data.map(reward => <div className="ranking-row" key={reward.id}>
                        <span className="ranking-copy"><strong>{reward.title}</strong><small>{reward.customerName || reward.cardCode} · {tUI(reward.source === 'special_offer' ? 'Special offer' : 'Save points rule')}</small></span>
                        <span className={`loyalty-reward-status loyalty-status-${reward.status}`}>{tUI(reward.status)}</span>
                    </div>)}
                    {!recentRewards.data.length && <p className="empty-popular">{tUI('No rewards earned yet.')}</p>}
                </div>
                <Pagination page={recentRewards.current_page} lastPage={recentRewards.last_page} total={recentRewards.total} from={recentRewards.from} to={recentRewards.to} onPageChange={onRewardsPageChange} tUI={tUI} />
            </article>
        </div>
    </>;
}

function LoyaltyRulesSection({ isSuperAdmin, rules, botConfigured, usingDedicatedBot, botUsername, botStatus, botToken, setBotToken, savingBot, testingBot, syncingBot, tUI, money, onSaveBot, onTestBot, onSyncBot, onAddRule, onEditRule, onToggleRule, onDeleteRule }) {
    return <div className="loyalty-admin-settings-grid">
        <section className="table-card loyalty-rules-card">
            <div className="card-heading">
                <div>
                    <h2>{tUI('Save points reward rules')}</h2>
                </div>
                <button type="button" className="button button-primary" onClick={onAddRule}><Plus size={18} strokeWidth={2} />{tUI('New Rule')}</button>
            </div>
            <div className="table-scroll">
                <table className="data-table">
                    <thead><tr><th>{tUI('RULE')}</th><th>{tUI('REQUIREMENT')}</th><th>{tUI('REWARD')}</th><th>{tUI('STATUS')}</th><th className="no-print">{tUI('ACTIONS')}</th></tr></thead>
                    <tbody>
                        {rules.map(rule => <tr key={rule.id}>
                            <td><strong>{rule.name}</strong></td>
                            <td>{rule.requiredVisits} {tUI('visits')} & {money(rule.requiredSpend)}</td>
                            <td><span className="soft-tag">{rule.rewardTitle}</span></td>
                            <td><button type="button" className={`availability-toggle${rule.active ? ' is-available' : ''}`} onClick={() => onToggleRule(rule)}>{tUI(rule.active ? 'Active' : 'Disabled')}</button></td>
                            <td><div className="row-actions">
                                <button type="button" className="icon-button" title={tUI('Edit rule')} aria-label={tUI('Edit rule')} onClick={() => onEditRule(rule)}><EditIcon /></button>
                                <button type="button" className="icon-button danger-icon" title={tUI('Delete rule')} aria-label={tUI('Delete rule')} onClick={() => onDeleteRule(rule)}><DeleteIcon /></button>
                            </div></td>
                        </tr>)}
                    </tbody>
                </table>
            </div>
            {!rules.length && <div className="empty-table">{tUI('No save points rules yet. Add a rule like 10 visits & $20 spend for 10% discount or free coffee.')}</div>}
        </section>

        <section className="online-card loyalty-bot-card">
            <div className="loyalty-bot-header">
                <div>
                    <span className="eyebrow">{tUI('TELEGRAM AUTO-SEND')}</span>
                    <h2>{tUI('Loyalty Telegram bot')}</h2>
                </div>
                <span className={`availability-toggle${botConfigured ? ' is-available' : ''}`}>{tUI(botConfigured ? 'Bot Ready' : 'Waiting for Super Admin')}</span>
            </div>
            {(botStatus || botUsername) && (
                <p className="promotion-hint">
                    {botUsername ? `@${String(botStatus?.botUsername || botUsername).replace(/^@/, '')}` : tUI('No Telegram bot assigned yet.')}
                    {botStatus?.webhookActive
                        ? ` · ${tUI('Webhook active on another service — sync is disabled until you use a bot without a webhook.')}`
                        : botConfigured ? ` · ${tUI('Ready')}` : ''}
                </p>
            )}
            {isSuperAdmin ? (
                <form onSubmit={onSaveBot} className="loyalty-bot-form">
                    <label className="field-label">{tUI('Loyalty bot token')}
                        <input className="text-field" type="password" value={botToken} onChange={event => setBotToken(event.target.value)} placeholder={tUI(botConfigured ? 'Leave blank to keep saved token' : 'Paste Telegram bot token')} autoComplete="off" />
                    </label>
                    <div className="loyalty-bot-actions">
                        <button className="button button-primary" disabled={savingBot || !botToken.trim()}><Save size={18} strokeWidth={1.85} />{tUI(savingBot ? 'Saving...' : 'Save')}</button>
                        <button type="button" className="button button-utility" onClick={onTestBot} disabled={testingBot || !botConfigured}><Check size={18} strokeWidth={1.85} />{tUI(testingBot ? 'Checking...' : 'Check')}</button>
                        <button type="button" className="button button-utility" onClick={onSyncBot} disabled={syncingBot || !botConfigured}><RefreshCw size={18} strokeWidth={1.85} />{tUI(syncingBot ? 'Syncing...' : 'Sync')}</button>
                    </div>
                </form>
            ) : (
                <div className="loyalty-bot-form">
                    <p className="muted-copy">
                        {tUI('Managed by Super Admin. Shop admins cannot change bot settings.')}
                    </p>
                    <div className="loyalty-bot-actions">
                        <button type="button" className="button button-utility" onClick={onTestBot} disabled={testingBot || !botConfigured}><Check size={18} strokeWidth={1.85} />{tUI(testingBot ? 'Checking...' : 'Check')}</button>
                        <button type="button" className="button button-utility" onClick={onSyncBot} disabled={syncingBot || !botConfigured}><RefreshCw size={18} strokeWidth={1.85} />{tUI(syncingBot ? 'Syncing...' : 'Sync')}</button>
                    </div>
                </div>
            )}
        </section>
    </div>;
}

export default function SavePointsPage({ app }) {
    const { tUI, money, notify, products, isAdmin, isSuperAdmin, settings } = app;
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [filterMode, setFilterMode] = useState('all');
    const [sortBy, setSortBy] = useState('recent');
    const [pageData, setPageData] = useState(emptyPage);
    const [loading, setLoading] = useState(true);
    const [revision, setRevision] = useState(0);

    const [summary, setSummary] = useState(null);
    const [customersPage, setCustomersPage] = useState(1);
    const [visitsPage, setVisitsPage] = useState(1);
    const [rewardsPage, setRewardsPage] = useState(1);
    const [rules, setRules] = useState([]);
    const [botConfigured, setBotConfigured] = useState(false);
    const [usingDedicatedBot, setUsingDedicatedBot] = useState(false);
    const [botUsername, setBotUsername] = useState(settings?.telegramBotUsername || '');
    const [botStatus, setBotStatus] = useState(null);
    const [botToken, setBotToken] = useState('');
    const [savingBot, setSavingBot] = useState(false);
    const [testingBot, setTestingBot] = useState(false);
    const [syncingBot, setSyncingBot] = useState(false);

    const [selectedCards, setSelectedCards] = useState([]);
    const [cardModal, setCardModal] = useState(null);
    const [qrCard, setQrCard] = useState(null);
    const [detailsCardId, setDetailsCardId] = useState(null);
    const [campaignOpen, setCampaignOpen] = useState(false);
    const [ruleModal, setRuleModal] = useState(null);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setQuery(search.trim());
            setPage(1);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    const loadCards = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), sort: sortBy });
        if (query) params.set('search', query);
        if (filterMode === 'has_points') params.set('has_points', '1');
        if (filterMode === 'has_reward') params.set('has_reward', '1');
        if (filterMode === 'telegram_linked') params.set('telegram_linked', '1');

        try {
            const result = await api.get(`/loyalty/cards?${params}`);
            if (page > result.last_page && result.last_page > 0) {
                setPage(result.last_page);
                return;
            }
            setPageData(result);
        } catch (error) {
            notify(error.message);
        } finally {
            setLoading(false);
        }
    }, [page, query, filterMode, sortBy, revision]);

    const loadSummary = useCallback(async () => {
        if (!isAdmin) return;
        try {
            const params = new URLSearchParams({
                customersPage: String(customersPage),
                visitsPage: String(visitsPage),
                rewardsPage: String(rewardsPage)
            });
            const summaryResult = await api.get(`/loyalty/summary?${params}`);
            if (summaryResult.topCustomersPage?.last_page > 0 && customersPage > summaryResult.topCustomersPage.last_page) {
                setCustomersPage(summaryResult.topCustomersPage.last_page);
                return;
            }
            if (summaryResult.recentVisitsPage?.last_page > 0 && visitsPage > summaryResult.recentVisitsPage.last_page) {
                setVisitsPage(summaryResult.recentVisitsPage.last_page);
                return;
            }
            if (summaryResult.recentRewardsPage?.last_page > 0 && rewardsPage > summaryResult.recentRewardsPage.last_page) {
                setRewardsPage(summaryResult.recentRewardsPage.last_page);
                return;
            }
            setSummary(summaryResult);
        } catch (error) {
            notify(error.message);
        }
    }, [isAdmin, revision, customersPage, visitsPage, rewardsPage]);

    const loadAdminData = useCallback(async () => {
        if (!isAdmin) return;
        try {
            const [rulesResult, settingsResult] = await Promise.all([
                api.get('/loyalty/rules'),
                api.get('/loyalty/settings')
            ]);
            setRules(rulesResult.rules || []);
            setBotConfigured(Boolean(settingsResult.botConfigured));
            setUsingDedicatedBot(Boolean(settingsResult.usingDedicatedBot));
            if (settingsResult.botUsername) setBotUsername(settingsResult.botUsername);
        } catch (error) {
            notify(error.message);
        }
    }, [isAdmin, revision]);

    useEffect(() => {
        loadCards();
    }, [loadCards]);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);

    useEffect(() => {
        loadAdminData();
    }, [loadAdminData]);

    function bumpRevision() {
        setRevision(previous => previous + 1);
    }

    function handleCardSaved(savedCard) {
        const wasCreating = cardModal && !cardModal.id;
        setCardModal(null);
        bumpRevision();
        if (wasCreating) setQrCard(savedCard);
    }

    async function deleteCard(card) {
        if (!window.confirm(`${tUI('Delete save points card for')} ${card.name}?`)) return;
        try {
            await api.delete(`/loyalty/cards/${card.id}`);
            setSelectedCards(previous => previous.filter(item => item.id !== card.id));
            notify(tUI('Save points card removed.'));
            bumpRevision();
        } catch (error) {
            notify(error.message);
        }
    }

    async function toggleRule(rule) {
        try {
            await api.put(`/loyalty/rules/${rule.id}`, {
                name: rule.name,
                requiredVisits: rule.requiredVisits,
                requiredSpend: rule.requiredSpend,
                rewardType: rule.rewardType,
                rewardPercent: rule.rewardPercent,
                rewardProductId: rule.rewardProductId,
                active: !rule.active
            });
            notify(tUI(rule.active ? 'Rule disabled.' : 'Rule activated.'));
            bumpRevision();
        } catch (error) {
            notify(error.message);
        }
    }

    async function deleteRule(rule) {
        if (!window.confirm(`${tUI('Delete this rule?')} (${rule.name})`)) return;
        try {
            await api.delete(`/loyalty/rules/${rule.id}`);
            notify(tUI('Save points rule removed.'));
            bumpRevision();
        } catch (error) {
            notify(error.message);
        }
    }

    async function saveBotSettings(event) {
        event.preventDefault();
        if (!botToken.trim()) return;
        setSavingBot(true);
        try {
            const result = await api.put('/loyalty/settings', { botToken: botToken.trim() });
            setBotConfigured(Boolean(result.botConfigured));
            setUsingDedicatedBot(Boolean(result.usingDedicatedBot));
            setBotStatus(null);
            setBotToken('');
            notify(tUI('Loyalty Telegram bot token saved.'));
            bumpRevision();
        } catch (error) {
            notify(error.message);
        } finally {
            setSavingBot(false);
        }
    }

    async function testTelegramBot() {
        setTestingBot(true);
        try {
            const result = await api.post('/loyalty/telegram/test');
            setBotStatus(result);
            if (result.botUsername) setBotUsername(result.botUsername);
            notify(result.webhookActive
                ? `@${result.botUsername}: ${tUI('Webhook active on another service — sync is disabled until you use a bot without a webhook.')}`
                : `@${result.botUsername} ${tUI('is connected and ready.')}`);
        } catch (error) {
            notify(error.message);
        } finally {
            setTestingBot(false);
        }
    }

    async function syncTelegramChats() {
        setSyncingBot(true);
        try {
            const result = await api.post('/loyalty/telegram/sync');
            notify(result.linked > 0
                ? `${tUI('Telegram linked for customers')}: ${result.linked}`
                : tUI('No new Telegram chats matched yet.'));
            if (result.linked > 0) bumpRevision();
        } catch (error) {
            notify(error.message);
        } finally {
            setSyncingBot(false);
        }
    }

    const selectedIds = new Set(selectedCards.map(card => card.id));
    const allPageSelected = pageData.data.length > 0 && pageData.data.every(card => selectedIds.has(card.id));

    function toggleSelectCard(card) {
        setSelectedCards(previous => previous.some(item => item.id === card.id)
            ? previous.filter(item => item.id !== card.id)
            : [...previous, card]);
    }

    function toggleSelectAllPage() {
        if (allPageSelected) {
            const pageIds = new Set(pageData.data.map(card => card.id));
            setSelectedCards(previous => previous.filter(item => !pageIds.has(item.id)));
        } else {
            setSelectedCards(previous => {
                const map = new Map(previous.map(item => [item.id, item]));
                pageData.data.forEach(card => map.set(card.id, card));
                return [...map.values()];
            });
        }
    }

    return <section className="loyalty-page">
        <div className="page-heading page-heading-row">
            <div />
            <div className="dashboard-actions">
                {isAdmin && <button type="button" className="button button-utility" onClick={() => setCampaignOpen(true)}><Send size={18} strokeWidth={1.85} />{tUI('Send Offer')}</button>}
                <button type="button" className="button button-primary" onClick={() => setCardModal({})}><Plus size={18} strokeWidth={2} />{tUI('New Card')}</button>
            </div>
        </div>

        {isAdmin && <LoyaltyAdminSummary
            summary={summary}
            tUI={tUI}
            money={money}
            onOpenCard={setDetailsCardId}
            customersPage={customersPage}
            visitsPage={visitsPage}
            rewardsPage={rewardsPage}
            onCustomersPageChange={setCustomersPage}
            onVisitsPageChange={setVisitsPage}
            onRewardsPageChange={setRewardsPage}
        />}

        <LoyaltyVisitRecorder
            tUI={tUI}
            money={money}
            notify={notify}
            onRecorded={() => bumpRevision()}
            onOpenCard={setDetailsCardId}
            onShowQr={setQrCard}
        />

        {isAdmin && <LoyaltyRulesSection
            isSuperAdmin={isSuperAdmin}
            rules={rules}
            botConfigured={botConfigured}
            usingDedicatedBot={usingDedicatedBot}
            botUsername={botUsername}
            botStatus={botStatus}
            botToken={botToken}
            setBotToken={setBotToken}
            savingBot={savingBot}
            testingBot={testingBot}
            syncingBot={syncingBot}
            tUI={tUI}
            money={money}
            onSaveBot={saveBotSettings}
            onTestBot={testTelegramBot}
            onSyncBot={syncTelegramChats}
            onAddRule={() => setRuleModal({})}
            onEditRule={setRuleModal}
            onToggleRule={toggleRule}
            onDeleteRule={deleteRule}
        />}

        <div className="admin-toolbar loyalty-toolbar">
            <div className="search-wrap admin-search">
                <Search className="search-icon" size={18} strokeWidth={1.85} />
                <input value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Search...')} aria-label={tUI('Search...')} />
            </div>
            <div className="loyalty-filter-controls">
                <select className="text-field" value={filterMode} onChange={event => { setFilterMode(event.target.value); setPage(1); }} aria-label={tUI('Filter customers')}>
                    <option value="all">{tUI('All customers')}</option>
                    <option value="has_points">{tUI('Customers with save points')}</option>
                    <option value="has_reward">{tUI('Has available reward')}</option>
                    <option value="telegram_linked">{tUI('Telegram connected')}</option>
                </select>
                <select className="text-field" value={sortBy} onChange={event => { setSortBy(event.target.value); setPage(1); }} aria-label={tUI('Sort customers')}>
                    <option value="recent">{tUI('Most recent')}</option>
                    <option value="most_spent">{tUI('Highest spending')}</option>
                    <option value="most_visits">{tUI('Most visits')}</option>
                    <option value="name">{tUI('Customer name')}</option>
                </select>
                <span className="result-count">{pageData.total} {tUI('customers')}</span>
            </div>
        </div>

        {isAdmin && selectedCards.length > 0 && <div className="loyalty-selection-bar">
            <span><strong>{selectedCards.length}</strong> {tUI('customers selected')}</span>
            <div className="row-actions">
                <button type="button" className="button button-primary" onClick={() => setCampaignOpen(true)}><Send size={18} strokeWidth={1.85} />{tUI('Send Offer')}</button>
                <button type="button" className="button button-danger-soft" onClick={() => setSelectedCards([])}><X size={18} strokeWidth={1.85} />{tUI('Clear')}</button>
            </div>
        </div>}

        <div className="table-card">
            <div className="table-scroll">
                <table className="data-table">
                    <thead>
                        <tr>
                            {isAdmin && <th className="loyalty-check-col"><input type="checkbox" checked={allPageSelected} onChange={toggleSelectAllPage} aria-label={tUI('Select all customers on this page')} /></th>}
                            <th>{tUI('CUSTOMER')}</th>
                            <th>{tUI('TELEGRAM PHONE')}</th>
                            <th>{tUI('VISITS')}</th>
                            <th>{tUI('SPENDING')}</th>
                            <th>{tUI('REWARDS')}</th>
                            <th>{tUI('LAST VISIT')}</th>
                            <th className="no-print">{tUI('ACTIONS')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {pageData.data.map(card => <tr key={card.id}>
                            {isAdmin && <td className="loyalty-check-col"><input type="checkbox" checked={selectedIds.has(card.id)} onChange={() => toggleSelectCard(card)} aria-label={`${tUI('Select')} ${card.name}`} /></td>}
                            <td>
                                <div className="loyalty-customer-cell">
                                    <strong>{card.name}</strong>
                                    <small>{card.memberCode || card.code} · {card.pointsBalance ?? 0} {tUI('pts')}{card.telegramLinked ? ` · ${tUI('TG Linked')}` : ''}{card.cardSentAt ? ` · ${tUI('Card Sent')}` : ''}</small>
                                </div>
                            </td>
                            <td>{card.phone}</td>
                            <td>
                                <strong>{card.totalVisits}</strong>
                                {card.nextReward && <small className="loyalty-subtext"> ({card.cycleVisits}/{card.nextReward.requiredVisits})</small>}
                            </td>
                            <td className="table-price">
                                {money(card.totalSpent)}
                                {card.nextReward && <small className="loyalty-subtext"> ({money(card.cycleSpend)}/{money(card.nextReward.requiredSpend)})</small>}
                            </td>
                            <td>
                                {(() => {
                                    const next = card.nextReward;
                                    if (card.isExpiredCard || !next) {
                                        return <span className="loyalty-expired-tag">{tUI('Expired')}</span>;
                                    }
                                    const nextComplete = Boolean(next.isComplete ?? (card.cycleVisits >= next.requiredVisits && card.cycleSpend >= next.requiredSpend));
                                    const eligible = (card.availableRewards || []).filter(reward => !reward.isExpired && (nextComplete || reward.source === 'rule'));
                                    if (eligible.length > 0) {
                                        return <span className="soft-tag">{eligible.length} {tUI('ready')}: {eligible[0].title}</span>;
                                    }
                                    if (card.hasExpiredPromotion) {
                                        return <span className="loyalty-expired-tag">{tUI('Expired promotion')}</span>;
                                    }
                                    return nextComplete
                                        ? <span className="loyalty-subtext">{next.rewardTitle}</span>
                                        : <span className="loyalty-subtext">—</span>;
                                })()}
                            </td>
                            <td>{card.lastVisitAt ? new Date(card.lastVisitAt).toLocaleDateString() : '—'}</td>
                            <td className="no-print">
                                <div className="row-actions">
                                    <button type="button" className="text-button" onClick={() => setDetailsCardId(card.id)}><FileText size={16} strokeWidth={1.85} />{tUI('Details')}</button>
                                    <button type="button" className="text-button" onClick={() => setQrCard(card)}><QrCode size={16} strokeWidth={1.85} />{tUI('QR')}</button>
                                    {isAdmin && <>
                                        <button type="button" className="icon-button" title={tUI('Edit card')} aria-label={`${tUI('Edit card')} ${card.name}`} onClick={() => setCardModal(card)}><EditIcon /></button>
                                        <button type="button" className="icon-button danger-icon" title={tUI('Delete card')} aria-label={`${tUI('Delete card')} ${card.name}`} onClick={() => deleteCard(card)}><DeleteIcon /></button>
                                    </>}
                                </div>
                            </td>
                        </tr>)}
                        {loading && <tr className="no-print"><td colSpan={isAdmin ? 8 : 7}>{tUI('Loading')}</td></tr>}
                    </tbody>
                </table>
            </div>
            {!loading && !pageData.data.length && <div className="empty-table">{tUI(query ? 'No save points cards match this search.' : 'No save points cards yet. Create one for a customer to start collecting visits.')}</div>}
        </div>
        <Pagination page={pageData.current_page} lastPage={pageData.last_page} total={pageData.total} from={pageData.from} to={pageData.to} onPageChange={setPage} tUI={tUI} />

        {cardModal !== null && <LoyaltyCardModal
            card={cardModal.id ? cardModal : null}
            tUI={tUI}
            notify={notify}
            onSaved={handleCardSaved}
            onClose={() => setCardModal(null)}
        />}
        {qrCard && <LoyaltyCardQrModal
            card={qrCard}
            botUsername={botUsername}
            tUI={tUI}
            notify={notify}
            onSynced={() => bumpRevision()}
            onClose={() => setQrCard(null)}
        />}
        {detailsCardId && <LoyaltyCardDetailsModal
            cardId={detailsCardId}
            tUI={tUI}
            money={money}
            isAdmin={isAdmin}
            notify={notify}
            onChanged={bumpRevision}
            onShowQr={card => { setDetailsCardId(null); setQrCard(card); }}
            onClose={() => setDetailsCardId(null)}
        />}
        {campaignOpen && <LoyaltyCampaignModal
            tUI={tUI}
            money={money}
            products={products}
            notify={notify}
            selectedCards={selectedCards}
            onSent={() => bumpRevision()}
            onClose={() => setCampaignOpen(false)}
        />}
        {ruleModal !== null && <LoyaltyRuleModal
            rule={ruleModal.id ? ruleModal : null}
            products={products}
            tUI={tUI}
            money={money}
            notify={notify}
            onSaved={() => { setRuleModal(null); bumpRevision(); }}
            onClose={() => setRuleModal(null)}
        />}
    </section>;
}
