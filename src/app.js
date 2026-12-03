/* Browser controller. All trade and probability rules live in engine.js. */
'use strict';
const E=MarketEngine, $=id=>document.getElementById(id);
let session=null, timerId=null, activeSeed=0;
const money=x=>`${x<0?'−':x>0?'+':''}${Math.abs(x).toFixed(2)}`;
const num=x=>Number(x).toFixed(2);
const cls=x=>x>0?'positive':x<0?'negative':'';
const mode=()=>document.querySelector('input[name="mode"]:checked').value;
const help={easy:'Wider, less accurate quotes and more noise-driven bot orders. Good for learning the mechanics.',medium:'More selective traders and moderately tight quotes. Find the edge before committing.',hard:'Tight, more accurate quotes and larger, selective bot orders. Avoid adverse selection.'};
const tips={cards:'For a standard deck, the average rank is 8. Subtract the values of revealed cards from the deck total before estimating the hidden cards. Do not pay the spread without an edge.',maker:'Your bid is the price you pay and your ask is the price you receive. Too wide and nobody trades; too aggressive and informed traders may pick off your quote.',dice:'A contract paying 100 on an event is worth 100 × its conditional probability. Recalculate when a die is revealed. Your position carries forward until the third decision settles.'};
function show(id){['lobby','game','finish'].forEach(s=>$(s).hidden=s!==id);window.scrollTo(0,0);}
function updateLobby(){const dice=mode()==='dice';$('cards-setting').hidden=dice;$('events-setting').hidden=dice;$('difficulty-help').textContent=help[$('difficulty').value];}
function start(fresh=false){
  stopTimer();$('lobby-error').textContent='';
  const raw=$('seed').value;
  if(!fresh&&raw!==''&&(!Number.isInteger(Number(raw))||Number(raw)<0||Number(raw)>4294967295)){$('lobby-error').textContent='Seed must be an integer from 0 to 4294967295.';return;}
  if(fresh)$('seed').value='';
  activeSeed=!fresh&&raw!==''?Number(raw):Math.floor(Math.random()*4294967296);
  const settings={mode:mode(),difficulty:$('difficulty').value,rounds:Number($('rounds').value),cards:Number($('cards').value),events:$('events').checked,seconds:Number($('timer').value)};
  session=new E.Session(settings,E.seededRandom(activeSeed));
  $('game-title').textContent=E.MODES[settings.mode];$('game-kicker').textContent='LIVE MARKET / '+settings.difficulty.toUpperCase();
  $('game-meta').textContent=`${settings.rounds} rounds · ${settings.seconds?settings.seconds+'s per decision':'Untimed'} · Seed ${activeSeed}`;
  $('tip').textContent=tips[settings.mode];$('qty').value='1';show('game');openDecision();
}
function stopTimer(){if(timerId!==null){clearInterval(timerId);timerId=null;}$('clock').hidden=true;}
function startTimer(){stopTimer();const seconds=session.settings.seconds;if(!seconds)return;
  $('clock').hidden=false;const deadline=performance.now()+seconds*1000;
  const tick=()=>{const left=Math.max(0,deadline-performance.now());$('time-left').textContent=Math.ceil(left/1000)+'s';$('timer-bar').style.width=left/(seconds*1000)*100+'%';if(left<=0){stopTimer();act('skip');}};
  tick();timerId=setInterval(tick,100);
}
function openDecision(){ $('error').textContent='';$('my-bid').value='';$('my-ask').value='';$('my-bid').max=session.round.cap-1;$('my-ask').max=session.round.cap;render();startTimer(); }
function tradeText(f){return `${f.taker} ${f.side==='buy'?'bought':'sold'} ${f.qty} @ ${f.price} ${f.side==='buy'?'from':'to'} ${f.maker}`;}
function standingHTML(){return session.standings().map((p,i)=>`<div class="standing ${p===session.players[0]?'me':''}"><span class="rank">${String(i+1).padStart(2,'0')}</span><span>${p.name}<small>${p.trades} fills · ${p.wins} profitable rounds${p.position?' · pos '+p.position:''}</small></span><b class="${cls(p.pnl)}">${money(p.pnl)}</b></div>`).join('');}
function tokenHTML(round,visible){return round.values.map((v,i)=>{if(i>=visible.length)return `<div class="token covered ${round.type==='dice'?'die':''}" aria-label="Hidden ${round.type==='dice'?'die':'card'}">?</div>`;if(round.type==='dice')return `<div class="token die" aria-label="Die ${v}">${'⚀⚁⚂⚃⚄⚅'[v-1]}</div>`;const face={11:'J',12:'Q',13:'K',14:'A'}[v.rank]||v.rank;return `<div class="token ${['♥','♦'].includes(v.suit)?'red':''}" aria-label="${face} ${v.suit}"><small>${v.suit}</small>${face}</div>`;}).join('');}
function render(){const s=session,r=s.round,p=s.players[0],decision=s.phase==='decision',mine=s.makerIndex===0,settled=s.phase==='settled';
  $('round-stage').textContent=`${s.roundNo}/${s.settings.rounds}${r.stages>1?' · '+(s.stage+1)+'/3':''}`;
  $('cash').textContent=num(p.cash);$('position').textContent=p.position>0?'+'+p.position:String(p.position);$('pnl').textContent=money(p.pnl);$('pnl').className=cls(p.pnl);
  $('contract-title').textContent=r.type==='dice'?'Binary dice payoff':'Sum of card payoffs';$('contract-rule').textContent=r.description+(r.type==='cards'?' Draws are without replacement.':'');
  const v=settled?r.values:E.visible(r,s.stage);$('tokens').innerHTML=tokenHTML(r,v);$('information').textContent=`${v.length} of ${r.n} revealed · Quote bounds 0–${r.cap} · Position limit ±${E.LIMIT}`;
  $('phase').textContent=decision?'DECISION OPEN':settled?'SETTLED':'STAGE REVIEW';
  $('quote-section').hidden=mine&&decision;
  $('quote-source').textContent=s.makerIndex===-1?'EXTERNAL DEALER':mine?'YOUR MARKET':s.players[s.makerIndex].name.toUpperCase()+' / MARKET MAKER';
  $('bid').textContent=s.quote?s.quote.bid:'–';$('ask').textContent=s.quote?s.quote.ask:'–';$('spread').textContent=s.quote?'Spread '+(s.quote.ask-s.quote.bid):'No quote';
  $('taking-controls').hidden=!decision||mine;$('maker-controls').hidden=!decision||!mine;$('pass').hidden=!decision;
  const qty=Number($('qty').value);$('buy').disabled=!decision||qty>E.capacity(p,'buy');$('sell').disabled=!decision||qty>E.capacity(p,'sell');
  $('review').hidden=decision;
  if(!decision){const last=s.last, fills=last.fills.filter(f=>f.taker==='You'||f.maker==='You');
    $('review-tag').textContent=settled?'ROUND '+s.roundNo+' / SETTLEMENT':'STAGE '+last.stage+' / REVIEW';
    $('review-title').textContent=settled?`Round P&L: ${money(last.deltas[0])}`: 'Decision recorded';
    let note='';if(last.quote){note=`At your decision, the conditional fair value was ${num(last.fair)}. `;if(!mine){const buy=last.fair-last.quote.ask,sell=last.quote.bid-last.fair;note+=`Buy edge: ${money(buy)} per unit; sell edge: ${money(sell)} per unit.`;}else note+=`Your bid was ${last.quote.bid}, and your ask was ${last.quote.ask}.`;}
    else note=`No quote posted. Conditional fair value was ${num(last.fair)}.`;
    $('review-text').textContent=note+(settled?`\nFinal payoff: ${last.terminal}. All positions settled.`:`\nYour position is ${last.position}. One more die will be revealed; inventory carries forward.`);
    $('review-fills').textContent=fills.length?fills.map(tradeText).join('\n'):'No personal fills.';
    $('next').textContent=settled?(s.roundNo===s.settings.rounds?'View final leaderboard →':'Next round →'):'Reveal next die →';
  }
  $('standings').innerHTML=standingHTML();$('stats').innerHTML=[['Your fills',p.trades],['Profitable rounds',p.wins],['Passes',s.skips],['Avg. signed edge / unit',s.units?money(s.edge/s.units):'—']].map(([k,v])=>`<div><span class="muted">${k}</span><b>${v}</b></div>`).join('');
  $('tape').innerHTML=s.history.length?s.history.slice(-25).reverse().map(h=>`<div class="tape-entry"><small>ROUND ${h.round} / STAGE ${h.stage}</small>${h.fills.length?h.fills.map(tradeText).join('<br>'):'No fills'}${h.terminal!==undefined?`<br><span class="${cls(h.deltas[0])}">Settlement ${h.terminal} · You ${money(h.deltas[0])}</span>`:''}</div>`).join(''):'<p class="muted fine">Trades will appear here.</p>';
}
function act(action){if(!session||session.phase!=='decision'||$('game').hidden)return;try{const quote=action==='quote'?{bid:Number($('my-bid').value),ask:Number($('my-ask').value)}:null;
  if(action==='quote'&&($('my-bid').value===''||$('my-ask').value===''))throw new Error('Enter both prices.');
  session.action(action,Number($('qty').value),quote);stopTimer();$('error').textContent='';render();
}catch(e){$('error').textContent=e.message;}}
function finish(){stopTimer();const p=session.players[0],rank=session.standings().indexOf(p)+1;
  $('finish-title').textContent=rank===1?'You topped the leaderboard.':`You finished #${rank} of 4.`;
  $('finish-summary').textContent=`${E.MODES[session.settings.mode]} · ${session.settings.difficulty} · ${session.settings.rounds} rounds · Replay seed ${activeSeed}`;
  $('finish-metrics').innerHTML=[['Final P&L',money(p.pnl)],['Fills',p.trades],['Profitable rounds',p.wins],['Passes',session.skips]].map(([k,v])=>`<div><span>${k}</span><strong>${v}</strong></div>`).join('');$('final-standings').innerHTML=standingHTML();show('finish');}
function advance(){if(!session||!['review','settled'].includes(session.phase))return;session.advance();if(session.phase==='finished')finish();else openDecision();}
function lobby(){stopTimer();session=null;show('lobby');}
function download(){if(!session)return;const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"';const rows=[['seed','mode','difficulty','round','stage','action','bid','ask','fair','fills','position_before_settlement','terminal','your_round_pnl']];for(const h of session.history)rows.push([activeSeed,session.settings.mode,session.settings.difficulty,h.round,h.stage,h.action,h.quote?.bid,h.quote?.ask,h.fair,h.fills.map(tradeText).join('; '),h.position,h.terminal,h.deltas?.[0]]);const blob=new Blob([rows.map(r=>r.map(cell).join(',')).join('\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`probability-market-${activeSeed}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('start').onclick=()=>start();$('again').onclick=()=>start(true);$('settings').onclick=lobby;$('exit').onclick=lobby;$('next').onclick=advance;$('download').onclick=download;
$('buy').onclick=()=>act('buy');$('sell').onclick=()=>act('sell');$('pass').onclick=()=>act('skip');$('qty').onchange=render;
$('maker-controls').onsubmit=e=>{e.preventDefault();act('quote');};$('difficulty').onchange=updateLobby;document.querySelectorAll('input[name="mode"]').forEach(x=>x.onchange=updateLobby);
document.addEventListener('keydown',e=>{if(!session||$('game').hidden||e.repeat||e.ctrlKey||e.altKey||e.metaKey||['INPUT','SELECT','TEXTAREA','BUTTON'].includes(e.target.tagName))return;const key=e.key.toLowerCase();if(session.phase==='decision'){if(key==='p')act('skip');else if(session.makerIndex!==0){if(key==='b'&&!$('buy').disabled)act('buy');if(key==='s'&&!$('sell').disabled)act('sell');}}});updateLobby();
