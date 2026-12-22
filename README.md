# Fastest Phone Normalizer

[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/649431326-commits/phone-normalizer-sprint/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/leaderboard)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/649431326-commits/phone-normalizer-sprint/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)

A Node 22 entry for the make.fun "Fastest Phone Normalizer" bounty: messy
international phone numbers in, E.164 (or `INVALID`) out, one answer per
line, as fast as possible.

## Approach

`main.ts` makes one pass over the input bytes — no strings, no regular
expressions, no per-line allocations:

- It reads the one file in `/input` (`<id>.in`) into a single buffer and
  scans it byte by byte. Digits collect into a reused 64-byte array;
  spaces, tabs, hyphens, dots, slashes and brackets are skipped as noise;
  a second `+`, a `+` after a digit, or any other character makes the
  line `INVALID` on the spot.
- The first letter or `#` starts the extension tail, which is checked in
  place against the five markers (`x`, `ext`, `ext.`, `extension`, `#`,
  any letter case), blanks, 1–6 digits and trailing blanks, then dropped.
- The international prefix is resolved in the rules' order: `+`, then
  `00`, then `011`, then a bare trunk `0` (`INVALID`), then ten digits
  starting 2–9 as a North American national number, otherwise a calling
  code with no plus.
- The 46 calling codes live in a flat `Int16Array` indexed by the code
  itself. Each packed value carries the trunk-prefix flag and a bitmask
  of the allowed national-number lengths, so country lookup, trunk
  dropping (one `0`, only where the table gives one; Italy keeps its
  `0`) and length checking are a few array reads and bit tests.
- Answers are written straight into a preallocated output buffer
  (`INVALID` as eight constant bytes) and flushed once to
  `/output/<id>.out`. Empty lines get an `INVALID` line; CR LF line
  endings are handled; the output has exactly as many lines as the input.

## Run

Requires Node.js 22. Put one input file in `/input`, then:

```sh
node main.ts
```

It reads `/input/<id>.in` and writes `/output/<id>.out`, one E.164 number
or `INVALID` per input line.

## License

MIT — see [LICENSE](LICENSE).
