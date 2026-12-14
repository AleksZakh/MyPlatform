/** Explicit same-origin download. Never interpret an HTML/error response as a workbook. */
export async function downloadReviewWorkbook(query:Record<string,string>,filename:string){
 const response=await fetch('/api/lab/reviewed-documents/export?'+new URLSearchParams(query),{credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(!response.ok){let message=`Не удалось сформировать Excel (HTTP ${response.status}).`;try{const body=await response.json();message=body?.data?.message||body?.message||message;}catch{}throw new Error(message);}
 if(!response.headers.get('content-type')?.startsWith('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))throw new Error('Сервер не вернул файл Excel.');
 const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
