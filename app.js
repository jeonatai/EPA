const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={closed:'Votação fechada',open:'Votação aberta',awaiting:'Resultados em contagem regressiva',published:'Resultados publicados'};
const adminLabels={closed:'Fechar votação',open:'Abrir votação agora',scheduled:'Agendar votação',published:'Encerrar e publicar resultados'};
const timezoneOffset=3*60*60*1000;
const dateInput=value=>value?new Date(value-timezoneOffset).toISOString().slice(0,16):'';
const voteCount=value=>value+' '+(value===1?'voto':'votos');
const percentLabel=value=>value.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
const formatDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Fortaleza',dateStyle:'short',timeStyle:'short'});
const dialog=$('dialog');
const photoDialog=$('photo-dialog');
const filePreview=location.protocol==='file:';
const yearFromUrl=()=>Number(location.pathname.split('/')[1])||Number(new URLSearchParams(location.search).get('edicao'))||2026;
let data,selectedYear=yearFromUrl(),draft,mode='login',observer,noticeTimer,transitionTimer,countdownTimer,clockSync;
let pendingVote=null,voting=false,dirty=false,uploading=false,saving=false;
let usersRequest=0;
let dragged=null;
let gallery=null;
const edition=()=>data.editions.find(doc=>doc.year===selectedYear);
const music=$('background-music');
const musicToggle=$('music-toggle');
const ballotDrafts=new Map();
function savedLocal(key){
  try{return localStorage.getItem(key);}catch{return null;}
}
function storeLocal(key,value){
  try{if(value===null) localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}
}
let musicPaused=savedLocal('epa-music-paused')==='yes';
const sentBallot=year=>data.submitted?.includes(year);
const ballotKey=year=>'epa-ballot:'+data.user?.username+':'+year;
function choicesFor(doc){
  const choices=new Map(data.votes.filter(v=>v.year===doc.year).map(v=>[v.category,v.game]));
  if(!data.user||sentBallot(doc.year)||doc.viewStatus!=='open') return choices;
  const key=ballotKey(doc.year);
  const stored=ballotDrafts.get(key)??savedLocal(key);
  let drafts=[];
  try{drafts=JSON.parse(stored??'[]');}catch{}
  if(Array.isArray(drafts)) for(const entry of drafts){
    if(!Array.isArray(entry)) continue;
    const [category,game]=entry;
    if(doc.categories.some(c=>c.id===category&&c.games.some(g=>g.id===game))) choices.set(category,game);
  }
  return choices;
}
function selectGame(selection){
  const doc=data.editions.find(item=>item.year===selection.year);
  if(!data.user||sentBallot(selection.year)||doc?.viewStatus!=='open') return;
  const choices=choicesFor(doc);
  choices.set(selection.category,selection.game);
  const key=ballotKey(doc.year);
  const value=JSON.stringify([...choices]);
  ballotDrafts.set(key,value);
  storeLocal(key,value);
}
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
  clockSync=performance.now();
  if(!edition()){
    selectedYear=(data.editions.find(doc=>doc.viewStatus==='open') ??
      data.editions.find(doc=>doc.year===2026 && doc.categories.length) ??
      data.editions.find(doc=>doc.viewStatus==='published') ?? data.editions[0]).year;
  }
  render();
  clearTimeout(transitionTimer);
  if(data.nextTransitionAt){
    const delay=Math.min(2147483647,data.nextTransitionAt-data.serverTime+100);
    transitionTimer=setTimeout(()=>refresh().catch(error=>notice(error.message)),delay);
  }
}
function showCountdown(doc){
  clearInterval(countdownTimer);
  const end=doc.releaseAt;
  const clock=$('result-clock');
  clock.hidden=!end||doc.viewStatus==='published';
  if(clock.hidden) return;
  const date=$('release-time');
  date.dateTime=new Date(end).toISOString();
  date.textContent=formatDate.format(end)+' (UTC−03)';
  const tick=()=>{
    const remaining=Math.max(0,Math.ceil((end-data.serverTime-performance.now()+clockSync)/1000));
    const days=Math.floor(remaining/86400);
    const hours=Math.floor(remaining/3600)%24;
    const minutes=Math.floor(remaining/60)%60;
    const seconds=remaining%60;
    const time=[hours,minutes,seconds].map(value=>String(value).padStart(2,'0')).join(':');
    $('release-remaining').textContent=(days?days+'d ':'')+time;
    if(!remaining) clearInterval(countdownTimer);
  };
  tick();
  if(end>data.serverTime) countdownTimer=setInterval(tick,1000);
}
function updateMusic(){
  const track=data.music;
  musicToggle.hidden=!track;
  music.loop=true;
  if((music.getAttribute('src')||null)===track) return;
  music.pause();
  if(track) music.src=track;
  else music.removeAttribute('src');
  music.load();
  if(track&&!musicPaused) tryAutoplay();
}
function tryAutoplay(){
  if(!musicPaused&&music.paused&&music.hasAttribute('src')) music.play().catch(()=>{});
}
// A click also covers touch input, where pointerdown may not unlock audio.
for(const event of ['click','keydown'])document.addEventListener(event,gesture=>{
  if(gesture.isTrusted&&!gesture.target.closest?.('#music-toggle')) tryAutoplay();
},{capture:true,passive:true});
function musicStatus(){
  musicToggle.textContent=music.paused?'Tocar música':'Pausar música';
  musicToggle.setAttribute('aria-pressed',String(!music.paused));
}
music.addEventListener('play',musicStatus);
music.addEventListener('pause',musicStatus);
musicToggle.addEventListener('click',async()=>{
  musicPaused=!music.paused;
  storeLocal('epa-music-paused',musicPaused?'yes':null);
  if(musicPaused){music.pause();return;}
  try{await music.play();}catch{notice('A música não pôde ser carregada. Tente novamente.');}
});
function renderResult(result){
  if(result?.historical){
    const score=game=>percentLabel(game.percent)+(result.counted?' · '+voteCount(game.votes):'');
    const winners=result.winners.map(game=>'<li>'+gameCover(game)+'<div><strong>'+esc(game.name)+
      '</strong><span>'+score(game)+'</span></div></li>').join('');
    const official=result.historicalResult?'<p>'+esc(result.historicalResult)+'</p>':'';
    const ranking=result.ranking.map(game=>'<li><div class="ranking-game">'+gameCover(game)+
      '<span>'+esc(game.name)+'</span></div><strong>'+score(game)+'</strong></li>').join('');
    const label=result.winners.length>1?'Empate em primeiro lugar':'Vencedor oficial';
    const total=result.counted?' · '+result.totalVotes+(result.totalVotes===1?' resposta':' respostas'):'';
    return '<div class="result result-tally">'+(winners?'<strong>'+label+'</strong><ul class="winners">'+winners+'</ul>':'')+
      official+'<details class="ranking"><summary>Ver classificação oficial'+total+'</summary><ul>'+ranking+'</ul></details></div>';
  }
  if(result?.historicalResult){
    return '<p class="result"><strong>Resultado oficial</strong> · '+esc(result.historicalResult)+'</p>';
  }
  if(!result?.winners.length) return '<p class="empty">Nenhum voto registrado nesta categoria.</p>';
  const label=result.winners.length>1?'Empate em primeiro lugar':'Vencedor';
  const winners=result.winners.map(game=>'<li>'+
    (game.image?'<img src="'+esc(game.image)+'" alt="" loading="lazy">':'')+
    '<div><strong>'+esc(game.name)+'</strong><span>'+voteCount(game.votes)+'</span></div></li>').join('');
  const ranking=result.ranking.map(game=>'<li><div class="ranking-game">'+gameCover(game)+'<span>'+esc(game.name)+
    '</span></div><strong>'+voteCount(game.votes)+'</strong></li>').join('');
  return '<div class="result result-tally"><strong>'+label+'</strong><ul class="winners">'+winners+'</ul>'+
    '<details class="ranking"><summary>Ver apuração · '+voteCount(result.totalVotes)+'</summary><ul>'+ranking+'</ul></details></div>';
}
function gameCover(game){
  return game.image?'<img src="'+esc(game.image)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'';
}
function coverFrame(game,large=false){
  return '<span class="cover-frame game-placeholder">'+(game.image?'<img loading="'+(large?'eager':'lazy')+'" decoding="async" src="'+
    esc(game.image)+'" alt="'+(large?'Capa de '+esc(game.name):'')+'" referrerpolicy="no-referrer">':'')+'</span>';
}
function galleryControls(){
  return '<div class="gallery-controls"><button class="outline gallery-prev" type="button" data-gallery-step="-1" aria-label="Foto anterior">‹</button>'+
    '<span class="gallery-position" aria-live="polite" aria-atomic="true"></span>'+
    '<button class="outline gallery-next" type="button" data-gallery-step="1" aria-label="Próxima foto">›</button></div>';
}
function galleryMarkup(expanded=false){
  const frame='<div class="gallery-frame"><img alt="" referrerpolicy="no-referrer" decoding="async"></div>';
  const expand=expanded?'':'<button class="outline gallery-expand" type="button" data-expand-photo aria-label="Ampliar foto" title="Ampliar foto"><span aria-hidden="true"></span></button>';
  return '<div class="gallery" aria-label="Fotos de '+esc(gallery.name)+'">'+frame+expand+
    (gallery.photos.length>1?galleryControls():'')+'</div>';
}
function renderGallery(){
  if(!gallery) return;
  const {photos,index,name,hasCover}=gallery;
  for(const root of [$('game-carousel'),$('expanded-gallery')]){
    const image=root?.querySelector('img');
    if(!image) continue;
    const url=photos[index];
    if(image.getAttribute('src')!==url){
      image.hidden=false;
      image.src=url;
    }
    image.alt=hasCover&&index===0?'Capa de '+name:'Foto '+(index+1)+' de '+name;
    const count=root.querySelector('.gallery-position');
    if(count) count.textContent=(index+1)+' de '+photos.length;
  }
}
function moveGallery(step){
  if(!gallery) return;
  gallery.index=(gallery.index+step+gallery.photos.length)%gallery.photos.length;
  renderGallery();
}
function activateGallery(event){
  const step=event.target.closest('[data-gallery-step]');
  if(step) moveGallery(Number(step.dataset.galleryStep));
  if(event.target.closest('[data-expand-photo]')&&gallery){
    $('photo-dialog-title').textContent=gallery.name;
    $('expanded-gallery').innerHTML=galleryMarkup(true);
    renderGallery();
    photoDialog.showModal();
  }
}
function handleGalleryKeys(event){
  if(!gallery||!['ArrowLeft','ArrowRight'].includes(event.key)) return;
  if(event.currentTarget===dialog&&!event.target.closest('#game-carousel')) return;
  event.preventDefault();
  moveGallery(event.key==='ArrowLeft'?-1:1);
}
for(const element of [dialog,photoDialog]){
  element.addEventListener('click',activateGallery);
  element.addEventListener('keydown',handleGalleryKeys);
}
photoDialog.addEventListener('close',()=>{$('expanded-gallery').replaceChildren();});
document.addEventListener('error',event=>{
  if(event.target.matches?.('img')) event.target.hidden=true;
},true);
function animateSections(){
  observer?.disconnect();
  if(!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      entry.target.classList.toggle('in-view',entry.isIntersecting);
      entry.target.classList.add('scroll-animated');
    }
  },{rootMargin:'-24px 0px -24px 0px',threshold:0});
  document.querySelectorAll('.category-heading,.game,.result,.archive-card').forEach(element=>observer.observe(element));
}
function render(){
  const doc=edition();
  const status=doc.viewStatus;
  const open=status==='open';
  const published=status==='published';
  const nominees=!published&&doc.categories.length>0&&(open||doc.year===2026);
  $('brand-year').textContent=doc.year;
  $('current-year').textContent=doc.year;
  const standardTitle=doc.title==='EPA '+doc.year;
  $('title').classList.toggle('custom-title',!standardTitle);
  $('title').innerHTML=standardTitle?'EPA <em>'+doc.year+'</em>':esc(doc.title);
  document.title=doc.title+' | Jogos de Tabuleiro';
  $('hero-eyebrow').textContent=doc.heroEyebrow||'Prêmio de jogos de tabuleiro';
  $('intro').textContent=doc.intro||(published?'Confira os resultados desta edição.':'Veja os resultados das edições publicadas.');
  $('status').textContent=doc.heroStatus||labels[status];
  $('status').dataset.status=status;
  $('edition-link').textContent=open?'Votação':nominees?'Indicados':'Resultados';
  $('edition-action').textContent=doc.heroAction||(open?'Ir para votação':nominees?'Ver indicados':'Ver resultados');
  $('category-title').textContent=open?'Categorias de votação':nominees?'Jogos indicados':'Resultados';
  $('account').textContent=data.user?'Minha conta':'Entrar';
  $('account').disabled=filePreview;
  $('year').disabled=false;
  $('year').innerHTML=data.editions.map(e=>'<option value="'+e.year+'" '+(e.year===doc.year?'selected':'')+'>'+e.year+'</option>').join('');
  const newestYear=data.editions[0].year;
  const archiveEditions=data.editions.filter(e=>e.year!==selectedYear);
  $('archives').innerHTML=archiveEditions.map(e=>{
    const detail=e.viewStatus==='closed'&&e.year<newestYear?'Resultados em preparação':labels[e.viewStatus];
    return '<a class="archive-card" href="/'+e.year+'" data-year="'+e.year+'"><strong>'+esc(e.title)+'</strong><p>'+detail+
      '</p><span>'+(e.viewStatus==='published'?'Ver resultados':e.viewStatus==='open'?'Ir para votação':'Ver edição')+'</span></a>';
  }).join('');
  const results=new Map((data.results[doc.year]??[]).map(result=>[result.category,result]));
  const choices=choicesFor(doc);
  const ballotSent=sentBallot(doc.year);
  const progress=$('ballot-progress');
  progress.hidden=!data.user || !open || !doc.categories.length;
  const completed=doc.categories.filter(c=>choices.has(c.id)).length;
  progress.innerHTML=progress.hidden?'':'<strong>'+completed+' de '+doc.categories.length+
    ' categorias escolhidas</strong><progress aria-label="Progresso da votação" value="'+completed+'" max="'+doc.categories.length+'"></progress>';
  const finish=$('ballot-finish');
  finish.hidden=!open||!data.user||!doc.categories.length;
  const left=doc.categories.length-completed;
  finish.innerHTML=finish.hidden?'':ballotSent?'<p><strong>Votação enviada.</strong> Consulte as escolhas em Minha conta.</p>':
    '<div><strong>Enviar votação</strong><p>'+(left?(left===1?'Falta escolher uma categoria.':'Faltam '+left+' categorias.'):'Confira suas escolhas antes de enviar. O envio é definitivo.')+
    '</p></div><button id="send-ballot" class="primary" type="button"'+(left?' disabled':'')+'>Enviar votação</button>';
  $('categories').setAttribute('aria-busy','false');
  const cards=!nominees&&!published?[]:doc.categories.map(category=>{
    const heading='<div class="category-heading"><div><h3>'+esc(category.name)+'</h3>'+(category.description?'<p>'+esc(category.description)+'</p>':'')+'</div></div>';
    if(published) return '<section class="category" id="categoria-'+esc(category.id)+'">'+heading+renderResult(results.get(category.id))+'</section>';
    const gameCards=category.games.map(game=>{
      const chosen=choices.get(category.id)===game.id;
      return '<button class="game '+(chosen?'selected':'')+'" type="button" data-category="'+esc(category.id)+
        '" data-game="'+esc(game.id)+'"'+(chosen?' data-choice="'+esc(category.id)+'"':'')+'>'+
        coverFrame(game)+'<span class="game-copy"><strong>'+esc(game.name)+'</strong>'+
        '<span class="game-status">'+(chosen?(ballotSent||!open?'Seu voto':'Selecionado'):'Ver jogo')+'</span></span></button>';
    }).join('');
    return '<section class="category" id="categoria-'+esc(category.id)+'">'+heading+'<div class="game-grid">'+gameCards+'</div></section>';
  });
  const opensLater=doc.status==='scheduled'&&doc.opensAt>data.serverTime;
  const emptyMessage=opensLater?'A votação abre em '+formatDate.format(doc.opensAt)+' (UTC−03).':open?
    'Esta edição ainda não tem categorias publicadas.':'Esta edição ainda não tem resultados publicados.';
  $('categories').innerHTML=cards.length?(opensLater?'<p class="empty opens-later">'+esc(emptyMessage)+'</p>':'')+cards.join(''):'<p class="empty">'+esc(emptyMessage)+'</p>';
  const categoryIndex=$('category-index');
  categoryIndex.hidden=(!nominees&&!published)||!doc.categories.length;
  $('category-links').innerHTML=categoryIndex.hidden?'':doc.categories.map(category=>'<a href="#categoria-'+esc(category.id)+'">'+esc(category.name)+'</a>').join('');
  showCountdown(doc);
  updateMusic();
  animateSections();
}
function choose(year,scroll=false){
  selectedYear=year;
  if(location.pathname!=='/'+year||location.search) history.pushState(null,'','/'+year);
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
  dialog.scrollTop=0;
  const firstField=$('dialog-body').querySelector('input:not([type="file"]), select, button, textarea');
  firstField?.focus({preventScroll:true});
}
function reviewGame(selection){
  const {year,category,game}=selection;
  const doc=data.editions.find(item=>item.year===year);
  const group=doc?.categories.find(item=>item.id===category);
  const nominee=group?.games.find(item=>item.id===game);
  if(!nominee) return false;
  const media=nominee.gallery??data.media2026?.[nominee.source?.split('/').at(-1)];
  const photos=[...new Set([nominee.image,...(media?.photos??[])].filter(Boolean))];
  gallery=photos.length?{photos,index:0,name:nominee.name,hasCover:Boolean(nominee.image)}:null;
  const imageArea=gallery?'<div id="game-carousel">'+galleryMarkup()+'</div>':coverFrame(nominee,true);
  const duration=media?.durationRange;
  const time=duration?Math.round((duration[0]+duration[1])/2):media?.minutes;
  const stats=media&&(media.players||time)?'<dl class="game-facts">'+
    (media.players?'<div><dt>Jogadores</dt><dd>'+esc(media.players)+'</dd></div>':'')+
    (time?'<div><dt>Duração estimada</dt><dd>'+(duration?'≈ ':'')+esc(time)+' min'+
    (duration?' <span class="game-range">('+esc(duration.join('–'))+' min no BGG)</span>':'')+'</dd></div>':'')+'</dl>':'';
  const chosen=choicesFor(doc).get(category)===game;
  const sent=sentBallot(year);
  const canVote=doc.viewStatus==='open'&&!chosen&&!sent;
  const source=nominee.source?'<div class="game-sources"><a class="game-source" href="'+esc(nominee.source)+'" target="_blank" rel="noopener noreferrer">'+
    (nominee.source.includes('ludopedia.com.br')?'Ludopedia':'BoardGameGeek')+'</a>'+
    (media?.photoSource?'<a class="game-source" href="'+esc(media.photoSource)+'" target="_blank" rel="noopener noreferrer">BoardGameGeek</a>':'')+'</div>':'';
  const action=canVote?(data.user?
    '<form id="vote-form"><button class="primary" type="submit">Selecionar este jogo</button></form>':
    '<button type="button" class="primary" data-action="vote-login">Entrar para votar</button>'):
    '<p class="muted">'+(chosen?(sent||doc.viewStatus!=='open'?'Seu voto nesta categoria':'Jogo selecionado. Envie a votação no fim da página.'):sent?'Votação enviada':'Votação fechada')+'</p>';
  show(nominee.name,'<article class="game-review">'+imageArea+
    '<div class="game-review-copy"><p class="eyebrow">'+esc(group.name)+'</p>'+
    stats+'<p>'+esc(nominee.description||'Resumo ainda não cadastrado.')+'</p>'+source+action+'</div></article>');
  renderGallery();
  pendingVote=selection;
  dialog.querySelector('.dialog-top button').focus({preventScroll:true});
  return true;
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
      const remove=user.canDelete?button('delete-user','Excluir',
        'aria-label="Excluir '+esc(user.username)+'" data-username="'+esc(user.username)+'"','danger'):'';
      const votes=page.canManageIndividualVotes?button('user-votes','Ver votos',
        'data-username="'+esc(user.username)+'" aria-label="Ver votos de '+esc(user.username)+'"'):'';
      return '<li><div><strong>'+esc(user.username)+'</strong><span class="user-role muted" tabindex="-1">'+label+
        '</span></div><div class="user-actions">'+votes+promote+remove+'</div></li>';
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
async function removeUser(target){
  const username=target.dataset.username;
  if(!confirm('Excluir a conta '+username+' e todos os votos dela?')) return;
  target.disabled=true;
  try{
    await request('admin/delete-user',{username});
    const list=$('registered-users');
    if(list){
      await loadRegisteredUsers($('user-search-form').elements.q.value);
      feedback('Conta '+username+' excluída.');
    }else notice('Conta '+username+' excluída.');
  }catch(error){
    feedback(error.message);
    target.disabled=false;
  }
}
async function userVotes(username){
  const entries=await request('admin/user-votes?'+new URLSearchParams({username}));
  show('Votos de '+username,
    '<div class="profile-actions">'+button('registered-users','Voltar aos usuários')+'</div>'+
    (entries.votes.length?'<ul class="registered-users">'+entries.votes.map(vote=>{
      const attrs='data-username="'+esc(username)+'" data-year="'+vote.year+'" data-category="'+esc(vote.category)+'" data-game="'+esc(vote.game)+'"';
      return '<li><div><strong>'+esc(vote.gameName)+'</strong><span class="user-role muted">'+vote.year+' · '+esc(vote.categoryName)+
        '</span></div>'+button('delete-vote','Remover voto',attrs,'danger')+'</li>';
    }).join('')+'</ul>':'<p class="muted">Nenhum voto registrado.</p>'));
}
async function removeVote(target){
  const {username,year,category,game}=target.dataset;
  const name=target.closest('li').querySelector('strong').textContent;
  if(!confirm('Remover o voto de '+username+' em '+name+'?')) return;
  target.disabled=true;
  try{
    await request('admin/delete-vote',{username,year:Number(year),category,game});
    await refresh();
    await userVotes(username);
    feedback('Voto removido.');
  }finally{target.disabled=false;}
}
function gameNameKey(name){
  return name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
}
let reusableGames=[];
function reuseGame(categoryIndex){
  const category=draft.categories[categoryIndex];
  const excluded=new Set(category.games.map(game=>gameNameKey(game.name)));
  const catalog=new Map();
  for(const item of [...draft.categories,...data.editions.flatMap(edition=>edition.categories)]){
    for(const game of item.games){
      const key=gameNameKey(game.name);
      if(key&&!excluded.has(key)&&!catalog.has(key)) catalog.set(key,game);
    }
  }
  reusableGames=[...catalog.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const opts=reusableGames.map((game,i)=>'<option value="'+i+'">'+esc(game.name)+'</option>').join('');
  show('Copiar jogo existente','<form class="fields" id="reuse-game-form" data-category="'+categoryIndex+'">'+
    '<label>Jogo para copiar<select name="game" required><option value="">Selecione um jogo</option>'+opts+'</select></label>'+
    '<div class="form-actions"><button type="submit" class="primary"'+(opts?'':' disabled')+'>Copiar jogo</button>'+
    button('back-from-reuse','Voltar ao rascunho')+'</div></form>');
}
async function findGamePhotos(gamePath,trigger){
  const game=getField(gamePath);
  const name=game.name.trim();
  if(name.length<3){feedback('Digite o nome do jogo antes de buscar as fotos.');return;}
  const originalDraft=draft;
  const originalImage=game.image;
  const container=trigger.closest('.admin-game');
  const status=container?.querySelector('.game-photo-status');
  const lookup=container?.querySelector('[data-action="ludo-photos"]');
  if(!lookup||lookup.disabled) return;
  lookup.disabled=true;
  if(status) status.textContent='Buscando na Ludopedia…';
  try{
    const found=await request('admin/import-game',{name});
    if(draft!==originalDraft||game.name.trim()!==name||game.image!==originalImage||!container.isConnected) return;
    Object.assign(game,found);
    dirty=true;
    const preview=container.querySelector('.photo-preview');
    preview.src=game.image;
    preview.hidden=false;
    if(status) status.textContent=game.gallery?.photos.length?game.gallery.photos.length+' fotos extras adicionadas.':'Capa adicionada.';
    feedback('Salve a edição para aplicar as imagens.');
  }catch(error){if(status)status.textContent=error.message;}
  finally{lookup.disabled=false;}
}
function musicAdmin(){
  const remove=data.music?button('remove-music','Remover música','','danger'):'';
  show('Música de fundo',
    '<form id="music-form" class="fields"><p class="muted">'+(data.music?'Há uma faixa ativa.':'Nenhuma faixa ativa.')+'</p>'+
    '<label>Arquivo de áudio<input type="file" name="track" accept=".mp3,.m4a,.ogg,audio/mpeg,audio/mp4,audio/ogg" required></label>'+
    '<p class="muted">Envie um MP3, M4A ou OGG de até 10 MB que você tenha autorização para usar no site.</p>'+
    '<div class="form-actions"><button type="submit" class="primary">'+(data.music?'Trocar música':'Publicar música')+'</button>'+remove+
    button('admin','Voltar ao painel','data-year="'+draft.year+'"')+'</div></form>');
}
function admin(year=data.editions[0].year){
  const {viewStatus,...source}=data.editions.find(e=>e.year===year)||{year,title:'EPA '+year,intro:'',status:'closed',categories:[],revision:0};
  draft=structuredClone(source);
  dirty=false;
  adminRender(null,false);
}
function adminRender(focusPath,preserve=true){
  const scroll=dialog.scrollTop;
  const expanded=new Set(preserve?[...dialog.querySelectorAll('details[data-sort-key][open]')].map(item=>item.dataset.sortKey):[]);
  const openFor=key=>expanded.has(key)?' open':'';
  const options=data.editions.map(e=>'<option value="'+e.year+'" '+(e.year===draft.year?'selected':'')+'>'+esc(e.title)+'</option>').join('');
  const title='<div class="profile-actions"><label>Editar edição<select id="admin-year">'+options+(data.editions.some(e=>e.year===draft.year)?'':'<option selected>'+draft.year+'</option>')+'</select></label>'+button('new-year','Nova edição')+
    (data.canManageUsers?button('registered-users','Usuários cadastrados'):'')+
    button('music-admin','Música de fundo')+button('profile','Minha conta')+'</div>';
  const groups=draft.categories.map((c,i)=>{
    const path='categories.'+i;
    const categoryKey=c.id;
    const games=c.games.map((g,j)=>{
      const gp=path+'.games.'+j;
      const gameKey=c.id+'/'+g.id;
      return '<details class="admin-game admin-sort-item" data-sort-key="'+esc(gameKey)+'" data-position="'+j+'"'+openFor(gameKey)+'>'+
        '<summary draggable="true" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"><span>'+esc(g.name||'Novo jogo')+'</span></summary>'+
        '<div class="fields admin-item-body">'+field('Nome do jogo',gp+'.name',g.name,130,true)+field('Resumo do jogo',gp+'.description',g.description,400)+
        '<label>Foto do jogo<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" data-photo="'+gp+'"></label>'+
        '<span class="muted game-photo-status" role="status">'+(g.image?'Capa cadastrada'+(g.gallery?.photos.length?' · '+g.gallery.photos.length+' fotos extras':''):'')+'</span>'+
        '<img class="photo-preview" loading="lazy" '+(g.image?'src="'+esc(g.image)+'"':'hidden')+' alt="Capa cadastrada">'+
        button('ludo-photos','Buscar fotos na Ludopedia','data-path="'+gp+'"')+
        '<details class="historical-fields"><summary>Classificação histórica</summary>'+
        '<label>Percentual publicado<input type="number" min="0" max="100" step="0.01" data-field="'+gp+
        '.historicalPercent" value="'+esc(g.historicalPercent)+'"></label>'+
        '<label>Votos publicados<input type="number" min="0" step="1" data-field="'+gp+
        '.historicalVotes" value="'+esc(g.historicalVotes)+'"></label>'+
        '<label class="check-field"><input type="checkbox" data-field="'+gp+'.historicalWinner"'+
        (g.historicalWinner?' checked':'')+'>Vencedor oficial</label></details>'+
        '<div class="form-actions">'+(g.image?button('remove-photo','Remover foto','data-path="'+gp+'"'):'')+
        button('remove-game','Remover jogo','data-c="'+i+'" data-g="'+j+'"','danger')+'</div></div></details>';
    }).join('');
    return '<details class="admin-category admin-sort-item" data-sort-key="'+esc(categoryKey)+'" data-position="'+i+'"'+openFor(categoryKey)+'>'+
      '<summary draggable="true" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"><span>'+esc(c.name||'Nova categoria')+'</span><small>'+c.games.length+' jogos</small></summary><div class="fields admin-item-body">'+
      field('Nome da categoria',path+'.name',c.name,100,true)+field('Descrição',path+'.description',c.description,400)+
      field('Resultado histórico (edições sem votos no site)',path+'.historicalResult',c.historicalResult,240)+
      '<div class="admin-sort-list" data-category-index="'+i+'">'+games+'</div>'+
      '<div class="form-actions">'+button('add-game','Adicionar jogo','data-c="'+i+'"')+
      button('reuse-game','Copiar jogo existente','data-c="'+i+'"')+
      button('remove-category','Remover categoria','data-c="'+i+'"','danger')+'</div></div></details>';
  }).join('');
  show('Painel administrativo',title+'<form class="fields" id="edition-form">'+
    '<fieldset class="fields"><legend>Textos da abertura</legend>'+field('Linha acima do título','heroEyebrow',draft.heroEyebrow)+
    field('Título da edição','title',draft.title,100,true)+field('Texto de apresentação','intro',draft.intro,400)+
    field('Texto do botão principal','heroAction',draft.heroAction)+field('Texto do status','heroStatus',draft.heroStatus)+
    '<p class="muted">Com os campos opcionais vazios, o site usa os textos padrão da edição.</p></fieldset>'+
    '<fieldset class="fields"><legend>Votação e resultados</legend><label>Situação da edição<select data-field="status">'+
    Object.entries(adminLabels).map(([v,label])=>'<option value="'+v+'" '+(draft.status===v?'selected':'')+'>'+label+'</option>').join('')+
    '</select></label><fieldset class="fields" id="voting-schedule" '+(draft.status==='scheduled'?'':'hidden disabled')+'>'+
    '<legend>Período de votação (UTC−03)</legend>'+
    '<label>Abre em<input type="datetime-local" data-field="opensAt" value="'+dateInput(draft.opensAt)+'" required></label>'+
    '<label>Encerra em<input type="datetime-local" data-field="closesAt" value="'+dateInput(draft.closesAt)+'" required></label>'+
    '</fieldset>'+
    '<label>Liberar resultados em (UTC−03)<input type="datetime-local" data-field="releaseAt" value="'+dateInput(draft.releaseAt)+'"></label>'+
    '<p class="muted">Defina a data para mostrar a contagem regressiva. Ao zerar, a votação fecha e os vencedores são publicados. Para fechar a votação e aguardar o timer, escolha Fechar votação.</p>'+
    (draft.revision>0?'<div class="form-actions">'+button('reset-votes','Apagar votos desta edição','','danger')+'</div>':'')+
    '</fieldset>'+
    '<p class="muted">Arraste os nomes para reordenar. Pelo teclado, use Alt e as teclas para cima ou para baixo.</p>'+
    '<div class="admin-sort-list">'+groups+'</div>'+button('add-category','Adicionar categoria')+
    '<div class="admin-save"><button class="primary" type="submit">Salvar edição</button></div></form>');
  dialog.scrollTop=scroll;
  if(focusPath){
    const field=dialog.querySelector('[data-field="'+focusPath+'"]');
    for(let parent=field?.parentElement;parent&&parent!==dialog;parent=parent.parentElement){
      if(parent instanceof HTMLDetailsElement) parent.open=true;
    }
    field?.focus();
  }
}
function sortEntry(target){
  return target.closest('summary[draggable]')?.parentElement;
}
function moveEntry(item,destination){
  const list=item.parentElement;
  const group=list.dataset.categoryIndex;
  const entries=group===undefined?draft.categories:draft.categories[Number(group)].games;
  const from=Number(item.dataset.position);
  if(destination===from||destination<0||destination>=entries.length) return;
  const [entry]=entries.splice(from,1);
  entries.splice(destination,0,entry);
  dirty=true;
  const key=item.dataset.sortKey;
  adminRender();
  const moved=dialog.querySelector('[data-sort-key="'+CSS.escape(key)+'"] > summary');
  moved?.focus({preventScroll:true});
  feedback(entry.name+' · posição '+(destination+1)+' de '+entries.length+'. Salve a edição para aplicar.');
}
function clearDropMarker(){
  dialog.querySelector('.drop-before,.drop-after')?.classList.remove('drop-before','drop-after');
}
function dropPosition(item,event){
  const bounds=item.querySelector('summary').getBoundingClientRect();
  return event.clientY>=bounds.top+bounds.height/2;
}
dialog.addEventListener('dragstart',event=>{
  const item=sortEntry(event.target);
  if(!item||uploading||saving) return;
  dragged=item;
  item.classList.add('dragging');
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData('text/plain',item.querySelector('summary span').textContent);
});
dialog.addEventListener('dragover',event=>{
  const item=sortEntry(event.target);
  clearDropMarker();
  if(!dragged||!item||item===dragged||item.parentElement!==dragged.parentElement) return;
  event.preventDefault();
  event.dataTransfer.dropEffect='move';
  item.classList.add(dropPosition(item,event)?'drop-after':'drop-before');
});
dialog.addEventListener('drop',event=>{
  const item=sortEntry(event.target);
  clearDropMarker();
  if(!dragged||!item||item===dragged||item.parentElement!==dragged.parentElement) return;
  event.preventDefault();
  const from=Number(dragged.dataset.position);
  const to=Number(item.dataset.position);
  dragged.classList.remove('dragging');
  moveEntry(dragged,to+Number(dropPosition(item,event))-Number(from<to));
  dragged=null;
});
dialog.addEventListener('dragend',()=>{
  dragged?.classList.remove('dragging');
  dragged=null;
  clearDropMarker();
});
dialog.addEventListener('keydown',event=>{
  const item=sortEntry(event.target);
  if(!item||!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key)||uploading||saving) return;
  event.preventDefault();
  moveEntry(item,Number(item.dataset.position)+(event.key==='ArrowUp'?-1:1));
});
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
  if(target&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
    event.preventDefault();
    choose(Number(target.dataset.year),true);
  }
});
window.addEventListener('popstate',()=>{
  if(data){
    selectedYear=yearFromUrl();
    if(edition()) render();
    else refresh().catch(error=>notice(error.message));
  }
});
$('categories').addEventListener('click',event=>{
  const target=event.target.closest('[data-game]');
  if(!target || voting) return;
  const {category,game}=target.dataset;
  reviewGame({year:selectedYear,category,game});
});
$('ballot-finish').addEventListener('click',async event=>{
  const target=event.target.closest('#send-ballot');
  if(!target||target.disabled||voting) return;
  const doc=edition();
  if(!data.user||sentBallot(doc.year)||doc.viewStatus!=='open') return;
  const map=choicesFor(doc);
  const choices=doc.categories.map(item=>({category:item.id,game:map.get(item.id)}));
  if(choices.some(item=>!item.game)||!confirm('Enviar todas as escolhas? Após o envio, a votação não pode ser alterada.')) return;
  const key=ballotKey(doc.year);
  voting=true;
  target.disabled=true;
  try{
    await request('submit-ballot',{year:doc.year,choices});
    ballotDrafts.delete(key);
    storeLocal(key,null);
    notice('Votação enviada.');
    await refresh().catch(()=>notice('Votação enviada. Atualize a página para consultar suas escolhas.'));
  }catch(error){
    if(error.status===409) await refresh().catch(()=>{});
    notice(error.message);
  }finally{voting=false;target.disabled=false;}
});
function mayLeaveDraft(){
  if(uploading||saving||voting){feedback('Aguarde a operação terminar.');return false;}
  return !dirty || confirm('Sair sem salvar as alterações desta edição?');
}
dialog.addEventListener('cancel',event=>{if(!mayLeaveDraft())event.preventDefault();});
dialog.addEventListener('close',()=>{dirty=false;pendingVote=null;gallery=null;});
dialog.addEventListener('input',event=>{
  if(event.target.dataset.field){
    const target=event.target;
    const path=target.dataset.field;
    let value=target.value;
    if(target.type==='datetime-local') value=value?Date.parse(value+'-03:00'):null;
    if(target.type==='number') value=value===''?null:Number(value);
    if(target.type==='checkbox') value=target.checked;
    setField(path,value);
    if(path.endsWith('.name')){
      const label=target.closest('.admin-sort-item')?.querySelector('summary span');
      if(label) label.textContent=value||'Sem nome';
    }
    if(path.endsWith('.description')&&path.includes('.games.')){
      const game=getField(path.slice(0,-'.description'.length));
      if(game.source) draft.categories.forEach((category,i)=>category.games.forEach((other,j)=>{
        if(other===game||other.source!==game.source) return;
        other.description=value;
        const input=dialog.querySelector('[data-field="categories.'+i+'.games.'+j+'.description"]');
        if(input) input.value=value;
      }));
    }
    if(path==='status'){
      const schedule=$('voting-schedule');
      schedule.hidden=schedule.disabled=value!=='scheduled';
      if(value==='open'&&draft.releaseAt&&draft.releaseAt<=data.serverTime){
        draft.releaseAt=null;
        dialog.querySelector('[data-field="releaseAt"]').value='';
      }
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
  const gameName=target.dataset.field?.match(/^(categories\.\d+\.games\.\d+)\.name$/)?.[1];
  if(gameName&&target.value.trim().length>=3&&!getField(gameName).image){
    await findGamePhotos(gameName,target);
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
    if(action==='vote-login'){account();return;}
    if(action==='logout'){await request('logout',{});await refresh();dialog.close();return;}
    if(action==='admin'){admin(target.dataset.year?Number(target.dataset.year):undefined);return;}
    if(action==='registered-users'){
      if(mayLeaveDraft()){dirty=false;await showRegisteredUsers();}
      return;
    }
    if(action==='more-users'){await loadRegisteredUsers(target.dataset.search,target.dataset.after);return;}
    if(action==='promote-user'){await promoteUser(target);return;}
    if(action==='delete-user'){await removeUser(target);return;}
    if(action==='user-votes'){await userVotes(target.dataset.username);return;}
    if(action==='delete-vote'){await removeVote(target);return;}
    if(action==='ludo-photos'){await findGamePhotos(path,target);return;}
    if(action==='reuse-game'){
      if(draft.categories[c].games.length>=50) throw new Error('Limite de 50 jogos por categoria.');
      reuseGame(Number(c));
      return;
    }
    if(action==='back-from-reuse'){adminRender();return;}
    if(action==='music-admin'){
      if(mayLeaveDraft()){dirty=false;musicAdmin();}
      return;
    }
    if(action==='remove-music'){
      target.disabled=true;
      try{
        await request('admin/remove-music',{});
        data.music=null;
        updateMusic();
        musicAdmin();
        feedback('Música removida.');
      }finally{target.disabled=false;}
      return;
    }
    if(action==='reset-votes'){
      const {year,revision}=draft;
      const extra=dirty?' As alterações pendentes deste formulário também serão descartadas.':'';
      if(!confirm('Apagar todos os votos registrados no EPA '+year+' e fechar a votação?'+extra)) return;
      saving=true;
      target.disabled=true;
      try{
        const result=await request('admin/reset-votes',{year,revision});
        await refresh();
        admin(year);
        feedback(voteCount(result.deleted)+(result.deleted===1?' removido.':' removidos.')+' A votação está fechada.');
      }finally{saving=false;target.disabled=false;}
      return;
    }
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
dialog.addEventListener('invalid',event=>{
  for(let parent=event.target.parentElement;parent&&parent!==dialog;parent=parent.parentElement){
    if(parent instanceof HTMLDetailsElement) parent.open=true;
  }
},true);
dialog.addEventListener('submit',async event=>{
  const form=event.target;
  if(!form.id){
    if(!mayLeaveDraft())event.preventDefault();
    return;
  }
  event.preventDefault();
  if(uploading||saving||voting)return;
  const submit=event.submitter;
  if(submit)submit.disabled=true;
  const values=Object.fromEntries(new FormData(form));
  feedback('');
  try{
    if(form.id==='music-form'){
      if(!(values.track instanceof File)||!values.track.size) throw new Error('Selecione uma faixa de áudio.');
      if(values.track.size>10*1024*1024) throw new Error('Escolha um arquivo de até 10 MB.');
      uploading=true;
      form.inert=true;
      try{
        const result=await request('admin/music',values.track);
        data.music=result.url;
        updateMusic();
        musicAdmin();
        feedback('Música de fundo publicada.');
      }finally{uploading=false;}
      return;
    }
    if(form.id==='vote-form'){
      const selection=pendingVote;
      if(!selection||!data.user) return;
      selectGame(selection);
      dialog.close();
      render();
      document.querySelector('[data-choice="'+selection.category+'"]')?.focus({preventScroll:true});
      notice('Escolha salva no rascunho.');
      return;
    }
    if(form.id==='reuse-game-form'){
      const game=reusableGames[Number(values.game)];
      const i=Number(form.dataset.category);
      if(!game||!draft.categories[i]||values.game==='') return;
      const {name,description,image,source}=game;
      const media=game.gallery??data.media2026?.[source?.split('/').at(-1)];
      const gallery=media?structuredClone(media):undefined;
      const games=draft.categories[i].games;
      games.push({id:crypto.randomUUID(),name,description,image,source,gallery});
      dirty=true;
      adminRender('categories.'+i+'.games.'+(games.length-1)+'.name');
      feedback('Jogo copiado. Salve a edição para aplicar.');
      return;
    }
    if(form.id==='user-search-form'){
      await loadRegisteredUsers(values.q);
      return;
    }
    if(form.id==='auth-form'){
      await request(mode,values);
      await refresh();
      if(!pendingVote||!reviewGame(pendingVote)) account();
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
