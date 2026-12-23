// The website's not-found page, and leaving after the trial has ended.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { appSource } from '../testing/appSource.js';

const marketing = new URL('../../marketing/', import.meta.url);

test('the not-found page is noindex, has no canonical, and works at any depth', () => {
  const html = readFileSync(new URL('404.html', marketing), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex" \/>/);
  assert.doesNotMatch(html, /rel="canonical"/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.doesNotMatch(readFileSync(new URL('sitemap.xml', marketing), 'utf8'), /404/);
  for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.match(link, /^(\/|#|https:|mailto:)/, link);
    if (!link.startsWith('/')) continue;
    const file = link.endsWith('/') ? `${link.slice(1)}index.html` : link.slice(1);
    assert.equal(existsSync(new URL(file, marketing)), true, link);
  }
});

test('download and delete stay in reach once the trial has ended', () => {
  const src = appSource();
  assert.match(src, /<TrialExpiredScreen[\s\S]{0,900}accountData=\{\([\s\S]{0,300}<AccountData[\s\S]{0,300}trialEnded/);
  assert.match(src, /accountData && \(\s*<details className="paywall-data">/);
});
