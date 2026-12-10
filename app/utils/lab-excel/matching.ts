/** Candidate matching for bills of quantities. Specifications are ignored ONLY
 * for candidate retrieval; the original cell values are compared separately. */
export interface MatchRow { name:string; section:string; item:string; fingerprint:string }
export interface Match { i:number; method:string; score:number; review:boolean }
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim()
const stop=new Set(['для','по','на','из','и','в','с','со','к','от','до','марки','марка','класса','класс'])
export function sectionKey(s:string){return fold(s).replace(/^раздел\s*(?:№|no)?\s*\d+(?:[.\-]\d+)*\s*[:.\-]?\s*/u,'').trim()}
export function materialProfile(s:string){
 let text=fold(s)
 // Cyrillic/Latin designations and subscript digits: F₁300 -> f1300.
 text=text.replace(/щебеночно[\s-]*мастичн(?:ый|ого|ая|ой)?\s+асфальтобетон(?:ная\s+смесь|а)?/gu,' щма ')
   .replace(/(?:^|[^\p{L}])(?:sma|смa|cма|щма)(?=\s|\d|$)/gu,' щма ')
   .replace(/гост\s*[рp]?\s*[\d.\-–]+/gu,' ')
   .replace(/(^|[^\p{L}\d])[bвfфw]\s*\d+(?:[.,]\d+)?(?=$|[^\p{L}\d])/giu,'$1 ')
   .replace(/[\d]+(?:[.,/\-][\d]+)*/g,' ').replace(/[^\p{L}\s]/gu,' ')
 const tokens=[...new Set(text.split(/\s+/).filter(t=>t.length>1&&!stop.has(t)))].sort()
 const signature=tokens.join(' ')
 const raw=fold(s)
 const family=/(?:sma|щма|щебеночно[\s-]*мастичн)/u.test(raw)?'sma':/асфальтобетон/u.test(raw)?'asphalt':/бетон/u.test(raw)?'concrete':''
 return {signature,tokens,family}
}
function dice(a:string,b:string){
 if(!a||!b)return 0;if(a===b)return 1
 const grams=(s:string)=>{const m=new Map<string,number>();for(let i=0;i<s.length-1;i++){const g=s.slice(i,i+2);m.set(g,(m.get(g)||0)+1)}return m}
 const x=grams(a),y=grams(b);let hits=0;for(const [g,n] of x)hits+=Math.min(n,y.get(g)||0)
 return 2*hits/Math.max(1,a.length+b.length-2)
}
function append<K>(map:Map<K,number[]>,key:K,i:number){let items=map.get(key);if(!items){items=[];map.set(key,items)}items.push(i)}
const grams=(s:string)=>[...new Set(Array.from({length:Math.max(0,Math.min(s.length,180)-2)},(_,i)=>s.slice(i,i+3)))].filter(s=>!s.includes(' '))
export function matchRows(old:MatchRow[],next:MatchRow[],threshold=.8){
 const matches=new Map<number,Match>(),used=new Set<number>(),uncertainOld=new Set<number>(),uncertainNew=new Set<number>();const warnings:string[]=[]
 const on=old.map(r=>fold(r.name)),nn=next.map(r=>fold(r.name)),os=old.map(r=>sectionKey(r.section)),ns=next.map(r=>sectionKey(r.section))
 function uniquePass(key:(r:MatchRow,name:string,section:string)=>string,method:string){
  const a=new Map<string,number[]>(),b=new Map<string,number[]>()
  old.forEach((r,i)=>{if(!used.has(i)&&on[i])append(a,key(r,on[i]!,os[i]!),i)})
  next.forEach((r,j)=>{if(!matches.has(j)&&nn[j])append(b,key(r,nn[j]!,ns[j]!),j)})
  for(const [k,ids] of b){const oi=a.get(k);if(ids.length===1&&oi?.length===1){const i=oi[0]!,j=ids[0]!;used.add(i);matches.set(j,{i,method,score:1,review:false})}}
 }
 uniquePass((r,n,s)=>JSON.stringify([n,s,r.item,r.fingerprint]),'Совпадение содержания и реквизитов')
 uniquePass((r,n)=>JSON.stringify([n,r.fingerprint]),'Совпадение содержания независимо от положения')
 uniquePass((r,n,s)=>JSON.stringify([n,s]),'Наименование и контекст раздела')
 uniquePass((r,n)=>n,'Уникальное наименование; положение и раздел могут измениться')
 const op=old.map(r=>materialProfile(r.name)),np=next.map(r=>materialProfile(r.name))
 const bySignature=new Map<string,number[]>(),byToken=new Map<string,number[]>(),byGram=new Map<string,number[]>()
 old.forEach((_,i)=>{if(used.has(i)||!on[i])return;const p=op[i]!;if(p.signature)append(bySignature,p.signature,i);for(const t of p.tokens)append(byToken,t,i);for(const g of grams(p.signature))append(byGram,g,i)})
 // Stable neighbours are secondary context, never physical-row equality.
 const oldAnchors=new Map<number,number>(),newAnchors=new Map<number,number>();for(const [j,m] of matches){oldAnchors.set(m.i,m.i);newAnchors.set(j,m.i)}
 const neighbours=(index:number,map:Map<number,number>,length:number)=>{const set=new Set<number>();for(let d=1;d<=8;d++){if(index-d>=0&&map.has(index-d))set.add(map.get(index-d)!);if(index+d<length&&map.has(index+d))set.add(map.get(index+d)!);if(set.size>=4)break}return set}
 const oldContext=old.map((_,i)=>neighbours(i,oldAnchors,old.length)),newContext=next.map((_,j)=>neighbours(j,newAnchors,next.length))
 interface Edge { i:number;j:number;rank:number;score:number;stable:boolean;context:boolean;overflow:boolean }
 const byOld=new Map<number,Edge[]>(),byNew=new Map<number,Edge[]>()
 let overflowCount=0
 for(let j=0;j<next.length;j++){
  if(matches.has(j))continue
  if(!nn[j]){uncertainNew.add(j);continue}
  const p=np[j]!,candidates=new Set<number>(),large: number[][]=[]
  const add=(ids:number[]|undefined)=>{if(!ids)return;if(ids.length<=400)ids.forEach(i=>candidates.add(i));else large.push(ids)}
  add(bySignature.get(p.signature))
  const tokenBuckets=p.tokens.map(t=>byToken.get(t)).filter((v):v is number[]=>!!v).sort((a,b)=>a.length-b.length)
  for(const bucket of tokenBuckets.slice(0,4))add(bucket)
  if(!candidates.size&&!large.length){const buckets=grams(p.signature).map(g=>byGram.get(g)).filter((v):v is number[]=>!!v).sort((a,b)=>a.length-b.length);for(const b of buckets.slice(0,6))add(b)}
  const overflow=(bySignature.get(p.signature)?.length||0)>400||(large.length>0&&candidates.size===0)||candidates.size>1600
  if(overflow){
   overflowCount++;uncertainNew.add(j);for(const i of candidates)uncertainOld.add(i)
   // Do not turn omitted candidates into false removals. No automatic match
   // is accepted from this truncated group.
   for(const bucket of large)for(const i of bucket){uncertainOld.add(i);if((old[i]!.item&&old[i]!.item===next[j]!.item)||(os[i]&&os[i]===ns[j]))candidates.add(i)}
   if(!candidates.size)large[0]!.slice(0,400).forEach(i=>candidates.add(i))
  }
  // At most 1,600 indexed candidates per row; no O(oldCount * newCount) gate.
  for(const i of [...candidates].slice(0,1600)){
   const a=op[i]!;if(a.family&&p.family&&a.family!==p.family)continue
   const stable=!!p.signature&&a.signature===p.signature
   const hits=p.tokens.filter(t=>a.tokens.includes(t)).length
   const tokenScore=2*hits/Math.max(1,p.tokens.length+a.tokens.length)
   const sameFamily=!!a.family&&a.family===p.family
   const contained=sameFamily&&hits===Math.min(a.tokens.length,p.tokens.length)&&hits>0
   const score=Math.max(dice(on[i]!,nn[j]!),stable ? .98 : Math.max(dice(a.signature,p.signature),tokenScore)*.95,contained ? .82 : 0)
   if(score<threshold)continue
   const sameSection=!!os[i]&&os[i]===ns[j],sameItem=!!old[i]!.item&&old[i]!.item===next[j]!.item
   const shared=[...oldContext[i]!].filter(k=>newContext[j]!.has(k)).length
   const rank=score+(sameSection ? .10 : 0)+(sameItem ? .12 : 0)+Math.min(shared,2)*.06
   const e={i,j,rank,score,stable,context:sameItem||shared>0,overflow}
   if(!byOld.has(i))byOld.set(i,[]);byOld.get(i)!.push(e)
   if(!byNew.has(j))byNew.set(j,[]);byNew.get(j)!.push(e)
  }
 }
 for(const list of byOld.values())list.sort((a,b)=>b.rank-a.rank)
 for(const list of byNew.values())list.sort((a,b)=>b.rank-a.rank)
 // Compute mutual choices before consuming any edge: iteration order cannot
 // force a weak last-remaining pair or map an old row more than once.
 for(const [j,list] of byNew){
  const best=list[0]!,reverse=byOld.get(best.i)!
  if(reverse[0]!.j===j&&!best.overflow&&(list.length===1||best.rank-list[1]!.rank>=.07)&&(reverse.length===1||best.rank-reverse[1]!.rank>=.07)){
   const certain=best.stable&&(!!np[j]!.family||best.context)
   used.add(best.i);matches.set(j,{i:best.i,method:certain?'Материал и контекст; марка/характеристики проверены отдельно':'Похожее содержание — проверьте соответствие',score:best.score,review:!certain})
  }
 }
 for(const [j,list] of byNew)if(!matches.has(j)){uncertainNew.add(j);for(const e of list)if(!used.has(e.i))uncertainOld.add(e.i)}
 old.forEach((r,i)=>{if(!used.has(i)&&!on[i])uncertainOld.add(i)})
 if(overflowCount)warnings.push(`Для ${overflowCount} строк слишком много одинаковых вариантов: они оставлены для проверки, а не объявлены добавленными/удалёнными.`)
 return {matches,used,uncertainOld,uncertainNew,warnings}
}
