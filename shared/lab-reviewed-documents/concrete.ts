// One grammar for the editor, POST and PATCH. Method and grade are never one number.
export const axes = ['B', 'P', 'F1', 'F2', 'W'] as const
export type Axis = typeof axes[number]
export type ConcreteKind = 'БСТ' | 'БСМ'
export type Method = '' | '1' | '2'
export type Values = { kind: ConcreteKind; b: string; p: string; m: Method; f: string; w: string }
export type Catalog = Record<Axis, string[]>
export type Result = {
  values: Values
  phase: 'empty' | 'invalid' | 'incomplete' | 'method' | 'ready'
  error: string
  canonical: string
  display: string
  alternate?: string
}
export const labels = { B:'Класс прочности', P:'Подвижность', F1:'Морозостойкость F₁', F2:'Морозостойкость F₂', W:'Водонепроницаемость' }
export const prefix = { B:'В', P:'П', F1:'F₁ ', F2:'F₂ ', W:'W' }
export const limits: Record<Axis, [number, number]> = { B:[3.5,100], P:[1,5], F1:[50,1000], F2:[100,300], W:[2,20] }
export const axisOf = (m: Method): Axis => m === '2' ? 'F2' : 'F1'
export const isConcrete = (code?: string) => code === 'БСТ' || code === 'БСМ'
export const emptyCatalog = ():Catalog => ({B:[],P:[],F1:[],F2:[],W:[]})
export const emptyValues = (kind:ConcreteKind='БСТ'):Values => ({kind,b:'',p:'',m:'',f:'',w:''})
export const methodName = (m:Method) => m==='1'?'F₁':m==='2'?'F₂':'F'
export function normalizeValue(axis:Axis, raw:string):string {
  const token=raw.trim().replace('.',',')
  if (!(axis==='B'?/^(?:0|[1-9]\d{0,3})(?:,\d{1,3})?$/:/^(?:0|[1-9]\d{0,4})$/).test(token)) return ''
  return String(Number(token.replace(',','.'))).replace('.',',')
}
export function valueAllowed(axis:Axis, raw:string) {
  const n=Number(normalizeValue(axis,raw).replace(',','.'))
  return n>=limits[axis][0] && n<=limits[axis][1]
}
export function warningsFor(v: Values, catalog?:Catalog) {
  const messages:Partial<Record<Axis,string>>={}
  const inputs:[Axis,string][]=[['B',v.b],['P',v.p],['W',v.w]]
  if(v.m)inputs.push([axisOf(v.m),v.f])
  for(const [axis, value] of inputs){
    if (!value)continue
    const label=prefix[axis]+value
    if(!valueAllowed(axis,value)){
      const [lo,hi]=limits[axis]
      messages[axis]=label+' вне диапазона '+String(lo).replace('.',',')+'–'+hi
    }else if(catalog&&!catalog[axis].includes(value))messages[axis]=label+' отсутствует в действующем списке № 11'
  }
  return messages
}
export function formatConcrete(v:Values, display=true) {
  const frost=v.m||v.f ? (display?methodName(v.m):'F'+v.m)+(v.f?' '+v.f:'') : ''
  const parts=[v.b&&'В'+v.b,v.p&&'П'+v.p,frost,v.w&&'W'+v.w].filter(Boolean)
  return parts.length ? [v.kind,...parts].join(' ') : ''
}
const typeStart=/^\s*(БСТ|БСМ)(?=$|[\sВBПPFW\d,;.:/|_–—-])/iu
export function typedKind(raw:string) {
  return raw.match(typeStart)?.[1]?.toUpperCase() as ConcreteKind|undefined
}
export function changeKind(raw:string,k:ConcreteKind) {return raw.replace(typeStart,k)}
export function parseConcrete(raw:string,fallback:ConcreteKind='БСТ'):Result {
  const values=emptyValues(typedKind(raw)||fallback)
  const stop=(phase:Result['phase'],error:string):Result=>({phase,values,error,canonical:'',display:''})
  const invalid=()=>stop('invalid','Проверьте обозначение. Укажите В и П либо В, П, F и W. Например, 30 4 1300 8.')
  if(!raw.trim()||['-','—'].includes(raw.trim()))return stop('empty','')
  if(raw.length>2000||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(raw))return invalid()
  let s=raw.toUpperCase().replace(typeStart,'').replace(/B/g,'В').replace(/P/g,'П')
    .replace(/(\d)[.,](?=\d)/g,'$1,').replace(/(?<!\d)[.,]|[.,](?!\d)/g,' ')
    .replace(/[;:/|_\\–—()\[\]\-]+/g,' ').replace(/\s+/g,' ').trim()
  if(!s)return stop('incomplete','Укажите класс прочности и подвижность.')
  let alternate:string|undefined
  if (/^[\d, ]+$/.test(s)){
    const t=s.split(' ')
    if(t.length>5 || !normalizeValue('B',t[0]!) || !t.slice(1).every(x=>/^\d{1,5}$/.test(x)))return invalid()
    values.b=t[0]!
    values.p=t[1]||''
    const frost=t[2]
    if(frost){
      if(frost==='1'||frost==='2'){
        values.m=frost;values.f=t[3]||'';values.w=t[4]||''
      }else{
        if(t.length===5)return invalid()
        if(/^[12]\d{2,4}$/.test(frost)){
          values.m=frost[0] as Method;values.f=frost.slice(1)
        }else values.f=frost
        values.w=t[3]||''
      }
    }
  }else{
    const seen=new Set<string>()
    while(s){
      const match=/^(?:В\s*(\d{1,4}(?:,\d{1,3})?)|П\s*(\d{1,5})|W\s*(\d{1,5})|F\s*([₁₂]|[12](?=\s|[ВПFW]|$))?\s*(\d{0,5}))(?=\s|[ВПFW]|$)/u.exec(s)
      if(!match)return invalid()
      const letter=s[0]!
      if(seen.has(letter))return stop('invalid','Параметр '+letter+' указан дважды. Оставьте одно значение.')
      seen.add(letter)
      if(letter==='В')values.b=match[1]!
      if(letter==='П')values.p=match[2]!
      if(letter==='W')values.w=match[3]!
      if(letter==='F'){
        let grade=match[5]||''
        if(match[4])values.m=match[4].replace('₁','1').replace('₂','2') as Method
        else if(/^[12]\d{3,4}$/.test(grade)&&Number(grade)>1000){
          values.m=grade[0] as Method;grade=grade.slice(1)
        }else if(/^1[5-9]\d$/.test(grade))alternate=grade.slice(1)
        if(!grade&&!values.m)return stop('invalid','После F укажите метод и марку, например F₁ 300.')
        values.f=grade
      }
      s=s.slice(match[0].length).trimStart()
    }
  }
  for (const key of ['b','p','f','w'] as const){
    if(!values[key])continue
    const normalized=normalizeValue(key==='b'?'B':key==='p'?'P':key==='w'?'W':axisOf(values.m),values[key])
    if(!normalized)return invalid()
    values[key]=normalized
  }
  if(values.f&&!values.m)return {...stop('method','Уточните метод испытания на морозостойкость.'),alternate}
  if(!values.b||!values.p)return stop('incomplete','Выберите класс прочности и подвижность.')
  if((values.f||values.m||values.w)&&!(values.f&&values.m&&values.w))
    return stop('incomplete','Для полной записи укажите метод, марку F и W. Для короткой оставьте только В и П.')
  return {phase:'ready',values,canonical:formatConcrete(values,false),display:formatConcrete(values,true),error:''}
}
