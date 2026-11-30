// Diagnostic only. Candidate URLs must be validated before use as weather data.
const root='https://ims.gov.il/sites/default/files/ims_data/xml_files/';
const feeds={forecast:'isr_cities_1week_6hr_forecast.xml',observations:'observ.xml',national:'isr_country.xml',hourly:'isr_cities_1hr.xml'};
const cache=new Map(),pending=new Map();
async function probe(key){
 const url=root+feeds[key], checkedAt=new Date().toISOString();
 try{
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(9000),headers:{Accept:'application/xml,text/xml,application/octet-stream'}});
  if(!r.ok)return {key,url,checkedAt,status:'unavailable',httpStatus:r.status};
  const reader=r.body.getReader();let size=0;const chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8*1024*1024)throw Error('response too large');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  const raw=Buffer.concat(chunks).toString('utf8').trim().replace(/^\uFEFF/,'');
  const match=raw.replace(/^<\?xml[^?]*\?>\s*/i,'').match(/^<([\w:.-]+)(?:\s|>)/);
  const tag=match?.[1];
  const xml=!!tag&&!/^(html|head|body)$/i.test(tag)&&!/^<!doctype/i.test(raw)&&new RegExp('</'+tag.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')+'>\\s*$','i').test(raw);
  return {key,url,checkedAt,status:xml?'candidate_xml':'unexpected_format',httpStatus:r.status,bytes:size,rootTag:xml?tag:null,schemaSample:xml&&key==='forecast'?raw.slice(0,6500):null,lastModified:r.headers.get('last-modified'),contentType:r.headers.get('content-type'),note:'Schema and data freshness not yet verified'};
 }catch{return {key,url,checkedAt,status:'unavailable',note:'Network, redirect, size or timeout error'};}
}
export default async function handler(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'GET only'});}
 const key=req.query.feed;
 if(typeof key!=='string'||!Object.hasOwn(feeds,key))return res.status(400).json({error:'Unknown feed',feeds:Object.keys(feeds)});
 const hit=cache.get(key);let result;
 if(hit&&Date.now()-hit.time<600000)result=hit.result;
 else {if(!pending.has(key))pending.set(key,probe(key).then(result=>{cache.set(key,{result,time:Date.now()});return result;}).finally(()=>pending.delete(key)));result=await pending.get(key);}
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=600');
 const {schemaSample,...metadata}=result;
 if(req.query.view==='schema')return res.status(200).json({...metadata,schemaSample:schemaSample??null,source:'Israel Meteorological Service',mode:'schema-discovery',verified:false});
 return res.status(200).json({...metadata,source:'Israel Meteorological Service',mode:'diagnostic',verified:false});
}
