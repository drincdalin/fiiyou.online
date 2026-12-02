import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketLayout, serialLabel, TICKET_SIZE, TICKET_SAFE } from '../../src/ui/shareConcepts/ticket.js';

/* ---- the Ticket card: geometry only, so this runs with no DOM ---- */

const NAMED = ['header', 'rule', 'photo', 'name', 'handle', 'bio', 'track', 'trackLabel', 'artist', 'serial', 'barcode', 'footerRule', 'footer'];

const geom = () => ticketLayout(1080, 1920);

test('ticket: one 1080 x 1920 canvas, 9:16', () => {
  assert.deepEqual(TICKET_SIZE, { w: 1080, h: 1920 });
  const L = geom();
  assert.equal(L.w, 1080);
  assert.equal(L.h, 1920);
  assert.equal(L.w / L.h, 9 / 16);
  assert.deepEqual(ticketLayout(), L);          // the default size is the card
});

test('ticket: every rectangle sits inside the canvas and inside the sheet', () => {
  const L = geom();
  const canvas = { x: 0, y: 0, w: L.w, h: L.h };
  const inside = (r, box, name) => {
    assert.ok(r.x >= box.x, `${name} starts left of the canvas`);
    assert.ok(r.y >= box.y, `${name} starts above the canvas`);
    assert.ok(r.x + r.w <= box.x + box.w, `${name} runs past the right edge`);
    assert.ok(r.y + r.h <= box.y + box.h, `${name} runs past the bottom edge`);
  };
  inside(L.ticket, canvas, 'ticket');
  inside(L.body, L.ticket, 'body');
  inside(L.stub, L.ticket, 'stub');
  for (const name of NAMED) inside(L[name], L.ticket, name);
  // nothing printed may leave the safe band the story UI covers
  for (const name of NAMED) {
    assert.ok(L[name].y >= TICKET_SAFE, `${name} enters the top overlay`);
    assert.ok(L[name].y + L[name].h <= L.h - TICKET_SAFE, `${name} enters the bottom overlay`);
  }
});

test('ticket: the stub sits below the body, with the perforation between them', () => {
  const L = geom();
  assert.ok(L.stub.y >= L.body.y + L.body.h, 'the stub starts above the end of the body');
  assert.equal(L.body.y + L.body.h, L.perf.y, 'the perforation is the bottom of the body');
  assert.equal(L.stub.y, L.perf.y, 'the stub starts at the perforation');
  assert.ok(L.perf.y > L.body.y && L.perf.y < L.stub.y + L.stub.h);
  assert.equal(L.stub.y + L.stub.h, L.ticket.y + L.ticket.h, 'the stub ends at the bottom of the sheet');

  // the perforation runs the full width of the sheet, and the notches are cut out of both sides
  assert.equal(L.perf.x0, L.ticket.x);
  assert.equal(L.perf.x1, L.ticket.x + L.ticket.w);
  assert.ok(L.perf.notch > 0);
  assert.ok(L.perf.notch < L.body.h / 2);
});

test('ticket: the footer is a terms line well clear of the bottom edge', () => {
  const L = geom();
  const below = L.h - (L.footer.y + L.footer.h);
  assert.ok(below >= 72, `footer only ${below}px off the bottom`);
  assert.ok(below >= TICKET_SAFE, `footer only ${below}px off the bottom, inside the story overlay`);

  // the terms line is the last thing printed, under the serial and the barcode
  assert.ok(L.footer.y > L.barcode.y + L.barcode.h);
  assert.ok(L.footer.y > L.serial.y + L.serial.h);
  assert.ok(L.footerRule.y + L.footerRule.h <= L.footer.y, 'the rule above the footer collides with it');
  assert.ok(L.footerRule.y > L.barcode.y + L.barcode.h);
});

test('ticket: nothing overlaps the perforation line', () => {
  const L = geom();
  const crosses = (r) => L.perf.y > r.y && L.perf.y < r.y + r.h;
  for (const name of NAMED) {
    assert.ok(!crosses(L[name]), `${name} is drawn across the perforation`);
  }
  // and the body keeps its own bottom margin, the stub its top margin
  assert.ok(L.bio.y + L.bio.h < L.perf.y, 'the bio reaches the perforation');
  assert.ok(L.track.y > L.perf.y, 'the track reaches the perforation');
  assert.ok(L.perf.y - (L.bio.y + L.bio.h) >= 24);
  assert.ok(L.track.y - L.perf.y >= 24);
});

test('ticket: the photo is framed by a 4px ink border and a matte, and the name is a wide block', () => {
  const L = geom();
  assert.equal(L.photo.border, 4);
  assert.ok(L.photo.matte >= 8);
  assert.equal(L.photo.image.x, L.photo.x + L.photo.border + L.photo.matte);
  assert.equal(L.photo.image.y, L.photo.y + L.photo.border + L.photo.matte);
  assert.ok(L.photo.image.w > L.photo.w * 0.9);
  assert.ok(L.photo.image.h < L.photo.h);
  assert.ok(L.photo.y > L.rule.y + L.rule.h, 'the photo does not clear the header rule');
  assert.ok(L.name.y > L.photo.y + L.photo.h, 'the name does not clear the photo');
  assert.equal(L.name.w, L.photo.w);
  assert.equal(L.name.x, L.photo.x);
});

test('ticket: the layout scales to another canvas without leaving it', () => {
  for (const [w, h] of [[540, 960], [1080, 1920], [2160, 3840]]) {
    const L = ticketLayout(w, h);
    assert.equal(L.w, w);
    assert.equal(L.h, h);
    for (const name of ['ticket', 'body', 'stub', ...NAMED]) {
      const r = L[name];
      assert.ok(r.x >= 0 && r.y >= 0, `${w}x${h}: ${name} leaves the canvas`);
      assert.ok(r.x + r.w <= w && r.y + r.h <= h, `${w}x${h}: ${name} leaves the canvas`);
    }
    assert.ok(L.stub.y === L.perf.y && L.body.y + L.body.h === L.perf.y);
  }
});

test('ticket: the serial label is zero-padded to four digits', () => {
  assert.equal(serialLabel(1), 'No. 0001');
  assert.equal(serialLabel('7'), 'No. 0007');
  assert.equal(serialLabel('0042'), 'No. 0042');
  assert.equal(serialLabel(1234), 'No. 1234');
  assert.equal(serialLabel(null), 'No. 0001');
});
