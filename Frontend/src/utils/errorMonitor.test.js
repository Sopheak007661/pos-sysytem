import test from 'node:test';
import assert from 'node:assert/strict';
import {
    installErrorMonitor,
    makeTestErrorCode,
    reportBrowserError,
    sanitizeBrowserError
} from './errorMonitor.js';

test('sanitizeBrowserError removes secret values and query strings from stored context', () => {
    globalThis.window = { location: { origin: 'https://example.test', pathname: '/orders?token=secret' } };
    const result = sanitizeBrowserError(
        new Error('password=hunter2 otp=123456 phone=0123456789 access_token=abc123 api_key=xyz789 secret=hidden'),
        { file: 'https://example.test/app.js?api_token=secret', line: 12 }
    );
    assert.doesNotMatch(result.message, /hunter2|123456|0123456789|abc123|xyz789|hidden/);
    assert.equal(result.file, '/app.js');
    assert.equal(result.page, '/orders');
    assert.equal(result.line, 12);
});

test('browser monitoring returns normally when disabled or its sender fails', async () => {
    let listeners = new Map();
    globalThis.window = {
        location: { origin: 'https://example.test', pathname: '/' },
        addEventListener: (name, callback) => listeners.set(name, callback),
        removeEventListener: name => listeners.delete(name)
    };
    let stop = installErrorMonitor({ isEnabled: () => false, send: async () => assert.fail('must not send') });
    assert.equal(await reportBrowserError(new Error('ignored')), false);
    stop();

    const originalWarn = console.warn;
    console.warn = () => {};
    stop = installErrorMonitor({ isEnabled: () => true, send: async () => { throw new Error('monitor unavailable'); } });
    assert.equal(await reportBrowserError(new Error('captured')), false);
    stop();
    stop = installErrorMonitor({ isEnabled: () => true, send: async () => ({ recorded: false }) });
    assert.equal(await reportBrowserError(new Error('storage unavailable')), false);
    stop();
    console.warn = originalWarn;
    assert.equal(listeners.size, 0);
});

test('test error codes contain only uppercase letters', () => {
    assert.match(makeTestErrorCode(), /^[A-Z]{12}$/);
});
