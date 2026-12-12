# When would you use Cue Relabel?

Suppose an editor has fixed punctuation, reflowed some lines and split others. One earlier caption file has the speakers. The edited file has the timing and wording to keep. Can you recover just the names, check each one and leave ambiguous cues untouched, with both files on disk and no recording?

## What we checked

In December 2026 we searched GitHub repositories and READMEs for combinations of “transfer speaker labels”, “copy speaker”, “two SRT”, “speaker names”, “diarized SRT”, “merge”, “SDH” and “alignment”. We checked the following first-party documentation. These are feature comparisons, not execution tests or a claim that no other tool exists.

| Tool | What it already does | Where this particular handoff differs |
| --- | --- | --- |
| Subtitle Edit | [Convert actors](https://github.com/SubtitleEdit/subtitleedit/blob/main/docs/features/convert-actors.md) changes label formats. [Merge two subtitles](https://github.com/SubtitleEdit/subtitleedit/blob/main/docs/features/merge-two-subtitles.md) pairs overlapping lines for bilingual display. [Voice matching](https://github.com/SubtitleEdit/subtitleedit/blob/main/docs/features/text-to-speech.md) can put detected actors onto existing lines by overlap. | The merge keeps both texts. The voice workflow uses speech analysis. Here the earlier subtitle is the only source of names and wording must independently agree. |
| Aegisub | [Editing subtitles](https://aegisub.org/docs/latest/editing_subtitles) covers dialog scripts, the actor field and Paste Lines Over. | Useful for assigning known roles by hand. The documented editing operations do not adjudicate two independently segmented tracks by time and wording. |
| [ffsubsync](https://github.com/smacke/ffsubsync#readme) and [alass](https://github.com/kaegi/alass#readme) | Align an out-of-sync subtitle to a reference, including another subtitle. | Use these first if the clocks differ. Cue Relabel keeps all edited timestamps fixed. |
| [GetTranscript](https://github.com/RobinMJD/GetTranscript#readme) | The closest match. It can recover missing names from a player transcript panel using a unique time and text match, and leave unmatched captions unnamed. | Its input is a supported recording page with captions and panel data. This project accepts two independently edited local files and lets the editor approve a subset of names. |
| [speakerjoin](https://github.com/LeeGyeongPil/speakerjoin#readme) | Combines transcripts, including SRT/VTT, with speaker turns from diarization formats such as RTTM. Reports alignment quality. | Its second input is a set of speaker intervals. Here the reference is another text track, so repeated dialogue and conflicting wording can veto a temporal match. |
| [Speaker Caption Merger](https://github.com/mozzie49/speaker-caption-merger#readme) | A local browser tool that labels each input file with one speaker and interleaves all its cues. | Here one reference already contains different speakers. Only the edited track supplies output cues. |

## Decision

For a supported recording page, try GetTranscript. For a clock problem, start with a synchronizer. For separate recordings per speaker, use Speaker Caption Merger. In the reviewed material we did not find a ready workflow that combines two local, same-language caption files with individual approval and explicit abstention on overlaps, splits, merges and repeated dialogue. That narrow gap is the scope of this project.

## 中文摘要

核查范围包括上表中的官方文档和 GitHub 项目。GetTranscript 已能按时间和文本为网页字幕补回姓名。Subtitle Edit 可以转换角色标签、叠放双语字幕，也能结合语音分析分配角色。此处要解决的是两份本地字幕的交接。编辑稿保留时间、正文和分段，参考稿只提供可逐条核对的姓名。上表所查资料中未发现直接覆盖这套流程的现成功能。
