import React, { useEffect, useState } from 'react';
import { api, setBilingualSearchParams } from '../services/api';
import { DeleteIcon, EditIcon } from './common';
import Pagination from './Pagination';
import { SalesChart, SalesMetrics } from './SalesAnalytics';
import TablePageActions from './TablePageActions';

export default function OrdersPage({ app }) {
    const { tUI, search, setSearch, changeOrderStatus, setReceipt, setOrderDraft, deleteOrder,
        isAdmin, money, orderRevision, notify, printRecord, printRecords, dashboard,
        language, khmerShortWeekdays, bilingualSearchTerms } = app;
    const [page, setPage] = useState(1);
    const [query, setQuery] = useState(search);
    const [pageData, setPageData] = useState({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const timer = window.setTimeout(() => setQuery(search.trim()), 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        let active = true;
        const params = new URLSearchParams({ page: String(page) });
        setBilingualSearchParams(params, query, bilingualSearchTerms);
        setLoading(true);
        api.get(`/orders?${params}`).then(result => {
            if (!active) return;
            if (page > result.last_page && result.last_page > 0) {
                setPage(result.last_page);
                return;
            }
            setPageData(result);
        }).catch(error => {
            if (active) notify(error.message);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [page, query, orderRevision]);

    return <section><div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('EVERY LITTLE MOMENT')}</span><h1>{tUI('Order history.')}</h1><p>{tUI(isAdmin ? 'All the good things that have gone out the door.' : "Only today's orders are shown.")}</p></div><div className="search-wrap admin-search"><span className="search-icon">⌕</span><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={tUI('Invoice or customer...')} /></div></div>
        <div className="order-history-analytics">
            <div className="order-history-analytics-heading"><span className="eyebrow">{tUI('ORDER ANALYTICS')}</span><h2>{tUI('At a glance')}</h2></div>
            <SalesMetrics dashboard={dashboard} tUI={tUI} money={money} allTime={isAdmin} showAllTimeCount={isAdmin} />
            <div className="order-history-chart"><SalesChart dashboard={dashboard} language={language} khmerShortWeekdays={khmerShortWeekdays} tUI={tUI} money={money} /></div>
        </div>
        <TablePageActions tUI={tUI} total={pageData.total} loading={loading} exportPath="/exports/orders" filename="orders.csv" notify={notify} onPrint={() => printRecords('order', pageData.data, pageData.current_page, pageData.total)} onPrintSummary={() => printRecords('order', pageData.data, pageData.current_page, pageData.total, '', true, { date: dashboard.todayDate, productsSold: dashboard.todayProductsSold, productSubtotal: dashboard.todayProductSubtotal, tax: dashboard.todayTax, totalSales: dashboard.todaySales, cashSales: dashboard.todayCashSales, qrSales: dashboard.todayQrSales, cardSales: dashboard.todayCardSales, discounts: dashboard.todayDiscounts })} />
        <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr>{['INVOICE', 'DATE & TIME', 'CUSTOMER', 'ITEMS', 'CHANNEL', 'STATUS', 'PAYMENT', 'TOTAL'].map(head => <th key={head}>{tUI(head)}</th>)}<th className="no-print">{tUI('ACTIONS')}</th></tr></thead><tbody>
            {pageData.data.map(order => <tr key={order.id}><td className="invoice-number">{order.invoice}</td><td>{new Date(order.createdAt).toLocaleString()}</td><td>{order.customerName || tUI('Walk-in')}</td><td>{order.items.length} {tUI('items')}</td><td><span className="soft-tag">{tUI(order.orderType === 'online' ? 'Online' : 'Counter')}</span></td><td><span className="soft-tag">{tUI(order.status || 'Complete')}</span></td><td><span className="soft-tag">{tUI(order.paymentMethod)}</span></td><td className="table-price">{money(order.total)}</td><td className="no-print"><div className="order-actions">
                <button className="text-button" onClick={() => printRecord('order', order)} aria-label={`${tUI('Print details')} ${order.invoice}`}>{tUI('Print details')}</button>
                {isAdmin && <><button type="button" className="icon-button" title={tUI('Edit order')} onClick={() => setOrderDraft(order)} aria-label={`${tUI('Edit order')} ${order.invoice}`}><EditIcon /></button><button type="button" className="icon-button danger-icon" title={tUI('Delete order')} onClick={() => deleteOrder(order)} aria-label={`${tUI('Delete order')} ${order.invoice}`}><DeleteIcon /></button></>}
                {order.orderType === 'online' && order.status !== 'Complete' && <button className="text-button" onClick={() => changeOrderStatus(order)}>{tUI('Mark complete')}</button>}
                <button className="text-button" onClick={() => setReceipt(order)} aria-label={`${tUI('Print order')} ${order.invoice}`}>{tUI('Receipt')} ↗</button>
            </div></td></tr>)}
            {loading && <tr className="no-print"><td colSpan="9">{tUI('Loading')}</td></tr>}
        </tbody></table></div>{!loading && !pageData.data.length && <div className="empty-table">{tUI(query ? 'Try a different search or category.' : 'Your first order will appear here. A good day starts with one.')}</div>}</div>
        <Pagination page={pageData.current_page} lastPage={pageData.last_page} total={pageData.total} from={pageData.from} to={pageData.to} onPageChange={setPage} tUI={tUI} />
    </section>;
}
