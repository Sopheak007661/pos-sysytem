import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DEFAULT_FINANCE_PAGE_SIZE,
    buildFinanceChartModel,
    buildFinanceCsv,
    buildFinanceShareText,
    computeProfitMarginPct,
    convertToKhr,
    convertToUsd,
    formatEntryAmount,
    mergeSevenDaySalesAndSpending,
    sanitizePerPage,
    validateTransactionDraft
} from './financeUtils.js';

test('convertToUsd and convertToKhr handle dual currency accurately', () => {
    assert.equal(convertToUsd(40000, 'KHR', 4000), 10);
    assert.equal(convertToUsd(12.5, 'USD', 4000), 12.5);
    assert.equal(convertToUsd(10000, 'KHR', 0), 2.5); // falls back to 4000
    assert.equal(convertToKhr(12.5, 'USD', 4000), 50000);
    assert.equal(convertToKhr(12345.6, 'KHR', 4000), 12346);
    assert.equal(formatEntryAmount(40000, 'KHR'), '៛40,000');
    assert.equal(formatEntryAmount(12.5, 'USD'), '$12.50');
});

test('sanitizePerPage enforces minimum default 20 and allowed page sizes', () => {
    assert.equal(sanitizePerPage(undefined), DEFAULT_FINANCE_PAGE_SIZE);
    assert.equal(sanitizePerPage(5), 20);
    assert.equal(sanitizePerPage(20), 20);
    assert.equal(sanitizePerPage('50'), 50);
    assert.equal(sanitizePerPage(100), 100);
    assert.equal(sanitizePerPage(999), 20);
});

test('buildFinanceChartModel handles empty and populated datasets cleanly', () => {
    const empty = buildFinanceChartModel([]);
    assert.equal(empty.hasData, false);
    assert.equal(empty.peak, 1);
    assert.deepEqual(empty.points, []);

    const model = buildFinanceChartModel([
        { date: '2026-12-28', incomeUsd: 100, spendingUsd: 40 },
        { date: '2026-12-29', incomeUsd: 50, spendingUsd: 80 }
    ]);
    assert.equal(model.hasData, true);
    assert.equal(model.peak, 100);
    assert.equal(model.points[0].incomePct, 100);
    assert.equal(model.points[0].spendingPct, 40);
    assert.equal(model.points[0].netProfitUsd, 60);
    assert.equal(model.points[1].netProfitUsd, -30);
    assert.equal(model.points[0].label, '12/28');
});

test('validateTransactionDraft rejects invalid inputs and accepts valid entry', () => {
    const invalid = validateTransactionDraft({
        type: 'other',
        category: '',
        title: '   ',
        amount: -5,
        currency: 'EUR',
        transaction_date: 'not-a-date'
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.type);
    assert.ok(invalid.errors.category);
    assert.ok(invalid.errors.title);
    assert.ok(invalid.errors.amount);
    assert.ok(invalid.errors.currency);
    assert.ok(invalid.errors.transaction_date);

    const valid = validateTransactionDraft({
        type: 'spending',
        category: 'Rent',
        title: 'December shop rent',
        amount: 450,
        currency: 'USD',
        transaction_date: '2026-12-31'
    });
    assert.equal(valid.valid, true);
    assert.deepEqual(valid.errors, {});
});

test('buildFinanceShareText formats readable dual-currency summary without emojis', () => {
    const text = buildFinanceShareText({
        shopName: 'Goodday Cafe',
        fromDate: '2026-12-01',
        toDate: '2026-12-31',
        exchangeRate: 4000,
        summary: {
            totalIncomeUsd: 1200,
            totalSpendingUsd: 450,
            netProfitUsd: 750,
            posSalesUsd: 1000,
            manualIncomeUsd: 200,
            posOrderCount: 150,
            posIncluded: true,
            transactionCount: 12
        }
    });
    assert.match(text, /Goodday Cafe/);
    assert.match(text, /2026-12-01 -> 2026-12-31/);
    assert.match(text, /\$1,200\.00/);
    assert.match(text, /៛4,800,000/);
    assert.match(text, /\$450\.00/);
    assert.match(text, /\$750\.00/);
    assert.match(text, /POS Sales: \$1,000\.00 \(150\)/);
});

test('buildFinanceCsv escapes commas, quotes, and formula injection', () => {
    const csv = buildFinanceCsv([
        {
            transactionDate: '2026-12-31',
            type: 'spending',
            category: 'Supplies',
            title: '=SUM(A1:A2)',
            amount: 25.5,
            currency: 'USD',
            amountUsd: 25.5,
            exchangeRateSnapshot: 4000,
            notes: 'Milk, "organic"',
            createdByName: 'Admin'
        }
    ]);
    assert.ok(csv.startsWith('\uFEFFDate,Type,'));
    assert.match(csv, /'=SUM\(A1:A2\)/);
    assert.match(csv, /"Milk, ""organic"""/);
});

test('computeProfitMarginPct and mergeSevenDaySalesAndSpending align 7-day data accurately', () => {
    assert.equal(computeProfitMarginPct(200, 50), 75);
    assert.equal(computeProfitMarginPct(100, 150), -50);
    assert.equal(computeProfitMarginPct(0, 40), -100);
    assert.equal(computeProfitMarginPct(0, 0), 0);

    const merged = mergeSevenDaySalesAndSpending(
        [
            { date: '2026-12-29', sales: 100 },
            { date: '2026-12-30', sales: 50 },
            { date: '2026-12-31', sales: 25 }
        ],
        [
            { date: '2026-12-29', incomeUsd: 120, spendingUsd: 40 },
            { date: '2026-12-31', incomeUsd: 25, spendingUsd: 10 }
        ],
        '2026-12-31'
    );
    assert.equal(merged.todaySpending, 10);
    assert.equal(merged.sevenDaySales, 175);
    assert.equal(merged.sevenDayIncome, 195);
    assert.equal(merged.sevenDaySpending, 50);
    assert.equal(merged.sevenDayProfit, 145);
    assert.equal(merged.profitMarginPct, 74.4);
    assert.equal(merged.days[0].netProfit, 80);
    assert.equal(merged.days[1].spending, 0);
    assert.equal(merged.days[2].netProfit, 15);
});
