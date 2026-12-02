[![make.fun](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/kuredarmy/makefun-nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/kuredarmy/makefun-nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)

# Nonogram solver — make.fun bounty

A deterministic nonogram (paint-by-numbers) solver in a single `main.ts`
(Node 22, no dependencies), built for make.fun's "Build the best
nonogram solver, 2 December 2026" bounty ($150 over 50 places).

How it works: exact line solving by dynamic programming over placements
(forced cells + placement counts), full probing (every unknown cell tried
both ways until fixpoint), then depth-first search branching on the line
with the fewest placements. All budgets are node counts, never the wall
clock, so two runs produce byte-identical output.

Practice-set result (official `grade-local`, process driver): **score
600,000** — 6 of 10 puzzles solved — vs the house baseline line-guess
1.0.0 at 200,000. Slowest execution 11.9 s of the 60 s wall budget.
