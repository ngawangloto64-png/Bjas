// End-to-end proposal (LRTC→LRAC) & abstract workflow test. Usage: node tests/research.e2e.mjs
import fs from 'fs';
const B='http://localhost:4000/api'; const dir=decodeURIComponent(new URL('./fixtures', import.meta.url).pathname);
async function call(method, path, {token, role, body, form}={}) {
  const h={}; if(token) h.Authorization='Bearer '+token; if(role) h['X-Active-Role']=role;
  let b; if(form){b=form}else if(body){h['Content-Type']='application/json'; b=JSON.stringify(body)}
  const r=await fetch(B+path,{method,headers:h,body:b}); const t=await r.text(); let j; try{j=JSON.parse(t)}catch{j=t}
  if(!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j)}`); return j;
}
async function login(email){ const r=await call('POST','/auth/login',{body:{email,password:'Bjas@2026'}}); return (await call('POST','/auth/login/verify',{body:{email,code:r.devOtp}})).token; }
const users={}; const log=(...a)=>console.log('✔',...a);
const admin=await login('admin@bjas.bt');
const all=(await call('GET','/users?pageSize=100',{token:admin,role:'SYSTEM_ADMIN'})).rows; for(const u of all) users[u.email]=u.id;
const cats=await call('GET','/masters/CATEGORY/items'); const ft=await call('GET','/masters/FUNDING_TYPE/items');
const author=await login('author@bjas.bt');
const p=await call('POST','/proposals',{token:author,role:'AUTHOR',body:{type:'EXTERNAL',title:'Yak genomics',periodFrom:'2027-01-01',periodTo:'2028-01-01',thematicAreaIds:[cats[6].id],researcher:{name:'Sonam Dorji',email:'author@bjas.bt',contactNumber:'1717',contactCountryCode:'+975',timeEffort:50,agency:'NLRC'},funding:[{fundingTypeId:ft[2].id,donorName:'FAO',amount:50000}],materialTransfer:true}});
log('proposal',p.code);
try{await call('POST',`/proposals/${p.id}/actions/SUBMIT`,{token:author,role:'AUTHOR',body:{}})}catch(e){log('guard:',String(e).match(/incomplete: (.*?)"/)?.[1])}
for (const kind of ['PROPOSAL','MTA']) { const f=new FormData(); f.append('files',new Blob([fs.readFileSync(dir+'/manuscript.docx')]),'p.docx'); f.append('kind',kind); await call('POST',`/proposals/${p.id}/files`,{token:author,role:'AUTHOR',form:f}); }
await call('POST',`/proposals/${p.id}/actions/SUBMIT`,{token:author,role:'AUTHOR',body:{}});
const ms=await login('ms@bjas.bt');
await call('POST',`/proposals/${p.id}/actions/ACCEPT_SCREENING`,{token:ms,role:'MEMBER_SECRETARY',body:{data:{members:[{userId:users['lrtc.chair@bjas.bt'],role:'CHAIR'},{userId:users['ms@bjas.bt'],role:'MS'},{userId:users['lrtc.member@bjas.bt'],role:'MEMBER'}]}}});
let d=await call('GET',`/proposals/${p.id}`,{token:ms,role:'COMMITTEE_MEMBER'}); log('LRTC actions:',d.actions.map(a=>a.action).join(','));
await call('POST',`/proposals/${p.id}/actions/RECOMMEND_ACCEPT_EXTERNAL`,{token:ms,role:'COMMITTEE_MEMBER',body:{}});
const lms=await login('lrac.ms@bjas.bt');
await call('POST',`/proposals/${p.id}/actions/ASSIGN_LRAC`,{token:lms,role:'LRAC_MEMBER_SECRETARY',body:{data:{members:[{userId:users['lrac.chair@bjas.bt'],role:'CHAIR'},{userId:users['lrac.ms@bjas.bt'],role:'MS'}]}}});
await call('POST',`/proposals/${p.id}/actions/RECOMMEND_REVISION`,{token:lms,role:'COMMITTEE_MEMBER',body:{remarks:'Clarify sample size'}});
d=await call('GET',`/proposals/${p.id}`,{token:author,role:'AUTHOR'}); log('author actions:',d.actions.map(a=>a.action).join(','));
await call('PUT',`/proposals/${p.id}`,{token:author,role:'AUTHOR',body:{...d,title:'Yak genomics v2'}});
await call('POST',`/proposals/${p.id}/actions/RESUBMIT_LRAC`,{token:author,role:'AUTHOR',body:{}});
await call('POST',`/proposals/${p.id}/actions/RECOMMEND_ACCEPT`,{token:lms,role:'COMMITTEE_MEMBER',body:{}});
const lc=await login('lrac.chair@bjas.bt');
await call('POST',`/proposals/${p.id}/actions/ENDORSE`,{token:lc,role:'COMMITTEE_MEMBER',body:{}});
d=await call('GET',`/proposals/${p.id}`,{token:author,role:'AUTHOR'}); log('final',d.status,'version',d.version,'versions',d.versions.length);
const pdf=await fetch(`${B}/proposals/${p.id}/endorsement.pdf`,{headers:{Authorization:'Bearer '+author}}); log('endorsement pdf',pdf.status,(await pdf.arrayBuffer()).byteLength);
// abstracts
const ev=(await call('GET','/events',{token:author,role:'AUTHOR'}))[0];
const a=await call('POST','/abstracts',{token:author,role:'AUTHOR',body:{eventId:ev.id,title:'yak milk fat',body:'text',categoryIds:[cats[0].id],yearOfPublication:2026,authorInfo:{name:'Sonam Dorji',email:'author@bjas.bt',contactNumber:'1',designation:'LO',agency:'NLRC'}}});
await call('POST',`/abstracts/${a.id}/actions/SUBMIT`,{token:author,role:'AUTHOR',body:{}});
const am=await login('abstracts@bjas.bt');
await call('POST',`/abstracts/${a.id}/actions/ACCEPT_SCREENING`,{token:am,role:'ABSTRACT_MANAGER',body:{data:{members:[{userId:users['abstract.chair@bjas.bt'],role:'CHAIR'},{userId:users['abstracts@bjas.bt'],role:'MEMBER'}]}}});
await call('POST',`/abstracts/${a.id}/actions/RECOMMEND_ACCEPT`,{token:am,role:'ABSTRACT_MANAGER',body:{}});
const ac=await login('abstract.chair@bjas.bt');
await call('POST',`/abstracts/${a.id}/actions/ENDORSE`,{token:ac,role:'ABSTRACT_COMMITTEE',body:{}});
const ad=await call('GET',`/abstracts/${a.id}`,{token:author,role:'AUTHOR'}); log('abstract',ad.code,ad.title,ad.status);
for (const [e,r,c] of [['ms@bjas.bt','MEMBER_SECRETARY','PROPOSALS'],['abstracts@bjas.bt','ABSTRACT_MANAGER','ABSTRACTS'],['author@bjas.bt','AUTHOR','INDIVIDUAL']]) { const t=await login(e); const rep=await call('GET',`/reports/${c}`,{token:t,role:r}); const db=await call('GET','/dashboard',{token:t,role:r}); log(c,'rows',rep.rows.length,'| dashboard cards',db.cards.length); }
for (const r of ['SYSTEM_ADMIN']) { const db=await call('GET','/dashboard',{token:admin,role:r}); log('admin dash',db.cards.map(c=>c.label+'='+c.value).join('; ')); }
