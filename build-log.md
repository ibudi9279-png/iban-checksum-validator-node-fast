# Build log — iban-checksum-validator-node-fast

Competition: u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9
(Fastest Bulk IBAN Checksum Validator in Node, $2, solver, node22 main.ts).
Built 2026-12-20. Kit downloaded from https://make.fun/c/<slug>/kit,
kit.json sha256 matched GET /api/competitions/<slug>/kit?format=json, and all
17 kit files verified against the sha256 list in kit.json (cli/makefun.mjs
included). Spec taken from kit competition.yaml/RULES: main.ts at repo root,
reads the only /input/<id>.in, writes /output/<id>.out, one answer per line,
length 15..34, pattern /^[A-Z]{2}\d{2}[A-Z0-9]+$/, mod-97 rearrangement == 1,
no country list / no per-country lengths, XX INVALID when the first two
non-space characters are not both ASCII A-Z.

## Candidate approaches benchmarked (kit practice case, ~95k lines, in-process)

- indexOf-line + suffix remainder, reduce >1e7: ~27.6 ms median
- same with thresholds 1e10/1e12/1e13: ~31-33 ms (large-int modulo slower)
- single pass over all bytes (reference-like): ~29.7 ms
- table-driven byte values: ~33.9 ms
- split head/suffix phases + indexOf lines: ~25.9 ms
- split head/suffix, no upfront indexOf (skip via indexOf only on early
  exit): ~20.0 ms
- + fast-path head (first 4 bytes read directly) and digit-first branch
  order in the suffix loop: ~18.6 ms median, ~17.8 ms min — chosen.

Chosen technique for the entry title: split head/suffix byte loop, deferred
mod-97 (reduce past 1e7), early-exit invalid, ~19 ms per 95k-line practice
case locally.

## Correctness

- Kit examples ex1-brief, ex2-edges, p1-practice: byte-identical to the
  kit reference outputs, and deterministic across two runs each.
- Independent Python brute-force oracle (regex + int(digits) % 97) on 15,651
  generated lines: valid IBANs (lengths 15/16/20/22/27/34, letters in body,
  check digits 00/01/02/97/98/99, XX country), spaced/lower/mixed layouts,
  one-error mutations and swaps, checksum-passing 13/14/35/36/50/70-char
  strings, letter in check digits, punctuation and non-ASCII inside, leading
  junk, empty and spaces-only lines, random printable junk. All matched
  (4,921 VALID, 2,557 XX INVALID, rest CC INVALID).
- Edge files: empty input, single LF, no trailing LF, trailing blank line,
  spaces-only without LF — all correct.
- Revision after first test: output filename derivation changed from a regex
  replace to endsWith/slice (startup path), then examples + fuzz re-run green.
- Also compared ESM import vs require() vs package.json type:module locally;
  whole-process wall time was noise-dominated on the shared CPU, so the entry
  keeps the import form the rules explicitly bless and ships no package.json.
