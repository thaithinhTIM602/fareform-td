/* All money inputs are in USD for one traveler, one way. */
(function () {
  'use strict';
  const DAY = 86400000;
  function dateOK(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    const d = new Date(value + 'T12:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }
  function daysBetween(a, b) {
    return (Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / DAY;
  }
  function pickCash(quotes, flight) {
    if (!dateOK(flight.date)) return null;
    const possible = quotes.filter(q => q.from === flight.from && q.to === flight.to && q.cabin === flight.cabin &&
      Number.isFinite(q.cash) && q.cash > 0 && dateOK(q.date) && Math.abs(daysBetween(q.date, flight.date)) <= 7);
    possible.sort((a,b) => Math.abs(daysBetween(a.date, flight.date)) - Math.abs(daysBetween(b.date, flight.date))
      || b.observed.localeCompare(a.observed) || (b.source === 'Google Flights') - (a.source === 'Google Flights') || a.cash - b.cash);
    return possible[0] || null;
  }
  function bankRequired(miles, ratio, bonus, increment, minimum) {
    const blocks = Math.ceil((miles / (ratio * (1 + bonus / 100)) / increment) - 1e-10);
    return Math.max(1, blocks, Math.ceil(minimum / increment)) * increment;
  }
  function decide(value, target) {
    const difference = value - target;
    return Math.abs(difference) < 1e-9 ? 'Even value' : difference > 0 ? 'Use points' : 'Pay cash';
  }
  function calculate(v) {
    if (![v.cash,v.miles,v.fees,v.target].every(Number.isFinite) || v.cash <= 0 || v.miles <= 0 ||
        !Number.isInteger(v.miles) || v.fees < 0 || v.target <= 0) return null;
    const isBank = v.mode === 'bank';
    if (isBank && (![v.ratio,v.increment,v.minimum,v.bonus,v.transferFee].every(Number.isFinite) || v.ratio <= 0 ||
        v.increment < 1 || !Number.isInteger(v.increment) || v.minimum < 0 || !Number.isInteger(v.minimum) ||
        v.transferFee < 0 || v.bonus < 0)) return null;
    const transferFee = isBank ? v.transferFee : 0;
    const saved = Math.round((v.cash - v.fees - transferFee) * 100) / 100;
    const before = isBank ? bankRequired(v.miles,v.ratio,0,v.increment,v.minimum) : v.miles;
    const after = isBank ? bankRequired(v.miles,v.ratio,v.bonus,v.increment,v.minimum) : v.miles;
    if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after)) return null;
    const cpp0 = saved * 100 / before, cpp = saved * 100 / after;
    const verdict0 = decide(cpp0, v.target), verdict = decide(cpp,v.target);
    return {before,after,cpp,cpp0,saved,verdict0,verdict,transferFee,
      changed:verdict0 !== verdict, airlineCpp:(v.cash-v.fees)*100/v.miles,
      surplus:isBank ? Math.max(0,Math.floor(after*v.ratio*(1+v.bonus/100)+1e-8)-v.miles) : 0,
      breakeven:(v.fees + transferFee + after * v.target / 100)};
  }
  function googleLink(flight) {
    if (!dateOK(flight.date) || !/^[A-Z]{3}$/.test(flight.from) || !/^[A-Z]{3}$/.test(flight.to)) return 'https://www.google.com/travel/flights';
    const ascii = s => Array.from(s, c => c.charCodeAt(0));
    const airport = code => [8,1,18,3,...ascii(code)];
    const cabin = {'Economy':1,'Premium economy':2,'Business':3,'First':4}[flight.cabin] || 1;
    const leg = [18,10,...ascii(flight.date),106,7,...airport(flight.from),114,7,...airport(flight.to)];
    const bytes = [8,28,16,2,26,leg.length,...leg,64,1,72,cabin,112,1,152,1,2];
    const tfs = btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    return 'https://www.google.com/travel/flights?tfs=' + tfs + '&hl=en&gl=US&curr=USD';
  }
  function awardLink(flight) {
    const q = new URLSearchParams({from:flight.from,to:flight.to,oneWayDateOnly:flight.date,
      oneWayDate:String(Date.parse(flight.date+'T12:00:00Z')/1000),flightWay:'oneway',pax:'1',children:'0',
      cabins:flight.cabin === 'Premium economy' ? 'Premium Economy' : flight.cabin,range:'false',rangeV2:'false'});
    return 'https://www.awardtool.com/flight?' + q;
  }
  const api = {dateOK, daysBetween, pickCash, bankRequired, decide, calculate, googleLink, awardLink};
  if (typeof module === 'object' && module.exports) module.exports=api;
  else window.FareMath=api;
})();
