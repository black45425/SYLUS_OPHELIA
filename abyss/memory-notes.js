// SYLUS_OPHELIA • existing notebook storage is kept separate.
if(new URLSearchParams(location.search).get('local-notes')==='1'){
(() => {
'use strict';
// Legacy private notebook and .sonote restore. No network access.
const dialog=document.querySelector('#notes');
const $=s=>dialog.querySelector(s);
const stage=$('#mn-stage'), switcher=$('#mn-switch'), message=$('#mn-message');
const openButton=document.querySelector('.notes-link');
const preview=null;
const STORE='sylus-ophelia.private-journal.v1';

const FORMAT='SO-MEMORY-1';
const LIMIT=2800000;
const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
const people=['진운','기욱','하우주','심성훈','이서언','공통','기타'];
const localDate=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
const uid=()=>Array.from(rand(16),b=>b.toString(16).padStart(2,'0')).join('');
function base64(arr){
  let txt='';
  for(let i=0;i<arr.length;i+=8192)txt+=String.fromCharCode(...arr.subarray(i,i+8192));
  return btoa(txt);
}
function bytes(value){
  if(typeof value!=='string'||value.length>4000000)throw Error('형식이 잘못된 파일이에요.');
  const data=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  if(base64(data)!==value)throw Error('잘못된 인코딩이에요.');
  return data;
}
class Notice extends Error {}
function check(flag,reason){if(!flag)throw new Notice(reason)}
function validate(entry,publicOnly){
  const ok=entry&&typeof entry==='object'&&/^[0-9a-f]{32}$/.test(entry.id)&&typeof entry.id==='string'
    &&typeof entry.title==='string'&&entry.title.length<=160
    &&typeof entry.body==='string'&&entry.body.length<=60000
    &&people.includes(entry.character)&&typeof entry.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(entry.date);
  check(ok,'일부 기록의 형식이 맞지 않아요. 원본 파일을 확인해 주세요.');
  const {id,title,character,date,body}=entry;
  if(!publicOnly)return {id,title,character,date,body};
  check(title.trim()&&body.trim()&&typeof entry.spoiler==='boolean','공개글 제목, 내용 또는 스포일러 표시가 누락됐어요.');
  return {id,title,character,date,body,spoiler:entry.spoiler};
}
function entries(list,publicOnly){
  check(Array.isArray(list),'글 목록을 읽을 수 없어요.');
  const result=list.map(e=>validate(e,publicOnly));
  check(new Set(result.map(e=>e.id)).size===result.length,'파일에 중복된 글 번호가 있어요.');
  return result;
}
async function derive(password,salt){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password.normalize('NFC')),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(key,salt,notes){
  const clear=encoder.encode(JSON.stringify(entries(notes,false)));
  check(clear.length<=LIMIT,'저장 공간이 부족해요. 백업한 후 오래된 메모를 정리해 주세요.');
  const iv=rand(12);
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(FORMAT)},key,clear);
  return JSON.stringify({format:FORMAT,salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(encrypted))});
}
async function unlock(raw,password){
  let salt,iv,data;
  try{
    const obj=JSON.parse(raw);
    if(obj.format!==FORMAT)throw Error();
    salt=bytes(obj.salt);iv=bytes(obj.iv);data=bytes(obj.ciphertext);
    if(salt.length!==16||iv.length!==12||data.length<18||data.length>LIMIT+16)throw Error();
  }catch{throw new Notice('개인 메모 백업 형식이 맞지 않아요. .sonote 파일을 확인해 주세요.')}
  const key=await derive(password,salt);
  try{
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(FORMAT)},key,data);
    const notes=entries(JSON.parse(decoder.decode(clear)),false);
    return {key,salt,notes,raw};
  }catch{throw new Notice('비밀번호가 다르거나 파일이 손상됐어요. 기존 기록은 바뀌지 않았어요.')}
}
function readLocal(){
  try{return localStorage.getItem(STORE)}
  catch{throw new Notice('브라우저가 기기 저장소를 차단했어요. 일반 창에서 사이트 저장 권한을 확인해 주세요.')}
}
function merged(existing,incoming){
  const sig=n=>JSON.stringify([n.date,n.character,n.title,n.body]);
  const byId=new Map(existing.map(n=>[n.id,n]));
  const seen=new Set(existing.map(sig)),result=existing.slice();
  for(const item of incoming){
    if(seen.has(sig(item)))continue;
    seen.add(sig(item));
    const n={...item,id:byId.has(item.id)?uid():item.id};
    byId.set(n.id,n);result.push(n);
  }
  return result;
}
let session=null,activeView='',publicFeed=null,staged=null,draft=null;
let generation=0,opBusy=false,revision=0,saved=0,saving=null;
let idleTimer=null,saveTimer=null,lastInteraction=0,posting=false;
const LOCK_MS=5*60*1000;
async function writeLocal(s,list,token){
  const raw=await seal(s.key,s.salt,list);
  const commit=()=>{
    check(token===generation,'다시 잠금을 풀어 주세요.');
    check(readLocal()===s.raw,'다른 탭에서 기록이 바뀌었어요. 변경 내용을 복사한 뒤 닫고 다시 열어 주세요.');
    try{localStorage.setItem(STORE,raw)}
    catch{throw new Notice('저장되지 않았어요. 기기 저장 공간과 브라우저 설정을 확인해 주세요.')}
    s.notes=list;s.raw=raw;
  };
  if(navigator.locks?.request)await navigator.locks.request(STORE,commit);
  else commit();
}
function download(name,contents){
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([contents],{type:'application/octet-stream'}));
  a.href=url;a.download=name;dialog.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function say(value=''){
  message.textContent=value;message.hidden=!value;
}
function errorText(e){return e instanceof Notice?e.message:'작업을 마치지 못했어요. 파일과 브라우저 설정을 확인해 주세요.'}
function escapeHTML(s){
  return String(s).replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
}
const press=(action,label,cls='',extra='')=>'<button type="button" data-mn="'+action+'" class="'+cls+'" '+extra+'>'+label+'</button>';
const rule=content=>'<div class="mn-rule mn-actions">'+content+'</div>';
const wave='<svg aria-hidden="true" viewBox="0 0 92 62" fill="none" stroke="currentColor" stroke-width="1.15"><path d="M4 42Q13 39 22 42T40 42T58 42T76 42T90 42M16 49Q25 46 34 49T52 49T70 49M30 55Q39 52 48 55T65 55"/><path d="M26 36A21 21 0 0 1 61 18A16 16 0 0 0 43 36M64 3V17M57 10H71M59 5L69 15M69 5L59 15M73 24v8M69 28h8"/></svg>';
const arrow='<svg class="arrow" aria-hidden="true"><use href="#arrow"/></svg>';
const spread=(caption,html)=>'<div class="mn-spread"><div class="mn-sea" aria-hidden="true"><div class="mn-rubric">'+caption+'</div><p class="mn-tide" lang="en">Sea of <span>Kindred Spirits.</span></p></div><div class="mn-page">'+html+'</div></div>';
const wide=html=>'<div class="mn-page wide">'+html+'</div>';
const options=(selected,all=false)=>(all?'<option value="">전체 인물</option>':'')+people.map(n=>'<option value="'+n+'"'+(selected===n?' selected':'')+'>'+n+'</option>').join('');
const filter='<div class="mn-filter"><input type="search" id="mn-find" placeholder="제목과 내용 검색" aria-label="제목과 내용 검색" autocomplete="off"><select aria-label="인물별 보기" id="mn-person">'+options('',true)+'</select></div>';
const meta=n=>'<div class="mn-meta"><span>'+escapeHTML(n.character)+'</span><time>'+escapeHTML(n.date.replaceAll('-','. '))+'</time>'+(n.spoiler?'<span class="mn-chip">스포일러</span>':'')+'</div>';
const localHint=preview||location.protocol==='file:'?'<p class="mn-attention">다운로드한 미리보기예요. 여기에 쓴 메모는 공개 사이트와 연결되지 않아요. 실제 기록은 배포한 사이트에서 시작하거나 암호화 백업으로 옮겨 주세요.</p>':'';
function render(view,content){
  say();activeView=view;posting=false;
  stage.innerHTML=content;
  switcher.querySelector('span').textContent=session?'잠그기':view==='gate'||view==='restore'?'닫기':'개인 메모';
  switcher.querySelector('svg').toggleAttribute('hidden',!session&&['gate','restore'].includes(view));
  $('.mn-scroll').scrollTop=0;
  const heading=stage.querySelector('h3');
  if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
}
function fillList(list,kind){
  const ul=$('#mn-list');
  const update=()=>{
    const term=$('#mn-find')?.value.trim().toLocaleLowerCase()||'',name=$('#mn-person')?.value;
    const shown=list.filter(n=>(!name||n.character===name)&&(!term||(n.title+' '+n.body).toLocaleLowerCase().includes(term)));
    const count=$('#mn-count');
    if(count)count.textContent=shown.length+'편';
    ul.innerHTML=shown.map(n=>'<li>'+press(kind,meta(n)+'<strong>'+escapeHTML(n.title||'제목 없는 메모')+'</strong>'+arrow,
      'mn-note','data-note="'+n.id+'"')+'</li>').join('');
    $('#mn-none').hidden=shown.length>0;ul.hidden=shown.length===0;
  };
  $('#mn-find')?.addEventListener('input',update);$('#mn-person')?.addEventListener('change',update);
  update();
}
function listing(n,empty){
  return (n?filter:'')+'<ul id="mn-list" class="mn-list" hidden></ul><div class="mn-empty" id="mn-none">'+wave+
    '<p>'+(n?'조건에 맞는 글이 없어요.':empty)+'</p></div>';
}
function gate(restore=false){
  check(globalThis.crypto?.subtle&&globalThis.crypto?.getRandomValues,'개인 메모는 HTTPS와 암호화를 지원하는 브라우저에서 열어 주세요.');
  const fresh=readLocal()===null;
  check(!restore||session||fresh,'현재 메모장을 먼저 열어 주세요. 개인 메모 목록에서 백업을 추가할 수 있어요.');
  const label=restore?'백업 불러오기':fresh?'이 기기의 잠금 메모':'이 기기의 메모 열기';
  const note=restore?session?'새 글만 추가해요. 같은 글의 다른 버전은 별도 메모로 보관해요.':'백업을 만들 때 설정한 비밀번호로 복원해요.':
    fresh?'이 브라우저에 나만의 메모장을 만들어요. 제목과 내용은 비밀번호로 암호화하며 다른 방문자와 공유되지 않아요.':
    '이 브라우저에 보관된 감상 기록이에요. 창을 닫거나 5분 동안 사용하지 않으면 다시 잠겨요.';
  const create=fresh&&!restore;
  const secret='<label><span>'+(restore?'백업 비밀번호':create?'새 비밀번호':'비밀번호')+
    '</span><input type="password" id="mn-secret" autocomplete="off" required maxlength="256" '+(create?'placeholder="12자 이상의 긴 문장"':'')+'></label>';
  render(restore?'restore':'gate',spread('Private Journal','<h3>'+label+'</h3><p class="mn-caption">'+note+'</p>'+localHint+
    '<form id="mn-auth" autocomplete="off" class="mn-stack">'+
    (restore?'<label><span>암호화 백업 파일</span><input class="mn-file" type="file" accept=".sonote" id="mn-import" required></label>':'')+secret+
    (create?'<label><span>비밀번호 확인</span><input type="password" autocomplete="off" required maxlength="256" id="mn-checkpass"></label><p class="mn-caption">비밀번호를 잊으면 복구할 수 없어요. 기기 변경이나 브라우저 데이터 삭제 전에는 암호화 백업을 받아 두세요.</p>':'')+
    '<button class="mn-btn ink full" type="submit">'+(restore?'불러오기':create?'잠금 메모장 만들기':'잠금 풀기')+'</button></form>'+
    (restore?press(session?'private':'gate','← 돌아가기'):fresh?rule(press('restore','암호화 백업 불러오기','mn-link')):'')));
  $('#mn-auth').onsubmit=e=>{e.preventDefault();run(()=>authenticate(create,restore))};
}
async function authenticate(create,restore){
  const token=generation;
  const field=$('#mn-secret'),value=field.value;
  if(create){
    check(Array.from(value.normalize('NFC').trim()).length>=12,'비밀번호는 12자 이상 입력해 주세요.');
    check(value===$('#mn-checkpass').value,'두 비밀번호가 일치하지 않아요.');
    $('#mn-checkpass').value='';
  }
  field.value='';
  if(restore){
    const file=$('#mn-import').files[0];
    check(file&&file.size<4100000,'백업 파일을 확인해 주세요.');
    const incoming=await unlock(await file.text(),value);
    if(token!==generation)return;
    const target=session||{...incoming,raw:null,notes:[]};
    const list=session?merged(target.notes,incoming.notes):incoming.notes;
    const added=list.length-target.notes.length;
    if(!confirm('백업에서 메모 '+added+'편을 추가할까요? 기존 메모는 유지돼요.'))return;
    await writeLocal(target,list,token);
    if(token!==generation)return;
    session=target;
  }else if(create){
    check(readLocal()===null,'다른 탭에 저장된 기록이 있어요. 다시 열어 주세요.');
    const salt=rand(16),key=await derive(value,salt),fresh={key,salt,raw:null,notes:[]};
    if(token!==generation)return;
    await writeLocal(fresh,[],token);
    if(token!==generation)return;
    session=fresh;
  }else{
    const raw=readLocal(),existing=await unlock(raw,value);
    if(token!==generation)return;
    check(readLocal()===raw,'다른 탭에서 변경됐어요. 다시 열어 주세요.');
    session=existing;
  }
  staged=null;
  activity();privateHome();
}
function privateHome(){
  draft=null;revision=saved=0;
  const list=session.notes;
  render('private',wide(
    '<div class="mn-row"><h3>개인 메모</h3>'+press('new','＋ 메모 쓰기','mn-btn ink')+'</div>'+
    '<p class="mn-caption">이 기기의 잠금 메모예요. Supabase에 자동으로 올라가지 않아요.</p>'+
    localHint+listing(list.length,'메모리를 보고 떠오른 첫 느낌을 기록해 보세요.')+
    rule(press('backup','암호화 백업 받기','mn-link')+press('restore','백업 불러오기'))+
    '<p class="mn-caption">브라우저 데이터 삭제 전이나 기기를 바꿀 때는 .sonote 백업이 필요해요. 비공개로 보관해 주세요.</p>'));
  fillList(list,'edit');
}
function status(text,failed=false){
  const label=$('#mn-status');
  if(label){label.textContent=text;label.toggleAttribute('data-error',failed)}
}
function editor(entry,publicMode=false){
  revision=saved=0;
  draft=entry?{...entry}:{id:uid(),character:people[0],date:localDate(),title:'',body:'',spoiler:true};
  const existing=(publicMode?staged:session.notes).some(n=>n.id===draft.id);
  const title=publicMode?'공개 감상글 작성':'개인 메모 작성';
  const controls=publicMode?
    press('review','공개 전 확인','mn-btn ink')+(existing?press('removePost','공개 목록에서 빼기','mn-danger'):''):
    press('save','저장하고 닫기','mn-btn ink')+press('delete','메모 삭제','mn-danger');
  render(publicMode?'prepare':'edit',wide(
    '<div class="mn-row"><h3>'+title+'</h3>'+press(publicMode?'cancelPost':'private',publicMode?'작성 취소':'← 개인 메모')+'</div>'+
    (publicMode?'<p class="mn-attention">공개할 내용만 남겨 주세요. 이 사본은 임시 편집용이며 창을 닫으면 사라져요. 개인 메모 원본은 바뀌지 않아요.</p>':
     '<p class="mn-mode" id="mn-status" role="status">개인 메모는 입력하면 자동 저장돼요.</p>')+
    '<div id="mn-editor" class="mn-stack">'+
    '<div class="mn-fields"><label><span>인물</span><select id="mn-character" autocomplete="off">'+options(draft.character)+'</select></label>'+
    '<label><span>감상한 날</span><input type="date" id="mn-date" autocomplete="off"></label></div>'+
    '<label><span>메모리 이름 또는 제목</span><input id="mn-title" autocomplete="off" spellcheck="false" maxlength="160" placeholder="어떤 이야기를 봤나요?"></label>'+
    '<label><span>감상</span><textarea id="mn-body" autocomplete="off" spellcheck="false" maxlength="60000" placeholder="기억에 남은 장면이나 대사, 그때 든 생각을 적어 보세요."></textarea></label>'+
    (publicMode?'<label class="mn-check"><input type="checkbox" id="mn-spoiler">스포일러 안내 후 본문 열기</label>':'')+'</div>'+rule(controls)));
  $('#mn-title').value=draft.title;$('#mn-body').value=draft.body;$('#mn-date').value=draft.date;
  if(publicMode)$('#mn-spoiler').checked=draft.spoiler;
  $('#mn-editor').addEventListener('input',()=>{
    say();
    if(publicMode){posting=true;return}
    revision++;status('암호화해 저장하는 중…');
    clearTimeout(saveTimer);saveTimer=setTimeout(()=>{flush().catch(()=>{})},550);
  });
}
function formNote(isPublic){
  const n={id:draft.id,character:$('#mn-character').value,date:$('#mn-date').value||draft.date,
    title:$('#mn-title').value,body:$('#mn-body').value};
  if(isPublic){
    check(n.title.trim()&&n.body.trim(),'공개할 제목과 감상을 모두 입력해 주세요.');
    n.spoiler=$('#mn-spoiler').checked;
  }
  return validate(n,isPublic);
}
function upsert(list,n){return [n,...list.filter(e=>e.id!==n.id)]}
async function flush(){
  clearTimeout(saveTimer);
  const token=generation;
  if(saving)await saving;
  if(token!==generation||!session||activeView!=='edit'||revision===saved)return;
  const s=session;
  const pending=(async()=>{
    while(generation===token&&saved!==revision){
      const mark=revision,n=formNote(false);
      if(n.title.trim()||n.body.trim()||s.notes.some(e=>e.id===n.id))
        await writeLocal(s,upsert(s.notes,n),token);
      if(token!==generation)return;
      saved=mark;
    }
    status('이 브라우저에 암호화해 저장했어요.');
  })();
  saving=pending;
  try{await pending}
  catch(e){
    if(token===generation){status('저장 실패',true);say(errorText(e))}
    throw e;
  }finally{if(saving===pending)saving=null}
}
const lookup=(list,id)=>{
  const n=list?.find(e=>e.id===id);check(n,'목록을 다시 열어 주세요.');return n;
};
async function act(action,id){
  const token=generation;
  if(action==='gate'||action==='restore')return gate(action==='restore');
  if(!session)return;
  switch(action){
    case 'private': case 'save':
      if(activeView==='edit'){
        if(action==='save'){
          const n=formNote(false);check(n.title.trim()||n.body.trim(),'제목이나 감상을 입력해 주세요.');
          revision++;
        }
        await flush();if(token!==generation)return;
      }
      return privateHome();
    case 'new':return editor();
    case 'edit':return editor(lookup(session.notes,id));
    case 'backup':
      check(readLocal()===session.raw,'다른 탭에서 변경됐어요. 잠근 뒤 다시 열어 최신 기록을 백업해 주세요.');
      return download('memory-'+localDate()+'.sonote',session.raw);
    case 'delete':{
      if(!confirm('이 개인 메모를 삭제할까요? 공개 감상글은 변경되지 않아요.'))return;
      clearTimeout(saveTimer);
      if(saving)await saving;
      if(token!==generation)return;
      const list=session.notes.filter(n=>n.id!==draft.id);
      if(list.length!==session.notes.length)await writeLocal(session,list,token);
      if(token===generation)privateHome();
      return;
    }

  }
}
async function run(task){
  if(opBusy)return;
  opBusy=true;
  const token=generation;
  try{say();await task()}
  catch(e){if(token===generation)say(errorText(e))}
  finally{if(token===generation)opBusy=false}
}
function wipe(){
  generation++;clearTimeout(saveTimer);clearTimeout(idleTimer);
  session=null;draft=null;staged=null;saving=null;posting=false;lastInteraction=0;
  revision=saved=0;activeView='';opBusy=false;
  stage.replaceChildren();say();
  switcher.querySelector('span').textContent='개인 메모';
}
async function leave(close=false,automatic=false){
  const token=generation;
  if(posting&&!automatic&&!confirm('공개용 편집 내용은 저장되지 않아요. 닫을까요?'))return;
  let failed=false;
  if(session&&activeView==='edit'){
    try{await flush()}
    catch{
      if(token!==generation)return;
      if(!automatic&&!confirm('아직 저장되지 않은 변경을 버리고 잠글까요?'))return;
      failed=true;
    }
  }
  if(token!==generation)return;
  wipe();
  if(close){dialog.close();return}
  try{gate()}catch(e){say(errorText(e))}
  if(automatic)say(failed?'잠겼어요. 저장에 실패한 마지막 변경은 반영되지 않았어요.':'5분간 사용하지 않아 개인 메모를 잠갔어요.');
}
function checkTime(){
  if(!session)return false;
  const remaining=LOCK_MS-(Date.now()-lastInteraction);
  clearTimeout(idleTimer);
  if(remaining<=0){leave(false,true);return true}
  idleTimer=setTimeout(checkTime,remaining);return false;
}
function activity(){
  if(!session)return;
  lastInteraction=Date.now();checkTime();
}
for(const type of ['pointerdown','keydown','input','wheel','touchstart']){
  dialog.addEventListener(type,e=>{
    if(!session)return;
    if(checkTime()){e.stopImmediatePropagation();return}
    activity();
  },{capture:true,passive:true});
}
document.addEventListener('visibilitychange',()=>{
  if(!session||checkTime())return;
  if(document.hidden)flush().catch(()=>{});
});
window.addEventListener('beforeunload',e=>{
  if(revision!==saved||posting){e.preventDefault();e.returnValue=''}
});
window.addEventListener('pagehide',()=>{wipe();if(dialog.open)dialog.close()});
function openNotes(){
  if(dialog.open)return;
  publicFeed=[];
  dialog.showModal();
  try{gate()}catch(e){say(errorText(e))}
}
openButton.onclick=openNotes;
stage.addEventListener('click',e=>{
  const target=e.target.closest('button[data-mn]');
  if(target)run(()=>act(target.dataset.mn,target.dataset.note));
});
switcher.onclick=()=>run(()=>{
  if(session)return leave();
  if(['gate','restore'].includes(activeView))return leave(true);
  gate();
});
$('.close').onclick=()=>run(()=>leave(true));
dialog.addEventListener('cancel',e=>{e.preventDefault();run(()=>leave(true))});
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const rect=dialog.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom){
    e.stopImmediatePropagation();run(()=>leave(true));
  }
},true);
dialog.addEventListener('close',()=>{if(!dialog.open)wipe()});
openNotes();
})();

}else{
/* SYLUS_OPHELIA · Memory Notes · Supabase
   Only the public URL and publishable key belong in this file.
   Authorization for all posts is enforced by Postgres grants and RLS. */
(() => {
'use strict';
const base='https://cjexaobyibkxtxrrvqyb.supabase.co', apikey='sb_publishable_I2SA3YSWMB4YOQOCSQm25Q_NWWyGT5h';
const dialog=document.querySelector('#notes');
const $=s=>dialog.querySelector(s);
const stage=$('#mn-stage'),switcher=$('#mn-switch'),message=$('#mn-message');
const openButton=document.querySelector('.notes-link');
const STORE='sylus-ophelia.private-journal.v1';
const people=['진운','기욱','하우주','심성훈','이서언','공통','기타'];
const stateLabel={public:'공개',private:'비공개',draft:'임시저장'};
const today=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const rowURL='/rest/v1/so_journal_posts';
const fields='id,title,body,person,watched_on,state,spoiler,revision';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
let session=null,rows=[],view='',editing=null,dirty=false,epoch=0,busy=false,controller=null,expiry=0;
let lastInput=0, idleTimer=0;
const IDLE=15*60*1000;
class Notice extends Error {}
function check(ok,why){if(!ok)throw new Notice(why)}
function say(text=''){message.textContent=text;message.hidden=!text}
function alertText(e){return e instanceof Notice?e.message:'연결에 실패했어요. 인터넷 연결과 Supabase 프로젝트 상태를 확인해 주세요.'}
function escapeHTML(s){return String(s).replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]))}
const press=(action,label,cls='',extra='')=>'<button type="button" data-mn="'+action+'" class="'+cls+'" '+extra+'>'+label+'</button>';
const rule=content=>'<div class="mn-rule mn-actions">'+content+'</div>';
// Shared artwork and typography from the archive.
const wave='<svg aria-hidden="true" viewBox="0 0 92 62" fill="none" stroke="currentColor" stroke-width="1.15"><path d="M4 42Q13 39 22 42T40 42T58 42T76 42T90 42M16 49Q25 46 34 49T52 49T70 49M30 55Q39 52 48 55T65 55"/><path d="M26 36A21 21 0 0 1 61 18A16 16 0 0 0 43 36M64 3V17M57 10H71M59 5L69 15M69 5L59 15M73 24v8M69 28h8"/></svg>';
const arrow='<svg class="arrow" aria-hidden="true"><use href="#arrow"/></svg>';
const spread=(caption,html)=>'<div class="mn-spread"><div class="mn-sea" aria-hidden="true"><div class="mn-rubric">'+caption+'</div><p class="mn-tide" lang="en">Sea of <span>Kindred Spirits.</span></p></div><div class="mn-page">'+html+'</div></div>';
const wide=html=>'<div class="mn-page wide">'+html+'</div>';

const options=(selected,all=false)=>(all?'<option value="">전체 인물</option>':'')+people.map(n=>'<option value="'+n+'"'+(selected===n?' selected':'')+'>'+n+'</option>').join('');
const filter='<div class="mn-filter"><input type="search" id="mn-find" placeholder="제목과 내용 검색" aria-label="제목과 내용 검색" autocomplete="off"><select aria-label="인물별 보기" id="mn-person">'+options('',true)+'</select></div>';
function meta(n){
  return '<div class="mn-meta"><span>'+escapeHTML(n.person)+'</span><time>'+escapeHTML(n.watched_on.replaceAll('-','. '))+'</time>'+
    (session?'<span class="mn-chip">'+stateLabel[n.state]+'</span>':'')+
    (n.spoiler?'<span class="mn-chip">스포일러</span>':'')+'</div>';
}
function render(name,content){
  say();view=name;stage.innerHTML=content;
  switcher.querySelector('span').textContent=session?'로그아웃':name==='auth'?'공개 감상글':'관리자';
  switcher.querySelector('svg').toggleAttribute('hidden',name==='auth');
  $('.mn-scroll').scrollTop=0;
  const h=stage.querySelector('h3');
  if(h){h.tabIndex=-1;h.focus({preventScroll:true})}
}
function setBusy(flag){
  busy=flag;
  stage.setAttribute('aria-busy',String(flag));
  stage.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=flag);
}
function clearAll(){
  epoch++;controller?.abort();controller=null;
  clearTimeout(idleTimer);session=null;lastInput=expiry=0;
  view='';rows=[];dirty=false;editing=null;
  stage.replaceChildren();setBusy(false);say();
  switcher.querySelector('span').textContent='관리자';
}
async function run(job){
  if(busy)return;
  const token=epoch;
  setBusy(true);say();
  try{await job(token)}
  catch(e){if(token===epoch)say(alertText(e))}
  finally{if(token===epoch)setBusy(false)}
}
// Never persist an access token, refresh token, password or private row in Web Storage.
function revoke(jwt){
  if(!jwt)return;
  fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey,Authorization:'Bearer '+jwt},
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',keepalive:true}).catch(()=>{});
}
function end(close,reason=''){
  const jwt=session;
  clearAll();revoke(jwt);
  if(close){dialog.close();return}
  if(reason){
    render('lock',spread('Private Archive','<h3>감상록을 잠갔어요</h3><p class="mn-caption">'+escapeHTML(reason)+'</p>'+rule(press('reload','공개 감상글','mn-btn')+press('login','다시 로그인','mn-btn ink'))));
  }else run(load);
}
function expired(){
  if(!session)return false;
  const remaining=Math.min(lastInput+IDLE,expiry)-Date.now();
  if(remaining<=0){
    end(false,dirty?'로그인 시간이 끝나 저장하지 않은 변경은 사라졌어요.':'다시 로그인하면 저장된 글을 이어서 볼 수 있어요.');
    return true;
  }
  clearTimeout(idleTimer);idleTimer=setTimeout(expired,remaining);
  return false;
}
async function call(path,{method='GET',body,auth=session,returnRow=false}={}){
  const token=epoch,c=new AbortController();
  controller=c;
  const timeout=setTimeout(()=>c.abort(),22000);
  const headers={apikey,Accept:'application/json'};
  if(auth)headers.Authorization='Bearer '+auth;
  if(body)headers['Content-Type']='application/json';
  if(returnRow)headers.Prefer='return=representation';
  try{
    const res=await fetch(base+path,{method,headers,body:body?JSON.stringify(body):undefined,
      credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:c.signal});
    const data=await res.json().catch(()=>null);
    check(token===epoch,'닫힌 화면이에요.');
    if(!res.ok){
      if(res.status===429)throw new Notice('요청이 많아요. 잠시 후 다시 시도해 주세요.');
      if(path.includes('/token?')&&res.status===400)throw new Notice('이메일과 비밀번호, 이메일 인증 여부를 확인해 주세요.');
      if(res.status===401&&session){end(false,'로그인 시간이 끝났어요. 다시 로그인해 주세요.');throw new Notice('로그인이 필요해요.')}
      if(res.status===401)throw new Notice('프로젝트 주소와 공개 키를 확인해 주세요.');
      if(res.status===403||res.status===404)throw new Notice('감상록 테이블이나 권한을 확인해 주세요. 설치 SQL을 실행했다면 잠시 후 다시 열어 주세요.');
      if(res.status===409)throw new Notice('다른 기기에서 변경한 글이에요. 목록을 새로 확인해 주세요.');
      throw new Notice('서버가 요청을 처리하지 못했어요. 목록에서 저장 여부를 확인해 주세요. ('+res.status+')');
    }
    check(data!==null,'서버의 응답을 읽지 못했어요.');
    return data;
  }finally{clearTimeout(timeout);if(controller===c)controller=null}
}
function validRow(n){
  return n&&typeof n.id==='string'&&uuid.test(n.id)&&people.includes(n.person)
    &&typeof n.title==='string'&&typeof n.body==='string'&&typeof n.spoiler==='boolean'
    &&typeof n.watched_on==='string'&&/^\d{4}-\d\d-\d\d$/.test(n.watched_on)
    &&['public','private','draft'].includes(n.state)&&Number.isSafeInteger(n.revision)&&n.revision>0;
}
async function load(token){
  const admin=!!session;
  rows=[];editing=null;dirty=false;
  render('loading',spread('Journal','<h3>감상록</h3><p class="mn-caption">기록을 불러오고 있어요.</p>'));
  try{
    const all=[];
    for(;;){
      const page=await call(rowURL+'?select='+fields+(admin?'':'&state=eq.public')+
        '&order=watched_on.desc,created_at.desc,id.desc&limit=100&offset='+all.length);
      if(token!==epoch)return;
      check(Array.isArray(page)&&page.every(validRow),'감상록 데이터 형식을 확인해 주세요.');
      all.push(...page);
      if(page.length<100)break;
    }
    rows=Array.from(new Map(all.filter(n=>admin||n.state==='public').map(n=>[n.id,n])).values());
    list();
  }catch(e){
    if(token!==epoch)return;
    render('failed',spread('Journal','<h3>글을 불러오지 못했어요</h3><p class="mn-caption">'+escapeHTML(alertText(e))+'</p>'+rule(press('reload','다시 시도','mn-btn'))));
  }
}
function list(){
  editing=null;dirty=false;
  const admin=!!session;
  const heading='<div class="mn-row"><h3>'+(admin?'내 감상록':'공개 감상글')+'</h3>'+
    (admin?press('new','＋ 새 감상글','mn-btn ink'):'<span class="mn-tag" id="mn-count"></span>')+'</div>';
  let main=heading+'<p class="mn-caption">'+(admin?'공개한 글만 방문자에게 보여요. 같은 계정으로 다른 기기에서도 이어서 읽을 수 있어요.':'러브앤딥스페이스의 메모리를 보고 남긴 감상입니다.')+'</p>';
  if(rows.length)main+=filter;
  if(admin&&rows.length)main+='<div class="mn-row" style="margin-top:12px"><select style="width:auto" id="mn-state" aria-label="상태별 보기"><option value="">모든 글</option><option value="private">비공개</option><option value="draft">임시저장</option><option value="public">공개</option></select><span class="mn-tag" id="mn-count"></span></div>';
  main+='<ul id="mn-list" class="mn-list" hidden></ul><div class="mn-empty" id="mn-none">'+wave+
    '<p>'+(rows.length?'조건에 맞는 글이 없어요.':admin?'첫 감상글을 기록해 보세요.':'아직 공개된 감상글이 없어요.')+'</p></div>';
  main+=rule(press('reload','새로고침','mn-link')+(admin?press('backup','전체 글 암호화 백업','mn-link')+
    '<a href="?local-notes=1#notes" target="_blank" rel="noopener noreferrer">이 기기의 이전 메모 ↗</a>':''));
  render('list',admin?wide(main):spread('Public Archive',main));
  function search(){
    const term=$('#mn-find')?.value.trim().toLowerCase()||'',who=$('#mn-person')?.value,state=$('#mn-state')?.value;
    const show=rows.filter(n=>(!who||who===n.person)&&(!state||state===n.state)&&(!term||(n.title+' '+n.body).toLowerCase().includes(term)));
    if($('#mn-count'))$('#mn-count').textContent=show.length+'편';
    $('#mn-list').innerHTML=show.map(n=>'<li>'+press('read',meta(n)+'<strong>'+escapeHTML(n.title||'제목 없는 감상')+'</strong>'+arrow,
      'mn-note','data-note="'+n.id+'"')+'</li>').join('');
    $('#mn-list').hidden=!show.length;$('#mn-none').hidden=show.length>0;
  }
  $('#mn-find')?.addEventListener('input',search);$('#mn-person')?.addEventListener('change',search);
  $('#mn-state')?.addEventListener('change',search);search();
}
function lookup(id){
  const n=rows.find(n=>n.id===id&&(session||n.state==='public'));
  check(n,'목록을 다시 불러와 주세요.');return n;
}
const article=n=>'<article>'+meta(n)+'<h3>'+escapeHTML(n.title||'제목 없는 감상')+'</h3><div class="mn-body">'+escapeHTML(n.body)+'</div></article>';
function read(id,show=false){
  const n=lookup(id);
  const content=session||!n.spoiler||show?article(n):
    '<article>'+meta(n)+'<h3>'+escapeHTML(n.title)+'</h3><p class="mn-attention">메모리의 줄거리나 결말을 다루는 글이에요.</p>'+
    rule(press('reveal','본문 읽기','mn-btn ink','data-note="'+id+'"'))+'</article>';
  render('read',wide('<div class="mn-row">'+press('list','← 목록')+(session?press('edit','수정하기','mn-btn','data-note="'+id+'"'):'')+'</div>'+content));
}
function login(){
  render('auth',spread('Private Archive','<h3>관리자 로그인</h3><p class="mn-caption">감상록을 관리하는 계정으로 로그인하세요. 이 창을 닫거나 15분간 사용하지 않으면 로그아웃돼요.</p>'+
    '<form id="mn-account" class="mn-stack" method="post"><label><span>이메일</span><input type="email" id="mn-email" autocomplete="username" required></label>'+
    '<label><span>비밀번호</span><input type="password" id="mn-password" autocomplete="current-password" required></label>'+
    '<button class="mn-btn ink full" type="submit">로그인</button></form>'+rule(press('reload','← 공개 감상글'))));
  $('#mn-account').onsubmit=e=>{
    e.preventDefault();
    const email=$('#mn-email').value.trim(),password=$('#mn-password').value;
    $('#mn-password').value='';
    run(async token=>{
      check(location.protocol==='https:'||['localhost','127.0.0.1'].includes(location.hostname),'관리자 로그인은 HTTPS 팬페이지에서 이용해 주세요.');
      check(email&&password,'이메일과 비밀번호를 입력해 주세요.');
      const reply=await call('/auth/v1/token?grant_type=password',{method:'POST',auth:null,body:{email,password}});
      if(token!==epoch)return;
      const jwt=reply.access_token;
      check(typeof jwt==='string'&&jwt.length>0,'로그인 정보를 확인해 주세요.');
      try{
        const allowed=await call('/rest/v1/so_journal_admin?select=singleton&limit=1',{auth:jwt});
        check(Array.isArray(allowed)&&allowed[0]?.singleton===true,'이 계정에는 감상록 관리 권한이 없어요.');
        if(token!==epoch){revoke(jwt);return}
      }catch(error){revoke(jwt);throw error}
      session=jwt;lastInput=Date.now();
      expiry=Date.now()+Math.max(1,Number(reply.expires_in)||3600)*1000;
      expired();await load(token);
    });
  };
}
function edit(n){
  editing=n?{...n}:{person:people[0],title:'',body:'',watched_on:today(),state:'private',spoiler:true};
  const old=rows.find(v=>v.id===editing.id);
  render('edit',wide('<div class="mn-row"><h3>'+(editing.id?'감상글 수정':'새 감상글')+'</h3>'+press('cancel','← 목록')+'</div>'+
    '<p class="mn-caption">비공개 글과 초안은 관리자만 볼 수 있어요. 자동 저장은 되지 않으니 창을 닫기 전에 저장하세요.</p>'+
    (old?.state==='public'?'<p class="mn-attention">이미 공개된 글이에요. 임시저장이나 비공개로 바꾸면 방문자 목록에서 내려가요.</p>':'')+
    '<div class="mn-stack" id="mn-editor"><div class="mn-fields"><label><span>인물</span><select id="mn-character">'+options(editing.person)+'</select></label>'+
    '<label><span>감상한 날</span><input type="date" id="mn-date" autocomplete="off"></label></div>'+
    '<label><span>메모리 이름 또는 제목</span><input id="mn-title" maxlength="160" autocomplete="off" spellcheck="false"></label>'+
    '<label><span>감상</span><textarea id="mn-body" maxlength="60000" autocomplete="off" spellcheck="false" placeholder="오래 남은 장면, 대사, 그때의 마음을 기록해 보세요."></textarea></label>'+
    '<label class="mn-check"><input type="checkbox" id="mn-spoiler">공개할 때 스포일러 안내 표시</label></div>'+
    rule(press('private','비공개 저장','mn-btn ink')+press('draft','임시저장','mn-btn')+
    press('review','공개 전 확인','mn-btn')+(editing.id?press('delete','삭제','mn-danger'):''))));
  $('#mn-date').value=editing.watched_on;$('#mn-title').value=editing.title;$('#mn-body').value=editing.body;$('#mn-spoiler').checked=editing.spoiler;
  $('#mn-editor').addEventListener('input',()=>{dirty=true;say()});
}
function collect(state){
  const n={...editing,person:$('#mn-character').value,watched_on:$('#mn-date').value,title:$('#mn-title').value,
    body:$('#mn-body').value,spoiler:$('#mn-spoiler').checked,state};
  check(people.includes(n.person)&&/^\d{4}-\d\d-\d\d$/.test(n.watched_on),'인물과 감상한 날을 확인해 주세요.');
  check(n.body.trim()||n.title.trim(),'제목 또는 감상을 입력해 주세요.');
  if(state==='public')check(n.body.trim()&&n.title.trim(),'공개할 제목과 본문을 모두 입력해 주세요.');
  return n;
}
function review(){
  editing=collect('public');dirty=true;
  render('review',wide('<div class="mn-row"><h3>공개 전 확인</h3>'+press('revise','← 수정하기')+'</div>'+
    '<p class="mn-attention">이 글을 공개하면 누구나 읽을 수 있어요. 스포일러 안내는 본문을 열기 전에만 표시돼요.</p>'+
    article(editing)+rule(press('publish','지금 공개하기','mn-btn ink')+press('revise','돌아가기'))));
}
async function save(token,state){
  const removing=state==='delete';
  const n=removing||state==='public'?editing:collect(state);
  const previous=rows.find(v=>v.id===n.id);
  if(removing){
    check(previous,'저장된 글을 먼저 선택하세요.');
    if(!confirm('이 글을 완전히 삭제할까요? 되돌릴 수 없어요.'))return;
  }else if(previous?.state==='public'&&state!=='public'&&!confirm('방문자 목록에서 이 글을 내릴까요?'))return;
  const body=removing?undefined:{person:n.person,title:n.title,body:n.body,watched_on:n.watched_on,state,spoiler:n.spoiler};
  if(!removing&&previous)body.revision=n.revision+1;
  const path=rowURL+(previous?'?id=eq.'+n.id+'&revision=eq.'+n.revision:'');
  const result=await call(path,{method:removing?'DELETE':previous?'PATCH':'POST',body,returnRow:true});
  if(token!==epoch)return;
  check(Array.isArray(result)&&result.length===1&&validRow(result[0]),'다른 기기에서 이 글을 바꿨거나 저장 권한이 없어요. 작성 내용을 따로 복사하고 목록을 새로 확인하세요.');
  rows=rows.filter(v=>v.id!==result[0].id);
  if(!removing)rows.unshift(result[0]);
  rows.sort((a,b)=>b.watched_on.localeCompare(a.watched_on));
  list();say(removing?'삭제했어요.':state==='public'?'감상글을 공개했어요.':state==='draft'?'임시저장했어요.':'비공개로 저장했어요.');
}
// Encrypted, local-only reading copies in the previous notebook format.
const FORMAT='SO-MEMORY-1', LIMIT=2800000;
const rand=n=>crypto.getRandomValues(new Uint8Array(n)),encoder=new TextEncoder();
function base64(arr){
  let txt='';
  for(let i=0;i<arr.length;i+=8192)txt+=String.fromCharCode(...arr.subarray(i,i+8192));
  return btoa(txt);
}
async function derive(password,salt){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password.normalize('NFC')),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function download(name,contents){
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([contents],{type:'application/octet-stream'}));
  a.href=url;a.download=name;dialog.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function backup(){
  check(rows.length,'백업할 글이 없어요.');
  render('backup',wide('<h3>전체 글 암호화 백업</h3>'+
    '<p class="mn-caption">지금 목록에 있는 '+rows.length+'편을 .sonote 파일로 보관해요. 공개 상태는 제목 앞에 기록해요. 이전 메모의 백업 불러오기로 읽을 수 있고 자동으로 게시되지 않아요.</p>'+
    '<div class="mn-stack"><label><span>백업용 새 비밀번호 · 12자 이상</span><input type="password" maxlength="256" id="mn-pass" autocomplete="new-password"></label>'+
    '<label><span>비밀번호 확인</span><input type="password" maxlength="256" id="mn-pass2" autocomplete="new-password"></label></div>'+
    '<p class="mn-attention">이 비밀번호를 잊으면 백업을 복원할 수 없어요. 파일은 GitHub에 올리지 마세요.</p>'+
    rule(press('download','암호화 백업 받기','mn-btn ink')+press('list','돌아가기'))));
}
async function downloadBackup(token){
  const pw=$('#mn-pass').value;
  check(Array.from(pw.normalize('NFC').trim()).length>=12&&pw===$('#mn-pass2').value,'12자 이상으로 같은 비밀번호를 두 번 입력해 주세요.');
  const salt=rand(16);
  const data=rows.map(n=>{
    const titled='['+stateLabel[n.state]+'] '+n.title;
    return {id:n.id.replaceAll('-',''),character:n.person,date:n.watched_on,title:titled.length<=160?titled:n.title,body:n.body};
  });
  const key=await derive(pw,salt);
  const txt=encoder.encode(JSON.stringify(data));
  check(txt.length<=LIMIT,'백업 크기가 이 기기의 이전 메모 저장 한도를 넘어요. 기존 글은 유지돼요.');
  const iv=rand(12),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(FORMAT)},key,txt);
  if(token!==epoch)return;
  download('journal-'+today()+'.sonote',JSON.stringify({format:FORMAT,salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(cipher))}));
  list();
}
function discard(){return !dirty||confirm('아직 저장하지 않은 내용을 버릴까요?')}
function act(action,id,token){
  if(action==='reload')return load(token);
  if(action==='login'&&!session)return login();
  if(action==='read'||action==='reveal')return read(id,action==='reveal');
  if(action==='list')return list();
  if(!session||expired())return;
  switch(action){
    case 'edit':return edit(lookup(id));
    case 'new':return edit(null);
    case 'cancel':if(discard())list();return;
    case 'review':return review();
    case 'revise':return edit(editing);
    case 'publish':if(view==='review')return save(token,'public');return;
    case 'delete':case 'draft':case 'private':if(view==='edit')return save(token,action);return;
    case 'backup':return backup();
    case 'download':return downloadBackup(token);
  }
}
function openNotes(){
  if(dialog.open)return;
  clearAll();dialog.showModal();run(load);
}
function leave(){
  if(discard())end(true);
}
function track(e){
  if(!session)return;
  if(expired()){e.stopImmediatePropagation();return}
  lastInput=Date.now();expired();
}
for(const type of ['pointerdown','input','keydown','wheel','touchstart'])dialog.addEventListener(type,track,{passive:true,capture:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)expired()});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
window.addEventListener('pagehide',()=>{if(dialog.open)end(true);else clearAll()});
openButton.onclick=openNotes;
stage.addEventListener('click',e=>{
  const b=e.target.closest('button[data-mn]');
  if(b)run(token=>act(b.dataset.mn,b.dataset.note,token));
});
switcher.onclick=()=>{
  if(session){if(discard())end(false);return}
  if(busy){clearAll();login();return}
  if(view==='auth')run(load);else login();
};
$('.close').onclick=leave;
dialog.addEventListener('cancel',e=>{e.preventDefault();leave()});
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){e.stopImmediatePropagation();leave()}
},true);
dialog.addEventListener('close',()=>{if(!dialog.open){const jwt=session;clearAll();revoke(jwt)}});
if(location.hash==='#notes')openNotes();
})();

}
