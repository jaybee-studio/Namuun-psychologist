import assert from 'node:assert/strict';
import worker from './worker.mjs';
const env={TELEGRAM_BOT_TOKEN:'test',TELEGRAM_CHAT_ID:'-123',TURNSTILE_SECRET:'test'};
const messages=[];
globalThis.fetch=async(url,opt)=>{
 if(url.includes('siteverify'))return Response.json({success:true,hostname:'namuun.site',action:'namuun_booking'});
 const p=JSON.parse(opt.body);messages.push(p);return Response.json({ok:true,result:{message_id:1,chat:{id:-123}}});
};
const day=new Date(Date.now()+86400000).toISOString().slice(0,10);
const base={name:'Тест',tel:'80800000',date:day,time:'10:00',mode:'Биечлэн',token:'fake',service:'Ганцаарчилсан зөвлөгөө'};
async function req(payload){return worker.fetch(new Request('https://example.invalid/booking',{method:'POST',headers:{Origin:'https://namuun.site','Content-Type':'application/json'},body:JSON.stringify(payload)}),env)}
assert.equal((await req(base)).status,200);
assert.match(messages.at(-1).text,/Сайн сонсогч.*407 тоот/);
assert.doesNotMatch(messages.at(-1).text,/Имэйл:/);
assert.equal((await req({...base,mode:'Онлайн'})).status,400);
const online={...base,mode:'Онлайн',tel:'+821012345678',location:'БНСУ, Сөүл',timezone:'Asia/Seoul',email:'example@example.invalid'};
assert.equal((await req(online)).status,200);
assert.match(messages.at(-1).text,/11:00.*GMT\+9/);
assert.match(messages.at(-1).text,/БНСУ, Сөүл/);
assert.match(messages.at(-1).text,/example@example.invalid/);
assert.match(messages.at(-1).text,/10:00 \(Улаанбаатар, UTC\+8\)/);
assert.equal(messages.at(-1).protect_content,true);
for (const change of [{timezone:'bad zone'},{email:'a'},{location:'a\nb'},{email:'a@example.invalid\nX'}, {additional:'x'}]) {
  const previous=messages.length;let r=await req({...online,...change});assert.equal(r.status,400);assert.equal(messages.length,previous);
}
assert.equal((await req({...base,email:'example@example.invalid'})).status,400);
const west={...online,timezone:'America/Los_Angeles',location:'АНУ, Лос Анжелес'};
assert.equal((await req(west)).status,200);
assert.match(messages.at(-1).text,/орон нутгийн цаг: \d{4}-\d{2}-\d{2} \d{2}:00 GMT[-−]/);
console.log('Worker validation + Telegram formatting: PASS (mock only)');
