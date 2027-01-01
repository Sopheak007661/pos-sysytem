import React from 'react';
import { reportBrowserError } from '../utils/errorMonitor';

export default class ErrorMonitorBoundary extends React.Component {
    state = { hasError: false };

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error, info) {
        void reportBrowserError(error, { stack: `${error?.stack || ''}\n${info?.componentStack || ''}` });
    }

    render() {
        if (this.state.hasError) {
            const isKhmer = document.documentElement.lang.toLowerCase().startsWith('km');
            return <main className="error-boundary-fallback" role="alert">
                <h1>{isKhmer ? 'មានបញ្ហាកើតឡើង' : 'Something went wrong'}</h1>
                <p>{isKhmer ? 'កម្មវិធីមិនអាចបង្ហាញទំព័រនេះបានទេ។ សូមផ្ទុកឡើងវិញ ហើយសាកល្បងម្ដងទៀត។' : 'The app could not display this screen. Reload and try again.'}</p>
                <button type="button" className="button button-primary" onClick={() => window.location.reload()}>{isKhmer ? 'ផ្ទុកឡើងវិញ' : 'Reload'}</button>
            </main>;
        }
        return this.props.children;
    }
}
