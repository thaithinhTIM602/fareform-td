const assert = require('node:assert/strict');
const { calculate, dateOK, pickCash } = require('../docs/math.js');
const awards = require('../docs/data/awards.json');
const quotes = require('../docs/data/cash.json');
const airports = new Set(require('../docs/data/airports.json').map(row => row[0]));

for (const row of [...awards, ...quotes]) {
  assert(airports.has(row.from) && airports.has(row.to) && row.from !== row.to);
  assert(dateOK(row.date) && dateOK(row.observed.slice(0, 10)));
  assert(row.observed.slice(0, 10) <= row.date && new URL(row.url).protocol === 'https:');
}
for (const row of awards) assert(Number.isInteger(row.miles) && row.miles > 0 && Number.isFinite(row.fees) && row.fees >= 0);
for (const row of quotes) assert(Number.isFinite(row.cash) && row.cash > 0);
assert.equal(new Set(awards.map(row => row.id)).size, awards.length);
const trip = awards.find(row => row.id === 'sfo-hnl-atmos');
assert(trip && pickCash(quotes, trip)?.date === trip.date);
assert.equal(pickCash(quotes, { ...trip, cabin: 'Unknown' }), null);
const inputs = { cash: 159, miles: 12500, fees: 5.6, target: 1.5, mode: 'bank', ratio: 1, increment: 1000, minimum: 1000, bonus: 25, transferFee: 0 };
const result = calculate(inputs);
assert.deepEqual([result.before, result.after, result.saved], [13000, 10000, 153.4]);
assert.deepEqual([result.verdict0, result.verdict], ['Pay cash', 'Use points']);
assert.equal(calculate({ ...inputs, mode: 'air' }).cpp, 1.2272);
assert.equal(calculate({ ...inputs, transferFee: 3.4 }).verdict, 'Even value');
assert.equal(calculate({ ...inputs, cash: 2 }).saved, -3.6);
assert.equal(calculate({ ...inputs, ratio: 0 }), null);
console.log(awards.length + ' award records and ' + quotes.length + ' cash observations passed validation.');
