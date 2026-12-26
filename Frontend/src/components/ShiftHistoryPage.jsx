import React, { useEffect, useState } from 'react';
import { Banknote, ChevronDown, ChevronUp, CreditCard, DollarSign, FileText, Printer, ReceiptText, Search } from 'lucide-react';
import { api, setBilingualSearchParams } from '../services/api';
import Pagination from './Pagination';
import ShiftHistoryPrintModal from './ShiftHistoryPrintModal';
import DailySalesPrintModal from './DailySalesPrintModal';
import DateRangeFilter, { formatDateRangeLabel } from './DateRangeFilter';
import { cafeDate } from '../utils/cafeDate';

function today() {
    return cafeDate();
}

const EMPTY_SUMMARY = {
    shiftCount: 0,
    orderCount: 0,
    itemsSold: 0,
    salesTotal: 0,
    cashSales: 0,
    qrSales: 0,
    cardSales: 0,
    cardQrSales: 0
};

export default function ShiftHistoryPage({ app }) {
    const { tUI, money, bilingualSearchTerms } = app;
    const [startDate, setStartDate] = useState(today);
    const [endDate, setEndDate] = useState(today);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [data, setData] = useState({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0, summary: EMPTY_SUMMARY });
    const [loading, setLoading] = useState(true);
    const [expanded, setExpanded] = useState(null);
    const [printShift, setPrintShift] = useState(null);
    const [invoicePages, setInvoicePages] = useState({});
    const [error, setError] = useState('');
    const [dailyPage, setDailyPage] = useState(1);
    const [dailyLoading, setDailyLoading] = useState(true);
    const [dailyReport, setDailyReport] = useState({ date: today(), startDate: today(), endDate: today(), invoiceCount: 0, salesTotal: 0, productSalesTotal: 0, products: [], orders: { data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 } });
    const [dailyPrintMode, setDailyPrintMode] = useState(null);

    const isRange = startDate !== endDate;
    const rangeLabel = formatDateRangeLabel(startDate, endDate);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        const params = new URLSearchParams({ startDate, endDate, page: String(page) });
        setBilingualSearchParams(params, search, bilingualSearchTerms);
        api.get(`/shifts?${params}`).then(result => {
            if (active) setData(result);
        }).catch(error => {
            if (active) setError(error.message);
            if (active) setData({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0, summary: EMPTY_SUMMARY });
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [startDate, endDate, search, page, bilingualSearchTerms]);

    useEffect(() => {
        let active = true;
        setDailyLoading(true);
        const params = new URLSearchParams({ startDate, endDate, page: String(dailyPage) });
        api.get(`/shifts/daily-sales?${params}`).then(result => {
            if (active) setDailyReport(result);
        }).catch(error => {
            if (active) setError(error.message);
        }).finally(() => {
            if (active) setDailyLoading(false);
        });
        return () => { active = false; };
    }, [startDate, endDate, dailyPage]);

    const handleRangeChange = (nextStart, nextEnd) => {
        setStartDate(nextStart);
        setEndDate(nextEnd);
        setPage(1);
        setDailyPage(1);
        setExpanded(null);
    };

    const summary = data.summary || {
        shiftCount: data.total || 0,
        orderCount: data.data.reduce((sum, shift) => sum + (shift.orders?.length || 0), 0),
        itemsSold: data.data.reduce((sum, shift) => sum + (shift.orders || []).reduce((count, order) => count + (order.items || []).reduce((units, item) => units + item.quantity, 0), 0), 0),
        salesTotal: data.data.reduce((sum, shift) => sum + Number(shift.salesTotal || 0), 0),
        cashSales: data.data.reduce((sum, shift) => sum + (shift.orders || []).filter(o => o.paymentMethod === 'Cash').reduce((s, o) => s + Number(o.total || 0), 0), 0),
        cardQrSales: data.data.reduce((sum, shift) => sum + (shift.orders || []).filter(o => o.paymentMethod === 'Card' || o.paymentMethod === 'QR payment').reduce((s, o) => s + Number(o.total || 0), 0), 0)
    };

    const formatShiftTime = value => {
        const dt = new Date(value);
        return isRange ? dt.toLocaleString() : dt.toLocaleTimeString();
    };

    return <section>
        <div className="page-heading page-heading-row shift-history-heading-row">
            <div className="shift-history-filters">
                <DateRangeFilter
                    startDate={startDate}
                    endDate={endDate}
                    onChange={handleRangeChange}
                    tUI={tUI}
                    idPrefix="shift-range"
                />
                <div className="search-wrap"><Search className="search-icon" size={18} strokeWidth={1.85} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={tUI('Search...')} /></div>
            </div>
        </div>

        <div className="metric-grid shift-history-metrics">
            <article className="metric-card">
                <span className="metric-icon metric-peach"><DollarSign size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('GROSS SALES')}</span>
                <strong>{money(summary.salesTotal)}</strong>
                <small>{summary.shiftCount} {tUI('shifts')}</small>
            </article>
            <article className="metric-card">
                <span className="metric-icon metric-green"><ReceiptText size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('ORDERS')}</span>
                <strong>{summary.orderCount}</strong>
                <small>{summary.itemsSold} {tUI('items sold')}</small>
            </article>
            <article className="metric-card">
                <span className="metric-icon metric-blue"><Banknote size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('CASH SALES')}</span>
                <strong>{money(summary.cashSales)}</strong>
            </article>
            <article className="metric-card">
                <span className="metric-icon metric-lilac"><CreditCard size={19} strokeWidth={1.85} /></span>
                <span className="metric-label">{tUI('CARD & QR')}</span>
                <strong>{money(summary.cardQrSales)}</strong>
            </article>
        </div>

        <div className="daily-sales-actions no-print"><div><strong>{tUI(isRange ? 'Sales summary' : 'Daily sales')} · {rangeLabel}</strong><span>{dailyReport.invoiceCount} {tUI('invoices')} · {money(dailyReport.salesTotal)}</span></div><button type="button" className="button button-utility" disabled={dailyLoading || dailyReport.invoiceCount === 0} onClick={() => setDailyPrintMode('invoices')}><Printer size={18} strokeWidth={1.85} />{tUI('Invoices')}</button><button type="button" className="button button-primary" disabled={dailyLoading} onClick={() => setDailyPrintMode('summary')}><FileText size={18} strokeWidth={1.85} />{tUI('Summary')}</button></div>
        {error && <div className="notice notice-warm" role="alert">{error}</div>}
        <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr>{['OPENED BY', 'OPEN TIME', 'CLOSE TIME', 'ORDERS', 'ITEMS SOLD', 'TOTAL SALES', 'DETAILS'].map(label => <th key={label}>{tUI(label)}</th>)}</tr></thead><tbody>
            {data.data.map(shift => {
                const invoicePage = invoicePages[shift.id] || 1;
                const invoicePageCount = Math.ceil(shift.orders.length / 5);
                const visibleOrders = shift.orders.slice((invoicePage - 1) * 5, invoicePage * 5);

                return <React.Fragment key={shift.id}>
                    <tr><td>{shift.openedBy || tUI('Unknown cashier')}</td><td>{formatShiftTime(shift.openedAt)}</td><td>{shift.closedAt ? formatShiftTime(shift.closedAt) : <span className="soft-tag">{tUI('Open')}</span>}</td><td>{shift.orders.length}</td><td>{shift.orders.reduce((count, order) => count + order.items.reduce((units, item) => units + item.quantity, 0), 0)}</td><td className="table-price">{money(shift.salesTotal)}</td><td><button className="text-button" onClick={() => setExpanded(expanded === shift.id ? null : shift.id)}>{expanded === shift.id ? <ChevronUp size={16} strokeWidth={1.85} /> : <ChevronDown size={16} strokeWidth={1.85} />}{tUI(expanded === shift.id ? 'Hide' : 'View')}</button></td></tr>
                    {expanded === shift.id && <tr className="shift-detail-row"><td colSpan="7"><div className="shift-detail-panel">
                        <div className="shift-detail-heading"><div><strong>{tUI('Sales in this shift')} · {shift.openedBy || tUI('Unknown cashier')}</strong><span>{shift.orders.length} {tUI('invoices')} · {money(shift.salesTotal)}</span></div><button type="button" className="button button-utility button-small no-print" disabled={!shift.orders.length} onClick={() => setPrintShift(shift)}><Printer size={16} strokeWidth={1.85} />{tUI('Print')}</button></div>
                        {!shift.orders.length && <p className="shift-detail-empty">{tUI('No sales were recorded in this shift.')}</p>}
                        {visibleOrders.map(order => <article className="shift-sale" key={order.id}>
                            <div className="shift-sale-heading"><div><strong>{order.invoice}</strong><span>{new Date(order.createdAt).toLocaleTimeString()} · {order.cashierName || tUI('Unknown cashier')}</span></div><strong>{money(order.total)}</strong></div>
                            <div className="shift-sale-items">{order.items.map((item, index) => <div className="shift-sale-item" key={item.orderItemId || `${item.id}-${index}`}><span>{item.quantity} × {item.name}</span><span>{money(item.price)} × {item.quantity} = <strong>{money(item.price * item.quantity)}</strong></span></div>)}</div>
                            <div className="shift-sale-footer">{tUI('Payment')}: {tUI(order.paymentMethod)} · {tUI('Tax')}: {money(order.tax)}</div>
                        </article>)}
                        {shift.orders.length > 5 && <Pagination page={invoicePage} lastPage={invoicePageCount} total={shift.orders.length} from={(invoicePage - 1) * 5 + 1} to={Math.min(invoicePage * 5, shift.orders.length)} onPageChange={nextPage => setInvoicePages(previous => ({ ...previous, [shift.id]: nextPage }))} tUI={tUI} />}
                    </div></td></tr>}
                </React.Fragment>;
            })}
            {loading && <tr><td colSpan="7">{tUI('Loading')}</td></tr>}
        </tbody></table></div>{!loading && !data.data.length && <div className="empty-table">{tUI(isRange ? 'No shifts found for this period.' : 'No shifts found for this date.')}</div>}</div>
        <Pagination page={data.current_page} lastPage={data.last_page} total={data.total} from={data.from} to={data.to} onPageChange={setPage} tUI={tUI} />
        {printShift && <ShiftHistoryPrintModal shift={printShift} orders={printShift.orders.slice(((invoicePages[printShift.id] || 1) - 1) * 5, (invoicePages[printShift.id] || 1) * 5)} page={invoicePages[printShift.id] || 1} pageCount={Math.ceil(printShift.orders.length / 5)} app={app} onClose={() => setPrintShift(null)} />}
        {dailyPrintMode && <DailySalesPrintModal mode={dailyPrintMode} report={dailyReport} loading={dailyLoading} app={app} onPageChange={setDailyPage} onClose={() => setDailyPrintMode(null)} />}
    </section>;
}
