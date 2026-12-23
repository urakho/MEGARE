import { classicScripts } from './classic-scripts.mjs';
import { writeWorker } from './offline-build.mjs';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Classic scripts share lexical globals. Keep their order and scope intact.
function classicAssets(developerTools, pwaOrigin) {
    const scripts = classicScripts(developerTools);
    return {
        name: 'megare-classic-assets',
        config: () => ({
            define: {
                __CLASSIC_SCRIPTS__: JSON.stringify(scripts),
                __DEVELOPER_TOOLS__: JSON.stringify(developerTools),
                __PWA_ORIGIN__: JSON.stringify(pwaOrigin)
            }
        }),
        transformIndexHtml: {
            order: 'pre',
            handler(html) {
                if (!developerTools) {
                    html = html.replace(/<!-- @dev -->[\s\S]*?<!-- @enddev -->/g, '');
                } else {
                    html = html.replace('<head>', '<head>\n<script>window.MEGARE_DEV = true;</script>');
                }
                return html;
            }
        },
        writeBundle({ dir }) {
            mkdirSync(join(dir, 'src'), { recursive: true });
            for (const url of scripts) {
                const file = url.split('?')[0];
                let code = readFileSync(file, 'utf8');
                if (!developerTools) {
                    code = code.replace(/^[ \t]*\/\/ @dev\r?\n[\s\S]*?^[ \t]*\/\/ @enddev\r?\n/gm, '');
                    // Each timed phase is a plain zero-argument call in the release loop.
                    code = code.replace(/_measureGamePhase\('\w+', ([\w.]+)\);/g, '$1();');
                    if (/@(?:end)?dev\b|_measureGamePhase/.test(code)) {
                        throw new Error(`Unresolved development code in ${file}`);
                    }
                }
                writeFileSync(join(dir, file), code);
            }
            for (const folder of ['pictures', 'music']) {
                cpSync(folder, join(dir, folder), { recursive: true });
            }
            if (pwaOrigin) writeWorker(dir);
        }
    };
}

function pwaOrigin(command, mode) {
    if (command !== 'build') return '';
    if (mode === 'production') return 'https://megare.epicvales.online';
    if (mode === 'offline-test') return 'http://127.0.0.1:4717';
    return '';
}

export default defineConfig(({ command, mode }) => ({
    base: '/',
    appType: 'mpa',
    server: { headers: { 'Cache-Control': 'no-store' } },
    preview: { headers: { 'Cache-Control': 'no-store' } },
    build: {
        target: ['chrome111', 'edge111', 'safari17', 'ios17'],
        license: { fileName: 'license.md' }
    },
    plugins: [vue(), classicAssets(command === 'serve' || mode === 'beta', pwaOrigin(command, mode))]
}));
