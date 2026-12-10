// End-to-end workflow test against a running API with seeded data (npm run dev + npm run setup).
// Usage: node tests/journal.e2e.mjs
import fs from 'fs';
const B='http://localhost:4000/api';
const dir=decodeURIComponent(new URL('./fixtures', import.meta.url).pathname);
async function call(method, path, {token, role, body, form}={}) {
  const h={}; if(token) h.Authorization='Bearer '+token; if(role) h['X-Active-Role']=role;
  let b; if(form){b=form}else if(body){h['Content-Type']='application/json'; b=JSON.stringify(body)}
  const r=await fetch(B+path,{method,headers:h,body:b}); const t=await r.text(); let j; try{j=JSON.parse(t)}catch{j=t}
  if(!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j)}`); return j;
}
async function login(email){ const r=await call('POST','/auth/login',{body:{email,password:'Bjas@2026'}}); const v=await call('POST','/auth/login/verify',{body:{email,code:r.devOtp}}); return v.token; }
function fileForm(path, purpose, extra={}) { const f=new FormData(); f.append('files', new Blob([fs.readFileSync(path)]), path.split('/').pop()); f.append('purpose',purpose); for(const[k,v] of Object.entries(extra)) f.append(k,v); return f; }
const log=(...a)=>console.log('✔',...a);

// 1 guest submission with email OTP
const otp=await call('POST','/auth/otp/request',{body:{email:'new.author@example.org'}});
const {guestToken}=await call('POST','/auth/otp/verify',{body:{email:'new.author@example.org',code:otp.devOtp}});
const masters=async t=>call('GET',`/masters/${t}/items`);
const [sections,cats,checks,copy,coi,rej]=await Promise.all(['SECTION','CATEGORY','SUBMISSION_CHECKLIST','COPYRIGHT_STATEMENT','COI_STATEMENT','REJECTION_REASON'].map(masters));
const ms=await call('POST','/manuscripts',{token:guestToken,body:{title:'Dairy test manuscript',abstract:'abc',sectionId:sections[0].id,categoryIds:[cats[0].id],keywords:['dairy'],checklist:{items:[...checks,...copy,...coi].map(i=>i.id)},authorInfo:{name:'New Author',email:'new.author@example.org',country:'India',affiliation:'Uni',contactCountryCode:'+91',contactNumber:'99999'},contributors:[{name:'Co A',email:'co@example.org'}]}});
log('guest draft',ms.code);
await call('POST',`/manuscripts/${ms.id}/files`,{token:guestToken,form:fileForm(dir+'/manuscript.docx','SUBMISSION',{fileTypeLabel:'Article Text'})});
await call('POST',`/manuscripts/${ms.id}/actions/SUBMIT`,{token:guestToken,body:{}});
log('submitted');
const track=await call('GET',`/public/track?code=${ms.code}&email=new.author@example.org`); log('track:',track.status);

const eic=await login('eic@bjas.bt');
const dash=await call('GET','/dashboard',{token:eic,role:'EIC'}); log('EIC pending tasks',dash.tasks.pending.length);
await call('POST',`/manuscripts/${ms.id}/actions/CLAIM`,{token:eic,role:'EIC',body:{}});
const pool=await call('GET',`/users/pool?role=REVIEWER&categoryIds=${cats[0].id}`,{token:eic,role:'EIC'});
const ce=(await call('GET','/users/pool?role=COPY_EDITOR',{token:eic,role:'EIC'}))[0];
const pub=(await call('GET','/users/pool?role=PUBLISHER',{token:eic,role:'EIC'}))[0];
const revs=pool.filter(p=>['reviewer1@bjas.bt','reviewer2@bjas.bt'].includes(p.email));
try{ await call('POST',`/manuscripts/${ms.id}/actions/ACCEPT_SCREENING`,{token:eic,role:'EIC',body:{data:{reviewerIds:revs.map(r=>r.id),copyEditorIds:[ce.id],publisherIds:[pub.id]}}}); throw new Error('should fail without blinded'); }catch(e){ if(!String(e).includes('blinded')) throw e; log('guard: blinded file required'); }
await call('POST',`/manuscripts/${ms.id}/files`,{token:eic,role:'EIC',form:fileForm(dir+'/manuscript.docx','BLINDED_FOR_REVIEW')});
await call('POST',`/manuscripts/${ms.id}/actions/ACCEPT_SCREENING`,{token:eic,role:'EIC',body:{remarks:'Please review',data:{reviewerIds:revs.map(r=>r.id),copyEditorIds:[ce.id],publisherIds:[pub.id]}}});
log('accepted screening → under review');

for (const email of ['reviewer1@bjas.bt','reviewer2@bjas.bt']) {
  const t=await login(email);
  const list=await call('GET','/reviews',{token:t,role:'REVIEWER'});
  const r=list.find(x=>x.manuscript.code===ms.code);
  const detail=await call('GET',`/reviews/${r.id}`,{token:t,role:'REVIEWER'});
  if (JSON.stringify(detail).includes('new.author')) throw new Error('BLIND LEAK to reviewer');
  const msView=await call('GET',`/manuscripts/${ms.id}`,{token:t,role:'REVIEWER'});
  if (JSON.stringify(msView).includes('New Author')||JSON.stringify(msView).includes('new.author')) throw new Error('BLIND LEAK ms view');
  await call('POST',`/manuscripts/${ms.id}/files`,{token:t,role:'REVIEWER',form:fileForm(dir+'/review.docx','REVIEWED')});
  await call('POST',`/reviews/${r.id}/submit`,{token:t,role:'REVIEWER',body:{recommendation:'MINOR',comments:{abstract:'Tighten the abstract'}}});
  log('review submitted by',email,'(no author identity visible)');
}
let m=await call('GET',`/manuscripts/${ms.id}`,{token:eic,role:'EIC'}); log('status',m.status);
await call('POST',`/manuscripts/${ms.id}/actions/REQUEST_MINOR`,{token:eic,role:'EIC',body:{remarks:'Address reviewer comments'}});

// author account was created at screening acceptance; log in as the author
const notes=await call('GET','/manuscripts/'+ms.id,{token:guestToken});
if (JSON.stringify(notes).includes('Anita')||JSON.stringify(notes).includes('reviewer1@')) throw new Error('BLIND LEAK to author');
log('author sees',notes.reviews.length,'anonymised reviews:',notes.reviews.map(r=>r.alias).join(', '));
const revFile=notes.files.find(f=>f.purpose==='REVIEWED');
const dl=await fetch(`${B}/manuscripts/${ms.id}/files/${revFile.id}/download`,{headers:{Authorization:'Bearer '+guestToken}});
const buf=Buffer.from(await dl.arrayBuffer()); fs.writeFileSync(dir+'/dl.docx',buf);
await call('POST',`/manuscripts/${ms.id}/responses`,{token:guestToken,body:{responses:notes.reviews.map(r=>({reviewAlias:r.alias,section:'abstract',comment:'Tighten',response:'Done'}))}});
await call('POST',`/manuscripts/${ms.id}/files`,{token:guestToken,form:fileForm(dir+'/manuscript.docx','REVISION')});
await call('POST',`/manuscripts/${ms.id}/actions/RESUBMIT`,{token:guestToken,body:{}});
log('revision resubmitted');
await call('POST',`/manuscripts/${ms.id}/actions/ACCEPT`,{token:eic,role:'EIC',body:{}});
await call('POST',`/manuscripts/${ms.id}/files`,{token:eic,role:'EIC',form:fileForm(dir+'/manuscript.docx','FINAL')});
await call('POST',`/manuscripts/${ms.id}/actions/SEND_FINAL`,{token:eic,role:'EIC',body:{}});
await call('POST',`/manuscripts/${ms.id}/actions/CONFIRM_PUBLICATION`,{token:guestToken,body:{}});
log('author consented');
const cet=await login('copyeditor@bjas.bt');
await call('POST',`/manuscripts/${ms.id}/files`,{token:cet,role:'COPY_EDITOR',form:fileForm(dir+'/manuscript.docx','COPYEDITED')});
await call('POST',`/manuscripts/${ms.id}/actions/COMPLETE_COPYEDIT`,{token:cet,role:'COPY_EDITOR',body:{}});
const pt=await login('publisher@bjas.bt');
const vols=await call('GET','/publishing/volumes',{token:pt,role:'PUBLISHER'});
const styles=await masters('CITATION_STYLE');
const prev=await call('POST','/publishing/citations/preview',{token:pt,role:'PUBLISHER',body:{styleId:styles[1].id,fields:{authors:'Dorji S',year:'2025',title:'Milk yield and composition of Jersey crossbred cattle under smallholder management in western Bhutan',journal:'BJAS',volume:'8',issue:'1',pages:'1-12'}}});
log('citation formatted; BJAS suggestion:',prev.suggestion?.articleCode);
const f=new FormData(); f.append('manuscript',new Blob([fs.readFileSync(dir+'/final.pdf')]),'final.pdf');
f.append('data',JSON.stringify({volumeId:vols[0].id,manuscriptId:ms.id,articleCode:'BJAS-TEST-'+Date.now(),title:'Dairy test manuscript',pages:'20-30',publishedAt:new Date().toISOString(),authors:[{name:'New Author'}],keywords:['dairy'],citations:[{styleId:styles[1].id,formatted:prev.formatted,citedArticleId:prev.suggestion?.id}]}));
const art=await call('POST','/publishing/articles',{token:pt,role:'PUBLISHER',form:f});
m=await call('GET',`/manuscripts/${ms.id}`,{token:eic,role:'EIC'}); log('final status',m.status,'article',art.id);
const pa=await call('GET',`/public/articles/${prev.suggestion.id}`); log('cited-by on cited article:',pa.citedBy.length);
const rep=await call('GET','/reports/EIC',{token:eic,role:'EIC'}); log('EIC report rows',rep.rows.length,'summary',rep.summary.slice(0,3).map(s=>s.label+'='+s.value).join(', '));
for (const fmt of ['xlsx','pdf','pptx']) { const r=await fetch(`${B}/reports/EIC/export?format=${fmt}`,{headers:{Authorization:'Bearer '+eic,'X-Active-Role':'EIC'}}); log('export',fmt,r.status,(await r.arrayBuffer()).byteLength,'bytes'); }
