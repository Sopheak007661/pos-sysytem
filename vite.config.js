import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function normalizeProxyTarget(rawTarget) {
    const fallback = 'https://kind-courage-production-6ad9ecc7.up.railway.app';
    const cleaned = String(rawTarget || fallback)
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/api$/i, '');
    return cleaned || fallback;
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    const target = normalizeProxyTarget(env.VITE_API_TARGET || process.env.VITE_API_TARGET);
    const proxy = {
        '/api': {
            target,
            changeOrigin: true,
            secure: true
        },
        '/storage': {
            target,
            changeOrigin: true,
            secure: true
        }
    };

    return {
        root: 'Frontend',
        base: '/',
        plugins: [react()],
        resolve: {
            dedupe: ['react', 'react-dom']
        },
        optimizeDeps: {
            include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'lucide-react', 'html5-qrcode', 'qrcode.react']
        },
        server: {
            host: '0.0.0.0',
            port: 3000,
            allowedHosts: true,
            proxy
        },
        preview: {
            host: '0.0.0.0',
            port: 3000,
            allowedHosts: true,
            proxy
        },
        build: {
            outDir: 'dist',
            emptyOutDir: true,
            sourcemap: 'hidden'
        }
    };
});

