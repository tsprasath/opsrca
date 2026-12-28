// Release smoke test. Run after `npm run build`:  npm test
// Checks the built site in dist/ and the data the pages claim.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { execFileSync } from 'node:child_process';

const dist = 'dist';
let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  -> ' + detail : ''}`);
};

if (!existsSync(dist)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk(dist);
const pages = files.filter((f) => extname(f) === '.html');
const site = readFileSync('src/data/site.ts', 'utf8');
const num = (key) => Number(new RegExp(`${key}:\\s*(\\d+)`).exec(site)?.[1]);
const claimed = { patterns: num('patterns'), labs: num('labs'), chatRules: num('chatRules') };

const exists = (url) => {
  const clean = url.split('#')[0].split('?')[0];
  if (!clean || clean === '/') return true;
  const rel = clean.replace(/^\//, '');
  return [rel, join(rel, 'index.html'), rel + '.html'].some((c) => existsSync(join(dist, c)));
};

for (const page of pages) {
  const name = page.replace(/\\/g, '/').replace('dist/', '');
  if (name === '404.html') continue;
  const html = readFileSync(page, 'utf8');
  check(`${name}: title`, /<title>[^<]{5,}<\/title>/.test(html));
  check(`${name}: meta description`, /<meta name="description" content="[^"]{40,}"/.test(html));
  check(`${name}: canonical`, /<link rel="canonical" href="https:\/\/opsrca\.vercel\.app\//.test(html));
  check(`${name}: og:image`, html.includes('property="og:image"'));
  check(`${name}: exactly one h1`, (html.match(/<h1[\s>]/g) ?? []).length === 1);
  check(`${name}: html lang`, html.includes('<html lang="en"'));
  check(`${name}: no leftover MVP wording`, !/\bMVP\b/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i && !/^(dgar|dg\dt|dg\dd)$/.test(id));
  check(`${name}: no duplicate ids`, dup.length === 0, [...new Set(dup)].join(', '));
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  check(`${name}: images have alt`, imgs.every((t) => /\balt=/.test(t)));
  const broken = [...html.matchAll(/href="(\/[^"#?][^"]*)"/g)].map((m) => m[1]).filter((u) => !exists(u));
  check(`${name}: internal links resolve`, broken.length === 0, [...new Set(broken)].join(', '));
}

for (const f of ['robots.txt', 'sitemap-index.xml', 'favicon.svg', 'og.png', '.well-known/security.txt']) {
  check(`asset ${f}`, existsSync(join(dist, f)));
}

// Client scripts must at least parse.
for (const js of readdirSync('public/js')) {
  try {
    execFileSync(process.execPath, ['--check', join('public/js', js)], { stdio: 'pipe' });
    check(`js syntax ${js}`, true);
  } catch (e) {
    check(`js syntax ${js}`, false, String(e.stderr).split('\n')[0]);
  }
}

// Claims on the site must match the code.
const analyzer = readFileSync('public/js/analyzer.js', 'utf8');
const sim = readFileSync('public/js/simulator.js', 'utf8');
const rust = readFileSync('api/chat.rs', 'utf8');
const nPatterns = (analyzer.match(/\bR\("[a-z0-9-]+"/g) ?? []).length;
const nLabs = (sim.match(/title:'\d+ \S+ /g) ?? []).length;
const nRules = (rust.match(/^\s*\(&\[/gm) ?? []).length;
check(`pattern count matches claim (${claimed.patterns})`, nPatterns === claimed.patterns, `found ${nPatterns}`);
check(`lab count matches claim (${claimed.labs})`, nLabs === claimed.labs, `found ${nLabs}`);
check(`chatbot rule count matches claim (${claimed.chatRules})`, nRules === claimed.chatRules, `found ${nRules}`);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
