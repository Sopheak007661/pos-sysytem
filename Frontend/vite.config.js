import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    const target = env.VITE_API_TARGET || 'https://pos-sysytem-production.up.railway.app';

    return {
        base: './',
        plugins: [react()],
        server: {
            host: true,
            allowedHosts: ['pos-sysytem-production.up.railway.app'],
            proxy: {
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
            }
        },
        preview: {
            host: true,
            allowedHosts: ['pos-sysytem-production.up.railway.app']
        },
        build: {
            outDir: 'dist',
            emptyOutDir: true
        }
    };
});