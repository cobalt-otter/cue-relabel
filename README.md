# Cue Relabel

Restore speaker names after editing subtitles. Open two local SRT or WebVTT files, compare the dialogue side by side and approve individual names. The downloaded copy keeps the edited cues, timestamps, line breaks and formatting.

[简体中文快速开始](#简体中文快速开始) · [Comparison with other tools](PRIOR-ART.md) · [Checks and fixtures](TESTING.md) · [MITNC-1.0](LICENSE)

## Quick start

1. Extract the whole project ZIP (on GitHub, choose **Code → Download ZIP**). Open **index.html** in a modern desktop browser. Keep the JS and CSS files beside it. You can disconnect from the internet before opening it.
2. Choose **Try sample files**. The museum tour has ten edited cues. Only Lin and 阿岚 have checkboxes. Two people say “Ready?” at different times, so neither repeat gets a name.
3. Check **Lin** only, then choose **Preview**. The first cue now reads `Lin: Doors open at nine!`. The exclamation mark comes from the edited copy. The other nine cues are unchanged.
4. Choose **Save a copy** to download `cut-relabeled.srt`. Select **Reset** before loading your files. Put the version with names in **Reference with names** and the version to keep in **Edited subtitles**. Comparing starts automatically.

Use **Suggested** to review possible names and **No suggestion** to investigate blanks. Filtering preserves your choices. **Confirmed** shows everything that will be added, including selections from other pages. Replacing either file or closing the page clears your choices. Saving requires at least one confirmation.

## 简体中文快速开始

1. 完整解压项目压缩包（在 GitHub 上可选择 **Code → Download ZIP**）。保留同目录的 JS 和 CSS 文件，用新版桌面浏览器打开 **index.html**。右上角可切换到简体中文。使用时可以断网。
2. 点 **试用示例字幕**。博物馆导览示例共 10 条，仅 Lin 和阿岚可勾选。两人先后说了同一句 “Ready”，这两处都不建议姓名。
3. 只勾选阿岚，点 **预览**。第 2 条会变为 `阿岚: 请从北门进。`。点 **保存副本** 下载 `cut-relabeled.srt`，其余 9 条保留原样。
4. 点 **重置**。左侧选带姓名的参考稿，右侧选要保留的编辑稿，选完自动对比。用 **有建议** 逐条核对，用 **无建议** 查看留白原因。**已确认** 包含所有分页的勾选，筛选不会取消选择。更换文件或关闭页面会清空勾选。

两份字幕需使用相同语种、同一时间轴和 UTF-8 编码。参考稿开头可用 `小岛：你好`、`Mira: Hello` 或 `<v Mira>Hello</v>`。带冒号的普通标题也可能被识别为姓名，请核对原文。导出的 SRT 在正文前加姓名，VTT 使用语音标签，播放器可能不会显示姓名。

匹配要求双方一一对应，重合时间至少占较长一条的 70%，规范化后的正文一致。任一轨出现重复台词，或涉及多人重叠、拆分、合并、存疑标签时，保留原文。没有建议时请先核对时间轴、姓名格式和两份字幕的用词。每份最多 5 MiB、50,000 条、300,000 行。此工具只在本机处理文本，不上传、不转录、不调用模型。下载的副本包含确认后的姓名，请自行保管。

## Which lines qualify?

| Reference | Edited | Result if confirmed |
| --- | --- | --- |
| `<v Lin>Doors open at nine.</v>` | `Doors open at nine!` in SRT | `Lin: Doors open at nine!` |
| `小岛：二楼有电梯。` | `二楼有电梯！` in VTT | `<v 小岛>二楼有电梯！</v>` |
| `Noor: We close at five.` | `We close at six.` | Wording differs. Keep the edit without a new label. |
| Two consecutive reference cues | One cue spanning both | Leave it for manual editing, even if both names agree. |

- Both files must describe the same cut in the same language. Each cue must intersect only its counterpart, in both directions. Even a 1 ms overlap with another cue on either track blocks a suggestion. Touching endpoints are fine. The common interval must cover at least 70% of the longer cue.
- Names come from a leading voice tag or a leading name followed by `:` or `：`. The first character must be a letter. Names can include spaces, numbers, underscores, periods, apostrophes, middle dots and internal hyphens. A heading such as `Warning:` could be mistaken for a speaker. Always compare the two lines.
- Dialogue must match exactly after normalization. The comparison folds case, simple styling, common sentence punctuation and spacing, including line wrapping. It preserves numeric differences such as `1.5` versus `15`. A normalized line repeated anywhere in **either** file is excluded, regardless of time. Only matching uses the normalized text.
- Existing labels stay in place. Brackets, parenthetical roles, dialogue dashes, extra colons and unfamiliar markup can block a match. This deliberately leaves some valid lines for manual review. The app cannot identify unmarked speaker changes, repair drift, translate, or check that the reference names are true.

## Files and privacy

Use UTF-8, up to 5 MiB, 50,000 cues and 300,000 lines per file. SRT accepts numbered or unnumbered blocks with `HH:MM:SS,mmm` times. VTT requires a `WEBVTT` header and `MM:SS.mmm` or `HH:MM:SS.mmm` times. Use blank lines between blocks. The parser checks timing and structure. It passes through styling, settings and metadata without a full conformance check. WebVTT voice tags identify the speaker but may be invisible in your player.

The page reads only files you select. It uses no media, account, server, model, analytics or browser storage. User text is displayed literally. The browser saves a UTF-8 copy with a sanitized filename ending in `-relabeled.srt` or `-relabeled.vtt`. The app never writes to either input. Your browser may retain downloaded files and download history.

No install or build is needed. Node and Playwright are only for [testing](TESTING.md).

本分支中本项目有权授权的原创材料使用 [MITNC-1.0](LICENSE)。已发布的旧版、第三方组件和单独标注许可的快照，均保留各自的原许可。


Engine API also exports `summary(rows, selected)` for deterministic reason counts and speaker frequency ranking (ties broken by code-unit order). The web status bar shows the top three suggested speakers alongside confirmed counts using safe `textContent` rendering.

`verifyExport(edited, rows, selected, outputText)` is a pure, non-throwing export check. It re-parses `outputText` in `edited.format`, requires identical cue count and `start`/`end` values, verifies each payload against the exact `render` wrapping predicate and templates, and compares every non-payload gap (using each parse's own `from`/`to` offsets) byte for byte so identifiers, timing-line literals, NOTE blocks, line endings and trailing newlines are preserved. It returns `{ ok: true, cues, labeled }` or `{ ok: false, reason }` with `reason` in `parse`, `count`, `timing`, `text`, `prefix` or `structure`. The Save a copy action runs this check on the exact text to be downloaded and refuses the download with `exportVerifyFailed` if verification fails.

自检 API（中文）：`verifyExport(edited, rows, selected, outputText)` 为纯函数且不向外抛异常；按 `render` 原条件与模板核对正文，并用两次解析各自的 `from`/`to` 偏移逐段比对非正文字节（含序号、NOTE、换行风格与末尾换行）。下载按钮在保存同一文本前执行该自检，失败时显示 `exportVerifyFailed` 并取消本次下载。
