import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https://i.ytimg.com https://*.ytimg.com",
  "connect-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-src 'none'"
].join('; ');

// Production-only CSP meta tag. Injected at build time so the Vite dev
// server's inline HMR preamble keeps working during `npm run dev`.
const cspPlugin = {
  name: 'downtube-csp',
  apply: 'build',
  transformIndexHtml(html) {
    return html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`
    );
  }
};

export default defineConfig({
  plugins: [react(), cspPlugin],
  css: {
    postcss: path.resolve(__dirname, 'postcss.config.cjs')
  },
  base: './',
  build: {
    outDir: path.resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true
  }
});
