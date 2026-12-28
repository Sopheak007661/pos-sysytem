import React from 'react';
import { BookOpen, Copy, ExternalLink, Globe, Lock, Save, Send, ShieldCheck, Store } from 'lucide-react';
import OnlineOrdersDashboard from './OnlineOrdersDashboard';
import CustomerMenuBotCard from './CustomerMenuBotCard';

export default function OnlinePage({ app }) {
    const { tUI, windowOrigin, windowPath, isAdmin, isSuperAdmin, activeShop, settings, updateTelegramName, setActiveView, cart, shareOrder,
        customerName, total, notify, money, setReceipt } = app;
    const orderUrl = `${windowOrigin}${windowPath}?order=online`;
    const digitalMenuPath = activeShop?.slug ? `/m/${encodeURIComponent(activeShop.slug)}` : `${windowPath}?menu=digital`;
    const digitalMenuUrl = `${windowOrigin}${digitalMenuPath}`;
    const rawBotUsername = activeShop?.telegramBotUsername || settings.telegramBotUsername || '';
    const safeBotUsername = String(rawBotUsername).replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '');
    const botReady = Boolean(activeShop?.telegramBotReady || (activeShop?.telegramBotEnabled && safeBotUsername));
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
            <div className="online-card online-setup-card">
                <div className="saas-card-head">
                    <span className="eyebrow">{tUI('TELEGRAM')}</span>
                    <span className={`saas-status-badge is-${botReady ? 'active' : 'neutral'}`}>
                        {tUI(botReady ? 'Bot Ready' : 'Waiting for Super Admin')}
                    </span>
                </div>
                <h2>{tUI('Telegram Bot')}</h2>
                {isSuperAdmin ? (
                    <form onSubmit={updateTelegramName}>
                        <label className="field-label">{tUI('Bot username')}
                            <div className="telegram-input"><span>t.me/</span><input className="text-field" name="username" defaultValue={safeBotUsername} placeholder="your_cafe_bot" /></div>
                        </label>
                        <button className="button button-primary"><Save size={18} strokeWidth={1.85} />{tUI('Save')}</button>
                    </form>
                ) : (
                    <div className="saas-bot-status">
                        <p className="muted-copy icon-text-inline">
                            <ShieldCheck size={15} aria-hidden="true" />
                            <span>{tUI('Managed by Super Admin. Shop admins cannot change bot settings.')}</span>
                        </p>
                        {safeBotUsername ? (
                            <p><strong>@{safeBotUsername}</strong></p>
                        ) : (
                            <p className="muted-copy">{tUI('No Telegram bot assigned yet.')}</p>
                        )}
                    </div>
                )}
                {safeBotUsername && (botReady || isSuperAdmin) && (
                    <a className="button button-utility" href={`https://t.me/${safeBotUsername}`} target="_blank" rel="noreferrer">
                        <ExternalLink size={18} strokeWidth={1.85} />{tUI('Telegram Bot')}
                    </a>
                )}
            </div>
        )}
        {isAdmin && <CustomerMenuBotCard app={app} />}
    </div></section>;
}
