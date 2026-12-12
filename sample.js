// Synthetic museum tour. Embed both files so the demo also works under file://.
(function (root) {
  'use strict';

  const reference = {
    name: 'voices.vtt',
    text: `WEBVTT

00:01.000 --> 00:03.000
<v Lin>Doors open at nine.</v>

00:04.000 --> 00:06.000
<v 阿岚>请从北门进。</v>

00:07.000 --> 00:08.000
<v Lin>Ready?</v>

00:09.000 --> 00:10.000
<v Noor>Ready!</v>

00:11.000 --> 00:13.000
<v Noor>Follow the blue line.</v>

00:12.000 --> 00:13.000
<v Lin>This way.</v>

00:14.000 --> 00:18.000
<v Lin>Keep your ticket for the garden.</v>

00:19.000 --> 00:20.000
<v 阿岚>先看展览。</v>

00:20.000 --> 00:21.000
<v Noor>再逛花园。</v>

00:22.000 --> 00:24.000
<v Noor>We close at five.</v>
`
  };

  const edited = {
    name: 'cut.srt',
    text: `1
00:00:01,100 --> 00:00:03,000
Doors open at nine!

2
00:00:04,000 --> 00:00:06,000
请从北门进。

3
00:00:07,000 --> 00:00:08,000
Ready?

4
00:00:09,000 --> 00:00:10,000
Ready!

5
00:00:11,000 --> 00:00:13,000
Follow the blue line.

6
00:00:14,000 --> 00:00:16,000
Keep your ticket

7
00:00:16,000 --> 00:00:18,000
for the garden.

8
00:00:19,000 --> 00:00:21,000
先看展览，再逛花园。

9
00:00:22,000 --> 00:00:24,000
We close at six.

10
00:00:26,000 --> 00:00:28,000
[Music]
`
  };

  if (typeof module === 'object' && module.exports) module.exports = { reference, edited };
  else root.CueSample = { reference, edited };
})(globalThis);
