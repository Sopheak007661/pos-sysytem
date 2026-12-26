import React from 'react';
import { cafeDate } from '../utils/cafeDate';

function addDays(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return dt.toISOString().slice(0, 10);
}

function monthStart(dateStr) {
    return `${dateStr.slice(0, 7)}-01`;
}

export function formatDateRangeLabel(startDate, endDate) {
    if (!startDate && !endDate) return '';
    if (!endDate || startDate === endDate) return startDate || endDate;
    return `${startDate} → ${endDate}`;
}

export function formatDateRangeFilename(startDate, endDate) {
    if (!endDate || startDate === endDate) return startDate;
    return `${startDate}-to-${endDate}`;
}

export default function DateRangeFilter({ startDate, endDate, onChange, tUI, idPrefix = 'range' }) {
    const today = cafeDate();
    const sevenDaysStart = addDays(today, -6);
    const thisMonthStart = monthStart(today);

    const activePreset = startDate === today && endDate === today
        ? 'today'
        : startDate === sevenDaysStart && endDate === today
            ? '7d'
            : startDate === thisMonthStart && endDate === today
                ? 'month'
                : '';

    const handleStartChange = value => {
        if (!value) return;
        const nextEnd = value > endDate ? value : endDate;
        onChange(value, nextEnd);
    };

    const handleEndChange = value => {
        if (!value) return;
        const nextStart = value < startDate ? value : startDate;
        onChange(nextStart, value);
    };

    return (
        <div className="date-range-filter">
            <div className="date-range-presets" role="group" aria-label={tUI('Quick date range')}>
                <button
                    type="button"
                    className={`date-range-pill${activePreset === 'today' ? ' is-active' : ''}`}
                    onClick={() => onChange(today, today)}
                >
                    {tUI('Today')}
                </button>
                <button
                    type="button"
                    className={`date-range-pill${activePreset === '7d' ? ' is-active' : ''}`}
                    onClick={() => onChange(sevenDaysStart, today)}
                >
                    {tUI('7 Days')}
                </button>
                <button
                    type="button"
                    className={`date-range-pill${activePreset === 'month' ? ' is-active' : ''}`}
                    onClick={() => onChange(thisMonthStart, today)}
                >
                    {tUI('This Month')}
                </button>
            </div>
            <div className="date-range-inputs">
                <label className="date-filter" htmlFor={`${idPrefix}-start`}>
                    <span>{tUI('FROM')}</span>
                    <input
                        id={`${idPrefix}-start`}
                        type="date"
                        value={startDate}
                        max={endDate || undefined}
                        onChange={event => handleStartChange(event.target.value)}
                    />
                </label>
                <label className="date-filter" htmlFor={`${idPrefix}-end`}>
                    <span>{tUI('TO')}</span>
                    <input
                        id={`${idPrefix}-end`}
                        type="date"
                        value={endDate}
                        min={startDate || undefined}
                        onChange={event => handleEndChange(event.target.value)}
                    />
                </label>
            </div>
        </div>
    );
}
