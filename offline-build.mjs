import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

function digest(data) {
    return createHash('sha256').update(data).digest('hex');
}

export function writeWorker(dir) {
    const files = {};
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const path = join(entry.parentPath, entry.name);
        const name = relative(dir, path).replaceAll('\\', '/');
        if (name === 'sw.js' || name === 'update.json') continue;
        files[name] = digest(readFileSync(path));
    }
    const inventory = JSON.stringify(files, Object.keys(files).sort());
    const worker = readFileSync('src/sw.js', 'utf8');
    const build = digest(worker + inventory);
    writeFileSync(join(dir, 'sw.js'), `const build = "${build}";\nconst files = ${inventory};\n${worker}`);
    writeFileSync(join(dir, 'update.json'), JSON.stringify({ build }) + '\n');
}
