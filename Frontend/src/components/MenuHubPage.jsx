import React, { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Bot, ExternalLink, Store } from 'lucide-react';
import { api, assetUrl } from '../services/api';
import { LanguageSwitch, ThemeSwitch } from './common';

export default function MenuHubPage({ slug, app }) {
    const { language, changeLanguage, theme, changeTheme, tUI } = app;
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [hub, setHub] = useState(null);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);
        api.get(`/menu-hub/${encodeURIComponent(slug)}`)
            .then(data => {
                if (!active) return;
                setHub(data);
            })
            .catch(err => {
                if (!active) return;
                setError({
                    code: err?.code || null,
                    message: err?.message || 'Unable to load this shop menu right now.'
                });
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [slug]);

    const shopName = hub?.shop?.name || slug;
    const logoSrc = hub?.shop?.logoUrl ? assetUrl(hub.shop.logoUrl) : '';
    const onlineMenuPath = hub?.onlineMenuPath || `/m/${encodeURIComponent(slug)}`;
    const botReady = Boolean(hub?.customerBotReady && hub?.customerBotUrl);

    return (
        <main className="menu-hub-shell">
            <div className="menu-hub-topbar">
                <ThemeSwitch theme={theme} onChange={changeTheme} />
                <LanguageSwitch language={language} onChange={changeLanguage} />
            </div>

            <section className="menu-hub-card">
                {loading ? (
                    <div className="menu-hub-state">
                        <span className="menu-hub-spinner" aria-hidden="true" />
                        <p className="muted-copy">{tUI('Loading menu options...')}</p>
                    </div>
                ) : error ? (
                    <div className="menu-hub-state">
                        <span className="menu-hub-icon is-warning">
                            <AlertTriangle size={28} strokeWidth={1.85} aria-hidden="true" />
                        </span>
                        <h1>{error.code === 'SHOP_EXPIRED' ? tUI('Subscription Expired') : error.code === 'SHOP_SUSPENDED' ? tUI('Shop Suspended') : tUI('Menu not found')}</h1>
                        <p className="muted-copy">{tUI(error.message)}</p>
                    </div>
                ) : (
                    <>
                        <div className="menu-hub-brand">
                            {logoSrc ? (
                                <img className="menu-hub-logo" src={logoSrc} alt={shopName} />
                            ) : (
                                <span className="menu-hub-logo-fallback" aria-hidden="true">
                                    <Store size={32} strokeWidth={1.75} />
                                </span>
                            )}
                            <span className="eyebrow">{tUI('NO LOGIN REQUIRED')}</span>
                            <h1>{shopName}</h1>
                            <p className="muted-copy">{tUI('Choose how you would like to view our menu.')}</p>
                        </div>

                        <div className="menu-hub-actions">
                            <a className="menu-hub-option is-primary" href={onlineMenuPath}>
                                <span className="menu-hub-option-icon" aria-hidden="true">
                                    <BookOpen size={24} strokeWidth={1.9} />
                                </span>
                                <span className="menu-hub-option-copy">
                                    <strong>{tUI('Open Menu Online')}</strong>
                                    <small>{tUI('View menu in your browser')}</small>
                                </span>
                                <ExternalLink size={18} strokeWidth={1.9} aria-hidden="true" />
                            </a>

                            {botReady ? (
                                <a className="menu-hub-option is-telegram" href={hub.customerBotUrl} target="_blank" rel="noreferrer">
                                    <span className="menu-hub-option-icon" aria-hidden="true">
                                        <Bot size={24} strokeWidth={1.9} />
                                    </span>
                                    <span className="menu-hub-option-copy">
                                        <strong>{tUI('Open Menu on Telegram Bot')}</strong>
                                        <small>@{hub.customerBotUsername} · {tUI('Get invoices on Telegram')}</small>
                                    </span>
                                    <ExternalLink size={18} strokeWidth={1.9} aria-hidden="true" />
                                </a>
                            ) : (
                                <div className="menu-hub-option is-disabled" aria-disabled="true">
                                    <span className="menu-hub-option-icon" aria-hidden="true">
                                        <Bot size={24} strokeWidth={1.9} />
                                    </span>
                                    <span className="menu-hub-option-copy">
                                        <strong>{tUI('Open Menu on Telegram Bot')}</strong>
                                        <small>{tUI('Telegram menu bot is not set up yet.')}</small>
                                    </span>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </section>
        </main>
    );
}
