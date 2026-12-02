// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Written from scratch for this entry: line solving by exact DP over
// placements (forced cells + placement counts), then depth-first search
// branching on the line with the fewest placements.
// Deterministic: every budget is a node count, never the wall clock;
// no Date, no Math.random, no environment-dependent variation.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

const COUNT_CAP = 100000;
const PLACEMENT_BRANCH_MAX = 256;
const DEBUG = process.env.NONO_DEBUG === '1';

type Puzzle = { w: number; h: number; rows: number[][]; cols: number[][] };

function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [w, h] = lines[0].split(' ').map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + h).map(clue);
  const cols = lines.slice(1 + h, 1 + h + w).map(clue);
  return { w, h, rows, cols };
}

// ---------------------------------------------------------------- line DP
// Analyse one line against its clues. Returns null on contradiction,
// else the cells forced by every consistent placement and the number
// of consistent placements (capped at COUNT_CAP + 1).
function analyseLine(
  cells: Int8Array,
  clues: number[],
): { forced: Int8Array; count: number } | null {
  const n = cells.length;
  const k = clues.length;
  const prefE = new Int32Array(n + 1);
  const prefF = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    prefE[i + 1] = prefE[i] + (cells[i] === EMPTY ? 1 : 0);
    prefF[i + 1] = prefF[i] + (cells[i] === FILLED ? 1 : 0);
  }
  const blockFits = (s: number, b: number): boolean => prefE[s + b] - prefE[s] === 0;
  const stride = n + 1;

  // f[j][i]: first j blocks fit in the first i cells (flat Uint8Array).
  const f = new Uint8Array((k + 1) * stride);
  f[0] = 1;
  for (let i = 1; i <= n; i++) f[i] = f[i - 1] && cells[i - 1] !== FILLED ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const b = clues[j - 1];
    const base = j * stride;
    const prev = (j - 1) * stride;
    for (let i = 1; i <= n; i++) {
      let ok = f[base + i - 1] === 1 && cells[i - 1] !== FILLED;
      if (!ok && i - b >= 0 && blockFits(i - b, b)) {
        if (i - b - 1 < 0) ok = j === 1;
        else ok = cells[i - b - 1] !== FILLED && f[prev + i - b - 1] === 1;
      }
      f[base + i] = ok ? 1 : 0;
    }
  }
  if (f[k * stride + n] !== 1) return null;

  // g[j][i]: blocks j..k-1 fit in cells [i..n).
  const g = new Uint8Array((k + 1) * stride);
  g[k * stride + n] = 1;
  for (let i = n - 1; i >= 0; i--)
    g[k * stride + i] = g[k * stride + i + 1] === 1 && cells[i] !== FILLED ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const b = clues[j];
    const base = j * stride;
    const next = (j + 1) * stride;
    for (let i = n - 1; i >= 0; i--) {
      let ok = g[base + i + 1] === 1 && cells[i] !== FILLED;
      if (!ok && i + b <= n && blockFits(i, b)) {
        if (i + b === n) ok = j === k - 1;
        else ok = cells[i + b] !== FILLED && g[next + i + b + 1] === 1;
      }
      g[base + i] = ok ? 1 : 0;
    }
  }

  // Cells that can be filled in some consistent placement.
  const possF = new Uint8Array(n);
  for (let j = 0; j < k; j++) {
    const b = clues[j];
    for (let s = 0; s + b <= n; s++) {
      if (!blockFits(s, b)) continue;
      const pre = s === 0 ? j === 0 : cells[s - 1] !== FILLED && f[j * stride + s - 1] === 1;
      if (!pre) continue;
      const post =
        s + b === n
          ? j === k - 1
          : cells[s + b] !== FILLED && g[(j + 1) * stride + s + b + 1] === 1;
      if (!post) continue;
      for (let x = s; x < s + b; x++) possF[x] = 1;
    }
  }

  const forced = new Int8Array(n);
  for (let x = 0; x < n; x++) {
    let possE = 0;
    if (cells[x] !== FILLED) {
      for (let j = 0; j <= k; j++) {
        if (f[j * stride + x] === 1 && g[j * stride + x + 1] === 1) {
          possE = 1;
          break;
        }
      }
    }
    if (possF[x] && !possE) forced[x] = FILLED;
    else if (!possF[x] && possE) forced[x] = EMPTY;
    else if (!possF[x] && !possE) return null;
    else forced[x] = UNKNOWN;
  }

  // Placement count, capped (same recurrence, counting).
  const C = new Int32Array((k + 1) * stride);
  C[0] = 1;
  for (let i = 1; i <= n; i++) C[i] = prefF[i] === 0 ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const b = clues[j - 1];
    const base = j * stride;
    const prev = (j - 1) * stride;
    for (let i = 1; i <= n; i++) {
      let v = 0;
      if (cells[i - 1] !== FILLED) v += C[base + i - 1];
      if (i - b >= 0 && blockFits(i - b, b)) {
        if (i - b - 1 < 0) {
          if (j === 1) v += 1;
        } else if (cells[i - b - 1] !== FILLED) v += C[prev + i - b - 1];
      }
      C[base + i] = v > COUNT_CAP ? COUNT_CAP + 1 : v;
    }
  }
  return { forced, count: C[k * stride + n] };
}

// Enumerate every placement of a line consistent with its known cells.
// Returns null when more than `limit` placements exist.
function enumeratePlacements(
  cells: Int8Array,
  clues: number[],
  limit: number,
): Int8Array[] | null {
  const n = cells.length;
  const k = clues.length;
  const out: Int8Array[] = [];
  const cur = new Int8Array(n).fill(EMPTY);
  const rec = (j: number, pos: number): boolean => {
    if (out.length > limit) return false;
    if (j === k) {
      for (let x = pos; x < n; x++) if (cells[x] === FILLED) return true;
      out.push(cur.slice());
      return true;
    }
    const b = clues[j];
    let minRemaining = 0;
    for (let t = j; t < k; t++) minRemaining += clues[t] + (t > j ? 1 : 0);
    for (let s = pos; s + minRemaining <= n; s++) {
      let gapOk = true;
      for (let x = pos; x < s; x++) {
        if (cells[x] === FILLED) {
          gapOk = false;
          break;
        }
      }
      if (!gapOk) break; // a filled cell stays in the gap for larger s too
      let blockOk = true;
      for (let x = s; x < s + b; x++) {
        if (cells[x] === EMPTY) {
          blockOk = false;
          break;
        }
      }
      if (!blockOk) continue;
      if (j < k - 1 && s + b < n && cells[s + b] === FILLED) continue; // separator must stay empty
      for (let x = s; x < s + b; x++) cur[x] = FILLED;
      if (!rec(j + 1, s + b + 1)) return false;
      for (let x = s; x < s + b; x++) cur[x] = EMPTY;
      if (cells[s] === FILLED) break; // next start would put a filled cell in the gap
    }
    return true;
  };
  rec(0, 0);
  return out.length > limit ? null : out;
}

// ------------------------------------------------------------------- solver
class Solver {
  readonly w: number;
  readonly h: number;
  readonly rows: number[][];
  readonly cols: number[][];
  grid: Int8Array;
  nodes = 0;
  probes = 0;
  nodeCap: number;
  rowCount: (number | null)[];
  colCount: (number | null)[];

  constructor(p: Puzzle, nodeCap: number) {
    this.w = p.w;
    this.h = p.h;
    this.rows = p.rows;
    this.cols = p.cols;
    this.grid = new Int8Array(p.w * p.h);
    this.nodeCap = nodeCap;
    this.rowCount = new Array<number | null>(p.h).fill(null);
    this.colCount = new Array<number | null>(p.w).fill(null);
  }

  rowCells(y: number, out: Int8Array): void {
    for (let x = 0; x < this.w; x++) out[x] = this.grid[y * this.w + x];
  }

  colCells(x: number, out: Int8Array): void {
    for (let y = 0; y < this.h; y++) out[y] = this.grid[y * this.w + x];
  }

  lineCount(kind: 0 | 1, idx: number): number {
    const cache = kind === 0 ? this.rowCount : this.colCount;
    const cached = cache[idx];
    if (cached !== null) return cached;
    const n = kind === 0 ? this.w : this.h;
    const tmp = new Int8Array(n);
    if (kind === 0) this.rowCells(idx, tmp);
    else this.colCells(idx, tmp);
    const clues = kind === 0 ? this.rows[idx] : this.cols[idx];
    const r = analyseLine(tmp, clues);
    const c = r === null ? 0 : r.count;
    cache[idx] = c;
    return c;
  }

  // Propagate forced cells to a fixpoint. `seeds` are line ids to start
  // from (row y = y, col x = h + x); null starts from every line.
  // Returns false on contradiction.
  propagate(seeds: number[] | null): boolean {
    const total = this.h + this.w;
    const queue: number[] = [];
    const inQueue = new Uint8Array(total);
    const push = (id: number): void => {
      if (!inQueue[id]) {
        inQueue[id] = 1;
        queue.push(id);
      }
    };
    if (seeds === null) {
      for (let id = 0; id < total; id++) push(id);
    } else {
      for (const id of seeds) push(id);
    }
    const tmp = new Int8Array(Math.max(this.w, this.h));
    let head = 0;
    while (head < queue.length) {
      const id = queue[head++];
      inQueue[id] = 0;
      const isRow = id < this.h;
      const idx = isRow ? id : id - this.h;
      const n = isRow ? this.w : this.h;
      const clues = isRow ? this.rows[idx] : this.cols[idx];
      if (isRow) this.rowCells(idx, tmp);
      else this.colCells(idx, tmp);
      const cells = tmp.subarray(0, n);
      const res = analyseLine(cells, clues);
      if (res === null) return false;
      let changed = false;
      for (let i = 0; i < n; i++) {
        if (res.forced[i] !== UNKNOWN && cells[i] === UNKNOWN) {
          const gi = isRow ? idx * this.w + i : i * this.w + idx;
          this.grid[gi] = res.forced[i];
          changed = true;
          if (isRow) {
            this.colCount[i] = null;
            push(this.h + i);
          } else {
            this.rowCount[i] = null;
            push(i);
          }
        }
      }
      if (changed) {
        if (isRow) this.rowCount[idx] = null;
        else this.colCount[idx] = null;
        push(id); // its own cells changed: re-analyse it too
      } else if (isRow) this.rowCount[idx] = res.count;
      else this.colCount[idx] = res.count;
    }
    return true;
  }

  solved(): boolean {
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i] === UNKNOWN) return false;
    return true;
  }

  verify(): boolean {
    const line = (cells: Int8Array, clues: number[]): boolean => {
      const got: number[] = [];
      let run = 0;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] === FILLED) run++;
        else if (run > 0) {
          got.push(run);
          run = 0;
        }
      }
      if (run > 0) got.push(run);
      if (got.length !== clues.length) return false;
      for (let i = 0; i < got.length; i++) if (got[i] !== clues[i]) return false;
      return true;
    };
    const tmp = new Int8Array(Math.max(this.w, this.h));
    for (let y = 0; y < this.h; y++) {
      this.rowCells(y, tmp);
      if (!line(tmp.subarray(0, this.w), this.rows[y])) return false;
    }
    for (let x = 0; x < this.w; x++) {
      this.colCells(x, tmp);
      if (!line(tmp.subarray(0, this.h), this.cols[x])) return false;
    }
    return true;
  }

  pickBranch(): { kind: 0 | 1; idx: number; count: number } | null {
    let bestKind: 0 | 1 = 0;
    let bestIdx = -1;
    let bestCount = Number.POSITIVE_INFINITY;
    for (let y = 0; y < this.h; y++) {
      const c = this.lineCount(0, y);
      if (c === 0) {
        if (DEBUG) console.error(`  pickBranch: row ${y} count 0`);
        return null;
      }
      if (c > 1 && c < bestCount) {
        bestKind = 0;
        bestIdx = y;
        bestCount = c;
      }
    }
    for (let x = 0; x < this.w; x++) {
      const c = this.lineCount(1, x);
      if (c === 0) {
        if (DEBUG) console.error(`  pickBranch: col ${x} count 0`);
        return null;
      }
      if (c > 1 && c < bestCount) {
        bestKind = 1;
        bestIdx = x;
        bestCount = c;
      }
    }
    if (bestIdx === -1) return null;
    return { kind: bestKind, idx: bestIdx, count: bestCount };
  }

  restore(grid: Int8Array, rc: (number | null)[], cc: (number | null)[]): void {
    this.grid.set(grid);
    this.rowCount = rc.slice();
    this.colCount = cc.slice();
  }

  // Returns true when assigning gi=v contradicts the current grid.
  // The trial is discarded either way; only the verdict is kept.
  probeCell(gi: number, v: number): boolean {
    const snap = this.grid.slice();
    const snapR = this.rowCount.slice();
    const snapC = this.colCount.slice();
    this.grid[gi] = v;
    const y = Math.floor(gi / this.w);
    const x = gi % this.w;
    this.rowCount[y] = null;
    this.colCount[x] = null;
    const ok = this.propagate([y, this.h + x]);
    this.restore(snap, snapR, snapC);
    return !ok;
  }

  // Probe every unknown cell, both ways, until no more deductions or
  // maxProbes attempts are spent. False on contradiction.
  // A trial that contradicts rules out that value for the cell.
  probe(maxProbes: number): boolean {
    let budget = maxProbes;
    for (;;) {
      const startUnknown = countUnknown(this.grid);
      let forcedThisPass = 0;
      let changed = false;
      for (let gi = 0; gi < this.grid.length; gi++) {
        if (this.grid[gi] !== UNKNOWN) continue;
        if (budget <= 0) return true;
        budget--;
        this.probes++;
        const y = Math.floor(gi / this.w);
        const x = gi % this.w;
        if (this.probeCell(gi, FILLED)) {
          // FILLED contradicts: the cell must be EMPTY.
          this.grid[gi] = EMPTY;
          this.rowCount[y] = null;
          this.colCount[x] = null;
          if (!this.propagate([y, this.h + x])) return false;
          changed = true;
          forcedThisPass++;
        } else {
          if (budget <= 0) return true;
          budget--;
          this.probes++;
          if (this.probeCell(gi, EMPTY)) {
            this.grid[gi] = FILLED;
            this.rowCount[y] = null;
            this.colCount[x] = null;
            if (!this.propagate([y, this.h + x])) return false;
            changed = true;
            forcedThisPass++;
          }
        }
      }
      if (!changed) return true;
      // Diminishing returns on a huge puzzle: one more pass is not worth it.
      if (forcedThisPass * 100 < startUnknown) return true;
    }
  }

  // Depth-first search. The grid holds the solution on true.
  search(): boolean | 'abort' {
    this.nodes++;
    if (this.nodes > this.nodeCap) return 'abort';
    if (this.solved()) return true;
    // In-node probing only pays off once the puzzle is nearly cornered;
    // on a wide-open grid it burns the budget for nothing.
    if (countUnknown(this.grid) < 1000) {
      const probeOk = this.probe(PROBE_BUDGET_PER_NODE);
      if (DEBUG) console.error(`  search node ${this.nodes}: probeOk=${probeOk} unknown=${countUnknown(this.grid)}`);
      if (!probeOk) return false;
      if (this.solved()) return true;
    }
    const pick = this.pickBranch();
    if (DEBUG) console.error(`  search node ${this.nodes}: pick=${JSON.stringify(pick)}`);
    if (pick === null) return false;
    const snapshot = this.grid.slice();
    const snapRow = this.rowCount.slice();
    const snapCol = this.colCount.slice();

    if (pick.count <= PLACEMENT_BRANCH_MAX) {
      const n = pick.kind === 0 ? this.w : this.h;
      const cells = new Int8Array(n);
      if (pick.kind === 0) this.rowCells(pick.idx, cells);
      else this.colCells(pick.idx, cells);
      const clues = pick.kind === 0 ? this.rows[pick.idx] : this.cols[pick.idx];
      const placements = enumeratePlacements(cells, clues, PLACEMENT_BRANCH_MAX);
      if (placements !== null) {
        for (const pl of placements) {
          this.restore(snapshot, snapRow, snapCol);
          const seeds: number[] = [pick.kind === 0 ? pick.idx : this.h + pick.idx];
          for (let i = 0; i < n; i++) {
            if (cells[i] === UNKNOWN && pl[i] !== UNKNOWN) {
              const gi =
                pick.kind === 0 ? pick.idx * this.w + i : i * this.w + pick.idx;
              this.grid[gi] = pl[i];
              seeds.push(pick.kind === 0 ? this.h + i : i);
              if (pick.kind === 0) this.colCount[i] = null;
              else this.rowCount[i] = null;
            }
          }
          if (pick.kind === 0) this.rowCount[pick.idx] = null;
          else this.colCount[pick.idx] = null;
          if (!this.propagate(seeds)) continue;
          const r = this.search();
          if (r === 'abort') {
            this.restore(snapshot, snapRow, snapCol);
            return 'abort';
          }
          if (r === true) return true;
        }
        this.restore(snapshot, snapRow, snapCol);
        return false;
      }
      // fall through to single-cell branching
    }

    // Single-cell branch on the first undecided cell of the picked line.
    const n = pick.kind === 0 ? this.w : this.h;
    let cell = -1;
    for (let i = 0; i < n; i++) {
      const gi = pick.kind === 0 ? pick.idx * this.w + i : i * this.w + pick.idx;
      if (this.grid[gi] === UNKNOWN) {
        cell = gi;
        break;
      }
    }
    if (cell === -1) {
      this.restore(snapshot, snapRow, snapCol);
      return false;
    }
    const cy = Math.floor(cell / this.w);
    const cx = cell % this.w;
    for (const v of [FILLED, EMPTY]) {
      this.restore(snapshot, snapRow, snapCol);
      this.grid[cell] = v;
      this.rowCount[cy] = null;
      this.colCount[cx] = null;
      if (!this.propagate([cy, this.h + cx])) continue;
      const r = this.search();
      if (r === 'abort') {
        this.restore(snapshot, snapRow, snapCol);
        return 'abort';
      }
      if (r === true) return true;
    }
    this.restore(snapshot, snapRow, snapCol);
    return false;
  }
}

function countUnknown(grid: Int8Array): number {
  let c = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) c++;
  return c;
}

function solvePuzzle(p: Puzzle, nodeCap: number): { grid: Int8Array; solved: boolean; nodes: number; probes: number } {
  const s = new Solver(p, nodeCap);
  if (!s.propagate(null)) return { grid: s.grid, solved: false, nodes: s.nodes, probes: s.probes };
  if (DEBUG) console.error(`  after propagate: unknown=${countUnknown(s.grid)}`);
  const tProbe = DEBUG ? Date.now() : 0;
  if (!s.probe(100000)) return { grid: s.grid, solved: false, nodes: s.nodes, probes: s.probes };
  if (DEBUG)
    console.error(
      `  after root probe: unknown=${countUnknown(s.grid)} probes=${s.probes} ms=${Date.now() - tProbe}`,
    );
  const partial = s.grid.slice();
  // A puzzle the root probe barely dents is out of reach in-budget:
  // give it a token search so the run stays fast and deterministic.
  if (countUnknown(s.grid) > 1000) s.nodeCap = Math.min(s.nodeCap, 30);
  const r = s.search();
  if (r === true && s.verify()) return { grid: s.grid, solved: true, nodes: s.nodes, probes: s.probes };
  return { grid: partial, solved: false, nodes: s.nodes, probes: s.probes };
}

// --------------------------------------------------------------------- main
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const NODE_CAP_PER_PUZZLE = Number(process.env.NONO_NODE_CAP ?? 50000);
const PROBE_BUDGET_PER_NODE = Number(process.env.NONO_PROBE_NODE ?? 2000);

for (const id of readdirSync(I).sort()) {
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const t0 = DEBUG ? Date.now() : 0;
  const { grid, solved, nodes, probes } = solvePuzzle(puzzle, NODE_CAP_PER_PUZZLE);
  if (DEBUG)
    console.error(
      `${id} ${puzzle.w}x${puzzle.h} solved=${solved} nodes=${nodes} probes=${probes} ms=${Date.now() - t0}`,
    );
  const out: string[] = [];
  for (let y = 0; y < puzzle.h; y++) {
    let row = '';
    for (let x = 0; x < puzzle.w; x++)
      row += grid[y * puzzle.w + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), out.join('\n') + '\n');
}
