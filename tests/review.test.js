'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { parse, review, render } = require('../engine.js');
const sample = require('../sample.js');

test('tour demo leaves eight of ten cues untouched even if every index is requested', () => {
  const ref = parse(sample.reference.text, 'vtt');
  const cut = parse(sample.edited.text, 'srt');
  const rows = review(ref, cut);
  assert.deepEqual(rows.map(r => r.reason), [
    'ready', 'ready', 'repeated', 'repeated', 'overlap',
    'split', 'split', 'merge', 'text', 'unmatched'
  ]);
  assert.equal(render(cut, rows, new Set(rows.keys())),
    cut.text.replace('Doors', 'Lin: Doors').replace('请从', '阿岚: 请从'));
});

test('VTT export agrees with a hand-written fixture and can be reopened', () => {
  const read = name => readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
  const ref = parse(read('roles.srt'), 'srt');
  const cut = parse(read('final.vtt'), 'vtt');
  const rows = review(ref, cut);
  assert.deepEqual(rows.map(r => r.reason), ['ready', 'ready', 'timing', 'multiple']);
  const result = render(cut, rows, new Set([0, 1]));
  assert.equal(result, read('expected.vtt'));
  const reopened = parse(result, 'vtt');
  assert.ok(review(ref, reopened).every(r => r.speaker === null));
  assert.throws(() => parse(read('invalid.srt'), 'srt'), { line: 2 });
});

test('compare the interval index with all pairs on shuffled, nested and touching intervals', () => {
  let seed = 1024;
  const next = n => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  const overlap = (a, b) => Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const intersect = (cues, a) => cues.filter(b => overlap(a, b) > 0);
  let ready = 0;
  for (let iteration = 0; iteration < 200; iteration++) {
    const sources = Array.from({ length: 12 }, (_, n) => {
      const start = next(120);
      return { start, end: start + 1 + next(10), text: 'A: Word ' + n };
    });
    const targets = sources.map((s, n) => ({
      start: s.start + next(2), end: s.end + 1, text: 'Word ' + n
    })).reverse();
    const rows = review({ cues: sources }, { cues: targets });
    targets.forEach((target, i) => {
      const matches = intersect(sources, target);
      const source = matches[0];
      assert.equal(rows[i].sourceIndex, matches.length === 1 ? sources.indexOf(source) : null);
      const eligible = matches.length === 1 && intersect(targets, source).length === 1 &&
        intersect(sources, source).length === 1 && intersect(targets, target).length === 1 &&
        overlap(source, target) >= 0.7 * Math.max(source.end - source.start, target.end - target.start) &&
        source.text === 'A: ' + target.text;
      assert.equal(rows[i].speaker, eligible ? 'A' : null);
      if (eligible) ready++;
    });
  }
  assert.ok(ready > 100);
});

test('abstain on parenthesized roles, combined names and inline dialogue breaks', () => {
  const cue = text => ({ cues: [{ start: 0, end: 1500, text }] });
  for (const line of ['Hello\n(Bob) Bye', '（甲）晚安', '听见了！—走吧', 'Now -wait']) {
    assert.equal(review(cue('Jo: ' + line), cue(line))[0].speaker, null);
  }
  assert.equal(review(cue('Jo - Lee: Hello'), cue('Hello'))[0].speaker, null);
  assert.equal(review(cue('M: 12:30'), cue('12:30'))[0].reason, 'multiple');
});

test('CJK punctuation edits match, but also veto duplicated content', () => {
  const line = (text, start = 0) => ({ start, end: start + 1000, text });
  const source = { cues: [line('红：你好，世界。')] };
  const edited = { cues: [line('你好世界！')] };
  assert.equal(review(source, edited)[0].speaker, '红');
  source.cues.push(line('蓝：你好世界？', 3000));
  assert.equal(review(source, edited)[0].reason, 'repeated');
});

test('NOTE consumes adjacent non-blank STYLE text and lowercase note acts as cue id', () => {
  const meta = 'WEBVTT\n\nNOTE comment\nSTYLE\n::cue { color: red }\n\n' +
    '00:01.000 --> 00:02.000\nHello\n';
  assert.deepEqual(parse(meta, 'vtt').cues.map(c => c.text), ['Hello']);

  const lower = 'WEBVTT\n\nnote\n00:01.000 --> 00:02.000\nHello\n';
  assert.deepEqual(parse(lower, 'vtt').cues.map(c => c.text), ['Hello']);
  assert.throws(() => parse('WEBVTT\n\nnote lowercase\n', 'vtt'), /Missing timing/);
});

test('review handles partial timing ratio before matching sole overlap', () => {
  const reference = {
    cues: [
      { start: 0, end: 1000, text: 'A: alpha' },
      { start: 5000, end: 9000, text: 'B: beta' },
    ],
  };
  const edited = { cues: [{ start: 6000, end: 7000, text: 'beta' }] };
  assert.equal(review(reference, edited)[0].reason, 'timing');
  edited.cues[0] = { start: 5100, end: 8000, text: 'beta' };
  assert.equal(review(reference, edited)[0].reason, 'ready');
});
