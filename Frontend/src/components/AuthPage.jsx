import React from 'react';
import { Logo, LanguageSwitch, ThemeSwitch } from './common';

export default function AuthPage({ app }) {
    const { language, changeLanguage, theme, changeTheme, tUI, auth, setAuth, login, loginPending, authMessage, setAuthMessage } = app;
    return <main className="auth-shell">
        <section className="auth-story"><Logo light /><div className="auth-story-copy"><span className="eyebrow eyebrow-light">{tUI('A LITTLE JOY, EVERY DAY')}</span><h1>{tUI('Make room')}<br />{tUI('for a good day.')}</h1><p>{tUI('A calm, simple workspace for the people who make your cafe special.')}</p></div><div className="auth-story-footer">{tUI('Thoughtfully made for independent cafes.')}</div><div className="auth-orb auth-orb-one" /><div className="auth-orb auth-orb-two" /></section>
        <section className="auth-panel"><div className="auth-form-wrap"><div className="auth-language-switch"><LanguageSwitch language={language} onChange={changeLanguage} label={tUI('Language')} /><ThemeSwitch theme={theme} onChange={changeTheme} label={tUI(theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} /></div><span className="eyebrow">{tUI('WELCOME BACK')}</span><h2>{tUI('Sign in to your cafe')}</h2><p className="muted-copy">{tUI('Use your local demo account to get started.')}</p><div className="notice notice-warm auth-notice"><strong>{tUI('Prototype mode')}</strong><span>{tUI('Accounts are stored securely on the cafe server. Do not use real customer data in this demo.')}</span></div><form onSubmit={login} noValidate>
            <label className="field-label">{tUI('Email address')}<input className="text-field" type="email" value={auth.email} onChange={event => { setAuth(previous => ({ ...previous, email: event.target.value })); setAuthMessage(''); }} placeholder="you@yourcafe.com" required autoComplete="username" /></label>
            <label className="field-label">{tUI('Password')}<input className="text-field" type="password" value={auth.password} onChange={event => { setAuth(previous => ({ ...previous, password: event.target.value })); setAuthMessage(''); }} placeholder={tUI('Enter your password')} required autoComplete="current-password" /></label>
            <button className="button button-primary button-wide auth-submit" disabled={loginPending}>{tUI(loginPending ? 'Signing in...' : 'Sign in')} <span>→</span></button>
        </form>
            {authMessage && <p className="form-message" role="alert">{tUI(authMessage)}</p>}
        </div>
        </section>
    </main>;
}
