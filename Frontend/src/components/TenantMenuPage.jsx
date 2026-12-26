import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Minus, Plus, Search, ShoppingBag, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { api, assetUrl } from '../services/api';
import { CategoryFilterBar, CurrencySwitch, LanguageSwitch, Logo, PRODUCT_PAGE_SIZE, ProductCard, ProductPagination, ThemeSwitch, usePaginatedItems } from './common';

export default function TenantMenuPage({ slug, tableCode, app }) {
    const {
        language, currency, changeCurrency, tUI, changeLanguage, theme, changeTheme,
        translate
    } = app;

    const [loading, setLoading] = useState(true);
    const [blockedError, setBlockedError] = useState(null);
    const [shop, setShop] = useState(null);
    const [tableOrderingEnabled, setTableOrderingEnabled] = useState(false);
    const [products, setProducts] = useState([]);
    const [categoryRecords, setCategoryRecords] = useState([]);
    const [slides, setSlides] = useState([]);
    const [taxRate, setTaxRate] = useState(10);
    const [exchangeRate, setExchangeRate] = useState(4000);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('All');
    const [cart, setCart] = useState([]);
    const [cartOpen, setCartOpen] = useState(false);
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [confirmation, setConfirmation] = useState(null);
    const [orderError, setOrderError] = useState('');
    const menuTopRef = useRef(null);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setBlockedError(null);
        api.get(`/m/${encodeURIComponent(slug)}`)
            .then(res => {
                if (!active) return;
                setShop(res.shop || null);
                setTableOrderingEnabled(Boolean(res.tableOrderingEnabled));
                setProducts(res.products || []);
                setCategoryRecords(res.categories || []);
                setSlides(res.slides || []);
                setTaxRate(Number(res.settings?.taxRate ?? 10));
                setExchangeRate(Number(res.settings?.exchangeRate ?? res.shop?.exchangeRate ?? 4000));
            })
            .catch(error => {
                if (!active) return;
                setBlockedError({
                    status: error.status,
                    code: error.code,
                    message: error.message || 'Unable to load shop menu.'
                });
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [slug]);

    const categories = useMemo(() => categoryRecords.map(item => item.name), [categoryRecords]);
    const filteredProducts = useMemo(() => {
        const q = search.trim().toLowerCase();
        return products.filter(p => {
            if (category !== 'All' && p.category !== category) return false;
            if (!q) return true;
            return `${p.name} ${p.category} ${p.description || ''}`.toLowerCase().includes(q);
        });
    }, [products, category, search]);

    const productPage = usePaginatedItems(filteredProducts, `${category}|${search}`, PRODUCT_PAGE_SIZE);
    const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = Math.round(cart.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100;
    const tax = Math.round(subtotal * Number(taxRate)) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;
    const shopMoney = amount => {
        const value = Number(amount || 0);
        const safeValue = Number.isFinite(value) ? value : 0;
        if (currency === 'KHR') {
            const rate = Number(exchangeRate);
            return `៛${Math.round(safeValue * (Number.isFinite(rate) && rate > 0 ? rate : 4000)).toLocaleString('en-US')}`;
        }
        return safeValue.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    };

    function addToCart(product) {
        if (!product?.available) return;
        const unitPrice = Number(product.salePrice ?? product.price ?? 0);
        setCart(previous => {
            const existing = previous.find(item => item.id === product.id);
            if (existing) {
                return previous.map(item => item.id === product.id ? { ...item, quantity: item.quantity + 1, price: unitPrice } : item);
            }
            return [...previous, {
                id: product.id,
                name: product.name,
                image: product.image,
                price: unitPrice,
                quantity: 1
            }];
        });
    }

    function changeQuantity(item, delta) {
        setCart(previous => previous
            .map(entry => entry.id === item.id ? { ...entry, quantity: entry.quantity + delta } : entry)
            .filter(entry => entry.quantity > 0));
    }

    async function submitOrder(event) {
        event.preventDefault();
        if (!cart.length || submitting) return;
        setSubmitting(true);
        setOrderError('');
        try {
            const res = await api.post(`/m/${encodeURIComponent(slug)}/orders`, {
                customerName: customerName.trim() || (tableCode ? `Table ${tableCode}` : 'Guest'),
                customerPhone: customerPhone.trim() || undefined,
                tableCode: tableCode && tableOrderingEnabled ? tableCode : undefined,
                clientRequestId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                items: cart.map(item => ({ id: item.id, quantity: item.quantity }))
            });
            setConfirmation(res);
            setCart([]);
            setCartOpen(false);
        } catch (error) {
            setOrderError(error.message || 'Could not submit your order.');
        } finally {
            setSubmitting(false);
        }
    }

    if (loading) {
        return <main className="customer-order-shell saas-tenant-state"><p>{tUI('Loading menu...')}</p></main>;
    }

    if (blockedError) {
        return (
            <main className="customer-order-shell saas-tenant-state">
                <section className="panel-card saas-blocked-card">
                    <Logo />
                    <h1>{blockedError.status === 404 ? tUI('Shop not found') : tUI('Menu temporarily unavailable')}</h1>
                    <p>{blockedError.message}</p>
                </section>
            </main>
        );
    }

    if (confirmation) {
        return (
            <main className="customer-order-shell saas-tenant-state">
                <section className="customer-order-success panel-card">
                    <CheckCircle2 size={46} className="saas-success-icon" />
                    <span className="eyebrow">{tUI('ORDER RECEIVED')}</span>
                    <h1>{confirmation.shopName}</h1>
                    <p>
                        {tUI('Invoice')}: <strong>{confirmation.invoice}</strong>
                        {confirmation.tableCode ? <> · {tUI('Table')} <strong>{confirmation.tableCode}</strong></> : null}
                    </p>
                    <p className="muted-copy">{tUI('Total')}: <strong>{shopMoney(confirmation.total)}</strong></p>
                    <button type="button" className="button button-primary" onClick={() => setConfirmation(null)}>
                        {tUI('Back to menu')}
                    </button>
                </section>
            </main>
        );
    }

    return (
        <main className="customer-order-shell">
            <header className="customer-order-header no-print">
                <div className="saas-tenant-brand">
                    {shop?.logoUrl ? (
                        <img src={shop.logoUrl} alt={shop.name || slug} className="saas-tenant-logo" />
                    ) : (
                        <span className="brand-mark" aria-hidden="true">
                            {(shop?.name || slug || 'S').trim().charAt(0).toUpperCase()}
                        </span>
                    )}
                    <div>
                        <strong>{shop?.name || slug}</strong>
                        {tableCode && (
                            <span className={`saas-table-pill${tableOrderingEnabled ? ' is-pro' : ''}`}>
                                <UtensilsCrossed size={12} /> {tUI('Table')} {tableCode.toUpperCase()}
                            </span>
                        )}
                    </div>
                </div>
                <div className="customer-header-controls">
                    <CurrencySwitch currency={currency} onChange={changeCurrency} label={tUI('Currency')} />
                    <LanguageSwitch language={language} onChange={changeLanguage} />
                    <ThemeSwitch theme={theme} onChange={changeTheme} label={tUI(theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} />
                    <button
                        type="button"
                        className={`customer-cart-button customer-cart-header-btn${cartCount > 0 ? ' has-items' : ''}`}
                        onClick={() => setCartOpen(true)}
                        aria-label={`${tUI('Your order')} (${cartCount})`}
                    >
                        <ShoppingBag size={19} strokeWidth={1.85} />
                        {cartCount > 0 && <span className="customer-cart-badge">{cartCount}</span>}
                    </button>
                </div>
            </header>

            {slides.length > 0 && (
                <section className="saas-slides-strip no-print">
                    {slides.map(slide => (
                        <a
                            key={slide.id}
                            href={slide.linkUrl || undefined}
                            target={slide.linkUrl ? '_blank' : undefined}
                            rel={slide.linkUrl ? 'noreferrer' : undefined}
                            className="saas-slide-card"
                        >
                            <img src={slide.imageUrl} alt={slide.title} />
                            <span>{slide.title}</span>
                        </a>
                    ))}
                </section>
            )}

            <section className="customer-order-content no-print" ref={menuTopRef}>
                {tableCode && !tableOrderingEnabled && (
                    <div className="notice saas-table-readonly-note">
                        {tUI('Table QR ordering is a Pro feature. Please show your selected items to the cashier to order.')}
                    </div>
                )}

                <div className="menu-tools customer-menu-tools">
                    <div className="search-wrap">
                        <Search className="search-icon" size={18} strokeWidth={1.85} />
                        <input
                            type="search"
                            value={search}
                            onChange={event => setSearch(event.target.value)}
                            placeholder={tUI('Search...')}
                        />
                    </div>
                    <CategoryFilterBar
                        categories={categories}
                        categoryRecords={categoryRecords}
                        products={products}
                        category={category}
                        onSelect={setCategory}
                        allLabel={tUI('Everything')}
                        getLabel={item => translate(item)}
                        ariaLabel={tUI('Filter category')}
                    />
                </div>

                <div className="product-grid customer-product-grid">
                    {productPage.pagedItems.map(product => (
                        <ProductCard
                            key={product.id}
                            product={product}
                            onAdd={addToCart}
                            unavailableLabel={tUI('Sold out')}
                            language={language}
                            translate={translate}
                            money={shopMoney}
                            compact
                        />
                    ))}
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
                    <div className="customer-cart-backdrop" role="dialog" aria-modal="true" onClick={() => setCartOpen(false)}>
                        <aside className="order-panel customer-cart-drawer" onClick={e => e.stopPropagation()}>
                            <button type="button" className="customer-cart-close" onClick={() => setCartOpen(false)} aria-label={tUI('Close')}>
                                <X size={18} />
                            </button>
                            <div className="order-panel-head">
                                <h2>{tUI('YOUR ORDER')}</h2>
                                <div className="order-panel-head-actions">
                                    {cart.length > 0 && (
                                        <button type="button" className="cart-clear-button button-danger-soft" onClick={() => setCart([])}>
                                            <Trash2 size={16} />
                                        </button>
                                    )}
                                    <span className="item-count">{cartCount}</span>
                                </div>
                            </div>

                            {cart.length > 0 ? (
                                <div className="cart-items">
                                    {cart.map(item => (
                                        <div className="cart-item" key={item.id}>
                                            <img src={assetUrl(item.image)} alt="" />
                                            <div className="cart-item-copy">
                                                <strong>{translate(item.name)}</strong>
                                                <span>{shopMoney(item.price)}</span>
                                            </div>
                                            <div className="quantity-control">
                                                <button type="button" onClick={() => changeQuantity(item, -1)}><Minus size={14} /></button>
                                                <span>{item.quantity}</span>
                                                <button type="button" onClick={() => changeQuantity(item, 1)}><Plus size={14} /></button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="cart-empty"><strong>{tUI('Empty cart')}</strong></div>
                            )}

                            <div className="order-summary digital-menu-summary">
                                <div className="summary-row"><span>{tUI('Subtotal')}</span><span>{shopMoney(subtotal)}</span></div>
                                <div className="summary-row"><span>{tUI('Tax')} ({taxRate}%)</span><span>{shopMoney(tax)}</span></div>
                                <div className="summary-total"><strong>{tUI('Total')}</strong><strong>{shopMoney(total)}</strong></div>
                            </div>

                            {tableOrderingEnabled && cart.length > 0 ? (
                                <form className="saas-tenant-order-form" onSubmit={submitOrder}>
                                    <label className="field-label">
                                        {tUI('Your name')}
                                        <input className="text-field" value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder={tableCode ? `Table ${tableCode}` : tUI('Name')} required={!tableCode} />
                                    </label>
                                    <label className="field-label">
                                        {tUI('Phone (optional)')}
                                        <input className="text-field" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} />
                                    </label>
                                    {orderError && <p className="field-error">{orderError}</p>}
                                    <button type="submit" className="button button-primary button-wide" disabled={submitting}>
                                        {submitting ? tUI('Placing order...') : `${tUI('Send Order')} · ${shopMoney(total)}`}
                                    </button>
                                </form>
                            ) : (
                                <div className="digital-menu-note" role="note">
                                    <strong>{tUI('Show to cashier to order')}</strong>
                                </div>
                            )}
                        </aside>
                    </div>
                )}
            </section>

            <button
                type="button"
                className={`customer-mobile-cart-bar no-print${cartCount > 0 ? ' has-items' : ' is-empty'}`}
                onClick={() => setCartOpen(true)}
            >
                <ShoppingBag size={19} />
                <span className="customer-mobile-cart-label">{tUI('Cart')}</span>
                <span className="customer-mobile-cart-count">{cartCount}</span>
                <strong className="customer-mobile-cart-total">{shopMoney(total)}</strong>
            </button>

            <footer className="customer-order-footer no-print">{shop?.name || slug} <span>·</span> {tUI('Made with care')}</footer>
        </main>
    );
}
