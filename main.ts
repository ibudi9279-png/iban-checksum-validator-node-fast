// Fastest Bulk IBAN Checksum Validator in Node (make.fun program/v1, node22).
//
// Spec (kit competition.yaml / RULES): read the only file in /input/<id>.in,
// write one answer per input line to /output/<id>.out. Per line: strip spaces
// (U+0020 only), uppercase a-z. If the first two remaining characters are not
// both ASCII A-Z, answer "XX INVALID". Otherwise CC is those two letters and
// the line is VALID iff its stripped length is 15..34, it matches
// /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and moving the first 4 chars to the end with
// A-Z replaced by 10-35 gives an integer == 1 (mod 97). No country list and
// no per-country lengths are checked; check digits 00/01/99 can pass.
//
// Technique (correctness first, then speed; benchmarked locally on the kit's
// 95k-line practice case against indexOf-line, table-driven and single-pass
// variants, which were all slower):
//  - One pass over the raw input Buffer, no string splitting, no regex, no
//    BigInt. Non-ASCII bytes (>=128) can never be a leading letter or match
//    the pattern, so byte-wise handling gives the same answers as the
//    character-wise spec for the UTF-8 inputs described in the rules.
//  - Split head/suffix: a fast path reads the first 4 bytes directly when
//    they already form [A-Za-z]{2}[0-9]{2}; otherwise a slow head loop skips
//    spaces and validates the same 4 positions. The head's expanded 6-digit
//    value is kept aside instead of being folded into the running remainder.
//  - Suffix loop folds digits (x10) and letters (x100, value 10-35) into one
//    remainder, reducing mod 97 only when it passes 1e7 (small-int modulo
//    measured faster than rarer large reductions). At line end the rearranged
//    number is suffix followed by the 6-digit head, so the check is
//    ((rem % 97) * 27 + head) % 97 === 1, because 10^6 mod 97 = 27.
//  - Early exit: a bad leading pair, a non-digit check digit, an invalid
//    suffix character, or a 35th stripped character ends the line at once;
//    the rest is skipped with Buffer.indexOf (native memchr).
//  - Answers are written byte-by-byte into one preallocated Buffer (grown
//    only if a pathological input of mostly empty lines needs it) and flushed
//    with a single writeFileSync.
//
// Local overrides for testing only: `node main.ts <in> <out>`; graded runs
// pass no arguments and use /input + /output as the rules require.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

let inPath, outPath;
if (process.argv.length > 3) {
  inPath = process.argv[2];
  outPath = process.argv[3];
} else {
  const name = readdirSync('/input')[0];
  inPath = '/input/' + name;
  // "<id>.in" -> "<id>.out" without a regex on the startup path.
  outPath = '/output/' + (name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out');
}
const buf = readFileSync(inPath);
const n = buf.length;
let out = Buffer.allocUnsafe(n + 1024);
let o = 0;
let i = 0;

while (i < n) {
  let pos = 0; // stripped characters consumed in the head phase
  let cc0 = 88; // 'X'
  let cc1 = 88;
  let head = 0; // expanded 6-digit value of the first 4 characters
  let bad = 0; // 1 = CC INVALID, 2 = XX INVALID

  // Fast head: first 4 bytes already [A-Za-z]{2}[0-9]{2}.
  if (i + 4 <= n) {
    let a = buf[i];
    let b = buf[i + 1];
    const c = buf[i + 2];
    const d = buf[i + 3];
    if (a >= 97 && a <= 122) a -= 32;
    if (b >= 97 && b <= 122) b -= 32;
    if (a >= 65 && a <= 90 && b >= 65 && b <= 90 &&
        c >= 48 && c <= 57 && d >= 48 && d <= 57) {
      cc0 = a;
      cc1 = b;
      head = ((a - 55) * 100 + (b - 55)) * 100 + (c - 48) * 10 + (d - 48);
      pos = 4;
      i += 4;
    }
  }
  // Slow head: skip spaces, validate positions 0..3 one by one.
  if (pos === 0) {
    while (i < n && pos < 4) {
      let c = buf[i];
      if (c === 10) break;
      i++;
      if (c === 32) continue;
      if (c >= 97 && c <= 122) c -= 32;
      if (pos < 2) {
        if (c < 65 || c > 90) { bad = 2; break; }
        if (pos === 0) cc0 = c; else cc1 = c;
        head = head * 100 + (c - 55);
      } else {
        if (c < 48 || c > 57) { bad = 1; break; }
        head = head * 10 + (c - 48);
      }
      pos++;
    }
  }

  // Suffix: fold the rest into the mod-97 remainder.
  let rem = 0;
  let cnt = pos; // total stripped length so far
  if (!bad && pos === 4) {
    for (; i < n; i++) {
      const c = buf[i];
      if (c >= 48 && c <= 57) {
        if (++cnt > 34) { bad = 1; break; }
        rem = rem * 10 + (c - 48);
      } else if (c === 10) {
        break;
      } else if (c === 32) {
        continue;
      } else if (c >= 65 && c <= 90) {
        if (++cnt > 34) { bad = 1; break; }
        rem = rem * 100 + (c - 55);
      } else if (c >= 97 && c <= 122) {
        if (++cnt > 34) { bad = 1; break; }
        rem = rem * 100 + (c - 87);
      } else {
        bad = 1;
        break;
      }
      if (rem > 10000000) rem %= 97;
    }
  }

  // Skip whatever is left of this line (early-exit cases), consume the LF.
  if (i < n && buf[i] !== 10) {
    const e = buf.indexOf(10, i);
    i = e < 0 ? n : e + 1;
  } else {
    i++;
  }

  if (o + 11 > out.length) {
    const nb = Buffer.allocUnsafe(out.length * 2 + 1024);
    out.copy(nb, 0, 0, o);
    out = nb;
  }
  if (bad === 2 || pos < 2) {
    // "XX INVALID\n"
    out[o] = 88; out[o + 1] = 88; out[o + 2] = 32; out[o + 3] = 73;
    out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
    out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
    o += 11;
  } else if (!bad && cnt >= 15 && ((rem % 97) * 27 + head) % 97 === 1) {
    // "<CC> VALID\n"
    out[o] = cc0; out[o + 1] = cc1; out[o + 2] = 32; out[o + 3] = 86;
    out[o + 4] = 65; out[o + 5] = 76; out[o + 6] = 73; out[o + 7] = 68;
    out[o + 8] = 10;
    o += 9;
  } else {
    // "<CC> INVALID\n"
    out[o] = cc0; out[o + 1] = cc1; out[o + 2] = 32; out[o + 3] = 73;
    out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
    out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
    o += 11;
  }
}

writeFileSync(outPath, out.subarray(0, o));
