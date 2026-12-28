import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, MapPin, Phone, Printer, ReceiptText, Search } from 'lucide-react';
import { api, setBilingualSearchParams } from '../services/api';
import { DeleteIcon, EditIcon } from './common';
import Pagination from './Pagination';
import { SalesChart, SalesMetrics } from './SalesAnalytics';
import TablePageActions from './TablePageActions';
import { getFulfillmentLabel, getOrderMapsUrl, hasDeliveryDetails } from '../utils/orderLocation';
import { getOrderStatusClass, resolveOrderDisplayStatus } from '../utils/onlineOrderStatus';

export default function OrdersPage({ app }) {
    const { tUI, search, setSearch, changeOrderStatus, setReceipt, setOrderDraft, deleteOrder,
        isAdmin, money, orderRevision, notify, printRecord, printRecords, dashboard,
        language, khmerShortWeekdays, bilingualSearchTerms } = app;
    const [page, setPage] = useState(1);
    const [query, setQuery] = useState(search);
    const [pageData, setPageData] = useState({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 });
    const [loading, setLoading] = useState(true);
    const [summarizing, setSummarizing] = useState(false);
    const [nowTick, setNowTick] = useState(() => Date.now());

    useEffect(() => {
        const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
        return () => window.clearInterval(timer);
    }, []);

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

    async function handlePrintSummary() {
        if (!isAdmin) {
            printRecords('order', pageData.data, pageData.current_page, pageData.total, '', true, {
                date: dashboard.todayDate,
                productsSold: dashboard.todayProductsSold,
                productSubtotal: dashboard.todayProductSubtotal,
                tax: dashboard.todayTax,
                totalSales: dashboard.todaySales,
                cashSales: dashboard.todayCashSales,
                qrSales: dashboard.todayQrSales,
                cardSales: dashboard.todayCardSales,
                discounts: dashboard.todayDiscounts
            });
            return;
        }

        if (summarizing) return;
        setSummarizing(true);
        try {
            const firstPage = (!query && page === 1 && pageData.data.length > 0)
                ? pageData
                : await api.get('/orders?page=1');
            const allOrders = [...(firstPage.data || [])];
            const lastPage = Number(firstPage.last_page || 1);

            for (let start = 2; start <= lastPage; start += 5) {
                const batch = [];
                for (let p = start; p <= Math.min(lastPage, start + 4); p += 1) {
                    batch.push(api.get(`/orders?page=${p}`));
                }
                const results = await Promise.all(batch);
                for (const result of results) {
                    if (Array.isArray(result?.data)) allOrders.push(...result.data);
                }
            }

            const totals = allOrders.reduce((acc, order) => {
                const items = order.items || [];
                const orderSubtotal = Number(order.subtotal ?? items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0));
                const orderTotal = Number(order.total || 0);
                acc.productsSold += items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
                acc.productSubtotal += orderSubtotal;
                acc.tax += Number(order.tax || 0);
                acc.totalSales += orderTotal;
                acc.discounts += items.reduce((sum, item) => sum + Math.max(0, Number(item.originalPrice ?? item.price ?? 0) - Number(item.price || 0)) * Number(item.quantity || 0), 0);
                if (order.paymentMethod === 'Cash') acc.cashSales += orderTotal;
                if (order.paymentMethod === 'QR payment') acc.qrSales += orderTotal;
                if (order.paymentMethod === 'Card') acc.cardSales += orderTotal;
                return acc;
            }, {
                orderCount: allOrders.length,
                productsSold: 0,
                productSubtotal: 0,
                tax: 0,
                totalSales: 0,
                cashSales: 0,
                qrSales: 0,
                cardSales: 0,
                discounts: 0
            });

            printRecords('order', pageData.data, pageData.current_page, pageData.total, '', true, {
                inlineHeader: true,
                ...totals
            });
        } catch (error) {
            notify(error.message);
        } finally {
            setSummarizing(false);
        }
    }

    return <section><div className="page-heading page-heading-row"><div /><div className="search-wrap admin-search"><Search className="search-icon" size={18} strokeWidth={1.85} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={tUI('Search...')} /></div></div>
        <div className="order-history-analytics">
            <SalesMetrics dashboard={dashboard} tUI={tUI} money={money} allTime={isAdmin} showAllTimeCount={isAdmin} />
            <div className="order-history-chart"><SalesChart dashboard={dashboard} language={language} khmerShortWeekdays={khmerShortWeekdays} tUI={tUI} money={money} /></div>
        </div>
        <TablePageActions
            tUI={tUI}
            total={pageData.total}
            loading={loading || summarizing}
            exportPath="/exports/orders"
            filename="orders.csv"
            notify={notify}
            onPrint={() => printRecords('order', pageData.data, pageData.current_page, pageData.total)}
            onPrintSummary={handlePrintSummary}
        />
        <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr>{['INVOICE', 'DATE & TIME', 'CUSTOMER', 'ITEMS', 'CHANNEL', 'STATUS', 'PAYMENT', 'TOTAL'].map(head => <th key={head}>{tUI(head)}</th>)}<th className="no-print">{tUI('ACTIONS')}</th></tr></thead><tbody>
            {pageData.data.map(order => {
                const mapsUrl = getOrderMapsUrl(order);
                const fulfillmentLabel = getFulfillmentLabel(order, tUI);
                const showDelivery = hasDeliveryDetails(order);
                const displayStatus = resolveOrderDisplayStatus(order, nowTick);
                const statusClass = getOrderStatusClass(displayStatus);
                return <tr key={order.id}><td className="invoice-number">{order.invoice}</td><td>{new Date(order.createdAt).toLocaleString()}</td><td><div className="order-customer-cell"><strong>{order.customerName || tUI('Walk-in')}</strong>{order.customerPhone && <a className="order-phone-link" href={`tel:${String(order.customerPhone).replace(/\s+/g, '')}`}><Phone size={11} strokeWidth={2} aria-hidden="true" /> {order.customerPhone}</a>}{showDelivery && mapsUrl && <a className="order-map-link" href={mapsUrl} target="_blank" rel="noreferrer"><MapPin size={11} strokeWidth={2} aria-hidden="true" /> {tUI('Open Map')} <ExternalLink size={10} strokeWidth={2} aria-hidden="true" /></a>}</div></td><td>{order.items.length} {tUI('items')}</td><td><div className="order-channel-cell"><span className="soft-tag">{tUI(order.orderType === 'online' ? 'Online' : 'Counter')}</span>{order.orderType === 'online' && fulfillmentLabel && fulfillmentLabel !== tUI('Online') && <span className={`soft-tag${order.fulfillmentType === 'delivery' ? ' is-delivery' : ''}`}>{fulfillmentLabel}</span>}</div></td><td><span className={`soft-tag ${statusClass}`}>{tUI(displayStatus)}</span></td><td><span className="soft-tag">{tUI(order.paymentMethod)}</span></td><td className="table-price">{money(order.total)}</td><td className="no-print"><div className="order-actions">
                <button className="text-button" onClick={() => printRecord('order', order)} aria-label={`${tUI('Print')} ${order.invoice}`}><Printer size={16} strokeWidth={1.85} />{tUI('Print')}</button>
                {isAdmin && <><button type="button" className="icon-button" title={tUI('Edit order')} onClick={() => setOrderDraft(order)} aria-label={`${tUI('Edit order')} ${order.invoice}`}><EditIcon /></button><button type="button" className="icon-button danger-icon" title={tUI('Delete order')} onClick={() => deleteOrder(order)} aria-label={`${tUI('Delete order')} ${order.invoice}`}><DeleteIcon /></button></>}
                {order.orderType === 'online' && order.status !== 'Complete' && <button className="text-button text-button-pay" onClick={() => changeOrderStatus(order)}><Check size={16} strokeWidth={2} />{tUI('Done')}</button>}
                <button className="text-button" onClick={() => setReceipt(order)} aria-label={`${tUI('Receipt')} ${order.invoice}`}><ReceiptText size={16} strokeWidth={1.85} />{tUI('Receipt')}</button>
            </div></td></tr>;
            })}
            {loading && <tr className="no-print"><td colSpan="9">{tUI('Loading')}</td></tr>}
        </tbody></table></div>{!loading && !pageData.data.length && <div className="empty-table">{tUI(query ? 'Try a different search or category.' : 'Your first order will appear here. A good day starts with one.')}</div>}</div>
        <Pagination page={pageData.current_page} lastPage={pageData.last_page} total={pageData.total} from={pageData.from} to={pageData.to} onPageChange={setPage} tUI={tUI} />
    </section>;
}
