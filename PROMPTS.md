# PROMPTS.md

This file documents all prompts and communications with AI tools during the development of this project.

---

## Prompt 1 — Initial requirement

> build console application in nodejs, process the CSV file and produces aggregated analytics.
>
> CSV Schema: `campaign_id` (string), `date` (string YYYY-MM-DD), `impressions` (integer), `clicks` (integer), `spend` (float), `conversions` (integer)
>
> For each campaign_id, compute:
> - total_impressions
> - total_clicks
> - total_spend
> - total_conversions
> - CTR = total_clicks / total_impressions
> - CPA = total_spend / total_conversions
> - If conversions = 0, ignore or return null for CPA
>
> Expected output is two files:
> - `top10_ctr.csv` — top 10 campaigns with highest CTR
> - `top10_cpa.csv` — top 10 campaigns with lowest CPA, exclude zero conversions
>
> The file is 1 GB.

**Approach:** Stream the file with `readline` to avoid loading it into memory. Aggregate into a `Map` keyed by `campaign_id`. Sort and slice for top 10. No external dependencies.

---

## Prompt 2 — Add benchmark output

> show benchmark logs after run

**Approach:** Added `process.hrtime.bigint()` for wall-clock timing and `process.memoryUsage()` for heap/RSS. Initially added per-phase breakdown with a detailed summary table.

---

## Prompt 3 — Simplify benchmark

> benchmark only need processing time, peak memory usage

**Approach:** Stripped back to three lines printed after run:
```
rows processed : 6
processing time: 0.02 s
peak memory    : 4.2 MB
```

---

## Prompt 4 — Replace manual loop with csv-parse

> dont loop through each row like this, its not efficient. use csv-parse. show the best way to handle large data faster, use less memory

**Approach:** Replaced `readline` + manual `indexOf`/`slice`/`parseInt` with:
- `csv-parse` in streaming mode (`columns: true`, `cast: true`) for correct CSV handling and auto type casting
- `stream/promises pipeline` for automatic backpressure end-to-end
- `Writable` with `_writev` (batch mode) instead of `_write` (one row at a time) to reduce JS function call overhead
- `highWaterMark: 1024 * 1024` on the read stream (1 MB chunks) to reduce I/O syscalls

---

## Prompt 5 — Write tests

> write test file to test correctness

**Approach:** Used built-in `node:test` (no extra deps, Node 18+). Integration-style tests: each test writes a temp CSV, spawns the real CLI via `execSync`, reads the output CSVs, and asserts on values. 15 tests across 6 suites covering: aggregation, CTR formula, CPA formula, zero-conversion handling, top-10 ordering, tie-breaking, and output format.

---

## Prompt 6 — Generate CLAUDE.md

> /init

**Approach:** Created `CLAUDE.md` documenting commands, stream pipeline architecture, `_writev` rationale, output file location, and test strategy.

---

## Prompt 7 — Add Q&A to CLAUDE.md

> add my questions in claude.md, and brief answer

**Questions added:**
- Why is csv-parse + pipeline better than a readline loop?
- Is there a faster solution?

**Brief answers:** Backpressure and batching are the key gains over readline. Worker threads only help when CPU (not disk) is the bottleneck; real gains come from upstream — Parquet format or database-side GROUP BY.

---

## Prompt 8 — Create this file

> add all my commands and questions, to show my communications for this requirement: Please include a PROMPTS.md file in the root of your repository. This helps us understand how you break down problems, your communication with AI tools, your problem-solving approach.

**Approach:** Collected all prior prompts in sequence into this file with the reasoning behind each decision.
