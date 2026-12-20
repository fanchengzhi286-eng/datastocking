// DataStocking core: CSV parsing + data-quality profiling. Zero dependencies.
(function (root) {
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false;
    text = String(text).replace(/\r\n?/g, '\n');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ''));
  }

  const isNum = v => v.trim() !== '' && Number.isFinite(Number(v));
  // ID-like columns (order_id, userId, uuid, ...) are identifiers, not
  // measurements: correlating them with real quantities is noise.
  const isIdLike = name => /(^|[_\-\s])(id|uuid|guid|key|code)$/i.test(name.trim())
    || /id$/i.test(name.trim()) && /[a-z]Id$/.test(name.trim());
  const isDate = v => /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(v.trim()) && !isNaN(Date.parse(v));

  function quantile(sorted, p) {
    if (!sorted.length) return null;
    const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }

  function profileColumn(name, values) {
    const n = values.length;
    const present = values.filter(v => v.trim() !== '');
    const missing = n - present.length;
    const uniq = new Set(present.map(v => v.trim()));
    let type = 'text';
    if (present.length && present.every(isNum)) type = 'number';
    else if (present.length && present.every(isDate)) type = 'date';
    else if (uniq.size <= Math.max(2, Math.min(20, n * 0.1))) type = 'category';
    const col = { name, type, count: n, missing, missingPct: n ? +(100 * missing / n).toFixed(1) : 0,
      unique: uniq.size, uniquePct: n ? +(100 * uniq.size / n).toFixed(1) : 0, issues: [] };
    if (col.missingPct > 20) col.issues.push('high missingness (' + col.missingPct + '%)');
    else if (missing > 0) col.issues.push(missing + ' missing value(s)');
    if (uniq.size === 1 && n > 1) col.issues.push('constant column');
    if (type === 'number') {
      const nums = present.map(Number).sort((a, b) => a - b);
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const sd = Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length);
      const q1 = quantile(nums, .25), q3 = quantile(nums, .75), iqr = q3 - q1;
      const outliers = nums.filter(v => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr).length;
      Object.assign(col, { min: nums[0], max: nums[nums.length - 1], mean: +mean.toFixed(3),
        median: +quantile(nums, .5).toFixed(3), sd: +sd.toFixed(3), outliers });
      if (outliers) col.issues.push(outliers + ' outlier(s) by 1.5×IQR');
      // 10-bin histogram
      const bins = new Array(10).fill(0), span = (col.max - col.min) || 1;
      nums.forEach(v => bins[Math.min(9, Math.floor((v - col.min) / span * 10))]++);
      col.histogram = bins;
    }
    if (type === 'category' || type === 'text') {
      const freq = {};
      present.forEach(v => { const k = v.trim(); freq[k] = (freq[k] || 0) + 1; });
      col.top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([value, count]) => ({ value, count }));
    }
    return col;
  }

  function pearson(xs, ys) {
    const n = xs.length; if (n < 3) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
    return dx && dy ? +(num / Math.sqrt(dx * dy)).toFixed(3) : null;
  }

  function profile(text) {
    const rows = parseCSV(text);
    if (rows.length < 2) return { error: 'Need a header row plus at least one data row.' };
    const header = rows[0].map((h, i) => h.trim() || ('col_' + (i + 1)));
    const data = rows.slice(1);
    const columns = header.map((h, i) => profileColumn(h, data.map(r => r[i] ?? '')));
    const seen = new Map(); let dupRows = 0; const duplicates = [];
    data.forEach((r, i) => {
      const k = r.join('\u0001');
      // CSV line numbers (header is line 1) so users can find the row to delete.
      if (seen.has(k)) { dupRows++; duplicates.push({ row: i + 2, duplicateOf: seen.get(k) }); }
      else seen.set(k, i + 2);
    });
    const cells = data.length * header.length;
    const missingCells = columns.reduce((a, c) => a + c.missing, 0);
    const constCols = columns.filter(c => c.unique === 1).length;
    const outlierCells = columns.reduce((a, c) => a + (c.outliers || 0), 0);
    let score = 100
      - 40 * (missingCells / Math.max(1, cells))
      - 25 * (dupRows / Math.max(1, data.length))
      - 5 * constCols
      - Math.min(15, 30 * outlierCells / Math.max(1, cells));
    score = Math.max(0, Math.min(100, Math.round(score)));
    const numCols = columns.map((c, i) => ({ c, i }))
      .filter(x => x.c.type === 'number' && !isIdLike(x.c.name));
    const correlations = [];
    for (let a = 0; a < numCols.length; a++) for (let b = a + 1; b < numCols.length; b++) {
      const pairs = data.map(r => [r[numCols[a].i], r[numCols[b].i]])
        .filter(([x, y]) => isNum(x ?? '') && isNum(y ?? ''));
      const r = pearson(pairs.map(p => Number(p[0])), pairs.map(p => Number(p[1])));
      if (r !== null && Math.abs(r) >= 0.5)
        correlations.push({ a: numCols[a].c.name, b: numCols[b].c.name, r });
    }
    correlations.sort((x, y) => Math.abs(y.r) - Math.abs(x.r));
    return { rows: data.length, cols: header.length, dupRows, duplicates, missingCells, score,
      grade: score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F',
      columns, correlations: correlations.slice(0, 8) };
  }

  const api = { parseCSV, profile, profileColumn, pearson, isIdLike };
  if (typeof module !== 'undefined') module.exports = api;
  root.DataStocking = api;
})(typeof window !== 'undefined' ? window : globalThis);
