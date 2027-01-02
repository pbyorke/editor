import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP, splitPasted, headingLabel, findHeading, groupIdeas, ideasFile, seriesChoices, bookChoices } from '../js/lib/ideas.js';

const H = [{ id: 'b2', series: 'Alpha', book: 'Two' }, { id: 'a', series: 'Alpha', book: '' }, { id: 'b1', series: 'Alpha', book: 'One' }];
const idea = (id, heading, over = {}) => ({ id, heading, text: id, by: 'Pat', created: new Date(2027, 0, 2, 9, 5), done: false, ...over });

test('an ordinary idea, with its line breaks, is one idea', () => {
  assert.deepEqual(splitPasted('  A dog.\nOr a cat.  '), ['A dog.\nOr a cat.']);
  assert.deepEqual(splitPasted('   \n '), []);
});
test('pasted checkbox lines become one idea each; ticked, empty and heading lines are left out', () => {
  assert.deepEqual(splitPasted('## Book1\n- [ ] One\n- [x] Done\n- [ ] \n- [ ]Two\n'), ['One', 'Two']);
});
test('a paste that also holds ordinary lines is kept whole', () => {
  assert.deepEqual(splitPasted('Remember this:\n- [ ] One'), ['Remember this:\n- [ ] One']);
});
test('a lone heading-like line is an idea, not nothing', () => {
  assert.deepEqual(splitPasted('# 1 rule: show it'), ['# 1 rule: show it']);
});
test('a heading is labeled by series and book', () => {
  assert.equal(headingLabel(H[0]), 'Alpha · Two');
  assert.equal(headingLabel(H[1]), 'Alpha');
});
test('a heading is found again however it is typed', () => {
  assert.equal(findHeading(H, ' alpha ', 'ONE').id, 'b1');
  assert.equal(findHeading(H, 'Alpha', '').id, 'a');
  assert.equal(findHeading(H, 'Alpha', 'Three'), null);
});
test('groups run series first, then books, then the app; done ideas are hidden', () => {
  const ideas = [idea('x', APP), idea('y', 'b2'), idea('z', 'b1', { done: true }), idea('w', 'a')];
  assert.deepEqual(groupIdeas(H, ideas, { showDone: false }).map(g => g.label), ['Alpha', 'Alpha · Two', 'The app']);
  assert.deepEqual(groupIdeas(H, ideas, { showDone: true }).map(g => g.label), ['Alpha', 'Alpha · One', 'Alpha · Two', 'The app']);
});
test('ideas under one heading run oldest first', () => {
  const ideas = [idea('new', 'a', { created: new Date(2027, 0, 3) }), idea('old', 'a')];
  assert.deepEqual(groupIdeas(H, ideas, { showDone: false })[0].ideas.map(i => i.id), ['old', 'new']);
});
test('an idea under a missing heading is not lost', () => {
  assert.deepEqual(groupIdeas(H, [idea('q', 'gone')], { showDone: false }).map(g => [g.label, g.ideas.length]), [['Unfiled', 1]]);
});
test('the file lists every idea, done ones too, with who and when', () => {
  const ideas = [idea('one', 'a'), idea('two\nmore', 'a', { done: true, created: new Date(2027, 0, 3, 9, 5) })];
  assert.equal(ideasFile(H, ideas), '## Alpha\n\n- [ ] one (Pat, 2027-01-02 09:05)\n- [x] two\n  more (Pat, 2027-01-03 09:05)\n');
});

const desk = {
  series: [{ id: 's2', title: 'Beta', order: 2 }, { id: 's1', title: 'Alpha Voyages', order: 1 }],
  books: [{ id: 'y', title: 'Second', seriesId: 's1', place: 2 }, { id: 'x', title: 'First', seriesId: 's1', place: 1 }, { id: 'z', title: 'Loose' }],
};

test('the series list holds the desk’s series in their order, then those only in the box, each once', () => {
  const box = [{ series: 'Zed', book: '' }, { series: 'alpha  voyages', book: 'Third' }, { series: 'Gamma', book: 'One' }];
  assert.deepEqual(seriesChoices(desk, box), ['Alpha Voyages', 'Beta', 'Gamma', 'Zed']);
});
test('the book list holds the series’ books from the desk and the box, each once', () => {
  const box = [{ series: 'ALPHA VOYAGES', book: 'Third' }, { series: 'Alpha Voyages', book: 'first' }, { series: 'Alpha Voyages', book: '' }, { series: 'Beta', book: 'Other' }];
  assert.deepEqual(bookChoices(desk, box, 'Alpha Voyages'), ['First', 'Second', 'Third']);
  assert.deepEqual(bookChoices(desk, box, 'Gamma'), []);
});
