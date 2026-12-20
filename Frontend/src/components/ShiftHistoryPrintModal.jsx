import React from 'react';

export default function ShiftHistoryPrintModal({ shift, orders, page, pageCount, app, onClose }) {
    const { tUI, money, language } = app;
    const locale = language === 'km' ? 'km-KH' : 'en-US';

    return <div className="modal-backdrop shift-print-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="shift-print-card" role="dialog" aria-modal="true" aria-labelledby="shift-print-title">
            <div className="record-print-heading"><div><span className="eyebrow">{tUI('SHIFT SALES')}</span><h2 id="shift-print-title">{shift.openedBy || tUI('Unknown cashier')} · {tUI('Shift sales')}</h2><p>{tUI('Opened')}: {new Date(shift.openedAt).toLocaleString(locale)} · {tUI('Closed')}: {shift.closedAt ? new Date(shift.closedAt).toLocaleString(locale) : tUI('Still open')}</p><p>{shift.orders.length} {tUI('invoices in shift')} · {tUI('Shift total')}: {money(shift.salesTotal)} · {tUI('Print page')} {page} {tUI('of')} {pageCount}</p></div><button className="icon-button no-print" onClick={onClose} aria-label={tUI('Close')}>×</button></div>
            {orders.map(order => <article className="shift-print-sale" key={order.id}>
                <div className="shift-print-sale-heading"><div><strong>{order.invoice}</strong><span>{new Date(order.createdAt).toLocaleString(locale)} · {tUI('Cashier')}: {order.cashierName || tUI('Unknown cashier')}</span></div><strong>{money(order.total)}</strong></div>
                <div className="shift-print-items">{order.items.map((item, index) => <div key={item.orderItemId || `${item.id}-${index}`}><span>{item.quantity} × {item.name}</span><strong>{money(item.price * item.quantity)}</strong><small>{money(item.price)} × {item.quantity}</small></div>)}</div>
                <div className="shift-print-totals"><span>{tUI('Payment')}: {tUI(order.paymentMethod)}</span><span>{tUI('Tax')}: {money(order.tax)}</span><strong>{tUI('Invoice total')}: {money(order.total)}</strong></div>
            </article>)}
            <div className="modal-actions no-print"><button className="button button-outline" onClick={onClose}>{tUI('Close')}</button><button className="button button-primary" onClick={() => window.print()}>{tUI('Print these invoices')}</button></div>
        </section>
    </div>;
}
