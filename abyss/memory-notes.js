(() => {
'use strict';
// Public data comes from a single read-only JSON file. Only the local encrypted
// notebook knows private entries. Drafts for publication are independent copies.
const dialog=document.querySelector('#notes');
const $=s=>dialog.querySelector(s);
const stage=$('#mn-stage'), switcher=$('#mn-switch'), message=$('#mn-message');
const openButton=document.querySelector('.notes-link');
const preview=document.querySelector('#mn-embedded');
const STORE='sylus-ophelia.private-journal.v1';
const FILE='public-notes.json';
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
function readPublic(text){
  check(text.length<=4000000,'공개 파일이 너무 커요.');
  const data=JSON.parse(text);
  check(data?.version===1&&Array.isArray(data.posts)&&!data.ciphertext,'공개 감상글 파일을 선택해 주세요.');
  return entries(data.posts,true);
}
function publicText(list){
  // Allowlist the public fields. Never stringify the vault or a private entry.
  const str=JSON.stringify({version:1,posts:entries(list,true)},null,2)+'\n';
  check(encoder.encode(str).length<=4000000,'공개 파일 크기가 4MB를 넘었어요.');
  return str;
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
  switcher.querySelector('span').textContent=session?'잠그기':view==='gate'||view==='restore'?'공개 감상글':'개인 메모';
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
async function loadPublic(){
  const token=generation;
  render('loading',spread('Journal','<h3>공개 감상글</h3><p class="mn-caption">기록을 불러오고 있어요.</p>'));
  try{
    let text;
    if(preview)text=preview.textContent;
    else{
      const res=await fetch('abyss/'+FILE,{cache:'no-store',credentials:'omit'});
      if(!res.ok)throw Error();
      text=await res.text();
    }
    const feed=readPublic(text);
    if(token!==generation)return;
    publicFeed=feed;
    if(session&&staged===null)staged=feed.slice();
  }catch{if(token!==generation)return;publicFeed=null}
  if(['loading','public'].includes(activeView))publicHome();
}
function publicHome(){
  const problem=publicFeed===null,list=publicFeed||[];
  const body='<div class="mn-row"><h3>공개 감상글</h3><span id="mn-count" class="mn-tag"></span></div>'+
    '<p class="mn-caption">러브앤딥스페이스의 메모리를 보고 남긴 감상입니다.</p>';
  render('public',spread('Public Archive',body+(problem?
    '<p class="mn-info">공개 목록을 불러오지 못했어요. 개인 메모는 계속 사용할 수 있어요.</p>'+press('reload','다시 불러오기','mn-link'):
    listing(list.length,'아직 공개된 감상글이 없어요.')+
    (preview&&!list.length?rule(press('example','예시 감상글 읽어보기','mn-link')+'<span class="mn-caption">미리보기에서만 보이는 예시예요.</span>'):''))));
  if(!problem)fillList(list,'read');
}
function article(n,approved=false){
  const show=!n.spoiler||approved;
  render('article',wide(press('public','← 공개 감상글')+
    '<article>'+meta(n)+'<h3>'+escapeHTML(n.title)+'</h3>'+
    (show?'<div class="mn-body">'+escapeHTML(n.body)+'</div>':
     '<p class="mn-attention">메모리의 줄거리나 결말을 다루는 글이에요.</p>'+rule(press('reveal','본문 읽기','mn-btn ink','data-note="'+n.id+'"')))+'</article>'));
}
function gate(restore=false){
  check(globalThis.crypto?.subtle&&globalThis.crypto?.getRandomValues,'개인 메모는 HTTPS와 암호화를 지원하는 브라우저에서 열어 주세요.');
  const fresh=readLocal()===null;
  check(!restore||session||fresh,'현재 메모장을 먼저 열어 주세요. 개인 메모 목록에서 백업을 추가할 수 있어요.');
  const label=restore?'백업 불러오기':fresh?'개인 메모 시작하기':'개인 메모 열기';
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
  staged=staged??publicFeed?.slice()??null;
  activity();privateHome();
}
function privateHome(){
  draft=null;revision=saved=0;
  const list=session.notes;
  render('private',wide(
    '<div class="mn-row"><h3>개인 메모</h3>'+press('new','＋ 메모 쓰기','mn-btn ink')+'</div>'+
    '<p class="mn-caption">이 브라우저에만 암호화해 저장해요. 창을 닫거나 5분간 사용하지 않으면 잠겨요.</p>'+
    localHint+listing(list.length,'메모리를 보고 떠오른 첫 느낌을 기록해 보세요.')+
    rule(press('admin','공개 감상글 관리','mn-btn')+press('backup','암호화 백업 받기','mn-link')+press('restore','백업 불러오기'))+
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
    press('save','저장하고 닫기','mn-btn ink')+press('copy','공개용으로 복사','mn-btn')+press('delete','메모 삭제','mn-danger');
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
// Only an explicit review of a public entry may put its text in the JSON file.
function adminHome(){
  draft=null;revision=saved=0;
  const items=staged||[];
  const actions=staged?press('createPost','＋ 공개글 쓰기','mn-btn ink')+press('export','공개 파일 받기','mn-btn'):'';
  render('admin',wide(
    '<div class="mn-row"><h3>공개 감상글 관리</h3>'+press('private','← 개인 메모')+'</div>'+
    '<p class="mn-caption">공개 파일에는 아래 목록 전체가 담겨요. 사이트에 반영하려면 GitHub 저장소 쓰기 권한이 필요해요.</p>'+
    (staged?listing(items.length,'공개 파일에 담긴 글이 없어요.'):'<p class="mn-attention">현재 목록을 읽지 못했어요. 다시 열거나 기존 공개 파일을 불러와 주세요.</p>')+
    rule(actions)+
    '<details class="mn-info"><summary>기존 공개 파일 불러오기</summary><p>최근에 받은 파일이 있으면 편집 전에 불러오세요. 현재 편집 목록만 교체해요.</p>'+
    '<label><span>public-notes.json</span><input class="mn-file" id="mn-json" type="file" accept=".json,application/json"></label>'+
    press('importPublic','목록 불러오기','mn-link')+'</details>'));
  if(staged)fillList(items,'changePost');
}
function review(){
  draft=formNote(true);
  const n=draft;
  render('review',wide(
    '<div class="mn-row"><h3>공개 전 확인</h3>'+press('revise','← 수정하기')+'</div>'+
    '<p class="mn-attention">아래 글과 기존 공개 목록이 함께 파일에 들어가요. 스포일러 표시가 있어도 본문은 공개돼요. GitHub에 올린 글은 지워도 이전 버전에 남을 수 있어요.</p>'+
    '<article>'+meta(n)+'<h3>'+escapeHTML(n.title)+'</h3><div class="mn-body">'+escapeHTML(n.body)+'</div></article>'+
    rule(press('publishFile','이 글을 포함한 공개 파일 받기','mn-btn ink')+press('cancelPost','취소'))));
  posting=true;
}
function exportPublic(list){
  const text=publicText(list);
  download(FILE,text);staged=list;draft=null;
  render('exported',wide('<h3>공개 파일을 만들었어요</h3>'+
    '<p class="mn-caption">공개 감상글 '+list.length+'편이 담겨 있어요. 아직 방문자 화면은 바뀌지 않았어요.</p>'+
    '<ol class="mn-steps"><li>다운로드한 파일 이름을 <strong>public-notes.json</strong>으로 맞춰 주세요.</li>'+
    '<li>저장소의 <strong>abyss</strong> 폴더에 이 파일만 올려 기존 파일을 교체하고 변경을 확정하세요.</li>'+
    '<li>배포 후 페이지를 새로 열어 공개 목록을 확인하세요.</li></ol>'+
    '<p class="mn-attention">.sonote는 개인 메모 백업이에요. GitHub에 올리지 마세요.</p>'+
    rule('<a class="mn-btn ink" href="https://github.com/black45425/SYLUS_OPHELIA/upload/main/abyss" target="_blank" rel="noopener noreferrer">GitHub 업로드 열기 ↗</a>'+
      press('admin','목록 계속 편집')+press('private','개인 메모'))));
}
const lookup=(list,id)=>{
  const n=list?.find(e=>e.id===id);check(n,'목록을 다시 열어 주세요.');return n;
};
async function act(action,id){
  const token=generation;
  if(action==='reload')return loadPublic();
  if(action==='public')return publicHome();
  if(action==='example'&&preview)return article({character:'기욱',date:localDate(),title:'[미리보기 예시] 파도 소리가 멎은 뒤',
    body:'이야기가 끝나고 나니 대사보다 잠깐의 침묵이 더 오래 남았다.\n\n다시 본다면 이번에는 기욱이 말을 멈춘 순간, 시선이 어디로 향했는지부터 보고 싶다.\n\n이 예시는 미리보기 전용으로, 공개 파일에는 들어가지 않습니다.'},true);
  if(action==='read'||action==='reveal')return article(lookup(publicFeed,id),action==='reveal');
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
    case 'admin':return adminHome();
    case 'importPublic':{
      const file=$('#mn-json').files[0];check(file&&file.size<=4000000,'공개용 JSON 파일을 선택해 주세요.');
      const data=readPublic(await file.text());
      if(token===generation&&confirm('편집 중인 목록을 이 파일의 공개글 '+data.length+'편으로 교체할까요?')){staged=data;adminHome()}
      return;
    }
    case 'copy':{
      check(staged!==null,'공개 목록이 없어요. 공개 감상글 관리에서 최신 파일을 불러와 주세요.');
      await flush();
      if(token!==generation)return;
      const n=formNote(false);
      check(n.title.trim()||n.body.trim(),'공개용으로 옮길 내용을 입력해 주세요.');
      return editor({...n,id:uid(),spoiler:true},true);
    }
    case 'createPost':return editor(null,true);
    case 'changePost':return editor(lookup(staged,id),true);
    case 'review':return review();
    case 'revise':editor(draft,true);posting=true;return;
    case 'cancelPost':if(!posting||confirm('공개용 편집을 취소할까요? 개인 메모는 그대로 남아요.'))adminHome();return;
    case 'publishFile':if(activeView==='review')exportPublic(upsert(staged,draft));return;
    case 'export':return exportPublic(staged);
    case 'removePost':
      if(confirm('이 글을 제외한 새 공개 파일을 받을까요? GitHub에 교체해야 적용돼요.'))exportPublic(staged.filter(n=>n.id!==draft.id));
      return;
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
  publicHome();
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
  publicFeed=null;
  dialog.showModal();
  loadPublic();
}
openButton.onclick=openNotes;
stage.addEventListener('click',e=>{
  const target=e.target.closest('button[data-mn]');
  if(target)run(()=>act(target.dataset.mn,target.dataset.note));
});
switcher.onclick=()=>run(()=>{
  if(session)return leave();
  if(['gate','restore'].includes(activeView))return publicHome();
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
if(location.hash==='#notes'||preview)openNotes();
})();
