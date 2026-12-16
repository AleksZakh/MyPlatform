const test=require('node:test')
const assert=require('node:assert/strict')
const {planObjects}=require('../../scripts/rrd/objects-2025.cjs')
const doc=(object,key='recipe')=>({object,key})
const road='Капитальный ремонт автомобильной дороги 00 ОП МЗ 000-273 «Черниговка – Новополтавка – Семеновка – Басань» км 0+000 - км 9+100'
const first={id:101,name:'КР 00 ОП МЗ 000-273 км 0+000-км 9+100',fullName:road.replaceAll(' – ','-').replace(/«|»/g,''),deletedAt:null}
const second={id:102,name:'А/Д 00 ОП МЗ 000-273 км 9+100-км 32+983',fullName:'Автомобильная дорога 00 ОП МЗ 000-273 Черниговка-Новополтавка-Семеновка-Басань км 9+100- км 32+983',deletedAt:null}
const variant=road.replace('Новополтавка','Но-вополтавка')
const uncertain=road.replace('000-273','00-273').replace('0+000 - км 9+100','9+100 - км 32+983')
test('full names and wrapped route variants reuse the same sampling object',()=>{
 const p=planObjects([doc(road),doc(variant,'2')],[first,second],[])
 assert.deepEqual(p.conflicts,[])
 assert.equal(p.create.length,0)
 assert.equal(p.map.get(variant),101)
 assert.equal(p.map.get(road),101)
 assert.equal(p.report[0].documents,2)
})
test('two differently spelled names can need only one new object',()=>{
 const plan=planObjects([doc(road),doc(variant,'2')],[],[])
 assert.equal(plan.create.length,1)
 assert.equal(plan.map.get(variant),plan.map.get(road))
 assert.equal(plan.synonyms.get(road).length,2)
})
test('route numbers and kilometre ranges alone never cause an automatic merge',()=>{
 const plan=planObjects([doc(uncertain)],[first,second],[])
 assert.equal(plan.pending[uncertain],null)
 assert.equal(plan.conflicts.length,1)
 assert.deepEqual(plan.conflicts[0].ids,[102])
 assert.equal(plan.create.length,0)
 const manual=planObjects([doc(uncertain)],[first,second],[],{[uncertain]:102})
 assert.equal(manual.map.get(uncertain),102)
 assert.equal(planObjects([doc(uncertain)],[first,second],[],{[uncertain]:'NEW'}).create.length,1)
})
test('archived, duplicated, unknown and contradictory IDs are not silently accepted',()=>{
 assert.equal(planObjects([doc(road)],[{...first,deletedAt:new Date()}],[]).conflicts.length,1)
 assert.equal(planObjects([doc(road)],[first,{...first,id:108}],[]).conflicts.length,1)
 assert.equal(planObjects([doc(road)],[first],[],{[road]:506}).conflicts.length,1)
 assert.throws(()=>planObjects([doc(road)],[first],[],{typo:102}))
 const p=planObjects([{...doc(road),extraObjects:[uncertain]}],[first,second],[],{[uncertain]:101})
 assert.match(p.conflicts.at(-1).reason,/разными/)
})
test('previously imported document keeps its chosen ID on rechecking',()=>{
 const result=planObjects([doc(uncertain)],[first,second],[{sourceKey:'recipe',objectId:102,additionalObjects:[]}])
 assert.equal(result.map.get(uncertain),102)
 assert.equal(result.create.length,0)
})

test('explicit spelling group creates one shared object and retains the variants on a repeated plan',()=>{
 const a=doc('Ремонт путепровода X','a'), b=doc('Ремонт путепро-вода Х','b')
 const title='Ремонт путепровода Х, км 15'
 const choices={[a.object]:{newName:title},[b.object]:{sameAs:a.object}}
 const plan=planObjects([b,a],[],[],choices)
 assert.deepEqual(plan.create,[{name:title}])
 assert.equal(plan.map.get(a.object),plan.map.get(b.object))
 assert.deepEqual(new Set(plan.synonyms.get(title)),new Set([a.object,b.object]))
 assert.equal(plan.report[0].documents,2)
 const rerun=planObjects([b,a],[{id:71,name:title}],[],choices)
 assert.equal(rerun.map.get(b.object),71)
 assert.equal(rerun.create.length,0)
})
test('a matching existing full name wins, aliases never combine separate database rows',()=>{
 const a=doc('Участок основной','a'),b=doc('Учас-ток основной','b')
 const choices={[b.object]:{sameAs:a.object}}
 const existing=[{id:1,name:'Объект',fullName:a.object}]
 const plan=planObjects([b,a],existing,[],choices)
 assert.equal(plan.map.get(b.object),1)
 assert.equal(plan.create.length,0)
 const both=[...existing,{id:2,name:b.object}]
 assert.equal(planObjects([a,b],both,[],choices).conflicts.length,1)
 assert.equal(planObjects([a,b],existing,[{sourceKey:'b',objectId:2}],choices).conflicts.length,1)
})
test('a grouped title cannot collapse the two objects of one TR, including when both are new',()=>{
 const p=planObjects([{...doc('A'),extraObjects:['B']}],[],[],{B:{sameAs:'A'}})
 assert.match(p.conflicts[0].reason,/разными/)
})
test('reject broken references, alias chains, cycles and overlapping new titles',()=>{
 const docs=[doc('a'),doc('b'),doc('c')]
 for(const op of [{a:{sameAs:'x'}},{a:{sameAs:'b'},b:{sameAs:'c'}},{a:{sameAs:'b'},b:{sameAs:'a'}},{a:{sameAs:'a'}},{b:{newName:'c'}},{b:{newName:'E'},a:{newName:'e'}},{a:{sameAs:'b',id:5}}]){
  assert.throws(()=>planObjects(docs,[],[],op))
 }
})
test('spelling review is opt-in and respects a supplied object ID',()=>{
 const docs=[doc('АБВ'),doc('А-БВ')]
 assert.equal(planObjects(docs,[],[]).create.length,2)
 const plan=planObjects(docs,[{id:22,name:'Участок'}],[],{'АБВ':22,'А-БВ':{sameAs:'АБВ'}})
 assert.equal(plan.map.get('А-БВ'),22)
})
test('reviewer hints cover surname order, ё and spaced initials without autoassigning people',()=>{
 const {reviewCandidates}=require('../../scripts/rrd/reviewer-check.cjs')
 const names=['Семёнов И.И.','Семёнов И.И.','Петров А.В.','Фамилия О.А.']
 const users=['Семенов Иван Иванович','Игорь Ильич Семёнов','Семёнов И. И.','Семёнов ИИ','Петров Артём','Лишний Пётр Петрович'].map((fullName,i)=>({id:i+1,fullName,status:'ACTIVE'}))
 const ids={'Петров А.В.':5}
 const [s,p,f]=reviewCandidates(names.map(reviewer=>({reviewer})),users,ids)
 assert.equal(s.documents,2)
 assert.equal(s.status,'несколько совпадений')
 assert.equal(s.selectedId,null)
 assert.equal(s.candidates.length,4)
 assert.equal(p.selectedId,5)
 assert.equal(f.candidates.length,0)
 assert.deepEqual(ids,{'Петров А.В.':5})
})
test('a possible match in the full directory requires a decision and cannot auto-assign the ID',()=>{
 const {existingHints}=require('../../scripts/rrd/objects-2025.cjs')
 const existing=[{id:5,name:'КР а/д М-4 Дон, км 933–974'},{id:6,name:'КР а/д М-4 Дон, км 974–1024'},{id:7,name:'КР а/д М-4 Дон, км 933–974',deletedAt:'2025-01-01'}]
 const p=planObjects([doc('Капитальный ремонт автомобильной дороги М-4 «Дон» км 933–974')],existing,[])
 const hints=existingHints(p.report,existing)
 assert.equal(p.create.length,1)
 assert.deepEqual(hints[0].candidates.map(c=>c.id),[5])
})
