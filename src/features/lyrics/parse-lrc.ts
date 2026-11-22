export interface LyricLine {
  timeMs: number;
  text: string;
}

const TIMESTAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Parses LRC ("[01:23.45] line"). A line may carry several timestamps
 * (repeated chorus); metadata tags like [ar:...] have no digits and are skipped.
 * Blank lyric lines are kept — they mark instrumental breaks.
 */
export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(TIMESTAMP)];
    if (stamps.length === 0) continue;
    const text = raw.replace(TIMESTAMP, "").trim();
    for (const [, min, sec, frac = "0"] of stamps) {
      const fracMs = Number(frac.padEnd(3, "0").slice(0, 3));
      lines.push({ timeMs: (Number(min) * 60 + Number(sec)) * 1000 + fracMs, text });
    }
  }
  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

/** Index of the line being sung at progressMs (-1 before the first line). */
export function activeLineIndex(lines: LyricLine[], progressMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= progressMs) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}
