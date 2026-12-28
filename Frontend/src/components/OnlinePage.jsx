import React from 'react';
import { BookOpen, Bot, Copy, ExternalLink, FileText, Globe, Lock, Save, Send, ShieldCheck, Store } from 'lucide-react';
import OnlineOrdersDashboard from './OnlineOrdersDashboard';
import CustomerMenuBotCard from './CustomerMenuBotCard';

export default function OnlinePage({ app }) {
    const { tUI, windowOrigin, windowPath, isAdmin, isSuperAdmin, activeShop, settings, updateTelegramName, setActiveView, cart, shareOrder,
        customerName, total, notify, money, setReceipt, onUpgradeClick } = app;
    const orderUrl = `${windowOrigin}${windowPath}?order=online`;
    const digitalMenuPath = activeShop?.slug ? `/m/${encodeURIComponent(activeShop.slug)}` : `${windowPath}?menu=digital`;
    const digitalMenuUrl = `${windowOrigin}${digitalMenuPath}`;
    const isShopPro = String(activeShop?.plan || '').trim().toLowerCase() === 'pro';

    const rawReportBotUsername = isShopPro ? (activeShop?.telegramBotUsername || settings.telegramBotUsername || '') : '';
    const safeReportBotUsername = String(rawReportBotUsername).replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '');
    const reportBotReady = isShopPro && Boolean(activeShop?.telegramBotReady || (activeShop?.telegramBotEnabled && safeReportBotUsername));

    const rawCustomerBotUsername = isShopPro ? (activeShop?.customerBotUsername || '') : '';
    const safeCustomerBotUsername = String(rawCustomerBotUsername).replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '');
    const customerBotReady = isShopPro && Boolean(activeShop?.customerBotReady || (activeShop?.customerBotEnabled && safeCustomerBotUsername));

    const anyBotReady = reportBotReady || customerBotReady;

    return <section>{isAdmin && <OnlineOrdersDashboard tUI={tUI} money={money} onViewReceipt={setReceipt} notify={notify} />}<div className="online-grid">
        <div className="online-card">
            <span className="online-icon"><Globe size={20} strokeWidth={1.85} /></span>
            <span className="eyebrow icon-text-inline"><Lock size={12} strokeWidth={2} aria-hidden="true" />{tUI('Staff Login Required')}</span>
            <h2>{tUI('Online Menu')}</h2>
            <a className="button button-primary" href={`${windowPath}?order=online`} target="_blank" rel="noreferrer"><ExternalLink size={18} strokeWidth={1.85} />{tUI('Open Menu')}</a>
            <button className="button button-utility" onClick={() => navigator.clipboard?.writeText(orderUrl).then(() => notify(tUI('Customer menu link copied.'))).catch(() => notify(tUI('Could not copy the link.')))}><Copy size={18} strokeWidth={1.85} />{tUI('Copy Link')}</button>
            <hr className="online-divider" />
            <button className="button button-utility" onClick={() => setActiveView('pos')}><Store size={18} strokeWidth={1.85} />{tUI('POS')}</button>
            <button className="button button-outline" disabled={!cart.length} onClick={() => shareOrder({ customerName, items: cart, total })}><Send size={18} strokeWidth={1.85} />{tUI('Send')}</button>
        </div>
        <div className="online-card">
            <span className="online-icon"><BookOpen size={20} strokeWidth={1.85} /></span>
            <span className="eyebrow">{tUI('Customer View Only')}</span>
            <h2>{tUI('Digital Menu')}</h2>
            {activeShop?.slug && <small className="muted-copy">{digitalMenuPath}</small>}
            <a className="button button-primary" href={digitalMenuPath} target="_blank" rel="noreferrer"><ExternalLink size={18} strokeWidth={1.85} />{tUI('Open Menu')}</a>
            <button className="button button-utility" onClick={() => navigator.clipboard?.writeText(digitalMenuUrl).then(() => notify(tUI('Digital menu link copied.'))).catch(() => notify(tUI('Could not copy the link.')))}><Copy size={18} strokeWidth={1.85} />{tUI('Copy Link')}</button>
        </div>
        {isAdmin && (
            <div className="online-card online-setup-card shop-bots-card">
                <div className="saas-card-head">
                    <span className="eyebrow">{tUI('TELEGRAM BOTS')}</span>
                    <span className={`saas-status-badge is-${isShopPro && anyBotReady ? 'active' : 'neutral'}`}>
                        {!isShopPro ? tUI('Pro Only') : tUI(anyBotReady ? 'Bot Ready' : 'Waiting for Super Admin')}
                    </span>
                </div>
                <h2>{tUI('Telegram Bots')}</h2>
                <p className="muted-copy">{tUI('Two dedicated Telegram bots provided by Super Admin for each Pro shop.')}</p>

                {!isShopPro ? (
                    <div className="saas-locked-notice">
                        <span>{tUI('Upgrade to Pro to unlock both shop Telegram bots: one for daily sales reports and one for customer orders & receipts by phone number.')}</span>
                        {!isSuperAdmin && (
                            <button type="button" className="button button-outline button-small" onClick={() => onUpgradeClick?.({ message: 'Shop Telegram Bots require the Pro plan.' })}>
                                {tUI('See Pro Features')}
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        {!isSuperAdmin && (
                            <p className="muted-copy icon-text-inline shop-bots-managed-note">
                                <ShieldCheck size={15} aria-hidden="true" />
                                <span>{tUI('Managed by Super Admin. Shop admins cannot change bot settings.')}</span>
                            </p>
                        )}
                        <div className="shop-bots-grid">
                            <div className="shop-bot-item">
                                <div className="saas-card-head">
                                    <strong className="icon-text-inline">
                                        <FileText size={16} strokeWidth={1.85} aria-hidden="true" />
                                        <span>{tUI('Daily Sales Report Bot')}</span>
                                    </strong>
                                    <span className={`saas-status-badge is-${reportBotReady ? 'active' : 'neutral'}`}>
                                        {tUI(reportBotReady ? 'Bot Ready' : 'Waiting for Super Admin')}
                                    </span>
                                </div>
                                <p className="muted-copy">{tUI('Sends automatic daily sales reports to your shop every day.')}</p>
                                {isSuperAdmin ? (
                                    <form onSubmit={updateTelegramName}>
                                        <label className="field-label">{tUI('Bot username')}
                                            <div className="telegram-input"><span>t.me/</span><input className="text-field" name="username" defaultValue={safeReportBotUsername} placeholder="your_cafe_report_bot" /></div>
                                        </label>
                                        <button className="button button-primary"><Save size={18} strokeWidth={1.85} />{tUI('Save')}</button>
                                    </form>
                                ) : safeReportBotUsername ? (
                                    <p className="shop-bot-handle"><strong>@{safeReportBotUsername}</strong></p>
                                ) : (
                                    <p className="muted-copy">{tUI('No Telegram bot assigned yet.')}</p>
                                )}
                                {safeReportBotUsername && (reportBotReady || isSuperAdmin) && (
                                    <a className="button button-utility" href={`https://t.me/${safeReportBotUsername}`} target="_blank" rel="noreferrer">
                                        <ExternalLink size={16} strokeWidth={1.85} />{tUI('Open Report Bot')}
                                    </a>
                                )}
                            </div>

                            <div className="shop-bot-item">
                                <div className="saas-card-head">
                                    <strong className="icon-text-inline">
                                        <Bot size={16} strokeWidth={1.85} aria-hidden="true" />
                                        <span>{tUI('Customer Order & Receipt Bot')}</span>
                                    </strong>
                                    <span className={`saas-status-badge is-${customerBotReady ? 'active' : 'neutral'}`}>
                                        {tUI(customerBotReady ? 'Bot Ready' : 'Waiting for Super Admin')}
                                    </span>
                                </div>
                                <p className="muted-copy">{tUI('Interacts with customers for online orders and sends receipts by customer phone number.')}</p>
                                {safeCustomerBotUsername ? (
                                    <p className="shop-bot-handle"><strong>@{safeCustomerBotUsername}</strong></p>
                                ) : (
                                    <p className="muted-copy">{tUI('No Telegram bot assigned yet.')}</p>
                                )}
                                {isSuperAdmin && (
                                    <small className="muted-copy">{tUI('Customer bot settings are managed in the Customer Menu & Telegram Bot card below.')}</small>
                                )}
                                {safeCustomerBotUsername && (customerBotReady || isSuperAdmin) && (
                                    <a className="button button-utility" href={`https://t.me/${safeCustomerBotUsername}`} target="_blank" rel="noreferrer">
                                        <ExternalLink size={16} strokeWidth={1.85} />{tUI('Open Customer Bot')}
                                    </a>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>
        )}
        {isAdmin && <CustomerMenuBotCard app={app} />}
    </div></section>;
}
