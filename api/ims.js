// Diagnostic only. Candidate URLs must be validated before use as weather data.
const root='https://ims.gov.il/sites/default/files/ims_data/xml_files/';
const feeds={forecast:'isr_cities_1week_6hr_forecast.xml',observations:'observ.xml',recent:'imslasthour.xml',national:'isr_country.xml',hourly:'isr_cities_1hr.xml'};
const cache=new Map(),pending=new Map();

const field=(xml,name)=>xml.match(new RegExp('<'+name+'\\s*>([^<]*)</'+name+'>'))?.[1]?.trim()??null;
const number=(xml,name)=>{const v=field(xml,name);return v!==null&&v!==''&&Number.isFinite(Number(v))?Number(v):null};
export function parseForecast(raw){
 if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('Unsupported XML declaration');
 const issue=field(raw,'IssueDateTime');
 const locations=[];
 for(const m of raw.matchAll(/<Location>\s*([\s\S]*?)<\/Location>/g)){
  const x=m[1],id=field(x,'LocationId'),name=field(x,'LocationNameEng'),latitude=number(x,'DisplayLat'),longitude=number(x,'DisplayLon');
  if(!id||!name||latitude===null||longitude===null||Math.abs(latitude)>90||Math.abs(longitude)>180)continue;
  const forecasts=[];
  for(const f of x.matchAll(/<Forecast>\s*([\s\S]*?)<\/Forecast>/g)){
   const t=field(f[1],'ForecastTime');
   if(!t||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t))continue;
   forecasts.push({time:t.replace(' ','T'),temperature:number(f[1],'Temperature'),humidity:number(f[1],'RelativeHumidity'),feelsLike:number(f[1],'FeelsLike'),rain:number(f[1],'Rain'),windSpeed:number(f[1],'WindSpeed'),windDirection:number(f[1],'WindDirection'),weatherCode:number(f[1],'WeatherCode'),uvIndex:number(f[1],'UVIndex')});
  }
  if(forecasts.length)locations.push({id,name,latitude,longitude,forecasts});
 }
 if(!issue||!locations.length)throw Error('Unexpected forecast schema');
 return {issue,locations};
}
function israelTime(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second}
export function distance(a,b,c,d){const rad=Math.PI/180;const x=Math.sin((c-a)*rad/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,x)))}


export function parseHourlyObservations(raw,now=Date.now()){
 if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('Unsupported XML declaration');
 const obs=raw.match(/<Observations(?:\s[^>]*)?>([\s\S]*?)<\/Observations>/)?.[1];
 if(!obs)throw Error('Missing Observations');
 const stations=[];
 for(const m of obs.matchAll(/<Observation(?:\s[^>]*)?>([\s\S]*?)<\/Observation>/g)){
  const x=m[1],station=x.match(/<Station(?:\s[^>]*)?>([\s\S]*?)<\/Station>/)?.[1];
  if(!station)continue;
  const id=field(station,'StationNumber'),name=field(station,'StationName'),latitude=number(station,'StationLatitude'),longitude=number(station,'StationLongitude'),t=field(x,'DateTime');
  if(!id||!name||latitude===null||longitude===null||Math.abs(latitude)>90||Math.abs(longitude)>180||!t||!/^\d{4}-\d{2}-\d{2} \d{2}:00(?::00)?$/.test(t))continue;
  const time=t.replace(' ','T')+(t.length===16?':00':'')+'Z',ms=Date.parse(time);
  if(!Number.isFinite(ms)||now-ms>3*3600000||ms>now+300000)continue;
  const p=Object.create(null);
  for(const a of x.matchAll(/<Parameter(?:\s[^>]*)?>([\s\S]*?)<\/Parameter>/g)){const k=field(a[1],'ParameterShortName'),v=number(a[1],'ParameterValue');if(k&&v!==null)p[k]=v;}
  const temperature=p.TT>=-600&&p.TT<=600?p.TT/10:null;
  if(temperature===null)continue;
  stations.push({id,name,latitude,longitude,time,temperature,humidity:p.RH>=0&&p.RH<=100?p.RH:null,windKmh:p.FF>=0&&p.FF<=1000?p.FF/10*3.6:null,rainHour:p.R01>=0&&p.R01<=3000?p.R01/10:null,dewPoint:p.TD>=-800&&p.TD<=600?p.TD/10:null,pressureHpa:p.PO>=5000&&p.PO<=11000?p.PO/10:null,visibilityKm:p.VV>=0&&p.VV<=100000?p.VV/1000:null});
 }
 return stations;
}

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
  let parsed=null; if(xml&&key==='forecast'&&tag==='LocationForecasts'){try{parsed=parseForecast(raw)}catch{}}
  let stationRows=null;if(xml&&key==='observations'&&tag==='SurfaceHourlyObservations'){try{stationRows=parseHourlyObservations(raw)}catch{}}
  return {stationRows,parsed,key,url,checkedAt,status:xml?'candidate_xml':'unexpected_format',httpStatus:r.status,bytes:size,rootTag:xml?tag:null,schemaSample:xml?raw.slice(0,12000):null,lastModified:r.headers.get('last-modified'),contentType:r.headers.get('content-type'),note:'Schema and data freshness not yet verified'};
 }catch{return {key,url,checkedAt,status:'unavailable',note:'Network, redirect, size or timeout error'};}
}
export default async function handler(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'GET only'});}
 const key=req.query.feed;
 if(typeof key!=='string'||!Object.hasOwn(feeds,key))return res.status(400).json({error:'Unknown feed',feeds:Object.keys(feeds)});
 const hit=cache.get(key);let result;
 if(hit&&Date.now()-hit.time<(hit.result.status==='candidate_xml'?600000:30000))result=hit.result;
 else {if(!pending.has(key))pending.set(key,probe(key).then(result=>{cache.set(key,{result,time:Date.now()});return result;}).finally(()=>pending.delete(key)));result=await pending.get(key);}
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=600');
 const {schemaSample,parsed,stationRows,...metadata}=result;
 if(req.query.view==='data'){
  res.setHeader('Cache-Control','no-store');
  if(key!=='forecast'&&key!=='observations')return res.status(400).json({error:'Unsupported data feed'});
  const lat=Number(req.query.lat),lon=Number(req.query.lon);
  if(typeof req.query.lat!=='string'||typeof req.query.lon!=='string'||!req.query.lat.trim()||!req.query.lon.trim()||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return res.status(400).json({error:'Valid lat and lon required'});
  if(key==='observations'){
   if(!stationRows?.length)return res.status(503).json({error:'Observation schema or fresh station rows unavailable'});
   const latest=new Map();for(const s of stationRows){if(Date.now()-Date.parse(s.time)>3*3600000)continue;const old=latest.get(s.id);if(!old||s.time>old.time)latest.set(s.id,s);}
   const nearest=[...latest.values()].map(x=>({x,km:distance(lat,lon,x.latitude,x.longitude)})).sort((a,b)=>a.km-b.km)[0];
   if(!nearest||nearest.km>25)return res.status(404).json({error:'No recent station observation within 25 km'});
   return res.status(200).json({source:'Israel Meteorological Service',mode:'experimental',verified:false,station:nearest.x,distanceKm:Math.round(nearest.km*10)/10,stationCount:latest.size,timeZone:'UTC'});
  }
  if(!parsed)return res.status(503).json({error:'Forecast schema unavailable'});
  const age=Date.now()-Date.parse(metadata.lastModified||'');
  if(!Number.isFinite(age)||age>24*3600000||age< -300000)return res.status(503).json({error:'File freshness unavailable or stale'});
  const nearest=parsed.locations.map(x=>({x,km:distance(lat,lon,x.latitude,x.longitude)})).sort((a,b)=>a.km-b.km)[0];
  if(nearest.km>25)return res.status(404).json({error:'No IMS forecast location within 25 km'});
  const {forecasts,...location}=nearest.x;
  const future=forecasts.filter(x=>x.time>=israelTime()).sort((a,b)=>a.time.localeCompare(b.time));
  if(!future.length)return res.status(503).json({error:'No future forecast records'});
  return res.status(200).json({source:'Israel Meteorological Service',mode:'experimental',verified:false,issue:parsed.issue,lastModified:metadata.lastModified,location,distanceKm:Math.round(nearest.km*10)/10,locationCount:parsed.locations.length,timeZoneAssumption:'Asia/Jerusalem',forecasts:future});
 }
 if(req.query.view==='schema')return res.status(200).json({...metadata,schemaSample:schemaSample??null,source:'Israel Meteorological Service',mode:'schema-discovery',verified:false});
 return res.status(200).json({...metadata,source:'Israel Meteorological Service',mode:'diagnostic',verified:false});
}
