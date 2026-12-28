(function (root) {
  'use strict';

  function fail(line, message) {
    const error = new Error(`Line ${line}: ${message}`);
    error.line = line;
    throw error;
  }

  function milliseconds(value, format, line) {
    const parts = format === 'srt'
      ? /^(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})$/.exec(value)
      : /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
    if (!parts) fail(line, 'Invalid ' + format.toUpperCase() + ' timestamp');
    const time = ((Number(parts[1] || 0) * 60 + Number(parts[2])) * 60 +
      Number(parts[3])) * 1000 + Number(parts[4]);
    if (!Number.isSafeInteger(time)) fail(line, 'Timestamp too large');
    return time;
  }

  // Store offsets into the original string so export never rebuilds the file.
  function parse(text, format) {
    if (format !== 'vtt' && format !== 'srt') fail(1, 'Expected srt or vtt');
    if (text.length > 8 * 1024 * 1024) fail(1, 'File exceeds 8 Mi UTF-16 code units');
    const lines = [];
    const offsets = [];
    let offset = text.startsWith('\uFEFF') ? 1 : 0;
    function addLine(end) {
      if (lines.length >= 300000) fail(300001, 'File exceeds 300000 lines');
      const line = text.slice(offset, end);
      if (line.includes('\0')) fail(lines.length + 1, 'Unexpected NUL, use UTF-8');
      offsets.push(offset);
      lines.push(line);
    }
    for (const newline of text.matchAll(/\r\n?|\n/g)) {
      addLine(newline.index);
      offset = newline.index + newline[0].length;
    }
    addLine(text.length);

    const cues = [];
    let i = 0;
    const blank = line => /^[ \t]*$/.test(line);
    if (format === 'vtt') {
      if (!/^WEBVTT(?:[ \t].*)?$/.test(lines[0])) fail(1, 'Missing WEBVTT header');
      while (i < lines.length && !blank(lines[i])) {
        if (lines[i].includes('-->')) fail(i + 1, 'Expected blank line after header');
        i++;
      }
    }
    while (i < lines.length) {
      if (blank(lines[i])) { i++; continue; }
      const first = i;
      while (i < lines.length && !blank(lines[i])) i++;
      if (format === 'vtt' && /^(?:NOTE(?:[ \t].*)?|STYLE|REGION)$/.test(lines[first])) {
        for (let j = first; j < i; j++) {
          if (lines[j].includes('-->')) fail(j + 1, 'Unexpected arrow in metadata');
        }
        continue;
      }
      let timing = first;
      if (!lines[first].includes('-->')) {
        if (format === 'srt' && !/^\s*\d+\s*$/.test(lines[first])) {
          fail(first + 1, 'Expected SRT number or timing');
        }
        timing++;
      }
      if (timing >= i) fail(first + 1, 'Missing timing');
      const parts = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t]+(.*))?$/.exec(lines[timing].trim());
      if (!parts || parts[3]?.includes('-->')) fail(timing + 1, 'Invalid timing line');
      const start = milliseconds(parts[1], format, timing + 1);
      const end = milliseconds(parts[2], format, timing + 1);
      if (start >= end) fail(timing + 1, 'Cue must end after it starts');
      if (timing + 1 >= i) fail(timing + 1, 'Missing cue text');
      for (let j = timing + 1; j < i; j++) {
        if (lines[j].includes('-->')) fail(j + 1, 'Unexpected arrow, check cue separators');
      }
      const from = offsets[timing + 1];
      const to = offsets[i - 1] + lines[i - 1].length;
      if (cues.length >= 50000) fail(timing + 1, 'File exceeds 50000 cues');
      cues.push({ start, end, text: text.slice(from, to), from, to });
    }
    if (!cues.length) fail(1, 'No subtitle cues');
    return { format, text, cues };
  }

  function normalize(text) {
    // Drop sentence separators but keep punctuation inside numbers and
    // Latin abbreviations. A comma between Han characters is a word break.
    return text.normalize('NFC').toLowerCase()
      .replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
      .replace(/，/g, ',').replace(/．/g, '.')
      .replace(/(?<=\p{Script=Han}),(?=\p{Script=Han})/gu, '')
      .replace(/(?<!\p{N})[。！？!?…、；;"「」『』]|[。！？!?…、；;"「」『』](?!\p{N})/gu, '')
      .replace(/(?<![\p{L}\p{N}])[.,](?!\p{N})|[.,](?![\p{L}\p{N}])/gu, '')
      .replace(/\s+/gu, ' ').trim()
      .replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]) (?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '');
  }

  function safeName(name) {
    return name.length <= 64 && /^[\p{L}][\p{L}\p{M}\p{N} _.'’·-]*$/u.test(name) &&
      !/--| -|- |-$/.test(name);
  }

  function inspect(cue) {
    let body = cue.text.trim()
      .replace(/<\/?(?:i|b|u|c(?:\.[^.\s<>]+)*)>/gi, '').trim();
    let name = null;
    const voice = /^<v(?:\.[^.\s<>]+)*[ \t]+([^\s<>][^<>\r\n]*)>/i.exec(body);
    const colon = /^([^:：\r\n]+)[:：]/.exec(body);
    if (voice) {
      name = voice[1].trim();
      body = body.slice(voice[0].length).trim().replace(/<\/v>$/i, '').trim();
    } else if (colon) {
      name = colon[1].trim();
      body = body.slice(colon[0].length).trim();
    }
    const key = normalize(body);
    // A second voice can be a dash, bracketed role, or an unparsed tag.
    // A false negative here is preferable to attributing both lines to one name.
    const ambiguous = (name !== null && !safeName(name)) ||
      /[<>:：\[\]【】()（）–—]|(?:^|\s)-|-\s/u.test(body);
    return { key, name, ambiguous };
  }

  function describe(cues) {
    const info = cues.map(inspect);
    const counts = new Map();
    for (const { key } of info) counts.set(key, (counts.get(key) || 0) + 1);
    for (const item of info) item.repeated = counts.get(item.key) > 1;
    return info;
  }

  function lowerBound(values, target) {
    let lo = 0, hi = values.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (values[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // Count half-open intersections without materializing all overlapping pairs.
  // The largest end among starts before the query end identifies a sole match.
  function intervalIndex(cues) {
    const order = cues.map((_, i) => i).sort((a, b) => cues[a].start - cues[b].start);
    const starts = order.map(i => cues[i].start);
    const ends = cues.map(cue => cue.end).sort((a, b) => a - b);
    let latest = null;
    const winners = order.map(i => {
      if (latest === null || cues[i].end > cues[latest].end) latest = i;
      return latest;
    });
    return cue => {
      const beforeEnd = lowerBound(starts, cue.end);
      const count = beforeEnd - lowerBound(ends, cue.start + 1);
      return { count, index: count === 1 ? winners[beforeEnd - 1] : null };
    };
  }

  function review(reference, edited) {
    const sources = describe(reference.cues);
    const targets = describe(edited.cues);
    const findSources = intervalIndex(reference.cues);
    const findTargets = intervalIndex(edited.cues);
    // Conflicting references may intersect just part of a long edited cue.
    const conflicts = intervalIndex(reference.cues.filter(cue => findSources(cue).count > 1));
    return edited.cues.map((cue, index) => {
      const target = targets[index];
      const match = findSources(cue);
      const sourceIndex = match.index;
      const row = (reason, speaker = null) => ({ index, sourceIndex, speaker, reason });
      if (target.name !== null && safeName(target.name)) return row('existing');
      if (findTargets(cue).count > 1) return row('overlap');
      if (!match.count) return row('unmatched');
      if (conflicts(cue).count) return row('overlap');
      if (match.count > 1) return row('merge');
      const ref = reference.cues[sourceIndex];
      const source = sources[sourceIndex];
      if (findTargets(ref).count > 1) return row('split');
      if (target.ambiguous || source.ambiguous) return row('multiple');
      if (!source.name) return row('unlabeled');
      if (source.repeated || target.repeated) return row('repeated');
      const duration = Math.max(cue.end - cue.start, ref.end - ref.start);
      const intersection = Math.min(cue.end, ref.end) - Math.max(cue.start, ref.start);
      if (intersection * 10 < duration * 7) return row('timing');
      if (!/[\p{L}\p{N}]/u.test(target.key) || source.key !== target.key) return row('text');
      return row('ready', source.name);
    });
  }

  function render(edited, rows, selected) {
    const pieces = [];
    let offset = 0;
    edited.cues.forEach((cue, index) => {
      const row = rows[index];
      if (!selected.has(index) || row?.index !== index || row.reason !== 'ready' ||
          !row.speaker || !safeName(row.speaker)) return;
      pieces.push(edited.text.slice(offset, cue.from));
      pieces.push(edited.format === 'vtt'
        ? `<v ${row.speaker}>${cue.text}</v>`
        : `${row.speaker}: ${cue.text}`);
      offset = cue.to;
    });
    pieces.push(edited.text.slice(offset));
    return pieces.join('');
  }

  function verifyExport(edited, rows, selected, outputText) {
    try {
      if (!edited || !Array.isArray(edited.cues) || typeof edited.text !== 'string' ||
          typeof outputText !== 'string' || !selected || typeof selected.has !== 'function') {
        return { ok: false, reason: 'parse' };
      }
      let reparsed;
      try {
        reparsed = parse(outputText, edited.format);
      } catch {
        return { ok: false, reason: 'parse' };
      }
      const gotCues = reparsed.cues;
      const count = edited.cues.length;
      if (gotCues.length !== count) return { ok: false, reason: 'count' };

      for (let i = 0; i < count; i++) {
        const oc = edited.cues[i];
        const gc = gotCues[i];
        if (gc.start !== oc.start || gc.end !== oc.end) {
          return { ok: false, reason: 'timing', index: i };
        }
      }

      let labeled = 0;
      for (let i = 0; i < count; i++) {
        const oc = edited.cues[i];
        const gc = gotCues[i];
        const row = Array.isArray(rows) ? rows[i] : undefined;
        const shouldWrap = selected.has(i) && row?.index === i && row.reason === 'ready' &&
          row.speaker && safeName(row.speaker);
        const expected = shouldWrap
          ? (edited.format === 'vtt'
            ? `<v ${row.speaker}>${oc.text}</v>`
            : `${row.speaker}: ${oc.text}`)
          : oc.text;
        if (shouldWrap) labeled++;
        if (gc.text === expected) continue;

        if (!shouldWrap) {
          const gotPrefix = edited.format === 'vtt'
            ? /^<v(?:[ \t]|>)/i.test(gc.text)
            : /^[^:\r\n]+: /.test(gc.text);
          const srcPrefix = edited.format === 'vtt'
            ? /^<v(?:[ \t]|>)/i.test(oc.text)
            : /^[^:\r\n]+: /.test(oc.text);
          return { ok: false, reason: gotPrefix && !srcPrefix ? 'prefix' : 'text' };
        }
        const prefix = edited.format === 'vtt' ? `<v ${row.speaker}>` : `${row.speaker}: `;
        const envelope = gc.text.startsWith(prefix) &&
          (edited.format !== 'vtt' || gc.text.endsWith('</v>'));
        return { ok: false, reason: envelope ? 'text' : 'prefix' };
      }

      for (let i = 0; i <= count; i++) {
        const srcStart = i === 0 ? 0 : edited.cues[i - 1].to;
        const gotStart = i === 0 ? 0 : gotCues[i - 1].to;
        const srcGap = i === count
          ? edited.text.slice(srcStart)
          : edited.text.slice(srcStart, edited.cues[i].from);
        const gotGap = i === count
          ? outputText.slice(gotStart)
          : outputText.slice(gotStart, gotCues[i].from);
        if (srcGap !== gotGap) return { ok: false, reason: 'structure', index: i };
      }
      return { ok: true, cues: count, labeled };
    } catch {
      return { ok: false, reason: 'parse' };
    }
  }


  function summary(rows, selected) {
    if (!Array.isArray(rows)) throw new Error('Expected review rows');
    const byReason = Object.create(null);
    const freq = new Map();
    let confirmed = 0;
    for (const r of rows) {
      byReason[r.reason] = (byReason[r.reason] || 0) + 1;
      if (r.reason === 'ready' && r.speaker) {
        freq.set(r.speaker, (freq.get(r.speaker) || 0) + 1);
        if (selected && selected.has(r.index)) confirmed++;
      }
    }
    const speakers = [...freq].map(([speaker, count]) => ({ speaker, count }))
      .sort((a, b) => b.count - a.count || (a.speaker < b.speaker ? -1 : a.speaker > b.speaker));
    return {
      total: rows.length,
      byReason,
      ready: byReason.ready || 0,
      confirmed,
      pending: rows.length - confirmed,
      speakers,
    };
  }

  const api = { parse, review, render, summary, verifyExport };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CueRelabel = api;
})(globalThis);
