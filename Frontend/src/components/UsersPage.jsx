import React, { useEffect, useState } from 'react';
import { api, setBilingualSearchParams } from '../services/api';
import Pagination from './Pagination';
import TablePageActions from './TablePageActions';
import UserAvatar from './UserAvatar';
import { DeleteIcon, EditIcon } from './common';

export default function UsersPage({ app }) {
    const { tUI, setUserDraft, search, setSearch, toggleUserActive, deleteUser, initials, userRevision, notify, printRecord, printRecords, bilingualSearchTerms } = app;
    const [page, setPage] = useState(1);
    const [query, setQuery] = useState(search);
    const [pageData, setPageData] = useState({ data: [], current_page: 1, last_page: 1, total: 0, from: 0, to: 0 });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const timer = window.setTimeout(() => setQuery(search.trim()), 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        let active = true;
        const params = new URLSearchParams({ page: String(page) });
        setBilingualSearchParams(params, query, bilingualSearchTerms);
        setLoading(true);
        api.get(`/cashiers?${params}`).then(result => {
            if (!active) return;
            if (page > result.last_page && result.last_page > 0) {
                setPage(result.last_page);
                return;
            }
            setPageData(result);
        }).catch(error => {
            if (active) notify(error.message);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [page, query, userRevision]);

    return <section><div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('YOUR TEAM')}</span><h1>{tUI('People make the place.')}</h1><p>{tUI('Create cashier accounts and manage who can sign in.')}</p></div><button className="button button-primary" onClick={() => setUserDraft({ name: '', email: '', active: true })}>＋ {tUI('Add cashier')}</button></div>
        <div className="admin-toolbar"><div className="search-wrap admin-search"><span className="search-icon">⌕</span><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={tUI('Find a cashier...')} /></div><span className="result-count">{pageData.total} {tUI('cashier accounts')}</span></div>
        <TablePageActions tUI={tUI} total={pageData.total} loading={loading} exportPath="/exports/cashiers" filename="cashiers.csv" notify={notify} onPrint={() => printRecords('cashier', pageData.data, pageData.current_page, pageData.total)} onPrintSummary={() => printRecords('cashier', pageData.data, pageData.current_page, pageData.total, '', true)} />
        <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('TEAM MEMBER')}</th><th>{tUI('EMAIL / LOGIN')}</th><th>{tUI('STATUS')}</th><th className="no-print">{tUI('ACTIONS')}</th></tr></thead><tbody>
            {pageData.data.map(user => <tr key={user.id}><td><div className="table-product"><UserAvatar user={user} /><span><strong>{user.name}</strong><small>{tUI('Cashier')}</small></span></div></td><td>{user.email}</td><td><button className={`availability-toggle${user.active !== false ? ' is-available' : ''}`} onClick={() => toggleUserActive(user)}>{tUI(user.active === false ? 'Disabled' : 'Active')}</button></td><td className="no-print"><div className="row-actions"><button className="text-button record-print-action" onClick={() => printRecord('cashier', user)} aria-label={`${tUI('Print details')} ${user.name}`}>{tUI('Print details')}</button><button type="button" className="icon-button" title={tUI('Edit')} aria-label={`${tUI('Edit')} ${user.name}`} onClick={() => setUserDraft({ ...user, password: '' })}><EditIcon /></button><button type="button" className="icon-button danger-icon" title={tUI('Delete')} aria-label={`${tUI('Delete')} ${user.name}`} onClick={() => deleteUser(user)}><DeleteIcon /></button></div></td></tr>)}
            {loading && <tr className="no-print"><td colSpan="4">{tUI('Loading')}</td></tr>}
        </tbody></table></div>{!loading && !pageData.data.length && <div className="empty-table">{tUI(query ? 'Try a different search or category.' : 'No cashier accounts yet. Add one to let a team member sign in.')}</div>}</div>
        <Pagination page={pageData.current_page} lastPage={pageData.last_page} total={pageData.total} from={pageData.from} to={pageData.to} onPageChange={setPage} tUI={tUI} />
    </section>;
}
