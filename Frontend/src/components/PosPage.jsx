import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Coffee, QrCode, Search, ShoppingBag, X } from 'lucide-react';
import { CategoryFilterBar, ProductCard } from './common';
import Cart from './Cart';
import { parseProductQrValue } from '../utils/productQr';
import { parseLoyaltyQrValue } from '../utils/loyaltyQr';

const ProductQrScanner = lazy(() => import('./ProductQrScanner'));

export default function PosPage({ app }) {
    const { tUI, language, search, setSearch, categories, categoryRecords, category, setCategory, products, categoriesLabel,
        filteredProducts, addToCart, translate, money, cartCount, total, notify, lookupLoyaltyCard } = app;
    const [cartOpen, setCartOpen] = useState(false);
    const [scannerOpen, setScannerOpen] = useState(false);
    const audioContextRef = useRef(null);
    const scannerInputRef = useRef({ lastKeyAt: 0, buffer: '', idleTimer: null });
    const scanProductRef = useRef(null);

    useEffect(() => {
        if (cartCount === 0) setCartOpen(false);
    }, [cartCount]);

    function addScannedProduct(decodedText) {
        const rawText = String(decodedText || '').trim();
        if (rawText.toLowerCase().startsWith('goodday-points:')) {
            const loyaltyCode = parseLoyaltyQrValue(rawText);
            if (loyaltyCode && lookupLoyaltyCard) {
                lookupLoyaltyCard(loyaltyCode)
                    .then(card => {
                        playScanSuccessSound();
                        notify(`${tUI('Save points card attached')}: ${card.name}`);
                    })
                    .catch(error => notify(error.message));
                return 'Save points card scanned.';
            }
        }
        const productId = parseProductQrValue(decodedText);
        const barcode = String(decodedText || '').trim();
        const barcodesToMatch = barcode.length === 12 ? [barcode, `0${barcode}`] : [barcode];
        const product = products.find(item => productId
            ? String(item.id) === productId
            : barcodesToMatch.includes(String(item.barcode || '')));
        if (!product?.available) {
            return productId || /^\d{8,14}$/.test(barcode)
                ? 'Product not found or unavailable.'
                : 'This is not a Goodday product QR code or barcode.';
        }

        addToCart(product);
        setCartOpen(true);
        playScanSuccessSound();
        return 'Product added to cart.';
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

            initializeScanAudio();
            if (scanProductRef.current(barcode) === 'Product added to cart.') setSearch('');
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
        initializeScanAudio();
        setScannerOpen(true);
    }

    function initializeScanAudio() {
        try {
            const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
            if (!audioContextRef.current && AudioContextConstructor) {
                audioContextRef.current = new AudioContextConstructor();
            }
            if (audioContextRef.current?.state === 'suspended') {
                audioContextRef.current.resume().catch(error => notify(error.message));
            } else if (!AudioContextConstructor) {
                notify('Scan sound is not supported in this browser.');
            }
        } catch (error) {
            notify(error.message);
        }
    }

    function playScanSuccessSound() {
        const audioContext = audioContextRef.current;
        if (!audioContext) return;

        const playTone = () => {
            const oscillator = audioContext.createOscillator();
            const volume = audioContext.createGain();
            const startAt = audioContext.currentTime;

            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(880, startAt);
            volume.gain.setValueAtTime(0.0001, startAt);
            volume.gain.exponentialRampToValueAtTime(0.65, startAt + 0.01);
            volume.gain.setValueAtTime(0.65, startAt + 0.16);
            volume.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.32);
            oscillator.connect(volume);
            volume.connect(audioContext.destination);
            oscillator.start(startAt);
            oscillator.stop(startAt + 0.33);
        };

        try {
            if (audioContext.state === 'suspended') {
                audioContext.resume().then(playTone).catch(error => notify(error.message));
            } else {
                playTone();
            }
        } catch (error) {
            notify(error.message);
        }
    }

    return <section className="pos-page">
        <div className="pos-layout"><div className="menu-panel">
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
            <div className="product-grid">{filteredProducts.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} translate={translate} money={money} />)}
                {!filteredProducts.length && <div className="empty-state"><span className="empty-state-icon" aria-hidden="true"><Coffee size={32} strokeWidth={1.75} /></span><h3>{tUI('Nothing brewing here')}</h3><p>{tUI('Try a different search or category.')}</p></div>}
            </div>
        </div><aside className="order-panel pos-desktop-cart"><Cart app={app} /></aside></div>
        <button className="pos-cart-trigger" type="button" onClick={() => setCartOpen(true)} aria-label={`${tUI('View cart')}, ${cartCount} ${tUI('items')}`}>
            <ShoppingBag size={18} strokeWidth={1.9} aria-hidden="true" />
            <span>{tUI('Cart')}</span>
            <span className="pos-cart-count">{cartCount}</span>
            <strong>{money(total)}</strong>
        </button>
        {cartOpen && <div className="pos-cart-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setCartOpen(false); }}>
            <aside className="pos-cart-sheet order-panel" role="dialog" aria-modal="true" aria-label={tUI('Your order')}>
                <button className="pos-cart-close" type="button" onClick={() => setCartOpen(false)} aria-label={tUI('Close cart')}><X size={18} strokeWidth={2} aria-hidden="true" /></button>
                <Cart app={app} />
            </aside>
        </div>}
        {scannerOpen && <Suspense fallback={<div className="modal-backdrop qr-modal-backdrop"><section className="modal-card qr-scanner-modal">{tUI('Loading')}</section></div>}>
            <ProductQrScanner tUI={tUI} onScan={addScannedProduct} onClose={() => setScannerOpen(false)} onError={message => notify(message || 'Unable to stop the QR scanner.')} />
        </Suspense>}
    </section>;
}
