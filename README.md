# DataStocking 🧦

Instant CSV data-quality check in the browser. Paste or upload a CSV and get
missingness, duplicate rows, IQR outliers, column types, top values,
histograms, strong correlations, and a 0–100 health score with a grade.
Duplicate rows are named by CSV line number (e.g. “line 4 duplicates
line 2”), and ID-like columns (`order_id`, `userId`, `uuid`, …) are excluded
from correlation hints, since an identifier is not a measurement.
Everything runs client-side — data never leaves the page. The report can be
exported as Markdown.

Built for NERDCONF Merry Shipmas 2026 (Open build track).

## Run

Open `index.html` in any browser, or serve the folder:

```bash
python3 -m http.server 8000
# http://localhost:8000
```

Sample data is preloaded so the report is visible immediately.

## Test

```bash
node test.js
```

## Files

- `index.html` — UI (zero dependencies)
- `core.js` — CSV parser + profiling engine (also loadable in Node)
- `test.js` — offline tests for parsing, duplicates, outliers, scoring

## Scoring

Start at 100; deduct for missing cells (up to 40), duplicate rows (up to 25),
constant columns (5 each), and outlier cells (up to 15). Grades: A ≥ 90,
B ≥ 75, C ≥ 60, D ≥ 40, F below.
