'use strict';

// Exercise the shipped file:// entry point and read back actual downloads.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const sample = require('../sample.js');

const fixture = name => join(__dirname, 'fixtures', name);
const upload = (name, content) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });

async function run() {
  const channel = process.env.BROWSER_CHANNEL || undefined;
  const browser = await chromium.launch({ channel, chromiumSandbox: process.platform === 'darwin' });
  console.log(process.platform, process.version, channel || 'Chromium', browser.version());
  try {
    const page = await browser.newPage({ locale: 'en-US', offline: true, acceptDownloads: true });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (!/^(file|blob):/.test(req.url())) errors.push(req.url());
    });
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.goto(pathToFileURL(join(__dirname, '..', 'index.html')).href);

    const el = id => page.locator('#' + id);
    const boxes = page.locator('#rows input[type=checkbox]');
    const row = i => boxes.and(page.locator('[data-index="' + i + '"]'));
    async function verifyDownload(name, expected) {
      const pending = page.waitForEvent('download');
      await el('download').click();
      const result = await pending;
      assert.equal(result.suggestedFilename(), name);
      assert.deepEqual(readFileSync(await result.path()), Buffer.from(expected));
    }

    await el('sample').click();
    assert.equal(await page.locator('article').count(), 10);
    assert.equal(await boxes.count(), 2);
    assert.ok(await el('download').isDisabled());
    await row(1).check();
    await el('language').click();
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
    assert.ok(await row(1).isChecked());
    await el('filter').selectOption('blank');
    assert.equal(await page.locator('article').count(), 8);
    assert.equal(await boxes.count(), 0);
    await el('preview').click();
    const partial = sample.edited.text.replace('请从', '阿岚: 请从');
    assert.equal(await el('output').textContent(), partial);
    await verifyDownload('cut-relabeled.srt', partial);
    console.log('PASS demo, filter, language, preview and one confirmed SRT cue');

    await el('reset').click();
    assert.equal(await el('output').textContent(), '');
    await el('reference').setInputFiles(fixture('roles.srt'));
    const windows = file => '\uFEFF' + readFileSync(fixture(file), 'utf8').replace(/\r?\n/g, '\r\n');
    await el('edited').setInputFiles(upload('博物馆.final.VTT', windows('final.vtt')));
    await row(0).check();
    await row(1).check();
    assert.equal(await boxes.count(), 2);
    await verifyDownload('博物馆-final-relabeled.vtt', windows('expected.vtt'));
    console.log('PASS real files, SRT to VTT, BOM, CRLF, formatting and metadata');

    await el('edited').setInputFiles(fixture('invalid.srt'));
    await el('error').filter({ hasText: '第 2 行' }).waitFor();
    assert.ok(await el('download').isDisabled());
    assert.ok(await el('review').isHidden());
    await el('edited').setInputFiles(upload('bad.srt', [0xc0, 0xaf]));
    await el('error').filter({ hasText: 'UTF-8' }).waitFor();
    await el('edited').setInputFiles(upload('huge.srt', Buffer.alloc(5 * 1024 * 1024 + 1)));
    await el('error').filter({ hasText: '5 MiB' }).waitFor();
    await el('edited').setInputFiles(upload('bad.txt', 'ignore'));
    await el('error').filter({ hasText: '.vtt' }).waitFor();
    await el('edited').setInputFiles(upload('test.srt', '1\n00:00:01,000 --> 00:00:03,000\n<img src="https://invalid.example/">'));
    await el('review').waitFor();
    assert.equal(await page.locator('#rows img').count(), 0);
    assert.match(await el('rows').textContent(), /<img src=/);
    assert.ok(await el('download').isDisabled());
    console.log('PASS invalid timing, encoding, size, extension, stale selection and inert markup');

    // Retire a pending read before its data reaches the parser.
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function () {
        File.prototype.arrayBuffer = read;
        return new Promise(resolve => { window.finishRead = () => resolve(read.call(this)); });
      };
    });
    await el('edited').setInputFiles(fixture('final.vtt'));
    await el('reset').click();
    await page.evaluate(async () => {
      window.finishRead();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.ok(await el('review').isHidden());
    assert.equal(await el('status').textContent(), '');
    assert.equal(await el('filename').textContent(), '');

    const batch = label => Array.from({ length: 33 }, (_, i) => {
      const seconds = n => String(n).padStart(2, '0');
      return '00:00:' + seconds(i) + ',000 --> 00:00:' + seconds(i + 1) + ',000\n' +
        label + 'Room ' + i;
    }).join('\n\n');
    await el('reference').setInputFiles(upload('guide.srt', batch('Mira: ')));
    await el('edited').setInputFiles(upload('cut.srt', batch('')));
    await row(0).check();
    await el('next').click();
    await row(32).check();
    await el('previous').click();
    assert.ok(await row(0).isChecked());
    await el('filter').selectOption('selected');
    assert.equal(await boxes.count(), 2);
    // Deselecting removes this checkbox from the filtered view immediately.
    await row(0).click();
    assert.equal(await boxes.count(), 1);
    assert.ok(await row(32).isChecked());
    await page.setViewportSize({ width: 360, height: 780 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await verifyDownload('cut-relabeled.srt', batch('').replace('Room 32', 'Mira: Room 32'));
    assert.deepEqual(errors, []);
    console.log('PASS late reads, pagination, deselection, 360px layout and offline requests');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
