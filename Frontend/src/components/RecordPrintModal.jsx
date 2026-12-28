import React from 'react';
import { getFulfillmentLabel, getOrderCoordinates, getOrderMapsUrl } from '../utils/orderLocation';

function formatDate(value, locale) {
    return value ? new Date(value).toLocaleString(locale) : '—';
}

function detail(label, value) {
    return { label, value: value === null || value === undefined || value === '' ? '—' : value };
}

function buildRecordDetails(type, record, tUI, money, locale) {
    let title;
    let fields;
    let itemDetails = [];
    let imageUrl = null;
    let recordTitle;

    if (type === 'product') {
        title = tUI('Product details');
        recordTitle = record.name;
        imageUrl = record.image;
        fields = [
            detail(tUI('Record ID'), record.id),
            detail(tUI('Name'), record.name),
            detail(tUI('Category'), tUI(record.category)),
            detail(tUI('Description'), record.description),
            detail(tUI('Price'), money(record.price)),
            detail(tUI('Availability'), tUI(record.available ? 'Available' : 'Sold out')),
            detail(tUI('Image URL'), record.image),
            detail(tUI('Created at'), formatDate(record.createdAt, locale)),
            detail(tUI('Updated at'), formatDate(record.updatedAt, locale))
        ];
    } else if (type === 'cashier') {
        title = tUI('Cashier details');
        recordTitle = record.name;
        fields = [
            detail(tUI('Record ID'), record.id),
            detail(tUI('Name'), record.name),
            detail(tUI('Email'), record.email),
            detail(tUI('Role'), tUI(record.role)),
            detail(tUI('Status'), tUI(record.active === false ? 'Disabled' : 'Active')),
            detail(tUI('Created at'), formatDate(record.createdAt, locale)),
            detail(tUI('Updated at'), formatDate(record.updatedAt, locale))
        ];
    } else if (type === 'promotion') {
        title = tUI('Promotion details');
        recordTitle = record.name;
        fields = [
            detail(tUI('Record ID'), record.id),
            detail(tUI('Promotion name'), record.name),
            detail(tUI('Discount percentage'), `${record.discountPercent}%`),
            detail(tUI('Status'), tUI(record.active ? 'Active' : 'Disabled')),
            detail(tUI('Created at'), formatDate(record.createdAt, locale)),
            detail(tUI('Updated at'), formatDate(record.updatedAt, locale))
        ];
        itemDetails = (record.products || []).map((product, index) => ({
            title: `${tUI('Product')} ${index + 1}: ${product.name}`,
            fields: [
                detail(tUI('Product ID'), product.id),
                detail(tUI('Name'), product.name),
                detail(tUI('Price'), money(product.price)),
                detail(tUI('Availability'), tUI(product.available ? 'Available' : 'Sold out'))
            ]
        }));
    } else if (type === 'order') {
        title = tUI('Order details');
        recordTitle = record.invoice;
        fields = [
            detail(tUI('Record ID'), record.id),
            detail(tUI('Invoice'), record.invoice),
            detail(tUI('Created at'), formatDate(record.createdAt, locale)),
            detail(tUI('Updated at'), formatDate(record.updatedAt, locale)),
            detail(tUI('Customer name'), record.customerName || tUI('Walk-in')),
            detail(tUI('Customer phone'), record.customerPhone),
            detail(tUI('Cashier'), record.cashierName),
            detail(tUI('Cashier ID'), record.userId),
            detail(tUI('Order type'), tUI(record.orderType === 'online' ? 'Online' : 'Counter')),
            detail(tUI('Fulfillment'), getFulfillmentLabel(record, tUI) || null),
            detail(tUI('Delivery Address'), record.deliveryAddress),
            detail(tUI('GPS Coordinates'), (() => {
                const coords = getOrderCoordinates(record);
                return coords ? `${coords.lat}, ${coords.lng}` : null;
            })()),
            detail(tUI('Map link'), getOrderMapsUrl(record) || null),
            detail(tUI('Notes'), record.customerNotes),
            detail(tUI('Status'), tUI(record.status || 'Complete')),
            detail(tUI('Payment method'), tUI(record.paymentMethod)),
            detail(tUI('Shift ID'), record.shiftId),
            detail(tUI('Save points card'), record.loyaltyCard ? `${record.loyaltyCard.name} (${record.loyaltyCard.code})` : null),
            detail(tUI('Save points reward'), record.loyaltyRewardLabel),
            detail(tUI('Save points discount'), Number(record.loyaltyDiscount || 0) > 0 ? money(record.loyaltyDiscount) : null),
            detail(tUI('Subtotal'), money(record.subtotal)),
            detail(tUI('Tax'), money(record.tax)),
            detail(tUI('Total'), money(record.total))
        ];
        itemDetails = (record.items || []).map((item, index) => ({
            title: `${tUI('Item')} ${index + 1}: ${item.name}`,
            fields: [
                detail(tUI('Item ID'), item.orderItemId),
                detail(tUI('Product ID'), item.productId),
                detail(tUI('Order ID'), item.orderId),
                detail(tUI('Name'), item.name),
                detail(tUI('Unit price'), money(item.price)),
                detail(tUI('Original price'), money(item.originalPrice ?? item.price)),
                detail(tUI('Promotion'), item.promotionName),
                detail(tUI('Discount percentage'), item.discountPercent === null || item.discountPercent === undefined ? null : `${item.discountPercent}%`),
                detail(tUI('Current product price'), item.currentPrice === null || item.currentPrice === undefined ? '—' : money(item.currentPrice)),
                detail(tUI('Quantity'), item.quantity),
                detail(tUI('Line total'), money(item.price * item.quantity)),
                detail(tUI('Created at'), formatDate(item.createdAt, locale)),
                detail(tUI('Updated at'), formatDate(item.updatedAt, locale))
            ]
        }));
    } else {
        throw new Error(`Unsupported print record type: ${type}`);
    }

    return { title, recordTitle, fields, itemDetails, imageUrl };
}

function buildRecordSummary(type, record, tUI, money, locale) {
    if (type === 'product') {
        return [
            detail(tUI('Product'), record.name),
            detail(tUI('Category'), tUI(record.category)),
            detail(tUI('Price'), money(record.price)),
            detail(tUI('Availability'), tUI(record.available ? 'Available' : 'Sold out'))
        ];
    }
    if (type === 'cashier') {
        return [
            detail(tUI('Cashier'), record.name),
            detail(tUI('Email'), record.email),
            detail(tUI('Status'), tUI(record.active === false ? 'Disabled' : 'Active'))
        ];
    }
    if (type === 'promotion') {
        return [
            detail(tUI('Promotion'), record.name),
            detail(tUI('Discount'), `${record.discountPercent}%`),
            detail(tUI('Status'), tUI(record.active ? 'Active' : 'Disabled')),
            detail(tUI('Products'), (record.products || []).map(product => product.name).join(', '))
        ];
    }
    return [
        detail(tUI('Invoice'), record.invoice),
        detail(tUI('Date & time'), formatDate(record.createdAt, locale)),
        detail(tUI('Customer'), record.customerName || tUI('Walk-in')),
        detail(tUI('Phone'), record.customerPhone),
        detail(tUI('Delivery Address'), record.deliveryAddress),
        detail(tUI('Map link'), getOrderMapsUrl(record) || null),
        detail(tUI('Cashier'), record.cashierName),
        detail(tUI('Payment'), tUI(record.paymentMethod)),
        detail(tUI('Items'), (record.items || []).map(item => `${item.name} × ${item.quantity} (${money(item.price * item.quantity)})`).join(', ')),
        detail(tUI('Total'), money(record.total))
    ];
}

function OrderSummaryTable({ orders, tUI, money }) {
    return <div className="record-order-summary-responsive">
        <div className="table-scroll record-order-table-wrap">
            <table className="data-table record-order-summary-table">
                <colgroup>
                    <col className="col-w-invoice" />
                    <col className="col-w-product" />
                    <col className="col-w-qty" />
                    <col className="col-w-unit" />
                    <col className="col-w-line" />
                    <col className="col-w-tax" />
                    <col className="col-w-total" />
                </colgroup>
                <thead>
                    <tr>
                        <th className="col-invoice">{tUI('INVOICE')}</th>
                        <th className="col-product">{tUI('PRODUCT')}</th>
                        <th className="col-qty">{tUI('QUANTITY')}</th>
                        <th className="col-num">{tUI('Unit price')}</th>
                        <th className="col-num">{tUI('Line total')}</th>
                        <th className="col-num">{tUI('Tax')}</th>
                        <th className="col-num">{tUI('Total')}</th>
                    </tr>
                </thead>
                <tbody>
                    {orders.flatMap((order, orderIndex) => {
                        const items = order.items?.length ? order.items : [{ name: '—', quantity: 0, price: 0 }];
                        const stripeClass = orderIndex % 2 === 1 ? ' is-striped' : '';
                        return items.map((item, index) => {
                            const isFirst = index === 0;
                            const isLast = index === items.length - 1;
                            const rowClass = [
                                stripeClass.trim(),
                                isFirst ? 'order-group-start' : 'order-group-inner',
                                isLast ? 'order-group-end' : ''
                            ].filter(Boolean).join(' ');
                            return <tr key={`${order.id}-${index}`} className={rowClass}>
                                {isFirst && <td rowSpan={items.length} className="invoice-number col-invoice">{order.invoice}</td>}
                                <td className="col-product">{tUI(item.name)}</td>
                                <td className="col-qty">{item.quantity}</td>
                                <td className="col-num">{money(item.price)}</td>
                                <td className="col-num">{money(item.price * item.quantity)}</td>
                                {isFirst && <>
                                    <td rowSpan={items.length} className="col-num">{money(order.tax)}</td>
                                    <td rowSpan={items.length} className="table-price col-num">{money(order.total)}</td>
                                </>}
                            </tr>;
                        });
                    })}
                </tbody>
            </table>
        </div>
        <div className="record-order-mobile-list" aria-label={tUI('Order items')}>
            {orders.map(order => {
                const items = order.items?.length ? order.items : [{ name: '—', quantity: 0, price: 0 }];
                return <article className="record-order-mobile-card" key={order.id ?? order.invoice}>
                    <div className="record-order-mobile-head">
                        <strong className="invoice-number">{order.invoice}</strong>
                        <strong className="table-price">{money(order.total)}</strong>
                    </div>
                    <ul className="record-order-mobile-items">
                        {items.map((item, index) => <li key={`${order.id}-m-${index}`}>
                            <span className="record-order-mobile-name">{item.quantity} × {tUI(item.name)}</span>
                            <span className="record-order-mobile-price">{money(item.price * item.quantity)}</span>
                        </li>)}
                    </ul>
                    <div className="record-order-mobile-foot">
                        <span>{tUI('Tax')}: <strong>{money(order.tax)}</strong></span>
                        <span>{tUI('Total')}: <strong>{money(order.total)}</strong></span>
                    </div>
                </article>;
            })}
        </div>
    </div>;
}

export default function RecordPrintModal({ recordToPrint, tUI, money, language, onClose }) {
    const { type, record, records: pageRecords, currentPage, total, context, summary = false, summaryHeader = null } = recordToPrint;
    const isPagePrint = Array.isArray(pageRecords);
    const records = isPagePrint ? pageRecords : [record];
    if (!records.length) throw new Error('Cannot print an empty record page.');

    const locale = language === 'km' ? 'km-KH' : 'en-US';
    const calculatedOrderSummary = records.reduce((totals, order) => {
        const items = order.items || [];
        totals.productsSold += items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
        totals.productSubtotal += Number(order.subtotal ?? items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0));
        totals.tax += Number(order.tax || 0);
        totals.totalSales += Number(order.total || 0);
        totals.discounts += items.reduce((sum, item) => sum + Math.max(0, Number(item.originalPrice ?? item.price ?? 0) - Number(item.price || 0)) * Number(item.quantity || 0), 0);
        if (order.paymentMethod === 'Cash') totals.cashSales += Number(order.total || 0);
        if (order.paymentMethod === 'QR payment') totals.qrSales += Number(order.total || 0);
        if (order.paymentMethod === 'Card') totals.cardSales += Number(order.total || 0);
        return totals;
    }, { productsSold: 0, productSubtotal: 0, tax: 0, totalSales: 0, cashSales: 0, qrSales: 0, cardSales: 0, discounts: 0 });
    const orderSummary = summaryHeader || calculatedOrderSummary;
    const entries = records.map(currentRecord => ({
        record: currentRecord,
        summaryFields: buildRecordSummary(type, currentRecord, tUI, money, locale),
        ...buildRecordDetails(type, currentRecord, tUI, money, locale)
    }));
    const collectionTitle = type === 'product'
        ? tUI('Products')
        : type === 'cashier'
            ? tUI('Cashier accounts')
            : type === 'promotion'
                ? tUI('Promotions')
                : tUI('Order history');
    const isInlineOrderHeader = Boolean(summary && type === 'order' && summaryHeader?.inlineHeader);
    const title = isPagePrint
        ? tUI(isInlineOrderHeader ? 'Order history' : summary && type === 'order' ? 'Daily sales summary' : summary ? 'Summary for records on this page' : 'Records on this page')
        : entries[0].title;
    const contextLabel = type === 'product' ? tUI('CATEGORY') : type === 'order' ? tUI('REPORT DATE') : null;
    const pageSummary = isPagePrint
        ? [collectionTitle, currentPage !== 'all' && `${tUI('Page')} ${currentPage}`, currentPage === 'all' ? `${records.length} ${tUI('records')}` : `${records.length} ${tUI('records')} ${tUI('of')} ${total}`, context && contextLabel && `${contextLabel}: ${tUI(context)}`].filter(Boolean).join(' · ')
        : null;

    return <div className="modal-backdrop record-print-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="record-print-card" role="dialog" aria-modal="true" aria-labelledby="record-print-title">
            <div className="record-print-heading">
                <div className="record-print-heading-content">
                    <span className="eyebrow">{tUI(isPagePrint ? 'Page records' : 'Record details')}</span>
                    <h2 id="record-print-title">{title}</h2>
                    {pageSummary && <p className="record-print-page-meta">{pageSummary}</p>}
                    {isInlineOrderHeader && <div className="record-order-header-totals">
                        <span>{tUI('ORDERS')}: <strong>{orderSummary.orderCount ?? total ?? 0}</strong></span>
                        <span>{tUI('Products sold')}: <strong>{orderSummary.productsSold ?? 0}</strong></span>
                        <span>{tUI('Subtotal')}: <strong>{money(orderSummary.productSubtotal ?? 0)}</strong></span>
                        <span>{tUI('Tax')}: <strong>{money(orderSummary.tax ?? 0)}</strong></span>
                        <span>{tUI('Total')}: <strong>{money(orderSummary.totalSales ?? 0)}</strong></span>
                        <span>{tUI('Cash')}: <strong>{money(orderSummary.cashSales ?? 0)}</strong></span>
                        <span>{tUI('QR payment')}: <strong>{money(orderSummary.qrSales ?? 0)}</strong></span>
                        <span>{tUI('Card')}: <strong>{money(orderSummary.cardSales ?? 0)}</strong></span>
                        <span>{tUI('Discount')}: <strong>{money(orderSummary.discounts ?? 0)}</strong></span>
                    </div>}
                </div>
                <button className="icon-button no-print" onClick={onClose} aria-label={tUI('Close')}>×</button>
            </div>
            {summary && type === 'order' && !isInlineOrderHeader && <div className="record-order-summary-totals">{summaryHeader?.date && <p className="record-print-page-meta">{tUI('REPORT DATE')}: {/^\d{4}-\d{2}-\d{2}$/.test(summaryHeader.date) ? new Date(summaryHeader.date + 'T12:00:00').toLocaleDateString(locale) : summaryHeader.date}</p>}<div><span>{tUI('Products sold')}</span><strong>{orderSummary.productsSold ?? 0}</strong></div><div><span>{tUI('Subtotal')}</span><strong>{money(orderSummary.productSubtotal ?? 0)}</strong></div><div><span>{tUI('Tax')}</span><strong>{money(orderSummary.tax ?? 0)}</strong></div><div><span>{tUI('Total')}</span><strong>{money(orderSummary.totalSales ?? 0)}</strong></div><div><span>{tUI('Cash')}</span><strong>{money(orderSummary.cashSales ?? 0)}</strong></div><div><span>{tUI('QR payment')}</span><strong>{money(orderSummary.qrSales ?? 0)}</strong></div><div><span>{tUI('Card')}</span><strong>{money(orderSummary.cardSales ?? 0)}</strong></div><div><span>{tUI('Discount')}</span><strong>{money(orderSummary.discounts ?? 0)}</strong></div></div>}
            {summary && type === 'order' ? <section className="record-order-summary-table-section"><h3>{tUI('Order items')}</h3><OrderSummaryTable orders={records} tUI={tUI} money={money} /></section> : entries.map((entry, index) => <article className="record-print-entry" key={entry.record.id ?? index}>
                {isPagePrint && <h3 className="record-print-entry-title">{entry.recordTitle}</h3>}
                {summary ? <dl className="record-print-fields record-summary-fields">
                    {entry.summaryFields.map(field => <div className="record-print-field" key={field.label}><dt>{field.label}</dt><dd>{typeof field.value === 'string' && /^https:\/\/([a-z0-9-]+\.)?(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl)\//i.test(field.value) ? <a className="order-map-link" href={field.value} target="_blank" rel="noreferrer">{field.value}</a> : field.value}</dd></div>)}
                </dl> : <>
                    {entry.imageUrl && <img className="record-print-image" src={entry.imageUrl} alt={entry.record.name} />}
                    <dl className="record-print-fields">
                        {entry.fields.map(field => <div className="record-print-field" key={field.label}><dt>{field.label}</dt><dd>{typeof field.value === 'string' && /^https:\/\/([a-z0-9-]+\.)?(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl)\//i.test(field.value) ? <a className="order-map-link" href={field.value} target="_blank" rel="noreferrer">{field.value}</a> : field.value}</dd></div>)}
                    </dl>
                </>}
                {!summary && entry.itemDetails.length > 0 && <section className="record-print-items">
                    <h3>{tUI('Order items')}</h3>
                    {entry.itemDetails.map(item => <article className="record-print-item" key={item.fields[0].value}>
                        <h4>{item.title}</h4>
                        <dl className="record-print-fields">{item.fields.map(field => <div className="record-print-field" key={field.label}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
                    </article>)}
                </section>}
            </article>)}
            <div className="modal-actions no-print">
                <button className="button button-outline" onClick={onClose}>{tUI('Close')}</button>
                <button className="button button-primary" onClick={() => window.print()}>{tUI('Print')}</button>
            </div>
        </section>
    </div>;
}
