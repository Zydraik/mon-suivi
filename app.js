'use strict';
(()=>{
/* ================= utilitaires ================= */
const $=s=>document.querySelector(s);
const F=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'});
const eur=n=>F.format(Math.round((n||0)*100)/100);
const pct=n=>isFinite(n)?Math.round(n*100)+' %':'–';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse=s=>{const [a,b,c]=String(s).split('-').map(Number);return new Date(a,(b||1)-1,c||1)};
const today=()=>ymd(new Date());
const frDate=s=>parse(s).toLocaleDateString('fr-FR');
const MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const ABR=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const JOURS=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
const mName=(y,m)=>MOIS[m]+' '+y;
const cap1=s=>s.charAt(0).toUpperCase()+s.slice(1);
const mRange=(y,m)=>[`${y}-${pad(m+1)}-01`,`${y}-${pad(m+1)}-${pad(new Date(y,m+1,0).getDate())}`];
const shift=(y,m,k)=>{const d=new Date(y,m+k,1);return [d.getFullYear(),d.getMonth()]};
const num=v=>{const n=parseFloat(String(v??'').replace(/[\s\u202f€]/g,'').replace(',','.'));return isFinite(n)?n:0};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const fmtIn=n=>n===''||n==null?'':String(Math.round(n*100)/100).replace('.',',');
const SAVE_TYPES=['epargne','placement'];
const TYPE_LABEL={courant:'Compte courant',epargne:'Épargne',placement:'Placement'};
const PRO_REV='Remboursement frais pro';
const THEMES=[['mint','Mint','#0a9c78','#1fc79b'],['rouge','Rouge & noir','#d0172b','#17171a'],['violet','Violet','#7c3aed','#b16cff'],['bleu','Bleu','#1d6fd8','#3fa0ff'],['orange','Orange','#e8590c','#ff922b']];
const DEFAULT_CATS=['Logement & charges','Factures & abonnements','Courses','Carburant','Transports','Sorties & restos','Shopping & vêtements','Santé & beauté','Loisirs & vacances','Cadeaux','Divers'];
const DEFAULT_REV=['Salaire','CAF / aides','Prime','Autre'];

/* ================= stockage ================= */
const KEY='mon-suivi:v1';
let S=null;
function load(){try{S=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){S=null}if(S)normalize()}
function normalize(){
  S.v=1;S.profile=Object.assign({name:'',theme:'mint',mode:'auto',pro:false,lastBackup:''},S.profile||{});
  S.accounts=S.accounts||[];S.categories=S.categories||[];S.revCats=S.revCats||DEFAULT_REV.slice();
  S.recurring=S.recurring||[];S.goals=S.goals||[];S.tx=S.tx||[];S.plan=Object.assign({income:0,rate:3,target:''},S.plan||{});
  if(S.profile.pro&&!S.revCats.includes(PRO_REV))S.revCats.push(PRO_REV);
}
function save(msg){
  try{localStorage.setItem(KEY,JSON.stringify(S));if(msg)toast(msg)}
  catch(e){toast('Mémoire pleine : fais une sauvegarde')}
}
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});

/* ================= thème ================= */
const mq=matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){
  const p=S?S.profile:{theme:'mint',mode:'auto'};
  const dark=p.mode==='dark'||(p.mode==='auto'&&mq.matches);
  document.documentElement.dataset.theme=p.theme||'mint';
  document.documentElement.dataset.mode=dark?'dark':'light';
  const t=THEMES.find(x=>x[0]===p.theme)||THEMES[0];
  document.querySelector('meta[name=theme-color]').setAttribute('content',p.theme==='rouge'&&dark?'#121214':t[2]);
}
mq.addEventListener&&mq.addEventListener('change',applyTheme);

/* ================= calculs ================= */
const acct=id=>S.accounts.find(a=>a.id===id);
const acctName=id=>(acct(id)||{name:'?'}).name;
const isSave=id=>SAVE_TYPES.includes((acct(id)||{}).type);
function occ(from,to,raw){
  const out=[];if(from>to)return out;
  if(!raw&&S.startDate&&from<S.startDate)from=S.startDate;
  if(from>to)return out;
  const end=parse(to);
  for(const r of S.recurring){
    if(!r.active)continue;
    const s=parse(r.start&&r.start>from?r.start:from);
    const mk=date=>({id:'r:'+r.id+':'+date,auto:true,rid:r.id,kind:r.kind,date,amount:+r.amount||0,label:r.label,cat:r.cat,acct:r.acct,from:r.from,to:r.to,pro:false});
    if(r.freq==='weekly'){
      const d=new Date(s);while(d.getDay()!==(+r.weekday||0))d.setDate(d.getDate()+1);
      for(;d<=end;d.setDate(d.getDate()+7))out.push(mk(ymd(d)));
    }else{
      let y=s.getFullYear(),m=s.getMonth();
      for(let i=0;i<600;i++){
        const dt=new Date(y,m,Math.min(+r.day||1,new Date(y,m+1,0).getDate()));
        if(dt>end)break;
        if(dt>=s)out.push(mk(ymd(dt)));
        m++;if(m>11){m=0;y++}
      }
    }
  }
  return out;
}
const all=(a,b)=>S.tx.filter(x=>x.date>=a&&x.date<=b).concat(occ(a,b));
function balances(){
  const t=today();
  return S.accounts.map(a=>{
    const strict=a.value!=null&&a.value!==''&&!!a.valueDate;
    let b=strict?+a.value:+a.start||0;const from=strict?a.valueDate:S.startDate;
    for(const x of all(from,t)){
      if(strict&&x.date<=from)continue;
      if(x.kind==='dep'&&x.acct===a.id)b-=x.amount;
      else if(x.kind==='rev'&&x.acct===a.id)b+=x.amount;
      else if(x.kind==='vir'){if(x.from===a.id)b-=x.amount;if(x.to===a.id)b+=x.amount}
    }
    return {...a,bal:b};
  });
}
function stats(y,m){
  const [a,b]=mRange(y,m),t=today();
  const L=all(a,b).filter(x=>!x.auto||x.date<=t);
  let rev=0,dep=0,epa=0;const byCat={};
  for(const x of L){
    if(x.kind==='rev'&&x.cat!==PRO_REV)rev+=x.amount;
    if(x.kind==='dep'&&!x.pro){dep+=x.amount;byCat[x.cat||'Divers']=(byCat[x.cat||'Divers']||0)+x.amount}
    if(x.kind==='vir'&&isSave(x.to)&&!isSave(x.from))epa+=x.amount;
  }
  return {rev,dep,epa,taux:rev?(rev-dep)/rev:NaN,byCat,L};
}
const proDue=()=>S.tx.filter(x=>x.kind==='dep'&&x.pro&&!x.refunded).reduce((s,x)=>s+x.amount,0);
const recByCat=()=>{const o={};for(const r of S.recurring)if(r.active&&r.kind==='dep'){o[r.cat]=(o[r.cat]||0)+perMonth(r)}return o};
const budgetOf=(c,rb)=>+c.budget||(rb||recByCat())[c.name]||0;
const perMonth=r=>(+r.amount||0)*(r.freq==='weekly'?52/12:1);
function goalSaved(g,bals){
  if(g.acct){const a=(bals||balances()).find(x=>x.id===g.acct);return a?a.bal:0}
  return (g.contribs||[]).reduce((s,c)=>s+(+c.amount||0),0);
}
function monthsLeft(date){
  if(!date)return 0;const n=new Date(),d=parse(date);
  return Math.max(0,(d.getFullYear()-n.getFullYear())*12+d.getMonth()-n.getMonth());
}

/* ================= état ================= */
let tab='home',filt='all',wizStep=0,wiz=null;
let [cy,cm]=[new Date().getFullYear(),new Date().getMonth()];

/* ================= rendu ================= */
const kpi=(label,val,c,hint='')=>`<div class="kpi" style="--c:${c}"><small>${label}</small><div class="num ${typeof val==='number'&&val<0?'neg':''}">${typeof val==='number'?eur(val):val}</div>${hint?`<div class="hint">${hint}</div>`:''}</div>`;
const ICONS={home:'<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',journal:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',comptes:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',bilan:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',plan:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',reglages:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'};
const TABS=[['home','Accueil'],['journal','Journal'],['comptes','Comptes'],['bilan','Bilan'],['plan','Objectifs'],['reglages','Réglages']];
$('.tabs').innerHTML=TABS.map(([k,l])=>`<button data-tab="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>${l}</button>`).join('');

function txRow(x){
  const sign=x.kind==='dep'?-1:x.kind==='rev'?1:0;
  const what=x.kind==='vir'?`${esc(acctName(x.from))} → ${esc(acctName(x.to))}`:`${esc(x.cat||'')} · ${esc(acctName(x.acct))}`;
  const d=parse(x.date);
  return `<button class="tx" ${x.auto?`data-rec="${esc(x.rid)}"`:`data-tx="${esc(x.id)}"`}>
    <div><strong>${esc(x.label||x.cat||'Opération')}</strong>${x.auto?'<span class="tag">auto</span>':''}${x.pro?`<span class="tag p">${x.refunded?'pro remboursé':'pro à rembourser'}</span>`:''}</div>
    <div class="amt ${sign<0?'neg':''}">${sign<0?'−':sign>0?'+':''}${eur(x.amount)}</div>
    <div class="sub">${d.getDate()} ${ABR[d.getMonth()]} · ${what}</div></button>`;
}

function budgetPanel(s){
  const [ma,mb]=mRange(cy,cm),tt=today();
  const prev={},before={};
  for(const x of occ(ma,mb))if(x.kind==='dep'&&x.date>tt)prev[x.cat||'Divers']=(prev[x.cat||'Divers']||0)+x.amount;
  if(S.startDate&&S.startDate>ma){const e=ymd(new Date(parse(S.startDate).getTime()-864e5));for(const x of occ(ma,e<mb?e:mb,true))if(x.kind==='dep')before[x.cat||'Divers']=(before[x.cat||'Divers']||0)+x.amount}
  let bTot=0,sTot=0;const rb=recByCat();
  const rows=S.categories.filter(c=>budgetOf(c,rb)||s.byCat[c.name]||before[c.name]).map(c=>{
    const sp=(s.byCat[c.name]||0)+(before[c.name]||0),bu=budgetOf(c,rb),pv=prev[c.name]||0;if(bu){bTot+=bu;sTot+=sp}
    const left=bu-sp,wl=bu?Math.max(0,Math.min(100,(left-pv)/bu*100)):0,wp=bu?Math.max(0,Math.min(100-wl,Math.min(pv,Math.max(0,left))/bu*100)):0;
    const r=bu?left/bu:0,col=left<0?'var(--bad)':r<.2?'var(--warn)':'var(--good)';
    return `<div class="row"><div>${esc(c.name)}</div><div class="num" style="color:${bu?col:'inherit'}">${bu?(left<0?'Dépassé de '+eur(-left):'Reste '+eur(left)):eur(sp)}</div>
      ${bu?`<div class="bar"><i style="width:${wl}%;--c:${col}"></i>${wp?`<b style="width:${wp}%"></b>`:''}</div>`:''}
      <div class="sub bsub">${bu?`Dépensé ${eur(sp)} sur ${eur(bu)}${before[c.name]?` (dont ${eur(before[c.name])} avant le début du suivi)`:''}`:'Hors budget'}${pv?` · ${eur(pv)} prévus à venir`:''}</div></div>`}).join('');
  if(!rows)return `<div class="panel pad"><p class="note" style="margin:0">Aucun budget défini. Fixe un montant par catégorie dans Réglages pour voir tes jauges ici.</p></div>`;
  return `<div class="panel">${bTot?`<div class="row"><div><b>Total</b></div><div class="num"><b>Reste ${eur(bTot-sTot)}</b> <span class="sub">/ ${eur(bTot)}</span></div></div>`:''}${rows}
  <p class="note" style="margin:8px 0">La jauge se vide à chaque dépense. Hachuré : charges fixes pas encore passées.</p></div>`;
}

function home(){
  const s=stats(cy,cm),bals=balances().filter(a=>!a.archived);
  const cur=bals.filter(a=>a.type==='courant'),due=S.profile.pro?proDue():0;
  const recent=[...s.L].filter(x=>!x.auto).sort((a,b)=>b.date.localeCompare(a.date)||(b.created||0)-(a.created||0)).slice(0,4);
  const first=Math.min(...S.tx.map(x=>x.created||Date.now()));const ref=S.profile.lastBackup?new Date(S.profile.lastBackup).getTime():first;const old=S.tx.length&&(Date.now()-ref)>(S.profile.lastBackup?30:7)*864e5;
  const sum=cur.reduce((t,a)=>t+a.bal,0);
  const COLS=['var(--blue)','var(--purple)','var(--teal)','var(--gray)'];
  return `${old?`<div class="banner"><span class="note" style="color:var(--ink)">Pense à sauvegarder tes données (une fois par mois).</span><button class="btn main small" data-act="backup">Sauvegarder</button></div>`:''}
  <div class="grid grid2">
    <div class="kpi big"><small>${cur.length>1?'Sur mes comptes courants':'Sur mon compte courant'}</small><div class="num ${sum<0?'neg':''}">${eur(sum)}</div><div class="hint">Aujourd'hui${cur.length>1?' · '+cur.map(a=>esc(a.name)).join(' + '):''}</div></div>
    ${cur.length>1?cur.map((a,i)=>kpi(esc(a.name),a.bal,COLS[i%4],i===0&&due?eur(due)+' de frais pro à récupérer':'')).join(''):''}
  </div>
  <div class="grid grid3 mt">
    ${kpi('Revenus',s.rev,'var(--good)')}${kpi('Dépensé',s.dep,'var(--bad)')}${kpi('Épargné',s.epa,'var(--teal)')}
  </div>
  ${cur.length<=1&&due?`<p class="note">${eur(due)} de frais pro à récupérer.</p>`:''}
  <h2>Budget du mois</h2>${budgetPanel(s)}
  ${S.goals.length?`<h2>Objectifs<button class="link" data-goto="plan">Tout voir</button></h2>${goalCards(S.goals.slice(0,2),balances())}`:''}
  <h2>Dernières saisies<button class="link" data-goto="journal">Journal</button></h2>
  <div class="panel">${recent.length?recent.map(txRow).join(''):'<p class="empty">Rien de saisi ce mois-ci. Appuie sur + pour commencer.</p>'}</div>`;
}

function journal(){
  const [a,b]=mRange(cy,cm);
  let L=all(a,b);
  if(['dep','rev','vir'].includes(filt))L=L.filter(x=>x.kind===filt);
  if(filt==='pro')L=S.tx.filter(x=>x.kind==='dep'&&x.pro&&!x.refunded);
  L.sort((p,q)=>q.date.localeCompare(p.date)||(q.created||0)-(p.created||0));
  const f=(k,t)=>`<button class="chip" data-f="${k}" aria-pressed="${filt===k}">${t}</button>`;
  return `<div class="filters">${f('all','Tout')}${f('dep','Dépenses')}${f('rev','Revenus')}${f('vir','Virements')}${S.profile.pro?f('pro','Pro à rembourser'):''}</div>
  <p class="note">${filt==='pro'?'Toutes les dépenses pro pas encore remboursées, tous mois confondus.':'Touche une opération pour la modifier. Les « auto » viennent de tes charges et virements automatiques.'}</p>
  <div class="panel">${L.length?L.map(txRow).join(''):'<p class="empty">Aucune opération ce mois-ci.</p>'}</div>`;
}

function comptes(){
  const bals=balances();const act=bals.filter(a=>!a.archived),arch=bals.filter(a=>a.archived);
  const row=a=>`<button class="row" data-acc="${esc(a.id)}"><div><strong>${esc(a.name)}</strong><div class="sub">${TYPE_LABEL[a.type]||''}${a.valueDate?` · corrigé le ${frDate(a.valueDate)}`:''}</div></div><div class="num ${a.bal<0?'neg':''}" style="font-size:20px">${eur(a.bal)}</div></button>`;
  const cap=act.filter(a=>SAVE_TYPES.includes(a.type)).reduce((t,a)=>t+a.bal,0),tot=act.reduce((t,a)=>t+a.bal,0);
  return `<div class="grid grid2">${kpi('Capital (épargne + placements)',cap,'var(--good)')}${kpi('Patrimoine total',tot,'var(--blue)')}</div>
  <h2>Mes comptes<button class="link" data-act="acc-new">+ Ajouter</button></h2>
  <div class="panel">${act.map(row).join('')||'<p class="empty">Aucun compte.</p>'}</div>
  <p class="note">Touche un compte pour le renommer, changer son type, corriger son solde ou l'archiver. Soldes calculés depuis le ${frDate(S.startDate)}.</p>
  ${arch.length?`<h2>Archivés</h2><div class="panel">${arch.map(row).join('')}</div>`:''}`;
}

function bilan(){
  const [py,pm]=shift(cy,cm,-1),p=stats(py,pm);
  const topP=Object.entries(p.byCat).sort((a,b)=>b[1]-a[1]).slice(0,6),maxP=topP[0]?topP[0][1]:1;
  const hist=[-5,-4,-3,-2,-1,0].map(k=>{const [y,m]=shift(cy,cm,k);return {y,m,...stats(y,m)}});
  const hmax=Math.max(1,...hist.flatMap(h=>[h.rev,h.dep,h.epa]));
  return `<h2 style="margin-top:6px">Le mois passé</h2>
  <div class="recap"><h3>${cap1(mName(py,pm))} en bref</h3>
    <div class="grid grid2" style="margin:10px 0">${kpi('Revenus',p.rev,'var(--good)')}${kpi('Dépensé',p.dep,'var(--bad)')}${kpi('Épargné',p.epa,'var(--teal)')}${kpi("Taux d'épargne",pct(p.taux),'var(--purple)')}</div>
    ${topP.length?topP.map(([c,v])=>`<div class="row"><div>${esc(c)}</div><div class="num">${eur(v)}</div><div class="bar"><i style="width:${v/maxP*100}%"></i></div></div>`).join(''):'<p class="note">Pas de dépense enregistrée ce mois-là.</p>'}
  </div>
  <h2>Six derniers mois</h2>
  <div class="panel">
    <div class="hist">${hist.map(h=>`<div class="col"><div class="bars">
      <i style="height:${h.rev/hmax*100}%;background:var(--good)" title="Revenus ${eur(h.rev)}"></i>
      <i style="height:${h.dep/hmax*100}%;background:var(--bad)" title="Dépensé ${eur(h.dep)}"></i>
      <i style="height:${h.epa/hmax*100}%;background:var(--teal)" title="Épargné ${eur(h.epa)}"></i></div><span>${ABR[h.m]}</span></div>`).join('')}</div>
    <div class="legend"><span><i style="background:var(--good)"></i>Revenus</span><span><i style="background:var(--bad)"></i>Dépensé</span><span><i style="background:var(--teal)"></i>Épargné</span></div>
  </div>`;
}

function goalCards(goals,bals){
  return goals.map(g=>{
    const sv=goalSaved(g,bals),t=+g.target||0,r=t?Math.min(1,Math.max(0,sv/t)):0,ml=monthsLeft(g.date),rest=Math.max(0,t-sv);
    const need=rest>0&&g.date?rest/Math.max(1,ml):0;
    return `<button class="goal" data-goal="${esc(g.id)}"><div class="t"><span>${esc(g.name)}</span><span class="num">${eur(sv)} <span class="sub">/ ${eur(t)}</span></span></div>
    <div class="bar"><i style="width:${r*100}%"></i></div>
    <div class="sub">${rest<=0?'Objectif atteint 🎉':`${Math.round(r*100)} % · reste ${eur(rest)}${g.date?` · ${need?`<b style="color:var(--tint)">${eur(need)} / mois</b> d'ici le ${frDate(g.date)}`:''}`:''}`}${g.acct?` · suivi sur ${esc(acctName(g.acct))}`:''}</div></button>`}).join('');
}

function plan(){
  const bals=balances(),act=bals.filter(a=>!a.archived);
  const cap=act.filter(a=>SAVE_TYPES.includes(a.type)).reduce((t,a)=>t+a.bal,0);
  const rec=S.recurring.filter(r=>r.active);
  const fixed=rec.filter(r=>r.kind==='dep').reduce((t,r)=>t+perMonth(r),0);
  const autoSave=rec.filter(r=>r.kind==='vir'&&isSave(r.to)&&!isSave(r.from)).reduce((t,r)=>t+perMonth(r),0);
  const inc=+S.plan.income||0,marge=inc-fixed-autoSave;
  const goalNeed=S.goals.reduce((t,g)=>{const rest=Math.max(0,(+g.target||0)-goalSaved(g,bals));return t+(rest&&g.date?rest/Math.max(1,monthsLeft(g.date)):0)},0);
  const saveM=S.plan.target!==''&&S.plan.target!=null?+S.plan.target:autoSave;
  const r=(+S.plan.rate||0)/100/12,fv=(pm,n)=>r?cap*(1+r)**n+pm*(((1+r)**n-1)/r):cap+pm*n;
  return `<h2 style="margin-top:6px">Mes objectifs<button class="link" data-act="goal-new">+ Nouvel objectif</button></h2>
  ${S.goals.length?goalCards(S.goals,bals):'<div class="panel pad"><p class="note" style="margin:0">Crée un objectif (voyage, permis, voiture…) : l\'appli te dit combien mettre de côté chaque mois pour l\'atteindre à temps.</p></div>'}
  <h2>Mon mois type</h2>
  <div class="grid grid2">
    ${kpi('Revenus estimés',inc,'var(--good)')}
    ${kpi('Charges fixes',fixed,'var(--bad)')}
    ${kpi('Épargne automatique',autoSave,'var(--teal)',inc?pct(autoSave/inc)+' de tes revenus':'')}
    ${kpi('Reste pour le quotidien',marge,marge<0?'var(--bad)':'var(--blue)',goalNeed?`dont ${eur(goalNeed)} à mettre sur tes objectifs`:'')}
  </div>
  <div class="two"><div><label for="p-inc">Revenus mensuels estimés (€)</label><input id="p-inc" data-set="plan.income" inputmode="decimal" value="${fmtIn(S.plan.income)}"></div>
  <div><label for="p-rate">Rendement supposé (% / an)</label><input id="p-rate" data-set="plan.rate" inputmode="decimal" value="${fmtIn(S.plan.rate)}"></div></div>
  <p class="note">Charges fixes et épargne automatique viennent de tes opérations automatiques (Réglages).</p>
  <h2>Projection de mon capital</h2>
  <label for="p-target" style="margin-top:0">Épargne par mois pour la projection (€)</label><input id="p-target" data-set="plan.target" inputmode="decimal" value="${fmtIn(saveM)}">
  <div class="panel scroll mt"><table><thead><tr><th>Dans</th><th class="r">Capital estimé</th></tr></thead><tbody>
  ${[1,2,3,5,10,20,30].map(y=>`<tr><td>${y} an${y>1?'s':''}</td><td class="r num" style="font-weight:700;color:var(--tint)">${eur(fv(saveM,y*12))}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="note">Départ : ton capital actuel (${eur(cap)}). Le rendement est une hypothèse lissée, pas une garantie.</p>`;
}

function reglages(){
  const P=S.profile;
  const recRow=r=>`<button class="row" data-rec="${esc(r.id)}"><div><strong>${esc(r.label||'Sans nom')}</strong>${r.active?'':'<span class="tag">en pause</span>'}<div class="sub">${r.kind==='vir'?esc(acctName(r.from))+' → '+esc(acctName(r.to)):esc(r.cat||'')+' · '+esc(acctName(r.acct))} · ${r.freq==='weekly'?'chaque '+JOURS[+r.weekday||0]:'le '+(r.day||1)+' du mois'}</div></div><div class="num ${r.kind==='dep'?'neg':''}">${r.kind==='dep'?'−':r.kind==='rev'?'+':''}${eur(r.amount)}</div></button>`;
  return `<h2 style="margin-top:6px">Profil</h2>
  <div class="panel pad">
    <label for="s-name" style="margin-top:0">Prénom</label><input id="s-name" data-set="profile.name" value="${esc(P.name)}">
    <label>Thème</label><div class="themes">${THEMES.map(([k,l,a,b])=>`<button data-theme="${k}" aria-pressed="${P.theme===k}"><i style="background:linear-gradient(135deg,${a} 50%,${b} 50%)"></i>${l}</button>`).join('')}</div>
    <label>Affichage</label><div class="seg">${[['auto','Auto'],['light','Clair'],['dark','Sombre']].map(([k,l])=>`<button data-mode="${k}" aria-pressed="${P.mode===k}">${l}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" data-set="profile.pro" ${P.pro?'checked':''}> J'avance des frais pro remboursés plus tard</label>
  </div>
  <h2>Opérations automatiques<button class="link" data-act="rec-new">+ Ajouter</button></h2>
  <div class="panel">${S.recurring.map(recRow).join('')||'<p class="empty">Aucune. Ajoute ton loyer, tes abonnements, tes virements d\'épargne…</p>'}</div>
  <p class="note">Elles s'ajoutent toutes seules à leur date, chaque mois ou chaque semaine.</p>
  <h2>Catégories et budgets<button class="link" data-act="cat-new">+ Ajouter</button></h2>
  <div class="panel">${(()=>{const rb=recByCat();return S.categories.map((c,i)=>{const a=rb[c.name]||0,b=+c.budget||0;return `<div class="row" style="grid-template-columns:minmax(0,1fr) 104px 40px"><input data-cn="${i}" value="${esc(c.name)}" aria-label="Nom" style="padding:8px 10px"><input data-cb="${i}" inputmode="decimal" value="${fmtIn(c.budget||'')}" placeholder="${a?fmtIn(a):'Budget'}" aria-label="Budget ${esc(c.name)}" style="text-align:right;padding:8px 10px"><button class="x" data-cdel="${i}" aria-label="Supprimer ${esc(c.name)}">×</button>${a?`<div class="sub bsub" style="${b&&b<a?'color:var(--bad)':''}">Automatiques : ${eur(a)} / mois${b?(b<a?' · ton budget est plus bas que tes charges fixes':''):' · utilisé comme budget'}</div>`:''}</div>`}).join('')})()}</div>
  <p class="note">Budget mensuel en euros. Laisse vide : le budget est alors le total des opérations automatiques de la catégorie (ou pas de suivi s'il n'y en a pas). Écris un montant pour fixer un budget plus large, par exemple charges fixes + un peu de marge.</p>
  <h2>Sauvegarde</h2>
  <div class="panel pad">
    <p class="note" style="margin-top:0">Tes données restent uniquement sur ce téléphone. Sauvegarde-les une fois par mois dans tes fichiers (iCloud, Drive…) pour ne rien perdre, et pour les retrouver sur un nouveau téléphone.${P.lastBackup?` Dernière sauvegarde : ${new Date(P.lastBackup).toLocaleDateString('fr-FR')}.`:''}</p>
    <div class="actions" style="margin-top:8px"><button class="btn main" data-act="backup">Sauvegarder</button><button class="btn" data-act="restore">Restaurer</button></div>
  </div>
  <h2>Repartir de zéro</h2>
  <div class="panel pad">
    <p class="note" style="margin-top:0">Efface toutes les opérations saisies (tes tests compris) et redémarre le suivi à la date choisie avec tes vrais soldes. Comptes, budgets, automatiques et objectifs sont gardés.</p>
    <label for="z-date">Date de départ</label><input type="date" id="z-date" value="${today()}">
    ${S.accounts.filter(a=>!a.archived).map(a=>`<label for="z-${esc(a.id)}">Solde réel ${esc(a.name)} (€)</label><input id="z-${esc(a.id)}" data-z="${esc(a.id)}" inputmode="decimal" placeholder="0,00">`).join('')}
    <div class="actions"><button class="btn danger" data-act="reset">Tout effacer et repartir</button></div>
  </div>
  <p class="note" style="text-align:center;margin-top:24px">Mon suivi · données stockées sur cet appareil uniquement</p>`;
}

/* ================= assistant de démarrage ================= */
function wizard(){
  const w=wiz;const st=`<div class="steps">${[0,1,2].map(i=>`<i class="${i<=wizStep?'on':''}"></i>`).join('')}</div>`;
  if(wizStep===0)return `<div class="wiz">${st}<h1>Bienvenue 👋</h1><p class="note">On configure ton suivi en trois étapes. Tout reste sur ce téléphone.</p>
    <label for="w-name">Ton prénom</label><input id="w-name" data-w="name" value="${esc(w.name)}" placeholder="Ex. Léa">
    <label>Ton thème</label><div class="themes">${THEMES.map(([k,l,a,b])=>`<button data-wtheme="${k}" aria-pressed="${w.theme===k}"><i style="background:linear-gradient(135deg,${a} 50%,${b} 50%)"></i>${l}</button>`).join('')}</div>
    <div class="actions"><button class="btn main" data-act="w-next">Continuer</button></div>
    <p class="note" style="text-align:center;margin-top:22px">Tu as déjà une sauvegarde ? <button class="link" style="border:0;background:none;color:var(--tint);font-weight:700;padding:4px" data-act="restore">Restaurer un fichier</button></p></div>`;
  if(wizStep===1)return `<div class="wiz">${st}<h1>Tes comptes</h1><p class="note">Indique le solde actuel de chaque compte. Tu pourras en ajouter ou en retirer plus tard.</p>
    ${w.accounts.map((a,i)=>`<div class="acc-row"><input data-wa="${i}" data-k="name" value="${esc(a.name)}" placeholder="Nom (ex. CMB)" aria-label="Nom du compte"><select data-wa="${i}" data-k="type" aria-label="Type">${[['courant','Courant'],['epargne','Épargne'],['placement','Placement']].map(([k,l])=>`<option value="${k}" ${a.type===k?'selected':''}>${l}</option>`).join('')}</select><button class="x" data-wdel="${i}" aria-label="Retirer">×</button>
      <input data-wa="${i}" data-k="start" inputmode="decimal" value="${fmtIn(a.start)}" placeholder="Solde actuel (€)" aria-label="Solde actuel" style="grid-column:1/3"></div>`).join('')}
    <div class="actions" style="margin-top:12px"><button class="btn small" data-act="w-add">+ Ajouter un compte</button></div>
    <div class="actions"><button class="btn" data-act="w-back">Retour</button><button class="btn main" data-act="w-next">Continuer</button></div></div>`;
  return `<div class="wiz">${st}<h1>Ton budget</h1><p class="note">Une estimation suffit, tout se modifie ensuite dans l'appli.</p>
    <label for="w-inc">Revenus par mois (€)</label><input id="w-inc" data-w="income" inputmode="decimal" value="${fmtIn(w.income)}" placeholder="Ex. 1 600">
    <label for="w-date">Début du suivi</label><input id="w-date" type="date" data-w="startDate" value="${esc(w.startDate)}">
    <label class="check"><input type="checkbox" data-w="pro" ${w.pro?'checked':''}> J'avance des frais pro remboursés plus tard</label>
    <p class="note">Ensuite, dans Réglages : ajoute tes charges fixes (loyer, abonnements…) et tes budgets par catégorie.</p>
    <div class="actions"><button class="btn" data-act="w-back">Retour</button><button class="btn main" data-act="w-done">C'est parti</button></div></div>`;
}
function startWizard(){wiz={name:'',theme:'mint',accounts:[{id:'courant',name:'Compte courant',type:'courant',start:''},{id:'livret',name:'Livret',type:'epargne',start:''}],income:'',startDate:today(),pro:false};wizStep=0}
function finishWizard(){
  const used=new Set();
  const accounts=wiz.accounts.filter(a=>a.name.trim()).map(a=>{let id=a.name.trim().toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'')||'compte';while(used.has(id))id+='2';used.add(id);return {id,name:a.name.trim(),type:a.type,start:num(a.start)}});
  if(!accounts.length){toast('Ajoute au moins un compte');wizStep=1;render();return}
  S={v:1,profile:{name:wiz.name.trim(),theme:wiz.theme,mode:wiz.theme==='rouge'?'dark':'auto',pro:wiz.pro,lastBackup:''},startDate:wiz.startDate||today(),accounts,
    categories:DEFAULT_CATS.map(n=>({name:n,budget:0})),revCats:DEFAULT_REV.slice(),recurring:[],goals:[],tx:[],plan:{income:num(wiz.income),rate:3,target:''}};
  normalize();save();wiz=null;tab='home';applyTheme();render();toast('Bienvenue ✓');
}

/* ================= rendu général ================= */
function render(){
  const v=$('#view');
  if(!S){if(!wiz)startWizard();document.body.classList.add('setup');$('.tabs').hidden=true;$('#fab').hidden=true;$('.month').style.visibility='hidden';$('.brand').textContent='Mon suivi';applyTheme();v.innerHTML=wizard();return}
  document.body.classList.remove('setup');$('.tabs').hidden=false;$('#fab').hidden=false;
  $('.month').style.visibility=['home','journal','bilan'].includes(tab)?'visible':'hidden';
  $('.brand').textContent=S.profile.name?'Suivi de '+S.profile.name:'Mon suivi';
  $('#mlabel').textContent=mName(cy,cm);
  document.querySelectorAll('.tabs button').forEach(b=>b.dataset.tab===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  v.innerHTML={home,journal,comptes,bilan,plan,reglages}[tab]();
}
let tt;function toast(t){const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(tt);tt=setTimeout(()=>e.style.display='none',2200)}

/* ================= feuille modale ================= */
const sheet=$('#sheet'),box=$('#box');
let M=null;// contexte du formulaire ouvert
function openSheet(html,ctx){M=ctx;box.innerHTML=html;sheet.classList.add('open');const f=box.querySelector('[autofocus]');if(f)setTimeout(()=>f.focus(),60)}
function closeSheet(){sheet.classList.remove('open');M=null}
sheet.addEventListener('click',e=>{if(e.target===sheet)closeSheet()});
const opts=(list,sel)=>list.map(a=>`<option value="${esc(a.id)}" ${a.id===sel?'selected':''}>${esc(a.name)}</option>`).join('');
const liveAccts=keep=>S.accounts.filter(a=>!a.archived||a.id===keep);

/* ---- opération ---- */
function txForm(){
  const x=M.x,k=M.kind;
  const cats=k==='rev'?S.revCats:S.categories.map(c=>c.name).concat(S.profile.pro?['Frais pro']:[]);
  const def=liveAccts(x.acct);const vir=liveAccts();
  return `<div class="seg" role="group" aria-label="Type">${[['dep','Dépense'],['rev','Revenu'],['vir','Virement']].map(([kk,l])=>`<button data-kind="${kk}" aria-pressed="${k===kk}">${l}</button>`).join('')}</div>
  <label for="t-amount">Montant (€)</label><input id="t-amount" class="big-amount" inputmode="decimal" placeholder="0,00" value="${fmtIn(x.amount)}" ${M.id?'':'autofocus'}>
  <label for="t-label">Libellé</label><input id="t-label" value="${esc(x.label||'')}" placeholder="${k==='rev'?'Ex. Salaire décembre':k==='vir'?'Ex. Mise de côté':'Ex. Courses, plein, resto…'}">
  ${k!=='vir'?`<label>${k==='rev'?'Source':'Catégorie'}</label><div class="chips">${cats.map(c=>`<button class="chip" data-cat="${esc(c)}" aria-pressed="${c===M.cat}">${esc(c)}</button>`).join('')}</div>
  <label for="t-acct">Compte</label><select id="t-acct">${opts(def,x.acct||M.lastAcct)}</select>`
  :`<div class="two"><div><label for="t-from">Depuis</label><select id="t-from">${opts(vir,x.from||(vir.find(a=>a.type==='courant')||vir[0]||{}).id)}</select></div><div><label for="t-to">Vers</label><select id="t-to">${opts(vir,x.to||(vir.find(a=>a.type!=='courant')||vir[1]||vir[0]||{}).id)}</select></div></div>`}
  ${k==='dep'&&S.profile.pro?`<label>Type</label><div class="seg"><button data-pro="0" aria-pressed="${!M.pro}">Perso</button><button data-pro="1" aria-pressed="${M.pro}">Pro (à rembourser)</button></div>
  ${M.pro?`<label class="check"><input type="checkbox" id="t-ref" ${x.refunded?'checked':''}> Déjà remboursé</label>`:''}`:''}
  <div class="two"><div><label for="t-date">Date</label><input type="date" id="t-date" value="${esc(x.date||today())}"></div><div><label for="t-note">Note</label><input id="t-note" value="${esc(x.note||'')}" placeholder="Optionnel"></div></div>
  <div class="actions"><button class="btn" data-act="close">Annuler</button><button class="btn main" data-act="tx-save">${M.id?'Enregistrer':'Ajouter'}</button></div>
  ${M.id?`<div class="actions"><button class="btn danger" data-act="tx-del">Supprimer cette opération</button></div>`:''}`;
}
function keepTxFields(){const g=s=>box.querySelector(s);const x=M.x;
  if(g('#t-amount'))x.amount=g('#t-amount').value===''?'':num(g('#t-amount').value);
  if(g('#t-label'))x.label=g('#t-label').value;if(g('#t-date'))x.date=g('#t-date').value;if(g('#t-note'))x.note=g('#t-note').value;
  if(g('#t-acct'))x.acct=g('#t-acct').value;if(g('#t-from'))x.from=g('#t-from').value;if(g('#t-to'))x.to=g('#t-to').value;if(g('#t-ref'))x.refunded=g('#t-ref').checked}
function openTx(id){
  const x=id?S.tx.find(t=>t.id===id):null;if(id&&!x)return;
  let last='';try{last=localStorage.getItem('mon-suivi:last-acct')||''}catch(e){}
  if(!acct(last)||acct(last).archived)last=(S.accounts.find(a=>a.type==='courant'&&!a.archived)||S.accounts[0]||{}).id;
  M={type:'tx',id,kind:x?x.kind:'dep',cat:x?x.cat||'':'',pro:!!(x&&x.pro),x:x?{...x}:{date:today()},lastAcct:last};
  openSheet(txForm(),M);
}
function saveTx(){
  keepTxFields();const x=M.x,amount=num(x.amount);
  if(!(amount>0)){toast('Indique un montant');box.querySelector('#t-amount').focus();return}
  if(M.kind!=='vir'&&!M.cat){toast(M.kind==='rev'?'Choisis une source':'Choisis une catégorie');return}
  if(M.kind==='vir'&&x.from===x.to){toast('Choisis deux comptes différents');return}
  const o={id:M.id||uid(),kind:M.kind,amount,label:(x.label||'').trim(),date:x.date||today(),note:(x.note||'').trim(),created:M.id?(x.created||Date.now()):Date.now(),updated:Date.now()};
  if(M.kind==='vir'){o.from=x.from;o.to=x.to}else{o.cat=M.cat;o.acct=x.acct;try{localStorage.setItem('mon-suivi:last-acct',x.acct)}catch(e){}}
  if(M.kind==='dep'){o.pro=M.pro;o.refunded=M.pro&&!!x.refunded}
  if(M.id)S.tx[S.tx.findIndex(t=>t.id===M.id)]=o;else S.tx.push(o);
  const d=parse(o.date);if(!M.id&&(d.getFullYear()!==cy||d.getMonth()!==cm)){cy=d.getFullYear();cm=d.getMonth()}
  save(M.id?'Modifié ✓':'Ajouté ✓');closeSheet();render();
}

/* ---- compte ---- */
function openAcc(id){
  const a=id?acct(id):{name:'',type:'courant',start:''};const used=id&&(S.tx.some(x=>x.acct===id||x.from===id||x.to===id)||S.recurring.some(r=>r.acct===id||r.from===id||r.to===id));
  const bal=id?(balances().find(b=>b.id===id)||{}).bal:0;
  openSheet(`<h3>${id?'Modifier le compte':'Nouveau compte'}</h3>
  <label for="a-name">Nom</label><input id="a-name" value="${esc(a.name)}" placeholder="Ex. Livret A" ${id?'':'autofocus'}>
  <label>Type</label><div class="seg">${Object.entries(TYPE_LABEL).map(([k,l])=>`<button data-atype="${k}" aria-pressed="${a.type===k}">${k==='courant'?'Courant':l}</button>`).join('')}</div>
  ${id?`<label for="a-val">Solde réel aujourd'hui (€)</label><input id="a-val" inputmode="decimal" placeholder="${esc(fmtIn(bal))}"><p class="note">Remplis seulement si ta banque affiche autre chose : le calcul repartira de ce montant. Utile aussi pour un PEA ou de la crypto dont la valeur bouge.</p>`
  :`<label for="a-start">Solde actuel (€)</label><input id="a-start" inputmode="decimal" placeholder="0,00">`}
  <div class="actions"><button class="btn" data-act="close">Annuler</button><button class="btn main" data-act="acc-save">Enregistrer</button></div>
  ${id?`<div class="actions"><button class="btn danger" data-act="acc-del">${a.archived?'Désarchiver':used?'Archiver ce compte':'Supprimer ce compte'}</button></div>${used&&!a.archived?'<p class="note">Archivé, il disparaît des écrans mais l\'historique reste juste.</p>':''}`:''}`,{type:'acc',id,atype:a.type,used});
}
function saveAcc(){
  const name=box.querySelector('#a-name').value.trim();if(!name){toast('Donne un nom au compte');return}
  if(M.id){const a=acct(M.id);a.name=name;a.type=M.atype;const v=box.querySelector('#a-val').value;if(v.trim()!==''){a.value=num(v);a.valueDate=today()}}
  else{let id=name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'')||'compte';while(acct(id))id+='2';
    const st=num(box.querySelector('#a-start').value);
    S.accounts.push(today()>S.startDate?{id,name,type:M.atype,start:0,value:st,valueDate:today()}:{id,name,type:M.atype,start:st})}
  save('Compte enregistré');closeSheet();render();
}

/* ---- opération automatique ---- */
function recForm(){
  const r=M.r,k=r.kind,ac=liveAccts(r.acct);
  return `<h3>${M.id?'Modifier':'Nouvelle opération automatique'}</h3>
  <div class="seg">${[['dep','Charge'],['vir','Virement'],['rev','Revenu']].map(([kk,l])=>`<button data-rkind="${kk}" aria-pressed="${k===kk}">${l}</button>`).join('')}</div>
  <label for="r-label">Libellé</label><input id="r-label" value="${esc(r.label||'')}" placeholder="${k==='dep'?'Ex. Loyer, Netflix…':k==='vir'?'Ex. Virement LEP':'Ex. Salaire'}">
  <label for="r-amount">Montant (€)</label><input id="r-amount" inputmode="decimal" value="${fmtIn(r.amount)}" placeholder="0,00">
  <label>Fréquence</label><div class="seg"><button data-freq="monthly" aria-pressed="${r.freq!=='weekly'}">Chaque mois</button><button data-freq="weekly" aria-pressed="${r.freq==='weekly'}">Chaque semaine</button></div>
  ${r.freq==='weekly'?`<label for="r-wd">Jour</label><select id="r-wd">${[1,2,3,4,5,6,0].map(d=>`<option value="${d}" ${+r.weekday===d?'selected':''}>${cap1(JOURS[d])}</option>`).join('')}</select>`
  :`<label for="r-day">Jour du mois</label><input id="r-day" inputmode="numeric" value="${esc(r.day||1)}">`}
  ${k==='vir'?`<div class="two"><div><label for="r-from">Depuis</label><select id="r-from">${opts(ac,r.from)}</select></div><div><label for="r-to">Vers</label><select id="r-to">${opts(ac,r.to||(ac.find(a=>a.type!=='courant')||{}).id)}</select></div></div>`
  :`<label for="r-cat">${k==='rev'?'Source':'Catégorie'}</label><select id="r-cat">${(k==='rev'?S.revCats:S.categories.map(c=>c.name)).map(c=>`<option ${c===r.cat?'selected':''}>${esc(c)}</option>`).join('')}</select>
  <label for="r-acct">Compte</label><select id="r-acct">${opts(ac,r.acct)}</select>`}
  <label class="check"><input type="checkbox" id="r-active" ${r.active!==false?'checked':''}> Active</label>
  <div class="actions"><button class="btn" data-act="close">Annuler</button><button class="btn main" data-act="rec-save">Enregistrer</button></div>
  ${M.id?`<div class="actions"><button class="btn danger" data-act="rec-del">Supprimer</button></div><p class="note">Supprimer retire aussi ses passages déjà comptés. Pour l'arrêter sans toucher au passé, décoche « Active ».</p>`:''}`;
}
function keepRec(){const g=s=>box.querySelector(s),r=M.r;
  ['label','amount','day'].forEach(f=>{if(g('#r-'+f))r[f]=g('#r-'+f).value});
  if(g('#r-wd'))r.weekday=+g('#r-wd').value;['from','to','cat','acct'].forEach(f=>{if(g('#r-'+f))r[f]=g('#r-'+f).value});if(g('#r-active'))r.active=g('#r-active').checked}
function openRec(id){
  const r=id?S.recurring.find(x=>x.id===id):null;if(id&&!r)return;
  const cur=(S.accounts.find(a=>a.type==='courant'&&!a.archived)||S.accounts[0]||{}).id;
  M={type:'rec',id,r:r?{...r}:{kind:'dep',freq:'monthly',day:5,weekday:1,active:true,acct:cur,from:cur}};openSheet(recForm(),M);
}
function saveRec(){
  keepRec();const r=M.r;r.amount=num(r.amount);r.day=Math.min(31,Math.max(1,Math.round(num(r.day))||1));
  if(!r.label.trim()){toast('Donne un libellé');return}if(!(r.amount>0)){toast('Indique un montant');return}
  if(r.kind==='vir'&&r.from===r.to){toast('Choisis deux comptes différents');return}
  if(r.kind!=='vir'&&!r.cat)r.cat=(r.kind==='rev'?S.revCats:S.categories.map(c=>c.name))[0];
  const o={id:M.id||uid(),kind:r.kind,label:r.label.trim(),amount:r.amount,freq:r.freq,day:r.day,weekday:+r.weekday||0,active:r.active!==false,start:M.id?r.start:(today()>S.startDate?today():S.startDate)};
  if(r.kind==='vir'){o.from=r.from;o.to=r.to}else{o.cat=r.cat;o.acct=r.acct}
  if(M.id)S.recurring[S.recurring.findIndex(x=>x.id===M.id)]=o;else S.recurring.push(o);
  save('Enregistré ✓');closeSheet();render();
}

/* ---- objectif ---- */
function openGoal(id){
  const g=id?S.goals.find(x=>x.id===id):{name:'',target:'',date:'',acct:'',contribs:[]};if(!g)return;
  const sv=goalSaved(g);
  openSheet(`<h3>${id?esc(g.name):'Nouvel objectif'}</h3>
  ${id&&!g.acct?`<div class="panel pad" style="background:var(--soft);box-shadow:none"><label for="g-add" style="margin-top:0">Ajouter un versement (€)</label><div style="display:flex;gap:8px"><input id="g-add" inputmode="decimal" placeholder="Ex. 50"><button class="btn main small" data-act="goal-add">Ajouter</button></div><p class="note" style="margin-bottom:0">Déjà mis de côté : ${eur(sv)}. Un montant négatif retire de l'argent.</p></div>`:''}
  <label for="g-name">Nom</label><input id="g-name" value="${esc(g.name)}" placeholder="Ex. Voyage au Japon" ${id?'':'autofocus'}>
  <div class="two"><div><label for="g-target">Montant visé (€)</label><input id="g-target" inputmode="decimal" value="${fmtIn(g.target)}" placeholder="2 000"></div><div><label for="g-date">Pour le</label><input id="g-date" type="date" value="${esc(g.date||'')}"></div></div>
  <label for="g-acct">Où est rangé l'argent ?</label><select id="g-acct"><option value="">Je note mes versements à la main</option>${opts(S.accounts.filter(a=>!a.archived&&a.type!=='courant'),g.acct)}</select>
  <p class="note">Lié à un compte, la progression suit son solde. Pratique si ce compte sert uniquement à cet objectif.</p>
  ${!id?`<label for="g-init">Déjà mis de côté (€)</label><input id="g-init" inputmode="decimal" placeholder="0">`:''}
  <div class="actions"><button class="btn" data-act="close">Annuler</button><button class="btn main" data-act="goal-save">Enregistrer</button></div>
  ${id?`<div class="actions"><button class="btn danger" data-act="goal-del">Supprimer l'objectif</button></div>`:''}`,{type:'goal',id});
}
function saveGoal(){
  const g=s=>box.querySelector(s),name=g('#g-name').value.trim(),target=num(g('#g-target').value);
  if(!name){toast('Donne un nom');return}if(!(target>0)){toast('Indique le montant visé');return}
  if(M.id){const o=S.goals.find(x=>x.id===M.id);Object.assign(o,{name,target,date:g('#g-date').value,acct:g('#g-acct').value})}
  else{const init=num(g('#g-init')?g('#g-init').value:0);S.goals.push({id:uid(),name,target,date:g('#g-date').value,acct:g('#g-acct').value,contribs:init?[{date:today(),amount:init}]:[]})}
  save('Objectif enregistré');closeSheet();render();
}

/* ---- sauvegarde / restauration ---- */
async function backup(){
  S.profile.lastBackup=new Date().toISOString();
  const name=`mon-suivi-${(S.profile.name||'sauvegarde').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'-')}-${today()}.json`;
  const blob=new Blob([JSON.stringify(S,null,1)],{type:'application/json'});
  const file=new File([blob],name,{type:'application/json'});
  try{
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'Sauvegarde Mon suivi'});save('Sauvegarde prête ✓');render();return}
  }catch(e){if(e&&e.name==='AbortError'){S.profile.lastBackup='';return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
  save('Sauvegarde téléchargée ✓');render();
}
function restore(){
  const i=document.createElement('input');i.type='file';i.accept='application/json,.json';
  i.onchange=async()=>{
    const f=i.files[0];if(!f)return;
    try{const d=JSON.parse(await f.text());if(!d||!Array.isArray(d.accounts)||!Array.isArray(d.tx))throw 0;
      if(S&&S.tx.length&&!confirm('Remplacer les données de ce téléphone par celles du fichier ?'))return;
      S=d;normalize();save();wiz=null;tab='home';applyTheme();render();toast('Données restaurées ✓')}
    catch(e){toast('Fichier de sauvegarde illisible')}
  };i.click();
}

/* ================= événements ================= */
const sure=(b,txt)=>{if(b.dataset.sure)return true;b.dataset.sure='1';b.textContent=txt;return false};
document.addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;const d=t.dataset;
  if(d.tab){tab=d.tab;render();scrollTo(0,0);return}
  if(d.goto){tab=d.goto;render();scrollTo(0,0);return}
  if(t.id==='prev'){[cy,cm]=shift(cy,cm,-1);render();return}
  if(t.id==='next'){[cy,cm]=shift(cy,cm,1);render();return}
  if(t.id==='fab'){openTx();return}
  if(d.f){filt=d.f;render();return}
  if(d.tx){openTx(d.tx);return}
  if(d.rec&&!box.contains(t)){openRec(d.rec);return}
  if(d.acc){openAcc(d.acc);return}
  if(d.goal){openGoal(d.goal);return}
  if(d.theme&&S){S.profile.theme=d.theme;if(d.theme==='rouge')S.profile.mode='dark';save();applyTheme();render();return}
  if(d.mode&&S){S.profile.mode=d.mode;save();applyTheme();render();return}
  if(d.cdel!=null){const c=S.categories[+d.cdel];if(!sure(t,'Sûr ?'))return;S.categories.splice(+d.cdel,1);save('Catégorie supprimée'+(S.tx.some(x=>x.cat===c.name)?' (les opérations gardent leur nom)':''));render();return}
  // assistant
  if(d.wtheme){wiz.theme=d.wtheme;S=null;document.documentElement.dataset.theme=d.wtheme;document.documentElement.dataset.mode=d.wtheme==='rouge'?'dark':(mq.matches?'dark':'light');$('#view').innerHTML=wizard();return}
  if(d.wdel!=null){wiz.accounts.splice(+d.wdel,1);$('#view').innerHTML=wizard();return}
  // formulaires
  if(M&&M.type==='tx'){
    if(d.kind){keepTxFields();M.kind=d.kind;M.cat='';M.pro=false;box.innerHTML=txForm();return}
    if(d.cat!=null){keepTxFields();M.cat=d.cat;if(d.cat==='Frais pro')M.pro=true;box.innerHTML=txForm();return}
    if(d.pro!=null){keepTxFields();M.pro=d.pro==='1';if(M.pro&&!M.cat)M.cat='Frais pro';box.innerHTML=txForm();return}
  }
  if(M&&M.type==='rec'){
    if(d.rkind){keepRec();M.r.kind=d.rkind;M.r.cat='';box.innerHTML=recForm();return}
    if(d.freq){keepRec();M.r.freq=d.freq;box.innerHTML=recForm();return}
  }
  if(M&&M.type==='acc'&&d.atype){M.atype=d.atype;box.querySelectorAll('[data-atype]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.atype===d.atype));return}
  switch(d.act){
    case 'close':closeSheet();break;
    case 'tx-save':saveTx();break;
    case 'tx-del':if(sure(t,'Confirmer la suppression')){S.tx=S.tx.filter(x=>x.id!==M.id);save('Opération supprimée');closeSheet();render()}break;
    case 'acc-new':openAcc();break;
    case 'acc-save':saveAcc();break;
    case 'acc-del':{const a=acct(M.id);if(a.archived){a.archived=false;save('Compte réactivé')}else if(M.used){a.archived=true;save('Compte archivé')}else{if(!sure(t,'Confirmer la suppression'))return;S.accounts=S.accounts.filter(x=>x.id!==M.id);S.goals.forEach(g=>{if(g.acct===M.id)g.acct=''});save('Compte supprimé')}closeSheet();render();break}
    case 'rec-new':openRec();break;
    case 'rec-save':saveRec();break;
    case 'rec-del':if(sure(t,'Confirmer la suppression')){S.recurring=S.recurring.filter(x=>x.id!==M.id);save('Supprimée');closeSheet();render()}break;
    case 'cat-new':S.categories.push({name:'Nouvelle catégorie',budget:0});save();render();setTimeout(()=>{const i=document.querySelector(`[data-cn="${S.categories.length-1}"]`);if(i){i.focus();i.select()}},50);break;
    case 'goal-new':openGoal();break;
    case 'goal-save':saveGoal();break;
    case 'goal-add':{const v=num(box.querySelector('#g-add').value);if(!v){toast('Indique un montant');return}const g=S.goals.find(x=>x.id===M.id);g.contribs=g.contribs||[];g.contribs.push({date:today(),amount:v});save('Versement ajouté ✓');const id=M.id;render();openGoal(id);break}
    case 'goal-del':if(sure(t,'Confirmer la suppression')){S.goals=S.goals.filter(x=>x.id!==M.id);save('Objectif supprimé');closeSheet();render()}break;
    case 'backup':backup();break;
    case 'restore':restore();break;
    case 'reset':{
      if(!sure(t,'Confirmer : tout effacer'))return;
      const date=$('#z-date').value||today();
      for(const a of S.accounts){const i=document.querySelector(`[data-z="${a.id}"]`);if(i){a.start=num(i.value)}else a.start=0;delete a.value;delete a.valueDate}
      S.tx=[];S.startDate=date;S.recurring.forEach(r=>{if(r.start&&r.start<date)delete r.start});
      save('Suivi redémarré ✓');tab='home';[cy,cm]=[parse(date).getFullYear(),parse(date).getMonth()];render();scrollTo(0,0);break}
    case 'w-add':wiz.accounts.push({name:'',type:'epargne',start:''});$('#view').innerHTML=wizard();break;
    case 'w-next':if(wizStep===0&&!wiz.name.trim()){toast('Indique ton prénom');return}wizStep++;$('#view').innerHTML=wizard();scrollTo(0,0);break;
    case 'w-back':wizStep--;$('#view').innerHTML=wizard();break;
    case 'w-done':finishWizard();break;
  }
});
document.addEventListener('input',e=>{const el=e.target,d=el.dataset;
  if(wiz){if(d.w&&el.type!=='checkbox')wiz[d.w]=el.value;if(d.wa!=null)wiz.accounts[+d.wa][d.k]=el.value}});
document.addEventListener('change',e=>{
  const el=e.target,d=el.dataset;
  if(wiz){if(d.w)wiz[d.w]=el.type==='checkbox'?el.checked:el.value;if(d.wa!=null)wiz.accounts[+d.wa][d.k]=el.value;return}
  if(!S)return;
  if(d.set){const [o,k]=d.set.split('.');let v=el.type==='checkbox'?el.checked:el.value;
    if(o==='plan')v=k==='target'&&v.trim()===''?'':num(v);else if(k==='name')v=v.trim();
    S[o][k]=v;if(d.set==='profile.pro'&&v&&!S.revCats.includes(PRO_REV))S.revCats.push(PRO_REV);
    save('Enregistré');render();return}
  if(d.cb!=null){S.categories[+d.cb].budget=num(el.value);save('Budget enregistré');render();return}
  if(d.cn!=null){const c=S.categories[+d.cn],nv=el.value.trim();if(!nv){el.value=c.name;return}
    const old=c.name;c.name=nv;S.tx.forEach(x=>{if(x.cat===old&&x.kind==='dep')x.cat=nv});S.recurring.forEach(r=>{if(r.cat===old&&r.kind==='dep')r.cat=nv});save('Renommée');render();return}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet.classList.contains('open'))closeSheet()});
window.addEventListener('storage',e=>{if(e.key===KEY){load();applyTheme();render()}});

/* ================= démarrage ================= */
load();applyTheme();render();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
