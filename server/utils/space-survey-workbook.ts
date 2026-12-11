import { deflateRawSync } from 'node:zlib';
import type { SurveyReport } from '../../shared/utils/space-surveys';

type Cell=string|number|null;
type Sheet={name:string;headers:string[];widths:number[];rows:Cell[][]};
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
// Inline strings are data, never formulas. Remove illegal XML characters; retain line breaks.
function xml(value:string){return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udfff]/gu,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/\r/g,'&#13;');}
function cell(value:Cell,column:number,row:number,header=false):string{
 const ref=String.fromCharCode(65+column)+row,style=header?1:2;
 if(value===null)return `<c r="${ref}" s="${style}"/>`;
 if(typeof value==='number'&&Number.isFinite(value))return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
 return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(String(value).slice(0,32767))}</t></is></c>`;
}
function sheetXml(s:Sheet){
 const rows=[s.headers,...s.rows],last=String.fromCharCode(64+s.headers.length)+rows.length;
 return xmlHeader+`<worksheet xmlns="${ns}"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${s.widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r,i)=>`<row r="${i+1}"${i===0?' ht="30" customHeight="1"':''}>${r.map((v,j)=>cell(v,j,i+1,i===0)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
}
const styles=xmlHeader+`<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF244C74"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1" applyFill="1" applyFont="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
// A small write-only ZIP container for OOXML, using the Node runtime already required by Space.
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;});
function crc32(data:Buffer){let c=0xffffffff;for(const b of data)c=(crcTable[(c^b)&255]!^(c>>>8))>>>0;return (c^0xffffffff)>>>0;}
function zip(entries:Record<string,string>):Buffer{
 const local:Buffer[]=[],central:Buffer[]=[];let offset=0,size=0;
 for(const [path,content] of Object.entries(entries)){
  const name=Buffer.from(path),raw=Buffer.from(content),data=deflateRawSync(raw),crc=crc32(raw);
  const a=Buffer.alloc(30);a.writeUInt32LE(0x04034b50);a.writeUInt16LE(20,4);a.writeUInt16LE(8,8);a.writeUInt16LE(33,12);a.writeUInt32LE(crc,14);a.writeUInt32LE(data.length,18);a.writeUInt32LE(raw.length,22);a.writeUInt16LE(name.length,26);
  local.push(a,name,data);
  const b=Buffer.alloc(46);b.writeUInt32LE(0x02014b50);b.writeUInt16LE(20,4);b.writeUInt16LE(20,6);b.writeUInt16LE(8,10);b.writeUInt16LE(33,14);b.writeUInt32LE(crc,16);b.writeUInt32LE(data.length,20);b.writeUInt32LE(raw.length,24);b.writeUInt16LE(name.length,28);b.writeUInt32LE(offset,42);
  central.push(b,name);offset+=a.length+name.length+data.length;size+=b.length+name.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}
function date(d:Date|null){return d?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(d):'—';}
/** Export exactly the owner-authorized aggregate; never query or serialize individual answers here. */
export function buildSurveyWorkbook(report:SurveyReport,meta:{title:string;startAt:Date|null;endAt:Date|null}):Buffer{
 if(!report.closed||!report.detailsAvailable)throw new Error('Survey export unavailable');
 const summary:Sheet={name:'Сводка',headers:['Показатель','Значение'],widths:[34,72],rows:[['Опрос',meta.title],['Начало (МСК)',date(meta.startAt)],['Окончание (МСК)',date(meta.endAt)],['Аудитория',report.audienceCount],['Ответили',report.completed],['Не ответили',Math.max(0,report.audienceCount-report.completed)],['Охват, %',report.coverage],['Всего ответов на вопросы',report.answerCount],['Конфиденциальность','Только обезличенный отчёт. Данные ниже порога раскрытия скрыты.'],['Методика','Доли рассчитаны от числа ответивших на вопрос; при множественном выборе их сумма может превышать 100%.']]};
 const questions:Sheet={name:'Вопросы',headers:['№','Вопрос','Тип','Ответили','Средняя оценка','Примечание'],widths:[8,70,24,16,20,60],rows:[]};
 const options:Sheet={name:'Распределения',headers:['№','Вопрос','Вариант ответа','Количество','Доля, %'],widths:[8,60,64,16,16],rows:[]};
 const texts:Sheet={name:'Свободные ответы',headers:['№','Вопрос','Ответ'],widths:[8,60,95],rows:[]};
 const comments:Sheet={name:'Комментарии',headers:['№','Вопрос','Комментарий'],widths:[8,60,95],rows:[]};
 for(const [i,q] of report.questions.entries()){
  const n=i+1;
  const notes=[q.suppressed?'Данные скрыты: недостаточно ответов.':'',q.commentsSuppressed?'Комментарии скрыты: недостаточно комментариев.':'',!q.suppressed&&q.textCount>q.texts.length?`Свободные ответы: показано ${q.texts.length} из ${q.textCount}.`:'',!q.commentsSuppressed&&(q.commentCount||0)>(q.comments?.length||0)?`Комментарии: показано ${q.comments?.length||0} из ${q.commentCount}.`:''].filter(Boolean).join(' ');
  questions.rows.push([n,q.title,({single:'Один вариант',multi:'Несколько вариантов',rating:'Оценка',text:'Свободный ответ'} as Record<string,string>)[q.type]||q.type,q.suppressed?null:q.answered,q.suppressed?null:(q.average??null),notes]);
  if(!q.suppressed){for(const o of q.options)options.rows.push([n,q.title,o.label,o.count,q.answered?Math.round(1000*o.count/q.answered)/10:0]);for(const t of q.texts)texts.rows.push([n,q.title,t]);}
  if(!q.commentsSuppressed)for(const c of q.comments||[])comments.rows.push([n,q.title,c]);
 }
 const sheets=[summary,questions,options,texts,comments];
 const files:Record<string,string>={'[Content_Types].xml':xmlHeader+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`, '_rels/.rels':xmlHeader+`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`, 'xl/workbook.xml':xmlHeader+`<workbook xmlns="${ns}" xmlns:r="${rel}"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s,i)=>`<sheet name="${xml(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`, 'xl/_rels/workbook.xml.rels':xmlHeader+`<Relationships xmlns="${pkg}">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`, 'xl/styles.xml':styles};
 for(const [i,s] of sheets.entries())files[`xl/worksheets/sheet${i+1}.xml`]=sheetXml(s);
 return zip(files);
}
