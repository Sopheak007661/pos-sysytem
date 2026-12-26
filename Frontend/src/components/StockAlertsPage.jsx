import React, { useEffect, useState } from 'react';
import { AlertTriangle, Crown, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../services/api';

export default function StockAlertsPage({ app }) {
    const { activeShop, currentUser, onUpgradeClick, notify, tUI } = app;
    const isPro = activeShop?.plan === 'pro' || currentUser?.role === 'super_admin';

    const [items, setItems] = useState([]);
    const [summary, setSummary] = useState({ totalItems: 0, lowStockCount: 0 });
    const [loading, setLoading] = useState(false);
    const [draft, setDraft] = useState(null);

    async function loadItems() {
        if (!isPro) return;
        setLoading(true);
        try {
            const res = await api.get('/stock-items');
            setItems(res?.data || []);
            setSummary(res?.summary || { totalItems: 0, lowStockCount: 0 });
        } catch (error) {
            if (error.code !== 'PLAN_UPGRADE_REQUIRED') {
                notify(error.message || 'Unable to load stock items.');
            }
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadItems();
    }, [isPro]);

    async function saveItem(event) {
        event.preventDefault();
        try {
            const payload = {
                name: draft.name.trim(),
                sku: draft.sku.trim() || null,
                unit: draft.unit.trim() || 'pcs',
                quantity: Number(draft.quantity || 0),
                reorderLevel: Number(draft.reorderLevel || 0)
            };
            if (draft.id) {
                await api.put(`/stock-items/${draft.id}`, payload);
                notify(tUI('Stock item updated.'));
            } else {
                await api.post('/stock-items', payload);
                notify(tUI('Stock item added.'));
            }
            setDraft(null);
            await loadItems();
        } catch (error) {
            notify(error.message || 'Could not save stock item.');
        }
    }

    async function deleteItem(item) {
        if (!window.confirm(`Delete "${item.name}"?`)) return;
        try {
            await api.delete(`/stock-items/${item.id}`);
            notify(tUI('Stock item deleted.'));
            await loadItems();
        } catch (error) {
            notify(error.message || 'Could not delete stock item.');
        }
    }

    if (!isPro) {
        return (
            <section className="saas-upgrade-gate">
                <span className="upgrade-crown-badge"><Crown size={28} /></span>
                <h1>{tUI('Stock Alerts (Pro Plan)')}</h1>
                <p>{tUI('Track ingredient quantities and get instant low-stock warnings before running out during rush hours.')}</p>
                <button
                    type="button"
                    className="button button-primary"
                    onClick={() => onUpgradeClick?.({ message: 'Stock alerts and inventory tracking require the Pro plan.' })}
                >
                    <Crown size={16} /> {tUI('Upgrade to Pro')}
                </button>
            </section>
        );
    }

    return (
        <section>
            <div className="page-heading page-heading-row">
                <div>
                    <span className="eyebrow">{tUI('PRO INVENTORY')}</span>
                    <h1>{tUI('Stock Alerts')}</h1>
                    <p>{tUI('Monitor ingredient stock levels and highlight items at or below reorder threshold.')}</p>
                </div>
                <button
                    type="button"
                    className="button button-primary"
                    onClick={() => setDraft({ name: '', sku: '', unit: 'pcs', quantity: 0, reorderLevel: 5 })}
                >
                    <Plus size={16} /> {tUI('Add Stock Item')}
                </button>
            </div>

            <div className="metric-grid saas-stock-kpis">
                <article className="metric-card">
                    <span className="metric-label">{tUI('TRACKED ITEMS')}</span>
                    <strong>{summary.totalItems}</strong>
                </article>
                <article className="metric-card">
                    <span className="metric-label">{tUI('LOW STOCK ALERTS')}</span>
                    <strong>{summary.lowStockCount}</strong>
                    <small>{summary.lowStockCount > 0 ? tUI('Reorder needed soon') : tUI('All stock healthy')}</small>
                </article>
            </div>

            <div className="table-card">
                <div className="table-scroll">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>{tUI('ITEM')}</th>
                                <th>{tUI('SKU')}</th>
                                <th>{tUI('QUANTITY')}</th>
                                <th>{tUI('REORDER AT')}</th>
                                <th>{tUI('STATUS')}</th>
                                <th>{tUI('ACTIONS')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map(item => (
                                <tr key={item.id}>
                                    <td><strong>{item.name}</strong></td>
                                    <td>{item.sku || '—'}</td>
                                    <td>{item.quantity} {item.unit}</td>
                                    <td>{item.reorderLevel} {item.unit}</td>
                                    <td>
                                        <span className={`saas-status-badge is-${item.isLowStock ? 'suspended' : 'active'}`}>
                                            {item.isLowStock ? (
                                                <><AlertTriangle size={12} /> {tUI('Low Stock')}</>
                                            ) : (
                                                tUI('Healthy')
                                            )}
                                        </span>
                                    </td>
                                    <td>
                                        <div className="row-actions">
                                            <button type="button" className="icon-button" onClick={() => setDraft({ ...item, sku: item.sku || '' })}>
                                                <Pencil size={15} />
                                            </button>
                                            <button type="button" className="icon-button danger-icon" onClick={() => deleteItem(item)}>
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {!loading && items.length === 0 && (
                    <div className="empty-table">{tUI('No stock items tracked yet.')}</div>
                )}
            </div>

            {draft && (
                <div className="modal-backdrop saas-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDraft(null); }}>
                    <section className="modal-card">
                        <div className="modal-heading">
                            <h2>{draft.id ? tUI('Edit Stock Item') : tUI('Add Stock Item')}</h2>
                            <button type="button" className="icon-button" onClick={() => setDraft(null)}><X size={18} /></button>
                        </div>
                        <form onSubmit={saveItem}>
                            <label className="field-label">
                                {tUI('Item Name')}
                                <input className="text-field" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} required />
                            </label>
                            <div className="form-grid">
                                <label className="field-label">
                                    {tUI('SKU (optional)')}
                                    <input className="text-field" value={draft.sku} onChange={e => setDraft({ ...draft, sku: e.target.value })} />
                                </label>
                                <label className="field-label">
                                    {tUI('Unit')}
                                    <input className="text-field" value={draft.unit} onChange={e => setDraft({ ...draft, unit: e.target.value })} placeholder="kg / bag / pcs" />
                                </label>
                                <label className="field-label">
                                    {tUI('Current Quantity')}
                                    <input className="text-field" type="number" step="0.01" min={0} value={draft.quantity} onChange={e => setDraft({ ...draft, quantity: e.target.value })} required />
                                </label>
                                <label className="field-label">
                                    {tUI('Reorder Alert Level')}
                                    <input className="text-field" type="number" step="0.01" min={0} value={draft.reorderLevel} onChange={e => setDraft({ ...draft, reorderLevel: e.target.value })} required />
                                </label>
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="button button-outline" onClick={() => setDraft(null)}>{tUI('Cancel')}</button>
                                <button type="submit" className="button button-primary">{tUI('Save')}</button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </section>
    );
}
