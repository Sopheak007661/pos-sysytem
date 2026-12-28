import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, MapPin, Phone, ReceiptText } from 'lucide-react';
import { api } from '../services/api';
import Pagination from './Pagination';
import { cafeDate } from '../utils/cafeDate';
import { buildDeliveryShareText, getFulfillmentLabel, getOrderMapsUrl, hasDeliveryDetails } from '../utils/orderLocation';
import { getOrderStatusClass, resolveOrderDisplayStatus } from '../utils/onlineOrderStatus';

const emptyData = {
    allTime: false,
    orderCount: 0,
    productsSold: 0,
    salesTotal: 0,
    products: [],
    orders: { data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 }
};

export default function OnlineOrdersDashboard({ tUI, money, onViewReceipt, notify }) {
    const [date, setDate] = useState(cafeDate());
    const [allTime, setAllTime] = useState(false);
    const [page, setPage] = useState(1);
    const [data, setData] = useState(emptyData);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        const params = new URLSearchParams({ page: String(page) });
        if (allTime) params.set('all_time', '1');
        else params.set('date', date);
        setLoading(true);
        api.get(`/admin/online-orders/dashboard?${params}`).then(result => {
            if (active) {
                setData(result);
                setError('');
            }
        }).catch(reason => {
            if (active) setError(reason.message);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [date, allTime, page]);

    function changeDate(value) {
        setDate(value);
        setPage(1);
    }

    function copyDelivery(order) {
        const text = buildDeliveryShareText(order, tUI);
        if (!text) return;
        navigator.clipboard?.writeText(text)
            .then(() => notify?.(tUI('Delivery info copied.')))
            .catch(() => notify?.(tUI('Could not copy delivery info.')));
    }

    return <section className="online-orders-dashboard">
        <div className="online-orders-dashboard-heading">
            <div><span className="eyebrow">{tUI('ONLINE ORDERING')}</span><h2>{tUI('Online sales dashboard')}</h2><p>{allTime ? tUI('All time') : `${tUI('Selected day')}: ${date}`}</p></div>
            <div className="online-orders-filters">
                <label className="field-label">{tUI('Filter by day')}<input className="text-field" type="date" value={date} disabled={allTime} onChange={event => changeDate(event.target.value)} /></label>
                <label className="checkbox-label"><input type="checkbox" checked={allTime} onChange={event => { setAllTime(event.target.checked); setPage(1); }} />{tUI('All time')}</label>
            </div>
        </div>
        {error && <div className="notice notice-warm" role="alert">{error}</div>}
        <div className="metric-grid metric-grid-compact online-order-metrics">
            <article className="metric-card"><span className="metric-label">{tUI('Online orders')}</span><strong>{data.orderCount}</strong><small>{tUI('Orders in selected period')}</small></article>
            <article className="metric-card"><span className="metric-label">{tUI('Products sold')}</span><strong>{data.productsSold}</strong><small>{tUI('Units in online orders')}</small></article>
            <article className="metric-card"><span className="metric-label">{tUI('Total sales')}</span><strong>{money(data.salesTotal)}</strong><small>{tUI('Online order totals')}</small></article>
        </div>
        <div className="online-orders-data-grid">
            <article className="table-card"><div className="card-heading"><div><h3>{tUI('Top online products')}</h3><p>{tUI('Quantity and product sales')}</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('PRODUCT')}</th><th>{tUI('QUANTITY')}</th><th>{tUI('SALES')}</th></tr></thead><tbody>{data.products.map(product => <tr key={`${product.productId}-${product.productName}`}><td>{tUI(product.productName)}</td><td>{product.quantity}</td><td className="table-price">{money(product.salesTotal)}</td></tr>)}{!loading && !data.products.length && <tr><td colSpan="3" className="empty-table">{tUI('No online product sales for this period.')}</td></tr>}</tbody></table></div></article>
            <article className="table-card online-order-history"><div className="card-heading"><div><h3>{tUI('Online order history')}</h3><p>{data.orders.total} {tUI('orders')}</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('INVOICE')}</th><th>{tUI('TIME')}</th><th>{tUI('CUSTOMER')}</th><th>{tUI('LOCATION / DELIVERY')}</th><th>{tUI('ITEMS')}</th><th>{tUI('STATUS')}</th><th>{tUI('TOTAL')}</th><th className="no-print">{tUI('ACTIONS')}</th></tr></thead><tbody>{data.orders.data.map(order => {
                const mapsUrl = getOrderMapsUrl(order);
                const fulfillmentLabel = getFulfillmentLabel(order, tUI);
                const showDelivery = hasDeliveryDetails(order);
                return <tr key={order.id}>
                    <td className="invoice-number">{order.invoice}</td>
                    <td>{new Date(order.createdAt).toLocaleString()}</td>
                    <td>
                        <div className="order-customer-cell">
                            <strong>{order.customerName || tUI('Walk-in')}</strong>
                            {order.customerPhone && (
                                <a className="order-phone-link" href={`tel:${String(order.customerPhone).replace(/\s+/g, '')}`}>
                                    <Phone size={11} strokeWidth={2} aria-hidden="true" /> {order.customerPhone}
                                </a>
                            )}
                        </div>
                    </td>
                    <td>
                        <div className="order-delivery-cell">
                            {fulfillmentLabel && <span className={`soft-tag${order.fulfillmentType === 'delivery' ? ' is-delivery' : ''}`}>{fulfillmentLabel}</span>}
                            {order.deliveryAddress && <small className="order-address-text">{order.deliveryAddress}</small>}
                            {order.customerNotes && <small className="order-notes-text">{order.customerNotes}</small>}
                            {showDelivery && mapsUrl && (
                                <div className="order-location-actions">
                                    <a className="order-map-link" href={mapsUrl} target="_blank" rel="noreferrer">
                                        <MapPin size={12} strokeWidth={2} aria-hidden="true" /> {tUI('Open Map')} <ExternalLink size={10} strokeWidth={2} aria-hidden="true" />
                                    </a>
                                    <button type="button" className="order-copy-link" onClick={() => copyDelivery(order)} title={tUI('Copy delivery info')}>
                                        <Copy size={11} strokeWidth={2} aria-hidden="true" /> {tUI('Copy')}
                                    </button>
                                </div>
                            )}
                        </div>
                    </td>
                    <td>{order.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)}</td>
                    <td><span className={`soft-tag ${getOrderStatusClass(resolveOrderDisplayStatus(order))}`}>{tUI(resolveOrderDisplayStatus(order))}</span></td>
                    <td className="table-price">{money(order.total)}</td>
                    <td className="no-print">
                        {onViewReceipt && (
                            <button type="button" className="text-button" onClick={() => onViewReceipt(order)} aria-label={`${tUI('Receipt')} ${order.invoice}`}>
                                <ReceiptText size={15} strokeWidth={1.85} />{tUI('Receipt')}
                            </button>
                        )}
                    </td>
                </tr>;
            })}{loading && <tr><td colSpan="8">{tUI('Loading')}</td></tr>}{!loading && !data.orders.data.length && <tr><td colSpan="8" className="empty-table">{tUI('No online orders for this period.')}</td></tr>}</tbody></table></div><div className="online-order-pagination"><Pagination page={data.orders.current_page} lastPage={data.orders.last_page} total={data.orders.total} from={data.orders.from} to={data.orders.to} onPageChange={setPage} tUI={tUI} /></div></article>
        </div>
    </section>;
}
