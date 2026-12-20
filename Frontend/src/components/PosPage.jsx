import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ProductCard } from './common';
import Cart from './Cart';
import { parseProductQrValue } from '../utils/productQr';
import { parseLoyaltyQrValue } from '../utils/loyaltyQr';

const ProductQrScanner = lazy(() => import('./ProductQrScanner'));

export default function PosPage({ app }) {
    const { tUI, language, khmerWeekdays, search, setSearch, categories, category, setCategory, products, categoriesLabel,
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
        <div className="page-heading pos-heading"><div><span className="eyebrow">{tUI('YOUR COUNTER, YOUR WAY')}</span><h1>{tUI("Make someone's day.")}</h1><p>{tUI('Choose a little something lovely from the menu.')}</p></div><div className="date-chip"><span className="date-chip-icon">☀</span><span><strong>{language === 'km' ? khmerWeekdays[new Date().getDay()] : new Date().toLocaleDateString('en-US', { weekday: 'long' })}</strong><br />{new Date().toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span></div></div>
        <div className="pos-layout"><div className="menu-panel">
            <div className="menu-tools"><div className="pos-search-row"><div className="search-wrap"><span className="search-icon">⌕</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Find your favorite...')} aria-label={tUI('Search products')} /></div><button type="button" className="button button-outline pos-scan-button" onClick={openQrScanner}>▦ {tUI('Scan product QR or barcode')}</button></div>
                <div className="category-list"><button className={`category-chip${category === 'All' ? ' selected' : ''}`} onClick={() => setCategory('All')}>{tUI('Everything')} <span>{products.length}</span></button>{categories.map(item => <button key={item} className={`category-chip${category === item ? ' selected' : ''}`} onClick={() => setCategory(item)}>{categoriesLabel(item)} <span>{products.filter(product => product.category === item).length}</span></button>)}</div>
            </div>
            <div className="product-grid">{filteredProducts.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} translate={translate} money={money} />)}
                {!filteredProducts.length && <div className="empty-state"><span>☕</span><h3>{tUI('Nothing brewing here')}</h3><p>{tUI('Try a different search or category.')}</p></div>}
            </div>
        </div><aside className="order-panel pos-desktop-cart"><Cart app={app} /></aside></div>
        <button className="pos-cart-trigger" type="button" onClick={() => setCartOpen(true)} aria-label={`${tUI('View cart')}, ${cartCount} ${tUI('items')}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 3h2l2.2 11.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.4L22 8H6" /><circle cx="10" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></svg>
            <span>{tUI('View cart')}</span>
            <span className="pos-cart-count">{cartCount}</span>
            <strong>{money(total)}</strong>
        </button>
        {cartOpen && <div className="pos-cart-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setCartOpen(false); }}>
            <aside className="pos-cart-sheet order-panel" role="dialog" aria-modal="true" aria-label={tUI('Your order')}>
                <button className="pos-cart-close" type="button" onClick={() => setCartOpen(false)} aria-label={tUI('Close cart')}>×</button>
                <Cart app={app} />
            </aside>
        </div>}
        {scannerOpen && <Suspense fallback={<div className="modal-backdrop qr-modal-backdrop"><section className="modal-card qr-scanner-modal">{tUI('Loading')}</section></div>}>
            <ProductQrScanner tUI={tUI} onScan={addScannedProduct} onClose={() => setScannerOpen(false)} onError={message => notify(message || 'Unable to stop the QR scanner.')} />
        </Suspense>}
    </section>;
}
