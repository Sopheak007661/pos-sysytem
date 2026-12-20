import React, { useEffect, useRef, useState } from 'react';
import { Logo, LanguageSwitch, CurrencySwitch, ProductCard, ThemeSwitch } from './common';
import Cart from './Cart';

const ORDER_HISTORY_STORAGE_KEY = 'goodday_online_order_history';
const MAX_HISTORY_ITEMS = 50;

function loadOrderHistory() {
    try {
        const raw = window.localStorage.getItem(ORDER_HISTORY_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(item => item && Array.isArray(item.items)) : [];
    } catch {
        return [];
    }
}

function saveOrderHistory(history) {
    try {
        window.localStorage.setItem(ORDER_HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS)));
    } catch {
        /* Ignore storage quota or privacy-mode errors. */
    }
}

function upsertOrderHistory(previous, order) {
    if (!order || !Array.isArray(order.items)) return previous;
    const key = order.invoice || order.id;
    if (!key) return previous;
    const entry = {
        id: order.id || key,
        invoice: order.invoice || key,
        createdAt: order.createdAt || new Date().toISOString(),
        customerName: order.customerName || '',
        customerPhone: order.customerPhone || '',
        paymentMethod: order.paymentMethod || 'Pay at cafe',
        orderType: order.orderType || 'online',
        status: order.status || 'New',
        subtotal: Number(order.subtotal ?? order.total ?? 0),
        tax: Number(order.tax ?? 0),
        total: Number(order.total ?? 0),
        items: order.items
    };
    const next = [entry, ...previous.filter(item => (item.invoice || item.id) !== key)].slice(0, MAX_HISTORY_ITEMS);
    saveOrderHistory(next);
    return next;
}

export default function PublicOrderPage({ app }) {
    const {
        onlineConfirmation, language, currency, changeCurrency, tUI, changeLanguage,
        getTelegramBotUrl, buildTelegramOrderText, notify, filteredProducts, addToCart, translate, money,
        search, setSearch, category, setCategory, categories, categoriesLabel, products, cartCount, taxRate
    } = app;
    const [cartOpen, setCartOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState(null);
    const [orderHistory, setOrderHistory] = useState(() => loadOrderHistory());
    const redirectedOrderRef = useRef(null);
    const buildTextRef = useRef(buildTelegramOrderText);
    buildTextRef.current = buildTelegramOrderText;
    const botUrl = onlineConfirmation ? getTelegramBotUrl(onlineConfirmation) : '';
    const selectedInvoiceBotUrl = selectedInvoice ? getTelegramBotUrl(selectedInvoice) : '';

    function copyOrderDetails(order) {
        const text = buildTextRef.current(order);
        if (!text) return;
        navigator.clipboard?.writeText(text)
            .then(() => notify?.(tUI('Order details copied.')))
            .catch(() => {});
    }

    function clearOrderHistory() {
        setOrderHistory([]);
        saveOrderHistory([]);
        notify?.(tUI('Order history cleared.'));
    }

    function formatOrderDate(value) {
        if (!value) return '';
        try {
            return new Date(value).toLocaleString(language === 'km' ? 'km-KH' : 'en-US');
        } catch {
            return String(value);
        }
    }

    useEffect(() => {
        if (!onlineConfirmation) {
            redirectedOrderRef.current = null;
            return undefined;
        }
        setCartOpen(false);
        setOrderHistory(previous => upsertOrderHistory(previous, onlineConfirmation));
        if (!botUrl) return undefined;
        const orderKey = onlineConfirmation.invoice || onlineConfirmation.id || 'confirmed';
        if (redirectedOrderRef.current === orderKey) return undefined;
        const text = buildTextRef.current(onlineConfirmation);
        if (text) navigator.clipboard?.writeText(text).catch(() => {});
        const timer = window.setTimeout(() => {
            redirectedOrderRef.current = orderKey;
            window.location.assign(botUrl);
        }, 900);
        return () => window.clearTimeout(timer);
    }, [onlineConfirmation, botUrl]);

    useEffect(() => {
        if (!cartOpen && !historyOpen && !selectedInvoice) return undefined;
        const onKeyDown = event => {
            if (event.key !== 'Escape') return;
            if (selectedInvoice) setSelectedInvoice(null);
            else if (historyOpen) setHistoryOpen(false);
            else if (cartOpen) setCartOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [cartOpen, historyOpen, selectedInvoice]);

    return <main className="customer-order-shell">
        {app.notice && <div className="toast-message no-print" role="status">{tUI(app.notice)}</div>}
        <header className="customer-order-header no-print">
            <a href="?order=online"><Logo /></a>
            <span>{tUI('Order a little happiness')}</span>
            <div className="customer-header-controls">
                <CurrencySwitch currency={currency} onChange={changeCurrency} label={tUI('Currency')} />
                <LanguageSwitch language={language} onChange={changeLanguage} />
                <ThemeSwitch theme={app.theme} onChange={app.changeTheme} label={tUI(app.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} />
                <button
                    type="button"
                    className={`customer-cart-button customer-history-button${orderHistory.length > 0 ? ' has-history' : ''}`}
                    onClick={() => { setCartOpen(false); setHistoryOpen(true); }}
                    aria-label={`${tUI('Order history')} (${orderHistory.length})`}
                    title={tUI('Order history')}
                >
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                        <path d="M3 3v5h5" />
                        <path d="M12 7v5l3 2" />
                    </svg>
                    {orderHistory.length > 0 && <span className="customer-history-badge">{orderHistory.length}</span>}
                </button>
                {!onlineConfirmation && <button
                    type="button"
                    className={`customer-cart-button${cartCount > 0 ? ' has-items' : ''}`}
                    onClick={() => { setHistoryOpen(false); setCartOpen(true); }}
                    aria-label={`${tUI('Your order')} (${cartCount})`}
                    title={tUI('Your order')}
                >
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.5L21.5 7H6.2" />
                        <circle cx="10" cy="19.5" r="1.4" />
                        <circle cx="18" cy="19.5" r="1.4" />
                    </svg>
                    {cartCount > 0 && <span className="customer-cart-badge">{cartCount}</span>}
                </button>}
            </div>
        </header>
        {onlineConfirmation
            ? <section className="customer-order-success no-print">
                <span className="success-mark">✓</span>
                <span className="eyebrow">{tUI('ORDER RECEIVED')}</span>
                <h1>{language === 'km' ? `សូមអរគុណ, ${onlineConfirmation.customerName}!` : `Thanks, ${onlineConfirmation.customerName}!`}</h1>
                <p>{onlineConfirmation.invoice ? <><strong>{onlineConfirmation.invoice}</strong> {tUI('has been sent to the cafe.')}</> : tUI('has been sent to the cafe.')}</p>
                {botUrl ? <>
                    <p className="muted-copy">{tUI('Redirecting to our Telegram bot...')} {tUI('Opens our Telegram bot directly without selecting a chat.')}</p>
                    <div className="customer-success-actions">
                        <a className="button button-primary" href={botUrl} onClick={() => {
                            const text = buildTextRef.current(onlineConfirmation);
                            if (text) navigator.clipboard?.writeText(text).catch(() => {});
                        }}>{tUI('Open our Telegram bot')} ↗</a>
                        <button type="button" className="button button-outline" onClick={() => setSelectedInvoice(onlineConfirmation)}>{tUI('View invoice')}</button>
                        <button type="button" className="button button-outline" onClick={() => copyOrderDetails(onlineConfirmation)}>{tUI('Copy order details')}</button>
                    </div>
                </> : <>
                    <p className="muted-copy">{tUI('Telegram bot username is not configured yet.')}</p>
                    <div className="customer-success-actions">
                        <button type="button" className="button button-primary" onClick={() => setSelectedInvoice(onlineConfirmation)}>{tUI('View invoice')}</button>
                        <button type="button" className="button button-outline" onClick={() => copyOrderDetails(onlineConfirmation)}>{tUI('Copy order details')}</button>
                    </div>
                </>}
                <a className="text-button customer-back-link" href="?order=online">{tUI('Place another order')}</a>
            </section>
            : <section className="customer-order-content no-print">
                <div className="page-heading">
                    <p>{tUI("Choose your treats and leave your name. We'll confirm the order with you.")}</p>
                </div>
                <div className="menu-tools customer-menu-tools">
                    <div className="search-wrap">
                        <span className="search-icon" aria-hidden="true">⌕</span>
                        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Find your favorite...')} aria-label={tUI('Search products')} />
                    </div>
                    <div className="category-list" aria-label={tUI('Filter category')}>
                        <button type="button" className={`category-chip${category === 'All' ? ' selected' : ''}`} onClick={() => setCategory('All')}>
                            {tUI('Everything')} <span>{products.length}</span>
                        </button>
                        {categories.map(item => <button type="button" key={item} className={`category-chip${category === item ? ' selected' : ''}`} onClick={() => setCategory(item)}>
                            {categoriesLabel(item)} <span>{products.filter(product => product.category === item).length}</span>
                        </button>)}
                    </div>
                </div>
                <div className="product-grid customer-product-grid">
                    {filteredProducts.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} translate={translate} money={money} />)}
                    {!filteredProducts.length && <div className="empty-state"><h3>{tUI('Nothing brewing here')}</h3><p>{tUI('Try a different search or category.')}</p></div>}
                </div>
                {cartOpen && <div className="customer-cart-backdrop" role="dialog" aria-modal="true" aria-label={tUI('Your order')} onClick={() => setCartOpen(false)}>
                    <aside className="order-panel customer-cart-drawer" onClick={event => event.stopPropagation()}>
                        <button type="button" className="customer-cart-close" onClick={() => setCartOpen(false)} aria-label={tUI('Close')}>×</button>
                        <Cart app={app} customer />
                    </aside>
                </div>}
            </section>}
        {historyOpen && <div className="customer-cart-backdrop no-print" role="dialog" aria-modal="true" aria-label={tUI('Order history')} onClick={() => setHistoryOpen(false)}>
            <aside className="order-panel customer-cart-drawer customer-history-drawer" onClick={event => event.stopPropagation()}>
                <button type="button" className="customer-cart-close" onClick={() => setHistoryOpen(false)} aria-label={tUI('Close')}>×</button>
                <div className="order-panel-head">
                    <div>
                        <span className="eyebrow">{tUI('Order history')}</span>
                        <h2>{tUI('Your past orders')}</h2>
                    </div>
                    {orderHistory.length > 0 && <div className="order-panel-head-actions">
                        <button type="button" className="cart-clear-button" onClick={clearOrderHistory} aria-label={tUI('Clear history')} title={tUI('Clear history')}>
                            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                        </button>
                    </div>}
                </div>
                {orderHistory.length > 0 ? <div className="customer-history-list">
                    {orderHistory.map(order => {
                        const itemTotal = order.items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
                        return <button type="button" className="customer-history-card" key={order.invoice || order.id} onClick={() => { setHistoryOpen(false); setSelectedInvoice(order); }}>
                            <div className="customer-history-card-top">
                                <strong className="invoice-number">{order.invoice}</strong>
                                <span className="table-price">{money(order.total)}</span>
                            </div>
                            <small className="customer-history-date">{formatOrderDate(order.createdAt)}</small>
                            <div className="customer-history-summary">
                                <span>{itemTotal} {tUI('items')} · {order.items.slice(0, 2).map(item => `${item.quantity}× ${translate(item.name)}`).join(', ')}{order.items.length > 2 ? '…' : ''}</span>
                                <span className="customer-history-view">{tUI('View invoice')} →</span>
                            </div>
                        </button>;
                    })}
                </div> : <div className="cart-empty">
                    <span className="empty-cup">◷</span>
                    <strong>{tUI('No orders yet')}</strong>
                    <p>{tUI('Orders placed on this device will appear here.')}</p>
                </div>}
            </aside>
        </div>}
        {selectedInvoice && <div className="modal-backdrop receipt-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedInvoice(null); }}>
            <section className="receipt-card" role="dialog" aria-modal="true" aria-label={tUI('Order invoice')}>
                <div className="receipt-top"><Logo /><button type="button" className="icon-button no-print" onClick={() => setSelectedInvoice(null)} aria-label={tUI('Close')}>×</button></div>
                <div className="receipt-title">
                    <span className="eyebrow">{tUI('Order invoice')}</span>
                    <h2>{selectedInvoice.invoice}</h2>
                    <p>{formatOrderDate(selectedInvoice.createdAt)}</p>
                </div>
                <div className="receipt-meta">
                    <span>{tUI('Invoice')}</span><strong>{selectedInvoice.invoice}</strong>
                    <span>{tUI('Customer')}</span><strong>{selectedInvoice.customerName || tUI('Online customer')}</strong>
                    {selectedInvoice.customerPhone && <><span>{tUI('Phone or contact')}</span><strong>{selectedInvoice.customerPhone}</strong></>}
                </div>
                <div className="receipt-lines">
                    {selectedInvoice.items.map((item, index) => <div className="receipt-line" key={item.orderItemId ?? `${item.id || item.name}-${index}`}>
                        <span>{item.quantity} × {translate(item.name)}{item.promotionName && <small className="receipt-promotion-note">{item.promotionName} · {item.discountPercent}% {tUI('OFF')}</small>}</span>
                        <strong>{money(Number(item.price) * Number(item.quantity))}</strong>
                    </div>)}
                </div>
                <div className="receipt-totals">
                    <div><span>{tUI('Subtotal')}</span><span>{money(selectedInvoice.subtotal)}</span></div>
                    <div><span>{tUI('Tax')} ({taxRate}%)</span><span>{money(selectedInvoice.tax)}</span></div>
                    <div className="receipt-total"><strong>{tUI('Total')}</strong><strong>{money(selectedInvoice.total)}</strong></div>
                </div>
                <div className="receipt-footer">{tUI(selectedInvoice.paymentMethod || 'Pay at cafe')}<br />{tUI('Made with care')}</div>
                <div className="customer-invoice-actions no-print">
                    {selectedInvoiceBotUrl && <a className="button button-primary button-wide" href={selectedInvoiceBotUrl} onClick={() => {
                        const text = buildTextRef.current(selectedInvoice);
                        if (text) navigator.clipboard?.writeText(text).catch(() => {});
                    }}>{tUI('Open our Telegram bot')} ↗</a>}
                    <div className="customer-invoice-action-row">
                        <button type="button" className="button button-outline" onClick={() => copyOrderDetails(selectedInvoice)}>{tUI('Copy order details')}</button>
                        <button type="button" className="button button-outline" onClick={() => window.print()}>{tUI('Print receipt')}</button>
                    </div>
                </div>
            </section>
        </div>}
        <footer className="customer-order-footer no-print">Goodday Cafe <span>·</span> {tUI('Made with care')}</footer>
    </main>;
}
