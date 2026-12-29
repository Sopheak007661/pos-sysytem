import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coffee, QrCode, Search, ShoppingBag, X } from 'lucide-react';
import { CategoryFilterBar, POS_PRODUCT_PAGE_SIZE, ProductCard, ProductPagination, usePaginatedItems } from './common';
import Cart from './Cart';
import { parseProductQrValue } from '../utils/productQr';
import { parseLoyaltyQrValue } from '../utils/loyaltyQr';
import { playLoyaltyVerifySound, playProductScanSound, playScanErrorSound, unlockAudio } from '../utils/sound';

const ProductQrScanner = lazy(() => import('./ProductQrScanner'));

export default function PosPage({ app }) {
    const { tUI, language, search, setSearch, categories, categoryRecords, category, setCategory, products, categoriesLabel,
        filteredProducts, addToCart, translate, money, cartCount, total, notify, lookupLoyaltyCard } = app;
    const [cartOpen, setCartOpen] = useState(false);
    const [scannerOpen, setScannerOpen] = useState(false);
    const scannerInputRef = useRef({ lastKeyAt: 0, buffer: '', idleTimer: null });
    const scanProductRef = useRef(null);
    const menuTopRef = useRef(null);
    const productPage = usePaginatedItems(filteredProducts, `${category}|${search}`, POS_PRODUCT_PAGE_SIZE);

    useEffect(() => {
        if (cartCount === 0) setCartOpen(false);
    }, [cartCount]);

    function addScannedProduct(decodedText) {
        const rawText = String(decodedText || '').trim();
        const lowerText = rawText.toLowerCase();
        if (lowerText.startsWith('goodday-points:') || /^gd-[a-z0-9]{4,}$/i.test(rawText)) {
            const loyaltyCode = parseLoyaltyQrValue(rawText);
            if (loyaltyCode && lookupLoyaltyCard) {
                lookupLoyaltyCard(loyaltyCode)
                    .then(card => {
                        if (card?.hasExpiredPromotion || card?.expiredRewards?.length > 0) {
                            playScanErrorSound();
                        } else {
                            playLoyaltyVerifySound();
                            notify(`${tUI('Save points card verified')}: ${card.name}`);
                        }
                    })
                    .catch(error => {
                        playScanErrorSound();
                        notify(tUI(error.message));
                    });
                return { message: 'Verifying save points card...', tone: 'success' };
            }
            playScanErrorSound();
            return { message: 'This is not a save points QR code.', tone: 'error' };
        }
        const productId = parseProductQrValue(decodedText);
        const barcode = String(decodedText || '').trim();
        const barcodesToMatch = barcode.length === 12 ? [barcode, `0${barcode}`] : [barcode];
        const product = products.find(item => productId
            ? String(item.id) === productId
            : barcodesToMatch.includes(String(item.barcode || '')));
        if (!product?.available) {
            playScanErrorSound();
            return {
                message: productId || /^\d{8,14}$/.test(barcode)
                    ? 'Product not found or unavailable.'
                    : 'This is not a Goodday product QR code or barcode.',
                tone: 'error'
            };
        }

        addToCart(product);
        setCartOpen(true);
        playProductScanSound();
        return { message: 'Product added to cart.', tone: 'success' };
    }

    scanProductRef.current = addScannedProduct;

    useEffect(() => {
        function processKeyboardScan() {
            const input = scannerInputRef.current;
            if (input.idleTimer !== null) window.clearTimeout(input.idleTimer);
            input.idleTimer = null;
            const barcode = input.buffer;
            input.buffer = '';
            if (barcode.length < 8) return;

            unlockAudio();
            const result = scanProductRef.current(barcode);
            if (result?.message === 'Product added to cart.') setSearch('');
        }

        function handleScannerKey(event) {
            const now = Date.now();
            const input = scannerInputRef.current;
            if (now - input.lastKeyAt > 100) input.buffer = '';
            input.lastKeyAt = now;
            if (event.key === 'Enter') {
                if (input.buffer.length >= 8) event.preventDefault();
                processKeyboardScan();
                return;
            }
            if (event.key.length === 1) {
                input.buffer += event.key;
                if (input.idleTimer !== null) window.clearTimeout(input.idleTimer);
                input.idleTimer = window.setTimeout(processKeyboardScan, 150);
            }
        }
        window.addEventListener('keydown', handleScannerKey);
        return () => {
            window.removeEventListener('keydown', handleScannerKey);
            if (scannerInputRef.current.idleTimer !== null) window.clearTimeout(scannerInputRef.current.idleTimer);
        };
    }, []);

    function openQrScanner() {
        unlockAudio();
        setScannerOpen(true);
    }

    return <section className="pos-page">
        <div className="pos-layout"><div className="menu-panel" ref={menuTopRef}>
            <div className="menu-tools"><div className="pos-search-row"><div className="search-wrap"><Search className="search-icon" size={18} strokeWidth={1.85} aria-hidden="true" /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Search...')} aria-label={tUI('Search products')} /></div><button type="button" className="button button-utility pos-scan-button" onClick={openQrScanner} title={tUI('Scan product QR or barcode')} aria-label={tUI('Scan product QR or barcode')}><QrCode size={18} strokeWidth={1.85} aria-hidden="true" /><span>{tUI('Scan')}</span></button></div>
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
            <div className="product-grid pos-product-grid">{productPage.pagedItems.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} translate={translate} money={money} compact hideAddButton />)}
                {!filteredProducts.length && <div className="empty-state"><span className="empty-state-icon" aria-hidden="true"><Coffee size={32} strokeWidth={1.75} /></span><h3>{tUI('Nothing brewing here')}</h3><p>{tUI('Try a different search or category.')}</p></div>}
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
        </div><aside className="order-panel pos-desktop-cart"><Cart app={app} /></aside></div>
        <button className="pos-cart-trigger" type="button" onClick={() => setCartOpen(true)} aria-label={`${tUI('View cart')}, ${cartCount} ${tUI('items')}`}>
            <ShoppingBag size={18} strokeWidth={1.9} aria-hidden="true" />
            <span>{tUI('Cart')}</span>
            <span className="pos-cart-count">{cartCount}</span>
            <strong>{money(total)}</strong>
        </button>
        {cartOpen && createPortal(<div className="pos-cart-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setCartOpen(false); }}>
            <aside className="pos-cart-sheet order-panel" role="dialog" aria-modal="true" aria-label={tUI('Your order')}>
                <button className="pos-cart-close" type="button" onClick={() => setCartOpen(false)} aria-label={tUI('Close cart')}><X size={18} strokeWidth={2} aria-hidden="true" /></button>
                <Cart app={app} />
            </aside>
        </div>, document.body)}
        {scannerOpen && createPortal(<Suspense fallback={<div className="modal-backdrop qr-modal-backdrop"><section className="modal-card qr-scanner-modal">{tUI('Loading')}</section></div>}>
            <ProductQrScanner tUI={tUI} onScan={addScannedProduct} onClose={() => setScannerOpen(false)} onError={message => notify(message || 'Unable to stop the QR scanner.')} />
        </Suspense>, document.body)}
    </section>;
}
