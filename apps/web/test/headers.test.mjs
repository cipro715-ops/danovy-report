import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '../public');
const headers = readFileSync(join(publicDir, '_headers'), 'utf8');
const robots = readFileSync(join(publicDir, 'robots.txt'), 'utf8');

describe('Cloudflare Pages public files', () => {
  it('sends a strict CSP and the security headers on every path', () => {
    assert.match(headers, /\n\/\*\n/);
    assert.match(headers, /default-src 'self'/);
    assert.match(headers, /script-src 'self'/);
    assert.match(headers, /style-src 'self'/);
    const cspLine = headers.split('\n').find((line) => line.includes('Content-Security-Policy:'));
    assert.ok(cspLine);
    assert.doesNotMatch(cspLine, /unsafe-inline/);
    assert.match(headers, /font-src 'self'/);
    assert.match(headers, /img-src 'self' data:/);
    assert.match(headers, /connect-src 'self'/);
    assert.match(headers, /object-src 'none'/);
    assert.match(headers, /base-uri 'self'/);
    assert.match(headers, /frame-ancestors 'none'/);
    assert.match(headers, /form-action 'self'/);
    assert.match(headers, /X-Robots-Tag: noindex, nofollow/);
    assert.match(headers, /X-Content-Type-Options: nosniff/);
    assert.match(headers, /Referrer-Policy: no-referrer/);
    assert.match(headers, /Permissions-Policy: camera=\(\), microphone=\(\), geolocation=\(\)/);
    assert.match(headers, /X-Frame-Options: DENY/);
    for (const line of headers.split('\n')) {
      assert.ok(line.length <= 2000, `header line is longer than 2000 characters: ${line.length}`);
    }
  });

  it('tells crawlers not to index the site', () => {
    assert.match(robots, /User-agent: \*/);
    assert.match(robots, /Disallow: \//);
  });
});
