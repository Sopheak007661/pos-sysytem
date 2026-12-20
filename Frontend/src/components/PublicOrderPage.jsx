import React, { useEffect, useRef, useState } from 'react';
import { Logo, LanguageSwitch, CurrencySwitch, ProductCard, ThemeSwitch } from './common';
import Cart from './Cart';

export default function PublicOrderPage({ app }) {
    const {
        onlineConfirmation, language, currency, changeCurrency, tUI, changeLanguage,
        getTelegramBotUrl, buildTelegramOrderText, notify, filteredProducts, addToCart, translate, money,
        search, setSearch, category, setCategory, categories, categoriesLabel, products, cartCount
    } = app;
    const [cartOpen, setCartOpen] = useState(false);
    const redirectedOrderRef = useRef(null);
    const buildTextRef = useRef(buildTelegramOrderText);
    buildTextRef.current = buildTelegramOrderText;
    const botUrl = onlineConfirmation ? getTelegramBotUrl(onlineConfirmation) : '';

    function copyOrderDetails() {
        const text = buildTextRef.current(onlineConfirmation);
        if (!text) return;
        navigator.clipboard?.writeText(text)
            .then(() => notify?.(tUI('Order details copied.')))
            .catch(() => {});
    }

    useEffect(() => {
        if (!onlineConfirmation) {
            redirectedOrderRef.current = null;
            return undefined;
        }
        setCartOpen(false);
        if (!botUrl) return undefined;
        const orderKey = onlineConfirmation.invoice || onlineConfirmation.id || 'confirmed';
        if (redirectedOrderRef.current === orderKey) return undefined;
        const text = buildTextRef.current(onlineConfirmation);
        if (text) navigator.clipboard?.writeText(text).catch(() => {});
        const timer = window.setTimeout(() => {
            redirectedOrderRef.current = orderKey;
            window.location.assign(botUrl);
        }, 700);
        return () => window.clearTimeout(timer);
    }, [onlineConfirmation, botUrl]);

    useEffect(() => {
        if (!cartOpen) return undefined;
        const onKeyDown = event => {
            if (event.key === 'Escape') setCartOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [cartOpen]);

    return <main className="customer-order-shell">
        {app.notice && <div className="toast-message" role="status">{tUI(app.notice)}</div>}
        <header className="customer-order-header">
            <a href="?order=online"><Logo /></a>
            <span>{tUI('Order a little happiness')}</span>
            <div className="customer-header-controls">
                <CurrencySwitch currency={currency} onChange={changeCurrency} label={tUI('Currency')} />
                <LanguageSwitch language={language} onChange={changeLanguage} />
                <ThemeSwitch theme={app.theme} onChange={app.changeTheme} label={tUI(app.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} />
                {!onlineConfirmation && <button
                    type="button"
                    className={`customer-cart-button${cartCount > 0 ? ' has-items' : ''}`}
                    onClick={() => setCartOpen(true)}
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
            ? <section className="customer-order-success">
                <span className="success-mark">✓</span>
                <span className="eyebrow">{tUI('ORDER RECEIVED')}</span>
                <h1>{language === 'km' ? `សូមអរគុណ, ${onlineConfirmation.customerName}!` : `Thanks, ${onlineConfirmation.customerName}!`}</h1>
                <p>{onlineConfirmation.invoice ? <><strong>{onlineConfirmation.invoice}</strong> {tUI('has been sent to the cafe.')}</> : tUI('has been sent to the cafe.')}</p>
                {botUrl ? <>
                    <p className="muted-copy">{tUI('Redirecting to our Telegram bot...')} {tUI('Opens our Telegram bot directly without selecting a chat.')}</p>
                    <div className="customer-success-actions">
                        <a className="button button-primary" href={botUrl} onClick={() => {
                            const text = buildTelegramOrderText(onlineConfirmation);
                            if (text) navigator.clipboard?.writeText(text).catch(() => {});
                        }}>{tUI('Open our Telegram bot')} ↗</a>
                        <button type="button" className="button button-outline" onClick={copyOrderDetails}>{tUI('Copy order details')}</button>
                    </div>
                </> : <p className="muted-copy">{tUI('Telegram bot username is not configured yet.')}</p>}
                <a className="text-button customer-back-link" href="?order=online">{tUI('Place another order')}</a>
            </section>
            : <section className="customer-order-content">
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
        <footer className="customer-order-footer">Goodday Cafe <span>·</span> {tUI('Made with care')}</footer>
    </main>;
}
