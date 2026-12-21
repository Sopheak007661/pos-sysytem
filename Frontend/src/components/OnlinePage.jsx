import React from 'react';
import { Copy, ExternalLink, Globe, Save, Send, Store } from 'lucide-react';
import OnlineOrdersDashboard from './OnlineOrdersDashboard';

export default function OnlinePage({ app }) {
    const { tUI, windowOrigin, windowPath, isAdmin, settings, updateTelegramName, setActiveView, cart, shareOrder,
        customerName, total, notify, money } = app;
    const orderUrl = `${windowOrigin}${windowPath}?order=online`;
    return <section>{isAdmin && <OnlineOrdersDashboard tUI={tUI} money={money} />}<div className="online-grid">
        <div className="online-card"><span className="online-icon"><Globe size={20} strokeWidth={1.85} /></span><h2>{tUI('Online Menu')}</h2><a className="button button-primary" href={`${windowPath}?order=online`} target="_blank" rel="noreferrer"><ExternalLink size={18} strokeWidth={1.85} />{tUI('Open Menu')}</a><button className="button button-utility" onClick={() => navigator.clipboard?.writeText(orderUrl).then(() => notify(tUI('Customer menu link copied.'))).catch(() => notify(tUI('Could not copy the link.')))}><Copy size={18} strokeWidth={1.85} />{tUI('Copy Link')}</button><hr className="online-divider" /><button className="button button-utility" onClick={() => setActiveView('pos')}><Store size={18} strokeWidth={1.85} />{tUI('POS')}</button><button className="button button-outline" disabled={!cart.length} onClick={() => shareOrder({ customerName, items: cart, total })}><Send size={18} strokeWidth={1.85} />{tUI('Send')}</button></div>
        {isAdmin && <div className="online-card online-setup-card"><span className="eyebrow">{tUI('TELEGRAM')}</span><h2>{tUI('Telegram Bot')}</h2><form onSubmit={updateTelegramName}><label className="field-label">{tUI('Bot username')}<div className="telegram-input"><span>t.me/</span><input className="text-field" name="username" defaultValue={settings.telegramBotUsername} placeholder="your_cafe_bot" /></div></label><button className="button button-primary"><Save size={18} strokeWidth={1.85} />{tUI('Save')}</button></form>{settings.telegramBotUsername && <a className="button button-utility" href={`https://t.me/${settings.telegramBotUsername}`} target="_blank" rel="noreferrer"><ExternalLink size={18} strokeWidth={1.85} />{tUI('Telegram Bot')}</a>}</div>}
    </div></section>;
}
