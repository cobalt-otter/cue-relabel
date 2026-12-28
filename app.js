(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const en = {
    privacy: 'Local files only', title: 'Restore speaker names.',
    about: 'Compare two subtitle tracks in the same language. Keep the edited timing and wording, then add only the names you confirm.',
    reference: 'Reference with names', edited: 'Edited subtitles', choose: 'Choose file',
    limits: 'SRT or VTT · UTF-8 · 5 MiB and 50,000 cues per file · Files stay on this device',
    sample: 'Try sample files', reset: 'Reset', review: 'Review cues', filter: 'Show',
    all: 'All cues', ready: 'Suggested', blank: 'No suggestion', selected: 'Confirmed',
    preview: 'Preview', hide: 'Hide preview', download: 'Save a copy',
    back: 'Earlier text', forward: 'Later text', previous: 'Previous', next: 'Next',
    hint: 'Check a name to add it. Unchecked cues and cues without a suggestion stay as edited.',
    bySpeaker: 'Top speakers',
    rules: 'How does matching work?',
    criteria: 'Both cues must match after text normalization and share at least 70% of the longer duration. Repeated dialogue, overlapping voices, splits and merges are skipped. Use tracks on the same clock.',
    export: 'Names come from a leading Name: or <v Name>. A heading can look like a name, so check each suggestion. The copy uses Name: in SRT or <v Name>…</v> in VTT. Changing a file clears your choices.',
    empty: 'No file chosen', pending: 'Reading…', waiting: 'Choose the other track to compare.',
    example: 'Sample', total: 'Total', none: 'No cues in this view.', source: 'Reference', target: 'Edited',
    ambiguous: 'No single reference cue', confirm: 'Confirm', part: 'Part',
    extension: 'Choose a file ending in .srt or .vtt.', size: 'The file exceeds 5 MiB.',
    read: 'Could not read this file. Choose a readable local copy.', encoding: 'Save the file as UTF-8 and try again.',
    parse: 'Check the subtitle structure and file extension.', fail: 'Could not process the subtitles. Check both files and try again.',
    exportVerifyFailed: 'Export check failed. Review your selections and try again.',
    reasons: {
      existing: 'Already labeled', overlap: 'Overlapping cues', split: 'One reference split across cues',
      merge: 'Multiple reference cues at this time', repeated: 'Repeated dialogue', unmatched: 'No cue at this time',
      timing: 'Less than 70% time overlap', unlabeled: 'No usable speaker name', multiple: 'Multiple voices or unclear formatting',
      text: 'Wording differs'
    }
  };
  const zh = {
    privacy: '仅在本机处理', title: '为字幕补回说话人',
    about: '对比两份同语种字幕，保留编辑稿的时间和正文，只添加你逐条确认的姓名。',
    reference: '带说话人的参考稿', edited: '编辑稿', choose: '选择文件',
    limits: 'SRT 或 VTT · UTF-8 · 每份最多 5 MiB、50,000 条 · 文件仅在本机处理',
    sample: '试用示例字幕', reset: '重置', review: '逐条核对', filter: '筛选',
    all: '全部字幕', ready: '有建议', blank: '无建议', selected: '已确认',
    preview: '预览', hide: '收起预览', download: '保存副本',
    back: '上一段', forward: '下一段', previous: '上一页', next: '下一页',
    hint: '勾选姓名即可确认添加。未勾选或没有建议的字幕将保留编辑稿原文。',
    bySpeaker: '建议较多说话人',
    rules: '如何判断匹配？',
    criteria: '两条字幕的文本经规范化后必须相同，时间交集至少占较长一条时长的 70%。重复台词、多人重叠、拆分和合并均跳过。请使用时间轴同步的字幕。',
    export: '从开头的“姓名：”或 <v 姓名> 读取标签。带冒号的标题也可能被当作姓名，请逐条核对。SRT 副本添加“姓名: ”，VTT 添加 <v 姓名>…</v>。更换文件会清空勾选。',
    empty: '尚未选取文件', pending: '读取中…', waiting: '请选取另一份字幕，选好后自动对比。',
    example: '示例', total: '总数', none: '当前筛选下没有字幕。', source: '参考稿', target: '编辑稿',
    ambiguous: '没有唯一对应的参考字幕', confirm: '确认', part: '段落',
    extension: '请选择扩展名为 .srt 或 .vtt 的文件。', size: '文件超过 5 MiB。',
    read: '无法读取文件，请选择可读取的本地副本。', encoding: '请将文件另存为 UTF-8 后重试。',
    parse: '请检查字幕格式和扩展名。', fail: '无法处理字幕，请检查两份文件后重试。',
    exportVerifyFailed: '导出前自检未通过，请检查勾选后重试。',
    reasons: {
      existing: '已有说话人', overlap: '字幕时间重叠', split: '一条参考字幕被拆分',
      merge: '该时段有多条参考字幕', repeated: '台词重复', unmatched: '该时段无对应字幕',
      timing: '时间交集不足 70%', unlabeled: '缺少可用的说话人姓名', multiple: '多人或格式不明确',
      text: '正文不一致'
    }
  };
  let t = navigator.language.toLowerCase().startsWith('zh') ? zh : en;
  const roles = ['reference', 'edited'];
  const tracks = {};
  const selected = new Set();
  const pageSize = 30;
  let rows = null, suggestions = 0, page = 0, sample = false, failed = false;
  let preview = false, parts = [], part = 0;

  function invalidate() {
    rows = null;
    selected.clear();
    page = 0;
    failed = preview = false;
    parts = [];
    $('filter').value = 'all';
    $('rows').replaceChildren();
    $('output').textContent = '';
    $('filename').textContent = '';
    $('result').hidden = $('review').hidden = true;
    $('download').disabled = $('preview').disabled = true;
    $('preview').setAttribute('aria-expanded', 'false');
  }

  function status() {
    const errors = [];
    for (const role of roles) {
      const file = tracks[role];
      $(role + 'Name').textContent = file ? file.name : t.empty;
      if (file?.error) {
        const detail = file.line && t === en ? file.message : file.line ? '第 ' + file.line + ' 行' : '';
        errors.push([t[role], t[file.error], detail].filter(Boolean).join(' · '));
      }
    }
    if (failed) errors.push(t.fail);
    $('error').textContent = errors.join(' / ');
    const loaded = roles.filter(role => tracks[role]);
    $('reset').disabled = loaded.length === 0;
    $('sample').disabled = loaded.length > 0;
    $('intro').hidden = !!rows;
    if (rows) {
      const stats = window.CueRelabel.summary(rows, selected);
      const top = stats.speakers.slice(0, 3).map(item => item.speaker + ' ' + item.count).join(', ');
      $('status').textContent = [sample ? t.example : '', t.total + ' ' + rows.length,
        t.ready + ' ' + stats.ready, t.blank + ' ' + (rows.length - stats.ready),
        t.selected + ' ' + stats.confirmed,
        top ? t.bySpeaker + ': ' + top : ''].filter(Boolean).join('  ·  ');
    } else {
      $('status').textContent = errors.length || !loaded.length ? '' :
        loaded.some(role => !tracks[role].track) ? t.pending : t.waiting;
    }
  }

  function fail() {
    invalidate();
    failed = true;
    status();
  }

  function compare() {
    if (tracks.reference?.track && tracks.edited?.track) {
      try {
        rows = window.CueRelabel.review(tracks.reference.track, tracks.edited.track);
        suggestions = rows.filter(row => row.reason === 'ready').length;
        $('review').hidden = false;
        draw();
        updateOutput();
      } catch {
        fail();
      }
    }
    status();
  }

  function parse(file, text) {
    try {
      file.track = window.CueRelabel.parse(text, file.format);
    } catch (error) {
      file.error = 'parse';
      file.line = error.line;
      file.message = error.message;
    }
  }

  async function choose(role, input) {
    if (!input) return;
    if (sample) reset();
    invalidate();
    const file = tracks[role] = {name: input.name, format: /\.(srt|vtt)$/i.exec(input.name)?.[1].toLowerCase()};
    if (!file.format) file.error = 'extension';
    else if (input.size > 5 * 1024 * 1024) file.error = 'size';
    status();
    if (file.error) return;

    let buffer;
    try {
      buffer = await input.arrayBuffer();
    } catch {
      file.error = 'read';
    }
    // A reset or another choice can retire this read while it is pending.
    if (tracks[role] !== file) return;
    if (buffer) {
      try {
        parse(file, new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(buffer));
      } catch {
        file.error = 'encoding';
      }
    }
    compare();
  }

  function reset() {
    sample = false;
    for (const role of roles) {
      delete tracks[role];
      $(role).value = '';
    }
    invalidate();
    status();
  }

  function node(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  }

  function time(ms) {
    const pad = n => String(Math.floor(n)).padStart(2, '0');
    return pad(ms / 3600000) + ':' + pad(ms / 60000 % 60) + ':' + pad(ms / 1000 % 60) +
      '.' + String(ms % 1000).padStart(3, '0');
  }

  function evidence(name, cue) {
    const box = document.createElement('div');
    box.append(node('div', 'meta', cue ? name + ' · ' + time(cue.start) + ' – ' + time(cue.end) : name));
    box.append(node('p', 'cue', cue ? cue.text : t.ambiguous));
    return box;
  }

  function card(row) {
    const article = document.createElement('article');
    const number = '#' + (row.index + 1);
    const decision = document.createElement('div');
    decision.className = 'decision';
    if (row.reason === 'ready') {
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = selected.has(row.index);
      check.dataset.index = row.index;
      check.setAttribute('aria-label', [t.confirm, number, row.speaker].join(' '));
      check.onchange = () => {
        if (check.checked) selected.add(row.index);
        else selected.delete(row.index);
        status();
        if ($('filter').value === 'selected') {
          draw();
          $('filter').focus();
        }
        updateOutput();
      };
      label.append(check, node('bdi', '', row.speaker));
      decision.append(label);
    } else {
      decision.textContent = t.reasons[row.reason] || t.blank;
    }
    article.append(node('div', 'meta', number), evidence(t.target, tracks.edited.track.cues[row.index]),
      evidence(t.source, tracks.reference.track.cues[row.sourceIndex]), decision);
    return article;
  }

  function draw() {
    const filter = $('filter').value;
    const visible = filter === 'all' ? rows : rows.filter(row => filter === 'selected' ?
      selected.has(row.index) : (filter === 'ready') === (row.reason === 'ready'));
    page = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1));
    const start = page * pageSize;
    const end = Math.min(start + pageSize, visible.length);
    $('rows').replaceChildren(...visible.slice(start, end).map(card));
    $('range').textContent = visible.length ? (start + 1) + '–' + end + ' / ' + visible.length : t.none;
    $('previous').disabled = page === 0;
    $('next').disabled = end === visible.length;
  }

  function filename() {
    const file = tracks.edited;
    const stem = Array.from(file.name.slice(0, -4).replace(/[^\p{L}\p{N}_-]+/gu, '-')).slice(0, 48).join('');
    return (stem || 'subtitles') + '-relabeled.' + file.format;
  }

  function render() {
    return window.CueRelabel.render(tracks.edited.track, rows, selected);
  }

  function showPart() {
    $('output').textContent = parts[part];
    $('output').scrollTop = 0;
    $('segment').textContent = t.part + ' ' + (part + 1) + ' / ' + parts.length;
    $('back').disabled = part === 0;
    $('forward').disabled = part + 1 >= parts.length;
  }

  function updateOutput() {
    $('download').disabled = selected.size === 0;
    $('preview').disabled = false;
    $('preview').textContent = preview ? t.hide : t.preview;
    $('preview').setAttribute('aria-expanded', String(preview));
    $('result').hidden = !preview;
    $('output').textContent = '';
    parts = [];
    if (!preview) return;
    try {
      $('filename').textContent = filename();
      const text = render();
      // Bound the visible text even if one cue occupies most of the file.
      for (let start = 0; start < text.length;) {
        let end = Math.min(start + 32000, text.length);
        if (end < text.length) {
          const newline = text.slice(start + 16000, end).lastIndexOf('\n');
          if (newline >= 0) end = start + 16001 + newline;
          else if (/[\uD800-\uDBFF\r]/.test(text[end - 1])) end--;
        }
        parts.push(text.slice(start, end));
        start = end;
      }
      part = Math.min(part, parts.length - 1);
      showPart();
    } catch {
      fail();
    }
  }

  $('download').onclick = () => {
    if (!rows || !selected.size) return;
    try {
      const text = render();
      if (!window.CueRelabel.verifyExport(tracks.edited.track, rows, selected, text).ok) {
        $('error').textContent = t.exportVerifyFailed;
        return;
      }
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      link.href = url;
      link.download = filename();
      link.click();
    } catch {
      fail();
    }
  };
  $('preview').onclick = () => {
    if (!rows) return;
    preview = !preview;
    part = 0;
    updateOutput();
    if (preview) $('result').scrollIntoView({ block: 'nearest' });
  };
  $('back').onclick = () => { part--; showPart(); };
  $('forward').onclick = () => { part++; showPart(); };
  $('filter').onchange = () => { page = 0; draw(); };
  function move(delta) {
    page += delta;
    draw();
    $('rows').focus();
    $('rows').scrollIntoView();
  }
  $('previous').onclick = () => move(-1);
  $('next').onclick = () => move(1);
  for (const role of roles) {
    $(role).onchange = () => {
      const file = $(role).files[0];
      $(role).value = '';
      choose(role, file);
    };
  }
  $('reset').onclick = reset;
  $('sample').onclick = () => {
    reset();
    sample = true;
    for (const role of roles) {
      const {name, text} = window.CueSample[role];
      const file = tracks[role] = {name, format: name.slice(-3).toLowerCase()};
      parse(file, text);
    }
    compare();
  };

  function translate() {
    document.documentElement.lang = t === en ? 'en' : 'zh-CN';
    $('language').lang = t === en ? 'zh-CN' : 'en';
    $('language').textContent = t === en ? '简体中文' : 'English';
    for (const element of document.querySelectorAll('[data-i]')) {
      element.textContent = t[element.dataset.i];
    }
    status();
    if (rows) {
      draw();
      updateOutput();
    }
  }
  $('language').onclick = () => {
    t = t === en ? zh : en;
    translate();
  };
  reset();
  translate();
})();
