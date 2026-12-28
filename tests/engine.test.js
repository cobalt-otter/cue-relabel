'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, review, render, summary, verifyExport } = require('../engine.js');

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

function verifySrtFixture() {
  const refText = [
    '1\n00:00:00,000 --> 00:00:02,000\nLin: Alpha one',
    '2\n00:00:03,000 --> 00:00:05,000\n阿岚: Beta two',
    '3\n00:00:06,000 --> 00:00:08,000\nNoor: Gamma three',
    '4\n00:00:09,000 --> 00:00:11,000\nJo: Different source'
  ].join('\n\n') + '\n';
  const editedText = [
    '1\n00:00:00,000 --> 00:00:02,000\nAlpha one',
    '2\n00:00:03,000 --> 00:00:05,000\nBeta two',
    '3\n00:00:06,000 --> 00:00:08,000\nGamma three changed',
    '4\n00:00:09,000 --> 00:00:11,000\nName: Keep inside'
  ].join('\n\n') + '\n';
  const edited = parse(editedText, 'srt');
  return { edited, rows: review(parse(refText, 'srt'), edited) };
}

function verifyVttFixture() {
  const refText = 'WEBVTT\n\n' +
    '00:00.000 --> 00:02.000\nLin: Alpha one\n\n' +
    '00:03.000 --> 00:05.000\nNoor: Beta two\n';
  const editedText = 'WEBVTT\n\nNOTE keep me\n\n' +
    '00:00.000 --> 00:02.000\nAlpha one\n\n' +
    '00:03.000 --> 00:05.000\nBeta two\n';
  const edited = parse(editedText, 'vtt');
  return { edited, rows: review(parse(refText, 'vtt'), edited) };
}

test('verifyExport accepts partial SRT selection and counts wrapped cues', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set([0, 1]);
  const out = render(edited, rows, selected);
  assert.deepEqual(verifyExport(edited, rows, selected, out), { ok: true, cues: 4, labeled: 2 });
});

test('verifyExport accepts unselected payload already containing Name: text', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set([0]);
  const out = render(edited, rows, selected);
  assert.ok(out.includes('Name: Keep inside'));
  assert.deepEqual(verifyExport(edited, rows, selected, out), { ok: true, cues: 4, labeled: 1 });
});

test('verifyExport follows render skip rules for non-ready and missing indices', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set([0, 2, 3, 99]);
  const out = render(edited, rows, selected);
  assert.deepEqual(verifyExport(edited, rows, selected, out), { ok: true, cues: 4, labeled: 1 });
});

test('verifyExport accepts an empty selection with labeled zero', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set();
  assert.deepEqual(verifyExport(edited, rows, selected, render(edited, rows, selected)),
    { ok: true, cues: 4, labeled: 0 });
});

test('verifyExport rejects changed exported speakers with prefix reason', () => {
  const srt = verifySrtFixture();
  const srtSelected = new Set([0, 1]);
  const srtOut = render(srt.edited, srt.rows, srtSelected).replace('Lin: Alpha one', 'Mira: Alpha one');
  assert.deepEqual(verifyExport(srt.edited, srt.rows, srtSelected, srtOut), { ok: false, reason: 'prefix' });

  const vtt = verifyVttFixture();
  const vttSelected = new Set([0]);
  const vttOut = render(vtt.edited, vtt.rows, vttSelected).replace('<v Lin>', '<v Mira>');
  assert.deepEqual(verifyExport(vtt.edited, vtt.rows, vttSelected, vttOut), { ok: false, reason: 'prefix' });
});

test('verifyExport rejects double wrapping with text reason', () => {
  const srt = verifySrtFixture();
  const srtSelected = new Set([0]);
  const srtOut = render(srt.edited, srt.rows, srtSelected).replace('Lin: Alpha one', 'Lin: Lin: Alpha one');
  assert.deepEqual(verifyExport(srt.edited, srt.rows, srtSelected, srtOut), { ok: false, reason: 'text' });

  const vtt = verifyVttFixture();
  const vttSelected = new Set([0]);
  const vttOut = render(vtt.edited, vtt.rows, vttSelected)
    .replace('<v Lin>Alpha one</v>', '<v Lin><v Lin>Alpha one</v></v>');
  assert.deepEqual(verifyExport(vtt.edited, vtt.rows, vttSelected, vttOut), { ok: false, reason: 'text' });
});

test('verifyExport rejects a one-byte edit in an unselected cue as text', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set([0]);
  const out = render(edited, rows, selected).replace('Beta two', 'Beta twO');
  assert.deepEqual(verifyExport(edited, rows, selected, out), { ok: false, reason: 'text' });
});

test('verifyExport rejects changed timestamps with timing and index', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set([0]);
  const out = render(edited, rows, selected)
    .replace('00:00:03,000 --> 00:00:05,000', '00:00:03,000 --> 00:00:05,500');
  assert.deepEqual(verifyExport(edited, rows, selected, out), { ok: false, reason: 'timing', index: 1 });
});

test('verifyExport rejects extra or missing cues with count reason', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set([0]);
  const out = render(edited, rows, selected);
  const more = out + '\n5\n00:00:12,000 --> 00:00:13,000\nExtra line\n';
  assert.deepEqual(verifyExport(edited, rows, selected, more), { ok: false, reason: 'count' });
  const tail = '\n\n4\n00:00:09,000 --> 00:00:11,000\nName: Keep inside';
  const fewer = out.slice(0, out.lastIndexOf(tail)) + '\n';
  assert.deepEqual(verifyExport(edited, rows, selected, fewer), { ok: false, reason: 'count' });
});

test('verifyExport rejects sequence-number and NOTE edits as structure', () => {
  const srt = verifySrtFixture();
  const srtSelected = new Set([0]);
  const srtOut = render(srt.edited, srt.rows, srtSelected).replace('\n2\n00:00:03,000', '\n42\n00:00:03,000');
  assert.deepEqual(verifyExport(srt.edited, srt.rows, srtSelected, srtOut),
    { ok: false, reason: 'structure', index: 1 });

  const vtt = verifyVttFixture();
  const vttSelected = new Set([0]);
  const vttOut = render(vtt.edited, vtt.rows, vttSelected).replace('NOTE keep me', 'NOTE changed');
  assert.deepEqual(verifyExport(vtt.edited, vtt.rows, vttSelected, vttOut),
    { ok: false, reason: 'structure', index: 0 });
});

test('verifyExport rejects CRLF versus LF changes as structure', () => {
  const { edited, rows } = verifyVttFixture();
  const selected = new Set([0]);
  const out = render(edited, rows, selected).replace(/\n/g, '\r\n');
  assert.deepEqual(verifyExport(edited, rows, selected, out),
    { ok: false, reason: 'structure', index: 0 });
});

test('verifyExport returns ok:false without throwing when wrapper moves break syntax or text', () => {
  const { edited, rows } = verifyVttFixture();
  const selected = new Set([0]);
  const out = render(edited, rows, selected);
  const movedAcrossLine = out.replace('\n<v Lin>Alpha one</v>', '<v Lin>\nAlpha one</v>');
  const movedInsideBody = out.replace('<v Lin>Alpha one</v>', 'Alpha <v Lin>one</v>');
  assert.deepEqual(verifyExport(edited, rows, selected, movedAcrossLine), { ok: false, reason: 'parse' });
  assert.doesNotThrow(() => {
    const res = verifyExport(edited, rows, selected, movedInsideBody);
    assert.equal(res.ok, false);
  });
});

test('verifyExport rejects null output and bad VTT header without leaking text in keys', () => {
  const { edited, rows } = verifySrtFixture();
  assert.deepEqual(verifyExport(edited, rows, new Set([0]), null), { ok: false, reason: 'parse' });

  const vtt = verifyVttFixture();
  const vttSelected = new Set([0]);
  const out = render(vtt.edited, vtt.rows, vttSelected);
  const res = verifyExport(vtt.edited, vtt.rows, vttSelected, out.replace('WEBVTT', 'BROKEN SECRET-MARKER'));
  assert.deepEqual(res, { ok: false, reason: 'parse' });
  assert.ok(Object.keys(res).every(key => !key.includes('SECRET-MARKER')));
  assert.ok(!JSON.stringify(res).includes('SECRET-MARKER'));
});

test('verifyExport matches render for bad row speakers and flags injected bad labels', () => {
  const { edited, rows } = verifySrtFixture();
  const badRows = rows.map((row, i) => i === 0 ? { ...row, speaker: 'Bad! Speaker' } : row);
  const selected = new Set([0]);
  const badRowOut = render(edited, badRows, selected);
  assert.deepEqual(verifyExport(edited, badRows, selected, badRowOut), { ok: true, cues: 4, labeled: 0 });

  const injected = render(edited, rows, selected).replace('Lin: Alpha one', 'Bad! Speaker: Alpha one');
  assert.deepEqual(verifyExport(edited, rows, selected, injected), { ok: false, reason: 'prefix' });
});

test('verifyExport never mutates inputs and rejects malformed arguments safely', () => {
  const { edited, rows } = verifySrtFixture();
  const selected = new Set([0, 2]);
  const rowsBefore = JSON.stringify(rows);
  const cuesBefore = edited.cues.map(cue => ({ ...cue }));
  const textBefore = edited.text;
  const selectedBefore = [...selected];
  const out = render(edited, rows, selected);

  assert.equal(verifyExport(edited, rows, selected, undefined).ok, false);
  assert.equal(verifyExport(null, rows, selected, out).ok, false);
  assert.equal(verifyExport({ ...edited, cues: 'broken' }, rows, selected, out).ok, false);
  assert.deepEqual(verifyExport(edited, rows, selected, out), { ok: true, cues: 4, labeled: 1 });
  assert.equal(JSON.stringify(rows), rowsBefore);
  assert.deepEqual(edited.cues, cuesBefore);
  assert.equal(edited.text, textBefore);
  assert.deepEqual([...selected], selectedBefore);
});
