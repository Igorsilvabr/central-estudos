const $=id=>document.getElementById(id);
const SUBJECTS=['Matemática','Gramática','Redação','Interpretação de Texto','Inglês','História da Arte','História do Brasil','História Geral','Biologia','Química','Física'];
const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
let store={months:{},subjects:[]}, selectedDay=1, selectedMonth=$('month').value;
function blankMonth(){return {days:{},notes:''}}
// Toda conversa com o Flask passa por aqui
async function api(url,method='GET',body){
  const res=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(data.error||'Erro no servidor.');
  return data;
}
async function refresh(){store=await api('/api/data');renderCalendar();renderMonth();renderJourney();renderSubjects()}
// Usada uma única vez, para trazer os dados antigos do navegador
window.importar=async old=>{await api('/api/import','POST',old);await refresh();console.log('Dados importados.')};
function monthData(key=selectedMonth){return store.months[key]||(store.months[key]=blankMonth())}
function dayData(n,key=selectedMonth){return monthData(key).days[n]||{studied:false,hours:0,questions:0,correct:0,rating:0,subjects:[]}}
function daysInMonth(key){let [y,m]=key.split('-').map(Number);return new Date(y,m,0).getDate()}
function firstOffset(key){let [y,m]=key.split('-').map(Number);return (new Date(y,m-1,1).getDay()+6)%7}
function monthStats(key){let md=monthData(key),arr=Object.values(md.days),q=arr.reduce((s,d)=>s+(+d.questions||0),0),c=arr.reduce((s,d)=>s+(+d.correct||0),0),h=arr.reduce((s,d)=>s+(+d.hours||0),0),studied=arr.filter(d=>d.studied).length,ratings=arr.filter(d=>+d.rating>0);return {q,c,h,studied,percent:q?c/q*100:0,rating:ratings.length?ratings.reduce((s,d)=>s+(+d.rating),0)/ratings.length:0}}
function renderCalendar(){['calendar','subjectCalendar'].forEach(fillCalendar)}
function fillCalendar(id){let count=daysInMonth(selectedMonth),offset=firstOffset(selectedMonth),el=$(id);el.innerHTML='';for(let i=0;i<offset;i++){let e=document.createElement('div');e.className='day empty';el.append(e)}for(let n=1;n<=count;n++){let d=dayData(n),e=document.createElement('div');e.className='day';e.innerHTML=`<b class="day-num">${n}</b>${d.studied?'<span class="day-state"><b>● Estudei</b></span>':'<span class="day-state">○ Sem registro</span>'}<div class="day-data">${d.hours?d.hours+'h • ':''}${d.questions||0} questões${d.questions?' • '+d.correct+' acertos':''}<br>${d.questions?Math.round(d.correct/d.questions*100)+'% de acerto':'Adicione seus dados'}</div><div class="day-tags">${(d.subjects||[]).map(s=>`<span>${s}</span>`).join('')}</div><div class="day-rating">${d.rating?'★'.repeat(d.rating)+'☆'.repeat(5-d.rating):' '}</div>`;e.addEventListener('click',()=>openDay(n));el.append(e)}while(el.children.length%7){let e=document.createElement('div');e.className='day empty';el.append(e)}}
function renderMonth(){let s=monthStats();$('daysKpi').textContent=`${s.studied} / ${daysInMonth(selectedMonth)}`;$('daysRingText').textContent=Math.round(s.studied/daysInMonth(selectedMonth)*100)+'%';$('daysRing').style.background=`conic-gradient(#2b536f ${s.studied/daysInMonth(selectedMonth)*360}deg,#e5eaed 0deg)`;$('questionsKpi').textContent=s.q.toLocaleString('pt-BR')+' / 1.500';$('questionsBar').style.width=Math.min(100,s.q/1500*100)+'%';$('correctKpi').textContent=s.c.toLocaleString('pt-BR');$('percentKpi').textContent=s.percent.toFixed(1).replace('.',',')+'% de aproveitamento';$('ratingKpi').textContent=s.rating.toFixed(1)+' / 5';let p=Math.round(s.percent),level=p<60?'Crítico':p<75?'Regular':p<85?'Bom':'Elite';if(!s.q)level='Sem dados';$('meterNumber').textContent=p+'%';$('meterFill').style.width=p+'%';$('meterMarker').textContent=p+'%';$('meterMarker').style.left=Math.max(3,Math.min(97,p))+'%';$('levelPill').textContent=level;$('levelPill').style.background=level==='Elite'?'#3f9c76':level==='Bom'?'#269b83':level==='Regular'?'#d69a2e':level==='Crítico'?'#d85c61':'#87949b';$('notes').value=monthData().notes||'';renderDailyChart()}
function renderDailyChart(){let count=daysInMonth(selectedMonth),vals=[];for(let n=1;n<=count;n++){let d=dayData(n);vals.push(d.questions?d.correct/d.questions*100:null)}let valid=vals.filter(v=>v!==null);if(!valid.length){$('dailyChart').innerHTML='<div class="empty-chart">Registre questões e acertos para visualizar sua evolução.</div>';return}let w=600,h=110,pts=vals.map((v,i)=>v===null?null:[i/(count-1)*w,h-8-(v/100)*(h-20)]),path='',started=false;pts.forEach(p=>{if(p){path+=(started?' L':'M')+p[0]+' '+p[1];started=true}});$('dailyChart').innerHTML=`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="M0 15H600 M0 55H600 M0 95H600" stroke="#edf1f3" fill="none"/><path d="${path}" stroke="#315a75" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="0" y="108" font-size="9" fill="#87949b">Dia 1</text><text x="550" y="108" font-size="9" fill="#87949b">Dia ${count}</text></svg>`}
function openDay(n){selectedDay=n;let d=dayData(n);$('modalDate').textContent='DIA '+String(n).padStart(2,'0')+' • '+monthNames[+selectedMonth.slice(5)-1];$('dayStudied').checked=d.studied;$('dayRating').value=d.rating||0;document.querySelectorAll('#daySubjects input').forEach(i=>i.checked=(d.subjects||[]).includes(i.value));$('subjectDetails').innerHTML='';renderDetails(d.details||{});$('modal').classList.remove('hidden')}
$('closeModal').onclick=()=>$('modal').classList.add('hidden');$('saveDay').onclick=async()=>{
  const details=readDetails(),rows=Object.values(details);
  if(rows.some(x=>x.correct>x.questions)){alert('Em cada matéria, os acertos não podem ser maiores que as questões.');return}
  const sum=(list,f)=>list.reduce((s,x)=>s+(+x[f]||0),0);
  const fields=['hours','questions','correct'];
  let total=Object.fromEntries(fields.map(f=>[f,sum(rows,f)]));
  // Dias antigos (só com o total) não são zerados se nada for preenchido por matéria
  const old=dayData(selectedDay),oldRows=Object.values(old.details||{});
  if(fields.every(f=>!total[f]&&!sum(oldRows,f)))total={hours:old.hours,questions:old.questions,correct:old.correct};
  const date=selectedMonth+'-'+String(selectedDay).padStart(2,'0');
  const subjects=[...document.querySelectorAll('#daySubjects input:checked')].map(i=>i.value);
  try{
    await api('/api/days/'+date,'PUT',{studied:$('dayStudied').checked,...total,rating:+$('dayRating').value,subjects,details});
    $('modal').classList.add('hidden');
    await refresh();
  }catch(e){alert('Não foi possível salvar: '+e.message)}
};
$('month').addEventListener('change',e=>{if(!e.target.value)return;selectedMonth=e.target.value;renderCalendar();renderMonth();});
$('notes').addEventListener('input',e=>{const key=selectedMonth,notes=e.target.value;monthData(key).notes=notes;api('/api/notes/'+key,'PUT',{notes}).catch(()=>alert('A anotação não foi salva. O servidor está ligado?'))});
function renderJourney(){let keys=Object.keys(store.months).sort(),total={q:0,c:0,h:0,studied:0};keys.forEach(k=>{let s=monthStats(k);Object.keys(total).forEach(x=>total[x]+=s[x])});$('allDays').textContent=total.studied;$('allQuestions').textContent=total.q.toLocaleString('pt-BR');$('allCorrect').textContent=total.c.toLocaleString('pt-BR');$('allPercent').textContent=(total.q?total.c/total.q*100:0).toFixed(1)+'% de aproveitamento';$('allHours').textContent=total.h.toFixed(1).replace('.0','')+'h';$('monthGrid').innerHTML='';let year=selectedMonth.slice(0,4);for(let m=1;m<=12;m++){let key=year+'-'+String(m).padStart(2,'0');let s=monthStats(key),tile=document.createElement('button');tile.className='month-tile';tile.innerHTML=`<b>${monthNames[m-1]}</b><strong>${s.studied} dias</strong><small>${s.q} questões • ${Math.round(s.percent)}% acertos</small><div class="mini-progress"><i style="width:${Math.min(100,s.studied/daysInMonth(key)*100)}%"></i></div>`;tile.onclick=()=>{$('month').value=key;selectedMonth=key;showView('month');renderCalendar();renderMonth()};$('monthGrid').append(tile)}let max=1;let stats=Array.from({length:12},(_,i)=>monthStats(year+'-'+String(i+1).padStart(2,'0')));max=Math.max(1,...stats.map(s=>s.q));$('annualBars').innerHTML=stats.map((s,i)=>`<div class="bar-col"><small>${s.q}</small><i style="height:${s.q/max*130}px"></i><b>${monthNames[i].slice(0,3)}</b></div>`).join('')}
function showView(v){document.querySelectorAll('.view').forEach(x=>x.classList.add('hidden'));$(v+'View').classList.remove('hidden');document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.dataset.view===v));let titles={month:'Visão do mês',journey:'Minha jornada',subjects:'Desempenho por matéria'};$('pageTitle').textContent=titles[v];$('crumb').textContent=titles[v].toUpperCase();if(v==='journey')renderJourney();if(v==='subjects')renderSubjects()}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>showView(b.dataset.view));
// Campos de cada matéria marcada, mantendo o que já foi digitado
function readDetails(){const o={};document.querySelectorAll('.detail-row').forEach(r=>{o[r.dataset.subject]={};r.querySelectorAll('input').forEach(i=>o[r.dataset.subject][i.dataset.field]=+i.value||0)});return o}
function renderDetails(saved){
  const values={...saved,...readDetails()};
  $('subjectDetails').innerHTML=[...document.querySelectorAll('#daySubjects input:checked')].map(({value:s})=>`<div class="detail-row" data-subject="${s}"><b>${s}</b>`+[['hours','Horas','.5'],['questions','Questões','1'],['correct','Acertos','1']].map(([f,label,step])=>`<label>${label}<input type="number" min="0" step="${step}" data-field="${f}" value="${values[s]?.[f]||''}"></label>`).join('')+'</div>').join('');
}
$('daySubjects').addEventListener('change',()=>renderDetails({}));
function renderAutoSubjects(){
  const totals={};
  Object.values(store.months).forEach(m=>Object.values(m.days).forEach(d=>(d.subjects||[]).forEach(s=>{
    const t=totals[s]||(totals[s]={days:0,hours:0,q:0,c:0}),x=d.details?.[s]||{};
    if(d.studied)t.days++;
    t.hours+=x.hours||0;t.q+=x.questions||0;t.c+=x.correct||0;
  })));
  const pct=t=>t.q?t.c/t.q*100:101; // sem questões vai para o fim
  $('autoSubjects').innerHTML=Object.entries(totals).sort((a,b)=>pct(a[1])-pct(b[1])).map(([s,t])=>`<div class="subject-row"><b>${s}</b><div><div class="subject-track"><i style="width:${t.q?t.c/t.q*100:0}%"></i></div><small>${t.q?`${t.c}/${t.q} acertos • ${Math.round(pct(t))}%`:'Sem questões'} • ${t.days} dia(s) • ${t.hours.toLocaleString('pt-BR')}h</small></div><b>${t.q} Q</b></div>`).join('')||'<p class="calendar-foot">Marque matérias nos dias do calendário para ver o desempenho.</p>';
}
function renderSubjects(){renderAutoSubjects();$('subjectList').innerHTML=store.subjects.length?store.subjects.map(s=>`<div class="subject-row"><b>${escapeHtml(s.name)}</b><div><div class="subject-track"><i style="width:${s.q?Math.min(100,s.c/s.q*100):0}%"></i></div><small>${s.c}/${s.q} acertos • ${s.q?Math.round(s.c/s.q*100):0}%</small></div><b>${s.q} Q</b></div>`).join(''):'<p class="calendar-foot">Adicione disciplinas para comparar seus resultados.</p>'}
function escapeHtml(t){return String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('addSubject').onclick=async()=>{let name=$('subjectName').value.trim(),q=+$('subjectQuestions').value||0,c=+$('subjectCorrect').value||0;if(!name)return alert('Informe o nome da matéria.');if(c>q)return alert('Acertos não podem superar questões.');try{await api('/api/subjects','POST',{name,q,c})}catch(e){return alert(e.message)}$('subjectName').value='';$('subjectQuestions').value='';$('subjectCorrect').value='';await refresh()};
$('importFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(!data.months)throw new Error('Este arquivo não é um backup da Central de Estudos.');
    await api('/api/import','POST',data);await refresh();
    alert('Backup importado. Os dias que já existiam foram mantidos.');
  }catch(err){alert('Não foi possível importar: '+err.message)}
  e.target.value='';
};
$('daySubjects').insertAdjacentHTML('beforeend',SUBJECTS.map(s=>`<label><input type="checkbox" value="${s}"> ${s}</label>`).join(''));
refresh().catch(()=>alert('Não foi possível carregar os dados. Rode "python app.py" e abra http://127.0.0.1:5000'));