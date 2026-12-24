// Use Space notification preferences and the same deduplication window as incoming inspection.
export function useReviewFeedback(){
  const {showTost,removeToast}=useAppToasts()
  const lastInfo=useState<string|number|null>('rrd-last-info',()=>null)
  function notify(title:string, details='', color:'success'|'info'|'error'|'warning'='success'){
    const icon={success:'i-lucide-circle-check',info:'i-lucide-info',warning:'i-lucide-triangle-alert',error:'i-lucide-circle-alert'}[color]
    const text=details.length>190?details.slice(0,189)+'…':details
    const toast=showTost(title,text,color,icon,color==='error'?5200:color==='info'?1550:3000)
    if(color==='info'&&toast.id!=='suppressed'){
      if(lastInfo.value!=null&&lastInfo.value!==toast.id)removeToast(lastInfo.value)
      lastInfo.value=toast.id
    }
  }
  function errors(...sources:Array<()=>string|null|undefined>){
    for(const read of sources)watch(read,msg=>{if(msg)notify('РРД',msg,'error')},{flush:'sync'})
  }
  function notices(read:()=>string){
    watch(read, text=>{
      if(text)notify('РРД',text,/не удалось|не разрешает|восстановлены/i.test(text)?'warning':'success')
    },{flush:'sync'})
  }
  return {notify,errors,notices}
}
