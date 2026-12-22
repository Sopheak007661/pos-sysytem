// import { defineConfig } from 'vite';
// import react from '@vitejs/plugin-react';

// export default defineConfig({
//     base: './',
//     plugins: [react()],
//     server: {
//         proxy: {
//             '/api': 'http://127.0.0.1:8000',
//             '/storage': 'http://127.0.0.1:8000'
//         }
//     },
//     build: {
//         outDir: 'dist',
//         emptyOutDir: true
//     }
// });



import { defineConfig } from 'vite'

export default defineConfig({
  preview: {
    host: true,
    allowedHosts: ['pos-sysytem-production.up.railway.app']
  },
  server: {
    host: true,
    allowedHosts: ['pos-sysytem-production.up.railway.app']
  }
})