export type ReviewSource={
  line:number; code:string; kind:string; flag:string; last:string; due:string
  interval:string; reference:string; reasons:string[]
}
export type ReviewRow=ReviewSource & {
  assetId:number|null; name:string; inventory:string
  schedules:{id:number;type:string;due:string|null;suspended:boolean}[]
}
export type ReviewFilter={text:string;reason:string;kind:string;state:'all'|'missing'|'present'|'unknown'}
export function selectReview(rows:ReviewRow[],f:ReviewFilter){
  const words=f.text.toLowerCase().trim().split(/\s+/)
  return rows.filter(r=>{
    if(f.reason&&!r.reasons.includes(f.reason)||f.kind&&r.kind!==f.kind)return false
    const state=!r.assetId?'unknown':r.schedules.length?'present':'missing'
    if(f.state!=='all'&&state!==f.state)return false
    const search=[r.code,r.name,r.inventory,r.reference,r.line].join(' ').toLowerCase()
    return words.every(w=>search.includes(w))
  })
}
