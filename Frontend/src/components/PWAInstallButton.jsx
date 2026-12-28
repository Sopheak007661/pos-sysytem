import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { resolveHomeScreenIconSrc } from '../utils/appBranding';

export function usePWAInstall() {
    const [deferredPrompt, setDeferredPrompt] = useState(null);
    const [isInstalled, setIsInstalled] = useState(false);
    const [isIOS, setIsIOS] = useState(false);

    useEffect(() => {
        const isStandalone = window.matchMedia('(display-mode: standalone)').matches
            || window.navigator.standalone === true;
        setIsInstalled(isStandalone);

        const ua = window.navigator.userAgent.toLowerCase();
        const isIOSDevice = /iphone|ipad|ipod/.test(ua)
            || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
        setIsIOS(isIOSDevice);

        const onBeforeInstallPrompt = (event) => {
            event.preventDefault();
            setDeferredPrompt(event);
        };
        const onAppInstalled = () => {
            setIsInstalled(true);
            setDeferredPrompt(null);
        };

        window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
        window.addEventListener('appinstalled', onAppInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
            window.removeEventListener('appinstalled', onAppInstalled);
        };
    }, []);

    const install = async () => {
        if (!deferredPrompt) return false;
        const promptEvent = deferredPrompt;
        setDeferredPrompt(null);
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
            setIsInstalled(true);
            return true;
        }
        return false;
    };

    return {
        isInstallable: Boolean(deferredPrompt),
        isInstalled,
        isIOS,
        install
    };
}

export default function PWAInstallButton({ tUI, appBranding, variant = 'sidebar', compact = false }) {
    const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
    const [showIOSGuide, setShowIOSGuide] = useState(false);

    if (isInstalled) return null;
    if (!isInstallable && !isIOS) return null;

    const iconSrc = resolveHomeScreenIconSrc(appBranding, '180.png');
    const appTitle = appBranding?.shortName || appBranding?.platformName || 'Goodday POS';
    const label = isInstallable ? tUI('Install App') : tUI('Add to Home Screen');

    const handleClick = () => {
        if (isInstallable) {
            install();
        } else {
            setShowIOSGuide(true);
        }
    };

    const className = variant === 'auth'
        ? 'button button-utility button-wide pwa-install-auth-btn'
        : `nav-link pwa-install-nav-btn${compact ? ' is-compact' : ''}`;

    return (
        <>
            <button
                type="button"
                className={className}
                onClick={handleClick}
                title={label}
                aria-label={label}
            >
                {variant === 'auth' ? (
                    <>
                        {isInstallable ? <Download size={17} strokeWidth={1.85} aria-hidden="true" /> : <Smartphone size={17} strokeWidth={1.85} aria-hidden="true" />}
                        <span>{label}</span>
                    </>
                ) : (
                    <>
                        <span className="nav-icon" aria-hidden="true">
                            {isInstallable ? <Download size={18} strokeWidth={1.85} /> : <Smartphone size={18} strokeWidth={1.85} />}
                        </span>
                        <span className="nav-label">{label}</span>
                    </>
                )}
            </button>

            {showIOSGuide && (
                <div
                    className="modal-backdrop pwa-ios-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) setShowIOSGuide(false);
                    }}
                >
                    <section className="modal-card pwa-ios-modal" role="dialog" aria-modal="true" aria-labelledby="pwa-ios-title">
                        <div className="modal-heading">
                            <div>
                                <span className="eyebrow">{tUI('IPHONE & IPAD')}</span>
                                <h2 id="pwa-ios-title">{tUI('Add to Home Screen')}</h2>
                            </div>
                            <button type="button" className="icon-button" onClick={() => setShowIOSGuide(false)} aria-label={tUI('Close')}>
                                <X size={18} />
                            </button>
                        </div>
                        <div className="pwa-ios-preview">
                            <img src={iconSrc} alt={appTitle} className="pwa-ios-preview-icon" />
                            <span>{appTitle}</span>
                        </div>
                        <ol className="pwa-ios-steps">
                            <li>
                                <Share size={15} aria-hidden="true" />
                                <span>{tUI('Tap the Share button in Safari.')}</span>
                            </li>
                            <li>
                                <Smartphone size={15} aria-hidden="true" />
                                <span>{tUI('Scroll down and tap Add to Home Screen.')}</span>
                            </li>
                        </ol>
                        <div className="modal-actions">
                            <button type="button" className="button button-primary button-wide" onClick={() => setShowIOSGuide(false)}>
                                {tUI('Got it')}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </>
    );
}
