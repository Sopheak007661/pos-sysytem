import React from 'react';
import { Logo, LanguageSwitch, CurrencySwitch, ProductCard, ThemeSwitch } from './common';
import Cart from './Cart';

export default function PublicOrderPage({ app }) {
    const {
        onlineConfirmation, language, currency, changeCurrency, tUI, changeLanguage,
        shareOrder, filteredProducts, addToCart, translate, money,
        search, setSearch, category, setCategory, categories, categoriesLabel, products
    } = app;

    return <main className="customer-order-shell">
        {app.notice && <div className="toast-message" role="status">{tUI(app.notice)}</div>}
        <header className="customer-order-header">
            <a href="?order=online"><Logo /></a>
            <span>{tUI('Order a little happiness')}</span>
            <div className="customer-header-controls">
                <CurrencySwitch currency={currency} onChange={changeCurrency} label={tUI('Currency')} />
                <LanguageSwitch language={language} onChange={changeLanguage} />
                <ThemeSwitch theme={app.theme} onChange={app.changeTheme} label={tUI(app.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} />
            </div>
        </header>
        {onlineConfirmation
            ? <section className="customer-order-success">
                <span className="success-mark">✓</span>
                <span className="eyebrow">{tUI('ORDER RECEIVED')}</span>
                <h1>{language === 'km' ? `សូមអរគុណ, ${onlineConfirmation.customerName}!` : `Thanks, ${onlineConfirmation.customerName}!`}</h1>
                <p>{tUI('has been sent to the cafe.')}</p>
                <p className="muted-copy">{tUI('To alert the cafe in Telegram, tap below and choose your cafe bot in Telegram.')}</p>
                <button className="button button-primary" onClick={() => shareOrder(onlineConfirmation)}>{tUI('Message the cafe on Telegram')} ↗</button>
                <a className="text-button customer-back-link" href="?order=online">{tUI('Place another order')}</a>
            </section>
            : <section className="customer-order-content">
                <div className="page-heading">
                    <span className="eyebrow">{tUI('FRESH FROM OUR CAFE')}</span>
                    <h1>{tUI('Your favorites, delivered to the counter.')}</h1>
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
                <div className="customer-order-layout">
                    <div className="product-grid customer-product-grid">
                        {filteredProducts.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} translate={translate} money={money} />)}
                        {!filteredProducts.length && <div className="empty-state"><h3>{tUI('Nothing brewing here')}</h3><p>{tUI('Try a different search or category.')}</p></div>}
                    </div>
                    <aside className="order-panel customer-checkout"><Cart app={app} customer /></aside>
                </div>
            </section>}
        <footer className="customer-order-footer">Goodday Cafe <span>·</span> {tUI('Made with care')}</footer>
    </main>;
}
