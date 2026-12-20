import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const directory = path.dirname(fileURLToPath(import.meta.url));

async function loadEnvironmentFile() {
    try {
        const contents = await readFile(path.join(directory, '.env'), 'utf8');
        for (const line of contents.split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
            if (!match || match[1].startsWith('#') || process.env[match[1]] !== undefined) continue;

            let value = match[2];
            if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                value = value.slice(1, -1);
            } else {
                value = value.replace(/\s+#.*$/, '').trim();
            }
            process.env[match[1]] = value;
        }
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

function positiveInteger(value, fallback) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function sleep(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function checkTarget(target, timeoutMs) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = Date.now();

    try {
        const response = await fetch(target.url, {
            method: 'GET',
            headers: { Accept: 'application/json, text/html;q=0.9' },
            cache: 'no-store',
            signal: controller.signal
        });
        let unhealthyPayload = false;
        let dbStatus = 'unknown';
        if (response.headers.get('content-type')?.includes('application/json')) {
            const payload = await response.json().catch(() => null);
            unhealthyPayload = payload?.status === 'error' || payload?.db === 'disconnected';
            if (payload?.db === 'connected') dbStatus = 'up';
            if (payload?.db === 'disconnected') dbStatus = 'down';
        }

        return {
            ok: response.ok && !unhealthyPayload,
            status: response.status,
            durationMs: Date.now() - startedAt,
            detail: unhealthyPayload ? 'health endpoint reports an unhealthy dependency' : `HTTP ${response.status}`,
            dbStatus
        };
    } catch (error) {
        return {
            ok: false,
            status: null,
            durationMs: Date.now() - startedAt,
            detail: error.name === 'AbortError' ? `request timed out after ${timeoutMs} ms` : error.message
        };
    } finally {
        clearTimeout(timeout);
    }
}

async function main() {
    await loadEnvironmentFile();

    let botToken = process.env.BOT_TOKEN?.trim();
    let orderBotToken = process.env.ORDER_BOT_TOKEN?.trim() || botToken;
    let chatId = process.env.CHAT_ID?.trim();

    const targets = [
        { name: 'Laravel API + database', url: process.env.LARAVEL_URL?.trim() || 'http://127.0.0.1:8000/api/health' },
        { name: 'React web app', url: process.env.REACT_URL?.trim() || 'http://localhost:5173' }
    ];
    const checkIntervalMs = positiveInteger(process.env.CHECK_INTERVAL_MS, 15_000);
    const botPollIntervalMs = positiveInteger(process.env.BOT_POLL_INTERVAL_MS, 3_000);
    let reportIntervalMs = positiveInteger(process.env.REPORT_INTERVAL_MS, 7_200_000);
    const alertCooldownMs = positiveInteger(process.env.ALERT_COOLDOWN_MS, 300_000);
    const checkTimeoutMs = positiveInteger(process.env.CHECK_TIMEOUT_MS, 10_000);
    const monitorApiUrl = process.env.MONITOR_API_URL?.trim() || 'http://127.0.0.1:8000/api/monitor';
    const ingestToken = process.env.MONITOR_INGEST_TOKEN?.trim();
    const states = new Map(targets.map(target => [target.name, { down: false, lastAlertAt: 0 }]));
    const botPollState = new Map();
    let nextReportAt = Date.now() + reportIntervalMs;
    let nextConfigSyncAt = Date.now() + 60_000;
    let stopped = false;

    async function sendTelegram(message, targetChatId = chatId, token = botToken, extra = {}) {
        if (!token || !targetChatId) return;
        const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: targetChatId, text: message, disable_web_page_preview: true, ...extra }),
            signal: AbortSignal.timeout(checkTimeoutMs)
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.ok) {
            const description = typeof result?.description === 'string' ? `: ${result.description}` : '';
            throw new Error(`Telegram send failed (HTTP ${response.status})${description}.`);
        }
    }

    async function answerCallbackQuery(callbackQueryId, token, text = '') {
        if (!token || !callbackQueryId) return;
        await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ callback_query_id: callbackQueryId, ...(text ? { text } : {}) }),
            signal: AbortSignal.timeout(checkTimeoutMs)
        }).catch(() => {});
    }

    function formatMoney(value) {
        const number = Number(value ?? 0);
        return `$${Number.isFinite(number) ? number.toFixed(2) : '0.00'}`;
    }

    function orderKeyboard(invoice, mode = 'start') {
        const safe = String(invoice || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 56);
        if (mode === 'invoice') {
            return {
                inline_keyboard: [[
                    { text: '📋 View Order Status', callback_data: `ord:${safe}` },
                    { text: '🔄 Resend Invoice', callback_data: `inv:${safe}` }
                ]]
            };
        }
        return {
            inline_keyboard: [[
                { text: '🧾 Send Invoice', callback_data: `inv:${safe}` },
                { text: '📋 View My Order', callback_data: `ord:${safe}` }
            ]]
        };
    }

    function formatOrderStartMessage(order) {
        const itemCount = Array.isArray(order.items) ? order.items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0) : 0;
        const lines = [
            `Welcome to Goodday Cafe!`,
            `Order found: ${order.invoice}`,
            order.customerName ? `Customer: ${order.customerName}` : null,
            `Items: ${itemCount} · Total: ${formatMoney(order.total)}`,
            order.status ? `Status: ${order.status}` : null,
            '',
            'Tap a button below to receive your invoice or check your order:'
        ];
        return lines.filter(line => line !== null).join('\n').trim();
    }

    function formatOrderSummaryMessage(order) {
        const lines = [
            `Order Details — ${order.invoice}`,
            order.status ? `Status: ${order.status}` : null,
            order.customerName ? `Customer: ${order.customerName}` : null,
            '',
            ...(Array.isArray(order.items) ? order.items.map(item => `• ${item.quantity} × ${item.name} (${formatMoney(Number(item.price) * Number(item.quantity))})`) : []),
            '',
            `Total: ${formatMoney(order.total)}`,
            order.paymentMethod ? `Payment: ${order.paymentMethod}` : null
        ];
        return lines.filter(line => line !== null).join('\n').trim();
    }

    function formatInvoiceMessage(order) {
        const lines = [
            'Goodday Cafe — Order Invoice',
            `Invoice: ${order.invoice}`,
            order.createdAt ? `Date: ${new Date(order.createdAt).toLocaleString()}` : null,
            order.customerName ? `Customer: ${order.customerName}` : null,
            order.customerPhone ? `Contact: ${order.customerPhone}` : null,
            order.status ? `Status: ${order.status}` : null,
            '',
            ...(Array.isArray(order.items) ? order.items.map(item => `${item.quantity} × ${item.name} — ${formatMoney(Number(item.price) * Number(item.quantity))}`) : []),
            '',
            `Subtotal: ${formatMoney(order.subtotal)}`,
            `Tax: ${formatMoney(order.tax)}`,
            `Total: ${formatMoney(order.total)}`,
            order.paymentMethod ? `Payment: ${order.paymentMethod}` : null
        ];
        return lines.filter(line => line !== null).join('\n').trim();
    }

    async function fetchOrderInvoice(invoice) {
        if (!ingestToken) return null;
        const response = await fetch(`${monitorApiUrl}/orders/${encodeURIComponent(invoice)}`, {
            headers: { Authorization: `Bearer ${ingestToken}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(checkTimeoutMs)
        });
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`Order lookup failed (HTTP ${response.status}).`);
        return response.json();
    }

    async function pollSingleBot(token) {
        let state = botPollState.get(token);
        if (!state) {
            state = { offset: null, warnedError: false };
            botPollState.set(token, state);
        }

        if (state.offset === null) {
            const initRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates?offset=-1&limit=1`, {
                signal: AbortSignal.timeout(checkTimeoutMs)
            });
            const initData = await initRes.json().catch(() => null);
            if (!initRes.ok || !initData?.ok) {
                const description = initData?.description || `HTTP ${initRes.status}`;
                if (!state.warnedError) {
                    console.error(`[${new Date().toISOString()}] Order bot polling unavailable: ${description}`);
                    state.warnedError = true;
                }
                return;
            }
            const last = initData.result?.[initData.result.length - 1];
            state.offset = last ? last.update_id + 1 : 0;
            state.warnedError = false;
            return;
        }

        const params = new URLSearchParams({
            offset: String(state.offset),
            limit: '25',
            allowed_updates: JSON.stringify(['message', 'callback_query'])
        });
        const response = await fetch(`https://api.telegram.org/bot${token}/getUpdates?${params}`, {
            signal: AbortSignal.timeout(checkTimeoutMs)
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.ok) {
            const description = data?.description || `HTTP ${response.status}`;
            if (!state.warnedError) {
                console.error(`[${new Date().toISOString()}] Order bot polling failed: ${description}`);
                state.warnedError = true;
            }
            return;
        }
        state.warnedError = false;

        for (const update of data.result || []) {
            if (typeof update?.update_id === 'number') state.offset = Math.max(state.offset, update.update_id + 1);

            const callback = update?.callback_query;
            if (callback?.data && callback?.message?.chat?.id) {
                const targetChatId = callback.message.chat.id;
                const actionMatch = String(callback.data).match(/^(inv|ord):([A-Za-z0-9_-]+)$/);
                if (!actionMatch) {
                    await answerCallbackQuery(callback.id, token);
                    continue;
                }
                const [, action, invoice] = actionMatch;
                await answerCallbackQuery(callback.id, token, action === 'inv' ? 'Sending invoice...' : 'Loading order...');
                try {
                    const order = await fetchOrderInvoice(invoice);
                    if (!order) {
                        await sendTelegram(`Sorry, we could not find invoice ${invoice}. Please contact Goodday Cafe staff.`, targetChatId, token);
                        continue;
                    }
                    if (action === 'inv') {
                        await sendTelegram(formatInvoiceMessage(order), targetChatId, token, { reply_markup: orderKeyboard(order.invoice, 'invoice') });
                        console.log(`[${new Date().toISOString()}] Sent invoice ${order.invoice} to Telegram chat ${targetChatId}.`);
                    } else {
                        await sendTelegram(formatOrderSummaryMessage(order), targetChatId, token, { reply_markup: orderKeyboard(order.invoice, 'start') });
                        console.log(`[${new Date().toISOString()}] Sent order summary ${order.invoice} to Telegram chat ${targetChatId}.`);
                    }
                } catch (error) {
                    console.error(`[${new Date().toISOString()}] Failed to handle callback ${callback.data}: ${error.message}`);
                }
                continue;
            }

            const message = update?.message;
            const targetChatId = message?.chat?.id;
            const text = String(message?.text || '').trim();
            if (!targetChatId || !text) continue;

            const orderMatch = text.match(/^\/start(?:@\w+)?\s+order_([A-Za-z0-9_-]+)/i);
            if (orderMatch) {
                const invoice = orderMatch[1];
                try {
                    const order = await fetchOrderInvoice(invoice);
                    if (!order) {
                        await sendTelegram(`Sorry, we could not find invoice ${invoice}. Please contact Goodday Cafe staff.`, targetChatId, token);
                        continue;
                    }
                    await sendTelegram(formatOrderStartMessage(order), targetChatId, token, { reply_markup: orderKeyboard(order.invoice, 'start') });
                    console.log(`[${new Date().toISOString()}] Sent order action buttons for ${order.invoice} to Telegram chat ${targetChatId}.`);
                } catch (error) {
                    console.error(`[${new Date().toISOString()}] Failed to load order ${invoice}: ${error.message}`);
                }
                continue;
            }

            if (/^\/start(?:@\w+)?$/i.test(text)) {
                await sendTelegram('Welcome to Goodday Cafe! Place an order on our online menu and tap "Open our Telegram bot" to view your order and get your invoice here.', targetChatId, token).catch(() => {});
            }
        }
    }

    async function pollOrderBots() {
        const tokens = [...new Set([orderBotToken, botToken].filter(Boolean))];
        if (!tokens.length || !ingestToken) return;
        for (const token of tokens) {
            try {
                await pollSingleBot(token);
            } catch (error) {
                console.error(`[${new Date().toISOString()}] Bot poll error: ${error.message}`);
            }
        }
    }

    if (process.argv.includes('--test-message')) {
        if (!botToken || !chatId) throw new Error('Configure bot token and chat ID in TelegramBot/.env or from the admin System health page.');
        await sendTelegram('Testing Goodday website ...');
        console.log('Test message sent to the configured Telegram chat.');
        return;
    }

    async function notify(message) {
        if (!botToken || !chatId) { console.log('Telegram alert not sent: bot credentials are not configured.'); return; }
        try {
            await sendTelegram(message);
            console.log(`[${new Date().toISOString()}] Telegram alert sent.`);
        } catch (error) {
            console.error(`[${new Date().toISOString()}] ${error.message}`);
        }
    }

    async function processResult(target, result) {
        const previous = states.get(target.name);
        if (result.ok) {
            states.set(target.name, { ...previous, down: false, lastResult: result });
            if (previous.down) {
                await notify(`✅ RECOVERED: ${target.name}\n${target.url}\nResponded in ${result.durationMs} ms.`);
            }
            return;
        }

        const shouldAlert = !previous.down || Date.now() - previous.lastAlertAt >= alertCooldownMs;
        const state = {
            ...previous,
            down: true,
            lastResult: result,
            downSince: previous.downSince || Date.now(),
            lastAlertAt: shouldAlert ? Date.now() : previous.lastAlertAt
        };
        states.set(target.name, state);

        if (shouldAlert) {
            await notify(`🚨 DOWN: ${target.name}\n${target.url}\n${result.detail}.\nChecked ${new Date().toLocaleString()}.`);
        }
    }

    console.log(`Monitoring ${targets.map(target => target.url).join(' and ')}.`);
    console.log(`Checks every ${checkIntervalMs} ms; summaries every ${reportIntervalMs} ms.`);
    async function syncBotSettings() {
        if (!ingestToken) return;
        try {
            const response = await fetch(`${monitorApiUrl}/config`, { headers: { Authorization: `Bearer ${ingestToken}`, Accept: 'application/json' }, signal: AbortSignal.timeout(checkTimeoutMs) });
            if (!response.ok) return;
            const config = await response.json();
            if (config.bot_token && config.chat_id) { botToken = config.bot_token; chatId = config.chat_id; }
            if (config.order_bot_token) { orderBotToken = config.order_bot_token; }
            else if (config.bot_token && !process.env.ORDER_BOT_TOKEN?.trim()) { orderBotToken = config.bot_token; }
            const interval = positiveInteger(config.report_interval_ms, reportIntervalMs);
            if (interval !== reportIntervalMs) {
                reportIntervalMs = interval;
                nextReportAt = Date.now() + reportIntervalMs;
                console.log(`[${new Date().toISOString()}] Report interval updated to ${reportIntervalMs} ms.`);
            }
        } catch { /* Keep current credentials while Laravel is unavailable. */ }
    }
    async function recordStatuses(results) {
        if (!ingestToken) return;
        const checkedAt = new Date().toISOString();
        const apiResult = results[0];
        const rows = [
            { service: 'Laravel API', status: apiResult.ok || apiResult.dbStatus === 'down' ? 'up' : 'down', http_status: apiResult.status, latency_ms: apiResult.durationMs, detail: apiResult.detail, checked_at: checkedAt },
            { service: 'Database', status: apiResult.dbStatus, http_status: apiResult.status, latency_ms: apiResult.durationMs, detail: apiResult.dbStatus === 'unknown' ? 'Database status unavailable while API is unreachable' : apiResult.dbStatus === 'up' ? 'Database connection healthy' : 'Database connection failed', checked_at: checkedAt },
            { service: 'React web app', status: results[1].ok ? 'up' : 'down', http_status: results[1].status, latency_ms: results[1].durationMs, detail: results[1].detail, checked_at: checkedAt }
        ];
        try {
            const response = await fetch(`${monitorApiUrl}/health`, { method: 'POST', headers: { Authorization: `Bearer ${ingestToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ services: rows }), signal: AbortSignal.timeout(checkTimeoutMs) });
            if (!response.ok) console.error(`Health status recording failed (HTTP ${response.status}).`);
        } catch (error) { console.error(`Could not record health status: ${error.message}`); }
    }
    await syncBotSettings();

    process.on('SIGINT', () => { stopped = true; });
    process.on('SIGTERM', () => { stopped = true; });

    const botPollLoop = (async () => {
        while (!stopped) {
            await pollOrderBots();
            await sleep(botPollIntervalMs);
        }
    })();

    while (!stopped) {
        const cycleStartedAt = Date.now();
        const results = await Promise.all(targets.map(target => checkTarget(target, checkTimeoutMs)));
        for (const [index, result] of results.entries()) {
            await processResult(targets[index], result);
        }
        await recordStatuses(results);
        if (Date.now() >= nextConfigSyncAt) {
            await syncBotSettings();
            nextConfigSyncAt = Date.now() + 60_000;
        }

        if (Date.now() >= nextReportAt) {
            const summary = targets.map(target => {
                const state = states.get(target.name);
                const result = state.lastResult;
                return `${state.down ? '🔴 DOWN' : '🟢 UP'}: ${target.name} (${result?.detail || 'not checked'})`;
            }).join('\n');
            await notify(`Goodday system status summary\n${new Date().toLocaleString()}\n\n${summary}`);
            nextReportAt = Date.now() + reportIntervalMs;
        }

        await sleep(Math.max(0, checkIntervalMs - (Date.now() - cycleStartedAt)));
    }

    await botPollLoop;
    console.log('Health monitor stopped.');
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
