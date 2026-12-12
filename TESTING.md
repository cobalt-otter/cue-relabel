# Reproduce the checks

All examples are synthetic. Run the commands from the extracted folder with Node.js 24 or newer. The app itself needs only a browser.

## Check the files by hand

1. Open `index.html` offline. Choose **Try sample files**. Of ten rows, two allow confirmation. Rows 3–4 repeat a line, row 5 spans overlapping voices, rows 6–7 split one reference, row 8 merges two, row 9 changes a word and row 10 has no reference. Confirm only the second row. Only `阿岚: ` should be added.
2. Reset and choose [roles.srt](tests/fixtures/roles.srt) as reference and [final.vtt](tests/fixtures/final.vtt) as the edited track. Confirm both suggestions and save a copy. Compare it with [expected.vtt](tests/fixtures/expected.vtt). The third cue has too little overlap, the fourth contains two voices. Both should remain unchanged.
3. Replace the edited file with [invalid.srt](tests/fixtures/invalid.srt). Its second line ends before it starts. Expect a line 2 error and no way to export the previous comparison.

## Automated checks

```sh
npm test
npm ci --ignore-scripts
npm run install:browser
npm run test:browser
```

The first command uses the built-in Node test runner with no installed packages. The next two download test tooling and a browser. To use an installed Edge instead, skip the browser installation and set the environment variable `BROWSER_CHANNEL` to `msedge` for the last command.

The [browser test](tests/browser.cjs) opens the shipped HTML at a local file URL in an isolated offline context. It enters files through the file pickers and compares downloaded bytes to expected content. The [interval comparison](tests/review.test.js) checks 2,400 edited intervals against an independent all-pairs calculation. The [engine tests](tests/engine.test.js) include a dense 10,000-by-10,000 overlap case.

## Recorded local run, 2026-12-12

macOS 27.2.1 on Apple silicon, Node.js 26.14.0, Playwright Core 1.66.0, headless Microsoft Edge 159.0.4402.55.

| Check | Observed |
| --- | --- |
| Node suite | 17 passed, 0 failed |
| Museum tour | 2 eligible and 8 skipped. Confirming only 阿岚 changed exactly one SRT cue. |
| SRT to VTT | 2 eligible and 2 skipped. Exact match to expected VTT after adding a UTF-8 BOM and CRLF to both fixture and expectation. |
| Bad input | Reversed interval, invalid UTF-8, oversize file and unsupported extension blocked export. Markup appeared as text. |
| Session and layout | Language switch, filtered selection, late file read after reset, 33-cue pagination, deselection and a 360 px viewport passed. |
| Offline use | The page issued no nonlocal requests during the browser test. |

The [CI matrix](.github/workflows/check.yml) runs the Node and Chromium checks on Linux, Windows and macOS. Consult the Actions run for the commit you use. The local run above covers only the listed Mac and browser.
