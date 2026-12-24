const W=200,H=74,GAP=26,STEP=W+GAP,GRID=20,ROUTE_GRID=GRID/4,MIN_ZOOM=0.01,MAX_ZOOM=2.5;
let S={people:{},rootId:1,nextId:1,selected:1};
let prevX={},collapsed=new Set(),hiddenPeople=new Set(),manualOffsets={},selectedNodes=new Set();

/* ---------- data: each person has up to two parents (any sex) and any number of partners ---------- */
function newPerson(sex){const p={id:S.nextId++,name:'',sex,parents:[],partners:[]};S.people[p.id]=p;return p;}
function reset(sex){S.people={};S.nextId=1;prevX={};collapsed.clear();hiddenPeople.clear();manualOffsets={};selectedNodes.clear();const r=newPerson(sex||'M');S.rootId=r.id;S.selected=r.id;return r;}
const P=id=>S.people[id];
const all=()=>Object.values(S.people);
const byId=l=>l.slice().sort((a,b)=>a.id-b.id);
const childrenOf=p=>all().filter(c=>c.parents.includes(p.id));
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const fullSiblings=p=>p.parents.length?all().filter(s=>s.id!==p.id&&sameSet(s.parents,p.parents)):[];
const otherParent=(c,p)=>{const o=c.parents.find(id=>id!==p.id);return o?P(o):null;};
function link(a,b){if(!a.partners.includes(b.id)){a.partners.push(b.id);b.partners.push(a.id);}}

function addParent(p,sex){
  if(p.parents.length>=2)return null;
  const group=[p,...fullSiblings(p)],existing=p.parents.map(P),par=newPerson(sex);
  group.forEach(c=>c.parents.push(par.id));
  existing.forEach(o=>link(o,par));
  return par;
}
function addSibling(p,sex){
  if(!p.parents.length){addParent(p,'M');addParent(p,'F');}
  const s=newPerson(sex);s.parents=[...p.parents];return s;
}
function addChild(p,sex,other){
  const c=newPerson(sex);c.parents=[p.id];
  if(other&&p.partners.includes(other.id))c.parents.push(other.id);
  return c;
}
function addPartner(p,sex,adopt){
  const s=newPerson(sex);link(p,s);
  if(adopt&&p.partners.length===1)childrenOf(p).forEach(c=>{if(c.parents.length===1)c.parents.push(s.id);});
  return s;
}
function removePerson(p){
  if(p.id===S.rootId)return;
  collapsed.delete(p.id);hiddenPeople.delete(p.id);delete manualOffsets[p.id];selectedNodes.delete(p.id);
  all().forEach(o=>{o.parents=o.parents.filter(i=>i!==p.id);o.partners=o.partners.filter(i=>i!==p.id);});
  delete S.people[p.id];
  const seen=new Set([S.rootId]),q=[S.rootId];
  while(q.length){const a=P(q.shift());
    [...a.parents,...a.partners,...childrenOf(a).map(c=>c.id)].forEach(id=>{if(!seen.has(id)){seen.add(id);q.push(id);}});}
  all().forEach(o=>{if(!seen.has(o.id)){delete S.people[o.id];collapsed.delete(o.id);hiddenPeople.delete(o.id);delete manualOffsets[o.id];selectedNodes.delete(o.id);}});
}

/* ---------- GEDCOM 5.5.1: names, sex and family links ---------- */
function exportGedcom(){
  const root=P(S.rootId),people=[root,...byId(all()).filter(p=>p!==root)],fams=new Map();
  const fam=ids=>{const k=ids.slice().sort((a,b)=>a-b).join('+');
    if(!fams.has(k))fams.set(k,{ids:k.split('+').map(Number),kids:[]});return fams.get(k);};
  byId(all()).forEach(p=>p.partners.forEach(o=>{if(o>p.id&&P(o))fam([p.id,o]);}));
  byId(all()).forEach(c=>{const ps=c.parents.filter(id=>P(id));if(ps.length)fam(ps).kids.push(c.id);});
  const list=[...fams.values()],xi={},x=id=>xi[id];
  people.forEach((p,i)=>{xi[p.id]='@I'+(i+1)+'@';});
  list.forEach((f,i)=>{f.x='@F'+(i+1)+'@';
    const [a,b]=f.ids.map(P);
    if(!b){f.husb=isM(a)?a:null;f.wife=isM(a)?null:a;}
    else if(isM(a)!==isM(b)){f.husb=isM(a)?a:b;f.wife=isM(a)?b:a;}
    else{f.husb=a;f.wife=b;}});
  const out=['0 HEAD','1 SOUR KTO_JEST_SYNEM_KOGO','2 NAME Kto jest synem kogo?','1 SUBM @U1@','1 GEDC','2 VERS 5.5.1','2 FORM LINEAGE-LINKED','1 CHAR UTF-8'];
  people.forEach(p=>{
    out.push('0 '+x(p.id)+' INDI');
    const name=String(p.name||'').replace(/[\r\n\/]+/g,' ').replace(/\s+/g,' ').trim();
    if(name)out.push('1 NAME '+name);
    out.push('1 SEX '+(isF(p)?'F':'M'));
    list.forEach(f=>{if(f.ids.includes(p.id))out.push('1 FAMS '+f.x);});
    list.forEach(f=>{if(f.kids.includes(p.id))out.push('1 FAMC '+f.x);});
  });
  list.forEach(f=>{
    out.push('0 '+f.x+' FAM');
    if(f.husb)out.push('1 HUSB '+x(f.husb.id));
    if(f.wife)out.push('1 WIFE '+x(f.wife.id));
    f.kids.forEach(id=>out.push('1 CHIL '+x(id)));
  });
  out.push('0 @U1@ SUBM','1 NAME Unknown','0 TRLR');
  return out.join('\r\n')+'\r\n';
}
function importGedcom(text){
  const indi=new Map(),fams=[];let cur=null,type='';
  String(text).replace(/^\uFEFF/,'').split(/\r\n?|\n/).forEach(line=>{
    const m=/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?:\s(.*))?$/.exec(line);if(!m)return;
    const lvl=+m[1],tag=m[3].toUpperCase(),val=(m[4]||'').trim();
    if(lvl===0){type=tag;cur=null;
      if(tag==='INDI'&&m[2]){cur={x:m[2],name:'',sex:'',named:false,parents:[],partners:[]};indi.set(m[2],cur);}
      else if(tag==='FAM'){cur={sp:[],kids:[]};fams.push(cur);}
      return;}
    if(lvl!==1||!cur)return;
    if(type==='INDI'){
      if(tag==='NAME'&&!cur.named){cur.named=true;cur.name=val.replace(/\//g,' ').replace(/\s+/g,' ').trim();}
      else if(tag==='SEX')cur.sex=val.charAt(0).toUpperCase();
    }else if(type==='FAM'){
      if(tag==='HUSB'||tag==='WIFE')cur.sp.push({x:val,tag});
      else if(tag==='CHIL')cur.kids.push(val);
    }
  });
  if(!indi.size)throw new Error('no people (INDI records) found');
  for(const f of fams){
    const sp=[];
    f.sp.forEach(s=>{const p=indi.get(s.x);if(!p||sp.includes(p)||sp.length>=2)return;
      if(p.sex!=='M'&&p.sex!=='F')p.sex=s.tag==='WIFE'?'F':'M';sp.push(p);});
    if(sp.length===2&&!sp[0].partners.includes(sp[1])){sp[0].partners.push(sp[1]);sp[1].partners.push(sp[0]);}
    f.kids.forEach(k=>{const c=indi.get(k);if(c&&!c.parents.length&&!sp.includes(c))c.parents=sp.slice();});
  }
  const list=[...indi.values()],kidsOf=new Map(list.map(p=>[p,[]]));
  list.forEach(c=>c.parents.forEach(p=>kidsOf.get(p).push(c)));
  /* keep the largest connected family; its first person in the file becomes the starting person */
  const comp=new Map();let best=null;
  list.forEach(p=>{if(comp.has(p))return;const c=[p];comp.set(p,c);
    for(let i=0;i<c.length;i++)[...c[i].parents,...c[i].partners,...kidsOf.get(c[i])].forEach(o=>{if(!comp.has(o)){comp.set(o,c);c.push(o);}});
    if(!best||c.length>best.length)best=c;});
  const keep=list.filter(p=>comp.get(p)===best);
  reset('M');S.people={};S.nextId=1;
  keep.forEach(p=>{p.node=newPerson(p.sex==='F'?'F':'M');p.node.name=p.name;});
  keep.forEach(p=>{p.node.parents=p.parents.map(o=>o.node.id);p.node.partners=p.partners.map(o=>o.node.id);});
  S.rootId=S.selected=keep[0].node.id;
  return {total:list.length,kept:keep.length,dropped:list.length-keep.length};
}

/* ---------- relation paths & names JSON ---------- */
const RELS=['father','mother','husband','wife','brother','sister','son','daughter'];
const isM=x=>x.sex==='M',isF=x=>x.sex==='F';
/* q: which partner is the other parent (undefined = first partner or none, 0 = none, n = n-th partner) */
function coParentFor(p,q){
  const prt=byId(p.partners.map(P));
  if(q===undefined)return prt[0]||null;
  if(q===0)return null;
  return prt[q-1];
}
function relList(p,rel,q){
  const par=byId(p.parents.map(P)),prt=byId(p.partners.map(P));
  switch(rel){
    case'father':return par.filter(isM);
    case'mother':return par.filter(isF);
    case'husband':return prt.filter(isM);
    case'wife':return prt.filter(isF);
    case'brother':return fullSiblings(p).filter(isM);
    case'sister':return fullSiblings(p).filter(isF);
    case'son':case'daughter':{
      const o=coParentFor(p,q);if(o===undefined)return null;
      return childrenOf(p).filter(c=>(rel==='son'?isM(c):isF(c))&&otherParent(c,p)===o);}
  }
  return null;
}
function createRel(p,rel,q){
  switch(rel){
    case'father':return addParent(p,'M');
    case'mother':return addParent(p,'F');
    case'husband':return addPartner(p,'M');
    case'wife':return addPartner(p,'F');
    case'brother':return addSibling(p,'M');
    case'sister':return addSibling(p,'F');
    case'son':return addChild(p,'M',coParentFor(p,q));
    case'daughter':return addChild(p,'F',coParentFor(p,q));
  }
  return null;
}
/* breadth-first walk from the starting person; gives every person their shortest relation path */
function computePaths(){
  const rank={[S.rootId]:0},paths={[S.rootId]:[]},order=[S.rootId],children={},parentOf={};
  const ranked=l=>l.slice().sort((a,b)=>((rank[a.id]??1e9)-(rank[b.id]??1e9))||a.id-b.id);
  for(let n=0;n<order.length;n++){
    const p=P(order[n]);
    const emit=(list,rel,q)=>ranked(list).forEach((r,i)=>{
      if(rank[r.id]!==undefined)return;
      rank[r.id]=order.length;paths[r.id]=[...paths[p.id],{rel,i:i+1,q}];parentOf[r.id]=p.id;
      (children[p.id]||(children[p.id]=[])).push(r.id);order.push(r.id);});
    const par=p.parents.map(P),prt=p.partners.map(P),sib=fullSiblings(p);
    emit(par.filter(isM),'father');emit(par.filter(isF),'mother');
    emit(prt.filter(isM),'husband');emit(prt.filter(isF),'wife');
    emit(sib.filter(isM),'brother');emit(sib.filter(isF),'sister');
    const pr=ranked(prt),kids=childrenOf(p);
    const qOf=c=>{const o=otherParent(c,p);return o?pr.indexOf(o)+1:0;};
    [...new Set(kids.map(qOf))].sort((a,b)=>a-b).forEach(q=>{
      const tag=(q===1||(q===0&&!prt.length))?undefined:q;
      emit(kids.filter(c=>isM(c)&&qOf(c)===q),'son',tag);
      emit(kids.filter(c=>isF(c)&&qOf(c)===q),'daughter',tag);
    });
  }
  return {paths,order,children,parentOf};
}
function visiblePeople(tree){
  const visible=new Set([S.rootId]),queue=[S.rootId];
  for(let i=0;i<queue.length;i++){
    const id=queue[i];
    if(collapsed.has(id)||hiddenPeople.has(id))continue;
    for(const child of tree.children[id]||[]){
      if(collapsed.has(child)||hiddenPeople.has(child))continue;
      visible.add(child);queue.push(child);
    }
  }
  return visible;
}
function fitTransform(pos,width,height){
  const points=Object.values(pos),pad=32;
  const left=Math.min(...points.map(p=>p.x))-W/2,right=Math.max(...points.map(p=>p.x))+W/2;
  const top=Math.min(...points.map(p=>p.y))-H/2,bottom=Math.max(...points.map(p=>p.y))+H/2;
  const k=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,(width-2*pad)/(right-left),(height-2*pad)/(bottom-top)));
  return {x:(width-(left+right)*k)/2,y:(height-(top+bottom)*k)/2,k};
}
const pathKey=steps=>steps.length?steps.map(s=>s.rel+(s.q!==undefined?'('+s.q+')':'')+(s.i>1?'['+s.i+']':'')).join('.'):'me';
function exportData(){
  const {paths,order}=computePaths(),names={};
  order.forEach(id=>{names[pathKey(paths[id])]=P(id).name;});
  return {sex:P(S.rootId).sex==='F'?'female':'male',names,terms:termEdits()};
}
function importData(obj){
  if(!obj||typeof obj!=='object')throw new Error('JSON must be an object');
  if(obj.terms!==undefined)applyTermEdits(obj.terms);
  let names=obj.names;
  if(!names||typeof names!=='object'){names={...obj};delete names.sex;delete names.terms;}
  const root=reset(obj.sex==='female'?'F':'M');
  const skipped=[];
  const entries=Object.entries(names).map(([k,v],n)=>({k,v,n,d:k==='me'?0:k.split('.').length}))
    .sort((a,b)=>a.d-b.d||a.n-b.n);
  for(const e of entries){
    if(e.k==='me'){root.name=String(e.v||'');continue;}
    let p=root;
    for(const part of e.k.split('.')){
      const m=/^([a-z]+)(?:\((\d+)\))?(?:\[(\d+)\])?$/.exec(part.trim());
      const i=m&&m[3]?+m[3]:1,q=m&&m[2]!==undefined?+m[2]:undefined;
      if(!m||!RELS.includes(m[1])||i<1||i>40){p=null;break;}
      let l=relList(p,m[1],q);
      while(l&&l.length<i){l=createRel(p,m[1],q)?relList(p,m[1],q):null;}
      if(!l){p=null;break;}
      p=l[i-1];
    }
    if(p)p.name=String(e.v||'');else skipped.push(e.k);
  }
  return skipped;
}
/* ---------- relation terms (old Polish + English), editable as JSON ---------- */
const DEFAULT_TERMS={
  "me": {"old": "ja", "en": "me"},
  "F": {"old": "ojciec", "en": "father"},
  "M": {"old": "matka", "en": "mother"},
  "S": {"old": "syn", "en": "son"},
  "D": {"old": "córka", "en": "daughter"},
  "B": {"old": "brat", "en": "brother"},
  "Z": {"old": "siostra", "en": "sister"},
  "PF": {"old": "dziadek", "en": "grandfather"},
  "PM": {"old": "babcia", "en": "grandmother"},
  "CS": {"old": "wnuk", "en": "grandson"},
  "CD": {"old": "wnuczka", "en": "granddaughter"},
  "FS": {"old": "brat przyrodni", "en": "halfbrother"},
  "MS": {"old": "brat przyrodni", "en": "halfbrother"},
  "FD": {"old": "siostra przyrodnia", "en": "halfsister"},
  "MD": {"old": "siostra przyrodnia", "en": "halfsister"},
  "FB": {"old": "stryjek", "en": "uncle"},
  "MB": {"old": "wujek", "en": "uncle"},
  "FZ": {"old": "ciotka", "en": "aunt"},
  "MZ": {"old": "siołka", "en": "aunt"},
  "BS": {"old": "bratanek (♂) / brataniec (♀)", "en": "nephew"},
  "ZS": {"old": "siostrzeniec", "en": "nephew"},
  "BD": {"old": "bratanica", "en": "niece"},
  "ZD": {"old": "siostrzenica", "en": "niece"},
  "PPF": {"old": "pradziadek", "en": "great grandfather"},
  "PPM": {"old": "prababcia", "en": "great grandmother"},
  "CCS": {"old": "prawnuk", "en": "great grandson"},
  "CCD": {"old": "prawnuczka", "en": "great granddaughter"},
  "FPS": {"old": "stryjek przyrodni", "en": "halfuncle"},
  "MPS": {"old": "wujek przyrodni", "en": "halfuncle"},
  "FPD": {"old": "ciotka przyrodnia", "en": "halfaunt"},
  "MPD": {"old": "siołka przyrodnia", "en": "halfaunt"},
  "PSS": {"old": "bratanek przyrodni (♂) / brataniec przyrodni (♀)", "en": "halfnephew"},
  "PDS": {"old": "siostrzeniec przyrodni", "en": "halfnephew"},
  "PSD": {"old": "bratanica przyrodnia", "en": "halfniece"},
  "PDD": {"old": "siostrzenica przyrodnia", "en": "halfniece"},
  "PFB": {"old": "prastryj", "en": "great uncle"},
  "PMB": {"old": "prawuj", "en": "great uncle"},
  "PFZ": {"old": "praciotka", "en": "great aunt"},
  "PMZ": {"old": "prasiołka", "en": "great aunt"},
  "FBS": {"old": "brat stryjeczny", "en": "first cousin"},
  "MBS": {"old": "brat wujeczny", "en": "first cousin"},
  "FZS": {"old": "brat cioteczny", "en": "first cousin"},
  "MZS": {"old": "brat siołeczny", "en": "first cousin"},
  "FBD": {"old": "siostra stryjeczna", "en": "first cousin"},
  "MBD": {"old": "siostra wujeczna", "en": "first cousin"},
  "FZD": {"old": "siostra cioteczna", "en": "first cousin"},
  "MZD": {"old": "siostra siołeczna", "en": "first cousin"},
  "BCS": {"old": "wnuk stryjeczny (♂) / wnuk cioteczny (♀)", "en": "great nephew"},
  "ZCS": {"old": "wnuk wujeczny (♂) / wnuk siołeczny (♀)", "en": "great nephew"},
  "BCD": {"old": "wnuczka stryjeczna (♂) / wnuczka cioteczna (♀)", "en": "great niece"},
  "ZCD": {"old": "wnuczka wujeczna (♂) / wnuczka siołeczna (♀)", "en": "great niece"},
  "FFBS": {"old": "stryjek stryjeczny", "en": "first cousin once removed (p)"},
  "MFBS": {"old": "wujek stryjeczny", "en": "first cousin once removed (p)"},
  "FMBS": {"old": "stryjek wujeczny", "en": "first cousin once removed (p)"},
  "MMBS": {"old": "wujek wujeczny", "en": "first cousin once removed (p)"},
  "FFZS": {"old": "stryjek cioteczny", "en": "first cousin once removed (p)"},
  "MFZS": {"old": "wujek cioteczny", "en": "first cousin once removed (p)"},
  "FMZS": {"old": "stryjek siołeczny", "en": "first cousin once removed (p)"},
  "MMZS": {"old": "wujek siołeczny", "en": "first cousin once removed (p)"},
  "FFBD": {"old": "ciotka stryjeczna", "en": "first cousin once removed (p)"},
  "MFBD": {"old": "siołka stryjeczna", "en": "first cousin once removed (p)"},
  "FMBD": {"old": "ciotka wujeczna", "en": "first cousin once removed (p)"},
  "MMBD": {"old": "siołka wujeczna", "en": "first cousin once removed (p)"},
  "FFZD": {"old": "ciotka cioteczna", "en": "first cousin once removed (p)"},
  "MFZD": {"old": "siołka cioteczna", "en": "first cousin once removed (p)"},
  "FMZD": {"old": "ciotka siołeczna", "en": "first cousin once removed (p)"},
  "MMZD": {"old": "siołka siołeczna", "en": "first cousin once removed (p)"},
  "FBCS": {"old": "nieć 2. stopnia", "en": "first cousin once removed (r)"},
  "MBCS": {"old": "nieć 2. stopnia", "en": "first cousin once removed (r)"},
  "FZCS": {"old": "nieć 2. stopnia", "en": "first cousin once removed (r)"},
  "MZCS": {"old": "nieć 2. stopnia", "en": "first cousin once removed (r)"},
  "FBCD": {"old": "nieściora 2. stopnia", "en": "first cousin once removed (r)"},
  "MBCD": {"old": "nieściora 2. stopnia", "en": "first cousin once removed (r)"},
  "FZCD": {"old": "nieściora 2. stopnia", "en": "first cousin once removed (r)"},
  "MZCD": {"old": "nieściora 2. stopnia", "en": "first cousin once removed (r)"},
  "PFBCS": {"old": "brat prastryjeczny", "en": "second cousin"},
  "PMBCS": {"old": "brat prawujeczny", "en": "second cousin"},
  "PFZCS": {"old": "brat pracioteczny", "en": "second cousin"},
  "PMZCS": {"old": "brat prasiołeczny", "en": "second cousin"},
  "PFBCD": {"old": "siostra prastryjeczna", "en": "second cousin"},
  "PMBCD": {"old": "siostra prawujeczna", "en": "second cousin"},
  "PFZCD": {"old": "siostra pracioteczna", "en": "second cousin"},
  "PMZCD": {"old": "siostra prasiołeczna", "en": "second cousin"},
  "H": {"old": "mąż", "en": "husband"},
  "W": {"old": "żona", "en": "wife"},
  "MH": {"old": "ojczym", "en": "stepfather"},
  "FW": {"old": "macocha", "en": "stepmother"},
  "HF": {"old": "świekier", "en": "father-in-law"},
  "WF": {"old": "teść", "en": "father-in-law"},
  "HM": {"old": "świekra", "en": "mother-in-law"},
  "WM": {"old": "teściowa", "en": "mother-in-law"},
  "HMH": {"old": "świekier przybrany", "en": "stepfather-in-law"},
  "WMH": {"old": "teść przybrany", "en": "stepfather-in-law"},
  "HFW": {"old": "świekra przybrana", "en": "stepmother-in-law"},
  "WFW": {"old": "teściowa przybrana", "en": "stepmother-in-law"},
  "DH": {"old": "zięć", "en": "son-in-law"},
  "SW": {"old": "snecha", "en": "daughter-in-law"},
  "ES": {"old": "pasierb", "en": "stepson"},
  "ED": {"old": "pasierbica", "en": "stepdaughter"},
  "HDH": {"old": "zięć męża", "en": "stepson-in-law"},
  "WDH": {"old": "zięć żony", "en": "stepson-in-law"},
  "HSW": {"old": "snecha męża", "en": "stepdaughter-in-law"},
  "WSW": {"old": "snecha żony", "en": "stepdaughter-in-law"},
  "FMH": {"old": "ojczym babci", "en": "stepgrandfather"},
  "MMH": {"old": "ojczym babci", "en": "stepgrandfather"},
  "FFW": {"old": "macocha dziadka", "en": "stepgrandmother"},
  "MFW": {"old": "macocha dziadka", "en": "stepgrandmother"},
  "MHF": {"old": "ojczym babci", "en": "stepgrandfather"},
  "FWF": {"old": "ojczym babci", "en": "stepgrandfather"},
  "MHM": {"old": "macocha dziadka", "en": "stepgrandmother"},
  "FWM": {"old": "macocha dziadka", "en": "stepgrandmother"},
  "HPF": {"old": "praświekier", "en": "grandfather-in-law"},
  "WPF": {"old": "prateść", "en": "grandfather-in-law"},
  "HPM": {"old": "praświekra", "en": "grandmother-in-law"},
  "WPM": {"old": "prateściowa", "en": "grandmother-in-law"},
  "ZH": {"old": "swak (szwagier)", "en": "brother-in-law"},
  "BW": {"old": "bratowa (szwagierka)", "en": "sister-in-law"},
  "HB": {"old": "dziewierz (szwagier)", "en": "brother-in-law"},
  "WB": {"old": "szurzy (szwagier)", "en": "brother-in-law"},
  "HZ": {"old": "zełwa (szwagierka)", "en": "sister-in-law"},
  "WZ": {"old": "świeść (szwagierka)", "en": "sister-in-law"},
  "HZH": {"old": "zełwin (szwagier)", "en": "co-brother-in-law"},
  "WZH": {"old": "paszenog (szwagier)", "en": "co-brother-in-law"},
  "HBW": {"old": "jątrew (szwagierka)", "en": "co-sister-in-law"},
  "WBW": {"old": "szurzyna (szwagierka)", "en": "co-sister-in-law"},
  "ZHB": {"old": "brat swaka", "en": "co-brother-in-law"},
  "BWB": {"old": "brat bratowej", "en": "co-brother-in-law"},
  "ZHZ": {"old": "siostra swaka", "en": "co-sister-in-law"},
  "BWZ": {"old": "siostra bratowej", "en": "co-sister-in-law"},
  "PDH": {"old": "swak przybrany (szwagier przybrany)", "en": "halfbrother-in-law"},
  "PSW": {"old": "bratowa przybrana (szwagierka przybrana)", "en": "halfsister-in-law"},
  "PES": {"old": "brat przybrany", "en": "stepbrother"},
  "PED": {"old": "siostra przybrana", "en": "stepsister"},
  "HFS": {"old": "syn świekra", "en": "stepbrother-in-law"},
  "WFS": {"old": "syn teścia", "en": "stepbrother-in-law"},
  "HMS": {"old": "syn świekry", "en": "stepbrother-in-law"},
  "WMS": {"old": "syn teściowej", "en": "stepbrother-in-law"},
  "HFD": {"old": "córka świekra", "en": "stepsister-in-law"},
  "WFD": {"old": "córka teścia", "en": "stepsister-in-law"},
  "HMD": {"old": "córka świekry", "en": "stepsister-in-law"},
  "WMD": {"old": "córka teściowej", "en": "stepsister-in-law"},
  "HFDH": {"old": "zięć świekra", "en": "stepsister-in-law’s husband"},
  "WFDH": {"old": "zięć teścia", "en": "stepsister-in-law’s husband"},
  "HMDH": {"old": "zięć świekry", "en": "stepsister-in-law’s husband"},
  "WMDH": {"old": "zięć teściowej", "en": "stepsister-in-law’s husband"},
  "HFSW": {"old": "snecha świekra", "en": "stepbrother-in-law’s wife"},
  "WFSW": {"old": "snecha teścia", "en": "stepbrother-in-law’s wife"},
  "HMSW": {"old": "snecha świekry", "en": "stepbrother-in-law’s wife"},
  "WMSW": {"old": "snecha teściowej", "en": "stepbrother-in-law’s wife"},
  "DHF": {"old": "swat", "en": "co-father-in-law"},
  "SWF": {"old": "swat", "en": "co-father-in-law"},
  "DHM": {"old": "swatka", "en": "co-mother-in-law"},
  "SWM": {"old": "swatka", "en": "co-mother-in-law"},
  "CDH": {"old": "prazięć", "en": "grandson-in-law"},
  "CSW": {"old": "prasnecha", "en": "granddaughter-in-law"},
  "DHS": {"old": "wnuk przybrany 2", "en": "stepgrandson"},
  "SWS": {"old": "wnuk przybrany 2", "en": "stepgrandson"},
  "DHD": {"old": "wnuczka przybrana 2", "en": "stepgranddaughter"},
  "SWD": {"old": "wnuczka przybrana 2", "en": "stepgranddaughter"},
  "ESS": {"old": "wnuk przybrany 1", "en": "stepgrandson"},
  "EDS": {"old": "wnuk przybrany 1", "en": "stepgrandson"},
  "ESD": {"old": "wnuczka przybrana 1", "en": "stepgranddaughter"},
  "EDD": {"old": "wnuczka przybrana 1", "en": "stepgranddaughter"},
  "FZH": {"old": "pociot", "en": "uncle-in-law"},
  "MZH": {"old": "posiół", "en": "uncle-in-law"},
  "FBW": {"old": "stryjenka", "en": "aunt-in-law"},
  "MBW": {"old": "wujenka", "en": "aunt-in-law"},
  "MHB": {"old": "stryjek przybrany", "en": "stepuncle-in-law"},
  "FWB": {"old": "wujek przybrany", "en": "stepuncle-in-law"},
  "MHZ": {"old": "ciotka przybrana", "en": "stepaunt-in-law"},
  "FWZ": {"old": "siołka przybrana", "en": "stepaunt-in-law"},
  "HFB": {"old": "stryjek męża", "en": "father-in-law’s brother"},
  "WFB": {"old": "stryjek żony", "en": "father-in-law’s brother"},
  "HMB": {"old": "wujek męża", "en": "mother-in-law’s brother"},
  "WMB": {"old": "wujek żony", "en": "mother-in-law’s brother"},
  "HFZ": {"old": "ciotka męża", "en": "father-in-law’s sister"},
  "WFZ": {"old": "ciotka żony", "en": "father-in-law’s sister"},
  "HMZ": {"old": "siołka męża", "en": "mother-in-law’s sister"},
  "WMZ": {"old": "siołka żony", "en": "mother-in-law’s sister"},
  "HFZH": {"old": "pociot męża", "en": "father-in-law’s sister’s husband"},
  "WFZH": {"old": "pociot żony", "en": "father-in-law’s sister’s husband"},
  "HMZH": {"old": "posiół męża", "en": "mother-in-law’s sister’s husband"},
  "WMZH": {"old": "posiół żony", "en": "mother-in-law’s sister’s husband"},
  "HFBW": {"old": "stryjenka męża", "en": "father-in-law’s brother’s wife"},
  "WFBW": {"old": "stryjenka żony", "en": "father-in-law’s brother’s wife"},
  "HMBW": {"old": "wujenka męża", "en": "mother-in-law’s brother’s wife"},
  "WMBW": {"old": "wujenka żony", "en": "mother-in-law’s brother’s wife"},
  "ZHF": {"old": "świekier siostry", "en": "brother-in-law’s father"},
  "BWF": {"old": "teść brata", "en": "sister-in-law’s father"},
  "ZHM": {"old": "świekra siostry", "en": "brother-in-law’s mother"},
  "BWM": {"old": "teściowa brata", "en": "sister-in-law’s mother"},
  "BDH": {"old": "zięć stryjeczny (♂) / zięć cioteczny (♀)", "en": "niece’s husband"},
  "ZDH": {"old": "zięć wujeczny (♂) / zięć siołeczny (♀)", "en": "niece’s husband"},
  "BSW": {"old": "snecha stryjeczna (♂) / snecha cioteczna (♀)", "en": "nephew’s wife"},
  "ZSW": {"old": "snecha wujeczna (♂) / snecha siołeczna (♀)", "en": "nephew’s wife"},
  "ZHS": {"old": "siostrzeniec przybrany", "en": "stepnephew-in-law"},
  "BWS": {"old": "bratanek przybrany (♂) / brataniec przybrany (♀)", "en": "stepnephew-in-law"},
  "ZHD": {"old": "siostrzenica przybrana", "en": "stepniece-in-law"},
  "BWD": {"old": "bratanica przybrana", "en": "stepniece-in-law"},
  "HBS": {"old": "pociotek", "en": "nephew-in-law"},
  "WBS": {"old": "pociotek", "en": "nephew-in-law"},
  "HZS": {"old": "pociotek", "en": "nephew-in-law"},
  "WZS": {"old": "pociotek", "en": "nephew-in-law"},
  "HBD": {"old": "pociotka", "en": "niece-in-law"},
  "WBD": {"old": "pociotka", "en": "niece-in-law"},
  "HZD": {"old": "pociotka", "en": "niece-in-law"},
  "WZD": {"old": "pociotka", "en": "niece-in-law"},
  "HBDH": {"old": "mąż pociotki", "en": "niece-in-law’s husband"},
  "WBDH": {"old": "mąż pociotki", "en": "niece-in-law’s husband"},
  "HZDH": {"old": "mąż pociotki", "en": "niece-in-law’s husband"},
  "WZDH": {"old": "mąż pociotki", "en": "niece-in-law’s husband"},
  "HBSW": {"old": "żona pociotka", "en": "nephew-in-law’s wife"},
  "WBSW": {"old": "żona pociotka", "en": "nephew-in-law’s wife"},
  "HZSW": {"old": "żona pociotka", "en": "nephew-in-law’s wife"},
  "WZSW": {"old": "żona pociotka", "en": "nephew-in-law’s wife"},
  "DHB": {"old": "dziewierz córki", "en": "son-in-law’s brother"},
  "SWB": {"old": "szurzy syna", "en": "daughter-in-law’s brother"},
  "DHZ": {"old": "zełwa córki", "en": "son-in-law’s sister"},
  "SWZ": {"old": "świeść syna", "en": "daughter-in-law’s sister"},
  "PFZH": {"old": "prapociot", "en": "great uncle-in-law"},
  "PMZH": {"old": "praposiół", "en": "great uncle-in-law"},
  "PFBW": {"old": "prastryjenka", "en": "great aunt-in-law"},
  "PMBW": {"old": "prawujenka", "en": "great aunt-in-law"},
  "FBDH": {"old": "swak stryjeczny", "en": "cousin’s husband"},
  "MBDH": {"old": "swak wujeczny", "en": "cousin’s husband"},
  "FZDH": {"old": "swak cioteczny", "en": "cousin’s husband"},
  "MZDH": {"old": "swak siołeczny", "en": "cousin’s husband"},
  "FBSW": {"old": "bratowa stryjeczna", "en": "cousin’s wife"},
  "MBSW": {"old": "bratowa wujeczna", "en": "cousin’s wife"},
  "FZSW": {"old": "bratowa cioteczna", "en": "cousin’s wife"},
  "MZSW": {"old": "bratowa siołeczna", "en": "cousin’s wife"},
  "HFBS": {"old": "brat stryjeczny męża", "en": "husband’s cousin"},
  "WFBS": {"old": "brat stryjeczny żony", "en": "wife’s cousin"},
  "HMBS": {"old": "brat wujeczny męża", "en": "husband’s cousin"},
  "WMBS": {"old": "brat wujeczny żony", "en": "wife’s cousin"},
  "HFZS": {"old": "brat cioteczny męża", "en": "husband’s cousin"},
  "WFZS": {"old": "brat cioteczny żony", "en": "wife’s cousin"},
  "HMZS": {"old": "brat siołeczny męża", "en": "husband’s cousin"},
  "WMZS": {"old": "brat siołeczny żony", "en": "wife’s cousin"},
  "HFBD": {"old": "siostra stryjeczna męża", "en": "husband’s cousin"},
  "WFBD": {"old": "siostra stryjeczna żony", "en": "wife’s cousin"},
  "HMBD": {"old": "siostra wujeczna męża", "en": "husband’s cousin"},
  "WMBD": {"old": "siostra wujeczna żony", "en": "wife’s cousin"},
  "HFZD": {"old": "siostra cioteczna męża", "en": "husband’s cousin"},
  "WFZD": {"old": "siostra cioteczna żony", "en": "wife’s cousin"},
  "HMZD": {"old": "siostra siołeczna męża", "en": "husband’s cousin"},
  "WMZD": {"old": "siostra siołeczna żony", "en": "wife’s cousin"},
  "HBCS": {"old": "prapociotek", "en": "great nephew-in-law"},
  "WBCS": {"old": "prapociotek", "en": "great nephew-in-law"},
  "HZCS": {"old": "prapociotek", "en": "great nephew-in-law"},
  "WZCS": {"old": "prapociotek", "en": "great nephew-in-law"},
  "HBCD": {"old": "prapociotka", "en": "great niece-in-law"},
  "WBCD": {"old": "prapociotka", "en": "great niece-in-law"},
  "HZCD": {"old": "prapociotka", "en": "great niece-in-law"},
  "WZCD": {"old": "prapociotka", "en": "great niece-in-law"}
};
const GEN={father:'ojca',mother:'matki',husband:'męża',wife:'żony',brother:'brata',sister:'siostry',son:'syna',daughter:'córki'};
const NOM={father:'ojciec',mother:'matka',husband:'mąż',wife:'żona',brother:'brat',sister:'siostra',son:'syn',daughter:'córka'};
const LETTER={father:'F',mother:'M',husband:'H',wife:'W',brother:'B',sister:'Z',son:'S',daughter:'D'};
const WILD={P:'[FM]',C:'[SD]',G:'[BZ]',E:'[HW]'};
let TERMS={},MATCHERS=[];
function setTerms(obj){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw new Error('terms must be an object');
  const bad=[],clean={};
  for(const [k,v] of Object.entries(obj)){
    if((k!=='me'&&!/^[FMSDBZHWPCGE]+$/.test(k))||!v||typeof v!=='object'){bad.push(k);continue;}
    clean[k]={old:String(v.old||''),en:String(v.en||'')};
  }
  TERMS=clean;
  MATCHERS=Object.keys(clean).filter(k=>k!=='me').map(k=>({k,
    re:new RegExp('^'+k.replace(/[PCGE]/g,c=>WILD[c])+'$'),w:(k.match(/[PCGE]/g)||[]).length}))
    .sort((a,b)=>a.w-b.w);
  return bad;
}
setTerms(DEFAULT_TERMS);
function termEdits(){
  const set={},del=[];
  for(const k in TERMS){
    const d=DEFAULT_TERMS[k];
    if(!d||d.old!==TERMS[k].old||d.en!==TERMS[k].en)set[k]=TERMS[k];
  }
  for(const k in DEFAULT_TERMS)if(!TERMS[k])del.push(k);
  return {set,del};
}
function applyTermEdits(edits){
  if(!edits||typeof edits!=='object'||Array.isArray(edits))throw new Error('terms must be an object');
  const set=edits.set===undefined?{}:edits.set,del=edits.del===undefined?[]:edits.del;
  if(!set||typeof set!=='object'||Array.isArray(set))throw new Error('terms.set must be an object');
  if(!Array.isArray(del)||del.some(k=>typeof k!=='string'))throw new Error('terms.del must be an array of strings');
  const merged={...DEFAULT_TERMS};
  del.forEach(k=>{delete merged[k];});
  const next={...merged,...set};
  const invalid=Object.entries(next).filter(([k,v])=>
    (k!=='me'&&!/^[FMSDBZHWPCGE]+$/.test(k))||!v||typeof v!=='object'||Array.isArray(v)).map(([k])=>k);
  if(invalid.length)throw new Error('Invalid relation terms: '+invalid.join(', '));
  setTerms(next);
}
const termsText=obj=>'{\n'+Object.entries(obj).map(([k,v])=>'  '+JSON.stringify(k)+': '+JSON.stringify(v)).join(',\n')+'\n}';
function pickBySex(text,egoSex){
  if(!/[♂♀]/.test(text))return text;
  const want=egoSex==='M'?'♂':'♀',parts=text.split(' / ');
  return (parts.find(p=>p.includes(want))||parts[0]).replace(/\s*\([♂♀]\)/,'');
}
/* ---------- naming versions: 'mixed' (the table above), 'modern', 'old' ---------- */
let VARIANT='mixed';
const rules=text=>text.trim().split('\n').map(l=>{const [re,name]=l.split('=');return [new RegExp('^(?:'+re+')$'),name];});
const OLD_RULES=rules(`
PF=dziad
PM=baba
CD=wnuczka (wnęczka)
FB=stryj
MB=wuj
FZ=ciota
BS=synowiec (♂) / brataniec (bratanek) (♀)
BD=synowica (♂) / bratanica (bratanka) (♀)
PPF=pradziad
PPM=prababa
CCD=prawnuka
FPD=ciota przyrodnia
PSS=synowiec przyrodni (♂) / brataniec przyrodni (♀)
PSD=synowica przyrodnia (♂) / bratanica przyrodnia (♀)
FMH|MMH=dziad przybrany 1
FFW|MFW=baba przybrana 1
MHF|FWF=dziad przybrany 2
MHM|FWM=baba przybrana 2
MHZ=ciota przybrana
HFZ=ciota męża
WFZ=ciota żony
WF=cieść (teść)
WM=ćcia (teścia)
WMH=cieść przybrany (teść przybrany)
WFW=ćcia przybrana (teścia przybrana)
BWF=cieść brata (teść brata)
BW=jątrew (bratowa)
PSW=jątrew przybrana (bratowa przybrana)
HF=świekier (świekr)
WB=szurzy (szurza)
SW=snecha (sneszka, niewiastka)
WPM=prateścia
BWM=ćcia brata (teścia brata)
BWS=synowiec przybrany (♂) / brataniec przybrany (♀)
BWD=synowica przybrana (♂) / bratanica przybrana (♀)
`);
const OLD_WORDS={stryjek:'stryj',wujek:'wuj','siołka':'sioła','prasiołka':'prasioła',stryjenka:'stryjna',wujenka:'wujna',prastryjenka:'prastryjna',prawujenka:'prawujna'};
const MODERN_RULES=rules(`
[FM]B|[FM][FM][BZ]S|[FM]ZH=wujek
[FM]Z|[FM][FM][BZ]D|[FM]BW=ciotka
BS=bratanek
BD=bratanica
ZS=siostrzeniec
ZD=siostrzenica
[FM]PS=wujek przyrodni
[FM]PD=ciotka przyrodnia
PSS=bratanek przyrodni
PSD=bratanica przyrodnia
PDS=siostrzeniec przyrodni
PDD=siostrzenica przyrodnia
P[FM]B|P[FM]ZH=dziadek cioteczny
P[FM]Z|P[FM]BW=babcia cioteczna
[FM][BZ]S=kuzyn
[FM][BZ]D=kuzynka
[FM][BZ]CS=syn kuzyna / kuzynki
[FM][BZ]CD=córka kuzyna / kuzynki
P[FM][BZ]CS=kuzyn 2. stopnia
P[FM][BZ]CD=kuzynka 2. stopnia
[FM][BZ]DH=mąż kuzynki
[FM][BZ]SW=żona kuzyna
H[FM][BZ]S=kuzyn męża
W[FM][BZ]S=kuzyn żony
H[FM][BZ]D=kuzynka męża
W[FM][BZ]D=kuzynka żony
BCS=wnuk brata
ZCS=wnuk siostry
BCD=wnuczka brata
ZCD=wnuczka siostry
HBCS=wnuk brata męża
WBCS=wnuk brata żony
HZCS=wnuk siostry męża
WZCS=wnuk siostry żony
HBCD=wnuczka brata męża
WBCD=wnuczka brata żony
HZCD=wnuczka siostry męża
WZCD=wnuczka siostry żony
[HW]F=teść
[HW]M=teściowa
[HW]MH=teść przybrany
[HW]FW=teściowa przybrana
SW=synowa
ZH|HB|WB=szwagier
HZ|WZ=szwagierka
BW=bratowa
[HW]ZH=szwagier
[HW]BW=szwagierka
ZHB=brat szwagra
ZHZ=siostra szwagra
BWB=brat bratowej
BWZ=siostra bratowej
ZHF=ojciec szwagra
ZHM=matka szwagra
BWF=ojciec bratowej
BWM=matka bratowej
PDH=mąż siostry przyrodniej
PSW=żona brata przyrodniego
PES=brat przybrany
PED=siostra przybrana
BDH=mąż bratanicy
ZDH=mąż siostrzenicy
BSW=żona bratanka
ZSW=żona siostrzeńca
HBS=bratanek męża
WBS=bratanek żony
HBD=bratanica męża
WBD=bratanica żony
HZS=siostrzeniec męża
WZS=siostrzeniec żony
HZD=siostrzenica męża
WZD=siostrzenica żony
[MF][HW]B=wujek przybrany
[MF][HW]Z=ciotka przybrana
DHF=teść córki
SWF=teść syna
DHM=teściowa córki
SWM=teściowa syna
CDH=mąż wnuczki
CSW=żona wnuka
HSW=synowa męża
WSW=synowa żony
[HW]FS=syn teścia
[HW]MS=syn teściowej
[HW]FD=córka teścia
[HW]MD=córka teściowej
[HW]FDH=zięć teścia
[HW]MDH=zięć teściowej
[HW]FSW=synowa teścia
[HW]MSW=synowa teściowej
DHS=pasierb córki
SWS=pasierb syna
DHD=pasierbica córki
SWD=pasierbica syna
ESS=syn pasierba
EDS=syn pasierbicy
ESD=córka pasierba
EDD=córka pasierbicy
ZHS=pasierb siostry
BWS=pasierb brata
ZHD=pasierbica siostry
BWD=pasierbica brata
P[FM]ZH=dziadek cioteczny
`);
const MODERN_KEEP=/^(me|[FMSDBZHW]|PF|CS|CD|PPF|PPM|CCS|CCD|[FM][SD]|MH|FW|DH|E[SD])$/;
function variantTerm(key,current){
  const d=DEFAULT_TERMS[key];
  /* names the user has changed by hand always win */
  if(VARIANT==='mixed'||!d||d.old!==current)return current;
  const hit=(VARIANT==='old'?OLD_RULES:MODERN_RULES).find(r=>r[0].test(key));
  if(hit)return hit[1];
  if(VARIANT==='old')return current.replace(/[^\s()\/]+/g,w=>OLD_WORDS[w]||w);
  /* modern: keep everyday words, otherwise describe the relation ("brat ojca męża") */
  return MODERN_KEEP.test(key)?current:'';
}
/* steps: path from the starting person where brother/sister means a full sibling */
function termFor(steps,egoSex){
  const code=steps.map(s=>LETTER[s.rel]).join('');
  const hit=code?MATCHERS.find(x=>x.re.test(code)):null;
  const t=code?(hit?TERMS[hit.k]:null):TERMS.me;
  const r=steps.map(s=>s.rel);
  let old=t&&t.old?pickBySex(variantTerm(code?hit.k:'me',t.old),egoSex):'',en=t&&t.en?t.en:'';
  if(!old)old=r.length?[NOM[r[r.length-1]],...r.slice(0,-1).reverse().map(x=>GEN[x])].join(' '):'ja';
  if(!en)en=r.length?r.join("'s "):'me';
  return {old,en,code:code||'me',key:hit?hit.k:null};
}


/* level = degree of the relation (parent/child = 1 step, brother/sister = 2, marriage = 0), as in the source table */
function relationLevel(code){
  let degree=0,gen=0,aff=false;
  for(const ch of code){
    if('FMP'.includes(ch)){degree++;gen--;}
    else if('SDC'.includes(ch)){degree++;gen++;}
    else if('BZG'.includes(ch))degree+=2;
    else aff=true;
  }
  return {kind:aff?'aff':'kin',degree,gen};
}
/* adds an empty person for every named relation whose level is <= maxLevel */
/* withInLaws=false keeps to the starting person's own side: blood relatives and their spouses,
   but nobody reached through a spouse (wife's parents, brother-in-law's brother…) */
function fillNamedRelations(maxLevel,withInLaws){
  const before=all().length,root=P(S.rootId),codes=new Set();
  const expand=(code,i,acc)=>{
    /* a child step right after a parent step is a half-relation, right after a partner step a stepchild: both left out */
    if(i===code.length){if(!/[FMHW][SD]/.test(acc)&&(withInLaws||!/[HW]./.test(acc)))codes.add(acc);return;}
    const o={P:'FM',C:'SD',G:'BZ',E:'HW'}[code[i]]||code[i];
    for(const ch of o)expand(code,i+1,acc+ch);
  };
  Object.keys(TERMS).forEach(k=>{if(k!=='me'&&relationLevel(k).degree<=maxLevel)expand(k,0,'');});
  const first=l=>byId(l)[0];
  const isE=c=>'HW'.includes(c[c.length-1])?0:1;
  [...codes].sort((x,y)=>x.length-y.length||isE(x)-isE(y)||(x<y?-1:1)).forEach(code=>{
    let p=root,prev=null,prevKind='';
    for(const ch of code){
      const sex='FBSH'.includes(ch)?'M':'F';let n=null,kind;
      if(ch==='F'||ch==='M'){kind='parent';
        n=first(p.parents.map(P).filter(x=>x.sex===sex))||addParent(p,sex);}
      else if(ch==='B'||ch==='Z'){kind='sibling';
        n=first(fullSiblings(p).filter(x=>x.sex===sex))||addSibling(p,sex);}
      else if(ch==='H'||ch==='W'){kind='partner';
        /* only one partner per person, of the opposite sex; relations needing another partner are left out */
        if(sex===p.sex)break;
        n=first(p.partners.map(P).filter(x=>x.sex===sex));
        if(n&&prev&&prev.parents.includes(n.id))break;
        if(!n)n=addPartner(p,sex);}
      else{kind='child';
        const kids=childrenOf(p).filter(c=>c.sex===sex&&c!==prev);
        if(prevKind==='parent')n=first(kids.filter(c=>!sameSet(c.parents,prev.parents)))||addChild(p,sex,null);
        else if(prevKind==='partner')n=first(kids.filter(c=>!c.parents.includes(prev.id)))||addChild(p,sex,null);
        else{
          /* every child belongs to both spouses: give a single person a spouse first */
          if(!n&&!(n=first(kids))){if(!p.partners.length)addPartner(p,p.sex==='M'?'F':'M');n=addChild(p,sex,coParentFor(p));}
        }
      }
      if(!n)break;
      prev=p;p=n;prevKind=kind;
    }
  });
  return all().length-before;
}

/* connections (a couple with its children, or a single parent with children) that cross or
   overlap each other get different colours; connections that cross nothing keep the plain line colour */
const PALETTE=['#ff4d6d','#2ec4b6','#ff9f1c','#7b61ff','#80b918','#00b4d8','#e056fd','#b5651d'];
function segsTouch(a,b){
  const E=0.5,ha=a.y1===a.y2,hb=b.y1===b.y2;
  const lo=(s,k)=>Math.min(s[k+'1'],s[k+'2']),hi=(s,k)=>Math.max(s[k+'1'],s[k+'2']);
  if(ha!==hb){const h=ha?a:b,v=ha?b:a;
    return v.x1>=lo(h,'x')-E&&v.x1<=hi(h,'x')+E&&h.y1>=lo(v,'y')-E&&h.y1<=hi(v,'y')+E;}
  const k=ha?'x':'y',o=ha?'y':'x';
  return Math.abs(a[o+'1']-b[o+'1'])<=E&&lo(a,k)<hi(b,k)-E&&lo(b,k)<hi(a,k)-E;
}
function crossingPairs(segs){
  const adj={};
  for(let i=0;i<segs.length;i++)for(let j=i+1;j<segs.length;j++){
    const a=segs[i],b=segs[j];
    if(a.grp!==b.grp&&segsTouch(a,b)){(adj[a.grp]=adj[a.grp]||new Set()).add(b.grp);(adj[b.grp]=adj[b.grp]||new Set()).add(a.grp);}
  }
  return adj;
}
function colorCrossings(segs){
  const adj=crossingPairs(segs),col={};
  Object.keys(adj).sort((a,b)=>adj[b].size-adj[a].size||(a<b?-1:1)).forEach(g=>{
    const used=new Set([...adj[g]].map(n=>col[n]).filter(c=>c!==undefined));
    let c=0;while(used.has(c)&&c<PALETTE.length-1)c++;
    col[g]=c;
  });
  segs.forEach(s=>{if(col[s.grp]!==undefined)s.color=PALETTE[col[s.grp]];});
  return col;
}

/* ---------- layout ----------
   1. Every generation is one row.
   2. Partners in a row stay together, while positions are relaxed so links are short
      and parents sit above their children, without overlapping.
   3. Links are routed only through the empty band between two rows (each on its own lane),
      or through the gap between two neighbouring partners, so a line never runs over a person. */
function layout(visible=visiblePeople(computePaths()),tree=computePaths(),fixedPositions=null){
  const gen={[S.rootId]:0},q=[S.rootId],order=[],x={};
  x[S.rootId]=prevX[S.rootId]||0;
  while(q.length){
    const p=P(q.shift());order.push(p);let side=0;
    const visit=(id,g,dx)=>{if(visible.has(id)&&gen[id]===undefined){gen[id]=g;q.push(id);
      x[id]=prevX[id]!==undefined?prevX[id]:x[p.id]+dx+order.length*0.001;}};
    p.partners.filter(id=>visible.has(id)).forEach(id=>{visit(id,gen[p.id],(side++%2?-1:1)*0.5);});
    fullSiblings(p).filter(s=>visible.has(s.id)).forEach(s=>visit(s.id,gen[p.id],(side++%2?-1:1)*0.5));
    p.parents.forEach((id,i)=>visit(id,gen[p.id]-1,i?0.3:-0.3));
    childrenOf(p).filter(c=>visible.has(c.id)).forEach((c,i)=>visit(c.id,gen[p.id]+1,i*0.01));
  }
  const rows={};order.forEach(p=>{(rows[gen[p.id]]=rows[gen[p.id]]||[]).push(p);});
  const keys=Object.keys(rows).map(Number).sort((a,b)=>a-b);
  const partnerGroups={};
  keys.forEach(k=>{
    const row=rows[k],assigned=new Set(),groups=[];
    row.forEach(p=>{
      const partners=p.partners.filter(id=>visible.has(id)&&gen[id]===k);
      if(partners.length!==1||assigned.has(p.id))return;
      const partner=P(partners[0]),otherPartners=partner.partners.filter(id=>visible.has(id)&&gen[id]===k);
      if(otherPartners.length===1&&otherPartners[0]===p.id){
        groups.push([p,partner]);assigned.add(p.id);assigned.add(partner.id);
      }
    });
    row.forEach(p=>{if(!assigned.has(p.id))groups.push([p]);});
    partnerGroups[k]=groups;
  });
  const kids={};order.forEach(p=>kids[p.id]=childrenOf(p).filter(c=>visible.has(c.id)));
  const siblingGroups=new Map();
  order.forEach(p=>{
    if(!p.parents.length||p.parents.some(id=>visible.has(id)))return;
    const key=p.parents.slice().sort((a,b)=>a-b).join('-');
    let group=siblingGroups.get(key);
    if(!group){group=[];siblingGroups.set(key,group);}
    group.push(p);
  });
  const siblingRoutes=[],siblingTargets=new Map();
  siblingGroups.forEach((members,key)=>{
    if(members.length<2)return;
    const anchor=members.slice().sort((a,b)=>
      (tree.paths[a.id]?.length??Infinity)-(tree.paths[b.id]?.length??Infinity)||a.id-b.id)[0];
    const sameGeneration=members.filter(s=>gen[s.id]===gen[anchor.id]);
    if(sameGeneration.length<2)return;
    siblingRoutes.push({members:sameGeneration,anchor,g:gen[anchor.id],group:'s'+key});
    sameGeneration.slice(1).forEach((s,i)=>{
      const distance=Math.ceil((i+1)/2)*STEP,offset=(i%2===0?-1:1)*distance;
      siblingTargets.set(s.id,{anchor,offset});
    });
  });
  if(!fixedPositions){
  for(let it=0;it<140;it++){
    for(const k of (it%2?[...keys].reverse():keys)){
      const row=rows[k],want={};
      for(const p of row){
        let sum=0,w=0;
        const parents=p.parents.filter(id=>visible.has(id));
        if(parents.length===2){sum+=x[parents[0]]+x[parents[1]];w+=2;}
        else if(parents.length===1){sum+=x[parents[0]];w+=1;}
        for(const c of kids[p.id]){
          const o=c.parents.find(id=>id!==p.id&&visible.has(id));
          sum+=x[c.id]+(o?(x[p.id]<=x[o]?-STEP/2:STEP/2):0);w+=1;
        }
        for(const s of p.partners.filter(id=>visible.has(id))){sum+=2*(x[s]+(x[p.id]<=x[s]?-STEP:STEP));w+=2;}
        const siblingTarget=siblingTargets.get(p.id);
        if(siblingTarget){sum+=2*(x[siblingTarget.anchor.id]+siblingTarget.offset);w+=2;}
        want[p.id]=w?sum/w:x[p.id];
      }
      const units=partnerGroups[k].map(members=>({
        members,
        want:members.reduce((sum,p)=>sum+want[p.id],0)/members.length,
        x:members.reduce((sum,p)=>sum+x[p.id],0)/members.length
      })).sort((a,b)=>a.want-b.want||a.x-b.x||a.members[0].id-b.members[0].id);
      row.splice(0,row.length,...units.flatMap(unit=>
        unit.members.sort((a,b)=>want[a.id]-want[b.id]||x[a.id]-x[b.id]||a.id-b.id)));
      const blocks=[];
      row.forEach((p,i)=>{
        let b={sum:want[p.id]-i*STEP,n:1,start:i};
        while(blocks.length&&blocks[blocks.length-1].sum/blocks[blocks.length-1].n>b.sum/b.n){
          const a=blocks.pop();b={sum:a.sum+b.sum,n:a.n+b.n,start:a.start};}
        blocks.push(b);
      });
      for(const b of blocks)for(let i=b.start;i<b.start+b.n;i++)x[row[i].id]=b.sum/b.n+i*STEP;
    }
  }
  const familyLinks=[];
  order.forEach(c=>{
    const parents=c.parents.filter(id=>visible.has(id));
    if(!parents.length||gen[c.id]!==gen[parents[0]]+1||parents.some(id=>gen[id]!==gen[parents[0]]))return;
    familyLinks.push({g:gen[parents[0]],family:parents.slice().sort((a,b)=>a-b).join('-'),parents,child:c.id});
  });
  const inversions=links=>{
    const sorted=links.map(link=>({...link,source:link.parents.reduce((sum,id)=>sum+x[id],0)/link.parents.length,target:x[link.child]}))
      .sort((a,b)=>a.source-b.source||a.target-b.target);
    const targets=[...new Set(sorted.map(link=>link.target))].sort((a,b)=>a-b);
    const rank=new Map(targets.map((target,i)=>[target,i+1])),tree=Array(targets.length+1).fill(0);
    const prefix=i=>{let sum=0;for(;i;i-=i&-i)sum+=tree[i];return sum;};
    let seen=0,total=0;
    for(let i=0;i<sorted.length;){
      let end=i+1;while(end<sorted.length&&sorted[end].source===sorted[i].source)end++;
      for(let j=i;j<end;j++){
        const index=rank.get(sorted[j].target);
        total+=seen-prefix(index);
      }
      for(let j=i;j<end;j++){
        let index=rank.get(sorted[j].target);
        for(;index<tree.length;index+=index&-index)tree[index]++;
        seen++;
      }
      i=end;
    }
    return total;
  };
  const crossingCount=()=>{
    const byGeneration=new Map();
    familyLinks.forEach(link=>{
      if(!byGeneration.has(link.g))byGeneration.set(link.g,[]);
      byGeneration.get(link.g).push(link);
    });
    let count=0;
    byGeneration.forEach(links=>{
      count+=inversions(links);
      const families=new Map();
      links.forEach(link=>{if(!families.has(link.family))families.set(link.family,[]);families.get(link.family).push(link);});
      families.forEach(group=>{count-=inversions(group);});
    });
    return count;
  };
  const placeUnits=(k,units)=>{
    const row=units.flat(),center=row.reduce((sum,p)=>sum+x[p.id],0)/row.length;
    let left=center-(row.length-1)*STEP/2;
    row.forEach(p=>{x[p.id]=left;left+=STEP;});
    rows[k].splice(0,rows[k].length,...row);
  };
  let crossings=crossingCount();
  for(let pass=0;pass<4;pass++){
    let improved=false;
    for(const k of keys){
      const units=partnerGroups[k].map(group=>group.slice())
        .sort((a,b)=>Math.min(...a.map(p=>x[p.id]))-Math.min(...b.map(p=>x[p.id])));
      for(let i=0;i<units.length-1;i++){
        [units[i],units[i+1]]=[units[i+1],units[i]];
        placeUnits(k,units);
        const next=crossingCount();
        if(next<crossings){crossings=next;improved=true;}
        else{
          [units[i],units[i+1]]=[units[i+1],units[i]];
          placeUnits(k,units);
        }
      }
    }
    if(!improved)break;
  }
  }else{
    order.forEach(p=>{x[p.id]=fixedPositions[p.id].x;});
  }
  const off=fixedPositions?0:x[S.rootId],X=p=>x[p.id]-off;
  if(!fixedPositions){prevX={};order.forEach(p=>prevX[p.id]=X(p));}

  /* --- routing --- */
  const unions=[];
  order.forEach(a=>a.partners.filter(id=>visible.has(id)).forEach(bid=>{if(a.id<bid){const b=P(bid),lr=X(a)<=X(b)?[a,b]:[b,a];
    unions.push({l:lr[0],r:lr[1],g:gen[a.id]});}}));
  const fam={};
  order.forEach(c=>{if(!c.parents.length)return;
    const parents=c.parents.filter(id=>visible.has(id));
    if(!parents.length)return;
    const k=parents.slice().sort((m,n)=>m-n).join('-');
    (fam[k]=fam[k]||{parents:parents.map(P),kids:[]}).kids.push(c);});
  const lanes=items=>{items.sort((a,b)=>a.lo-b.lo);const ends=[];
    items.forEach(it=>{let k=ends.findIndex(e=>e<it.lo-8);if(k<0){k=ends.length;ends.push(0);}ends[k]=it.hi;it.lane=k;});
    return ends.length;};
  const y={},rowCenter={},segs=[];let cy=0;
  if(fixedPositions)keys.forEach(k=>{rowCenter[k]=rows[k].reduce((sum,p)=>sum+fixedPositions[p.id].y,0)/rows[k].length;});
  const seg=(x1,y1,x2,y2,grp,c,collapseIds=[],aIds=[],bIds=[],aYIds=aIds,bYIds=bIds,aPort=null,bPort=null,siblingAnchor=false)=>
    segs.push({x1,y1,x2,y2,grp,c:c||'',color:'',collapseIds,aIds,bIds,aYIds,bYIds,aPort,bPort,siblingAnchor});
  const branchIdsForChild=(f,c)=>{
    const ancestors=f.parents.filter(p=>tree.parentOf[p.id]===c.id).map(p=>p.id);
    return ancestors.length?ancestors:[c.id];
  };
  unions.forEach((u,i)=>{u.grp='u'+i;});
  for(const g of keys){
    if(fixedPositions)cy=rowCenter[g];else rowCenter[g]=cy;
    y[g]=cy;const bottom=cy+H/2;
    unions.filter(u=>u.g===g).forEach(u=>{
      const ids=tree.parentOf[u.l.id]===u.r.id?[u.l.id]:tree.parentOf[u.r.id]===u.l.id?[u.r.id]:[];
      seg(X(u.l)+W/2,cy,X(u.r)-W/2,cy,u.grp,'sp',ids,[u.l.id],[u.r.id],undefined,undefined,'right','left');
    });
    const fams=Object.values(fam).filter(f=>gen[f.parents[0].id]===g).map(f=>{
      let grp='f'+f.parents.map(q=>q.id).join('-');
      const u=unions.find(u=>f.parents.includes(u.l)&&f.parents.includes(u.r));
      if(u)grp=u.grp;
      const xs=[...(u?[(X(u.l)+X(u.r))/2]:f.parents.map(X)),...f.kids.map(X)];
      return {f,grp,spouseLine:!!u,lo:Math.min(...xs),hi:Math.max(...xs)};
    });
    const nBar=lanes(fams),base=bottom+14,top=base+Math.max(nBar,1)*10+16;
    fams.forEach(F=>{const by=base+F.lane*10;
      const parentTargets=F.f.parents.filter(p=>F.f.kids.some(c=>tree.parentOf[p.id]===c.id)).map(p=>p.id);
      const targets=parentTargets.length?parentTargets:[...new Set(F.f.kids.flatMap(c=>branchIdsForChild(F.f,c)))];
      const anchorsAt=(x0,prefer)=> {
        const parentsAt=F.f.parents.filter(p=>Math.abs(X(p)-x0)<1).map(p=>p.id);
        const kidsAt=F.f.kids.filter(c=>Math.abs(X(c)-x0)<1).map(c=>c.id);
        return parentsAt.length&&kidsAt.length?(prefer==='parents'?parentsAt:kidsAt)
          :parentsAt.length?parentsAt:kidsAt;
      };
      if(F.f.parents.length===2&&F.spouseLine){
        const parents=F.f.parents.map(p=>p.id),midX=(X(F.f.parents[0])+X(F.f.parents[1]))/2;
        seg(midX,cy,midX,by,F.grp,'fam',targets,parents,parents,parents,[]);
      }else F.f.parents.forEach(p=>seg(X(p),bottom,X(p),by,F.grp,'fam',targets,[p.id],[p.id],[p.id],[],'bottom'));
      seg(F.lo,by,F.hi,by,F.grp,'fam',targets,anchorsAt(F.lo,'parents'),anchorsAt(F.hi,'children'),[],[]);
      F.f.kids.forEach(c=>{
        const childTop=fixedPositions?rowCenter[gen[c.id]]-H/2:top;
        seg(X(c),by,X(c),childTop,F.grp,'fam',branchIdsForChild(F.f,c),[c.id],[c.id],[],[c.id],null,'top');
      });});
    const sib=siblingRoutes.filter(b=>b.g===g).map(b=>({...b,lo:Math.min(...b.members.map(X)),hi:Math.max(...b.members.map(X))}));
    lanes(sib);
    sib.forEach(b=>{
      const by=cy-H/2-14-b.lane*10;
      const members=b.members.slice().sort((a,c)=>X(a)-X(c)),anchorIndex=members.indexOf(b.anchor);
      members.forEach(p=>seg(X(p),cy-H/2,X(p),by,b.group,'sib',p===b.anchor?members.filter(m=>m!==p).map(m=>m.id):[p.id],[p.id],[p.id],[p.id],[],'top',null,p===b.anchor));
      for(let i=0;i<members.length-1;i++){
        const target=i<anchorIndex?members[i]:members[i+1];
        seg(X(members[i]),by,X(members[i+1]),by,b.group,'sib',[target.id],[members[i].id],[members[i+1].id],[],[]);
      }
    });
    sib.forEach(b=>segs.forEach(s=>{if(s.grp===b.group)s.lane=b.lane;}));
    if(!fixedPositions)cy=top+H/2;
  }
  const dy=fixedPositions?0:y[0],pos={},routeOffsets={};
  order.forEach(p=>{
    pos[p.id]=fixedPositions?{x:fixedPositions[p.id].x,y:fixedPositions[p.id].y}:{x:X(p),y:y[gen[p.id]]-dy};
    if(fixedPositions)routeOffsets[p.id]={x:0,y:fixedPositions[p.id].y-rowCenter[gen[p.id]]};
  });
  if(!fixedPositions)segs.forEach(s=>{s.y1-=dy;s.y2-=dy;});
  colorCrossings(segs);
  return {pos,segs,routeOffsets};
}

/* ---------- UI ---------- */
if(typeof document!=='undefined'){
  const $=id=>document.getElementById(id);
  const app=$('app'),panelToggle=$('panelToggle');
  const svg=$('canvas'),view=$('view'),edgesG=$('edges'),nodesG=$('nodes'),nameIn=$('name'),jsonTa=$('json'),coSel=$('coParent');
  for(const key of ['family-tree-v2','family-tree-term-edits-v1','family-tree-prefs-v1']){
    try{localStorage.removeItem(key);}catch(_){}
  }
  try{history.replaceState(null,'',location.pathname+location.hash);}catch(_){}
  const I18N={"pl": {"title": "Kto jest synem kogo?", "showEn": "Pokaż angielskie nazwy", "uiEn": "English interface (interfejs po angielsku)", "theme": "Motyw", "th_basic": "Podstawowy", "th_evergreen": "Boże Narodzenie – choinka", "th_candy": "Boże Narodzenie – cukrowa laska", "th_winter": "Zima – śnieg", "th_hanukkah": "Chanuka", "th_newyear": "Nowy Rok", "fillLabel": "Dodaj pustą osobę dla każdej nazwanej relacji", "lv1": "do stopnia 1 (rodzice, dzieci)", "lv2": "do stopnia 2 (dziadkowie, rodzeństwo)", "lv3": "do stopnia 3 (wujowie, bratankowie)", "lv4": "do stopnia 4 (kuzyni)", "lv5": "do stopnia 5", "lv6": "do stopnia 6 (wszystko)", "fill": "Wypełnij drzewo", "selected": "Wybrana osoba", "name": "Imię", "namePh": "Wpisz imię…", "startIs": "Osoba początkowa to", "man": "Mężczyzna", "woman": "Kobieta", "addRel": "Dodaj krewnego", "father": "+ Ojciec", "mother": "+ Matka", "brother": "+ Brat", "sister": "+ Siostra", "husband": "+ Mąż", "wife": "+ Żona", "son": "+ Syn", "daughter": "+ Córka", "coLabel": "Nowy syn lub córka jest dzieckiem tej osoby oraz:", "nobody": "nikogo więcej (brak drugiego rodzica)", "remove": "Usuń osobę", "share": "Udostępnij", "copyLink": "Kopiuj link", "copied": "Link skopiowany. Każdy, kto go otworzy, zobaczy to drzewo z tymi imionami.", "namesJson": "Imiona jako JSON", "applyJson": "Zastosuj JSON", "copy": "Kopiuj", "download": "Pobierz", "startOver": "Resetuj drzewo", "hintNames": "Każdy wiersz nazywa osobę przez jej relację z osobą początkową, np. <code>\"mother.sister\": \"Xyz\"</code> znaczy „siostra mojej matki ma na imię Xyz”. Słowa: <code>father</code> ojciec, <code>mother</code> matka, <code>brother</code> brat, <code>sister</code> siostra, <code>husband</code> mąż, <code>wife</code> żona, <code>son</code> syn, <code>daughter</code> córka. Drugi brat to <code>brother[2]</code>, druga żona <code>wife[2]</code>. <code>son</code> to syn z pierwszym partnerem, <code>son(2)</code> syn z drugim partnerem, <code>son(0)</code> syn bez drugiego rodzica. Przeciągnij, aby przesunąć drzewo; przewiń, aby powiększyć. Kliknij osobę prawym przyciskiem, aby zmienić nazwę jej relacji lub ją usunąć.", "termsJson": "Nazwy relacji jako JSON", "applyTerms": "Zastosuj nazwy", "defaults": "Przywróć domyślne", "hintTerms": "Każdy wpis podaje staropolską (<code>old</code>) i angielską (<code>en</code>) nazwę jednej relacji, zapisanej literami czytanymi od osoby początkowej: <code>F</code> ojciec, <code>M</code> matka, <code>S</code> syn, <code>D</code> córka, <code>B</code> brat, <code>Z</code> siostra, <code>H</code> mąż, <code>W</code> żona. Zatem <code>MZ</code> to siostra matki. <code>P</code> = dowolny rodzic, <code>C</code> = dowolne dziecko, <code>G</code> = dowolne rodzeństwo, <code>E</code> = małżonek. Gdy podano dwie formy z ♂ / ♀, pokazywana jest ta, która pasuje do osoby początkowej.", "nameKey": "klucz imienia: ", "termCode": "kod relacji: ", "noTerm": " (brak nazwy)", "notPlaced": "Nie udało się umieścić: ", "badJson": "Błędny JSON: ", "ignored": "Pominięte wpisy: ", "confirmReset": "Usunąć wszystkich i zacząć od jednej osoby?", "added": " – liczba dodanych osób.", "allThere": "Wszyscy z tego stopnia są już w drzewie.", "badLink": "Nie udało się odczytać udostępnionego linku.", "ctxTitle": "Nazwa tej relacji", "ctxOld": "Po polsku", "ctxEn": "Po angielsku", "save": "Zapisz", "ctxHint": "Zmienia nazwę dla każdej osoby w tej samej relacji.", "inLaws": "Dodaj też rodziny małżonków (krewni żony lub męża, krewni powinowatych)", "basedOn": "Na podstawie zestawienia:", "print": "Drukuj na A4 (poziomo)"}, "en": {"title": "Who is whose son?", "showEn": "Show English names", "uiEn": "English interface", "theme": "Theme", "th_basic": "Basic", "th_evergreen": "Christmas – evergreen", "th_candy": "Christmas – candy cane", "th_winter": "Winter – snow", "th_hanukkah": "Hanukkah", "th_newyear": "New Year", "fillLabel": "Add an empty person for every named relation", "lv1": "up to level 1 (parents, children)", "lv2": "up to level 2 (grandparents, siblings)", "lv3": "up to level 3 (uncles, nephews)", "lv4": "up to level 4 (cousins)", "lv5": "up to level 5", "lv6": "up to level 6 (everything)", "fill": "Fill tree", "selected": "Selected person", "name": "Name", "namePh": "Type a name…", "startIs": "Starting person is", "man": "Man", "woman": "Woman", "addRel": "Add a relative", "father": "+ Father", "mother": "+ Mother", "brother": "+ Brother", "sister": "+ Sister", "husband": "+ Husband", "wife": "+ Wife", "son": "+ Son", "daughter": "+ Daughter", "coLabel": "New son or daughter is a child of this person and:", "nobody": "nobody else (no other parent)", "remove": "Remove person", "share": "Share", "copyLink": "Copy share link", "copied": "Link copied. Anyone opening it sees this tree with these names.", "namesJson": "Names as JSON", "applyJson": "Apply JSON", "copy": "Copy", "download": "Download", "startOver": "Reset tree", "hintNames": "Each line names a person by how they are related to the starting person, e.g. <code>\"mother.sister\": \"Xyz\"</code> means \"my mother's sister is called Xyz\". A second brother is <code>brother[2]</code>, a second wife <code>wife[2]</code>. <code>son</code> is a son with the first partner, <code>son(2)</code> a son with the second partner, <code>son(0)</code> a son with no other parent. Drag to move the tree, scroll to zoom. Right-click a person to rename their relation or remove them.", "termsJson": "Relation terms as JSON", "applyTerms": "Apply terms", "defaults": "Restore defaults", "hintTerms": "Each entry gives the old Polish (<code>old</code>) and English (<code>en</code>) name for one relation, written as letters read from the starting person: <code>F</code> father, <code>M</code> mother, <code>S</code> son, <code>D</code> daughter, <code>B</code> brother, <code>Z</code> sister, <code>H</code> husband, <code>W</code> wife. So <code>MZ</code> is mother's sister. <code>P</code> = either parent, <code>C</code> = any child, <code>G</code> = any sibling, <code>E</code> = spouse. Where two forms are given with ♂ / ♀, the one matching the starting person is shown.", "nameKey": "names key: ", "termCode": "term code: ", "noTerm": " (no term defined)", "notPlaced": "Could not place: ", "badJson": "Invalid JSON: ", "ignored": "Ignored entries: ", "confirmReset": "Remove everyone and start again with one person?", "added": " people added.", "allThere": "Everyone for this level is already in the tree.", "badLink": "The shared link could not be read.", "ctxTitle": "Name of this relation", "ctxOld": "Polish", "ctxEn": "English", "save": "Save", "ctxHint": "Changes the name for everyone in this same relation.", "inLaws": "Also add the families of spouses (wife's or husband's relatives, in-laws' relatives)", "basedOn": "Based on the table:", "print": "Print on A4 (landscape)"}};
  I18N.pl.treeData='Dane drzewa (JSON)';I18N.en.treeData='Family tree data (JSON)';
  I18N.pl.ctxHide='Ukryj osobę';I18N.en.ctxHide='Hide person';
  I18N.pl.hintNames=I18N.pl.hintNames.replace('Kliknij osobę prawym przyciskiem, aby zmienić nazwę jej relacji lub ją usunąć.','Kliknij osobę prawym przyciskiem, aby zmienić nazwę jej relacji, ukryć osobę lub ją usunąć.');
  I18N.en.hintNames=I18N.en.hintNames.replace('Right-click a person to rename their relation or remove them.','Right-click a person to rename their relation, hide them or remove them.');
  I18N.pl.importJson='Importuj JSON';I18N.en.importJson='Import JSON';
  I18N.pl.exportJson='Eksportuj JSON';I18N.en.exportJson='Export JSON';
  I18N.pl.importGed='Importuj GEDCOM';I18N.en.importGed='Import GEDCOM';
  I18N.pl.exportGed='Eksportuj GEDCOM';I18N.en.exportGed='Export GEDCOM';
  I18N.pl.gedImported='Wczytano osób z pliku GEDCOM: ';I18N.en.gedImported='People loaded from the GEDCOM file: ';
  I18N.pl.gedDropped=' Pominięto osoby niepołączone z resztą rodziny: ';I18N.en.gedDropped=' Skipped people not connected to the rest of the family: ';
  I18N.pl.badGed='Nie można wczytać pliku GEDCOM: ';I18N.en.badGed='Could not load the GEDCOM file: ';
  I18N.pl.gedHint='GEDCOM (.ged) to format programów genealogicznych. Przenoszone są imiona i nazwiska, płeć oraz powiązania rodzinne; daty, miejsca i notatki są pomijane. Import zastępuje obecne drzewo.';
  I18N.en.gedHint='GEDCOM (.ged) is the format used by genealogy programs. Names, sex and family links are carried over; dates, places and notes are left out. Importing replaces the current tree.';
  I18N.pl.privacyHint='Drzewo jest przechowywane tylko w tej karcie i nie jest wysyłane ani zapisywane automatycznie. Zachowaj kopię przyciskiem „Eksportuj JSON”.';
  I18N.en.privacyHint='The tree stays in this tab and is not sent or saved automatically. Save a copy with “Export JSON”.';
  I18N.pl.panelCollapse='Zwiń panel';I18N.en.panelCollapse='Collapse panel';
  I18N.pl.multiSelectTitle='Zaznaczanie wielu osób';
  I18N.pl.multiSelectHint='Przytrzymaj Shift podczas klikania osób, aby dodać je do zaznaczenia lub je z niego usunąć.';
  I18N.en.multiSelectTitle='Selecting multiple people';
  I18N.en.multiSelectHint='Hold Shift while clicking people to add them to or remove them from the selection.';
  I18N.pl.moveHint='Przeciągnij zaznaczoną osobę, aby przesunąć grupę po siatce 20 px; łączniki mają załamania 90°. Puste miejsce przesuwa całe drzewo.';
  I18N.en.moveHint='Drag a selected person to move the group on a 20 px grid; connectors use 90° bends. Drag empty space to pan the whole tree.';
  I18N.pl.panelExpand='Pokaż panel';I18N.en.panelExpand='Show panel';
  I18N.pl.collapseBranch='Zwiń gałąź';I18N.en.collapseBranch='Collapse branch';
  I18N.pl.expandBranch='Rozwiń gałąź';I18N.en.expandBranch='Expand branch';
  I18N.pl.branchHint='Przeciągnij krawędź, aby przesunąć drzewo; kliknij ją prawym przyciskiem, aby zwinąć gałąź. Zwinięte gałęzie rozwiniesz z listy poniżej.';
  I18N.en.branchHint='Drag an edge to pan the tree; right-click it to collapse a branch. Expand collapsed branches from the list below.';
  I18N.pl.collapsedBranches='Zwinięte gałęzie';I18N.en.collapsedBranches='Collapsed branches';
  I18N.pl.redrawTree='Przerysuj drzewo';I18N.en.redrawTree='Redraw tree';
  I18N.pl.loadAllRelations='Dodaj relacje z tabeli (do 6. stopnia)';
  I18N.en.loadAllRelations='Add table relationships (up to level 6)';
  I18N.pl.loadAllRelationsHint='Dodaje brakujące osoby z tabeli, także powinowatych. Nie usuwa obecnych osób.';
  I18N.en.loadAllRelationsHint='Adds missing people from the table, including in-laws. Existing people are kept.';
  I18N.pl.allRelationsAdded='Dodano brakujących osób: ';
  I18N.en.allRelationsAdded='Missing people added: ';
  I18N.pl.allRelationsExisting='Wszystkie osoby z tabeli są już w drzewie.';
  I18N.en.allRelationsExisting='All table relationships are already in the tree.';
  I18N.pl.pageVersion='Wersja strony';I18N.en.pageVersion='Page version';
  I18N.pl.famColors='Kolory rodzin: dzieci łączą kolory rodziców (♀ = kobieta)';
  I18N.en.famColors='Family colours: children blend their parents (♀ = woman)';
  Object.assign(I18N.pl,{variant:'Wersja nazw',v_mixed:'Mieszana',v_modern:'Współczesna',v_old:'Staropolska'});
  Object.assign(I18N.en,{variant:'Polish naming version',v_mixed:'Mixed',v_modern:'Modern',v_old:'Old Polish'});
  let lang='pl';
  const tr=k=>I18N[lang][k]||I18N.en[k]||k;
  const updatePanelToggle=()=>{
    const expanded=panelToggle.getAttribute('aria-expanded')==='true';
    const label=tr(expanded?'panelCollapse':'panelExpand');
    panelToggle.textContent=expanded?'›':'‹';
    panelToggle.setAttribute('aria-label',label);
    panelToggle.title=label;
  };
  function applyLang(){
    document.documentElement.lang=lang;document.title=tr('title');
    document.querySelectorAll('[data-i18n]').forEach(e=>{e.textContent=tr(e.dataset.i18n);});
    document.querySelectorAll('[data-i18n-html]').forEach(e=>{e.innerHTML=tr(e.dataset.i18nHtml);});
    document.querySelectorAll('[data-i18n-ph]').forEach(e=>{e.placeholder=tr(e.dataset.i18nPh);});
    $('version').textContent=tr('pageVersion')+': '+document.lastModified;
    updatePanelToggle();
    ['fmsg','msg','tmsg'].forEach(id=>{$(id).textContent='';});
  }
  let T={x:0,y:0,k:1},coFor=null,showEn=true;
  let renderedPos={},renderedOffsets={},renderedSegs=[],renderedTreeSignature=null,renderedVisibleSignature=null;
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const applyView=()=>view.setAttribute('transform',`translate(${T.x},${T.y}) scale(${T.k})`);
  const routeAroundNodes=(start,end,excluded,startIds,endIds,routedLines,group,startSide,endSide)=>{
    const NODE_CLEARANCE=4;
    const gridFloor=value=>Math.floor(value/ROUTE_GRID)*ROUTE_GRID;
    const gridCeil=value=>Math.ceil(value/ROUTE_GRID)*ROUTE_GRID;
    const gridRound=value=>Math.round(value/ROUTE_GRID)*ROUTE_GRID;
    const onRouteGrid=value=>Math.abs(value-gridRound(value))<0.001;
    const boxes=Object.entries(renderedPos).map(([id,p])=>{
      const pad=excluded.has(+id)?0:NODE_CLEARANCE;
      return {id:+id,left:p.x-W/2-pad,right:p.x+W/2+pad,top:p.y-H/2-pad,bottom:p.y+H/2+pad};
    });
    // Even the highest-priority line crossing is 1,250x cheaper than entering a node.
    const ROUTE_REVERSAL_PENALTY=1000000,NODE_CROSS_PENALTY=1000000000,PORT_SIDE_PENALTY=1000000000000,
      TURN_PENALTY=GRID/2,PORT_STUB=10,LEVEL_DEVIATION_PENALTY=1000000,
      OPEN_SPACE_TARGET=60,OPEN_SPACE_PENALTY=200;
    const sameLevel=Math.abs(start[1]-end[1])<0.5;
    const levelPenalty=(a,b)=>{
      if(!sameLevel)return 0;
      const length=Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
      const offLevel=a[1]===b[1]?(a[1]===start[1]?0:length):Math.abs(a[1]-b[1]);
      return offLevel*LEVEL_DEVIATION_PENALTY;
    };
    const portLevelPenalty=(port,anchor)=>sameLevel?Math.abs(port[1]-anchor[1])*LEVEL_DEVIATION_PENALTY:0;
    const pointBlocked=(point,allowed,includeAllowed=false)=>boxes.some(r=>(includeAllowed||!allowed.has(r.id))&&
      point[0]>r.left&&point[0]<r.right&&point[1]>r.top&&point[1]<r.bottom);
    const crossesBox=(a,b,r)=>a[1]===b[1]
        ?a[1]>r.top&&a[1]<r.bottom&&Math.max(Math.min(a[0],b[0]),r.left)<Math.min(Math.max(a[0],b[0]),r.right)
        :a[0]>r.left&&a[0]<r.right&&Math.max(Math.min(a[1],b[1]),r.top)<Math.min(Math.max(a[1],b[1]),r.bottom);
    const boundarySpaces={top:new Map(),bottom:new Map(),left:new Map(),right:new Map()};
    const addBoundarySpace=(side,coordinate,box,gap)=>{
      const entries=boundarySpaces[side].get(coordinate)||[];
      entries.push({box,gap});
      boundarySpaces[side].set(coordinate,entries);
    };
    boxes.forEach(box=>{
      if(excluded.has(box.id))return;
      const neighbors=boxes.filter(other=>other.id!==box.id&&!excluded.has(other.id));
      const overlapX=other=>Math.max(box.left,other.left)<Math.min(box.right,other.right);
      const overlapY=other=>Math.max(box.top,other.top)<Math.min(box.bottom,other.bottom);
      const top=gridFloor(box.top),bottom=gridCeil(box.bottom),left=gridFloor(box.left),right=gridCeil(box.right);
      const above=Math.max(...neighbors.filter(other=>gridCeil(other.bottom)<=top&&overlapX(other)).map(other=>gridCeil(other.bottom)),-Infinity);
      const below=Math.min(...neighbors.filter(other=>gridFloor(other.top)>=bottom&&overlapX(other)).map(other=>gridFloor(other.top)),Infinity);
      const leftSpace=Math.max(...neighbors.filter(other=>gridCeil(other.right)<=left&&overlapY(other)).map(other=>gridCeil(other.right)),-Infinity);
      const rightSpace=Math.min(...neighbors.filter(other=>gridFloor(other.left)>=right&&overlapY(other)).map(other=>gridFloor(other.left)),Infinity);
      addBoundarySpace('top',top,box,above===-Infinity?OPEN_SPACE_TARGET:top-above);
      addBoundarySpace('bottom',bottom,box,below===Infinity?OPEN_SPACE_TARGET:below-bottom);
      addBoundarySpace('left',left,box,leftSpace===-Infinity?OPEN_SPACE_TARGET:left-leftSpace);
      addBoundarySpace('right',right,box,rightSpace===Infinity?OPEN_SPACE_TARGET:rightSpace-right);
    });
    const openSpacePenalty=(a,b)=>{
      const horizontal=a[1]===b[1],length=Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
      if(!length)return 0;
      let penalty=0;
      const addPenalty=(side,coordinate,from,to)=>{
        boundarySpaces[side].get(coordinate)?.forEach(({box,gap})=>{
          const boxFrom=horizontal?box.left:box.top,boxTo=horizontal?box.right:box.bottom;
          if(Math.max(from,boxFrom)<Math.min(to,boxTo))
            penalty+=Math.max(0,OPEN_SPACE_TARGET-gap)*OPEN_SPACE_PENALTY*length/GRID;
        });
      };
      if(horizontal){
        const from=Math.min(a[0],b[0]),to=Math.max(a[0],b[0]);
        addPenalty('top',a[1],from,to);
        addPenalty('bottom',a[1],from,to);
      }else{
        const from=Math.min(a[1],b[1]),to=Math.max(a[1],b[1]);
        addPenalty('left',a[0],from,to);
        addPenalty('right',a[0],from,to);
      }
      return penalty;
    };
    const nodeCrossings=(a,b)=>boxes.reduce((n,r)=>n+(crossesBox(a,b,r)?1:0),0);
    const crossesAnchor=(a,b)=>boxes.some(r=>excluded.has(r.id)&&crossesBox(a,b,r));
    const crossesAnyAnchor=points=>points.slice(1).some((p,i)=>crossesAnchor(points[i],p));
    const routePenalty=(points)=>points.slice(1).reduce((sum,p,i)=>
      sum+nodeCrossings(points[i],p)*NODE_CROSS_PENALTY+openSpacePenalty(points[i],p),0);
    const reversalPenalty=points=>{
      let horizontal=0,vertical=0,penalty=0;
      points.slice(1).forEach((point,i)=>{
        const previous=points[i];
        if(previous[1]===point[1]&&previous[0]!==point[0]){
          const direction=point[0]>previous[0]?1:2;
          if(horizontal&&horizontal!==direction)penalty+=ROUTE_REVERSAL_PENALTY;
          horizontal=direction;
        }else if(previous[0]===point[0]&&previous[1]!==point[1]){
          const direction=point[1]>previous[1]?3:4;
          if(vertical&&vertical!==direction)penalty+=ROUTE_REVERSAL_PENALTY;
          vertical=direction;
        }
      });
      return penalty;
    };
    const routeCost=points=>points.slice(1).reduce((sum,p,i)=>{
      const a=points[i],length=Math.abs(a[0]-p[0])+Math.abs(a[1]-p[1]);
      const prev=i?points[i-1]:null,turned=prev&&((prev[0]===a[0])!==(a[0]===p[0]));
      return sum+length+(turned?TURN_PENALTY:0)+levelPenalty(a,p);
    },0)+routePenalty(points)+reversalPenalty(points);
    const facingSpousePorts=(startSide==='right'&&endSide==='left')||(startSide==='left'&&endSide==='right');
    const spouseStub=facingSpousePorts?Math.floor(Math.min(PORT_STUB,Math.max(0,Math.abs(end[0]-start[0])/3))/ROUTE_GRID)*ROUTE_GRID:PORT_STUB;
    const stubLength=(side,isStart)=>facingSpousePorts&&side===(isStart?startSide:endSide)?spouseStub:PORT_STUB;
    const outward=(point,side,stub=PORT_STUB)=>{
      if(side==='top')return [point[0],stub<PORT_STUB?point[1]-stub:gridFloor(point[1]-NODE_CLEARANCE)];
      if(side==='bottom')return [point[0],stub<PORT_STUB?point[1]+stub:gridCeil(point[1]+NODE_CLEARANCE)];
      if(side==='left')return [stub<PORT_STUB?point[0]-stub:gridFloor(point[0]-NODE_CLEARANCE),point[1]];
      if(side==='right')return [stub<PORT_STUB?point[0]+stub:gridCeil(point[0]+NODE_CLEARANCE),point[1]];
      if(onRouteGrid(point[0]))return [point[0],gridRound(point[1])];
      if(onRouteGrid(point[1]))return [gridRound(point[0]),point[1]];
      return [gridRound(point[0]),gridRound(point[1])];
    };
    const ports=(point,ids,side)=>{
      const allowed=new Set(ids.map(Number)),candidates=[];
      const sides=['top','bottom','left','right'];
      const preferredSides=side==='horizontal'?['left','right']:side?[side]:sides;
      // Compare edge choices from each node center, with relationship-specific penalties for wrong sides.
      const insideAnchor=ids.some(id=>{
        const p=renderedPos[id];return p&&point[0]>p.x-W/2&&point[0]<p.x+W/2&&point[1]>p.y-H/2&&point[1]<p.y+H/2;
      });
      if(!side&&!insideAnchor&&!pointBlocked(point,allowed))return [{point,side:null,penalty:0,distance:0}];
      ids.forEach(id=>{
        const p=renderedPos[id];if(!p)return;
        const left=p.x-W/2,right=p.x+W/2,top=p.y-H/2,bottom=p.y+H/2;
        if(!side)candidates.push(
          {point:[left,p.y],side:null,penalty:0,distance:W/2},
          {point:[right,p.y],side:null,penalty:0,distance:W/2},
          {point:[p.x,top],side:null,penalty:0,distance:H/2},
          {point:[p.x,bottom],side:null,penalty:0,distance:H/2}
        );
        else sides.forEach(portSide=>{
          const penalty=preferredSides.includes(portSide)?0:PORT_SIDE_PENALTY;
          if(portSide==='top'||portSide==='bottom'){
            const y=portSide==='top'?top:bottom,xs=[p.x,left,right];
            boxes.forEach(r=>xs.push(Math.max(left,Math.min(right,r.left)),Math.max(left,Math.min(right,r.right))));
            xs.forEach(x=>candidates.push({point:[x,y],side:portSide,penalty,distance:Math.abs(x-p.x)+Math.abs(y-p.y)}));
          }else{
            const x=portSide==='left'?left:right,ys=[p.y,top,bottom];
            boxes.forEach(r=>ys.push(Math.max(top,Math.min(bottom,r.top)),Math.max(top,Math.min(bottom,r.bottom))));
            ys.forEach(y=>candidates.push({point:[x,y],side:portSide,penalty,distance:Math.abs(x-p.x)+Math.abs(y-p.y)}));
          }
        });
      });
      if(!side)boxes.forEach(r=>{
        const x=Math.max(r.left,Math.min(point[0],r.right)),y=Math.max(r.top,Math.min(point[1],r.bottom));
        candidates.push(...[[r.left,y],[r.right,y],[x,r.top],[x,r.bottom]].map(candidate=>({
          point:candidate,side:null,penalty:0,distance:Math.abs(candidate[0]-point[0])+Math.abs(candidate[1]-point[1])
        })));
      });
      candidates.sort((a,b)=>a.penalty-b.penalty||
        a.distance-b.distance);
      const unique=new Map();
      candidates.forEach(candidate=>{
        const key=`${candidate.point[0]},${candidate.point[1]}`;
        if(!unique.has(key))unique.set(key,candidate);
      });
      const valid=[...unique.values()].filter(candidate=>!pointBlocked(candidate.point,allowed,true)&&
        (!candidate.side||((candidate.side==='top'||candidate.side==='bottom')
          ?onRouteGrid(candidate.point[0]):onRouteGrid(candidate.point[1]))));
      if(side)return sides.flatMap(portSide=>valid.filter(candidate=>candidate.side===portSide)
        .slice(0,preferredSides.includes(portSide)?3:1));
      return valid.slice(0,8);
    };
    const startCandidates=ports(start,startIds,startSide),endCandidates=ports(end,endIds,endSide);
    if(!startCandidates.length||!endCandidates.length)throw new Error('Could not find a connector port outside node bounds');
    let bestSimpleRoute=null,bestSimpleCost=Infinity,bestSimplePortPenalty=Infinity;
    startCandidates.forEach(candidateStart=>endCandidates.forEach(candidateEnd=>{
      const routeStart=outward(candidateStart.point,candidateStart.side,stubLength(candidateStart.side,true));
      const routeEnd=outward(candidateEnd.point,candidateEnd.side,stubLength(candidateEnd.side,false));
      const buildRoute=route=>[
        ...((candidateStart.side||candidateStart.point[0]!==routeStart[0]||candidateStart.point[1]!==routeStart[1])
          ?[candidateStart.point]:[]),...route,
        ...((candidateEnd.side||candidateEnd.point[0]!==routeEnd[0]||candidateEnd.point[1]!==routeEnd[1])
          ?[candidateEnd.point]:[])
      ].filter((p,i,points)=>i===0||p[0]!==points[i-1][0]||p[1]!==points[i-1][1]);
      if(routeStart[0]===routeEnd[0]&&routeStart[1]===routeEnd[1]){
        if(candidateEnd.side)return;
        const route=buildRoute([routeStart]),cost=routeCost(route)+
          candidateStart.distance+candidateEnd.distance+
          candidateStart.penalty+candidateEnd.penalty+
          portLevelPenalty(candidateStart.point,start)+portLevelPenalty(candidateEnd.point,end);
        if(cost<bestSimpleCost){bestSimpleRoute=route;bestSimpleCost=cost;bestSimplePortPenalty=candidateStart.penalty+candidateEnd.penalty;}
        return;
      }
      const direct=routeStart[0]===routeEnd[0]||routeStart[1]===routeEnd[1]?[[routeStart,routeEnd]]:[];
      const elbows=[[routeStart,[routeEnd[0],routeStart[1]],routeEnd],
        [routeStart,[routeStart[0],routeEnd[1]],routeEnd]];
      [...direct,...elbows].forEach(innerRoute=>{
        const route=buildRoute(innerRoute);
        if(crossesAnyAnchor(route))return;
        const cost=routeCost(route)+candidateStart.distance+candidateEnd.distance+
          candidateStart.penalty+candidateEnd.penalty+
          portLevelPenalty(candidateStart.point,start)+portLevelPenalty(candidateEnd.point,end);
        if(cost<bestSimpleCost){bestSimpleRoute=route;bestSimpleCost=cost;bestSimplePortPenalty=candidateStart.penalty+candidateEnd.penalty;}
      });
    }));
    if(bestSimpleRoute&&bestSimplePortPenalty===0&&
      !bestSimpleRoute.slice(1).some((p,i)=>nodeCrossings(bestSimpleRoute[i],p)))return bestSimpleRoute;
    const linePoints=routedLines.flatMap(line=>[line.a,line.b]);
    const startOptions=startCandidates.map(port=>{
      const point=outward(port.point,port.side,stubLength(port.side,true));
      return {port:port.point,side:port.side,point,offset:port.distance+
        Math.abs(port.point[0]-point[0])+Math.abs(port.point[1]-point[1])+routePenalty([port.point,point])+port.penalty+
        portLevelPenalty(port.point,start)+levelPenalty(port.point,point)};
    });
    const endOptions=endCandidates.map(port=>{
      const point=outward(port.point,port.side,stubLength(port.side,false));
      return {port:port.point,side:port.side,point,offset:port.distance+
        Math.abs(port.point[0]-point[0])+Math.abs(port.point[1]-point[1])+routePenalty([port.point,point])+port.penalty+
        portLevelPenalty(port.point,end)+levelPenalty(port.point,point)};
    });
    const portPoints=[...startOptions,...endOptions].map(option=>option.point);
    const minX=gridFloor(Math.min(...portPoints.map(p=>p[0]),...boxes.map(b=>b.left),...linePoints.map(p=>p[0]))-GRID);
    const maxX=gridCeil(Math.max(...portPoints.map(p=>p[0]),...boxes.map(b=>b.right),...linePoints.map(p=>p[0]))+GRID);
    const minY=gridFloor(Math.min(...portPoints.map(p=>p[1]),...boxes.map(b=>b.top),...linePoints.map(p=>p[1]))-GRID);
    const maxY=gridCeil(Math.max(...portPoints.map(p=>p[1]),...boxes.map(b=>b.bottom),...linePoints.map(p=>p[1]))+GRID);
    const xs=[...new Set([...portPoints.map(p=>p[0]),minX,maxX,...boxes.flatMap(b=>[gridFloor(b.left),gridCeil(b.right)]),
      ...linePoints.map(p=>gridRound(p[0]))])].sort((a,b)=>a-b);
    const ys=[...new Set([...portPoints.map(p=>p[1]),minY,maxY,...boxes.flatMap(b=>[gridFloor(b.top),gridCeil(b.bottom)]),
      ...linePoints.map(p=>gridRound(p[1]))])].sort((a,b)=>a-b);
    const nx=xs.length,vertex=(x,y)=>y*nx+x,point=(v)=>[xs[v%nx],ys[Math.floor(v/nx)]];
    const edges=Array.from({length:nx*ys.length},()=>[]);
    const direction=(start,end)=>start[1]===end[1]?(end[0]>start[0]?1:2):(end[1]>start[1]?3:4);
    const connect=(a,b)=>{
      const from=point(a),to=point(b),length=Math.abs(from[0]-to[0])+Math.abs(from[1]-to[1]);
      if(crossesAnchor(from,to))return;
      const nodes=nodeCrossings(from,to),penalty=nodes*NODE_CROSS_PENALTY+openSpacePenalty(from,to);
      edges[a].push({to:b,dir:direction(from,to),length,penalty,nodes});
      edges[b].push({to:a,dir:direction(to,from),length,penalty,nodes});
    };
    for(let y=0;y<ys.length;y++)for(let x=0;x<nx-1;x++)connect(vertex(x,y),vertex(x+1,y));
    for(let y=0;y<ys.length-1;y++)for(let x=0;x<nx;x++)connect(vertex(x,y),vertex(x,y+1));
    const startVertices=startOptions.map(option=>({
      ...option,vertex:vertex(xs.indexOf(option.point[0]),ys.indexOf(option.point[1]))
    }));
    const endOffsets=new Map(endOptions.map(option=>[
      vertex(xs.indexOf(option.point[0]),ys.indexOf(option.point[1])),option
    ]));
    const search=allowNodeCrossings=>{
      const availableEnds=new Map([...endOffsets].filter(([,option])=>
        allowNodeCrossings||nodeCrossings(option.port,option.point)===0));
      if(!availableEnds.size)return null;
      const availableEndOptions=[...availableEnds.values()];
      const heuristic=p=>Math.min(...availableEndOptions.map(option=>
        Math.abs(p[0]-option.point[0])+Math.abs(p[1]-option.point[1])+option.offset));
      const stateFor=(v,dir,horizontal,vertical)=>v*125+dir*25+horizontal*5+vertical;
      const states=edges.length*125,dist=new Float64Array(states).fill(Infinity),prev=new Int32Array(states).fill(-1),heap=[];
      const push=item=>{
        heap.push(item);let i=heap.length-1;
        while(i){const parent=(i-1)>>1;if(heap[parent].score<=item.score)break;heap[i]=heap[parent];i=parent;}
        heap[i]=item;
      };
      const pop=()=>{
        const first=heap[0],last=heap.pop();
        if(heap.length){let i=0;while(i*2+1<heap.length){let child=i*2+1;
          if(child+1<heap.length&&heap[child+1].score<heap[child].score)child++;
          if(heap[child].score>=last.score)break;heap[i]=heap[child];i=child;}heap[i]=last;}
        return first;
      };
      startVertices.forEach(({vertex:startV,offset,port,point:startPoint})=>{
        if(!allowNodeCrossings&&nodeCrossings(port,startPoint)>0)return;
        const initialDir=port[0]===startPoint[0]&&port[1]===startPoint[1]?0:direction(port,startPoint);
        const initialHorizontal=initialDir&&initialDir<=2?initialDir:0;
        const initialVertical=initialDir>=3?initialDir:0;
        const initial=stateFor(startV,initialDir,initialHorizontal,initialVertical);
        if(offset>=dist[initial])return;
        const p=point(startV);dist[initial]=offset;
        push({state:initial,cost:offset,score:offset+heuristic(p)});
      });
      let finish=-1,finishCost=Infinity;
      while(heap.length){
        if(heap[0].score>=finishCost)break;
        const current=pop();if(current.cost!==dist[current.state])continue;
        const at=Math.floor(current.state/125),stateDetails=current.state%125;
        const dir=Math.floor(stateDetails/25),horizontal=Math.floor(stateDetails%25/5),vertical=stateDetails%5;
        const endOption=availableEnds.get(at);
        if(endOption){
          const endPoint=point(at),endDir=endOption.port[0]===endPoint[0]&&endOption.port[1]===endPoint[1]
            ?0:direction(endPoint,endOption.port);
          const reversal=endDir&&(endDir<=2?horizontal&&horizontal!==endDir:vertical&&vertical!==endDir)
            ?ROUTE_REVERSAL_PENALTY:0;
          const turned=endDir&&dir&&((dir<=2)!==(endDir<=2));
          const cost=current.cost+endOption.offset+reversal+(turned?TURN_PENALTY:0);
          if(cost<finishCost){finish=current.state;finishCost=cost;}
        }
        edges[at].forEach(edge=>{
          if(!allowNodeCrossings&&edge.nodes)return;
          const nextHorizontal=edge.dir<=2?edge.dir:horizontal;
          const nextVertical=edge.dir>=3?edge.dir:vertical;
          const reversal=edge.dir<=2
            ?horizontal&&horizontal!==edge.dir
            :vertical&&vertical!==edge.dir;
          const state=stateFor(edge.to,edge.dir,nextHorizontal,nextVertical),p=point(edge.to);
          const turned=dir&&((dir<=2)!==(edge.dir<=2));
          const cost=current.cost+edge.length+edge.penalty+(reversal?ROUTE_REVERSAL_PENALTY:0)+
            (turned?TURN_PENALTY:0)+levelPenalty(point(at),p);
          if(cost>=dist[state])return;
          dist[state]=cost;prev[state]=current.state;
          push({state,cost,score:cost+heuristic(p)});
        });
      }
      if(finish<0)return null;
      const path=[];
      for(let state=finish;state!==-1;state=prev[state])path.push(point(Math.floor(state/125)));
      return path.reverse();
    };
    // Keep routes node-free whenever possible; use the weighted fallback only when blocked.
    const path=search(false)||search(true);
    if(!path)throw new Error('Could not route connector around nodes');
    const firstVertex=vertex(xs.indexOf(path[0][0]),ys.indexOf(path[0][1]));
    const lastVertex=vertex(xs.indexOf(path[path.length-1][0]),ys.indexOf(path[path.length-1][1]));
    const firstOption=startVertices.find(option=>option.vertex===firstVertex),lastOption=endOffsets.get(lastVertex);
    const fullPath=[
      ...(firstOption.side||firstOption.port[0]!==path[0][0]||firstOption.port[1]!==path[0][1]?[firstOption.port]:[]),
      ...path,
      ...(lastOption.side||lastOption.port[0]!==path[path.length-1][0]||lastOption.port[1]!==path[path.length-1][1]?[lastOption.port]:[])
    ];
    return fullPath.filter((p,i)=>i===0||i===fullPath.length-1||
      !((p[0]===fullPath[i-1][0]&&p[0]===fullPath[i+1][0]&&(p[1]-fullPath[i-1][1])*(fullPath[i+1][1]-p[1])>0)||
        (p[1]===fullPath[i-1][1]&&p[1]===fullPath[i+1][1]&&(p[0]-fullPath[i-1][0])*(fullPath[i+1][0]-p[0])>0)));
  };
  const segmentPoint=(x,y,xIds,yIds,extra={})=>{
    let dx=0,dy=0;
    xIds.forEach(id=>{
      const saved=renderedOffsets[id]||{x:0,y:0},moving=extra[id]||{x:0,y:0};
      dx+=saved.x+moving.x;
    });
    yIds.forEach(id=>{
      const saved=renderedOffsets[id]||{x:0,y:0},moving=extra[id]||{x:0,y:0};
      dy+=saved.y+moving.y;
    });
    return [x+(xIds.length?dx/xIds.length:0),y+(yIds.length?dy/yIds.length:0)];
  };
  const segmentRoute=(s,extra={},routedLines=[])=>{
    let a=segmentPoint(s.x1,s.y1,s.aIds,s.aYIds,extra),b=segmentPoint(s.x2,s.y2,s.bIds,s.bYIds,extra),
      aPort=s.aPort,bPort=s.bPort;
    if(s.c==='sp'&&s.aIds.length&&s.bIds.length){
      const aPos=renderedPos[s.aIds[0]],bPos=renderedPos[s.bIds[0]];
      if(aPos&&bPos){
        const aIsLeft=aPos.x<=bPos.x;
        a=[aPos.x+(aIsLeft?W/2:-W/2),aPos.y];
        b=[bPos.x+(aIsLeft?-W/2:W/2),bPos.y];
        aPort=aIsLeft?'right':'left';bPort=aIsLeft?'left':'right';
      }
    }
    return routeAroundNodes(a,b,new Set([...s.aIds,...s.bIds]),s.aIds,s.bIds,routedLines,s.grp,aPort,bPort);
  };
    const routeSegments=(segs,extra={})=>{
    const routedLines=[];
    const end=(s,n)=>segmentPoint(s['x'+n],s['y'+n],
      n===1?s.aIds:s.bIds,n===1?s.aYIds:s.bYIds,extra);
    /* a straight line that runs through nobody's card */
    const clear=(a,b)=>(a[0]===b[0]||a[1]===b[1])&&!Object.values(renderedPos).some(p=>
      Math.max(a[0],b[0])>p.x-W/2+0.5&&Math.min(a[0],b[0])<p.x+W/2-0.5&&
      Math.max(a[1],b[1])>p.y-H/2+0.5&&Math.min(a[1],b[1])<p.y+H/2-0.5);
    const stemsOf=bar=>segs.filter(v=>v.grp===bar.grp&&v.c===bar.c&&v.x1===v.x2&&
      (v.y1===bar.y1||v.y2===bar.y1));
    /* the family lane follows the parents */
    const laneY=bar=>segmentPoint(0,bar.y1,[],
      stemsOf(bar).filter(v=>v.y2===bar.y1).flatMap(v=>v.aIds),extra)[1];

    /* true when no line of another group already runs along a-b */
    const free=(a,b,grp)=>{
      const i=a[1]===b[1]?0:1,j=1-i;
      return !routedLines.some(l=>l.group!==grp&&l.a[j]===l.b[j]&&Math.abs(l.a[j]-a[j])<8&&
        Math.min(Math.max(a[i],b[i]),Math.max(l.a[i],l.b[i]))-Math.max(Math.min(a[i],b[i]),Math.min(l.a[i],l.b[i]))>1);
    };
    const buses=new Map();

    return segs.map(s=>{
      const path=r=>{
        for(let i=1;i<r.length;i++)
          routedLines.push({a:r[i-1],b:r[i],group:s.grp,priority:1});
        return r.map((p,i)=>`${i?'L':'M'}${p[0]},${p[1]}`).join('');
      };

      /* siblings: the bar runs in the gap above the lowest sibling; a higher sibling
         leaves from the top, goes round the cards and comes down to the bar */
      if(s.c==='sib'){
        const lane=(s.lane||0)*10;
        const ids=segs.filter(v=>v.grp===s.grp&&v.c==='sib'&&v.x1===v.x2).map(v=>v.aIds[0]);
        let bus=buses.get(s.grp);
        if(bus===undefined){
          /* the row holding most siblings wins; on a tie, the lower row */
          const count=new Map();
          ids.forEach(id=>count.set(renderedPos[id].y,(count.get(renderedPos[id].y)||0)+1));
          const row=[...count].sort((m,n)=>n[1]-m[1]||n[0]-m[0])[0][0];
          bus=row-H/2-14-lane;
          const xs=ids.map(id=>renderedPos[id].x),lo=Math.min(...xs),hi=Math.max(...xs);
          for(let k=0;k<6&&!free([lo,bus],[hi,bus],s.grp);k++)bus-=10;
          buses.set(s.grp,bus);
        }
        const drop=id=>{
          const p=renderedPos[id],top=p.y-H/2,direct=[[p.x,top],[p.x,bus]];
          if(clear(direct[0],direct[1])&&free(direct[0],direct[1],s.grp))return direct;
          const up=top-14-lane;
          /* prefer the side without a partner, so the couple line is not crossed */
          const score=x=>Math.abs(x-p.x)+(P(id).partners.some(o=>renderedPos[o]&&
            (renderedPos[o].x-p.x)*(x-p.x)>0)?1000:0);
          const x=Object.values(renderedPos).flatMap(q=>[q.x-W/2-14,q.x+W/2+14])
            .sort((m,n)=>score(m)-score(n))
            .find(x=>clear([x,up],[x,bus])&&clear([p.x,up],[x,up])&&free([x,up],[x,bus],s.grp));
          return x===undefined?direct:[[p.x,top],[p.x,up],[x,up],[x,bus]];
        };
        if(s.x1===s.x2)return path(drop(s.aIds[0]));
        return path([drop(s.aIds[0]).at(-1),drop(s.bIds[0]).at(-1)]);
      }

      /* couples: try every left/right edge pairing, keep the shortest clear one */
      if(s.c==='sp'){
        const p=renderedPos[s.aIds[0]],q=renderedPos[s.bIds[0]];
        let best=null,shortest=Infinity;
        for(const da of [1,-1])for(const db of [1,-1]){
          const x1=p.x+da*W/2,x2=q.x+db*W/2;
          if(da!==db&&(x2-x1)*da<=0)continue;
          const m=da!==db?(x1+x2)/2:da>0?Math.max(x1,x2)+10:Math.min(x1,x2)-10;
          const r=[[x1,p.y],[m,p.y],[m,q.y],[x2,q.y]];
          const length=Math.abs(m-x1)+Math.abs(q.y-p.y)+Math.abs(m-x2);
          if(length<shortest&&r.slice(1).every((pt,i)=>clear(r[i],pt))){best=r;shortest=length;}
        }
        return path(best||segmentRoute(s,extra,routedLines));
      }

      /* parents and children */
      let a=end(s,1),b=end(s,2);
      const bar=segs.find(v=>v.grp===s.grp&&v.c===s.c&&v.y1===v.y2);
      if(bar){
        const y=laneY(bar);
        if(s.y1===bar.y1)a=[a[0],y];
        if(s.y2===bar.y1)b=[b[0],y];
        if(s.y1===s.y2){
          const xs=stemsOf(s).map(v=>end(v,v.y1===s.y1?1:2)[0]);
          a=[Math.min(...xs),y];b=[Math.max(...xs),y];
        }
      }
      return path(clear(a,b)?[a,b]
        :routeAroundNodes(a,b,new Set(),[],[],routedLines,s.grp,null,null));
    });
  };
  /* colour by the lines as actually drawn, so detours and dragged cards count too */
  const lineColors=(segs,paths)=>{
    const pieces=[];
    paths.forEach((d,i)=>{
      const pts=d.split(/[ML]/).filter(Boolean).map(t=>t.split(',').map(Number));
      for(let n=1;n<pts.length;n++){
        const [x1,y1]=pts[n-1],[x2,y2]=pts[n];
        if(x1!==x2||y1!==y2)pieces.push({x1,y1,x2,y2,grp:segs[i].grp});
      }
    });
    const col=colorCrossings(pieces);
    return segs.map(s=>col[s.grp]===undefined?'':PALETTE[col[s.grp]]);
  };
  const updateSegmentPaths=extra=>{
    const paths=routeSegments(renderedSegs,extra);
    const colors=lineColors(renderedSegs,paths);
    edgesG.querySelectorAll('[data-segment-index]').forEach(path=>{
      const i=+path.dataset.segmentIndex;
      path.setAttribute('d',paths[i]);
      if(!path.classList.contains('edge-hit')){
        path.style.stroke=colors[i];path.style.strokeWidth=colors[i]?'2.2':'';
      }
    });
  };
  const drawEdges=segs=>{
    const paths=routeSegments(segs);
    const colors=lineColors(segs,paths);
    edgesG.innerHTML=segs.map((s,i)=>{
      const d=paths[i],index=`data-segment-index="${i}"`;
      const line=`<path class="${s.c}" ${index}${colors[i]?` style="stroke:${colors[i]};stroke-width:2.2"`:''} d="${d}"/>`;
      const hit=s.collapseIds.length?`<path class="edge-hit" ${index} data-collapse-ids="${s.collapseIds.join(',')}" d="${d}"/>`:'';
      return line+hit;
    }).join('');
  };
  let dragRouteTimer=null;
  const scheduleSegmentPaths=()=>{
    if(dragRouteTimer!==null)clearTimeout(dragRouteTimer);
    dragRouteTimer=setTimeout(()=>{
      dragRouteTimer=null;
      if(drag?.moved&&drag.kind==='nodes')updateSegmentPaths(drag.offsets);
    },80);
  };
  const flushSegmentPaths=extra=>{
    if(dragRouteTimer!==null){clearTimeout(dragRouteTimer);dragRouteTimer=null;}
    updateSegmentPaths(extra);
  };
  function render(opts={}){
    if(!P(S.selected))S.selected=S.rootId;
    const tree=computePaths(),visible=visiblePeople(tree),paths=tree.paths,root=P(S.rootId);
    while(!visible.has(S.selected)&&tree.parentOf[S.selected]!==undefined)S.selected=tree.parentOf[S.selected];
    if(!visible.has(S.selected))S.selected=S.rootId;
    const graphSignature=JSON.stringify([S.rootId,...all().map(p=>[p.id,p.parents.slice().sort((a,b)=>a-b),p.partners.slice().sort((a,b)=>a-b)])]);
    const visibleSignature=JSON.stringify([...visible].sort((a,b)=>a-b));
    const preserveConnections=!opts.resetLayout&&renderedTreeSignature===graphSignature&&renderedVisibleSignature===visibleSignature;
    let pos=renderedPos,segs=renderedSegs;
    if(!preserveConnections){
      const preserveLayout=!opts.resetLayout&&renderedTreeSignature===graphSignature&&[...visible].every(id=>renderedPos[id]);
      const result=layout(visible,tree,preserveLayout?renderedPos:null);
      pos=result.pos;segs=result.segs;renderedOffsets=preserveLayout?result.routeOffsets:{};
      if(!preserveLayout)Object.keys(pos).forEach(id=>{
        const saved=manualOffsets[id]||{x:0,y:0},base=pos[id];
        const x=Math.round((base.x+saved.x)/GRID)*GRID,y=Math.round((base.y+saved.y)/GRID)*GRID;
        renderedOffsets[id]={x:x-base.x,y:y-base.y};pos[id]={x,y};
      });
      renderedPos=pos;renderedSegs=segs;
      renderedTreeSignature=graphSignature;renderedVisibleSignature=visibleSignature;
    }
    if(!preserveConnections)drawEdges(segs);
    const cut=t=>t.length>30?t.slice(0,29)+'…':t;
    /* everyone without parents has a colour of their own (golden-angle hues);
       a child is a gradient from one parent's colour to the other's */
    const famOn=$('famColors').checked,memo={};
    let founders=0;
    const hue=h=>[0,8,4].map(n=>{const k=(n+h/30)%12;return 255*(0.55-0.34*Math.max(-1,Math.min(k-3,9-k,1)));});
    const colorsOf=p=>memo[p.id]||(memo[p.id]=(()=>{
      const par=byId(p.parents.map(P).filter(Boolean));
      if(!par.length)return [hue((founders++*137.508)%360)];
      return par.map(q=>{const c=colorsOf(q);return c[0].map((v,i)=>c.reduce((s,x)=>s+x[i],0)/c.length);});
    })());
    byId(all()).forEach(colorsOf);
    const light=c=>`color-mix(in srgb, rgb(${c.map(Math.round)}) 34%, var(--m))`;
    nodesG.innerHTML=all().filter(p=>visible.has(p.id)).map(p=>{
      const c=pos[p.id],nm=p.name.length>22?p.name.slice(0,21)+'…':p.name,t=termFor(paths[p.id],root.sex);
      const cols=famOn?colorsOf(p):null;
      const tint=cols?(cols.length>1?`url(#fam${p.id})`:light(cols[0])):'';
      const grad=cols&&cols.length>1?`<linearGradient id="fam${p.id}">${cols.map((c,i)=>
        `<stop offset="${i/(cols.length-1)*0.6+0.2}" style="stop-color:${light(c)}"/>`).join('')}</linearGradient>`:'';
      return `<g class="node ${p.sex}${famOn?' fam':''}${tint?' tinted':''}${p.id===S.selected?' sel':''}${selectedNodes.has(p.id)?' multi-sel':''}" data-id="${p.id}" transform="translate(${c.x},${c.y})">
        ${grad}
        <rect class="card"${tint?` style="fill:${tint}"`:''} x="${-W/2}" y="${-H/2}" width="${W}" height="${H}" rx="12"/>
        ${famOn&&p.sex==='F'?`<rect class="woman-ring" x="${-W/2+12}" y="${-H/2+4}" width="${W-16}" height="${H-8}" rx="9"/><text class="woman-mark" x="${W/2-16}" y="${-H/2+20}">♀</text>`:''}
        <rect class="gender-mark" x="${-W/2}" y="${-H/2}" width="8" height="${H}" rx="4"/>
        ${nm?`<text class="name" y="${showEn?-13:-4}">${esc(nm)}</text>`:''}
        <text class="kin old" y="${nm?(showEn?7:17):(showEn?-3:5)}">${esc(cut(t.old))}</text>
        ${showEn?`<text class="kin" y="${nm?24:15}">${esc(cut(t.en))}</text>`:''}</g>`;
    }).join('');
    const sel=P(S.selected),st=termFor(paths[sel.id],root.sex);
    $('selTerm').textContent=st.old;$('selEn').textContent=showEn?st.en:'';
    $('selPath').textContent=tr('nameKey')+pathKey(paths[sel.id])+'  ·  '+tr('termCode')+st.code+(st.key||st.code==='me'?'':tr('noTerm'));
    const branchToggle=$('branchToggle');
    branchToggle.hidden=sel.id===S.rootId;
    branchToggle.textContent=tr('collapseBranch');
    branchToggle.setAttribute('aria-expanded','true');
    const collapsedHeading=$('collapsedHeading'),collapsedList=$('collapsedBranches');
    const collapsedIds=[...collapsed].filter(id=>P(id)&&tree.paths[id]);
    collapsedHeading.hidden=!collapsedIds.length;collapsedList.hidden=!collapsedIds.length;
    collapsedList.replaceChildren();
    collapsedIds.forEach(id=>{
      const item=document.createElement('button'),term=termFor(tree.paths[id],root.sex),person=P(id);
      item.type='button';item.textContent=tr('expandBranch')+': '+(person.name?person.name+' ('+term.old+')':term.old);
      item.onclick=()=>{
        let ancestor=id;
        while(ancestor!==undefined){
          collapsed.delete(ancestor);hiddenPeople.delete(ancestor);ancestor=tree.parentOf[ancestor];
        }
        S.selected=id;render();
      };
      collapsedList.appendChild(item);
    });
    if(!opts.keepName)nameIn.value=sel.name;
    const isRoot=sel.id===S.rootId;
    $('sexBox').style.display=isRoot?'':'none';
    $('sexM').className=root.sex==='M'?'primary':'';$('sexF').className=root.sex==='F'?'primary':'';
    document.querySelector('[data-add=father]').disabled=sel.parents.length>=2;
    document.querySelector('[data-add=mother]').disabled=sel.parents.length>=2;
    $('del').disabled=isRoot;
    const keep=coFor===sel.id?coSel.value:null;coFor=sel.id;
    coSel.innerHTML=sel.partners.filter(id=>visible.has(id)).map(id=>{const t=termFor(paths[id],root.sex);
      return `<option value="${id}">${esc(P(id).name?P(id).name+' ('+t.old+')':t.old)}</option>`;}).join('')+'<option value="">'+esc(tr('nobody'))+'</option>';
    if(keep!==null&&[...coSel.options].some(o=>o.value===keep))coSel.value=keep;
    const data=exportData();
    if(!opts.keepJson)jsonTa.value=JSON.stringify(data,null,2);
    return pos;
  }

  document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{
    const p=P(S.selected),k=b.dataset.add;let n;
    collapsed.delete(p.id);
    if(k==='father'||k==='mother')n=addParent(p,k==='father'?'M':'F');
    else if(k==='brother'||k==='sister')n=addSibling(p,k==='brother'?'M':'F');
    else if(k==='husband'||k==='wife')n=addPartner(p,k==='husband'?'M':'F',true);
    else n=addChild(p,k==='son'?'M':'F',coSel.value?P(+coSel.value):null);
    if(n){S.selected=n.id;render();nameIn.focus();}
  });
  $('branchToggle').onclick=()=>{
    const id=S.selected,tree=computePaths();
    if(id===S.rootId)return;
    collapsed.add(id);
    S.selected=tree.parentOf[id]??S.rootId;
    render();
  };
  $('del').onclick=()=>{removePerson(P(S.selected));S.selected=S.rootId;render();};
  $('redraw').onclick=()=>{
    prevX={};manualOffsets={};renderedTreeSignature=null;
    const pos=render({resetLayout:true}),bounds=svg.getBoundingClientRect();
    T=fitTransform(pos,bounds.width,bounds.height);applyView();
  };
  nameIn.oninput=()=>{P(S.selected).name=nameIn.value;render({keepName:true});};
  $('sexM').onclick=()=>{P(S.rootId).sex='M';render();};
  $('sexF').onclick=()=>{P(S.rootId).sex='F';render();};
  const applyJson=text=>{
    try{const sk=importData(JSON.parse(text));
      termsTa.value=termsText(TERMS);
      $('msg').textContent=sk.length?tr('notPlaced')+sk.join(', '):'';render({resetLayout:true});}
    catch(err){$('msg').textContent=tr('badJson')+err.message;}
  };
  $('apply').onclick=()=>applyJson(jsonTa.value);
  const copyText=t=>{try{navigator.clipboard.writeText(t);}catch(_){const a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();}};
  $('copy').onclick=()=>copyText(jsonTa.value);
  $('importJson').onclick=()=>$('jsonFile').click();
  $('jsonFile').onchange=async ev=>{
    const file=ev.target.files[0];if(!file)return;
    try{const text=await file.text();jsonTa.value=text;applyJson(text);}
    catch(err){$('msg').textContent=tr('badJson')+err.message;}
    finally{ev.target.value='';}
  };
  $('download').onclick=()=>{
    const text=JSON.stringify(exportData(),null,2);jsonTa.value=text;
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    a.href=url;
    a.download='family-tree.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const decodeGed=buf=>{
    const b=new Uint8Array(buf);
    if(b[0]===0xFF&&b[1]===0xFE)return new TextDecoder('utf-16le').decode(b);
    if(b[0]===0xFE&&b[1]===0xFF)return new TextDecoder('utf-16be').decode(b);
    try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(_){return new TextDecoder('windows-1250').decode(b);}
  };
  $('importGed').onclick=()=>$('gedFile').click();
  $('gedFile').onchange=async ev=>{
    const file=ev.target.files[0];if(!file)return;
    try{
      const res=importGedcom(decodeGed(await file.arrayBuffer()));
      prevX={};manualOffsets={};renderedTreeSignature=null;
      $('fmsg').textContent='';
      $('msg').textContent=tr('gedImported')+res.kept+'.'+(res.dropped?tr('gedDropped')+res.dropped+'.':'');
      const pos=render({resetLayout:true}),bounds=svg.getBoundingClientRect();
      T=fitTransform(pos,bounds.width,bounds.height);applyView();
    }catch(err){$('msg').textContent=tr('badGed')+err.message;}
    finally{ev.target.value='';}
  };
  $('exportGed').onclick=()=>{
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([exportGedcom()],{type:'text/plain;charset=utf-8'}));
    a.href=url;a.download='family-tree.ged';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('reset').onclick=()=>{if(confirm(tr('confirmReset'))){reset('M');renderedTreeSignature=null;$('msg').textContent='';$('fmsg').textContent='';render({resetLayout:true});}};

  /* right-click a person: rename, hide, or remove them */
  const ctx=$('ctx');let ctxCode=null,ctxShown='';
  const hideCtx=()=>{ctx.hidden=true;};
  svg.addEventListener('contextmenu',ev=>{
    const edge=ev.target.closest&&ev.target.closest('[data-collapse-ids]');
    const g=ev.target.closest&&ev.target.closest('.node');
    ev.preventDefault();
    if(edge&&ev.button===2){
      const tree=computePaths(),ids=edge.dataset.collapseIds.split(',').map(Number);
      ids.forEach(id=>collapsed.add(id));
      if(ids.includes(S.selected))S.selected=tree.parentOf[S.selected]??S.rootId;
      render();
      return;
    }
    if(!g){hideCtx();return;}
    S.selected=+g.dataset.id;render();
    const st=termFor(computePaths().paths[S.selected],P(S.rootId).sex);
    ctxCode=st.code;ctxShown=st.old;$('ctxOld').value=st.old;$('ctxEn').value=st.en;
    $('ctxDel').disabled=S.selected===S.rootId;
    $('ctxHide').disabled=S.selected===S.rootId;
    ctx.hidden=false;
    ctx.style.left=Math.max(8,Math.min(ev.clientX,innerWidth-290))+'px';
    ctx.style.top=Math.max(8,Math.min(ev.clientY,innerHeight-300))+'px';
    $('ctxOld').focus();$('ctxOld').select();
  });
  const saveCtx=()=>{
    const typed=$('ctxOld').value.trim();
    setTerms({...TERMS,[ctxCode]:{old:typed===ctxShown&&TERMS[ctxCode]?TERMS[ctxCode].old:typed,en:$('ctxEn').value.trim()}});
    termsTa.value=termsText(TERMS);
    hideCtx();render();
  };
  $('ctxSave').onclick=saveCtx;
  $('ctxHide').onclick=()=>{
    const id=S.selected;
    if(id===S.rootId)return;
    hiddenPeople.add(id);collapsed.add(id);hideCtx();render();
  };
  $('ctxDel').onclick=()=>{removePerson(P(S.selected));S.selected=S.rootId;hideCtx();render();};
  ctx.addEventListener('keydown',ev=>{if(ev.key==='Enter')saveCtx();else if(ev.key==='Escape')hideCtx();});
  document.addEventListener('pointerdown',ev=>{if(!ctx.hidden&&!ctx.contains(ev.target))hideCtx();});
  /* printing: the whole tree is fitted onto one landscape A4 page, in the basic colours */
  let printSave=null;
  window.addEventListener('beforeprint',()=>{
    const pos=renderedPos,xs=Object.values(pos).map(p=>p.x),ys=Object.values(pos).map(p=>p.y);
    const x0=Math.min(...xs)-W/2-20,y0=Math.min(...ys)-H/2-20;
    hideCtx();printSave=document.body.dataset.theme;document.body.dataset.theme='basic';
    svg.setAttribute('viewBox',[x0,y0,Math.max(...xs)+W/2+20-x0,Math.max(...ys)+H/2+20-y0].join(' '));
    view.removeAttribute('transform');
  });
  window.addEventListener('afterprint',()=>{
    svg.removeAttribute('viewBox');applyView();
    if(printSave)document.body.dataset.theme=printSave;printSave=null;
  });
  $('print').onclick=()=>window.print();
  let drag=null;
  svg.addEventListener('pointerdown',ev=>{
    if(ev.button)return;
    const node=ev.target.closest&&ev.target.closest('.node');
    drag={x:ev.clientX,y:ev.clientY,tx:T.x,ty:T.y,moved:false,target:ev.target,kind:node?'nodes':'pan'};
    if(node){
      drag.nodeId=+node.dataset.id;
      drag.moveIds=(selectedNodes.has(drag.nodeId)?[...selectedNodes]:[drag.nodeId]).filter(id=>renderedPos[id]);
      drag.startPositions=Object.fromEntries(drag.moveIds.map(id=>[id,{...renderedPos[id]}]));
      drag.offsets={};
    }
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener('pointermove',ev=>{
    if(!drag)return;
    const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
    if(drag.kind==='nodes'){
      const x=Math.round(dx/T.k/GRID)*GRID,y=Math.round(dy/T.k/GRID)*GRID;
      if(!drag.moved&&(Math.abs(dx)+Math.abs(dy)<=4||(!x&&!y)))return;
      drag.moved=true;svg.classList.add('drag');
      drag.moveIds.forEach(id=>{
        const start=drag.startPositions[id],current={x:start.x+x,y:start.y+y};
        drag.offsets[id]={x,y};renderedPos[id]=current;
        nodesG.querySelector(`[data-id="${id}"]`).setAttribute('transform',`translate(${current.x},${current.y})`);
      });
      scheduleSegmentPaths();
    }else{
      if(Math.abs(dx)+Math.abs(dy)>4){drag.moved=true;svg.classList.add('drag');}
      if(drag.moved){T.x=drag.tx+dx;T.y=drag.ty+dy;applyView();}
    }
  });
  const finishDrag=ev=>{
    if(drag&&drag.moved&&drag.kind==='nodes'){
      flushSegmentPaths(drag.offsets);
      drag.moveIds.forEach(id=>{
        const saved=manualOffsets[id]||{x:0,y:0},delta=drag.offsets[id];
        manualOffsets[id]={x:saved.x+delta.x,y:saved.y+delta.y};
        const rendered=renderedOffsets[id]||{x:0,y:0};
        renderedOffsets[id]={x:rendered.x+delta.x,y:rendered.y+delta.y};
      });
    }else if(ev.type!=='pointercancel'&&drag&&!drag.moved){
      const g=drag.target.closest&&drag.target.closest('.node');
      if(g){
        const id=+g.dataset.id;
        if(ev.shiftKey){
          if(!selectedNodes.size&&S.selected!==id&&renderedPos[S.selected])selectedNodes.add(S.selected);
          selectedNodes.has(id)?selectedNodes.delete(id):selectedNodes.add(id);
        }else{selectedNodes.clear();S.selected=id;}
        render();
      }
    }
    drag=null;svg.classList.remove('drag');
  };
  svg.addEventListener('pointerup',finishDrag);
  svg.addEventListener('pointercancel',finishDrag);
  svg.addEventListener('wheel',ev=>{
    ev.preventDefault();
    const r=svg.getBoundingClientRect(),mx=ev.clientX-r.left,my=ev.clientY-r.top;
    const d=Math.max(-60,Math.min(60,ev.deltaY))*(ev.ctrlKey?0.01:0.002);
    const k=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,T.k*Math.exp(-d)));
    T.x=mx-(mx-T.x)*k/T.k;T.y=my-(my-T.y)*k/T.k;T.k=k;applyView();
  },{passive:false});

  const termsTa=$('terms');
  termsTa.value=termsText(TERMS);
  $('applyTerms').onclick=()=>{
    try{const bad=setTerms(JSON.parse(termsTa.value));
      $('tmsg').textContent=bad.length?tr('ignored')+bad.join(', '):'';
      render();}
    catch(err){$('tmsg').textContent=tr('badJson')+err.message;}
  };
  $('defaultTerms').onclick=()=>{setTerms(DEFAULT_TERMS);termsTa.value=termsText(TERMS);$('tmsg').textContent='';
    render();};

  applyLang();
  panelToggle.onclick=()=>{
    const before=svg.getBoundingClientRect();
    const collapsed=app.classList.toggle('panel-collapsed');
    panelToggle.setAttribute('aria-expanded',String(!collapsed));
    updatePanelToggle();
    requestAnimationFrame(()=>{
      const after=svg.getBoundingClientRect();
      T.x+=(after.width-before.width)/2;T.y+=(after.height-before.height)/2;
      applyView();
    });
  };
  $('uiEn').onchange=()=>{lang=$('uiEn').checked?'en':'pl';applyLang();render();};
  document.body.dataset.theme=$('theme').value;
  $('theme').onchange=()=>{document.body.dataset.theme=$('theme').value;};
  $('famColors').onchange=()=>render();
  $('variant').onchange=()=>{VARIANT=$('variant').value;render();};
  VARIANT=$('variant').value;
  $('showEn').onchange=()=>{showEn=$('showEn').checked;render();};
  $('fill').onclick=()=>{
    const n=fillNamedRelations(+$('fillLevel').value,$('inLaws').checked);
    $('fmsg').textContent=n?n+tr('added'):tr('allThere');
    render();
  };
  $('loadAllRelations').onclick=()=>{
    const n=fillNamedRelations(6,true);
    $('allRelationsMsg').textContent=n?tr('allRelationsAdded')+n+'.':tr('allRelationsExisting');
    render();
  };
  reset('M');
  const r=svg.getBoundingClientRect();T.x=r.width/2;T.y=r.height/2;applyView();
  render();
}
