'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, review, render, summary } = require('../engine.js');

const track = (...items) => ({ cues: items.map(([start, end, text]) => ({ start, end, text })) });
const single = text => track([0, 1000, text]);
const outcome = (reference, edited) => review(single(reference), single(edited))[0];

test('VTT to SRT keeps numbering, BOM, line endings, whitespace and formatting', () => {
  const ref = parse('WEBVTT\n\n00:01.000 --> 00:02.000\n<v Lin>Doors open at nine.</v>\n\n' +
    'second\n00:00:02.000 --> 00:00:03.000 align:center\n<v 阿岚>请从北门进。</v>', 'vtt');
  const text = '\uFEFF8\r\n00:00:01,000 --> 00:00:02,000\r\n<i>Doors open\nat nine!</i>  \r\n\r\n' +
    '9\r00:00:02,000 --> 00:00:03,000\r请从北\r门进。';
  const edited = parse(text, 'srt');
  const rows = review(ref, edited);
  assert.deepEqual(rows, [
    { index: 0, sourceIndex: 0, speaker: 'Lin', reason: 'ready' },
    { index: 1, sourceIndex: 1, speaker: '阿岚', reason: 'ready' }
  ]);
  assert.equal(render(edited, rows, new Set()), text);
  assert.equal(render(edited, rows, new Set([1])), text.replace('请', '阿岚: 请'));
  assert.equal(render(edited, rows, new Set([0, 1])), text.replace('请', '阿岚: 请').replace('<i>', 'Lin: <i>'));
});

test('SRT to VTT wraps only selected ready payloads, preserving metadata and identifiers', () => {
  const ref = parse('00:00:00,000 --> 00:00:01,000\nJo-Anne: Yep!\n\n' +
    '00:00:01,000 --> 00:00:02,000\nAlice: No.', 'srt');
  const text = '\uFEFFWEBVTT captions\nKind: captions\n\nNOTE first\nline\n\nREGION\nid:R\n\n' +
    'STYLE\n::cue {color: lime}\n\nA\n00:00.000 --> 00:01.000 region:R\nYEP\n\n' +
    'B\n00:01.000 --> 00:02.000\n<v Bob>No.</v>\n\nNOTE done\n';
  const edited = parse(text, 'vtt');
  const rows = review(ref, edited);
  assert.equal(rows[1].reason, 'existing');
  assert.equal(rows[1].speaker, null);
  assert.equal(render(edited, rows, new Set([0, 1])), text.replace('YEP', '<v Jo-Anne>YEP</v>'));
});

test('handles Unicode names, simple formatting, voice classes and mixed case', () => {
  for (const [source, text, name] of [
    ['SPEAKER_00: Hello', 'hello', 'SPEAKER_00'],
    ['<v Speaker_1>Bye', 'bye', 'Speaker_1'],
    ['李明：快走！', '快走', '李明'],
    ['<v.teacher mC Kay>Back now', 'back now!', 'mC Kay'],
    ['<b>Renée:</b> café', 'CAFE\u0301', 'Renée'],
    ['Dr. O’Neill: “Hi!”', 'hi', 'Dr. O’Neill']
  ]) assert.equal(outcome(source, text).speaker, name);
});

test('ambiguous names, additional labels, dialogues, effects and unsafe voices abstain', () => {
  for (const input of [
    'Hello', '[noise] Hello', '[noise]: Hello', '- Alice: Hello', '12: Hello',
    '<v A&B>Hello</v>', '<v A>Hello</v><v B>bye</v>', 'Alice: – Hello\n– Bye',
    'Alice: Hello B: Bye', 'Alice: Hello\nBob: Bye', 'Alice: Hello\n- Bye',
    'Alice: Hello — Bye', '<v Alice>Hello</v> Bye', '12:30'
  ]) {
    const text = input.includes('Bye') ? 'Hello Bye' : 'Hello';
    assert.equal(outcome(input, text).speaker, null, input);
  }
  assert.equal(outcome('A: [Bob] Hello', '[Bob] Hello').speaker, null);
  assert.equal(outcome('12:30', '30').speaker, null);
  for (const text of ['- Hello', '— Hello', 'Bob: Hello', '<v Bob>Hello</v>', '12:30']) {
    assert.equal(outcome('Alice: Hello', text).speaker, null, text);
  }
});

test('different words, changed decimals, punctuation-only and symbols cannot match', () => {
  for (const [a, b] of [['Yes', 'No'], ['1.5', '15'], ['1,5', '15'], ['1．5', '15'], ['1，5', '15'], ['.5', '5'], ['1、5', '15'], ['...', '!'], ['2+3', '23']]) {
    assert.equal(outcome('A: ' + a, b).reason, 'text');
  }
});

test('positive intersection must cover at least 70% of the longer cue', () => {
  const source = single('Amy: Yes');
  for (const [start, end, reason] of [[300, 1300, 'ready'], [301, 1301, 'timing'],
    [0, 699, 'timing'], [0, 1500, 'timing'], [1000, 2000, 'unmatched']]) {
    assert.equal(review(source, track([start, end, 'Yes']))[0].reason, reason);
  }
});

test('splits, merges and same-track overlaps include unlabeled blockers', () => {
  const source = single('A: Yes');
  const target = single('Yes');
  const split = track([0, 800, 'Yes'], [800, 1000, 'No']);
  assert.deepEqual(review(source, split).map(r => r.reason), ['split', 'split']);
  assert.equal(review(track([0, 800, 'A: Yes'], [800, 1000, 'No']), target)[0].reason, 'merge');
  assert.equal(review(track([0, 1100, 'A: Yes'], [1000, 1200, 'No']), target)[0].reason, 'overlap');
  assert.equal(review(source, track([0, 1100, 'Yes'], [1000, 1200, 'No']))[0].reason, 'overlap');
  assert.equal(review(track([0, 800, 'A: Yes'], [700, 1000, 'No']), target)[0].reason, 'overlap');
  assert.equal(review(single('Yes'), target)[0].reason, 'unlabeled');
});

test('repeated dialogue anywhere on either side blocks transfer', () => {
  const repeated = track([5000, 6000, 'YES!'], [0, 1000, 'A: Yes']);
  assert.equal(review(repeated, single('Yes'))[0].reason, 'repeated');
  assert.equal(review(single('A: Yes'), track([0, 1000, 'Yes'], [5000, 6000, 'YES!']))[0].reason, 'repeated');
});

test('out-of-order tracks keep edited order and original source indices', () => {
  const rows = review(track([1000, 2000, 'A: Yes'], [0, 1000, 'B: No']),
    track([0, 1000, 'No'], [1000, 2000, 'Yes']));
  assert.deepEqual(rows.map(r => r.sourceIndex), [1, 0]);
});

test('rejects malformed files with a one-based line number', () => {
  for (const [format, text, line] of [
    ['srt', '1\n\0', 2], ['srt', '', 1], ['srt', '1\ngarbage\nHi', 2], ['srt', '1\n00:00:60,000 --> 00:02:00,000\nHi', 2],
    ['srt', '00:00:00,000 --> 00:00:01,000\n', 1],
    ['vtt', 'WEBVTT\n00:00.000 --> 00:01.000\nHi', 2],
    ['vtt', 'WEBVTT\n\n00:01.000 --> 00:01.000\nHi', 3],
    ['vtt', 'WEBVTT\n\n00:01,000 --> 00:02,000\nHi', 3],
    ['vtt', 'WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n00:02.000 --> 00:03.000\nBye', 5],
    ['vtt', 'WEBVTT\n\nNOTE\n00:01.000 --> 00:02.000\nHi', 4],
    ['vtt', 'garbage', 1], ['vtt', 'WEBVTT\n\nmissing', 3]
  ]) assert.throws(() => parse(text, format), error => error.line === line && error.message.includes('Line ' + line));
});

test('dense intervals do not require a pair matrix', () => {
  const dense = { cues: Array.from({ length: 10000 }, (_, i) => ({ start: i, end: 20000, text: 'Hello' })) };
  const rows = review(dense, dense);
  assert.equal(rows.length, dense.cues.length);
  assert.ok(rows.every(r => r.reason === 'overlap' && r.speaker === null));
});

test('large malformed tag prefixes abstain and parser limits give a line', () => {
  for (const prefix of ['<v' + '.'.repeat(10000), '<v' + ' '.repeat(20000)]) {
    assert.equal(outcome(prefix + 'Hello', 'Hello').speaker, null);
  }
  assert.throws(() => parse('x'.repeat(8 * 1024 * 1024 + 1), 'srt'), { line: 1 });
});

test('summary counts reasons, ranks speakers stably and counts only selected ready rows', () => {
  const rows = [
    { index: 0, reason: 'ready', speaker: 'Lin' },
    { index: 1, reason: 'ready', speaker: '阿岚' },
    { index: 2, reason: 'ready', speaker: 'Lin' },
    { index: 3, reason: 'ready', speaker: 'Noor' },
    { index: 4, reason: 'unmatched', speaker: null },
    { index: 5, reason: 'unmatched', speaker: null },
  ];
  const selected = new Set([0, 1, 4]);
  const s = summary(rows, selected);
  assert.equal(s.total, 6);
  assert.equal(s.ready, 4);
  assert.equal(s.confirmed, 2);
  assert.equal(s.pending, 4);
  assert.equal(s.byReason.unmatched, 2);
  assert.deepEqual(s.speakers, [
    { speaker: 'Lin', count: 2 },
    { speaker: 'Noor', count: 1 },
    { speaker: '阿岚', count: 1 },
  ]);
  // Tie-break for equal counts is deterministic code-unit order, independent of input order.
  assert.deepEqual(summary(rows.slice().reverse(), selected).speakers, s.speakers);
  const empty = summary([], null);
  assert.deepEqual([empty.total, empty.ready, empty.confirmed, empty.pending, empty.speakers.length], [0, 0, 0, 0, 0]);
  assert.deepEqual({ ...empty.byReason }, {});
});
