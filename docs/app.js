(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const {calculate,pickCash,googleLink,awardLink,dateOK} = FareMath;
  const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const integers = new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
  const dates = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const money = value => usd.format(value);
  const pts = value => integers.format(value);
  const dateText = iso => iso && dateOK(iso.slice(0,10)) ? dates.format(new Date(iso.slice(0,10)+'T12:00:00Z')) : 'Date unreported';
  const observedText = iso => dateText(iso) + (iso?.includes('T') ? ' at '+iso.slice(11,16)+' UTC' : '');
  const stopsText = value => value === 0 ? 'nonstop' : Number.isInteger(value) ? value+' stop'+(value===1?'':'s') : '';
  const localToday = () => {const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
  const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const link = (name,url) => /^https:\/\//.test(url||'') ? '<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(name)+'</a>' : '';
  const defaultAward={id:'sfo-hnl-atmos',from:'SFO',to:'HNL',date:'2027-01-06',cabin:'Economy',program:'Alaska Atmos Rewards',miles:12500,fees:5.6,stops:null,observed:'2026-12-01',source:'PointsYeah',url:'https://www.pointsyeah.com/flight-routes/sfo/hnl/san-francisco-to-honolulu/economy'};
  const defaultCash={from:'SFO',to:'HNL',date:'2027-01-06',cabin:'Economy',cash:159,airline:'United',stops:0,observed:'2026-12-01',source:'Google Flights',url:'https://www.google.com/travel/flights/flights-from-san-francisco-to-honolulu.html'};
  let awards=[defaultAward],quotes=[defaultCash],ports=new Map(),active=defaultAward,quote=defaultCash,mode='bank';
  let customTrip=null,customCash=null,run=0,liveAnnouncement=0,orbit=false,hasGlobe=false;
  const aliases={SFO:'San Francisco',CDG:'Paris',ORY:'Paris',HNL:'Honolulu',NRT:'Tokyo',IAD:'Washington',BWI:'Baltimore',EWR:'Newark',OGG:'Kahului',SJU:'San Juan',ICN:'Seoul',KIX:'Osaka'};
  const city = code => aliases[code]||ports.get(code)?.[1].split(/\s*\(|, /)[0]||code;
  const num = id => {const value=$(id).valueAsNumber;return $(id).validity.valid && Number.isFinite(value) ? value : NaN};
  const isManual = () => !active.url || active.manual;
  const changedCash = () => !quote || num('cash')!==quote.cash;
  const changedAward = () => isManual()||num('miles')!==active.miles||num('fees')!==active.fees;
  function valState(){return {cash:num('cash'),miles:num('miles'),fees:num('fees'),target:num('target'),ratio:num('ratio'),
    increment:num('increment'),minimum:num('minimum'),bonus:num('bonus'),transferFee:num('transfer-fee'),mode};}
  function announce(text) {clearTimeout(liveAnnouncement);liveAnnouncement=setTimeout(()=>{$('announce').textContent=text},380)}
  function toggleVisibility(id,on){$(id).hidden=!on}
  function setText(id,text){$(id).textContent=text}
  function chooseFlight(a,cash,manualCash) {
    active=a;quote=cash||null;
    $('cash').value=manualCash??quote?.cash??'';$('miles').value=a.miles??'';$('fees').value=Number.isFinite(a.fees)?a.fees.toFixed(2):'';
    setText('origin-code',a.from);setText('dest-code',a.to);setText('origin-name',city(a.from));setText('dest-name',city(a.to));
    setText('depart-label',dateText(a.date));setText('cabin-label',a.cabin);setText('program-name',a.program);
    if(hasGlobe)FareGlobe.choose(ports.get(a.from),ports.get(a.to));update();
  }
  function applyMode(next) {
    mode=next;const bank=mode==='bank';$('bank-mode').setAttribute('aria-pressed',String(bank));$('air-mode').setAttribute('aria-pressed',String(!bank));
    toggleVisibility('bonus-fields',bank);toggleVisibility('terms',bank);toggleVisibility('bank-compare',bank);
    setText('compare-heading',bank?'Bonus comparison':'Your point value');update();
  }
  function provenance() {
    const cash=num('cash'),m=num('miles'),fee=num('fees'),manualCash=changedCash(),manualAward=changedAward();
    const estimated=!!quote&&!manualCash&&quote.date!==active.date;
    setText('cash-note',!Number.isFinite(cash)?'Find cash fare':manualCash?'Your cash quote':estimated?'Google Flights estimate':'Google Flights · dated');
    setText('miles-note',isManual()?'Your award quote':m!==active.miles?'Edited points':active.source);
    setText('fees-note',isManual()?'Your fee quote':fee!==active.fees?'Edited charges':'Observed charges');
    const notes=[];
    if(quote?.note&&!manualCash)notes.push(quote.note);
    if(estimated)notes.push('Estimated using the '+dateText(quote.date)+' cash fare for the same airports and cabin.');
    if(!Number.isFinite(cash))notes.push('Open Price sources to check Google Flights, then enter a cash fare.');
    if(manualAward&&!isManual())notes.push('You edited the published award. The original price is in Price sources.');
    if(active.date<localToday())notes.push('This departure has passed. These prices are a historical example.');
    $('flight-note').hidden=!notes.length;setText('flight-note',notes.join(' '));return estimated;
  }
  function update() {
    const v=valState(),r=calculate(v),bank=mode==='bank',estimated=provenance();
    for(const id of ['cash','miles','fees','target',...(bank?['ratio','increment','minimum','bonus','transfer-fee']:[])]){
      const input=$(id);input.setAttribute('aria-invalid',String(!Number.isFinite(num(id))));
    }
    document.querySelectorAll('[data-bonus]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.bonus===v.bonus)));
    setText('result-tag',estimated?'Cash estimate':bank?(v.bonus>0?v.bonus+'% test bonus':'No bonus'):'Airline miles');
    setText('metric-label',bank?'per bank point':'per airline mile');
    setText('saved-title',estimated?'Estimated cash saved':'Cash saved after fees');
    $('out-cash').textContent=Number.isFinite(v.cash)?money(v.cash):'—';
    $('out-fees').textContent=Number.isFinite(v.fees)?money(v.fees):'—';
    $('fee-line').hidden=!bank||!(v.transferFee>0);setText('out-transfer',money(v.transferFee||0));
    if(!r){
      setText('primary-value','—');setText('verdict-text','Incomplete');$('verdict').className='verdict neutral';setText('saved','—');
      for(const id of ['without-value','with-value','before-points','after-points'])setText(id,'—');
      $('bar0').style.width='0%';$('bar1').style.width='0%';setText('summary','Enter valid prices, points and transfer terms to see the comparison.');
      $('result-hint').hidden=true;announce('Comparison incomplete. Check the highlighted inputs.');return;
    }
    $('primary-value').innerHTML=esc(r.cpp.toFixed(2))+'<span>¢</span>';
    $('verdict').className='verdict'+(r.verdict==='Pay cash'?' cash':r.verdict==='Even value'?' neutral':'');
    $('verdict').querySelector('use').setAttribute('href',r.verdict==='Use points'?'#i-check':r.verdict==='Pay cash'?'#i-ticket':'#i-info');
    setText('verdict-text',r.verdict);setText('saved',money(Math.abs(r.saved)));
    if(r.saved<0)setText('saved-title','Extra cash the award costs');
    setText('without-value',r.cpp0.toFixed(2)+'¢');setText('with-value',r.cpp.toFixed(2)+'¢');
    setText('before-points',pts(r.before)+' bank points');setText('after-points',pts(r.after)+' bank points');
    setText('with-label','With '+v.bonus+'% bonus');
    const max=Math.max(0.01,r.cpp,r.cpp0,v.target)*1.06;
    $('bar0').style.width=Math.min(100,Math.max(0,r.cpp0/max*100))+'%';$('bar1').style.width=Math.min(100,Math.max(0,r.cpp/max*100))+'%';
    const target=v.target.toFixed(2)+'¢ target';let message='';
    if(r.saved<0)message='The award costs '+money(-r.saved)+' more in cash before counting any points.';
    else if(r.saved===0)message='The fees use up the entire cash fare. Redeeming points saves $0.';
    else if(bank&&r.verdict0==='Pay cash'&&r.verdict==='Use points')message='Without the bonus, cash wins at your '+target+'. With '+v.bonus+'%, points win.';
    else if(bank&&r.changed)message='The '+v.bonus+'% bonus moves the redemption from '+r.cpp0.toFixed(2)+'¢ to '+r.cpp.toFixed(2)+'¢ against your '+target+'.';
    else if(bank&&v.bonus>0&&r.before===r.after)message='After transfer rounding, this bonus still takes '+pts(r.after)+' bank points. Your target is '+v.target.toFixed(2)+'¢.';
    else if(bank&&v.bonus>0)message='The bonus saves '+pts(r.before-r.after)+' bank points. Both scenarios '+(r.verdict==='Use points'?'beat':r.verdict==='Pay cash'?'fall below':'match')+' your '+target+'.';
    else message='This redemption '+(r.verdict==='Use points'?'beats':r.verdict==='Pay cash'?'falls below':'matches')+' your '+target+'. The break-even cash fare is '+money(r.breakeven)+'.';
    setText('summary',message);
    $('result-hint').hidden=!estimated;if(estimated)setText('result-hint','This decision uses a nearby-date fare. A price for your exact flight may change it.');
    announce((estimated?'Estimated. ':'')+r.verdict+'. '+r.cpp.toFixed(2)+' cents per '+(bank?'bank point. ':'airline mile. ')+money(r.saved)+' cash saved.');
  }
  function openDialog(id) {if(!$(id).open)$(id).showModal()}
  function library(pane='observed'){switchPane(pane);openDialog('library')}
  function switchPane(pane){const observed=pane==='observed';toggleVisibility('observed-pane',observed);toggleVisibility('own-pane',!observed);
    $('tab-observed').setAttribute('aria-pressed',String(observed));$('tab-own').setAttribute('aria-pressed',String(!observed));if(observed)renderList();}
  function rowFor(a,onPick) {
    const b=document.createElement('button');b.type='button';b.className='award-row';
    const route=a.from+' → '+a.to,meta=[dateText(a.date),a.cabin,a.date<localToday()?'Past departure':''].filter(Boolean).join(' · ');
    b.innerHTML='<span><strong>'+esc(route)+'</strong><small>'+esc(meta)+'</small><small>'+esc(a.program)+'</small></span><span><em>'+esc(pts(a.miles))+' pts</em><small>+ '+esc(money(a.fees))+'</small></span>';
    b.addEventListener('click',()=>onPick(a));return b;
  }
  function useObserved(a){
    chooseFlight(a,pickCash(quotes,a));$('library').close();$('calculator').scrollIntoView({block:'start'});
    if(!quote&&a.cabin==='Economy')fetchActiveCash(false);
  }
  function renderList(){
    const s=$('filter').value.toLowerCase().trim(),cabin=$('filter-cabin').value;
    const tokens=s.split(/[^\p{L}\p{N}]+/u).filter(Boolean),cutoff=localToday();
    const list=awards.filter(a=>(!cabin||cabin===a.cabin)&&tokens.every(t=>[a.from,a.to,city(a.from),city(a.to),a.program,a.date,dateText(a.date)].join(' ').toLowerCase().includes(t)));
    list.sort((a,b)=>Number(b.id===active.id)-Number(a.id===active.id)||Number(a.date<cutoff)-Number(b.date<cutoff)||a.date.localeCompare(b.date)||a.miles-b.miles);
    const target=$('awards-list');target.replaceChildren();setText('list-count',list.length+' published award'+(list.length===1?'':'s')+' · one way, per traveler');
    if(!list.length){const note=document.createElement('div');note.className='empty';note.textContent='No matching observations. Use Look up a flight to check a route or enter an award you found.';target.append(note);}
    else{const frag=document.createDocumentFragment();for(const a of list)frag.append(rowFor(a,useObserved));target.append(frag);}
  }
  function info(title,kicker,html){setText('info-title',title);setText('info-kicker',kicker);$('info-content').innerHTML=html;openDialog('info-modal')}
  function showSources(){
    const f=active,q=quote,manual=changedCash(),observed=!isManual(),edited=changedAward(),same=q?.date===f.date;
    let cashHtml=q?'<p><strong>'+esc(money(q.cash))+'</strong> · '+esc(q.airline)+
      (stopsText(q.stops)?' · '+esc(stopsText(q.stops)):'')+'</p><p>'+esc(same?'Same departure date':'Nearby-date estimate')+' · '+esc(dateText(q.date))+' · '+esc(q.cabin)+'.</p><p>Seen '+esc(observedText(q.observed))+' by '+esc(q.source)+'.</p>':'<p>No comparable published cash observation for these airports, cabin and travel date.</p>';
    if(q?.note)cashHtml+='<p>'+esc(q.note)+'</p>';
    if(manual&&Number.isFinite(num('cash')))cashHtml+='<p><strong>Your comparison uses your '+esc(money(num('cash')))+' cash quote.</strong></p>';
    let awardHtml=observed?'<p><strong>'+esc(pts(f.miles))+' pts + '+esc(money(f.fees))+'</strong> · '+esc(f.program)+(stopsText(f.stops)?' · '+esc(stopsText(f.stops)):'')+'.</p><p>Seen '+esc(observedText(f.observed))+' by '+esc(f.source)+'.</p>':'<p>You supplied the points price and mandatory charges for this award.</p>';
    if(observed&&edited)awardHtml+='<p>Your comparison uses the edited fields in Flight details.</p>';
    info('Price sources',f.from+' / '+f.to+' · '+dateText(f.date),
      '<div class="info-block"><h3>Cash fare</h3>'+cashHtml+'<div class="source-actions">'+(q?link('Published fare record',q.url):'')+link('Search this date on Google Flights',googleLink(f))+'</div><button type="button" class="inline-link compact-link" id="recheck-cash">Look up cash again</button><p class="fine" id="recheck-state" role="status"></p></div>'+
      '<div class="info-block"><h3>Award price</h3>'+awardHtml+'<div class="source-actions">'+(observed?link('Published award record',f.url):'')+link('Check award availability',awardLink(f))+'</div></div>'+
      '<h3>What the comparison includes</h3><p>Both sides price one traveler, one way, in USD. A cash alternative can have a different airline, stop count, baggage allowance or fare rules. Check the award seat and the cash checkout total before transferring.</p>');
    $('recheck-cash').addEventListener('click',()=>fetchActiveCash(true));
  }
  async function fetchActiveCash(visibleFeedback){
    const original=active,startValue=$('cash').value,hadOwn=changedCash()&&Number.isFinite(num('cash'));
    const status=$('recheck-state'),button=$('recheck-cash');
    if(visibleFeedback&&status){status.textContent='Checking the published route table…';button.disabled=true;}
    const fetched=original.cabin==='Economy'?await FareMarket.get(original.from,original.to):[];
    if(active!==original)return;
    const q=pickCash([...fetched,...quotes],original);if(fetched.length)mergeQuotes(fetched);
    const untouched=startValue===$('cash').value;quote=q;
    if(!hadOwn&&untouched&&q)$('cash').value=q.cash;
    update();
    if(visibleFeedback&&$('info-modal').open){
      showSources();
      setText('recheck-state',fetched.length?'Checked the published route table. The date beside the price is when the fare was observed.':
        original.cabin!=='Economy'?'This public cash table covers economy. Use the Google Flights link for this cabin.':
          'No additional route table was available. Open Google Flights for the current fare.');
    }
  }
  function mergeQuotes(rows){
    const key=q=>[q.from,q.to,q.date,q.observed,q.source,q.airline,q.cash].join('|');
    const old=new Set(quotes.map(key));for(const r of rows){if(!old.has(key(r))){quotes.push(r);old.add(key(r))}}
  }
  function showHow(){info('How it works','Fareform guide',
    '<h3>Start with a flight you would actually buy</h3><p>Choose an observed award or look up a route. Fareform first searches for a cash fare on the same date, between the same airports and in the same cabin. If the exact date is missing, it uses the closest published departure within seven days and labels the result as an estimate. You can enter the full cash checkout price yourself.</p>'+
    '<h3>Subtract the cash you still pay</h3><p>Cash saved equals the cash fare minus award taxes, carrier charges and any transfer fee you enter. For a $159 ticket with a $5.60 award fee, you save $153.40.</p>'+
    '<h3>Value the points you spend</h3><p>Divide cash saved by the points you spend and multiply by 100 to get cents per point. Airline miles you already own use the award price. Bank transfers use the points your bank actually requires, including transfer minimums and whole transfer increments. Surplus miles left over have no value in this comparison.</p>'+
    '<h3>Test the bonus</h3><p>A 25% bonus at a 1:1 rate turns 10,000 bank points into 12,500 airline miles. At $153.40 saved, that returns 1.53¢ per bank point. A bonus changes the points required. The airline’s award price and cash fees stay the same.</p>'+
    '<h3>Read the decision</h3><p>Use points when the return exceeds your personal target, or pay cash when it falls below. The default target is 1.50¢. Confirm your bank’s transfer terms, your eligibility and the flight’s availability. Optional extras and points earned on paid tickets are outside this calculation.</p>'+
    '<div class="source-actions">'+link('Google Flights','https://www.google.com/travel/flights')+link('Airport data · OurAirports','https://ourairports.com/data/')+link('Globe data · Natural Earth','https://www.naturalearthdata.com/')+'</div>');}
  function filterPorts(id){
    const input=$(id),list=$(id+'-ports'),raw=input.value.trim().toLowerCase();
    const examples=['SFO','HNL','JFK','LHR','CDG','LAX','NRT','SGN','EWR','LGA'];
    const base=raw?Array.from(ports.values()).filter(r=>[r[0],r[1],r[2],city(r[0])].some(s=>s?.toLowerCase().includes(raw))):examples.map(k=>ports.get(k)).filter(Boolean);
    base.sort((a,b)=>Number(b[0].toLowerCase().startsWith(raw))-Number(a[0].toLowerCase().startsWith(raw)));
    list.replaceChildren(...base.slice(0,16).map(r=>{const opt=document.createElement('option');opt.value=r[0];opt.label=city(r[0])+' · '+r[2];return opt;}));
  }
  function codeFrom(id){
    const raw=$(id).value.trim().toUpperCase();
    if(/^[A-Z]{3}$/.test(raw)&&(ports.has(raw)||!ports.size))return raw;
    const possible=Array.from(ports.values()).filter(r=>city(r[0]).toUpperCase()===raw||r[2].toUpperCase()===raw);
    return possible.length===1?possible[0][0]:null;
  }
  function resetLookup(){run++;customTrip=null;customCash=null;$('lookup-result').hidden=true;setText('lookup-status','');$('lookup-form').querySelector('.primary').disabled=false;}
  async function lookup(event) {
    event.preventDefault();const from=codeFrom('from'),to=codeFrom('to'),date=$('date').value,cabin=$('custom-cabin').value;
    if(!from||!to||from===to||!dateOK(date)){setText('lookup-status','Choose two different airport codes and a valid departure date.');return;}
    const token=++run;customTrip={from,to,date,cabin};customCash=null;const f=customTrip;
    $('from').value=from;$('to').value=to;setText('lookup-status','Looking up dated fares and award observations…');$('lookup-result').hidden=true;
    const go=$('lookup-form').querySelector('.primary');go.disabled=true;
    const fetched=cabin==='Economy'?await FareMarket.get(from,to):[];
    if(token!==run)return;go.disabled=false;mergeQuotes(fetched);customCash=pickCash(quotes,f);
    const match=awards.filter(a=>a.from===from&&a.to===to&&a.date===date&&a.cabin===cabin);
    $('lookup-result').hidden=false;setText('lookup-status','');
    $('lookup-info').innerHTML='<div class="lookup-block"><strong>'+esc(customCash?money(customCash.cash)+(customCash.date===date?' · same-date cash fare':' · estimated cash fare'):'No comparable cash fare found')+'</strong>'+
      '<p>'+esc(customCash?customCash.source+' · '+customCash.airline+' · departure '+dateText(customCash.date)+', observed '+dateText(customCash.observed)+'.':'Use the Google Flights link to price this exact date and cabin. Enter the cash total below.')+'</p></div>';
    $('lookup-links').innerHTML=link('Open Google Flights',googleLink(f))+link('Search awards for this date',awardLink(f))+(customCash?link('Cash fare source',customCash.url):'');
    const area=$('lookup-awards');area.replaceChildren();const heading=document.createElement('h3');heading.textContent=match.length?'Observed awards on this date':'No matching award in the library';area.append(heading);
    if(match.length)for(const a of match)area.append(rowFor(a,()=>{chooseFlight(a,customCash);$('library').close();$('calculator').scrollIntoView({block:'start'});}));
    else{const p=document.createElement('p');p.className='fine';p.textContent='Check the airline or the award search above, then enter the points and charges you find.';area.append(p);}
    $('own-amounts').reset();$('own-cash').value=customCash?.cash??'';
    $('lookup-info').scrollIntoView({block:'nearest'});announce(match.length+' matching award observations.');
  }
  function wire(){
    $('nav-calc').onclick=()=>{$('calculator').scrollIntoView({block:'start'})};$('nav-library').onclick=$('change').onclick=()=>library();
    $('sources').onclick=$('cash-note').onclick=$('miles-note').onclick=$('fees-note').onclick=showSources;
    $('how').onclick=showHow;$('bank-mode').onclick=()=>applyMode('bank');$('air-mode').onclick=()=>applyMode('air');
    $('tab-observed').onclick=()=>switchPane('observed');$('tab-own').onclick=()=>switchPane('own');$('filter').oninput=renderList;$('filter-cabin').onchange=renderList;
    for(const id of ['cash','miles','fees','target','bonus','ratio','increment','minimum','transfer-fee'])$(id).addEventListener('input',update);
    document.querySelectorAll('[data-bonus]').forEach(b=>b.onclick=()=>{$('bonus').value=b.dataset.bonus;update()});
    document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
    document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}}));
    for(const id of ['from','to']){$(id).addEventListener('focus',()=>filterPorts(id));$(id).addEventListener('input',()=>{filterPorts(id);resetLookup()});}
    for(const id of ['date','custom-cabin'])$(id).addEventListener('input',resetLookup);
    $('lookup-form').onsubmit=lookup;
    $('own-amounts').onsubmit=e=>{
      e.preventDefault();if(!customTrip||!$('own-amounts').reportValidity())return;
      const program=$('own-program').value.trim();if(!program){$('own-program').focus();return;}
      chooseFlight({...customTrip,id:'manual',manual:true,program,miles:num('own-miles'),fees:num('own-fees')},customCash,num('own-cash'));
      $('library').close();$('calculator').scrollIntoView({block:'start'});
    };
  }
  function setupScene(rings){
    FareGlobe.prepare($('globe'),rings);hasGlobe=true;FareGlobe.choose(ports.get(active.from),ports.get(active.to));
    $('orbit').onclick=()=>{orbit=!orbit;$('orbit-panel').hidden=!orbit;$('scene').hidden=orbit;$('orbit').setAttribute('aria-pressed',String(orbit));
      $('orbit').querySelector('span').textContent=orbit?'Aircraft view':'Orbit view';FareGlobe.show(orbit);if(orbit)$('globe').focus({preventScroll:true});};
    const hero=document.querySelector('.hero'),motion=matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover)');
    hero.addEventListener('pointermove',e=>{if(orbit||!motion.matches)return;const r=hero.getBoundingClientRect();hero.style.setProperty('--tx',((e.clientX-r.left)/r.width*3-1.5).toFixed(2)+'deg');hero.style.setProperty('--ty',((.5-(e.clientY-r.top)/r.height)*2).toFixed(2)+'deg')});
    hero.addEventListener('pointerleave',()=>{hero.style.removeProperty('--ty');hero.style.removeProperty('--tx')});
  }
  const loadFile=name=>Object.hasOwn(window.FareData||{},name)?Promise.resolve(window.FareData[name]):fetch('./data/'+name+'.json').then(r=>{if(!r.ok)throw Error('Data unavailable');return r.json()});
  async function init(){
    wire();chooseFlight(active,quote);
    const [a,c,p,land]=await Promise.allSettled(['awards','cash','airports','coasts'].map(loadFile));
    if(a.status==='fulfilled'&&a.value.length)awards=a.value;if(c.status==='fulfilled'&&c.value.length)quotes=c.value;
    if(p.status==='fulfilled')ports=new Map(p.value.map(r=>[r[0],r]));
    setupScene(land.status==='fulfilled'?land.value:[]);
    const first=awards.find(r=>r.id==='sfo-hnl-atmos'&&r.date>=localToday())||awards.find(r=>r.date>=localToday()&&pickCash(quotes,r))||awards[0];
    if(active===defaultAward&&$('cash').value==='159'&&$('miles').value==='12500'&&num('fees')===5.6)chooseFlight(first,pickCash(quotes,first));else{setText('origin-name',city(active.from));setText('dest-name',city(active.to));}
    if($('library').open)renderList();filterPorts('from');filterPorts('to');
  }
  init();
})();
