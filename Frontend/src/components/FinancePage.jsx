import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ArrowDownLeft,
    ArrowUpRight,
    Check,
    Crown,
    Download,
    Pencil,
    Plus,
    Printer,
    RefreshCw,
    Search,
    Share2,
    Trash2,
    TrendingDown,
    TrendingUp,
    Wallet,
    X
} from 'lucide-react';
import { api } from '../services/api';
import { cafeDate } from '../utils/cafeDate';
import DateRangeFilter, { formatDateRangeLabel } from './DateRangeFilter';
import Pagination from './Pagination';
import FinanceChart from './FinanceChart';
import FinanceTransactionModal from './FinanceTransactionModal';
import FinancePrintView from './FinancePrintView';
import {
    DEFAULT_FINANCE_PAGE_SIZE,
    FINANCE_PAGE_SIZES,
    buildFinanceCsv,
    buildFinanceShareText,
    formatDisplayMoney,
    formatEntryAmount,
    formatKhr,
    formatUsd,
    normalizeExchangeRate,
    sanitizePerPage
} from '../utils/financeUtils';

function monthStartDate(todayStr) {
    return `${todayStr.slice(0, 7)}-01`;
}

export default function FinancePage({ app }) {
    const {
        activeShop,
        currentUser,
        settings,
        currency = 'USD',
        onUpgradeClick,
        notify,
        tUI
    } = app;

    const isSuperAdmin = currentUser?.role === 'super_admin';
    const hasAccessFlag = isSuperAdmin || Boolean(activeShop?.allowFinanceModule);
    const exchangeRate = normalizeExchangeRate(activeShop?.exchangeRate ?? settings?.exchangeRate ?? 4000);
    const shopName = activeShop?.name || 'Goodday Cafe';

    const today = useMemo(() => cafeDate(), []);
    const [fromDate, setFromDate] = useState(() => monthStartDate(today));
    const [toDate, setToDate] = useState(() => today);
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [includePosSales, setIncludePosSales] = useState(true);
    const [perPage, setPerPage] = useState(DEFAULT_FINANCE_PAGE_SIZE);
    const [page, setPage] = useState(1);

    const [transactions, setTransactions] = useState([]);
    const [categories, setCategories] = useState([]);
    const [chartSeries, setChartSeries] = useState([]);
    const [summary, setSummary] = useState({
        totalIncomeUsd: 0,
        totalSpendingUsd: 0,
        netProfitUsd: 0,
        manualIncomeUsd: 0,
        posSalesUsd: 0,
        posOrderCount: 0,
        posIncluded: true,
        transactionCount: 0
    });
    const [meta, setMeta] = useState({
        currentPage: 1,
        lastPage: 1,
        perPage: DEFAULT_FINANCE_PAGE_SIZE,
        total: 0,
        from: 0,
        to: 0
    });

    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [forbidden, setForbidden] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [copied, setCopied] = useState(false);

    const [modalState, setModalState] = useState({ open: false, transaction: null });
    const [deleteTarget, setDeleteTarget] = useState(null);

    // Debounce search input cleanly to avoid excessive API requests while typing.
    useEffect(() => {
        const timer = window.setTimeout(() => {
            setSearch(prev => {
                const next = searchInput.trim();
                if (prev !== next) {
                    setPage(1);
                }
                return next;
            });
        }, 280);
        return () => window.clearTimeout(timer);
    }, [searchInput]);

    const loadTransactions = useCallback(async () => {
        if (!hasAccessFlag) return;
        setLoading(true);
        setLoadError('');
        try {
            const params = new URLSearchParams();
            if (fromDate) params.set('from_date', fromDate);
            if (toDate) params.set('to_date', toDate);
            if (typeFilter && typeFilter !== 'all') params.set('type', typeFilter);
            if (categoryFilter && categoryFilter !== 'all') params.set('category', categoryFilter);
            if (search) params.set('search', search);
            params.set('per_page', String(sanitizePerPage(perPage)));
            params.set('page', String(page));
            params.set('include_pos_sales', includePosSales ? '1' : '0');

            const res = await api.get(`/finance/transactions?${params.toString()}`);
            setForbidden(false);
            setTransactions(Array.isArray(res?.data) ? res.data : []);
            setChartSeries(Array.isArray(res?.chartSeries) ? res.chartSeries : []);
            setCategories(Array.isArray(res?.categories) ? res.categories : []);
            if (res?.summary) {
                setSummary(res.summary);
            }
            if (res?.meta) {
                setMeta({
                    currentPage: Number(res.meta.currentPage || 1),
                    lastPage: Number(res.meta.lastPage || 1),
                    perPage: sanitizePerPage(res.meta.perPage || perPage),
                    total: Number(res.meta.total || 0),
                    from: Number(res.meta.from || 0),
                    to: Number(res.meta.to || 0)
                });
            }
        } catch (error) {
            if (error?.status === 403 || error?.code === 'FINANCE_PRO_REQUIRED') {
                setForbidden(true);
            } else {
                setLoadError(error?.message || tUI('Unable to load financial transactions.'));
            }
        } finally {
            setLoading(false);
        }
    }, [hasAccessFlag, fromDate, toDate, typeFilter, categoryFilter, search, perPage, page, includePosSales]);

    useEffect(() => {
        loadTransactions();
    }, [loadTransactions]);

    async function handleSaveTransaction(payload) {
        setSaving(true);
        try {
            if (modalState.transaction?.id) {
                await api.put(`/finance/transactions/${modalState.transaction.id}`, payload);
                notify(tUI('Transaction updated.'));
            } else {
                await api.post('/finance/transactions', payload);
                notify(tUI('Transaction added.'));
            }
            setModalState({ open: false, transaction: null });
            await loadTransactions();
        } catch (error) {
            if (error?.status === 403 || error?.code === 'FINANCE_PRO_REQUIRED') {
                setForbidden(true);
                setModalState({ open: false, transaction: null });
            } else {
                notify(error?.message || tUI('Could not save transaction.'));
            }
        } finally {
            setSaving(false);
        }
    }

    async function handleConfirmDelete() {
        if (!deleteTarget?.id || deleting) return;
        setDeleting(true);
        try {
            await api.delete(`/finance/transactions/${deleteTarget.id}`);
            notify(tUI('Transaction deleted.'));
            setDeleteTarget(null);
            if (transactions.length === 1 && page > 1) {
                setPage(prev => Math.max(1, prev - 1));
            } else {
                await loadTransactions();
            }
        } catch (error) {
            if (error?.status === 403 || error?.code === 'FINANCE_PRO_REQUIRED') {
                setForbidden(true);
                setDeleteTarget(null);
            } else {
                notify(error?.message || tUI('Could not delete transaction.'));
            }
        } finally {
            setDeleting(false);
        }
    }

    function handlePrint() {
        window.print();
    }

    async function handleShareReport() {
        const text = buildFinanceShareText({
            shopName,
            fromDate,
            toDate,
            summary,
            exchangeRate,
            labels: {
                reportTitle: tUI('Financial Summary Report'),
                shop: tUI('Shop'),
                period: tUI('Period'),
                allDates: tUI('All Dates'),
                totalIncome: tUI('Total Income'),
                posSales: tUI('POS Sales'),
                manualIncome: tUI('Manual Income'),
                totalSpending: tUI('Total Spending'),
                netProfit: tUI('Net Profit'),
                records: tUI('Transactions'),
                exchangeRate: tUI('Exchange Rate')
            }
        });

        try {
            if (navigator.share) {
                await navigator.share({
                    title: `${shopName} - ${tUI('Financial Summary Report')}`,
                    text
                });
                return;
            }
        } catch (error) {
            if (error?.name === 'AbortError') return;
        }

        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            notify(tUI('Summary report copied to clipboard.'));
            window.setTimeout(() => setCopied(false), 2200);
        } catch {
            notify(tUI('Could not copy report summary.'));
        }
    }

    function handleExportCsv() {
        const csv = buildFinanceCsv(transactions);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `finance-${fromDate || 'all'}-to-${toDate || 'all'}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    if (!hasAccessFlag || forbidden) {
        return (
            <section className="saas-upgrade-gate finance-gate-card">
                <span className="upgrade-crown-badge" aria-hidden="true">
                    <Crown size={28} strokeWidth={1.9} />
                </span>
                <h1>{tUI('Pro Feature – Contact Super Admin to Enable')}</h1>
                <p>
                    {tUI('The Income & Spending module tracks business revenue, expenses, dual-currency totals, profit trends, and printable financial reports. Ask your Super Admin to enable it for this shop.')}
                </p>
                <button
                    type="button"
                    className="button button-primary"
                    onClick={() => onUpgradeClick?.({
                        message: tUI('Pro Feature – Contact Super Admin to Enable.')
                    })}
                >
                    <Crown size={16} strokeWidth={2} aria-hidden="true" />
                    <span>{tUI('View Pro Features')}</span>
                </button>
            </section>
        );
    }

    const totalIncomeUsd = Number(summary.totalIncomeUsd || 0);
    const totalSpendingUsd = Number(summary.totalSpendingUsd || 0);
    const netProfitUsd = Number(summary.netProfitUsd ?? (totalIncomeUsd - totalSpendingUsd));
    const isProfitPositive = netProfitUsd >= 0;
    const dateRangeLabel = formatDateRangeLabel(fromDate, toDate);
    const displayMoney = usd => formatDisplayMoney(usd, currency, exchangeRate);
    const secondaryMoney = usd => (currency === 'KHR' ? formatUsd(usd) : formatKhr(usd * exchangeRate));

    return (
        <section className="finance-page">
            <div className="finance-screen-content">
                <div className="page-heading page-heading-row no-print">
                    <div>
                        <span className="eyebrow">{tUI('PRO FINANCIAL TRACKING')}</span>
                        <h1>{tUI('Income & Spending')}</h1>
                        <p>{tUI('Track business revenue, expenses, dual-currency totals, and profit trends in real time.')}</p>
                    </div>
                    <div className="dashboard-actions finance-head-actions">
                        <button
                            type="button"
                            className="button button-outline finance-btn-csv"
                            onClick={handleExportCsv}
                            disabled={transactions.length === 0}
                            title={tUI('Export current page to CSV')}
                        >
                            <Download size={15} strokeWidth={2} aria-hidden="true" />
                            <span>{tUI('CSV')}</span>
                        </button>
                        <button
                            type="button"
                            className="button button-outline finance-btn-share"
                            onClick={handleShareReport}
                        >
                            {copied ? <Check size={15} strokeWidth={2.2} aria-hidden="true" /> : <Share2 size={15} strokeWidth={2} aria-hidden="true" />}
                            <span>{tUI(copied ? 'Copied' : 'Share')}</span>
                        </button>
                        <button
                            type="button"
                            className="button button-outline finance-btn-print"
                            onClick={handlePrint}
                        >
                            <Printer size={15} strokeWidth={2} aria-hidden="true" />
                            <span>{tUI('Print Report')}</span>
                        </button>
                        <button
                            type="button"
                            className="button button-outline finance-btn-refresh"
                            onClick={loadTransactions}
                            disabled={loading}
                            aria-label={tUI('Refresh')}
                            title={tUI('Refresh')}
                        >
                            <RefreshCw size={15} strokeWidth={2} className={loading ? 'finance-spin' : ''} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            className="button button-primary finance-btn-primary"
                            onClick={() => setModalState({ open: true, transaction: null })}
                        >
                            <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                            <span>{tUI('Add Transaction')}</span>
                        </button>
                    </div>
                </div>

                {loadError && (
                    <div className="finance-error-banner no-print" role="alert">
                        <span>{loadError}</span>
                        <button type="button" className="button button-outline button-small" onClick={loadTransactions}>
                            {tUI('Retry')}
                        </button>
                    </div>
                )}

                <div className="metric-grid finance-kpi-grid">
                    <article className="metric-card finance-kpi-card is-income">
                        <span className="metric-icon metric-green" aria-hidden="true">
                            <ArrowDownLeft size={20} strokeWidth={2} />
                        </span>
                        <span className="metric-label">{tUI('TOTAL INCOME')}</span>
                        <strong>{displayMoney(totalIncomeUsd)}</strong>
                        <small className="finance-kpi-sub">{secondaryMoney(totalIncomeUsd)}</small>
                        {summary.posIncluded && (
                            <small className="finance-kpi-breakdown">
                                {tUI('POS')}: {displayMoney(summary.posSalesUsd || 0)} ({summary.posOrderCount || 0}) · {tUI('Manual')}: {displayMoney(summary.manualIncomeUsd || 0)}
                            </small>
                        )}
                    </article>

                    <article className="metric-card finance-kpi-card is-spending">
                        <span className="metric-icon metric-peach" aria-hidden="true">
                            <ArrowUpRight size={20} strokeWidth={2} />
                        </span>
                        <span className="metric-label">{tUI('TOTAL SPENDING')}</span>
                        <strong>{displayMoney(totalSpendingUsd)}</strong>
                        <small className="finance-kpi-sub">{secondaryMoney(totalSpendingUsd)}</small>
                        <small className="finance-kpi-breakdown">
                            {tUI('Entries')}: {summary.transactionCount || 0}
                        </small>
                    </article>

                    <article className={`metric-card finance-kpi-card ${isProfitPositive ? 'is-profit' : 'is-loss'}`}>
                        <span className={`metric-icon ${isProfitPositive ? 'metric-blue' : 'metric-peach'}`} aria-hidden="true">
                            {isProfitPositive ? <TrendingUp size={20} strokeWidth={2} /> : <TrendingDown size={20} strokeWidth={2} />}
                        </span>
                        <span className="metric-label">{tUI('NET PROFIT')}</span>
                        <strong className={isProfitPositive ? 'finance-profit-text' : 'finance-loss-text'}>
                            {displayMoney(netProfitUsd)}
                        </strong>
                        <small className="finance-kpi-sub">{secondaryMoney(netProfitUsd)}</small>
                        <small className="finance-kpi-breakdown">
                            <Wallet size={12} strokeWidth={2} aria-hidden="true" /> {tUI(isProfitPositive ? 'Positive Margin' : 'Net Deficit')}
                        </small>
                    </article>
                </div>

                <FinanceChart
                    series={chartSeries}
                    currency={currency}
                    exchangeRate={exchangeRate}
                    dateRangeLabel={dateRangeLabel}
                    tUI={tUI}
                />

                <div className="panel-card finance-filter-card no-print">
                    <div className="finance-filter-top">
                        <div className="finance-search-box">
                            <Search size={16} strokeWidth={2} aria-hidden="true" />
                            <input
                                type="search"
                                className="text-field"
                                value={searchInput}
                                onChange={event => setSearchInput(event.target.value)}
                                placeholder={tUI('Search title, category, or notes...')}
                                aria-label={tUI('Search transactions')}
                            />
                            {searchInput && (
                                <button
                                    type="button"
                                    className="finance-clear-search"
                                    onClick={() => { setSearchInput(''); setSearch(''); setPage(1); }}
                                    aria-label={tUI('Clear search')}
                                >
                                    <X size={14} strokeWidth={2} />
                                </button>
                            )}
                        </div>

                        <div className="finance-type-pills" role="group" aria-label={tUI('Filter by type')}>
                            {[
                                { value: 'all', label: 'All' },
                                { value: 'income', label: 'Income' },
                                { value: 'spending', label: 'Spending' }
                            ].map(option => (
                                <button
                                    key={option.value}
                                    type="button"
                                    className={`date-range-pill${typeFilter === option.value ? ' is-active' : ''}`}
                                    onClick={() => { setTypeFilter(option.value); setPage(1); }}
                                >
                                    {tUI(option.label)}
                                </button>
                            ))}
                        </div>

                        <select
                            className="text-field finance-category-select"
                            value={categoryFilter}
                            onChange={event => { setCategoryFilter(event.target.value); setPage(1); }}
                            aria-label={tUI('Filter by category')}
                        >
                            <option value="all">{tUI('All Categories')}</option>
                            {categories.map(cat => (
                                <option key={cat} value={cat}>{tUI(cat)}</option>
                            ))}
                        </select>
                    </div>

                    <div className="finance-filter-bottom">
                        <DateRangeFilter
                            startDate={fromDate}
                            endDate={toDate}
                            onChange={(nextStart, nextEnd) => {
                                setFromDate(nextStart);
                                setToDate(nextEnd);
                                setPage(1);
                            }}
                            tUI={tUI}
                            idPrefix="finance"
                        />
                        <div className="finance-filter-meta">
                            <label className="checkbox-label finance-pos-toggle">
                                <input
                                    type="checkbox"
                                    checked={includePosSales}
                                    onChange={event => { setIncludePosSales(event.target.checked); setPage(1); }}
                                />
                                <span>{tUI('Include POS sales')}</span>
                            </label>
                            <label className="finance-per-page">
                                <span>{tUI('Rows')}</span>
                                <select
                                    className="text-field"
                                    value={perPage}
                                    onChange={event => {
                                        setPerPage(sanitizePerPage(event.target.value));
                                        setPage(1);
                                    }}
                                >
                                    {FINANCE_PAGE_SIZES.map(size => (
                                        <option key={size} value={size}>{size}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                    </div>
                </div>

                <div className="table-card finance-table-card">
                    <div className="table-scroll">
                        <table className="data-table finance-table">
                            <thead>
                                <tr>
                                    <th>{tUI('DATE')}</th>
                                    <th>{tUI('TYPE')}</th>
                                    <th>{tUI('CATEGORY')}</th>
                                    <th>{tUI('TITLE / DESCRIPTION')}</th>
                                    <th>{tUI('AMOUNT')}</th>
                                    <th>{tUI('USD EQUIV.')}</th>
                                    <th>{tUI('NOTES')}</th>
                                    <th className="no-print">{tUI('ACTIONS')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading && transactions.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="finance-table-state">
                                            {tUI('Loading...')}
                                        </td>
                                    </tr>
                                ) : transactions.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="finance-table-state">
                                            {tUI('No financial transactions match your filters yet.')}
                                        </td>
                                    </tr>
                                ) : (
                                    transactions.map(tx => {
                                        const isIncome = tx.type === 'income';
                                        return (
                                            <tr key={tx.id}>
                                                <td className="finance-date-cell">{tx.transactionDate}</td>
                                                <td>
                                                    <span className={`finance-type-badge ${isIncome ? 'is-income' : 'is-spending'}`}>
                                                        {isIncome ? <ArrowDownLeft size={13} strokeWidth={2.2} aria-hidden="true" /> : <ArrowUpRight size={13} strokeWidth={2.2} aria-hidden="true" />}
                                                        {tUI(isIncome ? 'Income' : 'Spending')}
                                                    </span>
                                                </td>
                                                <td>{tUI(tx.category)}</td>
                                                <td>
                                                    <div className="finance-title-cell">
                                                        <strong>{tx.title}</strong>
                                                        {tx.createdByName && <small>{tx.createdByName}</small>}
                                                    </div>
                                                </td>
                                                <td className={`finance-amount-cell ${isIncome ? 'is-income' : 'is-spending'}`}>
                                                    <strong>{isIncome ? '+' : '-'}{formatEntryAmount(tx.amount, tx.currency)}</strong>
                                                    <small>{tx.currency}</small>
                                                </td>
                                                <td className="finance-equiv-cell">{formatUsd(tx.amountUsd)}</td>
                                                <td className="finance-notes-cell">{tx.notes || '—'}</td>
                                                <td className="no-print">
                                                    <div className="row-actions">
                                                        <button
                                                            type="button"
                                                            className="icon-button"
                                                            onClick={() => setModalState({ open: true, transaction: tx })}
                                                            title={tUI('Edit transaction')}
                                                            aria-label={tUI('Edit transaction')}
                                                        >
                                                            <Pencil size={15} strokeWidth={1.9} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="icon-button danger-icon"
                                                            onClick={() => setDeleteTarget(tx)}
                                                            title={tUI('Delete transaction')}
                                                            aria-label={tUI('Delete transaction')}
                                                        >
                                                            <Trash2 size={15} strokeWidth={1.9} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="finance-pagination-wrap no-print">
                        <Pagination
                            page={meta.currentPage}
                            lastPage={meta.lastPage}
                            total={meta.total}
                            from={meta.from}
                            to={meta.to}
                            onPageChange={nextPage => setPage(nextPage)}
                            tUI={tUI}
                        />
                    </div>
                </div>
            </div>

            <FinancePrintView
                shopName={shopName}
                fromDate={fromDate}
                toDate={toDate}
                typeFilter={typeFilter}
                summary={summary}
                transactions={transactions}
                exchangeRate={exchangeRate}
                tUI={tUI}
            />

            <FinanceTransactionModal
                open={modalState.open}
                transaction={modalState.transaction}
                exchangeRate={exchangeRate}
                saving={saving}
                onClose={() => { if (!saving) setModalState({ open: false, transaction: null }); }}
                onSave={handleSaveTransaction}
                tUI={tUI}
            />

            {deleteTarget && (
                <div
                    className="modal-backdrop finance-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="finance-delete-title"
                    onMouseDown={event => {
                        if (event.target === event.currentTarget && !deleting) setDeleteTarget(null);
                    }}
                >
                    <section className="modal-card finance-confirm-card">
                        <div className="modal-heading">
                            <h2 id="finance-delete-title">{tUI('Delete Transaction?')}</h2>
                            <button
                                type="button"
                                className="icon-button"
                                onClick={() => setDeleteTarget(null)}
                                disabled={deleting}
                                aria-label={tUI('Close')}
                            >
                                <X size={18} strokeWidth={2} />
                            </button>
                        </div>
                        <p className="muted-copy">
                            {tUI('Remove')} <strong>{deleteTarget.title}</strong> ({formatEntryAmount(deleteTarget.amount, deleteTarget.currency)})?
                        </p>
                        <div className="modal-actions">
                            <button
                                type="button"
                                className="button button-outline"
                                onClick={() => setDeleteTarget(null)}
                                disabled={deleting}
                            >
                                {tUI('Cancel')}
                            </button>
                            <button
                                type="button"
                                className="button button-danger"
                                onClick={handleConfirmDelete}
                                disabled={deleting}
                            >
                                <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                                <span>{deleting ? tUI('Deleting...') : tUI('Delete')}</span>
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </section>
    );
}
