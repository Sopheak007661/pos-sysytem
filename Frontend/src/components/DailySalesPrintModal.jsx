import React from 'react';
import Pagination from './Pagination';

export default function DailySalesPrintModal({ mode, report, loading, app, onPageChange, onClose }) {
    const { tUI, money, language } = app;
    const locale = language === 'km' ? 'km-KH' : 'en-US';
    const orders = report.orders?.data || [];
    const pageTotal = orders.reduce((sum, order) => sum + Number(order.total), 0);
    const invoicePage = report.orders?.current_page || 1;
    const invoicePages = report.orders?.last_page || 1;

    return <div className="modal-backdrop shift-print-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="shift-print-card daily-print-card" role="dialog" aria-modal="true" aria-labelledby="daily-print-title">
            <div className="record-print-heading"><div><span className="eyebrow">{tUI(report.startDate && report.endDate && report.startDate !== report.endDate ? 'SALES SUMMARY' : 'DAILY SALES')}</span><h2 id="daily-print-title">{tUI(mode === 'invoices' ? 'Daily invoices' : 'Daily product sales')}</h2><p>{tUI('Date')}: {report.date}</p>
                {mode === 'invoices'
                    ? <p>{report.invoiceCount} {tUI('invoices')} · {tUI('Page total')}: {money(pageTotal)} · {tUI('Page')} {invoicePage} {tUI('of')} {invoicePages}</p>
                    : <p>{report.invoiceCount} {tUI('invoices')} · {tUI('Total sales')}: {money(report.salesTotal)}</p>}
            </div><button className="icon-button no-print" onClick={onClose} aria-label={tUI('Close')}>×</button></div>

            {mode === 'invoices' ? <>
                {orders.map(order => <article className="shift-print-sale" key={order.id}>
                    <div className="shift-print-sale-heading"><div><strong>{order.invoice}</strong><span>{new Date(order.createdAt).toLocaleString(locale)} · {tUI('Cashier')}: {order.cashierName || tUI('Unknown cashier')}</span></div><strong>{money(order.total)}</strong></div>
                    <div className="shift-print-items">{order.items.map((item, index) => <div key={item.orderItemId || `${item.id}-${index}`}><span>{item.quantity} × {item.name}</span><strong>{money(item.price * item.quantity)}</strong><small>{money(item.price)} × {item.quantity}</small></div>)}</div>
                    <div className="shift-print-totals"><span>{tUI('Payment')}: {tUI(order.paymentMethod)}</span><span>{tUI('Tax')}: {money(order.tax)}</span><strong>{tUI('Invoice total')}: {money(order.total)}</strong></div>
                </article>)}
                {!orders.length && !loading && <p className="empty-table">{tUI('No invoices found for this period.')}</p>}
                <div className="no-print"><Pagination page={invoicePage} lastPage={invoicePages} total={report.orders?.total || 0} from={report.orders?.from || 0} to={report.orders?.to || 0} onPageChange={onPageChange} tUI={tUI} /></div>
            </> : <>
                <div className="daily-product-summary"><table><thead><tr><th>{tUI('PRODUCT')}</th><th>{tUI('QUANTITY SOLD')}</th><th>{tUI('TOTAL SALES')}</th></tr></thead><tbody>
                    {report.products.map(product => <tr key={product.productId || product.productName}><td>{product.productName}</td><td>{product.quantity}</td><td>{money(product.salesTotal)}</td></tr>)}
                    {!report.products.length && <tr><td colSpan="3">{tUI('No product sales found for this period.')}</td></tr>}
                </tbody><tfoot><tr><th colSpan="2">{tUI('Product sales total')}</th><th>{money(report.productSalesTotal)}</th></tr></tfoot></table><p className="daily-collected-total">{tUI('Total collected including tax')}: <strong>{money(report.salesTotal)}</strong></p></div>
            </>}
            <div className="modal-actions no-print"><button className="button button-outline" onClick={onClose}>{tUI('Close')}</button><button className="button button-primary" disabled={loading || (mode === 'invoices' && !orders.length)} onClick={() => window.print()}>{tUI(mode === 'invoices' ? 'Print this invoice page' : 'Print daily summary')}</button></div>
        </section>
    </div>;
}
