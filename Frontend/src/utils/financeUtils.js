export const FINANCE_PAGE_SIZES = [20, 50, 100];
export const DEFAULT_FINANCE_PAGE_SIZE = 20;
export const DEFAULT_EXCHANGE_RATE = 4000;

export const INCOME_CATEGORIES = [
    'Daily Sales',
    'Online Orders',
    'Catering',
    'Delivery Settlement',
    'Other Income'
];

export const SPENDING_CATEGORIES = [
    'Rent',
    'Utilities',
    'Ingredients & Supplies',
    'Staff Salaries',
    'Equipment & Maintenance',
    'Marketing',
    'Packaging',
    'Transport',
    'Other Expense'
];

export function normalizeExchangeRate(rawRate) {
    const rate = Number(rawRate);
    return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_EXCHANGE_RATE;
}

export function sanitizePerPage(rawValue) {
    const parsed = Number.parseInt(String(rawValue ?? ''), 10);
    return FINANCE_PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_FINANCE_PAGE_SIZE;
}

export function round2(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function convertToUsd(amount, currency = 'USD', exchangeRate = DEFAULT_EXCHANGE_RATE) {
    const value = Number(amount);
    if (!Number.isFinite(value)) return 0;
    if (String(currency).toUpperCase() === 'KHR') {
        return round2(value / normalizeExchangeRate(exchangeRate));
    }
    return round2(value);
}

export function convertToKhr(amount, currency = 'USD', exchangeRate = DEFAULT_EXCHANGE_RATE) {
    const value = Number(amount);
    if (!Number.isFinite(value)) return 0;
    if (String(currency).toUpperCase() === 'KHR') {
        return Math.round(value);
    }
    return Math.round(value * normalizeExchangeRate(exchangeRate));
}

export function formatUsd(amount) {
    const num = Number(amount || 0);
    const safe = Number.isFinite(num) ? num : 0;
    return safe.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

export function formatKhr(amount) {
    const num = Number(amount || 0);
    const safe = Number.isFinite(num) ? Math.round(num) : 0;
    return `៛${safe.toLocaleString('en-US')}`;
}

export function formatEntryAmount(amount, currency = 'USD') {
    return String(currency).toUpperCase() === 'KHR' ? formatKhr(amount) : formatUsd(amount);
}

export function formatDisplayMoney(usdAmount, currency = 'USD', exchangeRate = DEFAULT_EXCHANGE_RATE) {
    if (String(currency).toUpperCase() === 'KHR') {
        return formatKhr(Number(usdAmount || 0) * normalizeExchangeRate(exchangeRate));
    }
    return formatUsd(usdAmount);
}

export function buildShortDateLabel(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return '';
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return dateStr;
    return `${match[2]}/${match[3]}`;
}

export function buildFinanceChartModel(series = []) {
    const safeSeries = Array.isArray(series)
        ? series.map(point => ({
            date: String(point.date || ''),
            label: buildShortDateLabel(point.date),
            incomeUsd: Math.max(0, round2(point.incomeUsd || 0)),
            manualIncomeUsd: Math.max(0, round2(point.manualIncomeUsd || 0)),
            posSalesUsd: Math.max(0, round2(point.posSalesUsd || 0)),
            spendingUsd: Math.max(0, round2(point.spendingUsd || 0)),
            netProfitUsd: round2((point.incomeUsd || 0) - (point.spendingUsd || 0))
        }))
        : [];

    const maxVal = safeSeries.reduce(
        (acc, point) => Math.max(acc, point.incomeUsd, point.spendingUsd),
        0
    );
    const peak = maxVal > 0 ? maxVal : 1;

    return {
        peak,
        hasData: maxVal > 0 && safeSeries.length > 0,
        points: safeSeries.map(point => ({
            ...point,
            incomePct: point.incomeUsd > 0 ? Math.max(4, Math.round((point.incomeUsd / peak) * 100)) : 0,
            spendingPct: point.spendingUsd > 0 ? Math.max(4, Math.round((point.spendingUsd / peak) * 100)) : 0
        }))
    };
}

export function validateTransactionDraft(draft) {
    const errors = {};
    if (!draft) {
        return { valid: false, errors: { form: 'Invalid transaction data.' } };
    }
    if (draft.type !== 'income' && draft.type !== 'spending') {
        errors.type = 'Select Income or Spending.';
    }
    if (!String(draft.category || '').trim()) {
        errors.category = 'Category is required.';
    }
    if (!String(draft.title || '').trim()) {
        errors.title = 'Title / description is required.';
    }
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
        errors.amount = 'Enter an amount greater than 0.';
    } else if (amount > 999999999999) {
        errors.amount = 'Amount exceeds the maximum allowed value.';
    }
    if (draft.currency !== 'USD' && draft.currency !== 'KHR') {
        errors.currency = 'Select USD or KHR.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(draft.transaction_date || ''))) {
        errors.transaction_date = 'Select a valid transaction date.';
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors
    };
}

export function buildFinanceShareText({
    shopName = 'Shop',
    fromDate = '',
    toDate = '',
    summary = {},
    exchangeRate = DEFAULT_EXCHANGE_RATE,
    labels = {}
}) {
    const rate = normalizeExchangeRate(exchangeRate);
    const totalIncomeUsd = round2(summary.totalIncomeUsd || 0);
    const totalSpendingUsd = round2(summary.totalSpendingUsd || 0);
    const netProfitUsd = round2(summary.netProfitUsd ?? (totalIncomeUsd - totalSpendingUsd));
    const posSalesUsd = round2(summary.posSalesUsd || 0);
    const manualIncomeUsd = round2(summary.manualIncomeUsd || 0);
    const period = fromDate && toDate
        ? (fromDate === toDate ? fromDate : `${fromDate} -> ${toDate}`)
        : (fromDate || toDate || (labels.allDates || 'All Dates'));

    const title = labels.reportTitle || 'Financial Summary Report';
    const lines = [
        `${title}`,
        `${labels.shop || 'Shop'}: ${shopName}`,
        `${labels.period || 'Period'}: ${period}`,
        '----------------------------',
        `${labels.totalIncome || 'Total Income'}: ${formatUsd(totalIncomeUsd)} (${formatKhr(totalIncomeUsd * rate)})`
    ];

    if (summary.posIncluded && (posSalesUsd > 0 || Number(summary.posOrderCount || 0) > 0)) {
        lines.push(`  - ${labels.posSales || 'POS Sales'}: ${formatUsd(posSalesUsd)} (${summary.posOrderCount || 0})`);
        lines.push(`  - ${labels.manualIncome || 'Manual Income'}: ${formatUsd(manualIncomeUsd)}`);
    }

    lines.push(
        `${labels.totalSpending || 'Total Spending'}: ${formatUsd(totalSpendingUsd)} (${formatKhr(totalSpendingUsd * rate)})`,
        `${labels.netProfit || 'Net Profit'}: ${formatUsd(netProfitUsd)} (${formatKhr(netProfitUsd * rate)})`,
        '----------------------------',
        `${labels.records || 'Transactions'}: ${Number(summary.transactionCount || 0)}`,
        `${labels.exchangeRate || 'Exchange Rate'}: 1 USD = ${rate.toLocaleString('en-US')} KHR`
    );

    return lines.join('\n');
}

function escapeCsvCell(value) {
    const raw = String(value ?? '');
    // Guard against spreadsheet formula injection
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (/[",\n\r]/.test(safe)) {
        return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
}

export function buildFinanceCsv(rows = []) {
    const headers = [
        'Date',
        'Type',
        'Category',
        'Title',
        'Amount',
        'Currency',
        'Amount (USD)',
        'Exchange Rate',
        'Notes',
        'Created By'
    ];
    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const row of rows) {
        lines.push([
            row.transactionDate || '',
            row.type || '',
            row.category || '',
            row.title || '',
            row.amount ?? '',
            row.currency || 'USD',
            row.amountUsd ?? '',
            row.exchangeRateSnapshot ?? DEFAULT_EXCHANGE_RATE,
            row.notes || '',
            row.createdByName || ''
        ].map(escapeCsvCell).join(','));
    }
    return `\uFEFF${lines.join('\r\n')}`;
}

export function computeProfitMarginPct(incomeUsd, spendingUsd) {
    const income = Number(incomeUsd || 0);
    const spending = Number(spendingUsd || 0);
    if (!Number.isFinite(income) || income <= 0) {
        return spending > 0 ? -100 : 0;
    }
    return Math.round((((income - spending) / income) * 100) * 10) / 10;
}

export function mergeSevenDaySalesAndSpending(lastSevenDays = [], financeSeries = [], todayDate = '') {
    const spendingByDate = new Map();
    const incomeByDate = new Map();
    for (const point of Array.isArray(financeSeries) ? financeSeries : []) {
        const key = String(point?.date || '');
        if (!key) continue;
        spendingByDate.set(key, Math.max(0, round2(point?.spendingUsd || 0)));
        incomeByDate.set(key, Math.max(0, round2(point?.incomeUsd || 0)));
    }

    const merged = (Array.isArray(lastSevenDays) ? lastSevenDays : []).map(day => {
        const dateKey = String(day?.date || '');
        const posSales = Math.max(0, round2(day?.sales || 0));
        const spending = spendingByDate.get(dateKey) ?? 0;
        // Prefer the higher of POS sales vs combined finance income (which already includes POS + manual income)
        const combinedIncome = Math.max(posSales, incomeByDate.get(dateKey) ?? 0);
        return {
            date: dateKey,
            sales: posSales,
            income: combinedIncome,
            spending,
            netProfit: round2(combinedIncome - spending)
        };
    });

    const sevenDaySales = round2(merged.reduce((sum, d) => sum + d.sales, 0));
    const sevenDayIncome = round2(merged.reduce((sum, d) => sum + d.income, 0));
    const sevenDaySpending = round2(merged.reduce((sum, d) => sum + d.spending, 0));
    const sevenDayProfit = round2(sevenDayIncome - sevenDaySpending);
    const todaySpending = todayDate
        ? (spendingByDate.get(todayDate) ?? 0)
        : (merged.length ? merged[merged.length - 1].spending : 0);

    return {
        days: merged,
        todaySpending,
        sevenDaySales,
        sevenDayIncome,
        sevenDaySpending,
        sevenDayProfit,
        profitMarginPct: computeProfitMarginPct(sevenDayIncome, sevenDaySpending)
    };
}

