import React from 'react';

export default function Pagination({ page, lastPage, total, from, to, onPageChange, tUI }) {
    if (total === 0) return null;

    return <nav className="pagination" aria-label="Table pagination">
        <span>{tUI('Showing')} {from}–{to} {tUI('of')} {total}</span>
        <div>
            <button type="button" className="button button-outline" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>{tUI('Previous')}</button>
            <span>{tUI('Page')} {page} {tUI('of')} {lastPage}</span>
            <button type="button" className="button button-outline" disabled={page >= lastPage} onClick={() => onPageChange(page + 1)}>{tUI('Next')}</button>
        </div>
    </nav>;
}
