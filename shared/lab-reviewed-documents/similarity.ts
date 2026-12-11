// Suggestions only. Never merge or silently replace a dictionary entry.
export function similarityKey(input:string) {
  return input.normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[«»"„“”]/g,'').replace(/\s+/gu,' ').trim();
}
function distance(a:string,b:string) {
  // Bounded inputs; adjacent transpositions count as one typo.
  let older:number[]|undefined,prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++){
      row[j]=Math.min(row[j-1]!+1,prev[j]!+1,prev[j-1]!+(a[i-1]===b[j-1]?0:1));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1]&&older)row[j]=Math.min(row[j]!,older[j-2]!+1);
    }
    older=prev;prev=row;
  }
  return prev[b.length]!;
}
export function similarityPrefixes(value:string) {
  const key=similarityKey(value);
  const tokens=key.match(/[\p{L}\p{N}]+/gu)||[];
  // Prefer distinctive tokens instead of common legal-form abbreviations.
  const words=tokens.filter(t=>t.length>=3&&!['ооо','аоо','пао','зао','оао','фгуп','гуп','муп','для','гост'].includes(t));
  return [...new Set([...words.slice(0,5).map(t=>t.slice(0,3)),key.slice(0,3)].filter(t=>t.length>=2))];
}
export function similarEntries(input:string, candidates:{id:number;label:string;isActive:boolean}[]) {
  const key=similarityKey(input).slice(0,180);
  if(key.length<2)return [];
  return candidates.flatMap(row=>{
    const value=similarityKey(row.label).slice(0,180);
    const length=Math.max(key.length,value.length);
    if(!length||Math.abs(key.length-value.length)>Math.max(4,Math.ceil(length*.35)))return [];
    const edits=distance(key,value),score=1-edits/length;
    return edits===0||edits<=2&&length>=4||score>=.72?[{...row,score}]:[];
  }).sort((a,b)=>b.score-a.score||a.id-b.id).slice(0,3);
}
