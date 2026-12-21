import React, { useState } from 'react';
import { Plus, Save, Trash2, X } from 'lucide-react';
import { api } from '../services/api';

export default function OrderEditModal({ order, products, tUI, money, notify, onSaved, onClose, taxRate }) {
    const [customerName, setCustomerName] = useState(order.customerName || '');
    const [customerPhone, setCustomerPhone] = useState(order.customerPhone || '');
    const [paymentMethod, setPaymentMethod] = useState(order.paymentMethod);
    const [items, setItems] = useState(() => order.items.map((item, index) => ({
        rowKey: String(item.orderItemId ?? `${order.id}-${index}`),
        orderItemId: item.orderItemId ?? null,
        productId: item.productId ?? null,
        name: item.name,
        price: Number(item.currentPrice ?? item.price),
        quantity: Number(item.quantity)
    })));
    const [saving, setSaving] = useState(false);

    const subtotal = items.reduce((sum, item) => {
        const selectedProduct = products.find(product => product.id === item.productId);
        return sum + Number(selectedProduct?.salePrice ?? selectedProduct?.price ?? item.price) * Number(item.quantity || 0);
    }, 0);
    const loyaltyDiscount = Math.min(subtotal, Number(order.loyaltyDiscount || 0));
    const taxable = Math.max(0, subtotal - loyaltyDiscount);
    const tax = Math.round(taxable * taxRate) / 100;
    const total = Math.round((taxable + tax) * 100) / 100;

    function updateItem(rowKey, update) {
        setItems(previous => previous.map(item => item.rowKey === rowKey ? { ...item, ...update } : item));
    }

    function selectProduct(item, value) {
        if (value.startsWith('historical:')) {
            updateItem(item.rowKey, { productId: null });
            return;
        }

        const product = products.find(candidate => candidate.id === value);
        updateItem(item.rowKey, product
            ? { productId: product.id, name: product.name, price: Number(product.salePrice ?? product.price) }
            : { productId: null });
    }

    function addItem() {
        setItems(previous => [...previous, {
            rowKey: `new-${Date.now()}-${Math.random()}`,
            orderItemId: null,
            productId: null,
            name: '',
            price: 0,
            quantity: 1
        }]);
    }

    async function saveOrder(event) {
        event.preventDefault();
        if (items.some(item => !item.productId && !item.orderItemId)) {
            notify(tUI('Select a product for each new order item.'));
            return;
        }
        if (order.orderType === 'online' && !customerName.trim()) {
            notify(tUI('Online orders require a customer name.'));
            return;
        }

        setSaving(true);
        try {
            await api.put(`/orders/${encodeURIComponent(order.id)}`, {
                customerName,
                customerPhone,
                paymentMethod,
                items: items.map(item => ({
                    productId: item.productId,
                    existingItemId: item.orderItemId,
                    quantity: Number(item.quantity)
                }))
            });
            onSaved();
            notify(tUI('Order updated.'));
        } catch (error) {
            notify(error.message);
        } finally {
            setSaving(false);
        }
    }

    return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="modal-card order-edit-modal" role="dialog" aria-modal="true" aria-labelledby="order-edit-title">
            <div className="modal-heading">
                <div><span className="eyebrow">{order.invoice}</span><h2 id="order-edit-title">{tUI('Edit order')}</h2></div>
                <button className="icon-button" type="button" onClick={onClose} aria-label={tUI('Close')}><X size={18} strokeWidth={1.85} /></button>
            </div>
            <form onSubmit={saveOrder}>
                <div className="form-grid">
                    <label className="field-label">{tUI('Customer name')}
                        <input className="text-field" value={customerName} onChange={event => setCustomerName(event.target.value)} maxLength="120" required={order.orderType === 'online'} />
                    </label>
                    <label className="field-label">{tUI('Phone or contact')}
                        <input className="text-field" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} maxLength="80" />
                    </label>
                    <label className="field-label field-full">{tUI('Payment method')}
                        <select className="text-field" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>
                            {['Cash', 'Card', 'QR payment', 'Pay at cafe'].map(method => <option key={method} value={method}>{tUI(method)}</option>)}
                        </select>
                    </label>
                </div>
                <div className="order-edit-items-heading">
                    <strong>{tUI('Order items')}</strong>
                    <button className="text-button" type="button" onClick={addItem}><Plus size={16} strokeWidth={2} />{tUI('Add')}</button>
                </div>
                <div className="order-edit-items">
                    {items.map(item => {
                        const selectedProduct = products.find(product => product.id === item.productId);
                        const historicalValue = `historical:${item.orderItemId}`;
                        const selectValue = item.productId || (item.orderItemId ? historicalValue : '');

                        return <div className="order-edit-row" key={item.rowKey}>
                            <label className="field-label">{tUI('Product')}
                                <select className="text-field" value={selectValue} onChange={event => selectProduct(item, event.target.value)} required={!item.orderItemId}>
                                    {!item.orderItemId && <option value="">{tUI('Select a product')}</option>}
                                    {item.productId && !selectedProduct && <option value={item.productId}>{item.name} ({tUI('Currently unavailable')})</option>}
                                    {!item.productId && item.orderItemId && <option value={historicalValue}>{item.name} ({tUI('Historical item')})</option>}
                                    {products.map(product => <option value={product.id} key={product.id}>{product.name} · {money(product.salePrice ?? product.price)}</option>)}
                                </select>
                            </label>
                            <label className="field-label">{tUI('Quantity')}
                                <input className="text-field" type="number" min="1" max="1000" step="1" value={item.quantity} onChange={event => updateItem(item.rowKey, { quantity: event.target.value })} required />
                            </label>
                            <button className="icon-button danger-icon order-edit-remove" type="button" onClick={() => setItems(previous => previous.filter(line => line.rowKey !== item.rowKey))} disabled={items.length === 1} aria-label={`${tUI('Remove item')} ${item.name}`}><Trash2 size={16} strokeWidth={1.85} /></button>
                        </div>;
                    })}
                    {!items.length && <p className="muted-copy">{tUI('Add at least one product to this order.')}</p>}
                </div>
                <div className="order-edit-total"><span>{tUI('Subtotal')} {tUI('(prices updated from menu)')}</span><strong>{money(subtotal)}</strong></div>
                <div className="order-edit-total"><span>{tUI('Tax')} ({taxRate}%)</span><strong>{money(tax)}</strong></div>
                <div className="order-edit-total order-edit-grand-total"><span>{tUI('Total')}</span><strong>{money(total)}</strong></div>
                <div className="modal-actions">
                    <button type="button" className="button button-outline" onClick={onClose}>{tUI('Cancel')}</button>
                    <button className="button button-primary" disabled={saving}><Save size={18} strokeWidth={1.85} />{tUI(saving ? 'Saving...' : 'Save')}</button>
                </div>
            </form>
        </section>
    </div>;
}
