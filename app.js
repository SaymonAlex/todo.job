'use strict';
const $ = id => document.getElementById(id);
const KEY = 'tasks';
const preference = (name, fallback) => {try{return localStorage.getItem(name) ?? fallback}catch{return fallback}};
const setPreference = (name,value) => {try{localStorage.setItem(name,value)}catch{}};
const uid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const today = () => {const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const validDate = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function normalize(list){
  if(!Array.isArray(list)) throw new Error('Неверный формат списка');
  const ids=new Set();
  return list.map((t,i)=>{
    if(!t || typeof t.text!=='string') throw new Error('Неверная запись задачи');
    let id=(typeof t.id==='number'||typeof t.id==='string')?t.id:uid();
    if(ids.has(String(id))) id=uid();
    ids.add(String(id));
    return {...t,id,text:t.text,done:t.done===true,notes:typeof t.notes==='string'?t.notes:'',category:typeof t.category==='string'?t.category:'',priority:['normal','high','low'].includes(t.priority)?t.priority:'normal',due:validDate(t.due)?t.due:'',createdAt:Number.isFinite(t.createdAt)?t.createdAt:(typeof t.id==='number'?t.id:i)};
  });
}
let tasks=[], readFailed=false, filter='all', editing=null, undoAction=null, toastTimer=null, voice=preference('todo-job-voice','false')==='true';
const titles={all:'Все задачи',active:'В работе',today:'На сегодня',late:'Просрочено',done:'Выполнено'};
function load(){
  try{const raw=localStorage.getItem(KEY);tasks=raw?normalize(JSON.parse(raw)):[];readFailed=false}
  catch(e){readFailed=true;toast('Не удалось прочитать сохранённые задачи. Данные не изменены.');console.error(e)}
}
function toast(message, undo=null){
  const feedback=document.querySelector('dialog[open] .dialog-feedback');if(feedback){feedback.textContent=message;feedback.hidden=false}clearTimeout(toastTimer);undoAction=undo;$('toastText').textContent=message;$('undoBtn').hidden=!undo;$('toast').hidden=false;
  toastTimer=setTimeout(()=>{$('toast').hidden=true;undoAction=null},undo?8000:3800);
}
$('undoBtn').onclick=()=>{const action=undoAction;undoAction=null;$('toast').hidden=true;action?.()};
function speak(message){if(!voice||!('speechSynthesis' in window))return;try{const u=new SpeechSynthesisUtterance(message);u.lang='ru-RU';speechSynthesis.cancel();speechSynthesis.speak(u)}catch{}}
function commit(next,message,undo=null){
  if(readFailed){toast('Сохранение недоступно: исходные данные не прочитаны.');return false}
  try{localStorage.setItem(KEY,JSON.stringify(next))}catch(e){toast('Не удалось сохранить задачи. Проверьте хранилище браузера.');return false}
  tasks=next;render();if(message){toast(message,undo);speak(message)}return true;
}
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
function plural(n){const mod=n%100;return n+' '+(mod>=11&&mod<=14?'задач':n%10===1?'задача':n%10>=2&&n%10<=4?'задачи':'задач')}
function match(t,kind){const now=today();return kind==='all'||(kind==='done'&&t.done)||(kind==='active'&&!t.done)||(kind==='today'&&!t.done&&t.due===now)||(kind==='late'&&!t.done&&t.due&&t.due<now)}
function formatDate(value){return new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short'}).format(new Date(value+'T00:00:00'))}
function categories(){return [...new Set(tasks.map(t=>t.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'))}
function updateCategories(){
  const sel=$('categoryFilter'),previous=sel.value, list=categories();
  sel.replaceChildren(new Option('Все категории',''));
  for(const category of list)sel.add(new Option(category,category));
  if(list.includes(previous))sel.value=previous;
  const data=$('categoryOptions');data.replaceChildren(...list.map(v=>new Option(v,v)));
}
function render(){
  $('todayDate').textContent=new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
  for(const k of Object.keys(titles)){
    const count=tasks.filter(t=>match(t,k)).length;
    $('nav-'+k).textContent=count;if($('stat-'+k))$('stat-'+k).textContent=count;
  }
  const done=tasks.filter(t=>t.done).length, percent=tasks.length?Math.round(done/tasks.length*100):0;
  $('percent').textContent=percent+'%';$('ring').style.setProperty('--progress',percent+'%');$('ring').setAttribute('aria-label','Выполнено '+percent+' процентов');$('progress-count').textContent=done+' из '+tasks.length;
  document.querySelectorAll('[data-filter]').forEach(b=>{const selected=b.dataset.filter===filter;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});
  $('listTitle').textContent=titles[filter];updateCategories();
  const query=$('search').value.trim().toLocaleLowerCase('ru'),cat=$('categoryFilter').value;
  const visible=tasks.filter(t=>match(t,filter)&&(!cat||t.category===cat)&&(!query||[t.text,t.notes,t.category].some(v=>v.toLocaleLowerCase('ru').includes(query))));
  const order=$('sort').value, priority={high:0,normal:1,low:2};
  visible.sort((a,b)=>{if(a.done!==b.done)return Number(a.done)-Number(b.done);if(order==='priority')return priority[a.priority]-priority[b.priority]||b.createdAt-a.createdAt;if(order==='date')return (a.due||'9999-99-99').localeCompare(b.due||'9999-99-99')||b.createdAt-a.createdAt;return order==='old'?a.createdAt-b.createdAt:b.createdAt-a.createdAt});
  $('tasksList').replaceChildren(...visible.map(taskNode));
  $('listCount').textContent=plural(visible.length);$('footerCount').textContent='Показано '+visible.length+' из '+tasks.length;
  $('clearDone').disabled=!done;$('empty').hidden=visible.length>0;
  $('emptyTitle').textContent=readFailed?'Не удалось открыть список':tasks.length?'Задач не найдено':'Задач пока нет';
  $('emptyText').textContent=readFailed?'Не очищайте данные сайта. Попробуйте открыть приложение повторно.':tasks.length?'Измените фильтр или запрос поиска.':'Добавьте первую задачу, чтобы начать.';
}
function taskNode(task){
  const li=el('li','task-item'+(task.done?' done':''));
  const check=el('button','check','✓');check.type='button';check.title=task.done?'Вернуть в работу':'Выполнить';check.setAttribute('aria-label',check.title+': '+task.text);check.setAttribute('aria-pressed',String(task.done));check.onclick=()=>commit(tasks.map(t=>t.id===task.id?{...t,done:!t.done}:t),task.done?'Задача возвращена в работу':'Задача выполнена');
  const body=el('div','task-body');body.append(el('div','task-name',task.text));
  if(task.notes)body.append(el('div','task-notes',task.notes));
  const meta=el('div','meta');
  if(task.category)meta.append(el('span','tag',task.category));
  if(task.priority!=='normal')meta.append(el('span','tag '+task.priority,task.priority==='high'?'↑ Высокий приоритет':'↓ Низкий приоритет'));
  if(task.due){const late=!task.done&&task.due<today(), isToday=!task.done&&task.due===today();meta.append(el('span','tag '+(late?'late':isToday?'today':''),(late?'Просрочено · ':isToday?'Сегодня · ':'До ')+formatDate(task.due)))}
  body.append(meta);
  const actions=el('div','task-actions');
  const edit=el('button','edit','✎'), del=el('button','delete','×');
  edit.type=del.type='button';edit.title='Редактировать';del.title='Удалить';
  edit.setAttribute('aria-label','Редактировать: '+task.text);del.setAttribute('aria-label','Удалить: '+task.text);
  edit.onclick=()=>openTask(task);del.onclick=()=>removeTasks([task], 'Задача удалена');
  actions.append(edit,del);li.append(check,body,actions);return li;
}
function removeTasks(removed,message){
  const ids=new Set(removed.map(t=>t.id)), undo=()=>commit([...tasks,...removed.filter(t=>!tasks.some(x=>x.id===t.id))],'Удаление отменено');
  commit(tasks.filter(t=>!ids.has(t.id)),message,undo);
}
function setFilter(value){filter=value;render()}
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>setFilter(b.dataset.filter));
for(const id of ['search','categoryFilter','sort'])$(id).addEventListener(id==='search'?'input':'change',render);
function newTask(text,extra={}){return {id:uid(),text,done:false,createdAt:Date.now(),notes:'',category:'',priority:'normal',due:'',...extra}}
function revealNew(){filter='all';$('search').value='';$('categoryFilter').value='';render()}
$('form').onsubmit=e=>{e.preventDefault();const text=$('taskInput').value.trim();if(!text)return;if(commit([...tasks,newTask(text)],'Задача добавлена')){revealNew();$('taskInput').value='';$('taskInput').focus()}};
function openTask(task=null){
  const feedback=$('taskDialog').querySelector('.dialog-feedback');feedback.hidden=true;editing=task?.id??null;$('dialogTitle').textContent=task?'Редактировать задачу':'Новая задача';$('detailText').value=task?.text??'';$('detailNotes').value=task?.notes??'';$('detailCategory').value=task?.category??'';$('detailPriority').value=task?.priority??'normal';$('detailDate').value=task?.due??'';$('taskDialog').showModal();$('detailText').focus()
}
$('newBtn').onclick=()=>openTask();
$('detailForm').onsubmit=e=>{
  e.preventDefault();const text=$('detailText').value.trim();if(!text){$('detailText').focus();return}
  const fields={text,notes:$('detailNotes').value.trim(),category:$('detailCategory').value.trim(),priority:$('detailPriority').value,due:$('detailDate').value};
  const isNew=editing===null;if(!isNew&&!tasks.some(t=>t.id===editing)){toast('Задача уже удалена.');$('taskDialog').close();return}
  if(commit(isNew?[...tasks,newTask(text,fields)]:tasks.map(t=>t.id===editing?{...t,...fields}:t),isNew?'Задача добавлена':'Изменения сохранены')){$('taskDialog').close();if(isNew)revealNew()}
};
document.querySelectorAll('.close-dialog').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('clearDone').onclick=()=>{const done=tasks.filter(t=>t.done);if(done.length&&confirm('Удалить выполненные задачи ('+done.length+')?'))removeTasks(done,'Выполненные задачи удалены')};
const html=document.documentElement;
function applyTheme(theme){html.dataset.theme=theme;$('themeBtn').textContent=theme==='light'?'☾':'☀';document.querySelector('meta[name=theme-color]').content=theme==='light'?'#ffffff':'#101923';setPreference('todo-job-theme',theme)}
applyTheme(preference('todo-job-theme','dark')==='light'?'light':'dark');
$('themeBtn').onclick=()=>applyTheme(html.dataset.theme==='light'?'dark':'light');
if(!html.requestFullscreen)$('fullBtn').hidden=true;
$('fullBtn').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await html.requestFullscreen()}catch{toast('Полноэкранный режим недоступен')}};
function settings(){$('settingsDialog').querySelector('.dialog-feedback').hidden=true;$('voiceToggle').checked=voice;$('settingsDialog').showModal()}
$('settingsBtn').onclick=$('mobileSettings').onclick=settings;
$('voiceToggle').onchange=e=>{voice=e.target.checked;setPreference('todo-job-voice',String(voice));if(voice)speak('Голосовое сопровождение включено')};
$('exportBtn').onclick=()=>{if(readFailed){toast('Не удалось прочитать задачи');return}const url=URL.createObjectURL(new Blob([JSON.stringify({version:2,tasks},null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='todo-job-backup-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('importBtn').onclick=()=>$('importFile').click();
$('importFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{if(file.size>10*1024*1024)throw Error('too large');const data=JSON.parse(await file.text());const imported=normalize(Array.isArray(data)?data:data.tasks);
    const ids=new Set(tasks.map(t=>String(t.id)));const added=imported.filter(t=>!ids.has(String(t.id)));
    if(!added.length){toast('Новых задач в копии нет');return}
    if(commit([...tasks,...added],'Импортировано: '+added.length)){$('settingsDialog').close();revealNew()}
  }catch(err){toast('Некорректный файл резервной копии');console.error(err)}
};
window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null){load();render()}});
let currentDay=today();setInterval(()=>{if(today()!==currentDay){currentDay=today();render()}},30000);
let installPrompt;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('installBtn').hidden=false});
$('installBtn').onclick=async()=>{if(!installPrompt)return;await installPrompt.prompt();installPrompt=null;$('installBtn').hidden=true};
window.addEventListener('appinstalled',()=>{$('installBtn').hidden=true;installPrompt=null});
if('serviceWorker' in navigator){
  let refreshing=false,hadController=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadController&&!refreshing){refreshing=true;location.reload()}hadController=true});
  navigator.serviceWorker.register('./sw.js').then(reg=>{
    const show=()=>{if(reg.waiting&&navigator.serviceWorker.controller)$('update_app').hidden=false};
    show();reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker?.addEventListener('statechange',show)});
    $('update_app').onclick=()=>reg.waiting?.postMessage({type:'SKIP_WAITING'});
  }).catch(console.error);
}
load();render();
