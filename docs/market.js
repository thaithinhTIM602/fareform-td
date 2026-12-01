/* Reads the publisher's dated Google Flights observations when a route table is available. */
(function () {
  'use strict';
  const memory = new Map();
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function parseDate(value) {
    const m = value?.trim().match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
    if (!m || !months.includes(m[1])) return null;
    const date = m[3] + '-' + String(months.indexOf(m[1])+1).padStart(2,'0') + '-' + m[2].padStart(2,'0');
    return FareMath.dateOK(date) ? date : null;
  }
  function fetchedDate(text, start, end) {
    if (parseDate(text)) return parseDate(text);
    const options = [...new Set([start.slice(0,4),end.slice(0,4)])].map(y => parseDate(text+', '+y)).filter(d => d && d >= start && d <= end);
    return options.length===1 ? options[0] : null;
  }
  function parsePage(html, from, to, url) {
    const doc = new DOMParser().parseFromString(html,'text/html');
    const sets=[];
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try { const data=JSON.parse(script.textContent); sets.push(...(Array.isArray(data)?data:(data['@graph']||[data]))); } catch {}
    }
    const dataset=sets.find(x=>x['@type']==='Dataset' && x.name?.includes('('+from+'-'+to+')'));
    const description=dataset?.description||'';
    if (!/one-way economy fare for one adult/i.test(description) || !/US dollars/i.test(description) || !/Google Flights/i.test(description)) return [];
    const window=description.match(/fetched between ([A-Z][a-z]{2} \d{1,2}, \d{4}) and ([A-Z][a-z]{2} \d{1,2}, \d{4})/);
    if (!window) return [];
    const start=parseDate(window[1]),end=parseDate(window[2]);
    if (!start||!end) return [];
    const table=Array.from(doc.querySelectorAll('table')).find(t=>Array.from(t.querySelectorAll('thead th'),n=>n.textContent.trim()).join('|')==='Date|Fare|Airline|Stops|Google range|Fetched');
    if (!table) return [];
    const records=[],today=new Date().toISOString().slice(0,10);
    for (const tr of table.querySelectorAll('tbody tr')) {
      const cells=Array.from(tr.cells,c=>c.textContent.trim());
      if (cells.length!==6 || !/^\$[\d,]+(?:\.\d{2})?$/.test(cells[1])) continue;
      const date=parseDate(cells[0]),observed=fetchedDate(cells[5],start,end),cash=Number(cells[1].replace(/[$,]/g,''));
      if (!date||!observed||observed>today||observed>date||cash<=0) continue;
      const stops=cells[3].match(/^(\d+) stops?$/i);
      records.push({from,to,date,cabin:'Economy',cash,airline:cells[2],stops:cells[3].toLowerCase()==='nonstop'?0:stops?Number(stops[1]):null,observed,source:'Google Flights via FlightPowers',url});
    }
    return records;
  }
  async function get(from,to) {
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return [];
    const route=from.toLowerCase()+'-to-'+to.toLowerCase();
    if (memory.has(route)) return memory.get(route);
    const url='https://flightpowers.com/flights/'+route;
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),5500);
    try {
      const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if (!response.ok) return [];
      const records=parsePage(await response.text(),from,to,url);
      if(records.length)memory.set(route,records);
      return records;
    } catch {return [];} finally {clearTimeout(timeout);}
  }
  window.FareMarket={get,parsePage};
})();
