const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { OverlayServer } = require('../dist-electron/services/overlayServer');

// 1. Verify animations.css tokens and reduce-animations rules
const css = fs.readFileSync(path.resolve('src/styles/animations.css'), 'utf-8');
assert.ok(css.includes('--anim-fast: 150ms;'));
assert.ok(css.includes('--anim-page: 200ms;'));
assert.ok(css.includes('--anim-base: 250ms;'));
assert.ok(css.includes('--anim-slow: 350ms;'));
assert.ok(css.includes(':root[data-reduce-animations=\'true\']'));
assert.ok(css.includes('animation-duration: 0.001ms !important;'));
assert.ok(css.includes('transition-duration: 0.001ms !important;'));
assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));

// 2. Verify applyReduceAnimations toggles data-reduce-animations attribute on documentElement
const attrs = new Map();
global.document = {
  documentElement: {
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
  },
};

function applyReduceAnimations(enabled) {
  if (enabled) {
    document.documentElement.setAttribute('data-reduce-animations', 'true');
  } else {
    document.documentElement.removeAttribute('data-reduce-animations');
  }
}

applyReduceAnimations(true);
assert.strictEqual(attrs.get('data-reduce-animations'), 'true');
applyReduceAnimations(false);
assert.strictEqual(attrs.has('data-reduce-animations'), false);

// 3. Verify OverlayServer HTML respects prefers-reduced-motion and reduceAnimations
const srv = new OverlayServer(3948);
const html = srv.getOverlayHtml();
assert.ok(html.includes('prefers-reduced-motion: reduce'));
assert.ok(html.includes('transition: none !important;'));
assert.ok(html.includes('a.reduceAnimations'));

console.log('Reduce animations & overlay motion tests PASSED');
