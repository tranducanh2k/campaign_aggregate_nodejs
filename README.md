# Campaign Analytics

A Node.js CLI that processes a large advertising CSV file and produces two aggregated analytics reports: top 10 campaigns by CTR and top 10 by CPA.

## Libraries Used

| Library | Purpose |
|---|---|
| [`csv-parse`](https://csv.js.org/parse/) | Streaming CSV parser with auto type casting and backpressure support |
| `node:stream` (built-in) | `Writable` with `_writev` for batch aggregation |
| `stream/promises` (built-in) | `pipeline` for automatic backpressure end-to-end |
| `node:test` (built-in) | Test runner (no extra dependency needed) |

## Setup

**Requirements:** Node.js 18+ or Docker

```bash
# Clone and install
git clone <repo-url>
cd campaign_aggregate_nodejs
npm install
```

## How to Run

### Linux / macOS

```bash
node index.js /path/to/input.csv
```

### Windows (PowerShell)

```powershell
node index.js "C:\path\to\input.csv"
```

### Windows (Command Prompt)

```cmd
node index.js C:\path\to\input.csv
```

Output files are written to the **current working directory**:

```
top10_ctr.csv   — top 10 campaigns with highest CTR
top10_cpa.csv   — top 10 campaigns with lowest CPA (zero-conversion campaigns excluded)
```

### Run with Docker

**Option 1 — Pull the public image (no build needed)**

```bash
# Linux / macOS
docker run --rm -v $(pwd):/data ducanhcules041100/campaign-analytics:latest input.csv

# Windows (PowerShell)
docker run --rm -v ${PWD}:/data ducanhcules041100/campaign-analytics:latest input.csv

# Windows (Command Prompt)
docker run --rm -v %cd%:/data ducanhcules041100/campaign-analytics:latest input.csv
```

**Option 2 — Build from source**

```bash
# Build (once)
docker build -t campaign-analytics .

# Linux / macOS
docker run --rm -v $(pwd):/data campaign-analytics input.csv

# Windows (PowerShell)
docker run --rm -v ${PWD}:/data campaign-analytics input.csv

# Windows (Command Prompt)
docker run --rm -v %cd%:/data campaign-analytics input.csv
```

### Run Tests

```bash
# All tests
node --test index.test.js

# Single test by name
node --test --test-name-pattern="CTR calculation" index.test.js
```

## Output Format

Both files share the same columns:

| Column | Description |
|---|---|
| `campaign_id` | Campaign identifier |
| `total_impressions` | Sum of impressions |
| `total_clicks` | Sum of clicks |
| `total_spend` | Sum of spend (USD, 2 decimal places) |
| `total_conversions` | Sum of conversions |
| `CTR` | `total_clicks / total_impressions` (4 decimal places) |
| `CPA` | `total_spend / total_conversions` (2 decimal places); blank if conversions = 0 |

## Performance (995 MB file, 26.8M rows)

| Metric | Result |
|---|---|
| Processing time | 82.95 s |
| Peak memory | 6.6 MB |
| Rows processed | 26,843,544 |

Memory stays flat regardless of file size because only aggregated totals per campaign are held in memory — never the raw rows.

## Design Decision

**Why I use `csv-parse` instead of looping line by line?**
A manual loop using `split(',')` breaks when a field contains a comma or quotes — common in real CSV data. `csv-parse` handles those edge cases correctly, and with `cast: true` it also converts numbers automatically, so no `parseInt`/`parseFloat` needed. It also supports backpressure, meaning it pauses reading when the program is busy processing, which keeps memory low on large files.

It is also faster because rows are processed in batches instead of one at a time. With a manual loop, every single row triggers a function call — that's 26 million calls for this file. With `csv-parse` + `_writev`, rows are grouped into batches and processed together, reducing that to a few thousand calls. Fewer calls means less overhead and better CPU performance.
