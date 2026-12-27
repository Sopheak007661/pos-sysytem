import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    ArrowUpCircle,
    CheckCircle2,
    Crown,
    History,
    Package,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    Search,
    Trash2,
    X
} from 'lucide-react';
import { api, assetUrl } from '../services/api';

const ACTION_LABELS = {
    initial: 'Initial',
    restock: 'Restock',
    set: 'Set Total',
    sale: 'Sale',
    adjustment: 'Adjustment'
};

function formatQty(value) {
    const num = Number(value ?? 0);
    if (!Number.isFinite(num)) return '0';
    return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
}

function ProductThumb({ src, name }) {
    const [failed, setFailed] = useState(false);
    const resolved = src ? assetUrl(src) : '';
    useEffect(() => setFailed(false), [resolved]);

    if (resolved && !failed) {
        return (
            <img
                src={resolved}
                alt={name || ''}
                className="stock-product-thumb"
                onError={() => setFailed(true)}
            />
        );
    }

    return (
        <span className="stock-product-thumb stock-product-thumb-fallback" aria-hidden="true">
            <Package size={16} strokeWidth={1.75} />
        </span>
    );
}

export default function StockAlertsPage({ app }) {
    const {
        activeShop,
        currentUser,
        products: appProducts = [],
        onUpgradeClick,
        onLowStockCountChange,
        notify,
        tUI,
        translate
    } = app;
    const isPro = activeShop?.plan === 'pro' || currentUser?.role === 'super_admin';
    const labelText = text => (translate ? translate(text) : tUI(text));

    const [tab, setTab] = useState('stock');
    const [items, setItems] = useState([]);
    const [alerts, setAlerts] = useState([]);
    const [summary, setSummary] = useState({ totalItems: 0, lowStockCount: 0, healthyCount: 0 });
    const [historyRows, setHistoryRows] = useState([]);
    const [catalogProducts, setCatalogProducts] = useState([]);

    const [loading, setLoading] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [historySearch, setHistorySearch] = useState('');
    const [historyAction, setHistoryAction] = useState('all');

    const [trackDraft, setTrackDraft] = useState(null);
    const [productPickerQuery, setProductPickerQuery] = useState('');
    const [restockDraft, setRestockDraft] = useState(null);

    const loadItems = useCallback(async () => {
        if (!isPro) return;
        setLoading(true);
        try {
            const res = await api.get('/stock-items');
            const nextItems = res?.data || [];
            const nextAlerts = res?.alerts || nextItems.filter(item => item.isLowStock);
            const nextSummary = res?.summary || {
                totalItems: nextItems.length,
                lowStockCount: nextAlerts.length,
                healthyCount: Math.max(0, nextItems.length - nextAlerts.length)
            };
            setItems(nextItems);
            setAlerts(nextAlerts);
            setSummary(nextSummary);
            onLowStockCountChange?.(Number(nextSummary.lowStockCount || 0));
        } catch (error) {
            if (error.code !== 'PLAN_UPGRADE_REQUIRED') {
                notify(error.message || tUI('Unable to load stock items.'));
            }
        } finally {
            setLoading(false);
        }
    }, [isPro, onLowStockCountChange]);

    const loadHistory = useCallback(async () => {
        if (!isPro) return;
        setHistoryLoading(true);
        try {
            const params = new URLSearchParams();
            if (historyAction && historyAction !== 'all') params.set('action', historyAction);
            if (historySearch.trim()) params.set('search', historySearch.trim());
            const query = params.toString();
            const res = await api.get(`/stock-items/history${query ? `?${query}` : ''}`);
            setHistoryRows(res?.data || []);
        } catch {
            // Gracefully handle older backend deployments without /stock-items/history
            setHistoryRows([]);
        } finally {
            setHistoryLoading(false);
        }
    }, [isPro, historyAction, historySearch]);

    const loadCatalogProducts = useCallback(async () => {
        if (!isPro) return;
        try {
            const res = await api.get('/products?perPage=500');
            const rows = Array.isArray(res) ? res : (res?.data || []);
            if (rows.length) {
                setCatalogProducts(rows);
                return;
            }
        } catch {
            // Fallback to products already loaded in app context
        }
        setCatalogProducts(Array.isArray(appProducts) ? appProducts : []);
    }, [isPro, appProducts]);

    useEffect(() => {
        loadItems();
        loadCatalogProducts();
    }, [loadItems, loadCatalogProducts]);

    useEffect(() => {
        if (isPro) {
            loadHistory();
        }
    }, [isPro, tab, loadHistory]);

    const trackedProductIds = useMemo(
        () => new Set(items.filter(item => item.productId).map(item => String(item.productId))),
        [items]
    );

    const filteredItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        return items.filter(item => {
            if (statusFilter === 'low' && !item.isLowStock) return false;
            if (statusFilter === 'healthy' && item.isLowStock) return false;
            if (!q) return true;
            return [item.name, item.productName, item.productCategory, item.sku]
                .filter(Boolean)
                .some(val => String(val).toLowerCase().includes(q));
        });
    }, [items, search, statusFilter]);

    const pickerProducts = useMemo(() => {
        const list = catalogProducts.length ? catalogProducts : appProducts;
        const q = productPickerQuery.trim().toLowerCase();
        return list.filter(product => {
            if (!q) return true;
            return [product.name, product.category, product.barcode]
                .filter(Boolean)
                .some(val => String(val).toLowerCase().includes(q));
        });
    }, [catalogProducts, appProducts, productPickerQuery]);

    function openTrackModal() {
        setProductPickerQuery('');
        setTrackDraft({
            id: null,
            mode: 'product',
            productId: '',
            name: '',
            sku: '',
            unit: 'pcs',
            quantity: '0',
            lowStockThreshold: '5',
            note: ''
        });
    }

    function openEditModal(item) {
        setTrackDraft({
            id: item.id,
            mode: item.productId ? 'product' : 'custom',
            productId: item.productId || '',
            name: item.name || '',
            sku: item.sku || '',
            unit: item.unit || 'pcs',
            quantity: String(item.quantity ?? 0),
            lowStockThreshold: String(item.lowStockThreshold ?? item.reorderLevel ?? 5),
            note: ''
        });
    }

    function selectCatalogProduct(product) {
        if (trackedProductIds.has(String(product.id))) {
            const existing = items.find(i => String(i.productId) === String(product.id));
            if (existing && String(existing.id) !== String(trackDraft?.id || '')) {
                setTrackDraft(null);
                openRestockModal(existing);
                return;
            }
        }
        setTrackDraft(prev => ({
            ...prev,
            mode: 'product',
            productId: String(product.id),
            name: product.name || '',
            sku: product.barcode || prev.sku || ''
        }));
    }

    function openRestockModal(item) {
        setRestockDraft({
            item,
            mode: 'add',
            quantity: '',
            lowStockThreshold: String(item.lowStockThreshold ?? item.reorderLevel ?? 5),
            note: ''
        });
    }

    async function saveTrackDraft(event) {
        event.preventDefault();
        if (!trackDraft || saving) return;

        if (!trackDraft.id && trackDraft.mode === 'product' && !trackDraft.productId) {
            notify(tUI('Select a product to track first.'));
            return;
        }
        if (!trackDraft.name.trim()) {
            notify(tUI('Enter a product or item name.'));
            return;
        }

        const threshold = Number(trackDraft.lowStockThreshold);
        const qty = Number(trackDraft.quantity);
        if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(threshold) || threshold < 0) {
            notify(tUI('Quantity and threshold must be 0 or higher.'));
            return;
        }

        setSaving(true);
        try {
            const payload = {
                name: trackDraft.name.trim(),
                sku: trackDraft.sku.trim() || null,
                unit: trackDraft.unit.trim() || 'pcs',
                quantity: qty,
                lowStockThreshold: threshold,
                reorderLevel: threshold,
                note: trackDraft.note.trim() || null
            };
            if (trackDraft.mode === 'product' && trackDraft.productId) {
                payload.productId = trackDraft.productId;
            } else if (trackDraft.id && trackDraft.mode === 'custom') {
                payload.productId = null;
            }

            if (trackDraft.id) {
                const updated = await api.put(`/stock-items/${trackDraft.id}`, payload);
                notify(updated?.alertReset
                    ? tUI('Stock updated. Low stock alert cleared!')
                    : tUI('Stock item updated.'));
            } else {
                const created = await api.post('/stock-items', payload);
                notify(created?.isLowStock
                    ? tUI('Stock saved with an active Low Stock Alert.')
                    : tUI('Product is now tracked in Stock Management.'));
            }
            setTrackDraft(null);
            await Promise.all([loadItems(), loadHistory()]);
        } catch (error) {
            notify(error.message || tUI('Could not save stock item.'));
        } finally {
            setSaving(false);
        }
    }

    async function submitRestock(event) {
        event.preventDefault();
        if (!restockDraft || saving) return;

        const qty = Number(restockDraft.quantity);
        const threshold = Number(restockDraft.lowStockThreshold);
        if (!Number.isFinite(qty) || (restockDraft.mode === 'add' ? qty <= 0 : qty < 0)) {
            notify(tUI(restockDraft.mode === 'add' ? 'Enter a restock quantity greater than 0.' : 'Stock total must be 0 or higher.'));
            return;
        }
        if (!Number.isFinite(threshold) || threshold < 0) {
            notify(tUI('Threshold must be 0 or higher.'));
            return;
        }

        setSaving(true);
        try {
            const res = await api.post(`/stock-items/${restockDraft.item.id}/restock`, {
                mode: restockDraft.mode,
                quantity: qty,
                lowStockThreshold: threshold,
                note: restockDraft.note.trim() || null
            });
            if (res?.alertReset) {
                notify(`${tUI('Restocked & Low Stock Alert cleared!')} (${formatQty(res.item?.quantity)} ${restockDraft.item.unit})`);
            } else if (res?.isLowStock) {
                notify(`${tUI('Stock updated, still at or below alert threshold.')} (${formatQty(res.item?.quantity)} ${restockDraft.item.unit})`);
            } else {
                notify(tUI('Stock updated successfully.'));
            }
            setRestockDraft(null);
            await Promise.all([loadItems(), loadHistory()]);
        } catch (error) {
            notify(error.message || tUI('Could not update stock.'));
        } finally {
            setSaving(false);
        }
    }

    async function deleteItem(item) {
        if (!window.confirm(`${tUI('Stop tracking')} "${item.name}"?`)) return;
        try {
            await api.delete(`/stock-items/${item.id}`);
            notify(tUI('Stock tracking removed.'));
            await Promise.all([loadItems(), loadHistory()]);
        } catch (error) {
            notify(error.message || tUI('Could not delete stock item.'));
        }
    }

    if (!isPro) {
        return (
            <section className="saas-upgrade-gate">
                <span className="upgrade-crown-badge"><Crown size={28} /></span>
                <h1>{tUI('Stock Management & Low Stock Alerts (Pro Plan)')}</h1>
                <p>{tUI('Filter any product to track quantity, get automatic low-stock alerts when orders deduct stock, restock to auto-reset alerts, and review full stock history.')}</p>
                <button
                    type="button"
                    className="button button-primary"
                    onClick={() => onUpgradeClick?.({ message: 'Stock management and low stock alerts require the Pro plan.' })}
                >
                    <Crown size={16} /> {tUI('Upgrade to Pro')}
                </button>
            </section>
        );
    }

    const restockPreview = (() => {
        if (!restockDraft) return null;
        const current = Number(restockDraft.item.quantity || 0);
        const inputVal = Number(restockDraft.quantity);
        const threshold = Number(restockDraft.lowStockThreshold || 0);
        const nextQty = Number.isFinite(inputVal) && restockDraft.quantity !== ''
            ? (restockDraft.mode === 'add' ? current + inputVal : inputVal)
            : current;
        const wasLow = current <= Number(restockDraft.item.lowStockThreshold || 0);
        const willBeLow = nextQty <= threshold;
        return {
            current,
            nextQty: Math.max(0, Number(nextQty.toFixed(2))),
            threshold,
            willAutoReset: wasLow && !willBeLow,
            willBeLow
        };
    })();

    return (
        <section className="stock-management-page">
            <div className="page-heading page-heading-row">
                <div>
                    <span className="eyebrow">{tUI('PRO INVENTORY')}</span>
                    <h1>{tUI('Stock Alerts')}</h1>
                    <p>{tUI('Track selected products, receive automatic low-stock alerts on sales, restock to auto-clear alerts, and audit every update.')}</p>
                </div>
                <div className="dashboard-actions">
                    <button
                        type="button"
                        className="button button-outline"
                        onClick={() => { loadItems(); loadHistory(); loadCatalogProducts(); }}
                        disabled={loading}
                    >
                        <RefreshCw size={15} /> {tUI('Refresh')}
                    </button>
                    <button type="button" className="button button-primary" onClick={openTrackModal}>
                        <Plus size={16} /> {tUI('Track Product')}
                    </button>
                </div>
            </div>

            <div className="metric-grid saas-stock-kpis">
                <article className="metric-card">
                    <span className="metric-icon metric-blue"><Package size={19} /></span>
                    <span className="metric-label">{tUI('TRACKED PRODUCTS')}</span>
                    <strong>{summary.totalItems}</strong>
                    <small>{tUI('No stock required when adding products')}</small>
                </article>
                <article className={`metric-card${summary.lowStockCount > 0 ? ' stock-kpi-alert' : ''}`}>
                    <span className={`metric-icon ${summary.lowStockCount > 0 ? 'metric-peach' : 'metric-green'}`}>
                        {summary.lowStockCount > 0 ? <AlertTriangle size={19} /> : <CheckCircle2 size={19} />}
                    </span>
                    <span className="metric-label">{tUI('LOW STOCK ALERTS')}</span>
                    <strong>{summary.lowStockCount}</strong>
                    <small>{summary.lowStockCount > 0 ? tUI('Reorder needed soon') : tUI('All stock healthy')}</small>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-green"><CheckCircle2 size={19} /></span>
                    <span className="metric-label">{tUI('HEALTHY STOCK')}</span>
                    <strong>{summary.healthyCount ?? Math.max(0, summary.totalItems - summary.lowStockCount)}</strong>
                    <small>{tUI('Above alert threshold')}</small>
                </article>
                <article className="metric-card">
                    <span className="metric-icon metric-lilac"><History size={19} /></span>
                    <span className="metric-label">{tUI('HISTORY LOGS')}</span>
                    <strong>{historyRows.length}</strong>
                    <small>{tUI('Recent stock changes')}</small>
                </article>
            </div>

            {alerts.length > 0 && (
                <div className="panel-card stock-alert-banner" role="alert">
                    <div className="stock-alert-banner-head">
                        <div className="icon-text-inline">
                            <AlertTriangle size={18} />
                            <strong>{tUI('Low Stock Alert')} ({alerts.length})</strong>
                        </div>
                        <small>{tUI('Restock above the alert threshold to automatically clear the alert.')}</small>
                    </div>
                    <div className="stock-alert-chips">
                        {alerts.map(item => (
                            <div key={item.id} className="stock-alert-chip">
                                <span className="stock-alert-chip-copy">
                                    <strong>{labelText(item.name)}</strong>
                                    <small>{formatQty(item.quantity)} / {formatQty(item.lowStockThreshold)} {item.unit}</small>
                                </span>
                                <button
                                    type="button"
                                    className="button button-primary button-small"
                                    onClick={() => openRestockModal(item)}
                                >
                                    <ArrowUpCircle size={13} /> {tUI('Restock')}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="saas-tabs" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'stock'}
                    className={`saas-tab${tab === 'stock' ? ' active' : ''}`}
                    onClick={() => setTab('stock')}
                >
                    <Package size={15} /> {tUI('Tracked Stock')} ({items.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'history'}
                    className={`saas-tab${tab === 'history' ? ' active' : ''}`}
                    onClick={() => setTab('history')}
                >
                    <History size={15} /> {tUI('Stock History')} ({historyRows.length})
                </button>
            </div>

            {tab === 'stock' && (
                <>
                    <div className="admin-toolbar saas-toolbar">
                        <div className="search-wrap admin-search">
                            <Search className="search-icon" size={16} />
                            <input
                                type="search"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder={tUI('Filter tracked product name, category, or SKU...')}
                            />
                        </div>
                        <select
                            className="text-field saas-filter-select"
                            value={statusFilter}
                            onChange={e => setStatusFilter(e.target.value)}
                        >
                            <option value="all">{tUI('All Status')}</option>
                            <option value="low">{tUI('Low Stock')}</option>
                            <option value="healthy">{tUI('Healthy')}</option>
                        </select>
                        {(search || statusFilter !== 'all') && (
                            <button
                                type="button"
                                className="button button-outline button-small"
                                onClick={() => { setSearch(''); setStatusFilter('all'); }}
                            >
                                <RotateCcw size={14} /> {tUI('Clear')}
                            </button>
                        )}
                    </div>

                    <div className="table-card">
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('PRODUCT / ITEM')}</th>
                                        <th>{tUI('CURRENT STOCK')}</th>
                                        <th>{tUI('ALERT AT (<=)')}</th>
                                        <th>{tUI('STATUS')}</th>
                                        <th>{tUI('LAST UPDATED')}</th>
                                        <th>{tUI('ACTIONS')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredItems.map(item => (
                                        <tr key={item.id} className={item.isLowStock ? 'stock-row-low' : undefined}>
                                            <td>
                                                <div className="stock-item-cell">
                                                    <ProductThumb src={item.productImage} name={item.name} />
                                                    <div className="saas-shop-cell">
                                                        <strong>{labelText(item.name)}</strong>
                                                        <small>
                                                            {item.productCategory ? `${labelText(item.productCategory)} · ` : ''}
                                                            {item.sku ? `SKU: ${item.sku}` : (item.productId ? tUI('Linked product') : tUI('Custom item'))}
                                                        </small>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <strong className={item.isLowStock ? 'stock-qty-low' : undefined}>
                                                    {formatQty(item.quantity)} {item.unit}
                                                </strong>
                                            </td>
                                            <td>{formatQty(item.lowStockThreshold)} {item.unit}</td>
                                            <td>
                                                <span className={`saas-status-badge is-${item.isLowStock ? 'suspended' : 'active'}`}>
                                                    {item.isLowStock ? (
                                                        <><AlertTriangle size={12} /> {tUI('Low Stock')}</>
                                                    ) : (
                                                        <><CheckCircle2 size={12} /> {tUI('Healthy')}</>
                                                    )}
                                                </span>
                                            </td>
                                            <td>
                                                <small className="muted-copy">
                                                    {item.lastRestockedAt
                                                        ? new Date(item.lastRestockedAt).toLocaleString()
                                                        : item.updatedAt
                                                            ? new Date(item.updatedAt).toLocaleString()
                                                            : '—'}
                                                </small>
                                            </td>
                                            <td>
                                                <div className="row-actions">
                                                    <button
                                                        type="button"
                                                        className="button button-primary button-small"
                                                        onClick={() => openRestockModal(item)}
                                                    >
                                                        <ArrowUpCircle size={14} /> {tUI('Restock')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-button"
                                                        onClick={() => openEditModal(item)}
                                                        title={tUI('Edit Threshold')}
                                                        aria-label={tUI('Edit Threshold')}
                                                    >
                                                        <Pencil size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-button danger-icon"
                                                        onClick={() => deleteItem(item)}
                                                        title={tUI('Stop tracking')}
                                                        aria-label={tUI('Stop tracking')}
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
                        {!loading && filteredItems.length === 0 && (
                            <div className="empty-table">
                                {items.length === 0
                                    ? tUI('No products tracked yet. Click "Track Product" to select a product and set its stock quantity and alert threshold.')
                                    : tUI('No tracked items match your filter.')}
                            </div>
                        )}
                    </div>
                </>
            )}

            {tab === 'history' && (
                <>
                    <div className="admin-toolbar saas-toolbar">
                        <div className="search-wrap admin-search">
                            <Search className="search-icon" size={16} />
                            <input
                                type="search"
                                value={historySearch}
                                onChange={e => setHistorySearch(e.target.value)}
                                placeholder={tUI('Filter history by product, note, or user...')}
                            />
                        </div>
                        <select
                            className="text-field saas-filter-select"
                            value={historyAction}
                            onChange={e => setHistoryAction(e.target.value)}
                        >
                            <option value="all">{tUI('All Actions')}</option>
                            <option value="initial">{tUI('Initial')}</option>
                            <option value="restock">{tUI('Restock')}</option>
                            <option value="set">{tUI('Set Total')}</option>
                            <option value="sale">{tUI('Sale')}</option>
                        </select>
                        <button type="button" className="button button-outline button-small" onClick={loadHistory} disabled={historyLoading}>
                            <RefreshCw size={14} /> {tUI('Refresh')}
                        </button>
                    </div>

                    <div className="table-card">
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{tUI('DATE / TIME')}</th>
                                        <th>{tUI('PRODUCT')}</th>
                                        <th>{tUI('ACTION')}</th>
                                        <th>{tUI('CHANGE')}</th>
                                        <th>{tUI('PREVIOUS -> NEW')}</th>
                                        <th>{tUI('NOTE')}</th>
                                        <th>{tUI('UPDATED BY')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {historyRows.map(row => {
                                        const isPositive = Number(row.quantityChange) > 0;
                                        const isNegative = Number(row.quantityChange) < 0;
                                        return (
                                            <tr key={row.id}>
                                                <td><small>{row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}</small></td>
                                                <td><strong>{labelText(row.productName)}</strong></td>
                                                <td>
                                                    <span className={`stock-action-badge is-${row.action}`}>
                                                        {tUI(ACTION_LABELS[row.action] || row.action)}
                                                    </span>
                                                </td>
                                                <td>
                                                    <strong className={`stock-qty-delta${isPositive ? ' is-add' : isNegative ? ' is-sub' : ''}`}>
                                                        {isPositive ? `+${formatQty(row.quantityChange)}` : formatQty(row.quantityChange)}
                                                    </strong>
                                                </td>
                                                <td>{formatQty(row.previousQuantity)} → <strong>{formatQty(row.newQuantity)}</strong></td>
                                                <td><small className="muted-copy">{row.note || '—'}</small></td>
                                                <td>{row.updatedByName || tUI('System')}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {!historyLoading && historyRows.length === 0 && (
                            <div className="empty-table">{tUI('No stock updates recorded yet.')}</div>
                        )}
                    </div>
                </>
            )}

            {trackDraft && (
                <div
                    className="modal-backdrop saas-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onMouseDown={e => { if (e.target === e.currentTarget) setTrackDraft(null); }}
                >
                    <section className="modal-card saas-shop-modal">
                        <div className="modal-heading">
                            <div>
                                <span className="eyebrow">{tUI('STEP 1 · STOCK SETUP')}</span>
                                <h2>{trackDraft.id ? tUI('Edit Stock Settings') : tUI('Select Product & Set Stock')}</h2>
                            </div>
                            <button type="button" className="icon-button" onClick={() => setTrackDraft(null)}>
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={saveTrackDraft}>
                            {(!trackDraft.id || !trackDraft.productId) && (
                                <div className="stock-mode-switch" role="group">
                                    <button
                                        type="button"
                                        className={`stock-mode-btn${trackDraft.mode === 'product' ? ' active' : ''}`}
                                        onClick={() => setTrackDraft(prev => ({ ...prev, mode: 'product' }))}
                                    >
                                        {tUI('From Product List')}
                                    </button>
                                    <button
                                        type="button"
                                        className={`stock-mode-btn${trackDraft.mode === 'custom' ? ' active' : ''}`}
                                        onClick={() => setTrackDraft(prev => ({ ...prev, mode: 'custom', productId: '' }))}
                                    >
                                        {tUI('Custom Item / Ingredient')}
                                    </button>
                                </div>
                            )}

                            {trackDraft.mode === 'product' && (
                                <div className="stock-product-picker">
                                    <div className="search-wrap">
                                        <Search className="search-icon" size={16} />
                                        <input
                                            type="search"
                                            value={productPickerQuery}
                                            onChange={e => setProductPickerQuery(e.target.value)}
                                            placeholder={tUI('Search products by name, category, or barcode...')}
                                        />
                                    </div>
                                    <div className="stock-product-list">
                                        {pickerProducts.slice(0, 200).map(product => {
                                            const selected = String(trackDraft.productId) === String(product.id);
                                            const alreadyTracked = trackedProductIds.has(String(product.id)) && !(trackDraft.id && selected);
                                            return (
                                                <button
                                                    key={product.id}
                                                    type="button"
                                                    className={`stock-product-option${selected ? ' is-selected' : ''}${alreadyTracked ? ' is-tracked' : ''}`}
                                                    onClick={() => selectCatalogProduct(product)}
                                                >
                                                    <ProductThumb src={product.image} name={product.name} />
                                                    <span className="stock-product-option-copy">
                                                        <strong>{labelText(product.name)}</strong>
                                                        <small>{labelText(product.category || '')}{product.barcode ? ` · ${product.barcode}` : ''}</small>
                                                    </span>
                                                    <span className={`saas-status-badge is-${alreadyTracked ? 'neutral' : selected ? 'active' : 'neutral'}`}>
                                                        {alreadyTracked ? tUI('Tracked — Restock') : selected ? tUI('Selected') : tUI('Select')}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                        {pickerProducts.length === 0 && (
                                            <p className="muted-copy stock-picker-empty">{tUI('No products match your search.')}</p>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="form-grid">
                                <label className="field-label field-full">
                                    {tUI('Product / Item Name')}
                                    <input
                                        className="text-field"
                                        value={trackDraft.name}
                                        onChange={e => setTrackDraft({ ...trackDraft, name: e.target.value })}
                                        placeholder={tUI('Select a product above or type a name')}
                                        required
                                    />
                                </label>
                                <label className="field-label">
                                    {tUI('Current Stock Quantity')}
                                    <input
                                        className="text-field"
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        value={trackDraft.quantity}
                                        onChange={e => setTrackDraft({ ...trackDraft, quantity: e.target.value })}
                                        required
                                    />
                                </label>
                                <label className="field-label">
                                    {tUI('Low Stock Alert Threshold')}
                                    <input
                                        className="text-field"
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        value={trackDraft.lowStockThreshold}
                                        onChange={e => setTrackDraft({ ...trackDraft, lowStockThreshold: e.target.value })}
                                        required
                                    />
                                </label>
                                <label className="field-label">
                                    {tUI('Unit')}
                                    <input
                                        className="text-field"
                                        value={trackDraft.unit}
                                        onChange={e => setTrackDraft({ ...trackDraft, unit: e.target.value })}
                                        placeholder="pcs / cup / bag / kg"
                                    />
                                </label>
                                <label className="field-label">
                                    {tUI('SKU / Barcode (optional)')}
                                    <input
                                        className="text-field"
                                        value={trackDraft.sku}
                                        onChange={e => setTrackDraft({ ...trackDraft, sku: e.target.value })}
                                    />
                                </label>
                                <label className="field-label field-full">
                                    {tUI('Note (optional)')}
                                    <input
                                        className="text-field"
                                        value={trackDraft.note}
                                        onChange={e => setTrackDraft({ ...trackDraft, note: e.target.value })}
                                        placeholder={tUI('e.g., Opening stock count')}
                                    />
                                </label>
                            </div>

                            <div className="modal-actions">
                                <button type="button" className="button button-outline" onClick={() => setTrackDraft(null)}>{tUI('Cancel')}</button>
                                <button type="submit" className="button button-primary" disabled={saving}>
                                    {saving ? tUI('Saving...') : (trackDraft.id ? tUI('Save Changes') : tUI('Start Tracking'))}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}

            {restockDraft && (
                <div
                    className="modal-backdrop saas-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onMouseDown={e => { if (e.target === e.currentTarget) setRestockDraft(null); }}
                >
                    <section className="modal-card saas-bot-modal">
                        <div className="modal-heading">
                            <div className="stock-item-cell">
                                <ProductThumb src={restockDraft.item.productImage} name={restockDraft.item.name} />
                                <div>
                                    <span className="eyebrow">{tUI('STEP 3 · RESTOCK & RESET ALERT')}</span>
                                    <h2>{labelText(restockDraft.item.name)}</h2>
                                </div>
                            </div>
                            <button type="button" className="icon-button" onClick={() => setRestockDraft(null)}>
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={submitRestock}>
                            <div className="stock-mode-switch" role="group">
                                <button
                                    type="button"
                                    className={`stock-mode-btn${restockDraft.mode === 'add' ? ' active' : ''}`}
                                    onClick={() => setRestockDraft(prev => ({ ...prev, mode: 'add', quantity: '' }))}
                                >
                                    {tUI('Add Incoming Stock (+)')}
                                </button>
                                <button
                                    type="button"
                                    className={`stock-mode-btn${restockDraft.mode === 'set' ? ' active' : ''}`}
                                    onClick={() => setRestockDraft(prev => ({ ...prev, mode: 'set', quantity: String(prev.item.quantity ?? 0) }))}
                                >
                                    {tUI('Set Exact Total (=)')}
                                </button>
                            </div>

                            <div className="form-grid">
                                <label className="field-label">
                                    {restockDraft.mode === 'add' ? tUI('Incoming Quantity to Add') : tUI('New Total Quantity')}
                                    <input
                                        className="text-field"
                                        type="number"
                                        step="0.01"
                                        min={restockDraft.mode === 'add' ? '0.01' : '0'}
                                        value={restockDraft.quantity}
                                        onChange={e => setRestockDraft({ ...restockDraft, quantity: e.target.value })}
                                        placeholder={restockDraft.mode === 'add' ? 'e.g. 20' : 'e.g. 35'}
                                        autoFocus
                                        required
                                    />
                                </label>
                                <label className="field-label">
                                    {tUI('Low Stock Alert Threshold')}
                                    <input
                                        className="text-field"
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        value={restockDraft.lowStockThreshold}
                                        onChange={e => setRestockDraft({ ...restockDraft, lowStockThreshold: e.target.value })}
                                        required
                                    />
                                </label>
                                <label className="field-label field-full">
                                    {tUI('Note (optional)')}
                                    <input
                                        className="text-field"
                                        value={restockDraft.note}
                                        onChange={e => setRestockDraft({ ...restockDraft, note: e.target.value })}
                                        placeholder={tUI('e.g., Supplier delivery #12')}
                                    />
                                </label>
                            </div>

                            {restockPreview && (
                                <div className={`stock-preview-box${restockPreview.willBeLow ? ' is-low' : ' is-healthy'}`}>
                                    <div className="stock-preview-numbers">
                                        <span>{tUI('Stock Balance')}:</span>
                                        <strong>
                                            {formatQty(restockPreview.current)} → {formatQty(restockPreview.nextQty)} {restockDraft.item.unit}
                                        </strong>
                                    </div>
                                    <small className="icon-text-inline">
                                        {restockPreview.willAutoReset ? (
                                            <><CheckCircle2 size={14} /> {tUI('Alert will auto-reset when saved!')}</>
                                        ) : restockPreview.willBeLow ? (
                                            <><AlertTriangle size={14} /> {tUI('Still at or below threshold — Low Stock Alert remains active.')}</>
                                        ) : (
                                            <><CheckCircle2 size={14} /> {tUI('Stock is healthy above alert threshold.')}</>
                                        )}
                                    </small>
                                </div>
                            )}

                            <div className="modal-actions">
                                <button type="button" className="button button-outline" onClick={() => setRestockDraft(null)}>{tUI('Cancel')}</button>
                                <button type="submit" className="button button-primary" disabled={saving}>
                                    <ArrowUpCircle size={15} /> {saving ? tUI('Saving...') : tUI('Update Stock')}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </section>
    );
}
