import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    const target = env.VITE_API_TARGET || 'https://kind-courage-production-6ad9ecc7.up.railway.app';

    return {
        base: './',
        plugins: [react()],
        server: {
            host: '0.0.0.0',
            port: 3000,
            allowedHosts: true,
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
            host: '0.0.0.0',
            port: 3000
        },
        build: {
            outDir: 'dist',
            emptyOutDir: true
        }
    };
});