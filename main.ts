// Fastest Phone Normalizer
//
// Reads the one file in /input (<id>.in), normalizes each line to E.164
// (or INVALID) by the seven steps in the competition rules, and writes
// /output/<id>.out. One pass over the input bytes: digits are collected
// into a reused array, answers are written into a reused output buffer,
// and the 46 calling codes live in a flat lookup table indexed by code.
//
// Table rows: [calling code, trunk prefix is 0 ? 1 : 0, ...national
// number lengths]. The packed table value is (length mask << 1) | trunk,
// where bit L of the mask is set when a national number may have L digits.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROWS = [
  [1, 0, 10],
  [20, 1, 8, 9, 10], [27, 1, 9], [30, 0, 10], [31, 1, 9], [32, 1, 8, 9],
  [33, 1, 9], [34, 0, 9], [39, 0, 6, 7, 8, 9, 10, 11], [40, 1, 9],
  [41, 1, 9], [44, 1, 9, 10], [45, 0, 8], [46, 1, 7, 8, 9], [47, 0, 8],
  [48, 0, 9], [49, 1, 6, 7, 8, 9, 10, 11],
  [51, 1, 8, 9], [52, 0, 10], [55, 1, 10, 11], [56, 0, 9],
  [60, 1, 8, 9, 10], [61, 1, 9], [64, 1, 8, 9, 10], [65, 0, 8],
  [66, 1, 8, 9],
  [81, 1, 9, 10], [82, 1, 8, 9, 10], [84, 1, 9, 10], [86, 1, 10, 11],
  [90, 1, 10], [91, 1, 10], [92, 1, 9, 10], [94, 1, 9],
  [212, 1, 9], [234, 1, 8, 10], [254, 1, 9], [351, 0, 9], [353, 1, 7, 8, 9],
  [380, 1, 9], [420, 0, 9], [852, 0, 8], [886, 1, 8, 9], [966, 1, 9],
  [971, 1, 8, 9], [972, 1, 8, 9],
];

const table = new Int16Array(1000);
for (const row of ROWS) {
  let mask = 0;
  for (let i = 2; i < row.length; i++) mask |= 1 << row[i];
  table[row[0]] = (mask << 1) | row[1];
}

const name = readdirSync('/input')[0];
const buf = readFileSync('/input/' + name);
const len = buf.length;

let out = Buffer.allocUnsafe(len + (len >> 2) + 1024);
let outPos = 0;
const digits = new Uint8Array(64);

let pos = 0;
while (pos < len) {
  if (outPos + 16 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }

  // Steps 1 and 2: scan the number part, collecting digits. The first
  // letter or # starts the extension tail, which must be a marker
  // (x, ext, ext., extension, #), blanks, 1-6 digits, blanks, end.
  let nd = 0;
  let plus = false;
  let bad = false;
  let i = pos;
  for (; i < len; i++) {
    const c = buf[i];
    if (c === 10) {
      break; // end of the line
    } else if (c >= 48 && c <= 57) {
      digits[nd++] = c - 48;
    } else if (c === 32 || c === 45 || c === 46 || c === 47 ||
               c === 40 || c === 41 || c === 9) {
      // noise: space, hyphen, dot, slash, brackets, tab
    } else if (c === 43) {
      if (plus || nd > 0) { bad = true; break; }
      plus = true;
    } else if (c === 35 || ((c | 32) >= 97 && (c | 32) <= 122)) {
      // Extension tail from i. Letter checks use | 32 to fold case; for
      // ASCII bytes that only matches the two cases of the letter. The
      // tail is read forward without first finding the line end: LF
      // matches no marker letter, blank or digit, so a tail cut short
      // by the line end fails its checks, and reads past the input
      // give undefined, which matches nothing either.
      let j = i;
      if (c === 35 || c === 120 || c === 88) {
        j++;
      } else if ((c === 101 || c === 69) &&
                 (buf[j + 1] | 32) === 120 && (buf[j + 2] | 32) === 116) {
        j += 3; // "ext"
        if ((buf[j] | 32) === 101) {
          // "extension": the rest must be "nsion"
          if ((buf[j + 1] | 32) === 110 && (buf[j + 2] | 32) === 115 &&
              (buf[j + 3] | 32) === 105 && (buf[j + 4] | 32) === 111 &&
              (buf[j + 5] | 32) === 110) {
            j += 6;
          } else {
            bad = true;
          }
        } else if (buf[j] === 46) {
          j++; // "ext."
        }
      } else {
        bad = true;
      }
      if (!bad) {
        while (buf[j] === 32 || buf[j] === 9) j++;
        let extDigits = 0;
        while (buf[j] >= 48 && buf[j] <= 57) {
          extDigits++;
          j++;
        }
        while (buf[j] === 32 || buf[j] === 9) j++;
        const atEnd = j >= len || buf[j] === 10 ||
          (buf[j] === 13 && (j + 1 >= len || buf[j + 1] === 10));
        if (extDigits < 1 || extDigits > 6 || !atEnd) bad = true;
      }
      i = j;
      break; // the tail, good or bad, ends the number part
    } else if (c === 13 && (i + 1 >= len || buf[i + 1] === 10)) {
      break; // CR of a CR LF line end
    } else {
      bad = true;
      break;
    }
  }

  let wrote = false;
  if (!bad && nd > 0) {
    // Step 3: the international prefix.
    let start = 0;
    if (!plus) {
      if (nd >= 2 && digits[0] === 0 && digits[1] === 0) {
        start = 2; // 00
      } else if (nd >= 3 && digits[0] === 0 && digits[1] === 1 &&
                 digits[2] === 1) {
        start = 3; // 011
      } else if (digits[0] === 0) {
        bad = true; // trunk 0 naming no country
      } else if (nd === 10 && digits[0] >= 2) {
        // North American national number
        out[outPos++] = 43;
        out[outPos++] = 49;
        for (let i = 0; i < 10; i++) out[outPos++] = digits[i] + 48;
        out[outPos++] = 10;
        wrote = true;
      }
    }

    if (!bad && !wrote) {
      // Step 4: the calling code (1, 2 or 3 digits; no code in the table
      // begins with another, so at most one length can fit).
      let code = 0;
      let codeLen = 0;
      let packed = 0;
      const rem = nd - start;
      if (digits[start] === 1) {
        code = 1;
        codeLen = 1;
        packed = table[1];
      } else if (digits[start] !== 0 && rem >= 2) {
        // A calling code never begins with 0; without this guard the
        // numeric lookup would read 044 as code 44.
        code = digits[start] * 10 + digits[start + 1];
        codeLen = 2;
        packed = table[code];
        if (packed === 0 && rem >= 3) {
          code = code * 10 + digits[start + 2];
          codeLen = 3;
          packed = table[code];
        }
      }
      if (packed === 0) {
        bad = true;
      } else {
        // Step 5: drop one trunk 0 where the table gives one.
        let nat = start + codeLen;
        if ((packed & 1) === 1 && nat < nd && digits[nat] === 0) nat++;
        // Step 6: length, and the first national digit.
        const natLen = nd - nat;
        if (natLen > 11 || ((packed >> 1) & (1 << natLen)) === 0) {
          bad = true;
        } else if (code !== 39 && digits[nat] === 0) {
          bad = true; // only Italy keeps a leading 0
        } else if (code === 1 && digits[nat] < 2) {
          bad = true;
        } else {
          // Step 7: +, calling code, national number.
          out[outPos++] = 43;
          for (let i = start; i < start + codeLen; i++) {
            out[outPos++] = digits[i] + 48;
          }
          for (let i = nat; i < nd; i++) out[outPos++] = digits[i] + 48;
          out[outPos++] = 10;
          wrote = true;
        }
      }
    }
  }

  if (!wrote) {
    out[outPos++] = 73; // I
    out[outPos++] = 78; // N
    out[outPos++] = 86; // V
    out[outPos++] = 65; // A
    out[outPos++] = 76; // L
    out[outPos++] = 73; // I
    out[outPos++] = 68; // D
    out[outPos++] = 10;
  }
  // Move to the next line. i is at the LF, at a CR just before it, at
  // the character that made the line INVALID, or at the end of input.
  if (i < len) {
    if (buf[i] === 13) i++;
    if (i < len && buf[i] !== 10) {
      const lf = buf.indexOf(10, i);
      i = lf === -1 ? len : lf;
    }
  }
  pos = i + 1;
}

try {
  mkdirSync('/output');
} catch {
  // /output already exists
}
const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync('/output/' + outName, out.subarray(0, outPos));
