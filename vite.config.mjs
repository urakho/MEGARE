import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
    base: '/',
    server: {
        headers: { 'Cache-Control': 'no-store' }
    },
    preview: {
        headers: { 'Cache-Control': 'no-store' }
    },
    plugins: [
        vue(),
        {
            // Classic scripts share globals and must stay in the HTML's defer order.
            name: 'megare-classic-assets',
            apply: 'build',
            transformIndexHtml: {
                order: 'pre',
                handler(html) {
                    return html.replaceAll('<script src="src/', '<script vite-ignore src="src/');
                }
            },
            writeBundle({ dir }) {
                const html = readFileSync('index.html', 'utf8');
                for (const [, script] of html.matchAll(/<script src="(src\/[^"?]+\.js)(?:\?[^"]*)?" defer>/g)) {
                    cpSync(script, join(dir, script));
                }
                // Runtime paths include random covers, atlas names and audio tracks.
                for (const folder of ['pictures', 'music']) {
                    cpSync(folder, join(dir, folder), { recursive: true });
                }
            }
        }
    ]
});
