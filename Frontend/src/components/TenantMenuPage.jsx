import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    Download,
    LocateFixed,
    MapPin,
    Minus,
    Plus,
    Printer,
    RefreshCw,
    Search,
    ShieldCheck,
    ShoppingBag,
    Store,
    Trash2,
    Truck,
    UtensilsCrossed,
    X
} from 'lucide-react';
import { api, assetUrl } from '../services/api';
import {
    CategoryFilterBar,
    CurrencySwitch,
    LanguageSwitch,
    Logo,
    PRODUCT_PAGE_SIZE,
    ProductCard,
    ProductPagination,
    ThemeSwitch,
    usePaginatedItems
} from './common';
import { getOrderStatusClass, resolveOrderDisplayStatus } from '../utils/onlineOrderStatus';

function normalizeClientPhone(value) {
    const trimmed = String(value || '').trim();
    const hasPlus = trimmed.startsWith('+');
    const digits = trimmed.replace(/[^0-9]/g, '');
    return hasPlus ? `+${digits}` : digits;
}

export default function TenantMenuPage({ slug, tableCode, app }) {
    const {
        language, currency, changeCurrency, tUI, changeLanguage, theme, changeTheme,
        translate
    } = app;

    const [loading, setLoading] = useState(true);
    const [blockedError, setBlockedError] = useState(null);
    const [shop, setShop] = useState(null);
    const [allowOnlineOrder, setAllowOnlineOrder] = useState(false);
    const [requirePhoneOtp, setRequirePhoneOtp] = useState(false);
    const [otpChannel, setOtpChannel] = useState('none');
    const [products, setProducts] = useState([]);
    const [categoryRecords, setCategoryRecords] = useState([]);
    const [slides, setSlides] = useState([]);
    const [taxRate, setTaxRate] = useState(10);
    const [exchangeRate, setExchangeRate] = useState(4000);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('All');
    const [cart, setCart] = useState([]);
    const [cartOpen, setCartOpen] = useState(false);

    // Checkout form state
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [fulfillmentType, setFulfillmentType] = useState(() => tableCode ? 'dine_in' : 'pickup');
    const [orderTableCode, setOrderTableCode] = useState(() => (tableCode || '').toUpperCase());
    const [deliveryAddress, setDeliveryAddress] = useState('');
    const [latitude, setLatitude] = useState(null);
    const [longitude, setLongitude] = useState(null);
    const [locating, setLocating] = useState(false);
    const [locationError, setLocationError] = useState('');
    const [notes, setNotes] = useState('');

    // OTP state
    const [otpCode, setOtpCode] = useState('');
    const [otpSent, setOtpSent] = useState(false);
    const [otpSending, setOtpSending] = useState(false);
    const [otpVerifying, setOtpVerifying] = useState(false);
    const [otpVerifiedPhone, setOtpVerifiedPhone] = useState('');
    const [otpToken, setOtpToken] = useState('');
    const [otpCooldown, setOtpCooldown] = useState(0);
    const [otpMessage, setOtpMessage] = useState('');
    const [otpError, setOtpError] = useState('');

    const [submitting, setSubmitting] = useState(false);
    const [confirmation, setConfirmation] = useState(null);
    const [statusTick, setStatusTick] = useState(() => Date.now());
    const [refreshingStatus, setRefreshingStatus] = useState(false);
    const [saveInvoiceMsg, setSaveInvoiceMsg] = useState('');
    const [orderError, setOrderError] = useState('');
    const menuTopRef = useRef(null);

    useEffect(() => {
        if (!confirmation?.invoice) return undefined;
        const refreshStatus = async () => {
            try {
                const res = await api.get(`/m/${encodeURIComponent(slug)}/orders/${encodeURIComponent(confirmation.invoice)}/status`);
                if (res?.status) {
                    setConfirmation(prev => prev && prev.invoice === confirmation.invoice
                        ? { ...prev, status: res.status, updatedAt: res.updatedAt || prev.updatedAt }
                        : prev);
                }
            } catch {
                // Keep showing last known status silently when offline.
            }
        };
        const currentStatus = String(resolveOrderDisplayStatus({ ...confirmation, orderType: 'online' })).toLowerCase();
        const isFinal = currentStatus === 'complete' || currentStatus === 'completed';
        const pollTimer = isFinal ? null : window.setInterval(refreshStatus, 15000);
        const clockTimer = window.setInterval(() => setStatusTick(Date.now()), 30000);
        return () => {
            if (pollTimer) window.clearInterval(pollTimer);
            window.clearInterval(clockTimer);
        };
    }, [confirmation?.invoice, confirmation?.status, slug]);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setBlockedError(null);
        api.get(`/m/${encodeURIComponent(slug)}`)
            .then(res => {
                if (!active) return;
                const shopData = res.shop || null;
                setShop(shopData);
                setAllowOnlineOrder(Boolean(res.allowOnlineOrder ?? shopData?.allowOnlineOrder));
                setRequirePhoneOtp(Boolean(res.requirePhoneOtp ?? shopData?.requirePhoneOtp));
                setOtpChannel(res.otpChannel || shopData?.otpChannel || 'none');
                setProducts(res.products || []);
                setCategoryRecords(res.categories || []);
                setSlides(res.slides || []);
                setTaxRate(Number(res.settings?.taxRate ?? 10));
                setExchangeRate(Number(res.settings?.exchangeRate ?? shopData?.exchangeRate ?? 4000));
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

    useEffect(() => {
        if (otpCooldown <= 0) return undefined;
        const timer = window.setInterval(() => {
            setOtpCooldown(prev => (prev > 1 ? prev - 1 : 0));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [otpCooldown]);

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
    const normalizedPhone = normalizeClientPhone(customerPhone);
    const isPhoneVerified = !requirePhoneOtp || (Boolean(otpToken) && otpVerifiedPhone === normalizedPhone);

    const shopMoney = amount => {
        const value = Number(amount || 0);
        const safeValue = Number.isFinite(value) ? value : 0;
        if (currency === 'KHR') {
            const rate = Number(exchangeRate);
            return `៛${Math.round(safeValue * (Number.isFinite(rate) && rate > 0 ? rate : 4000)).toLocaleString('en-US')}`;
        }
        return safeValue.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    };

    function handlePhoneChange(nextValue) {
        setCustomerPhone(nextValue);
        const nextNormalized = normalizeClientPhone(nextValue);
        if (otpVerifiedPhone && nextNormalized !== otpVerifiedPhone) {
            setOtpVerifiedPhone('');
            setOtpToken('');
        }
        if (otpSent && nextNormalized !== otpVerifiedPhone) {
            setOtpSent(false);
            setOtpCode('');
        }
        setOtpMessage('');
        setOtpError('');
    }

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

    function handleUseCurrentLocation() {
        setLocationError('');
        if (!navigator.geolocation) {
            setLocationError(tUI('Location is not supported by your browser.'));
            return;
        }
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            position => {
                const lat = Number(position.coords.latitude.toFixed(6));
                const lng = Number(position.coords.longitude.toFixed(6));
                setLatitude(lat);
                setLongitude(lng);
                if (!deliveryAddress.trim()) {
                    setDeliveryAddress(`GPS: ${lat}, ${lng}`);
                }
                setLocating(false);
            },
            error => {
                setLocating(false);
                if (error.code === error.PERMISSION_DENIED) {
                    setLocationError(tUI('Location permission denied. Please enter your address manually.'));
                } else {
                    setLocationError(tUI('Could not get your location. Please enter your address manually.'));
                }
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
    }

    function clearLocationCoords() {
        setLatitude(null);
        setLongitude(null);
        setLocationError('');
    }

    async function handleSendOtp() {
        setOtpError('');
        setOtpMessage('');
        const digits = normalizedPhone.replace(/[^0-9]/g, '');
        if (digits.length < 8 || digits.length > 15) {
            setOtpError(tUI('Please enter a valid phone number (8 to 15 digits).'));
            return;
        }
        setOtpSending(true);
        try {
            const res = await api.post(`/m/${encodeURIComponent(slug)}/otp/send`, {
                phone: normalizedPhone
            });
            setOtpSent(true);
            setOtpCooldown(Number(res.resendAfterSeconds ?? 45));
            setOtpMessage(
                res.channel === 'telegram'
                    ? tUI('Verification code sent via Telegram.')
                    : tUI('Verification code sent via SMS.')
            );
        } catch (error) {
            setOtpError(error.message || tUI('Could not send verification code.'));
            if (error.data?.resendAfterSeconds) {
                setOtpCooldown(Number(error.data.resendAfterSeconds));
            }
        } finally {
            setOtpSending(false);
        }
    }

    async function handleVerifyOtp() {
        setOtpError('');
        setOtpMessage('');
        const cleanCode = otpCode.replace(/[^0-9]/g, '');
        if (cleanCode.length !== 6) {
            setOtpError(tUI('Enter the 6-digit verification code.'));
            return;
        }
        setOtpVerifying(true);
        try {
            const res = await api.post(`/m/${encodeURIComponent(slug)}/otp/verify`, {
                phone: normalizedPhone,
                code: cleanCode
            });
            setOtpVerifiedPhone(res.phone || normalizedPhone);
            setOtpToken(res.verificationToken || '');
            setOtpMessage(tUI('Phone number verified.'));
        } catch (error) {
            setOtpError(error.message || tUI('Invalid verification code.'));
        } finally {
            setOtpVerifying(false);
        }
    }

    async function submitOrder(event) {
        event.preventDefault();
        if (!cart.length || submitting) return;
        if (!allowOnlineOrder) return;

        setOrderError('');
        if (!customerName.trim()) {
            setOrderError(tUI('Please enter your name.'));
            return;
        }
        if (!normalizedPhone.replace(/[^0-9]/g, '')) {
            setOrderError(tUI('Please enter your phone number.'));
            return;
        }
        if (fulfillmentType === 'delivery' && !deliveryAddress.trim()) {
            setOrderError(tUI('Please enter your delivery address.'));
            return;
        }
        if (requirePhoneOtp && !isPhoneVerified) {
            setOrderError(tUI('Please verify your phone number first.'));
            return;
        }

        setSubmitting(true);
        try {
            const payload = {
                customerName: customerName.trim(),
                customerPhone: normalizedPhone,
                fulfillmentType,
                tableCode: fulfillmentType === 'dine_in' && orderTableCode.trim()
                    ? orderTableCode.trim().toUpperCase()
                    : undefined,
                deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress.trim() : undefined,
                latitude: fulfillmentType === 'delivery' && latitude !== null ? latitude : undefined,
                longitude: fulfillmentType === 'delivery' && longitude !== null ? longitude : undefined,
                notes: notes.trim() || undefined,
                otpVerificationToken: requirePhoneOtp ? otpToken : undefined,
                clientRequestId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                items: cart.map(item => ({ id: item.id, quantity: item.quantity }))
            };
            const res = await api.post(`/m/${encodeURIComponent(slug)}/orders`, payload);
            setConfirmation(res);
            setCart([]);
            setCartOpen(false);
            setNotes('');
            setOtpSent(false);
            setOtpCode('');
            setOtpToken('');
            setOtpVerifiedPhone('');
            setOtpCooldown(0);
            setOtpMessage('');
            setOtpError('');
        } catch (error) {
            if (error.code === 'OTP_TOKEN_INVALID' || error.code === 'OTP_VERIFICATION_REQUIRED') {
                setOtpToken('');
                setOtpVerifiedPhone('');
                setOtpSent(false);
            }
            setOrderError(error.message || tUI('Could not submit your order.'));
        } finally {
            setSubmitting(false);
        }
    }

    function fulfillmentLabel(type) {
        if (type === 'dine_in') return tUI('Dine-in / Table');
        if (type === 'delivery') return tUI('Delivery');
        return tUI('Pickup');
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

    async function handleRefreshOrderStatus() {
        if (!confirmation?.invoice || refreshingStatus) return;
        setRefreshingStatus(true);
        try {
            const res = await api.get(`/m/${encodeURIComponent(slug)}/orders/${encodeURIComponent(confirmation.invoice)}/status`);
            if (res?.status) {
                setConfirmation(prev => prev ? { ...prev, status: res.status, updatedAt: res.updatedAt || prev.updatedAt } : prev);
            }
            setStatusTick(Date.now());
        } catch {
            // Keep existing status
        } finally {
            setRefreshingStatus(false);
        }
    }

    function handleSaveInvoicePng() {
        if (!confirmation) return;
        const displayStatus = resolveOrderDisplayStatus({ ...confirmation, orderType: 'online' }, statusTick);
        const items = Array.isArray(confirmation.items) ? confirmation.items : [];
        const width = 760;
        const pad = 44;
        const rowH = 34;
        const metaLines = [
            [tUI('Invoice'), String(confirmation.invoice || '')],
            [tUI('Status'), tUI(displayStatus)],
            [tUI('Date & Time'), confirmation.createdAt ? new Date(confirmation.createdAt).toLocaleString(language === 'km' ? 'km-KH' : 'en-US') : new Date().toLocaleString()],
            [tUI('Order Type'), `${fulfillmentLabel(confirmation.fulfillmentType)}${confirmation.tableCode ? ` · ${confirmation.tableCode}` : ''}`],
            ...(confirmation.customerName ? [[tUI('Customer'), String(confirmation.customerName)]] : []),
            ...(confirmation.customerPhone ? [[tUI('Phone'), String(confirmation.customerPhone)]] : []),
            ...(confirmation.deliveryAddress ? [[tUI('Delivery Address'), String(confirmation.deliveryAddress)]] : []),
            ...(confirmation.customerNotes ? [[tUI('Notes'), String(confirmation.customerNotes)]] : [])
        ];
        const height = 220 + (metaLines.length * 32) + Math.max(1, items.length) * rowH + 170;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#0f9f5a';
        ctx.fillRect(0, 0, width, 12);

        const fontFamily = '"Noto Sans Khmer", "Inter", system-ui, sans-serif';
        let y = 62;
        ctx.fillStyle = '#0f9f5a';
        ctx.font = `700 16px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.fillText(tUI('ORDER RECEIVED'), width / 2, y);
        y += 42;
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 32px ${fontFamily}`;
        ctx.fillText(String(confirmation.shopName || slug), width / 2, y);
        y += 38;

        ctx.strokeStyle = '#d1fae5';
        ctx.lineWidth = 2;
        ctx.strokeRect(pad, y, width - pad * 2, metaLines.length * 32 + 24);
        y += 34;

        ctx.font = `500 18px ${fontFamily}`;
        for (const [label, value] of metaLines) {
            ctx.textAlign = 'left';
            ctx.fillStyle = '#64748b';
            ctx.fillText(label, pad + 18, y);
            ctx.textAlign = 'right';
            ctx.fillStyle = '#0f172a';
            const clipped = value.length > 42 ? `${value.slice(0, 41)}…` : value;
            ctx.fillText(clipped, width - pad - 18, y);
            y += 32;
        }
        y += 28;

        ctx.strokeStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.setLineDash([6, 6]);
        ctx.moveTo(pad, y);
        ctx.lineTo(width - pad, y);
        ctx.stroke();
        ctx.setLineDash([]);
        y += 34;

        for (const item of items) {
            ctx.textAlign = 'left';
            ctx.fillStyle = '#1e293b';
            ctx.font = `500 19px ${fontFamily}`;
            ctx.fillText(`${item.quantity} × ${translate(item.name)}`, pad, y);
            ctx.textAlign = 'right';
            ctx.fillText(shopMoney(Number(item.price) * Number(item.quantity)), width - pad, y);
            y += rowH;
        }

        y += 12;
        ctx.strokeStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(width - pad, y);
        ctx.stroke();
        y += 32;

        ctx.font = `500 18px ${fontFamily}`;
        ctx.fillStyle = '#475569';
        ctx.textAlign = 'left';
        ctx.fillText(tUI('Subtotal'), pad, y);
        ctx.textAlign = 'right';
        ctx.fillText(shopMoney(confirmation.subtotal), width - pad, y);
        y += 30;
        ctx.textAlign = 'left';
        ctx.fillText(`${tUI('Tax')} (${confirmation.taxRate ?? taxRate}%)`, pad, y);
        ctx.textAlign = 'right';
        ctx.fillText(shopMoney(confirmation.tax), width - pad, y);
        y += 40;

        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(pad, y - 28, width - pad * 2, 52);
        ctx.fillStyle = '#065f46';
        ctx.font = `700 24px ${fontFamily}`;
        ctx.textAlign = 'left';
        ctx.fillText(tUI('Total'), pad + 18, y + 6);
        ctx.textAlign = 'right';
        ctx.fillText(shopMoney(confirmation.total), width - pad - 18, y + 6);
        y += 58;

        ctx.textAlign = 'center';
        ctx.fillStyle = '#64748b';
        ctx.font = `500 15px ${fontFamily}`;
        ctx.fillText(tUI('Have a lovely day. Come back soon!'), width / 2, y);

        const dataUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `${confirmation.invoice || 'invoice'}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setSaveInvoiceMsg(tUI('Invoice image saved.'));
        window.setTimeout(() => setSaveInvoiceMsg(''), 3000);
    }

    if (confirmation) {
        const hasCoords = confirmation.latitude !== null && confirmation.latitude !== undefined
            && confirmation.longitude !== null && confirmation.longitude !== undefined;
        const displayStatus = resolveOrderDisplayStatus({ ...confirmation, orderType: 'online' }, statusTick);
        const statusLower = String(displayStatus || '').trim().toLowerCase();
        const statusClass = getOrderStatusClass(displayStatus);
        const isComplete = statusLower === 'complete' || statusLower === 'completed' || statusLower === 'ready';
        const isLate = statusLower === 'late';
        const statusMessage = isComplete
            ? tUI('Your order has been confirmed and completed by the shop.')
            : isLate
                ? tUI('No confirmation within 1 hour. Your order is marked as Late — please contact the shop.')
                : tUI('Order sent to the shop! Please wait while staff review and confirm it.');
        return (
            <main className="customer-order-shell saas-tenant-state">
                <section className="customer-order-success panel-card saas-confirmation-card">
                    <div className="saas-confirmation-head">
                        {isLate
                            ? <AlertTriangle size={46} className="saas-status-icon is-late" />
                            : isComplete
                                ? <CheckCircle2 size={46} className="saas-success-icon" />
                                : <Clock size={46} className="saas-status-icon is-pending" />}
                        <span className="eyebrow">{tUI('ORDER RECEIVED')}</span>
                        <h1>{confirmation.shopName}</h1>
                    </div>

                    <div className={`saas-order-status-banner ${statusClass}`} role="status">
                        <div className="saas-order-status-top">
                            <span className={`soft-tag ${statusClass}`}>{tUI(displayStatus)}</span>
                            <button
                                type="button"
                                className="text-button no-print saas-refresh-status-btn"
                                onClick={handleRefreshOrderStatus}
                                disabled={refreshingStatus}
                            >
                                <RefreshCw size={13} className={refreshingStatus ? 'is-spinning' : ''} />
                                <span>{tUI('Refresh')}</span>
                            </button>
                        </div>
                        <p>{statusMessage}</p>
                        <ol className="saas-order-steps" aria-label={tUI('Order status progress')}>
                            <li className="is-done">
                                <span className="saas-order-step-dot" />
                                <span>{tUI('Order Sent')}</span>
                            </li>
                            <li className={isComplete ? 'is-done' : isLate ? 'is-late' : 'is-active'}>
                                <span className="saas-order-step-dot" />
                                <span>{isLate ? tUI('Late') : tUI('Waiting Confirmation')}</span>
                            </li>
                            <li className={isComplete ? 'is-done' : ''}>
                                <span className="saas-order-step-dot" />
                                <span>{tUI('Complete')}</span>
                            </li>
                        </ol>
                    </div>

                    <div className="saas-confirmation-meta">
                        <div className="saas-confirmation-row">
                            <span>{tUI('Invoice')}</span>
                            <strong>{confirmation.invoice}</strong>
                        </div>
                        <div className="saas-confirmation-row">
                            <span>{tUI('Status')}</span>
                            <span className={`soft-tag ${statusClass}`}>{tUI(displayStatus)}</span>
                        </div>
                        {confirmation.createdAt && (
                            <div className="saas-confirmation-row">
                                <span>{tUI('Date & Time')}</span>
                                <strong>{new Date(confirmation.createdAt).toLocaleString(language === 'km' ? 'km-KH' : 'en-US')}</strong>
                            </div>
                        )}
                        <div className="saas-confirmation-row">
                            <span>{tUI('Order Type')}</span>
                            <strong>
                                {fulfillmentLabel(confirmation.fulfillmentType)}
                                {confirmation.tableCode ? ` · ${confirmation.tableCode}` : ''}
                            </strong>
                        </div>
                        {confirmation.customerName && (
                            <div className="saas-confirmation-row">
                                <span>{tUI('Customer')}</span>
                                <strong>{confirmation.customerName}</strong>
                            </div>
                        )}
                        {confirmation.customerPhone && (
                            <div className="saas-confirmation-row">
                                <span>{tUI('Phone')}</span>
                                <strong>
                                    {confirmation.customerPhone}
                                    {confirmation.phoneVerified && (
                                        <span className="saas-otp-verified-inline">
                                            <ShieldCheck size={13} /> {tUI('Verified')}
                                        </span>
                                    )}
                                </strong>
                            </div>
                        )}
                        {confirmation.deliveryAddress && (
                            <div className="saas-confirmation-row">
                                <span>{tUI('Delivery Address')}</span>
                                <strong>{confirmation.deliveryAddress}</strong>
                            </div>
                        )}
                        {hasCoords && (
                            <div className="saas-confirmation-row">
                                <span>{tUI('GPS Location')}</span>
                                <a
                                    href={`https://maps.google.com/?q=${encodeURIComponent(`${confirmation.latitude},${confirmation.longitude}`)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="saas-slug-link"
                                >
                                    <MapPin size={13} /> {confirmation.latitude}, {confirmation.longitude}
                                </a>
                            </div>
                        )}
                        {confirmation.customerNotes && (
                            <div className="saas-confirmation-row">
                                <span>{tUI('Notes')}</span>
                                <strong>{confirmation.customerNotes}</strong>
                            </div>
                        )}
                    </div>

                    {Array.isArray(confirmation.items) && confirmation.items.length > 0 && (
                        <div className="saas-confirmation-items">
                            {confirmation.items.map((item, idx) => (
                                <div key={`${item.name}-${idx}`} className="saas-confirmation-item">
                                    <span>{item.quantity} × {translate(item.name)}</span>
                                    <span>{shopMoney(Number(item.price) * Number(item.quantity))}</span>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="order-summary digital-menu-summary saas-confirmation-totals">
                        <div className="summary-row"><span>{tUI('Subtotal')}</span><span>{shopMoney(confirmation.subtotal)}</span></div>
                        <div className="summary-row"><span>{tUI('Tax')} ({confirmation.taxRate ?? taxRate}%)</span><span>{shopMoney(confirmation.tax)}</span></div>
                        <div className="summary-total"><strong>{tUI('Total')}</strong><strong>{shopMoney(confirmation.total)}</strong></div>
                    </div>

                    <div className="saas-confirmation-actions no-print">
                        <button type="button" className="button button-outline" onClick={handleSaveInvoicePng}>
                            <Download size={16} />
                            <span>{tUI('Save Invoice')}</span>
                        </button>
                        <button type="button" className="button button-utility" onClick={() => window.print()}>
                            <Printer size={16} />
                            <span>{tUI('Print')}</span>
                        </button>
                    </div>
                    {saveInvoiceMsg && <p className="saas-invoice-saved-msg no-print">{saveInvoiceMsg}</p>}
                    <small className="muted-copy saas-confirmation-save-hint no-print">{tUI('Save this invoice image for your records.')}</small>

                    <button type="button" className="button button-primary button-wide no-print" onClick={() => setConfirmation(null)}>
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
                    {shop?.logoUrl && assetUrl(shop.logoUrl) ? (
                        <img src={assetUrl(shop.logoUrl)} alt={shop.name || slug} className="saas-tenant-logo" />
                    ) : (
                        <span className="brand-mark" aria-hidden="true">
                            {(shop?.name || slug || 'S').trim().charAt(0).toUpperCase()}
                        </span>
                    )}
                    <div>
                        <strong>{shop?.name || slug}</strong>
                        {tableCode && (
                            <span className={`saas-table-pill${allowOnlineOrder ? ' is-pro' : ''}`}>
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
                {!allowOnlineOrder && (
                    <div className="notice saas-table-readonly-note">
                        {tUI('View-only menu. Please show your selected items to the cashier to order.')}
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
                        <aside className="order-panel customer-cart-drawer saas-checkout-drawer" onClick={e => e.stopPropagation()}>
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

                            {allowOnlineOrder && cart.length > 0 ? (
                                <form className="saas-tenant-order-form" onSubmit={submitOrder}>
                                    <div className="saas-fulfillment-tabs" role="radiogroup" aria-label={tUI('Order Type')}>
                                        <button
                                            type="button"
                                            className={`saas-fulfillment-tab${fulfillmentType === 'dine_in' ? ' active' : ''}`}
                                            onClick={() => setFulfillmentType('dine_in')}
                                        >
                                            <UtensilsCrossed size={14} />
                                            <span>{tUI('Dine-in')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            className={`saas-fulfillment-tab${fulfillmentType === 'pickup' ? ' active' : ''}`}
                                            onClick={() => setFulfillmentType('pickup')}
                                        >
                                            <Store size={14} />
                                            <span>{tUI('Pickup')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            className={`saas-fulfillment-tab${fulfillmentType === 'delivery' ? ' active' : ''}`}
                                            onClick={() => setFulfillmentType('delivery')}
                                        >
                                            <Truck size={14} />
                                            <span>{tUI('Delivery')}</span>
                                        </button>
                                    </div>

                                    {fulfillmentType === 'dine_in' && (
                                        <label className="field-label">
                                            {tUI('Table Number (optional)')}
                                            <input
                                                className="text-field"
                                                value={orderTableCode}
                                                onChange={e => setOrderTableCode(e.target.value.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase())}
                                                placeholder="T01"
                                                maxLength={40}
                                            />
                                        </label>
                                    )}

                                    <label className="field-label">
                                        {tUI('Customer Name')} *
                                        <input
                                            className="text-field"
                                            value={customerName}
                                            onChange={e => setCustomerName(e.target.value)}
                                            placeholder={tUI('Your name')}
                                            maxLength={120}
                                            required
                                        />
                                    </label>

                                    <label className="field-label">
                                        {tUI('Phone Number')} *
                                        <input
                                            className="text-field"
                                            type="tel"
                                            value={customerPhone}
                                            onChange={e => handlePhoneChange(e.target.value)}
                                            placeholder="012 345 678"
                                            maxLength={40}
                                            required
                                        />
                                    </label>

                                    {requirePhoneOtp && (
                                        <div className={`saas-otp-box${isPhoneVerified ? ' is-verified' : ''}`}>
                                            <div className="saas-otp-head">
                                                <ShieldCheck size={15} />
                                                <span>
                                                    {isPhoneVerified
                                                        ? tUI('Phone verified')
                                                        : `${tUI('Verify Phone')} (${otpChannel === 'telegram' ? 'Telegram' : 'SMS'})`}
                                                </span>
                                            </div>

                                            {!isPhoneVerified && (
                                                <>
                                                    <div className="saas-otp-actions">
                                                        <button
                                                            type="button"
                                                            className="button button-outline button-small"
                                                            onClick={handleSendOtp}
                                                            disabled={otpSending || otpCooldown > 0 || !customerPhone.trim()}
                                                        >
                                                            {otpSending
                                                                ? tUI('Sending...')
                                                                : otpCooldown > 0
                                                                    ? `${tUI('Resend')} (${otpCooldown}s)`
                                                                    : otpSent
                                                                        ? tUI('Resend Code')
                                                                        : tUI('Send Code')}
                                                        </button>
                                                    </div>

                                                    {otpSent && (
                                                        <div className="saas-otp-verify-row">
                                                            <input
                                                                className="text-field saas-otp-input"
                                                                type="text"
                                                                inputMode="numeric"
                                                                autoComplete="one-time-code"
                                                                maxLength={6}
                                                                value={otpCode}
                                                                onChange={e => setOtpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                                                                placeholder={tUI('6-digit code')}
                                                            />
                                                            <button
                                                                type="button"
                                                                className="button button-primary button-small"
                                                                onClick={handleVerifyOtp}
                                                                disabled={otpVerifying || otpCode.length !== 6}
                                                            >
                                                                {otpVerifying ? tUI('Verifying...') : tUI('Verify')}
                                                            </button>
                                                        </div>
                                                    )}
                                                </>
                                            )}

                                            {otpMessage && <p className="saas-otp-msg">{otpMessage}</p>}
                                            {otpError && <p className="field-error">{otpError}</p>}
                                        </div>
                                    )}

                                    {fulfillmentType === 'delivery' && (
                                        <div className="saas-delivery-fields">
                                            <label className="field-label">
                                                {tUI('Delivery Address')} *
                                                <input
                                                    className="text-field"
                                                    value={deliveryAddress}
                                                    onChange={e => setDeliveryAddress(e.target.value)}
                                                    placeholder={tUI('Street, building, landmark...')}
                                                    maxLength={500}
                                                    required
                                                />
                                            </label>
                                            <div className="saas-gps-row">
                                                <button
                                                    type="button"
                                                    className="button button-outline button-small"
                                                    onClick={handleUseCurrentLocation}
                                                    disabled={locating}
                                                >
                                                    <LocateFixed size={14} />
                                                    <span>{locating ? tUI('Locating...') : tUI('Use Current Location')}</span>
                                                </button>
                                                {latitude !== null && longitude !== null && (
                                                    <span className="saas-gps-chip">
                                                        <MapPin size={12} /> {latitude}, {longitude}
                                                        <button type="button" onClick={clearLocationCoords} aria-label={tUI('Remove')}>
                                                            <X size={12} />
                                                        </button>
                                                    </span>
                                                )}
                                            </div>
                                            {locationError && <p className="field-error">{locationError}</p>}
                                        </div>
                                    )}

                                    <label className="field-label">
                                        {tUI('Notes (optional)')}
                                        <input
                                            className="text-field"
                                            value={notes}
                                            onChange={e => setNotes(e.target.value)}
                                            placeholder={tUI('Less ice, no sugar, call on arrival...')}
                                            maxLength={500}
                                        />
                                    </label>

                                    {orderError && <p className="field-error">{orderError}</p>}
                                    <button
                                        type="submit"
                                        className="button button-primary button-wide"
                                        disabled={submitting || (requirePhoneOtp && !isPhoneVerified)}
                                    >
                                        {submitting
                                            ? tUI('Placing order...')
                                            : `${tUI('Send Order to Café')} · ${shopMoney(total)}`}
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
