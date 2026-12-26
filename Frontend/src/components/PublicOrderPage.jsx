import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, ExternalLink, FileText, History, Printer, Search, ShoppingBag, Store, Trash2, X } from 'lucide-react';
import { CategoryFilterBar, CurrencySwitch, LanguageSwitch, Logo, PRODUCT_PAGE_SIZE, ProductCard, ProductPagination, ThemeSwitch, usePaginatedItems } from './common';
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
        getTelegramBotUrl, notify, filteredProducts, addToCart, translate, money,
        search, setSearch, category, setCategory, categories, categoryRecords, categoriesLabel, products, cartCount, total, taxRate
    } = app;
    const [cartOpen, setCartOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState(null);
    const [orderHistory, setOrderHistory] = useState(() => loadOrderHistory());
    const menuTopRef = useRef(null);
    const productPage = usePaginatedItems(filteredProducts, `${category}|${search}`, PRODUCT_PAGE_SIZE);
    const botUrl = onlineConfirmation ? getTelegramBotUrl(onlineConfirmation) : '';
    const selectedInvoiceBotUrl = selectedInvoice ? getTelegramBotUrl(selectedInvoice) : '';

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
        if (!onlineConfirmation) return;
        setCartOpen(false);
        setOrderHistory(previous => upsertOrderHistory(previous, onlineConfirmation));
    }, [onlineConfirmation]);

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
                <a className="button button-utility button-small" href={app.windowPath || '/'} title={tUI('POS')} aria-label={tUI('POS')}><Store size={15} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('POS')}</span></a>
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
                    <History size={19} strokeWidth={1.85} aria-hidden="true" />
                    {orderHistory.length > 0 && <span className="customer-history-badge">{orderHistory.length}</span>}
                </button>
                {!onlineConfirmation && <button
                    type="button"
                    className={`customer-cart-button customer-cart-header-btn${cartCount > 0 ? ' has-items' : ''}`}
                    onClick={() => { setHistoryOpen(false); setCartOpen(true); }}
                    aria-label={`${tUI('Your order')} (${cartCount})`}
                    title={tUI('Your order')}
                >
                    <ShoppingBag size={19} strokeWidth={1.85} aria-hidden="true" />
                    {cartCount > 0 && <span className="customer-cart-badge">{cartCount}</span>}
                </button>}
            </div>
        </header>
        {onlineConfirmation
            ? <section className="customer-order-success no-print">
                <span className="success-mark" aria-hidden="true"><CheckCircle2 size={32} strokeWidth={1.85} /></span>
                <span className="eyebrow">{tUI('ORDER RECEIVED')}</span>
                <h1>{language === 'km' ? `សូមអរគុណ, ${onlineConfirmation.customerName}!` : `Thanks, ${onlineConfirmation.customerName}!`}</h1>
                <p>{onlineConfirmation.invoice ? <strong>{onlineConfirmation.invoice}</strong> : null}</p>
                {botUrl ? <>
                    <div className="customer-success-actions">
                        <a className="button button-primary" href={botUrl} target="_blank" rel="noreferrer"><ExternalLink size={17} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('Telegram Bot')}</span></a>
                        <button type="button" className="button button-utility" onClick={() => setSelectedInvoice(onlineConfirmation)}><FileText size={17} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('Invoice')}</span></button>
                    </div>
                </> : <>
                    <div className="customer-success-actions">
                        <button type="button" className="button button-primary" onClick={() => setSelectedInvoice(onlineConfirmation)}><FileText size={17} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('Invoice')}</span></button>
                    </div>
                </>}
                <a className="text-button customer-back-link" href="?order=online">{tUI('New Order')}</a>
            </section>
            : <section className="customer-order-content no-print" ref={menuTopRef}>
                <div className="menu-tools customer-menu-tools">
                    <div className="search-wrap">
                        <Search className="search-icon" size={18} strokeWidth={1.85} aria-hidden="true" />
                        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Search...')} aria-label={tUI('Search products')} />
                    </div>
                    <CategoryFilterBar
                        categories={categories}
                        categoryRecords={categoryRecords}
                        products={products}
                        category={category}
                        onSelect={setCategory}
                        allLabel={tUI('Everything')}
                        getLabel={categoriesLabel}
                        ariaLabel={tUI('Filter category')}
                    />
                </div>
                <div className="product-grid customer-product-grid">
                    {productPage.pagedItems.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} translate={translate} money={money} compact />)}
                    {!filteredProducts.length && <div className="empty-state"><h3>{tUI('Nothing brewing here')}</h3><p>{tUI('Try a different search or category.')}</p></div>}
                </div>
                <ProductPagination
                    page={productPage.page}
                    lastPage={productPage.lastPage}
                    total={productPage.total}
                    from={productPage.from}
                    to={productPage.to}
                    onPageChange={productPage.setPage}
                    tUI={tUI}
                    scrollTargetRef={menuTopRef}
                />
                {cartOpen && <div className="customer-cart-backdrop" role="dialog" aria-modal="true" aria-label={tUI('Your order')} onClick={() => setCartOpen(false)}>
                    <aside className="order-panel customer-cart-drawer" onClick={event => event.stopPropagation()}>
                        <button type="button" className="customer-cart-close" onClick={() => setCartOpen(false)} aria-label={tUI('Close')}><X size={18} strokeWidth={2} aria-hidden="true" /></button>
                        <Cart app={app} customer />
                    </aside>
                </div>}
            </section>}
        {historyOpen && <div className="customer-cart-backdrop no-print" role="dialog" aria-modal="true" aria-label={tUI('Order history')} onClick={() => setHistoryOpen(false)}>
            <aside className="order-panel customer-cart-drawer customer-history-drawer" onClick={event => event.stopPropagation()}>
                <button type="button" className="customer-cart-close" onClick={() => setHistoryOpen(false)} aria-label={tUI('Close')}><X size={18} strokeWidth={2} aria-hidden="true" /></button>
                <div className="order-panel-head">
                    <h2>{tUI('Order history')}</h2>
                    {orderHistory.length > 0 && <div className="order-panel-head-actions">
                        <button type="button" className="cart-clear-button button-danger-soft" onClick={clearOrderHistory} aria-label={tUI('Clear')} title={tUI('Clear')}>
                            <Trash2 size={16} strokeWidth={1.85} aria-hidden="true" />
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
                                <span className="customer-history-view icon-text-inline"><span>{tUI('Invoice')}</span><ArrowRight size={13} strokeWidth={2} aria-hidden="true" /></span>
                            </div>
                        </button>;
                    })}
                </div> : <div className="cart-empty">
                    <span className="empty-cup" aria-hidden="true"><Clock size={26} strokeWidth={1.75} /></span>
                    <strong>{tUI('No orders yet')}</strong>
                </div>}
            </aside>
        </div>}
        {selectedInvoice && <div className="modal-backdrop receipt-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedInvoice(null); }}>
            <section className="receipt-card" role="dialog" aria-modal="true" aria-label={tUI('Order invoice')}>
                <div className="receipt-top"><Logo /><button type="button" className="icon-button no-print" onClick={() => setSelectedInvoice(null)} aria-label={tUI('Close')}><X size={18} strokeWidth={2} aria-hidden="true" /></button></div>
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
                        <span>{item.quantity} × {translate(item.name)}{item.promotionName && <small className="receipt-promotion-note">{item.promotionName} · -{item.discountPercent}%</small>}</span>
                        <strong>{money(Number(item.price) * Number(item.quantity))}</strong>
                    </div>)}
                </div>
                <div className="receipt-totals">
                    <div><span>{tUI('Subtotal')}</span><span>{money(selectedInvoice.subtotal)}</span></div>
                    <div><span>{tUI('Tax')} ({taxRate}%)</span><span>{money(selectedInvoice.tax)}</span></div>
                    <div className="receipt-total"><strong>{tUI('Total')}</strong><strong>{money(selectedInvoice.total)}</strong></div>
                </div>
                <div className="receipt-footer">{tUI(selectedInvoice.paymentMethod || 'Pay at cafe')}</div>
                <div className="customer-invoice-actions no-print">
                    {selectedInvoiceBotUrl && <a className="button button-primary button-wide" href={selectedInvoiceBotUrl} target="_blank" rel="noreferrer"><ExternalLink size={17} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('Telegram Bot')}</span></a>}
                    <button type="button" className="button button-utility button-wide" onClick={() => window.print()}><Printer size={17} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('Print')}</span></button>
                </div>
            </section>
        </div>}
        {!onlineConfirmation && <button
            type="button"
            className={`customer-mobile-cart-bar no-print${cartCount > 0 ? ' has-items' : ' is-empty'}`}
            onClick={() => { setHistoryOpen(false); setCartOpen(true); }}
            aria-label={`${tUI('Your order')}, ${cartCount} ${tUI('items')}`}
        >
            <ShoppingBag size={19} strokeWidth={2} aria-hidden="true" />
            <span className="customer-mobile-cart-label">{tUI('Cart')}</span>
            <span className="customer-mobile-cart-count">{cartCount}</span>
            <strong className="customer-mobile-cart-total">{money(total)}</strong>
        </button>}
        <footer className="customer-order-footer no-print">Goodday Cafe <span>·</span> {tUI('Made with care')}</footer>
    </main>;
}
