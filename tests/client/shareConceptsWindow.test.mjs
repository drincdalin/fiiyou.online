import test from 'node:test';
import assert from 'node:assert/strict';
import { windowLayout } from '../../src/ui/shareConcepts/window.js';

/* "Window": one 9:16 card, a teal desktop with a folder icon and one window on it.
   These tests pin the geometry only, so they need no canvas: the drawing code in
   window.js takes every rectangle from windowLayout. */

const W = 1080, H = 1920;
const SAFE_TOP = 190, SAFE_BOTTOM = 190;   // the story safe area the footer has to stay inside
const BOTTOM_CLEAR = 72;                   // the footer's minimum distance from the canvas edge

const L = windowLayout(W, H);

const blocks = {
  desktop: L.desktop,
  window: L.window,
  titleBar: L.titleBar,
  body: L.body,
  photo: L.photo,
  player: L.player,
  bio: L.bio,
  status: L.status,
  footer: L.footer,
};

const insideCanvas = (r) => r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H;
const contains = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y
  && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const bottomOf = (r) => r.y + r.h;

test('window layout: nine named blocks, every one on the 1080 x 1920 canvas', () => {
  assert.deepEqual(Object.keys(blocks), ['desktop', 'window', 'titleBar', 'body', 'photo', 'player', 'bio', 'status', 'footer']);
  for (const [name, r] of Object.entries(blocks)) {
    assert.ok(insideCanvas(r), `${name} leaves the canvas: ${JSON.stringify(r)}`);
  }
  assert.deepEqual(L.desktop, { x: 0, y: 0, w: W, h: H });   // the desktop is the canvas, edge to edge
  assert.ok(insideCanvas(L.icon));
  assert.deepEqual([L.w, L.h], [W, H]);
});

test('window layout: the title bar and body sit inside the frame, a 2px bevel apart', () => {
  assert.ok(contains(L.window, L.titleBar));
  assert.ok(contains(L.window, L.body));
  assert.equal(L.titleBar.x, L.window.x + 2);
  assert.equal(L.titleBar.y, L.window.y + 2);
  assert.equal(L.titleBar.w, L.window.w - 4);
  assert.equal(L.titleBar.y + L.titleBar.h, L.body.y);       // no gap between the title bar and the body
  assert.equal(L.body.w, L.titleBar.w);
  assert.equal(L.body.x, L.titleBar.x);
});

test('window layout: photo, player and bio are one column inside the body, in that order', () => {
  for (const name of ['photo', 'player', 'bio']) assert.ok(contains(L.body, blocks[name]), `${name} leaves the body`);
  assert.deepEqual([L.player.x, L.bio.x], [L.photo.x, L.photo.x]);
  assert.deepEqual([L.player.w, L.bio.w], [L.photo.w, L.photo.w]);
  assert.ok(L.photo.y + L.photo.h <= L.player.y, 'the photo runs into the player');
  assert.ok(L.player.y + L.player.h <= L.bio.y, 'the player runs into the bio');
  assert.ok(bottomOf(L.bio) <= bottomOf(L.body), 'the bio runs out of the body');
  // the gutter above the photo is the same as the ones between the blocks
  assert.equal(L.photo.y - L.body.y, L.player.y - bottomOf(L.photo));
  assert.equal(L.player.y - bottomOf(L.photo), L.bio.y - bottomOf(L.player));
});

test('window layout: the status line is the window\'s last row and stays in the safe area', () => {
  assert.ok(contains(L.window, L.status));
  assert.equal(L.status.x, L.window.x + 2);
  assert.equal(L.status.w, L.window.w - 4);
  assert.equal(L.status.y, bottomOf(L.body));                       // flush under the body
  assert.equal(bottomOf(L.status), bottomOf(L.window) - 2);         // and the frame's bevel closes it
  assert.ok(L.status.y >= SAFE_TOP);
  assert.ok(bottomOf(L.status) <= H - SAFE_BOTTOM, 'the status line is under the story UI');
});

test('window layout: the footer is the address pane of the status line, clear of the bottom edge', () => {
  assert.ok(contains(L.status, L.footer), 'the footer is part of the window, not a separate band');
  assert.ok(L.footer.x > L.status.x, 'the "Done" pane sits to the left of the footer');
  assert.ok(L.footer.w > 0 && L.footer.h > 0);
  assert.ok(H - bottomOf(L.footer) >= BOTTOM_CLEAR, 'the footer is too close to the canvas edge');
  assert.ok(H - bottomOf(L.footer) >= SAFE_BOTTOM, 'the footer is under the story UI');
  assert.ok(L.footer.y >= SAFE_TOP);
});

test('window layout: nothing but the footer runs into the status line', () => {
  // the frame contains the status line and the footer is its right pane, so only the
  // blocks that could grow into it are checked here
  for (const name of ['titleBar', 'body', 'photo', 'player', 'bio']) {
    assert.ok(!overlaps(blocks[name], L.status), `${name} overlaps the status line`);
  }
});

test('window layout: the desktop icon sits above the window, inside the safe area', () => {
  assert.ok(L.icon.y >= SAFE_TOP);
  assert.ok(bottomOf(L.icon) < L.window.y, 'the icon is behind the window');
  assert.ok(H - bottomOf(L.icon) >= SAFE_BOTTOM);
});

test('window layout: a shorter canvas gives way only the photo, never the stacks', () => {
  const short = windowLayout(W, 1600);
  assert.ok(short.photo.h < L.photo.h, 'the photo did not give way');
  assert.equal(short.player.h, L.player.h);
  assert.equal(short.bio.h, L.bio.h);
  assert.equal(short.footer.h, L.footer.h);
  for (const [name, r] of Object.entries(short)) {
    if (typeof r !== 'object' || !('w' in r) || !('h' in r)) continue;
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= 1600, `${name} leaves a 1600px canvas`);
  }
  assert.ok(1600 - bottomOf(short.footer) >= SAFE_BOTTOM);
  assert.ok(contains(short.window, short.status));
  assert.ok(contains(short.status, short.footer));
});
