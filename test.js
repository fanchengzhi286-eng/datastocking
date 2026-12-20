const assert = require('assert');
const { parseCSV, profile, isIdLike } = require('./core.js');

// quoted commas + escaped quotes
assert.deepStrictEqual(parseCSV('a,b\n"x,y","say ""hi"""'), [['a','b'],['x,y','say "hi"']]);

const csv = ['name,age,score,city',
  'Ann,30,90,NYC','Bob,,80,LA','Ann,30,90,NYC','Cy,200,70,NYC','Dee,25,,LA','Eli,28,85,NYC'].join('\n');
const p = profile(csv);
assert.strictEqual(p.rows, 6);
assert.strictEqual(p.dupRows, 1);
const age = p.columns.find(c => c.name === 'age');
assert.strictEqual(age.type, 'number');
assert.strictEqual(age.missing, 1);
assert.ok(age.outliers >= 1, 'age 200 should be an outlier');
assert.strictEqual(p.columns.find(c => c.name === 'city').type, 'category');
assert.ok(p.score < 100 && p.score > 0);
assert.ok(profile('only,header').error);
// duplicate rows are named by CSV line number (header = line 1)
assert.deepStrictEqual(p.duplicates, [{ row: 4, duplicateOf: 2 }]);

// ID-like columns are excluded from correlation hints
assert.ok(isIdLike('order_id') && isIdLike('userId') && isIdLike('uuid'));
assert.ok(!isIdLike('quantity') && !isIdLike('amount'));
const sample = profile(['order_id,amount,quantity',
  '1001,10,2','1002,20,1','1003,30,3','1004,40,2','1005,50,5'].join('\n'));
assert.ok(sample.correlations.every(c => c.a !== 'order_id' && c.b !== 'order_id'),
  'order_id must not appear in correlations');
console.log('All tests passed. Score:', p.score, 'Grade:', p.grade);
