import {test} from 'node:test'
import assert from 'node:assert/strict'
import {oitoChannels} from '../shared/utils/ointo-notification-preference'
import {mergePreferencesPatch,normalizePreferences,preferencesPatchSchema} from '../shared/utils/user-preferences'
import {selectReview,type ReviewFilter,type ReviewRow} from '../shared/ointo-review'

test('Старые профили. Отдельные настройки и общий запрет почты',()=>{
  assert.deepEqual(oitoChannels(null),{bell:true,email:true})
  for(const emailNotifications of [true,false])for(const oitoEmail of [true,false])for(const oitoBell of [true,false]){
    const data=normalizePreferences({notifications:{emailNotifications,oitoEmail,oitoBell}})
    assert.deepEqual(oitoChannels(data),{bell:oitoBell,email:oitoEmail&&emailNotifications})
  }
})
test('Старый клиент и повреждение постороннего поля не сбрасывают запрет',()=>{
  const saved=normalizePreferences({notifications:{oitoEmail:false,oitoBell:false,emailNotifications:false},display:{theme:'unknown'}})
  const merged=mergePreferencesPatch(saved,preferencesPatchSchema.parse({notifications:{success:false}}))
  assert.deepEqual(oitoChannels(merged),{bell:false,email:false})
  assert.equal(merged.notifications.emailNotifications,false)
  assert.equal(preferencesPatchSchema.safeParse({notifications:{oitoBell:'false'}}).success,false)
})
test('Отбор по причинам, номеру, наличию графика и несовпадению кода',()=>{
  const r:ReviewRow={line:26,code:'urb_001',name:'Прибор',inventory:'ИН-001',kind:'Поверка',flag:'',last:'',due:'',reference:'AB001',interval:'12',reasons:['Нет даты','Проверить номер'],schedules:[],assetId:2}
  const rows=[r,{...r,line:27,assetId:null},{...r,line:28,schedules:[{type:'Поверка',id:1,due:null,suspended:true}]}]
  const f:ReviewFilter={text:'прибор ab001',reason:'Нет даты',kind:'Поверка',state:'missing'}
  assert.deepEqual(selectReview(rows,f),[r])
  assert.deepEqual(selectReview(rows,{...f,state:'unknown'}),[rows[1]])
  assert.deepEqual(selectReview(rows,{...f,state:'present'}),[rows[2]])
  assert.deepEqual(selectReview(rows,{...f,reason:'Другое'}),[])
})
