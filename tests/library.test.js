const test = require('node:test');
const assert = require('node:assert');
const lib = require('../library.js');
const box = (start = {}) => { const m = new Map(Object.entries(start)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m }; };

test('a draft from the old version is kept', () => {
  const store = box({ [lib.OLD_KEY]: 'my old words' });
  const library = lib.load(store);
  assert.equal(library.drafts[0].text, 'my old words');
  assert.equal(library.drafts.length, 2);
  assert.equal(store.m.get(lib.OLD_KEY), 'my old words');
});
test('drafts survive saving and loading', () => {
  const store = box(); const library = lib.load(store);
  library.drafts[0].text = 'changed'; lib.save(store, library);
  assert.equal(lib.load(store).drafts[0].text, 'changed');
});
test('damaged storage is set aside, not lost', () => {
  const store = box({ [lib.KEY]: '{broken', [lib.OLD_KEY]: 'old' });
  assert.equal(lib.load(store).drafts[0].text, 'old');
  assert.equal(store.m.get(`${lib.KEY}.damaged`), '{broken');
  for (const odd of ['null', '[]', '5', '{"drafts":[null,{"text":5},{"text":"ok","id":"<x>","goal":"9","versions":[{}]}]}']) assert.ok(lib.load(box({ [lib.KEY]: odd })).drafts.length > 0);
});
test('versions are kept, spaced out and limited', () => {
  const draft = lib.makeDraft('one', 0); const t = 1e12;
  lib.edit(draft, 'two', t); lib.edit(draft, 'three', t + 1000);
  assert.deepEqual(draft.versions.map((v) => v.text), ['one']);
  lib.edit(draft, 'four', t + lib.VERSION_GAP + 1);
  assert.deepEqual(draft.versions.map((v) => v.text), ['one', 'three']);
  lib.restore(draft, draft.versions[0], t + 2 * lib.VERSION_GAP);
  assert.equal(draft.text, 'one'); assert.equal(draft.versions.at(-1).text, 'four');
  for (let i = 0; i < 50; i++) lib.edit(draft, `v${i}`, t + (i + 5) * 2 * lib.VERSION_GAP);
  assert.equal(draft.versions.length, lib.MAX_VERSIONS);
});
test('restoring a backup never writes over a draft', () => {
  const library = { drafts: [lib.makeDraft('mine')], last: null }; const { id } = library.drafts[0];
  assert.equal(lib.merge(library, { drafts: [{ id, text: 'mine' }] }).length, 0);
  assert.equal(lib.merge(library, { drafts: [{ id, text: 'other' }, { text: 'new' }] }).length, 2);
  assert.equal(library.drafts[0].text, 'mine');
  assert.equal(new Set(library.drafts.map((d) => d.id)).size, 3);
});
