const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('the live menu has no separate decorative particle canvas or animation', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.doesNotMatch(html, /bgParticleCanvas|Animated background particle system/);
    assert.match(html, /<canvas id="gameCanvas"/);
});
