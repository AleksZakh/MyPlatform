import {shortName,emptySupplierNames} from '~~/shared/lab-reviewed-documents/registry';
import type {Prisma,PrismaClient} from '@prisma/client';
import type {RegistryChoiceField,RegistryFilterOption} from '~~/shared/lab-reviewed-documents/registry';

/** References are selected by ID, even when names are identical. Historical options remain selectable.
 * Partial viewers only see references appearing in non-archived documents, not the entire dictionaries. */
export async function registryFilterOptions(db:PrismaClient,field:RegistryChoiceField,search:string,page:number,full:boolean,source:'reference'|'text',currentReviewerIds:readonly number[]=[],scope?:Prisma.LabReviewedDocumentWhereInput){
  const match={contains:search,mode:'insensitive' as const};
  const document=scope?{AND:[scope]}:{archivedAt:null};
  const dictionary=full&&!scope;
  const paging={skip:(page-1)*25,take:26};
  const nameOrder=[{name:'asc' as const},{id:'asc' as const}],select={id:true,name:true} as const;
  const refs=(rows:{id:number;name:string}[]):RegistryFilterOption[]=>rows.map(x=>({value:`id:${x.id}`,label:x.name}));
  const literals=(values:(string|null)[]):RegistryFilterOption[]=>values.flatMap(v=>v===null||!v.trim()?[]:[{value:`text:${v}`,label:v}]);
  let rows:RegistryFilterOption[]=[];
  switch(field){
    case 'basis':{
      if(source==='text'){
        const list=await db.labReviewedDocument.groupBy({by:['guaranteeLetterNumber'],where:{...document,contractId:null,guaranteeLetterNumber:{...match,not:''},NOT:{guaranteeLetterNumber:null}},orderBy:{guaranteeLetterNumber:'asc'},...paging});rows=literals(list.map(x=>x.guaranteeLetterNumber));
      }else{
        const used={objects:{some:{documents:{some:document}}}};
        const list=await db.labReviewContract.findMany({where:{AND:[dictionary?{OR:[{isActive:true},used]}:used,{OR:[{number:match},{title:match}]}]},select:{id:true,number:true,title:true},orderBy:[{number:'asc'},{id:'asc'}],...paging});rows=refs(list.map(x=>({id:x.id,name:x.title?`${x.number} — ${x.title}`:x.number})));
      }break;
    }
    case 'object':{const used={OR:[{reviewedDocuments:{some:document}},{additionalReviews:{some:{document}}}]};rows=refs(await db.testObject.findMany({where:{name:match,...(dictionary?{OR:[{deletedAt:null},used]}:used)},select,orderBy:nameOrder,...paging}));break;}
    case 'supplier':case 'contractor':{
      const supplier=field==='supplier';const used=supplier?{OR:[{suppliedDocuments:{some:document}},
        {contractedDocuments:{some:{...document,OR:[{supplierId:null},{supplier:{name:{in:emptySupplierNames}}}]}}}]}:{contractedDocuments:{some:document}};
      const active=supplier?{isActive:true,isSupplier:true}:{isActive:true,isContractor:true};
      rows=refs(await db.labReviewCounterparty.findMany({where:{name:supplier?{...match,notIn:emptySupplierNames}:match,...(dictionary?{OR:[active,used]}:used)},select,orderBy:nameOrder,...paging}));break;
    }
    case 'layer':{
      if(source==='text'){const list=await db.labReviewedDocument.groupBy({by:['constructionLayerText'],where:{...document,constructionLayerId:null,constructionLayerText:{...match,not:''},NOT:{constructionLayerText:null}},orderBy:{constructionLayerText:'asc'},...paging});rows=literals(list.map(x=>x.constructionLayerText));}
      else{const used={documents:{some:document}};rows=refs(await db.labReviewConstructionLayer.findMany({where:{name:match,...(dictionary?{OR:[{isActive:true},used]}:used)},select,orderBy:nameOrder,...paging}));}break;
    }
    case 'code':{const used={documents:{some:document}};const list=await db.labReviewDocumentType.findMany({where:{AND:[dictionary?{OR:[{isActive:true},used]}:used,{OR:[{name:match},{code:match}]}]},select:{id:true,name:true,code:true},orderBy:[{code:'asc'},{id:'asc'}],...paging});rows=refs(list.map(x=>({id:x.id,name:`${x.code} — ${x.name}`})));break;}
    case 'reviewers':{
      if(source==='text'){
        const history=await db.rrdHistoricalReviewer.findMany({
          where:{name:match,documents:{some:document}},select,orderBy:nameOrder,...paging
        });
        rows=history.map(r=>({value:'history:'+r.id,label:shortName(r.name)}));
        break;
      }
      // Partial viewers see historical reviewers only. Full viewers can also select the verified central OLC roster.
      const used={reviewedDocumentsChecked:{some:{document}}};
      const list=await db.user.findMany({where:{AND:[dictionary&&currentReviewerIds.length?{OR:[used,{id:{in:[...currentReviewerIds]}}]}:used,{OR:[{fullName:match},{login:match}]}]},select:{id:true,fullName:true,login:true},orderBy:[{fullName:'asc'},{id:'asc'}],...paging});rows=refs(list.map(x=>({id:x.id,name:x.fullName?(x.login?`${shortName(x.fullName)} (${x.login})`:shortName(x.fullName)):x.login||String(x.id)})));break;
    }
    case 'materials':case 'manufacturers':{
      // Handler enforces CREATE; defensive check before touching the restricted dictionary.
      if(!full)throw new Error('Restricted filter');
      // Both criteria must match the same ingredient line, even in the dependent menus.
      const terms=Array.isArray(scope?.AND)?scope.AND:[]
      const criterion=terms.find(t=>t.materials?.some)?.materials?.some
      const linked={reviewedDocumentLines:{some:{...criterion,document}}}
      const where={name:match,OR:[...(dictionary?[{deletedAt:null}]:[]),linked]}
      rows=refs(field==='materials'
        ?await db.material.findMany({where,select,orderBy:nameOrder,...paging})
        :await db.labReviewCounterparty.findMany({where:{name:match,OR:[...(dictionary?[{isActive:true,isManufacturer:true}]:[]),linked]},select,orderBy:nameOrder,...paging}))
      break
    }
    case 'incomingNumber':{const list=await db.labReviewedDocument.groupBy({by:['incomingNumber'],where:{...document,incomingNumber:{...match,not:''}},orderBy:{incomingNumber:'asc'},...paging});rows=literals(list.map(x=>x.incomingNumber));break;}
    case 'mixture':{const plain=search.replace(/F([₁₂])(?=\s+\d)/gi,(_,i)=>i==='₁'?'F1':'F2');const list=await db.labReviewedDocument.groupBy({by:['mixtureDescription'],where:{AND:[document,{mixtureDescription:{not:''}},{NOT:{mixtureDescription:null}},{OR:[{mixtureDescription:match},{mixtureDescription:{contains:plain,mode:'insensitive'}}]}]},orderBy:{mixtureDescription:'asc'},...paging});rows=literals(list.map(x=>x.mixtureDescription));break;}
    case 'composition':{const list=await db.labReviewedDocument.groupBy({by:['compositionNumber'],where:{...document,compositionNumber:{...match,not:''},NOT:{compositionNumber:null}},orderBy:{compositionNumber:'asc'},...paging});rows=literals(list.map(x=>x.compositionNumber));break;}
  }
  return {rows:rows.slice(0,25),hasNext:rows.length>25};
}
