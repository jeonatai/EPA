const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={closed:'Votação fechada',open:'Votação aberta',published:'Resultados publicados'};
const adminLabels={closed:'Em preparação',open:'Abrir votação agora',scheduled:'Agendar votação',published:'Encerrar e publicar resultados'};
const timezoneOffset=3*60*60*1000;
const dateInput=value=>value?new Date(value-timezoneOffset).toISOString().slice(0,16):'';
const voteCount=value=>value+' '+(value===1?'voto':'votos');
const percentLabel=value=>value.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
const formatDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Fortaleza',dateStyle:'short',timeStyle:'short'});
const dialog=$('dialog');
const filePreview=location.protocol==='file:';
const linkedYear=Number(new URLSearchParams(location.search).get('edicao'));
let data,selectedYear=linkedYear,draft,mode='login',observer,noticeTimer,transitionTimer;
let pendingVote=null,voting=false,dirty=false,uploading=false,saving=false;
let usersRequest=0;
const edition=()=>data.editions.find(doc=>doc.year===selectedYear);
const feedback=message=>{$('dialog-feedback').textContent=message||'';};
function notice(message){
  $('notice').textContent=message;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{$('notice').textContent='';},5000);
}
async function request(path,body){
  const options=body===undefined?{}:{method:'POST',headers:{'Content-Type':body instanceof File?body.type:'application/json'},body:body instanceof File?body:JSON.stringify(body)};
  const response=await fetch('/api/'+path,options).catch(()=>{throw new Error('Sem conexão com o EPA. Atualize a página para tentar novamente.');});
  const result=await response.json().catch(()=>{throw new Error('O servidor não respondeu como esperado. Tente novamente.');});
  if(!response.ok) throw Object.assign(new Error(result.error||'Não foi possível concluir a operação.'),{status:response.status});
  return result;
}
async function refresh(){
  data=await request('state');
  if(!edition()){
    selectedYear=(data.editions.find(doc=>doc.viewStatus==='open') ??
      data.editions.find(doc=>doc.viewStatus==='published') ?? data.editions[0]).year;
  }
  render();
  clearTimeout(transitionTimer);
  if(data.nextTransitionAt){
    const delay=Math.min(2147483647,data.nextTransitionAt-data.serverTime+100);
    transitionTimer=setTimeout(()=>refresh().catch(error=>notice(error.message)),delay);
  }
}
function renderResult(result){
  if(result?.historical){
    const winners=result.winners.map(game=>'<li>'+gameCover(game)+'<div><strong>'+esc(game.name)+
      '</strong><span>'+percentLabel(game.percent)+'</span></div></li>').join('');
    const official=result.historicalResult?'<p>'+esc(result.historicalResult)+'</p>':'';
    const ranking=result.ranking.map(game=>'<li><div class="ranking-game">'+gameCover(game)+
      '<span>'+esc(game.name)+'</span></div><strong>'+percentLabel(game.percent)+'</strong></li>').join('');
    const label=result.winners.length>1?'Vencedores oficiais':'Vencedor oficial';
    return '<div class="result result-tally">'+(winners?'<strong>'+label+'</strong><ul class="winners">'+winners+'</ul>':'')+
      official+'<details class="ranking"><summary>Ver classificação oficial</summary><ul>'+ranking+'</ul></details></div>';
  }
  if(result?.historicalResult){
    return '<p class="result"><strong>Resultado oficial</strong> · '+esc(result.historicalResult)+'</p>';
  }
  if(!result?.winners.length) return '<p class="empty">Nenhum voto registrado nesta categoria.</p>';
  const label=result.winners.length>1?'Empate em primeiro lugar':'Vencedor';
  const winners=result.winners.map(game=>'<li>'+
    (game.image?'<img src="'+esc(game.image)+'" alt="" loading="lazy">':'')+
    '<div><strong>'+esc(game.name)+'</strong><span>'+voteCount(game.votes)+'</span></div></li>').join('');
  const ranking=result.ranking.map(game=>'<li><span>'+esc(game.name)+'</span><strong>'+voteCount(game.votes)+'</strong></li>').join('');
  return '<div class="result result-tally"><strong>'+label+'</strong><ul class="winners">'+winners+'</ul>'+
    '<details class="ranking"><summary>Ver apuração · '+voteCount(result.totalVotes)+'</summary><ul>'+ranking+'</ul></details></div>';
}
function gameCover(game){
  return game.image?'<img src="'+esc(game.image)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'';
}
function render(){
  const doc=edition();
  const status=doc.viewStatus;
  const open=status==='open';
  const published=status==='published';
  $('brand-year').textContent=doc.year;
  $('current-year').textContent=doc.year;
  const standardTitle=doc.title==='EPA '+doc.year;
  $('title').classList.toggle('custom-title',!standardTitle);
  $('title').innerHTML=standardTitle?'EPA <em>'+doc.year+'</em>':esc(doc.title);
  document.title=doc.title+' | Jogos de Tabuleiro';
  $('intro').textContent=open?doc.intro:published?'Confira os resultados desta edição.':'Veja os resultados das edições publicadas.';
  $('status').textContent=labels[status];
  $('status').dataset.status=status;
  $('edition-link').textContent=open?'Votação':'Resultados';
  $('edition-action').textContent=open?'Ir para votação':'Ver resultados';
  $('category-title').textContent=open?'Categorias de votação':'Resultados';
  $('account').textContent=data.user?'Minha conta':'Entrar';
  $('account').disabled=filePreview;
  $('year').disabled=false;
  $('year').innerHTML=data.editions.map(e=>'<option value="'+e.year+'" '+(e.year===doc.year?'selected':'')+'>'+e.year+'</option>').join('');
  const newestYear=data.editions[0].year;
  const archiveEditions=data.editions.filter(e=>e.year!==selectedYear);
  $('archives').innerHTML=archiveEditions.map(e=>{
    const detail=e.viewStatus==='closed'&&e.year<newestYear?'Resultados em preparação':labels[e.viewStatus];
    return '<button class="archive-card" type="button" data-year="'+e.year+'"><strong>'+esc(e.title)+'</strong><p>'+detail+
      '</p><span>'+(e.viewStatus==='published'?'Ver resultados':e.viewStatus==='open'?'Ir para votação':'Ver edição')+'</span></button>';
  }).join('');
  const results=new Map((data.results[doc.year]??[]).map(result=>[result.category,result]));
  const choices=new Map(data.votes.filter(v=>v.year===doc.year).map(v=>[v.category,v.game]));
  const progress=$('ballot-progress');
  progress.hidden=!data.user || !open || !doc.categories.length;
  const completed=doc.categories.filter(c=>choices.has(c.id)).length;
  progress.innerHTML=progress.hidden?'':'<strong>'+completed+' de '+doc.categories.length+
    ' categorias votadas</strong><progress aria-label="Progresso da votação" value="'+completed+'" max="'+doc.categories.length+'"></progress>';
  $('categories').setAttribute('aria-busy','false');
  const cards=status==='closed'?[]:doc.categories.map((category,index)=>{
    const symbol=['✦','◆','✺'][index%3];
    const heading='<div class="category-heading"><span class="category-mark" aria-hidden="true">'+symbol+
      '</span><div><h3>'+esc(category.name)+'</h3>'+(category.description?'<p>'+esc(category.description)+'</p>':'')+'</div></div>';
    if(published) return '<section class="category">'+heading+renderResult(results.get(category.id))+'</section>';
    const gameCards=category.games.map(game=>{
      const chosen=choices.get(category.id)===game.id;
      const voteButton='<button class="'+(choices.has(category.id)?'outline':'primary')+'" type="button" data-category="'+esc(category.id)+
        '" data-game="'+esc(game.id)+'">'+(data.user?(choices.has(category.id)?'Trocar voto':'Votar'):'Entrar para votar')+'</button>';
      return '<article class="game '+(chosen?'selected':'')+'">'+
        (game.image?'<img class="game-image" loading="lazy" decoding="async" src="'+esc(game.image)+'" alt="">':
          '<div class="game-image game-placeholder" aria-hidden="true"></div>')+
        '<div class="game-copy"><h4>'+esc(game.name)+'</h4>'+(game.description?'<p>'+esc(game.description)+'</p>':'')+
        '<div class="game-actions">'+
        (chosen?'<p class="chosen" tabindex="-1" data-choice="'+esc(category.id)+'">✓ Seu voto</p>':voteButton)+'</div></div></article>';
    }).join('');
    return '<section class="category">'+heading+'<div class="game-grid">'+gameCards+'</div></section>';
  });
  const opensLater=doc.status==='scheduled'&&doc.opensAt>data.serverTime;
  const emptyMessage=opensLater?'A votação abre em '+formatDate.format(doc.opensAt)+' (UTC−03).':open?
    'Esta edição ainda não tem categorias publicadas.':'Esta edição ainda não tem resultados publicados.';
  $('categories').innerHTML=cards.join('')||'<p class="empty">'+esc(emptyMessage)+'</p>';
  observer?.disconnect();
  if('IntersectionObserver' in window){
    observer=new IntersectionObserver(entries=>{for(const entry of entries) if(entry.isIntersecting){entry.target.classList.add('revealed');observer.unobserve(entry.target);}}, {threshold:.12});
    document.querySelectorAll('.category,.archive-card').forEach(element=>observer.observe(element));
  }
}
function choose(year,scroll=false){
  selectedYear=year;
  const url=new URL(location.href);
  url.searchParams.set('edicao',String(year));
  history.replaceState(null,'',url);
  render();
  if(scroll){
    $('category-title').setAttribute('tabindex','-1');
    $('category-title').focus({preventScroll:true});
    $('votacao').scrollIntoView();
  }
}
function show(title,html){
  $('dialog-title').textContent=title;
  $('dialog-body').innerHTML=html;
  feedback('');
  if(!dialog.open) dialog.showModal();
  const firstField=$('dialog-body').querySelector('input:not([type="file"]), select, button, textarea');
  firstField?.focus({preventScroll:true});
}
function account(){
  if(!data) return;
  if(!data.user){
    const create=mode==='register';
    show(create?'Criar conta':'Entrar no EPA','<div class="auth-tabs"><button class="outline" data-auth-mode="login" aria-pressed="'+!create+'">Entrar</button><button class="outline" data-auth-mode="register" aria-pressed="'+create+'">Criar conta</button></div>'+
      '<form class="fields" id="auth-form"><label>Usuário<input required name="username" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[a-zA-Z0-9_.\\-]{3,32}" minlength="3" maxlength="32"></label>'+
      '<label>Senha<input required name="password" type="password" autocomplete="'+(create?'new-password':'current-password')+'" minlength="10" maxlength="128"></label>'+
      (create?'<p class="muted">Use de 3 a 32 caracteres no usuário e pelo menos 10 na senha.</p>':'')+'<button class="primary">'+(create?'Criar conta':'Entrar')+'</button></form>');
    return;
  }
  const list=data.votes.map(v=>'<li><strong>'+v.year+' · '+esc(v.categoryName)+'</strong> · '+esc(v.gameName)+'</li>').join('');
  show('Minha conta','<p>Você entrou como <strong>'+esc(data.user.username)+'</strong>.</p><div class="profile-actions">'+
    (data.user.admin?'<button class="primary" data-action="admin">Painel administrativo</button>':'')+
    '<button class="outline" data-action="logout">Sair</button></div><h3>Minhas escolhas</h3>'+
    (list?'<ul class="profile-votes">'+list+'</ul>':'<p class="muted">Seus votos aparecem aqui após a primeira escolha.</p>')+
    (data.canClaim?'<form class="fields" id="claim-form"><label>Código de administração<input type="password" required name="code" autocomplete="off"></label><button class="outline">Ativar administração</button></form>':''));
}
function field(label,path,value,max=100,required=false){
  const attrs=' data-field="'+path+'" maxlength="'+max+'" '+(required?'required':'');
  const control=max===400?'<textarea'+attrs+'>'+esc(value)+'</textarea>':'<input'+attrs+' value="'+esc(value)+'">';
  return '<label>'+label+control+'</label>';
}
const button=(action,label,extra='',variant='')=>'<button class="outline '+variant+'" type="button" data-action="'+action+'" '+extra+'>'+label+'</button>';
function showRegisteredUsers(){
  show('Usuários cadastrados',
    '<div class="profile-actions">'+button('admin','Voltar ao painel','data-year="'+draft.year+'"')+'</div>'+
    '<form class="user-search" id="user-search-form"><label>Nome de usuário'+
    '<input name="q" type="search" maxlength="32" autocapitalize="none" spellcheck="false"></label>'+
    '<button type="submit" class="outline">Buscar</button></form>'+
    '<ul class="registered-users" id="registered-users" aria-label="Contas do EPA"></ul>'+
    '<p class="muted" id="users-status" role="status"></p><div id="users-more"></div>');
  return loadRegisteredUsers();
}
async function loadRegisteredUsers(search='',after=''){
  const list=$('registered-users');
  const status=$('users-status');
  const more=$('users-more');
  const requestId=++usersRequest;
  const isCurrent=()=>$('registered-users')===list&&requestId===usersRequest;
  if(!after){
    list.replaceChildren();
    more.replaceChildren();
  }
  const moreButton=more.querySelector('button');
  if(moreButton) moreButton.disabled=true;
  list.setAttribute('aria-busy','true');
  status.textContent='Carregando usuários…';
  try{
    const params=new URLSearchParams({q:search,after});
    const page=await request('admin/users?'+params);
    if(!isCurrent())return;
    const rows=page.users.map(user=>{
      const label=user.owner?'Titular':user.admin?'Admin':'Votante';
      const promote=user.admin?'':button('promote-user','Tornar admin',
        'aria-label="Tornar '+esc(user.username)+' admin" data-username="'+esc(user.username)+'"');
      return '<li><div><strong>'+esc(user.username)+'</strong><span class="user-role muted" tabindex="-1">'+label+
        '</span></div>'+promote+'</li>';
    });
    list.insertAdjacentHTML('beforeend',rows.join(''));
    status.textContent=list.childElementCount?'':'Nenhum usuário encontrado.';
    more.innerHTML=page.nextCursor?button('more-users','Ver mais',
      'data-after="'+esc(page.nextCursor)+'" data-search="'+esc(search)+'"'):'';
    if(after) (more.querySelector('button')??list.lastElementChild?.querySelector('.user-role'))?.focus();
  }catch(error){
    if(isCurrent()){
      status.textContent=error.message;
      if(moreButton) moreButton.disabled=false;
    }
  }finally{
    if(isCurrent())list.setAttribute('aria-busy','false');
  }
}
async function promoteUser(target){
  const username=target.dataset.username;
  const role=target.closest('li').querySelector('.user-role');
  target.disabled=true;
  try{
    await request('admin/promote',{username});
    if(role.isConnected){
      role.textContent='Admin';
      role.focus();
      target.remove();
      feedback(username+' agora é admin.');
    }else notice(username+' agora é admin.');
  }catch(error){
    if(role.isConnected){
      feedback(error.message);
      target.disabled=false;
    }else notice(error.message);
  }
}
function admin(year=data.editions[0].year){
  const {viewStatus,...source}=data.editions.find(e=>e.year===year)||{year,title:'EPA '+year,intro:'',status:'closed',categories:[],revision:0};
  draft=structuredClone(source);
  dirty=false;
  adminRender();
}
function adminRender(focusPath){
  const scroll=dialog.scrollTop;
  const options=data.editions.map(e=>'<option value="'+e.year+'" '+(e.year===draft.year?'selected':'')+'>'+esc(e.title)+'</option>').join('');
  const title='<div class="profile-actions"><label>Editar edição<select id="admin-year">'+options+(data.editions.some(e=>e.year===draft.year)?'':'<option selected>'+draft.year+'</option>')+'</select></label>'+button('new-year','Nova edição')+
    (data.canManageUsers?button('registered-users','Usuários cadastrados'):'')+button('profile','Minha conta')+'</div>';
  const groups=draft.categories.map((c,i)=>{
    const path='categories.'+i;
    const games=c.games.map((g,j)=>{
      const gp=path+'.games.'+j;
      return '<fieldset class="fields admin-game"><legend>'+esc(g.name||'Novo jogo')+'</legend>'+field('Nome do jogo',gp+'.name',g.name,130,true)+field('Descrição',gp+'.description',g.description,400)+
        '<label>Foto do jogo<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" data-photo="'+gp+'"></label>'+
        '<span class="muted" role="status">'+(g.image?'Foto cadastrada':'')+'</span>'+
        (g.image?'<img class="photo-preview" src="'+esc(g.image)+'" alt="Foto cadastrada">':'')+
        '<details class="historical-fields"><summary>Classificação histórica</summary>'+
        '<label>Percentual publicado<input type="number" min="0" max="100" step="0.01" data-field="'+gp+
        '.historicalPercent" value="'+esc(g.historicalPercent)+'"></label>'+
        '<label class="check-field"><input type="checkbox" data-field="'+gp+'.historicalWinner"'+
        (g.historicalWinner?' checked':'')+'>Vencedor oficial</label></details>'+
        '<div class="form-actions">'+(g.image?button('remove-photo','Remover foto','data-path="'+gp+'"'):'')+
        button('remove-game','Remover jogo','data-c="'+i+'" data-g="'+j+'"','danger')+'</div></fieldset>';
    }).join('');
    return '<fieldset class="fields admin-category"><legend>'+esc(c.name||'Nova categoria')+'</legend>'+
      field('Nome da categoria',path+'.name',c.name,100,true)+field('Descrição',path+'.description',c.description,400)+
      field('Resultado histórico (edições sem votos no site)',path+'.historicalResult',c.historicalResult,240)+games+
      '<div class="form-actions">'+button('add-game','Adicionar jogo','data-c="'+i+'"')+
      button('remove-category','Remover categoria','data-c="'+i+'"','danger')+'</div></fieldset>';
  }).join('');
  show('Painel administrativo',title+'<form class="fields" id="edition-form">'+field('Nome da edição','title',draft.title,100,true)+
    field('Apresentação','intro',draft.intro,400)+'<label>Situação da edição<select data-field="status">'+
    Object.entries(adminLabels).map(([v,label])=>'<option value="'+v+'" '+(draft.status===v?'selected':'')+'>'+label+'</option>').join('')+
    '</select></label><fieldset class="fields" id="voting-schedule" '+(draft.status==='scheduled'?'':'hidden disabled')+'>'+
    '<legend>Período de votação (UTC−03)</legend>'+
    '<label>Abre em<input type="datetime-local" data-field="opensAt" value="'+dateInput(draft.opensAt)+'" required></label>'+
    '<label>Encerra em<input type="datetime-local" data-field="closesAt" value="'+dateInput(draft.closesAt)+'" required></label>'+
    '<p class="muted">A apuração aparece para todos no horário de encerramento.</p></fieldset>'+
    '<p class="muted">Para abrir a votação, cadastre pelo menos dois jogos em cada categoria.</p>'+
    groups+button('add-category','Adicionar categoria')+'<div class="admin-save"><button class="primary" type="submit">Salvar edição</button></div></form>');
  dialog.scrollTop=scroll;
  if(focusPath) dialog.querySelector('[data-field="'+focusPath+'"]')?.focus();
}
const getField=path=>path.split('.').reduce((value,key)=>value[key],draft);
function setField(path,value){
  const segments=path.split('.');
  const name=segments.pop();
  segments.reduce((object,key)=>object[key],draft)[name]=value;
}
$('account').addEventListener('click',()=>{
  pendingVote=null;
  account();
});
$('year').addEventListener('change',event=>choose(Number(event.target.value)));
$('archives').addEventListener('click',event=>{
  const target=event.target.closest('[data-year]');
  if(target) choose(Number(target.dataset.year),true);
});
$('categories').addEventListener('click',async event=>{
  const target=event.target.closest('[data-game]');
  if(!target || voting)return;
  const {category,game}=target.dataset;
  if(!data.user){
    pendingVote={category,game};
    account();
    return;
  }
  const year=selectedYear;
  voting=true;
  target.disabled=true;
  try{
    await request('vote',{year,category,game});
    await refresh();
    if(selectedYear===year) document.querySelector('[data-choice="'+category+'"]')?.focus({preventScroll:true});
    notice('Voto registrado.');
  }catch(error){
    if(error.status===409) await refresh().catch(()=>{});
    notice(error.message);
  }
  finally{voting=false;target.disabled=false;}
});
function mayLeaveDraft(){
  if(uploading||saving){feedback('Aguarde a operação terminar.');return false;}
  return !dirty || confirm('Sair sem salvar as alterações desta edição?');
}
dialog.addEventListener('cancel',event=>{if(!mayLeaveDraft())event.preventDefault();});
dialog.addEventListener('close',()=>{dirty=false;pendingVote=null;});
dialog.addEventListener('input',event=>{
  if(event.target.dataset.field){
    const target=event.target;
    const path=target.dataset.field;
    let value=target.value;
    if(target.type==='datetime-local'&&value) value=Date.parse(value+'-03:00');
    if(target.type==='number') value=value===''?null:Number(value);
    if(target.type==='checkbox') value=target.checked;
    setField(path,value);
    if(path==='status'){
      const schedule=$('voting-schedule');
      schedule.hidden=schedule.disabled=value!=='scheduled';
    }
    dirty=true;
  }
});
dialog.addEventListener('change',async event=>{
  const target=event.target;
  if(target.id==='admin-year'){
    if(mayLeaveDraft()) admin(Number(target.value));
    else target.value=draft.year;
    return;
  }
  if(!target.dataset.photo||!target.files[0])return;
  if(uploading||saving){target.value='';feedback('Aguarde a operação terminar.');return;}
  const photo=target.files[0],path=target.dataset.photo,form=$('edition-form'),save=form.querySelector('[type="submit"]');
  if(photo.size>5*1024*1024){target.value='';feedback('Selecione uma imagem de até 5 MB.');return;}
  const label=target.closest('label').nextElementSibling;
  const game=getField(path);
  label.textContent='Enviando foto…';
  uploading=true;
  save.disabled=true;
  target.disabled=true;
  try{
    const result=await request('photo',photo);
    game.image=result.url;
    dirty=true;
    adminRender();
    feedback('Foto enviada. Salve a edição para aplicar.');
  }catch(error){feedback(error.message);label.textContent=game.image?'Foto cadastrada':'';}
  finally{uploading=false;save.disabled=false;target.disabled=false;target.value='';}
});
dialog.addEventListener('click',async event=>{
  const target=event.target.closest('button');
  if(!target)return;
  if(target.dataset.authMode){mode=target.dataset.authMode;account();return;}
  const action=target.dataset.action;
  if(!action)return;
  if(uploading||saving){feedback('Aguarde a operação terminar.');return;}
  const {c,g,path}=target.dataset;
  try{
    if(action==='logout'){await request('logout',{});await refresh();dialog.close();return;}
    if(action==='admin'){admin(target.dataset.year?Number(target.dataset.year):undefined);return;}
    if(action==='registered-users'){
      if(mayLeaveDraft()){dirty=false;await showRegisteredUsers();}
      return;
    }
    if(action==='more-users'){await loadRegisteredUsers(target.dataset.search,target.dataset.after);return;}
    if(action==='promote-user'){await promoteUser(target);return;}
    if(action==='profile'){
      if(mayLeaveDraft()){dirty=false;account();}
      return;
    }
    if(action==='new-year'){
      if(!mayLeaveDraft())return;
      dirty=false;
      show('Nova edição','<form class="fields" id="new-year-form"><label>Ano<input type="number" name="year" min="2000" max="2200" required value="'+(Math.max(...data.editions.map(e=>e.year))+1)+'"></label><button class="primary">Continuar</button>'+button('admin','Voltar')+'</form>');return;
    }
    let focusPath;
    if(action==='add-category'){
      if(draft.categories.length>=50)throw new Error('Limite de 50 categorias por edição.');
      draft.categories.push({id:crypto.randomUUID(),name:'',description:'',historicalResult:'',games:[]});
      focusPath='categories.'+(draft.categories.length-1)+'.name';
    }
    if(action==='remove-category') draft.categories.splice(Number(c),1);
    if(action==='add-game'){
      const games=draft.categories[c].games;
      if(games.length>=50)throw new Error('Limite de 50 jogos por categoria.');
      games.push({id:crypto.randomUUID(),name:'',description:'',image:''});
      focusPath='categories.'+c+'.games.'+(games.length-1)+'.name';
    }
    if(action==='remove-game') draft.categories[c].games.splice(Number(g),1);
    if(action==='remove-photo') getField(path).image='';
    dirty=true;
    adminRender(focusPath);
  }catch(error){feedback(error.message);}
});
dialog.addEventListener('submit',async event=>{
  const form=event.target;
  if(!form.id){
    if(!mayLeaveDraft())event.preventDefault();
    return;
  }
  event.preventDefault();
  if(uploading||saving)return;
  const submit=event.submitter;
  if(submit)submit.disabled=true;
  const values=Object.fromEntries(new FormData(form));
  feedback('');
  try{
    if(form.id==='user-search-form'){
      await loadRegisteredUsers(values.q);
      return;
    }
    if(form.id==='auth-form'){
      await request(mode,values);
      await refresh();
      if(pendingVote){
        const {category,game}=pendingVote;
        pendingVote=null;
        dialog.close();
        const voteButton=document.querySelector('[data-category="'+category+'"][data-game="'+game+'"]');
        voteButton?.focus();
        notice(voteButton?'Conta conectada. Confirme seu voto no jogo.':'Conta conectada.');
      }else account();
    }
    if(form.id==='claim-form'){await request('claim',values);await refresh();account();feedback('Administração ativada.');}
    if(form.id==='new-year-form'){
      const year=Number(values.year);
      if(data.editions.some(e=>e.year===year))throw new Error('Já existe uma edição para esse ano.');
      admin(year);
    }
    if(form.id==='edition-form'){
      saving=true;
      form.inert=true;
      const {revision,...doc}=draft;
      await request('edition',{doc,revision});
      await refresh();choose(doc.year);admin(doc.year);feedback('Edição salva.');
    }
  }catch(error){feedback(error.message);}
  finally{saving=false;form.inert=false;if(submit)submit.disabled=false;}
});
if(filePreview){
  $('categories').setAttribute('aria-busy','false');
  $('categories').innerHTML='<p class="empty">Você abriu a prévia visual. Para acessar categorias, contas e votos, execute <strong>INICIAR-EPA.cmd</strong> ou rode <strong>npm start</strong> na pasta do projeto.</p>';
  $('archives').innerHTML='<p class="empty">Abra o site pelo servidor local para consultar edições anteriores.</p>';
}else{
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && data && !saving && !voting) refresh().catch(()=>{});
  });
  refresh().catch(error=>{
    $('categories').setAttribute('aria-busy','false');
    const message=document.createElement('p');
    message.className='empty';
    message.textContent=error.message;
    $('categories').replaceChildren(message);
  });
}
