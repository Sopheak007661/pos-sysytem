import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { assetUrl } from '../services/api';

const HEADER_ASSETS = {
    rielCoin: '/assets/aistudio/image_424206d6.png',
    dollarCoin: '/assets/aistudio/image_33e2bb52.png'
};

function CambodiaFlagIcon() {
    return (
        <svg viewBox="0 0 41 23" width="41" height="23" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
            <rect width="41" height="23" fill="#032EA1" />
            <rect y="5.75" width="41" height="11.5" fill="#E00025" />
            <g fill="#FFFFFF">
                <rect x="12.5" y="14.7" width="16" height="1.4" />
                <rect x="13.5" y="13.3" width="14" height="1.4" />
                <rect x="14.5" y="11.1" width="12" height="2.2" />
                <path d="M19 11.1V8.4l.75-.75.75-.95.75.95.75.75v2.7Z" />
                <path d="M15.4 11.1V9.3l.6-.6.55-.65.55.65.6.6v1.8Z" />
                <path d="M23.3 11.1V9.3l.6-.6.55-.65.55.65.6.6v1.8Z" />
            </g>
            <g fill="#E00025">
                <rect x="19.9" y="12.5" width="1.2" height="2.2" />
                <rect x="16.2" y="12.9" width="0.9" height="1.8" />
                <rect x="23.9" y="12.9" width="0.9" height="1.8" />
            </g>
        </svg>
    );
}

function EnglishFlagIcon() {
    return (
        <svg viewBox="0 0 41 23" width="41" height="23" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
            <rect width="41" height="23" fill="#012169" />
            <path d="M0 0L41 23M41 0L0 23" stroke="#FFFFFF" strokeWidth="4.6" />
            <path d="M0 0L41 23M41 0L0 23" stroke="#C8102E" strokeWidth="2.1" />
            <path d="M20.5 0V23M0 11.5H41" stroke="#FFFFFF" strokeWidth="7.2" />
            <path d="M20.5 0V23M0 11.5H41" stroke="#C8102E" strokeWidth="4.2" />
        </svg>
    );
}

export function EditIcon() {
    return <Pencil className="ui-icon record-action-icon" size={16} strokeWidth={1.85} aria-hidden="true" />;
}

export function DeleteIcon() {
    return <Trash2 className="ui-icon record-action-icon" size={16} strokeWidth={1.85} aria-hidden="true" />;
}

export function Logo({ light = false, shop = null }) {
    const [imgFailed, setImgFailed] = useState(false);
    const logoSrc = shop?.logoUrl ? assetUrl(shop.logoUrl) : '';
    useEffect(() => setImgFailed(false), [logoSrc]);

    if (shop) {
        const initial = String(shop.name || 'S').trim().charAt(0).toUpperCase() || 'S';
        return (
            <div className={`brand brand-shop${light ? ' brand-light' : ''}`}>
                {logoSrc && !imgFailed ? (
                    <span className="brand-mark brand-mark-image">
                        <img
                            src={logoSrc}
                            alt={shop.name || 'Shop logo'}
                            className="brand-logo-img"
                            onError={() => setImgFailed(true)}
                        />
                    </span>
                ) : (
                    <span className="brand-mark">{initial}</span>
                )}
                <span className="brand-shop-name">{shop.name || 'goodday cafe'}</span>
            </div>
        );
    }

    return <div className={`brand${light ? ' brand-light' : ''}`}><span className="brand-mark">C</span><span>goodday<span className="brand-muted"> cafe</span></span></div>;
}

export function LanguageSwitch({ language, onChange, label }) {
    return <div className="language-switch language-switch-flags" role="group" aria-label={label}>
        <button
            type="button"
            className={`flag-switch-btn${language === 'km' ? ' active' : ''}`}
            onClick={() => onChange('km')}
            aria-label="ខ្មែរ (Khmer)"
            title="ខ្មែរ (Khmer)"
            aria-pressed={language === 'km'}
        >
            <CambodiaFlagIcon />
        </button>
        <button
            type="button"
            className={`flag-switch-btn${language === 'en' ? ' active' : ''}`}
            onClick={() => onChange('en')}
            aria-label="English"
            title="English"
            aria-pressed={language === 'en'}
        >
            <EnglishFlagIcon />
        </button>
    </div>;
}

export function CurrencySwitch({ currency, onChange, label }) {
    return <div className="language-switch currency-switch currency-switch-icons" role="group" aria-label={label}>
        <button
            type="button"
            className={`coin-switch-btn${currency === 'USD' ? ' active' : ''}`}
            onClick={() => onChange('USD')}
            aria-label="USD ($)"
            title="USD ($)"
            aria-pressed={currency === 'USD'}
        >
            <img src={HEADER_ASSETS.dollarCoin} alt="USD" />
        </button>
        <button
            type="button"
            className={`coin-switch-btn coin-switch-btn-riel${currency === 'KHR' ? ' active' : ''}`}
            onClick={() => onChange('KHR')}
            aria-label="KHR (៛)"
            title="KHR (៛)"
            aria-pressed={currency === 'KHR'}
        >
            <img src={HEADER_ASSETS.rielCoin} alt="KHR" />
        </button>
    </div>;
}

export function ThemeSwitch({ theme, onChange, label }) {
    const isDark = theme === 'dark';
    return <button
        type="button"
        className={`theme-switch theme-sky-toggle${isDark ? ' is-dark' : ' is-light'}`}
        onClick={() => onChange(isDark ? 'light' : 'dark')}
        aria-label={label}
        title={label}
        aria-pressed={isDark}
    >
        <span className="sky-scene sky-scene-day" aria-hidden="true">
            <svg className="sky-clouds" viewBox="0 0 72 32" fill="none">
                <path d="M27 13.5c0-1.66 1.34-3 3-3 .41 0 .8.08 1.16.23A3.5 3.5 0 0 1 37.5 11.5c1.52 0 2.75 1.12 2.95 2.58H27v-.58Z" fill="#CFE7EE" opacity="0.92" />
                <path d="M51 15.6c0-1.22.99-2.2 2.2-2.2.28 0 .54.05.79.15a2.7 2.7 0 0 1 4.95.62c1.14 0 2.06.92 2.06 2.06H51v-.63Z" fill="#E6F4F7" opacity="0.95" />
                <path d="M30 24.8c0-2.05 1.66-3.7 3.7-3.7.46 0 .9.08 1.31.24a4.5 4.5 0 0 1 8.33.92c1.69.12 3.02 1.52 3.02 3.24H30v-.7Z" fill="#FFFFFF" />
                <path d="M33 25.5h12.5" stroke="#DDECEF" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
        </span>
        <span className="sky-scene sky-scene-night" aria-hidden="true">
            <svg className="sky-stars" viewBox="0 0 72 32" fill="none">
                <path d="M0 24.5C9 21 18 23.5 28 32H0v-7.5Z" fill="#123047" />
                <circle cx="13" cy="11" r="1.15" fill="#F1F5F9" opacity="0.9" />
                <circle cx="24" cy="7.5" r="0.9" fill="#CBD5E1" opacity="0.85" />
                <circle cx="31" cy="15.5" r="1.05" fill="#E2E8F0" opacity="0.8" />
                <circle cx="21" cy="20" r="0.8" fill="#94A3B8" opacity="0.8" />
                <circle cx="37" cy="9" r="0.75" fill="#F8FAFC" opacity="0.75" />
                <circle cx="40" cy="22" r="0.85" fill="#CBD5E1" opacity="0.7" />
                <circle cx="9" cy="22.5" r="0.7" fill="#E2E8F0" opacity="0.7" />
            </svg>
        </span>
        <span className="sky-thumb" aria-hidden="true">
            <span className="sky-crater sky-crater-1" />
            <span className="sky-crater sky-crater-2" />
            <span className="sky-crater sky-crater-3" />
        </span>
    </button>;
}

function CategoryThumb({ src, FallbackIcon }) {
    if (!src) {
        return <span className="category-chip-thumb category-chip-thumb-empty" aria-hidden="true"><FallbackIcon size={15} strokeWidth={1.85} /></span>;
    }
    return <img
        className="category-chip-thumb"
        src={assetUrl(src)}
        alt=""
        loading="lazy"
        onError={event => {
            event.currentTarget.style.display = 'none';
            const fallbackNode = event.currentTarget.nextElementSibling;
            if (fallbackNode) fallbackNode.style.display = 'inline-flex';
        }}
    />;
}

export function CategoryFilterBar({ categories, categoryRecords = [], products = [], category, onSelect, allLabel, getLabel, ariaLabel }) {
    const getCategoryImage = name => {
        if (name === 'All') {
            return products.find(product => product.available && product.image)?.image
                || products.find(product => product.image)?.image
                || categoryRecords.find(record => record.image)?.image
                || '';
        }
        const record = categoryRecords.find(item => item.name === name);
        if (record?.image) return record.image;
        return products.find(product => product.category === name && product.image)?.image || '';
    };

    const allImg = getCategoryImage('All');

    return <div className="category-list" aria-label={ariaLabel}>
        <button type="button" className={`category-chip${category === 'All' ? ' selected' : ''}`} onClick={() => onSelect('All')}>
            <span className="category-chip-media">
                <CategoryThumb src={allImg} FallbackIcon={LayoutGrid} />
                {allImg && <span className="category-chip-thumb category-chip-thumb-empty category-chip-thumb-fallback" aria-hidden="true"><LayoutGrid size={15} strokeWidth={1.85} /></span>}
            </span>
            <span className="category-chip-label">{allLabel}</span>
        </button>
        {categories.map(item => {
            const img = getCategoryImage(item);
            return <button type="button" key={item} className={`category-chip${category === item ? ' selected' : ''}`} onClick={() => onSelect(item)}>
                <span className="category-chip-media">
                    <CategoryThumb src={img} FallbackIcon={Tag} />
                    {img && <span className="category-chip-thumb category-chip-thumb-empty category-chip-thumb-fallback" aria-hidden="true"><Tag size={15} strokeWidth={1.85} /></span>}
                </span>
                <span className="category-chip-label">{getLabel(item)}</span>
            </button>;
        })}
    </div>;
}

export function ProductCard({ product, onAdd, unavailableLabel, language, translate, money, compact = false, hideAddButton = false }) {
    const t = (text) => translate(text, language);
    const promotion = product.promotion;
    const orderLabel = language === 'km' ? 'កម្ម៉ង់' : 'Order';
    const cardLabel = `${t(product.name)} ${money(product.salePrice ?? product.price)}`;
    function handleKeyDown(event) {
        if (!hideAddButton || !product.available) return;
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onAdd(product);
        }
    }
    return <article
        className={`product-card${compact ? ' product-card-compact' : ''}${hideAddButton ? ' product-card-tile' : ''}${product.available ? '' : ' product-unavailable'}`}
        onClick={() => onAdd(product)}
        {...(hideAddButton ? { role: 'button', tabIndex: product.available ? 0 : -1, 'aria-label': product.available ? `${orderLabel} ${cardLabel}` : `${cardLabel} (${unavailableLabel})`, onKeyDown: handleKeyDown } : {})}
    >
        <div className="product-photo-wrap">
            <img className="product-photo" src={assetUrl(product.image)} alt={t(product.name)} loading="lazy" onError={event => { event.currentTarget.src = 'https://placehold.co/600x420/f2eee6/7d7568?text=Goodday+Cafe'; }} />
            {promotion && <span className="product-promo-badge">-{promotion.discountPercent}%</span>}
            {!product.available && <span className="sold-out-tag">{unavailableLabel}</span>}
        </div>
        <div className="product-info">
            <h3 className="product-title">{t(product.name)}</h3>
            <div className="product-card-footer">
                <div className="product-price-wrap">
                    <strong className={`product-price${promotion ? ' product-sale-price' : ''}`}>{money(product.salePrice ?? product.price)}</strong>
                    {promotion && <del className="product-original-price">{money(product.price)}</del>}
                </div>
                {!hideAddButton && product.available && (compact
                    ? <button type="button" className="product-add-btn" onClick={event => { event.stopPropagation(); onAdd(product); }} aria-label={`${orderLabel} ${t(product.name)}`}><Plus size={16} strokeWidth={2} aria-hidden="true" /></button>
                    : <button type="button" className="product-order-btn" onClick={event => { event.stopPropagation(); onAdd(product); }}><Plus size={14} strokeWidth={2} aria-hidden="true" /><span>{orderLabel}</span></button>)}
            </div>
        </div>
    </article>;
}

export const PRODUCT_PAGE_SIZE = 12;
export const POS_PRODUCT_PAGE_SIZE = 24;

export function usePaginatedItems(items, resetKey, pageSize = PRODUCT_PAGE_SIZE) {
    const [page, setPage] = useState(1);
    const total = items.length;
    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(page, lastPage);

    useEffect(() => {
        setPage(1);
    }, [resetKey]);

    useEffect(() => {
        if (page > lastPage) setPage(lastPage);
    }, [page, lastPage]);

    const startIndex = (currentPage - 1) * pageSize;
    const pagedItems = items.slice(startIndex, startIndex + pageSize);
    const from = total === 0 ? 0 : startIndex + 1;
    const to = Math.min(startIndex + pageSize, total);

    return { page: currentPage, setPage, lastPage, total, from, to, pagedItems };
}

function getPageNumbers(currentPage, lastPage) {
    if (lastPage <= 5) {
        return Array.from({ length: lastPage }, (_, index) => index + 1);
    }
    const pages = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(lastPage - 1, currentPage + 1);
    if (start > 2) pages.push('ellipsis-start');
    for (let number = start; number <= end; number += 1) pages.push(number);
    if (end < lastPage - 1) pages.push('ellipsis-end');
    pages.push(lastPage);
    return pages;
}

export function ProductPagination({ page, lastPage, total, from, to, onPageChange, tUI, scrollTargetRef }) {
    if (total === 0) return null;
    const pageNumbers = getPageNumbers(page, lastPage);

    function handleSelect(nextPage) {
        const clamped = Math.max(1, Math.min(lastPage, nextPage));
        if (clamped === page) return;
        onPageChange(clamped);
        if (scrollTargetRef?.current) {
            scrollTargetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    return <nav className="pagination product-pagination" aria-label={tUI('Page')}>
        <span className="product-pagination-info">{tUI('Showing')} {from}–{to} {tUI('of')} {total}</span>
        <div className="product-pagination-controls">
            <button
                type="button"
                className="button button-outline product-pagination-nav"
                disabled={page <= 1}
                onClick={() => handleSelect(page - 1)}
                aria-label={tUI('Previous')}
            >
                <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
                <span>{tUI('Previous')}</span>
            </button>
            <div className="product-pagination-pages">
                {pageNumbers.map(entry => typeof entry === 'number'
                    ? <button
                        key={entry}
                        type="button"
                        className={`product-pagination-page${entry === page ? ' active' : ''}`}
                        aria-current={entry === page ? 'page' : undefined}
                        onClick={() => handleSelect(entry)}
                    >
                        {entry}
                    </button>
                    : <span key={entry} className="product-pagination-ellipsis" aria-hidden="true">…</span>)}
            </div>
            <button
                type="button"
                className="button button-outline product-pagination-nav"
                disabled={page >= lastPage}
                onClick={() => handleSelect(page + 1)}
                aria-label={tUI('Next')}
            >
                <span>{tUI('Next')}</span>
                <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
            </button>
        </div>
    </nav>;
}
