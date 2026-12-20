import React, { useEffect, useState } from 'react';
import { api, setBilingualSearchParams } from '../services/api';
import Pagination from './Pagination';
import ShiftHistoryPrintModal from './ShiftHistoryPrintModal';
import DailySalesPrintModal from './DailySalesPrintModal';
import { cafeDate } from '../utils/cafeDate';

function today() {
    return cafeDate();
}

export default function ShiftHistoryPage({ app }) {
    const { tUI, money, bilingualSearchTerms } = app;
    const [date, setDate] = useState(today);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [data, setData] = useState({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 });
    const [loading, setLoading] = useState(true);
    const [expanded, setExpanded] = useState(null);
    const [printShift, setPrintShift] = useState(null);
    const [invoicePages, setInvoicePages] = useState({});
    const [error, setError] = useState('');
    const [dailyPage, setDailyPage] = useState(1);
    const [dailyLoading, setDailyLoading] = useState(true);
    const [dailyReport, setDailyReport] = useState({ date: today(), invoiceCount: 0, salesTotal: 0, productSalesTotal: 0, products: [], orders: { data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 } });
    const [dailyPrintMode, setDailyPrintMode] = useState(null);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        const params = new URLSearchParams({ date, page: String(page) });
        setBilingualSearchParams(params, search, bilingualSearchTerms);
        api.get(`/shifts?${params}`).then(result => {
            if (active) setData(result);
        }).catch(error => {
            if (active) setError(error.message);
            if (active) setData({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 });
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [date, search, page, bilingualSearchTerms]);

    useEffect(() => {
        let active = true;
        setDailyLoading(true);
        const params = new URLSearchParams({ date, page: String(dailyPage) });
        api.get(`/shifts/daily-sales?${params}`).then(result => {
            if (active) setDailyReport(result);
        }).catch(error => {
            if (active) setError(error.message);
        }).finally(() => {
            if (active) setDailyLoading(false);
        });
        return () => { active = false; };
    }, [date, dailyPage]);

    return <section>
        <div className="page-heading page-heading-row">
            <div><span className="eyebrow">{tUI('CASHIER ACCOUNTABILITY')}</span><h1>{tUI('Shift history.')}</h1><p>{tUI('Review each opening, closing, cashier, and sale for the day.')}</p></div>
            <div className="shift-history-filters">
                <label className="date-filter">{tUI('SHIFT DATE')}<input type="date" value={date} onChange={event => { setDate(event.target.value); setPage(1); setDailyPage(1); setExpanded(null); }} /></label>
                <div className="search-wrap"><span className="search-icon">⌕</span><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={tUI('Cashier or invoice...')} /></div>
            </div>
        </div>

        <div className="daily-sales-actions no-print"><div><strong>{tUI('Daily sales')} · {dailyReport.date}</strong><span>{dailyReport.invoiceCount} {tUI('invoices for the day')} · {money(dailyReport.salesTotal)}</span></div><button type="button" className="button button-outline" disabled={dailyLoading || dailyReport.invoiceCount === 0} onClick={() => setDailyPrintMode('invoices')}>{tUI('Print daily invoices')}</button><button type="button" className="button button-primary" disabled={dailyLoading} onClick={() => setDailyPrintMode('summary')}>{tUI('Print product summary')}</button></div>
        {error && <div className="notice notice-warm" role="alert">{error}</div>}
        <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr>{['OPENED BY', 'OPEN TIME', 'CLOSE TIME', 'ORDERS', 'ITEMS SOLD', 'TOTAL SALES', 'DETAILS'].map(label => <th key={label}>{tUI(label)}</th>)}</tr></thead><tbody>
            {data.data.map(shift => {
                const invoicePage = invoicePages[shift.id] || 1;
                const invoicePageCount = Math.ceil(shift.orders.length / 5);
                const visibleOrders = shift.orders.slice((invoicePage - 1) * 5, invoicePage * 5);

                return <React.Fragment key={shift.id}>
                    <tr><td>{shift.openedBy || tUI('Unknown cashier')}</td><td>{new Date(shift.openedAt).toLocaleTimeString()}</td><td>{shift.closedAt ? new Date(shift.closedAt).toLocaleTimeString() : <span className="soft-tag">{tUI('Open')}</span>}</td><td>{shift.orders.length}</td><td>{shift.orders.reduce((count, order) => count + order.items.reduce((units, item) => units + item.quantity, 0), 0)}</td><td className="table-price">{money(shift.salesTotal)}</td><td><button className="text-button" onClick={() => setExpanded(expanded === shift.id ? null : shift.id)}>{tUI(expanded === shift.id ? 'Hide sales' : 'View sales')}</button></td></tr>
                    {expanded === shift.id && <tr className="shift-detail-row"><td colSpan="7"><div className="shift-detail-panel">
                        <div className="shift-detail-heading"><div><strong>{tUI('Sales in this shift')} · {shift.openedBy || tUI('Unknown cashier')}</strong><span>{shift.orders.length} {tUI('invoices in shift')} · {tUI('Shift total')}: {money(shift.salesTotal)}</span></div><button type="button" className="button button-outline button-small no-print" disabled={!shift.orders.length} onClick={() => setPrintShift(shift)}>{tUI('Print invoices')}</button></div>
                        {!shift.orders.length && <p className="shift-detail-empty">{tUI('No sales were recorded in this shift.')}</p>}
                        {visibleOrders.map(order => <article className="shift-sale" key={order.id}>
                            <div className="shift-sale-heading"><div><strong>{order.invoice}</strong><span>{new Date(order.createdAt).toLocaleTimeString()} · {tUI('Cashier')}: {order.cashierName || tUI('Unknown cashier')}</span></div><strong>{money(order.total)}</strong></div>
                            <div className="shift-sale-items">{order.items.map((item, index) => <div className="shift-sale-item" key={item.orderItemId || `${item.id}-${index}`}><span>{item.quantity} × {item.name}</span><span>{money(item.price)} × {item.quantity} = <strong>{money(item.price * item.quantity)}</strong></span></div>)}</div>
                            <div className="shift-sale-footer">{tUI('Payment')}: {tUI(order.paymentMethod)} · {tUI('Tax')}: {money(order.tax)}</div>
                        </article>)}
                        {shift.orders.length > 5 && <Pagination page={invoicePage} lastPage={invoicePageCount} total={shift.orders.length} from={(invoicePage - 1) * 5 + 1} to={Math.min(invoicePage * 5, shift.orders.length)} onPageChange={nextPage => setInvoicePages(previous => ({ ...previous, [shift.id]: nextPage }))} tUI={tUI} />}
                    </div></td></tr>}
                </React.Fragment>;
            })}
            {loading && <tr><td colSpan="7">{tUI('Loading')}</td></tr>}
        </tbody></table></div>{!loading && !data.data.length && <div className="empty-table">{tUI('No shifts found for this date.')}</div>}</div>
        <Pagination page={data.current_page} lastPage={data.last_page} total={data.total} from={data.from} to={data.to} onPageChange={setPage} tUI={tUI} />
        {printShift && <ShiftHistoryPrintModal shift={printShift} orders={printShift.orders.slice(((invoicePages[printShift.id] || 1) - 1) * 5, (invoicePages[printShift.id] || 1) * 5)} page={invoicePages[printShift.id] || 1} pageCount={Math.ceil(printShift.orders.length / 5)} app={app} onClose={() => setPrintShift(null)} />}
        {dailyPrintMode && <DailySalesPrintModal mode={dailyPrintMode} report={dailyReport} loading={dailyLoading} app={app} onPageChange={setDailyPage} onClose={() => setDailyPrintMode(null)} />}
    </section>;
}
