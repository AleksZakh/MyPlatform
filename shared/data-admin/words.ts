export function letters(s:string){
  return s.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[‐‑‒–—−]/gu,'-')
    .replace(/[«»„“”"'’`]/gu,'').replace(/\s+/gu,' ').trim()
}
export const dictionaryKey=(s:string)=>letters(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()
