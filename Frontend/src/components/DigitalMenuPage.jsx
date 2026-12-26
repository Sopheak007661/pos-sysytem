import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { assetUrl } from '../services/api';
import { CategoryFilterBar, CurrencySwitch, LanguageSwitch, Logo, PRODUCT_PAGE_SIZE, ProductCard, ProductPagination, ThemeSwitch, usePaginatedItems } from './common';

export default function DigitalMenuPage({ app }) {
    const {
        language, currency, changeCurrency, tUI, changeLanguage, theme, changeTheme,
        filteredProducts, translate, money,
        search, setSearch, category, setCategory, categories, categoryRecords, categoriesLabel, products, taxRate
    } = app;

    // Temporary in-memory cart only — never stored in localStorage, database, or history.
    const [viewCart, setViewCart] = useState([]);
    const [cartOpen, setCartOpen] = useState(false);
    const menuTopRef = useRef(null);
    const productPage = usePaginatedItems(filteredProducts, `${category}|${search}`, PRODUCT_PAGE_SIZE);

    const cartCount = viewCart.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = Math.round(viewCart.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100;
    const tax = Math.round(subtotal * Number(taxRate ?? 0)) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;

    function addToViewCart(product) {
        if (!product?.available) return;
        const unitPrice = Number(product.salePrice ?? product.price ?? 0);
        setViewCart(previous => {
            const existing = previous.find(item => item.id === product.id);
            if (existing) {
                return previous.map(item => item.id === product.id
                    ? { ...item, quantity: item.quantity + 1, price: unitPrice }
                    : item);
            }
            return [...previous, {
                id: product.id,
                name: product.name,
                image: product.image,
                price: unitPrice,
                originalPrice: Number(product.price ?? unitPrice),
                promotionName: product.promotion?.name ?? null,
                discountPercent: product.promotion?.discountPercent ?? null,
                quantity: 1
            }];
        });
    }

    function changeQuantity(item, delta) {
        setViewCart(previous => previous
            .map(entry => entry.id === item.id ? { ...entry, quantity: entry.quantity + delta } : entry)
            .filter(entry => entry.quantity > 0));
    }

    function removeItem(item) {
        setViewCart(previous => previous.filter(entry => entry.id !== item.id));
    }

    function clearViewCart() {
        setViewCart([]);
    }

    useEffect(() => {
        if (!cartOpen) return undefined;
        const onKeyDown = event => {
            if (event.key === 'Escape') setCartOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [cartOpen]);

    return <main className="customer-order-shell">
        <header className="customer-order-header no-print">
            <a href="?menu=digital"><Logo /></a>
            <span>{tUI('Digital Menu')}</span>
            <div className="customer-header-controls">
                <CurrencySwitch currency={currency} onChange={changeCurrency} label={tUI('Currency')} />
                <LanguageSwitch language={language} onChange={changeLanguage} />
                <ThemeSwitch theme={theme} onChange={changeTheme} label={tUI(theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} />
                <button
                    type="button"
                    className={`customer-cart-button customer-cart-header-btn${cartCount > 0 ? ' has-items' : ''}`}
                    onClick={() => setCartOpen(true)}
                    aria-label={`${tUI('Your order')} (${cartCount})`}
                    title={tUI('Your order')}
                >
                    <ShoppingBag size={19} strokeWidth={1.85} aria-hidden="true" />
                    {cartCount > 0 && <span className="customer-cart-badge">{cartCount}</span>}
                </button>
            </div>
        </header>

        <section className="customer-order-content no-print" ref={menuTopRef}>
            <div className="menu-tools customer-menu-tools">
                <div className="search-wrap">
                    <Search className="search-icon" size={18} strokeWidth={1.85} aria-hidden="true" />
                    <input
                        type="search"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder={tUI('Search...')}
                        aria-label={tUI('Search products')}
                    />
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
                {productPage.pagedItems.map(product => (
                    <ProductCard
                        key={product.id}
                        product={product}
                        onAdd={addToViewCart}
                        unavailableLabel={tUI('Sold out')}
                        language={language}
                        translate={translate}
                        money={money}
                        compact
                    />
                ))}
                {!filteredProducts.length && (
                    <div className="empty-state">
                        <h3>{tUI('Nothing brewing here')}</h3>
                        <p>{tUI('Try a different search or category.')}</p>
                    </div>
                )}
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

            {cartOpen && (
                <div className="customer-cart-backdrop" role="dialog" aria-modal="true" aria-label={tUI('Your order')} onClick={() => setCartOpen(false)}>
                    <aside className="order-panel customer-cart-drawer" onClick={event => event.stopPropagation()}>
                        <button type="button" className="customer-cart-close" onClick={() => setCartOpen(false)} aria-label={tUI('Close')}>
                            <X size={18} strokeWidth={2} aria-hidden="true" />
                        </button>
                        <div className="order-panel-head">
                            <h2>{tUI('YOUR ORDER')}</h2>
                            <div className="order-panel-head-actions">
                                {viewCart.length > 0 && (
                                    <button
                                        type="button"
                                        className="cart-clear-button button-danger-soft"
                                        onClick={clearViewCart}
                                        aria-label={tUI('Clear')}
                                        title={tUI('Clear')}
                                    >
                                        <Trash2 size={16} strokeWidth={1.85} aria-hidden="true" />
                                    </button>
                                )}
                                <span className="item-count">{cartCount}</span>
                            </div>
                        </div>

                        {viewCart.length > 0 ? (
                            <div className="cart-items">
                                {viewCart.map(item => (
                                    <div className="cart-item" key={item.id}>
                                        <img src={assetUrl(item.image)} alt="" />
                                        <div className="cart-item-copy">
                                            <strong>{translate(item.name)}</strong>
                                            {item.promotionName ? (
                                                <>
                                                    <del className="cart-original-price">{money(item.originalPrice)}</del>
                                                    <span className="cart-sale-price">{money(item.price)}</span>
                                                    <small className="cart-promotion-label">{item.promotionName} · -{item.discountPercent}%</small>
                                                </>
                                            ) : (
                                                <span>{money(item.price)}</span>
                                            )}
                                        </div>
                                        <div className="quantity-control">
                                            <button type="button" aria-label={tUI('Remove one')} onClick={() => changeQuantity(item, -1)}>
                                                <Minus size={14} strokeWidth={2.2} aria-hidden="true" />
                                            </button>
                                            <span>{item.quantity}</span>
                                            <button type="button" aria-label={tUI('Add one')} onClick={() => changeQuantity(item, 1)}>
                                                <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
                                            </button>
                                        </div>
                                        <button
                                            type="button"
                                            className="cart-item-remove-button"
                                            aria-label={tUI('Remove item')}
                                            title={tUI('Remove item')}
                                            onClick={() => removeItem(item)}
                                        >
                                            <Trash2 size={15} strokeWidth={1.85} aria-hidden="true" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="cart-empty">
                                <span className="empty-cup" aria-hidden="true"><ShoppingBag size={26} strokeWidth={1.75} /></span>
                                <strong>{tUI('Empty cart')}</strong>
                            </div>
                        )}

                        <div className="order-summary digital-menu-summary">
                            <div className="summary-row"><span>{tUI('Subtotal')}</span><span>{money(subtotal)}</span></div>
                            <div className="summary-row"><span>{tUI('Tax')} <small>({taxRate}%)</small></span><span>{money(tax)}</span></div>
                            <div className="summary-total"><strong>{tUI('Total')}</strong><strong>{money(total)}</strong></div>
                        </div>

                        <div className="digital-menu-note" role="note">
                            <strong>{tUI('Show to cashier to order')}</strong>
                        </div>
                    </aside>
                </div>
            )}
        </section>

        <button
            type="button"
            className={`customer-mobile-cart-bar no-print${cartCount > 0 ? ' has-items' : ' is-empty'}`}
            onClick={() => setCartOpen(true)}
            aria-label={`${tUI('Your order')}, ${cartCount} ${tUI('items')}`}
        >
            <ShoppingBag size={19} strokeWidth={2} aria-hidden="true" />
            <span className="customer-mobile-cart-label">{tUI('Cart')}</span>
            <span className="customer-mobile-cart-count">{cartCount}</span>
            <strong className="customer-mobile-cart-total">{money(total)}</strong>
        </button>

        <footer className="customer-order-footer no-print">Goodday Cafe <span>·</span> {tUI('Made with care')}</footer>
    </main>;
}
