const SITE = "https://namuun.site";
const TIMES = ["10:00","11:00","12:00","14:00","15:00","16:00","17:00"];
const SERVICES = new Set(["Ганцаарчилсан зөвлөгөө","Байгууллагын сургалт","Анхаарал төвлөрүүлэх дасгал, зөвлөгөө","Burnout-аас сэргийлэх нь","Сэтгэл зүйн боловсролтой эцэг эх","Оюуны төвлөрөл ба Бүтээмж","Мэргэжлийн харилцаа ба Сэтгэл зүйн хил хязгаар","Мэдрэмжээ удирдаж өөрийгөө таних нь","Нойрны дадлын тухай сургалт","Mindful Leadership","Түгшүүрийг ойлгох, зохицуулах арга","Сэтгэл хөдлөлөө хянах тархины дасгал","Оношилгоо"]);
const MODES = ["Биечлэн","Онлайн"];
const ADDRESS = "Сайн сонсогч сэтгэл зүйн төв, 13-р хороолол, Натурын баруун талд, UB Tower-ийн PLUS оффис төв, 4-р давхар, 407 тоот";
const CAP = 4096;
const required = ["name","tel","date","time","mode","token"];
const allowed = [...required,"service","location","timezone","email"];
const zone = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Ulaanbaatar", year:"numeric",month:"2-digit",day:"2-digit"});
const reply = (status, data, cors = true) => new Response(data ? JSON.stringify(data) : null, {
  status, headers: {"Content-Type":"application/json","Cache-Control":"no-store", ...(cors ? {
    "Access-Control-Allow-Origin":SITE, "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Access-Control-Allow-Headers":"Content-Type", "X-Booking-Features":"service, online-location, timezone, email, address", "Vary":"Origin"
  }: {})}
});
async function boundedJson(request) {
  const reader=request.body?.getReader();
  if(!reader) throw Error("body");
  const buffer=new Uint8Array(CAP);
  let size=0;
  while(true){
    const {done,value}=await reader.read();
    if(done) break;
    if(size+value.byteLength>CAP){await reader.cancel();throw Error("size")}
    buffer.set(value,size);size+=value.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(buffer.subarray(0,size)));
}
function localTime(date,time,timezone){
  if(!/^(?:[A-Za-z_+\-]+(?:\/[A-Za-z0-9_+\-]+){0,2})$/.test(timezone)||timezone.length>80) throw Error("timezone");
  const slot=new Date(date+"T"+time+":00+08:00");
  return new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZoneName:"shortOffset"}).format(slot);
}
export default {
  async fetch(request, env) {
    if(new URL(request.url).pathname!=="/booking") return reply(404,{ok:false},false);
    if(request.headers.get("Origin")!==SITE) return reply(403,{ok:false},false);
    if(request.method==="OPTIONS") return reply(204);
    if(request.method!=="POST") return reply(405,{ok:false});
    if(!(request.headers.get("Content-Type")||"").startsWith("application/json")) return reply(415,{ok:false});
    if(!env.TELEGRAM_BOT_TOKEN||!/^-[0-9]+$/.test(env.TELEGRAM_CHAT_ID||"")||!env.TURNSTILE_SECRET)
      return reply(503,{ok:false,reason:"not_configured"});
    let data;
    try{data=await boundedJson(request)}catch{return reply(400,{ok:false,reason:"invalid"})}
    if(!data||Array.isArray(data)||Object.keys(data).some(k=>!allowed.includes(k))||required.some(k=>typeof data[k]!=="string")||(Object.hasOwn(data,"service")&&!SERVICES.has(data.service)))
      return reply(400,{ok:false,reason:"invalid"});
    const name=data.name.trim().replace(/ {2,}/g," ");
    const tel=data.tel.replace(/[ -]/g,"");
    const {date,time,mode,token}=data;
    const online=mode==="Онлайн";
    const validDate=/^\d{4}-\d{2}-\d{2}$/.test(date)&&date>=zone.format(new Date())&&
      date<=zone.format(new Date(Date.now()+180*86400000));
    const validPhone=online?/^(?:\+\d{8,15}|\d{8})$/.test(tel):/^(?:\+976)?\d{8}$/.test(tel);
    if(!/^[\p{L}\p{M} .’'-]{1,60}$/u.test(name)||!validPhone||
      !validDate||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
      !TIMES.includes(time)||!MODES.includes(mode)||!token||token.length>2048)
      return reply(400,{ok:false,reason:"invalid"});
    let extra;
    if(online){
      const loc=typeof data.location==="string"?data.location.trim():"";
      const email=typeof data.email==="string"?data.email.trim():"";
      const tz=data.timezone;
      if(!/^[\p{L}\p{M}\p{N} .,'’()\-]{2,100}$/u.test(loc)||email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||typeof tz!=="string")
        return reply(400,{ok:false,reason:"online_details"});
      try{extra=["Улс, хот: "+loc,"Цагийн бүс: "+tz,"Үйлчлүүлэгчийн орон нутгийн цаг: "+localTime(date,time,tz),"Имэйл: "+email]}
      catch{return reply(400,{ok:false,reason:"online_details"})}
    }else{
      if(["location","timezone","email"].some(k=>Object.hasOwn(data,k))) return reply(400,{ok:false,reason:"invalid"});
      extra=["Байршил: "+ADDRESS];
    }
    try {
      const v = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
        method:"POST",body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token}),signal:AbortSignal.timeout(8000)
      });
      const result=await v.json();
      if(!v.ok||!result.success||result.hostname!=="namuun.site"||result.action!=="namuun_booking")
        return reply(403,{ok:false,reason:"verification"});
    }catch{return reply(503,{ok:false,reason:"verification"})}
    const text=["Сайн сонсогч • Цаг авах шинэ хүсэлт","Нэр: "+name,"Утас: "+tel,...(data.service?["Үйлчилгээ: "+data.service]:[]),"Хэлбэр: "+mode,"Сонгосон цаг: "+date+" "+time+" (Улаанбаатар, UTC+8)",...extra,"Цаг хараахан баталгаажаагүй."].join("\n");
    try{
      const res=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(8500),
        body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text,protect_content:true,link_preview_options:{is_disabled:true}})
      });
      const json=await res.json();
      if(res.ok&&json.ok===true&&json.result?.message_id&&String(json.result?.chat?.id)===env.TELEGRAM_CHAT_ID) return reply(200,{ok:true});
      return reply(502,{ok:false,reason:"delivery"});
    }catch{return reply(504,{ok:false,reason:"uncertain"})}
  }
};
