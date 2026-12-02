import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scrapbookLayout, SCRAPBOOK_SIZE, SCRAPBOOK_SAFE, SCRAPBOOK_ROTATION,
} from '../../src/ui/shareConcepts/scrapbook.js';

/* The share card's geometry is pure maths, so it is tested without a DOM.
   The drawing itself (text, photo, tape, stickers) needs a canvas and is
   checked in the browser preview, not here. */

const RECTS = ['polaroid', 'frame', 'photo', 'caption', 'name', 'handle', 'bio', 'nowPlaying', 'footer'];

const inside = (r, w, h) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
const noOverlap = (a, b) => a.y + a.h <= b.y || b.y + b.h <= a.y || a.x + a.w <= b.x || b.x + b.w <= a.x;

test('scrapbook: the card is 1080 x 1920 (9:16) and every named rect stays on the canvas', () => {
  assert.deepEqual(SCRAPBOOK_SIZE, { w: 1080, h: 1920 });
  assert.equal(SCRAPBOOK_SIZE.w / SCRAPBOOK_SIZE.h, 9 / 16);
  assert.equal(SCRAPBOOK_ROTATION, -2.5);

  const L = scrapbookLayout(1080, 1920);
  assert.equal(L.w, 1080);
  assert.equal(L.h, 1920);
  for (const key of RECTS) {
    const r = L[key];
    assert.ok(r, `missing rect: ${key}`);
    assert.ok(inside(r, L.w, L.h), `${key} leaves the canvas: ${JSON.stringify(r)}`);
  }
});

test('scrapbook: the URL strip is inside the story safe area, 190px from top and bottom', () => {
  const L = scrapbookLayout(1080, 1920);
  assert.equal(L.safe, SCRAPBOOK_SAFE);
  const top = L.footer.y;
  const bottom = L.h - (L.footer.y + L.footer.h);
  assert.ok(top >= SCRAPBOOK_SAFE, `footer is too close to the top: ${top}`);
  assert.ok(bottom >= SCRAPBOOK_SAFE, `footer is too close to the bottom: ${bottom}`);
  assert.ok(bottom >= 64);                       // the old footer rule still holds
  /* The strip is rotated at draw time; check its real, rotated bottom edge,
     not just the upright rect. */
  const rad = (Math.abs(L.footer.rotation) * Math.PI) / 180;
  const rotatedBottom = L.footer.y + L.footer.h / 2 + (L.footer.w / 2) * Math.sin(rad) + (L.footer.h / 2) * Math.cos(rad);
  assert.ok(rotatedBottom <= L.h - SCRAPBOOK_SAFE, `rotated strip is too low: ${rotatedBottom}`);
});

test('scrapbook: the Polaroid and the footer never collide', () => {
  const L = scrapbookLayout(1080, 1920);
  assert.ok(L.polaroid.y + L.polaroid.h < L.footer.y, 'Polaroid runs into the footer');
  assert.ok(noOverlap(L.polaroid, L.footer));
  assert.ok(L.polaroid.y >= SCRAPBOOK_SAFE - 1, 'Polaroid starts above the safe area');
});

test('scrapbook: photo and caption sit inside the Polaroid, caption in the wide bottom strip', () => {
  const L = scrapbookLayout(1080, 1920);
  const { frame, photo, caption } = L;
  assert.ok(inside(photo, frame.x + frame.w, frame.y + frame.h), 'photo is outside the frame');
  assert.ok(photo.x >= frame.x, 'photo starts left of the frame');
  assert.ok(photo.y >= frame.y, 'photo starts above the frame');
  assert.ok(photo.y + photo.h < caption.y, 'caption is not below the photo');
  assert.ok(caption.y + caption.h <= frame.y + frame.h, 'caption leaves the frame');
  assert.ok(caption.y >= photo.y + photo.h, 'caption overlaps the photo');
});

test('scrapbook: the text stack runs in order and nothing overlaps', () => {
  const L = scrapbookLayout(1080, 1920);
  const order = ['name', 'handle', 'bio', 'nowPlaying', 'footer'];
  for (let i = 1; i < order.length; i++) {
    const prev = L[order[i - 1]];
    const next = L[order[i]];
    assert.ok(prev.y + prev.h <= next.y, `${order[i - 1]} overlaps ${order[i]}`);
  }
  assert.ok(L.polaroid.y + L.polaroid.h <= L.name.y, 'Polaroid overlaps the name');
  assert.equal(L.name.size, 120);
  assert.equal(L.handle.size, 34);
  assert.equal(L.bio.size, 40);
  assert.equal(L.bio.maxLines, 3);
});

test('scrapbook: the same design scales to another canvas without leaving it', () => {
  const w = 540, h = 960;
  const L = scrapbookLayout(w, h);
  for (const key of RECTS) assert.ok(inside(L[key], w, h), `${key} leaves a ${w}x${h} canvas`);
  assert.equal(L.name.size, 60);
  assert.equal(L.safe, 95);
  assert.ok(h - (L.footer.y + L.footer.h) >= 95);
  assert.ok(L.polaroid.y + L.polaroid.h < L.footer.y);
});
