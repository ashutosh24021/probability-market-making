/* Pure simulation logic. No DOM, external dependencies or network calls. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MarketEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const LIMIT = 10, MAX_ORDER = 3, START = 500;
  const SUITS = ['♠', '♥', '♦', '♣'];
  const MODES = {
    cards: 'Card market taking', maker: 'Rotating market making', dice: 'Dice event contracts'
  };
  const LEVELS = {
    easy:   { noise: .16, spread: .055, drift: .15, threshold: .006, liquidity: .40, size: 1 },
    medium: { noise: .075, spread: .04, drift: .085, threshold: .012, liquidity: .22, size: 2 },
    hard:   { noise: .018, spread: .025, drift: .04, threshold: .014, liquidity: .10, size: 3 }
  };
  const BOT_NAMES = ['Atlas', 'Delta', 'Sigma'];
  const sum = xs => xs.reduce((a,b) => a+b, 0);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi,x));
  function seededRandom(seed) {
    let a = Number(seed) >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const int = (rng, lo, hi) => lo + Math.floor(rng()*(hi-lo+1));
  const pick = (rng, xs) => xs[int(rng,0,xs.length-1)];
  function normal(rng) {
    return Math.sqrt(-2*Math.log(1-rng()))*Math.cos(2*Math.PI*rng());
  }
  function shuffle(xs, rng) {
    const a = xs.slice();
    for (let i=a.length-1;i>0;i--) { const j=int(rng,0,i); [a[i],a[j]]=[a[j],a[i]]; }
    return a;
  }
  function deck() { return SUITS.flatMap(suit => Array.from({length:13},(_,i)=>({rank:i+2,suit,id:`${suit}${i+2}`}))); }
  const RULES = {
    normal: { text:'Standard deck. J = 11, Q = 12, K = 13, A = 14.', value:c=>c.rank, eligible:()=>true },
    red: { text:'Red cards only. All draws come from hearts and diamonds.', value:c=>c.rank, eligible:c=>['♥','♦'].includes(c.suit) },
    high: { text:'High-card deck. All cards have rank 8 or higher.', value:c=>c.rank, eligible:c=>c.rank>=8 },
    bonus: { text:'Face-card bonus. J, Q and K each pay 5 extra.', value:c=>c.rank+([11,12,13].includes(c.rank)?5:0), eligible:()=>true },
    reverse: { text:'Reverse payoff. Each card pays 16 minus its rank.', value:c=>16-c.rank, eligible:()=>true },
    even: { text:'Even ranks only. All draws come from even-ranked cards.', value:c=>c.rank, eligible:c=>c.rank%2===0 }
  };
  function cardFair(pool, visible, n, value) {
    const ids = new Set(visible.map(c=>c.id));
    const left = pool.filter(c=>!ids.has(c.id));
    const hidden = n-visible.length;
    if (hidden<0 || hidden>left.length) throw new Error('Invalid card count');
    return sum(visible.map(value))+(hidden ? hidden*sum(left.map(value))/left.length : 0);
  }
  function diceProbability(visible, n, target) {
    const hidden=n-visible.length;
    if (!Number.isInteger(hidden)||hidden<0) throw new Error('Invalid dice count');
    let ways=[1];
    for(let i=0;i<hidden;i++) {
      const next=Array(ways.length+6).fill(0);
      ways.forEach((count,s)=>{ for(let d=1;d<=6;d++) next[s+d]+=count; }); ways=next;
    }
    const need=target-sum(visible);
    return sum(ways.filter((_,s)=>s>=need))/6**hidden;
  }
  function buildRound(settings,rng) {
    if(settings.mode==='dice') {
      const values=Array.from({length:3},()=>int(rng,1,6)), target=int(rng,8,14);
      return { type:'dice', values, target, n:3, stages:3, cap:100, terminal:sum(values)>=target?100:0,
        description:`Pays 100 if the sum of three fair six-sided dice is at least ${target}; otherwise pays 0.` };
    }
    const rule=settings.events && rng()<.6 ? pick(rng,Object.keys(RULES).filter(x=>x!=='normal')):'normal';
    const r=RULES[rule], pool=deck().filter(r.eligible), n=settings.cards;
    const values=shuffle(pool,rng).slice(0,n);
    const shown=int(rng,1,n-1);
    return {type:'cards', rule, pool, values, n, shown, stages:1, cap:n*18, terminal:sum(values.map(r.value)), description:r.text};
  }
  function visible(round, stage) { return round.values.slice(0,round.type==='dice'?stage:round.shown); }
  function fairValue(round,stage) {
    const v=visible(round,stage);
    return round.type==='dice' ? 100*diceProbability(v,round.n,round.target) : cardFair(round.pool,v,round.n,RULES[round.rule].value);
  }
  function randomQuote(fair, cap, difficulty, rng, inventory=0) {
    const p=LEVELS[difficulty];
    // Random quote centers, widths and occasional dislocations; no terminal-value access.
    const shock=rng()<.20 ? normal(rng)*cap*p.drift*1.9 : 0;
    const center=fair+normal(rng)*cap*p.drift+shock-inventory*cap*.006;
    const width=Math.max(1,cap*p.spread*(.55+rng()*1.05));
    const bid=clamp(Math.round(center-width),0,cap-1);
    const ask=clamp(Math.round(center+width),bid+1,cap);
    return {bid,ask};
  }
  function participant(name) { return {name, cash:START, position:0, pnl:0, trades:0, wins:0, roundCash:START}; }
  function capacity(p,side) { return side==='buy'?LIMIT-p.position:LIMIT+p.position; }
  function execute(taker,maker,side,qty,quote) {
    if (!['buy','sell'].includes(side)||!Number.isInteger(qty)||qty<1||qty>MAX_ORDER) throw new Error('Invalid order');
    if (qty>capacity(taker,side)|| (maker && qty>capacity(maker,side==='buy'?'sell':'buy'))) throw new Error('Position limit exceeded');
    const price=side==='buy'?quote.ask:quote.bid, signed=side==='buy'?qty:-qty;
    taker.position+=signed; taker.cash-=signed*price; taker.trades++;
    if(maker){maker.position-=signed;maker.cash+=signed*price;maker.trades++;}
    return {taker:taker.name,maker:maker?maker.name:'External dealer',side,qty,price};
  }
  function settle(p,terminal) {
    p.cash+=p.position*terminal; p.position=0;
    const delta=p.cash-p.roundCash; p.pnl=p.cash-START;
    if(delta>0)p.wins++;
    p.roundCash=p.cash; return delta;
  }
  function botOrder(bot, quote, fair, cap, difficulty, rng) {
    const p=LEVELS[difficulty];
    const estimate=clamp(fair+normal(rng)*cap*p.noise,0,cap);
    const buy=estimate-quote.ask, sell=quote.bid-estimate;
    let side=buy>sell?'buy':'sell', edge=Math.max(buy,sell);
    if(edge<cap*p.threshold) {
      // Uninformed flow is deliberately independent of the settlement outcome.
      if(rng()>=p.liquidity || quote.ask-quote.bid>cap*.16) return null;
      side=rng()<.5?'buy':'sell'; edge=0;
    }
    const qty=Math.min(capacity(bot,side),p.size,Math.max(1,Math.ceil(edge/Math.max(1,cap*.035))));
    return qty>0?{side,qty}:null;
  }
  class Session {
    constructor(settings, rng=Math.random) {
      if(!MODES[settings.mode]||!LEVELS[settings.difficulty])throw new Error('Invalid settings');
      if(!Number.isInteger(settings.rounds)||settings.rounds<1||settings.rounds>100)throw new Error('Invalid rounds');
      if(!Number.isInteger(settings.cards)||settings.cards<3||settings.cards>6)throw new Error('Invalid cards');
      this.settings={...settings}; this.rng=rng; this.players=[participant('You'),...BOT_NAMES.map(participant)];
      this.roundNo=0; this.history=[]; this.skips=0; this.edge=0; this.units=0; this.phase='idle'; this.nextRound();
    }
    nextRound() {
      if(!['idle','settled'].includes(this.phase)) throw new Error('Round still active');
      if(this.roundNo>=this.settings.rounds){this.phase='finished';return;}
      this.roundNo++; this.round=buildRound(this.settings,this.rng); this.stage=0; this.roundFills=[]; this.last=null;
      this.makerIndex=this.settings.mode==='maker'?(this.roundNo-1)%this.players.length:-1;
      this.openStage();
    }
    openStage() {
      this.fair=fairValue(this.round,this.stage);
      this.quote=this.makerIndex===0?null:randomQuote(this.fair,this.round.cap,this.settings.difficulty,this.rng,0);
      this.phase='decision';
    }
    action(action, qty=1, quote=null) {
      if(this.phase!=='decision')throw new Error('No active decision');
      const me=this.players[0], maker=this.makerIndex<0?null:this.players[this.makerIndex];
      if(this.makerIndex===0) {
        if(!['quote','skip'].includes(action))throw new Error('Post a quote or pass');
        if(action==='quote') {
          if(!quote||!Number.isInteger(quote.bid)||!Number.isInteger(quote.ask)||quote.bid<0||quote.ask>this.round.cap||quote.bid>=quote.ask)throw new Error(`Quote must satisfy 0 ≤ bid < ask ≤ ${this.round.cap}`);
          this.quote={...quote};
        }
      } else {
        if(!['buy','sell','skip'].includes(action))throw new Error('Buy, sell or pass');
        if(action!=='skip'&&(!Number.isInteger(qty)||qty<1||qty>MAX_ORDER||qty>capacity(me,action)))throw new Error('Invalid size or position limit exceeded');
      }
      const fills=[];
      const trade=(p,side,q)=>{
        if(maker)q=Math.min(q,capacity(maker,side==='buy'?'sell':'buy'));
        if(q<=0)return;
        const f=execute(p,maker,side,q,this.quote); fills.push(f); this.roundFills.push(f);
        if(p===me||maker===me){const e=side==='buy'?this.fair-f.price:f.price-this.fair;this.edge+=(p===me?e:-e)*q;this.units+=q;}
      };
      if(action==='skip')this.skips++;
      if(this.quote) {
        if(this.makerIndex!==0 && action!=='skip')trade(me,action,qty);
        for(const bot of shuffle(this.players.slice(1).filter(p=>p!==maker),this.rng)) {
          const order=botOrder(bot,this.quote,this.fair,this.round.cap,this.settings.difficulty,this.rng);
          if(order)trade(bot,order.side,order.qty);
        }
      }
      this.last={round:this.roundNo,stage:this.stage+1,quote:this.quote?{...this.quote}:null,action,fair:this.fair,fills,position:me.position};
      if(this.stage+1>=this.round.stages) {
        this.last.terminal=this.round.terminal;
        this.last.deltas=this.players.map(p=>settle(p,this.round.terminal));
        this.phase='settled';
      } else this.phase='review';
      this.history.push(this.last); return this.last;
    }
    advance() {
      if(this.phase==='review'){this.stage++;this.openStage();}
      else if(this.phase==='settled')this.nextRound();
      else throw new Error('Nothing to advance');
    }
    standings() { return this.players.slice().sort((a,b)=>b.pnl-a.pnl); }
  }
  return {LIMIT,MAX_ORDER,START,MODES,LEVELS,RULES,seededRandom,shuffle,deck,cardFair,diceProbability,buildRound,visible,fairValue,randomQuote,participant,execute,settle,botOrder,capacity,Session};
});
