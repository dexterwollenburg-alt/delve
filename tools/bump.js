// Bump version.json before each push and stamp the build onto every script in index.html,
// so a phone or the GitHub cache never keeps handing back an old copy.
// Usage: node tools/bump.js "what changed"
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'version.json');
const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { build: 0 };
const v = { build: (old.build || 0) + 1, date: new Date().toISOString().slice(0, 16).replace('T', ' '), note: process.argv[2] || '' };
fs.writeFileSync(file, JSON.stringify(v, null, 2) + '\n');
const html = path.join(__dirname, '..', 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(/(src="js\/[\w.-]+\.js)(\?v=\d+)?"/g, (m, p) => `${p}?v=${v.build}"`));
console.log('version.json ->', v);
