const hour = 3600000;
const photoTypes = {jpg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif'};
const photoExtensions = Object.fromEntries(Object.entries(photoTypes).map(([ext,mime])=>[mime,ext]));
const audioTypes = {mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg'};
const maxAudioSize = 10*1024*1024;
const publicOrigin = 'https://epa.jeonatacarlos300.workers.dev';
const googleFile = 'google4d4f405d2969e791.html';
const statusLabels = {closed:'Votação fechada',open:'Votação aberta',awaiting:'Resultados em contagem regressiva',published:'Resultados publicados'};
const archiveCoverSource = 'https://base44.app/api/apps/6952b47b32da99884b5d9012/files/public/6952b47b32da99884b5d9012/';
const defaults = [
  {year:2026, title:'EPA 2026', intro:'Conheça os jogos indicados ao prêmio deste ano.', status:'closed', ballotVersion:ballot2026.version, categories:ballot2026.categories},
  epa2025,
  epa2024
];
const archiveEditions = new Map([epa2024,epa2025].map(edition=>[edition.year,edition]));
const presetGames = defaults.flatMap(edition=>edition.categories.flatMap(category=>category.games));
const presetCovers = new Set(presetGames.map(game=>game.image));
const knownGameSources = new Set(presetGames.map(game=>game.source).filter(Boolean));
const ludopediaCoverSource = 'https://storage.googleapis.com/ludopedia-capas/';
const ludopediaGallerySource = 'https://storage.googleapis.com/ludopedia-imagens-jogo/';
const json = (data, status=200, headers={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const fail = (message,status=400) => json({error:message},status);
const token = () => bytesHex(crypto.getRandomValues(new Uint8Array(32)));
const bytesHex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const encoder = new TextEncoder();
const digest = async value => bytesHex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
async function passwordHash(password,salt){
  const key = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256);
  return bytesHex(new Uint8Array(bits));
}
const equal = (a,b) => a.length === b.length && !Array.from(a).reduce((diff,c,i)=>diff | (c.charCodeAt(0)^b.charCodeAt(i)),0);
const validId = value => typeof value==='string' && /^[a-z0-9-]{1,64}$/.test(value);
const validUsername = value => typeof value==='string' && /^[a-z0-9_.-]{3,32}$/.test(value);
const string = (value,max,required=false) => typeof value==='string' && value.length<=max && (!required||value.trim().length>0);
const validPercent = value => Number.isFinite(value) && value>=0 && value<=100;
const validVoteCount = value => Number.isSafeInteger(value) && value>=0;
const validLudoCover = value => /^https:\/\/storage\.googleapis\.com\/ludopedia-capas\/\d{1,12}(?:_[mt])?\.jpg$/.test(value);
const validLudoPhoto = value => /^https:\/\/storage\.googleapis\.com\/ludopedia-imagens-jogo\/[a-z0-9]+_\d+\.(?:jpe?g|png|webp)$/i.test(value);
const validLudoSource = value => /^https:\/\/ludopedia\.com\.br\/jogo\/[a-z0-9-]{1,180}$/.test(value);
const validGallery = value => value&&Array.isArray(value.photos)&&value.photos.length<=12&&
  value.photos.every(photo=>string(photo,300)&&(validLudoPhoto(photo)||/^https:\/\/cf\.geekdo-images\.com\/[A-Za-z0-9_=/():.-]+$/.test(photo)))&&
  (value.players==null||string(value.players,45))&&(value.minutes==null||(Number.isInteger(value.minutes)&&value.minutes>0))&&
  (value.photoSource==null||/^https:\/\/boardgamegeek\.com\/boardgame\/\d{1,12}$/.test(value.photoSource))&&
  (value.durationRange==null||(Array.isArray(value.durationRange)&&value.durationRange.length===2&&
    value.durationRange.every(min=>Number.isInteger(min)&&min>0)&&value.durationRange[0]<=value.durationRange[1]));
const validImage = value => string(value,300) && (!value ||
  presetCovers.has(value) || validLudoCover(value) ||
  /^\/fotos\/[a-f0-9]{64}\.(png|jpg|webp|avif)$/.test(value) ||
  (value.startsWith(archiveCoverSource) && /^[a-zA-Z0-9_-]+\.png$/.test(value.slice(archiveCoverSource.length))));
const timestamp = value => Number.isSafeInteger(value) && value>0 && value<=8640000000000000;
const editionStatusSql = "json_extract(e.document,'$.status')";
const opensAtSql = "json_extract(e.document,'$.opensAt')";
const closesAtSql = "json_extract(e.document,'$.closesAt')";
const releaseAtSql = "json_extract(e.document,'$.releaseAt')";
function publicStatus(edition,now){
  if(edition.releaseAt&&now>=edition.releaseAt) return 'published';
  if(edition.status==='scheduled'){
    if(now<edition.opensAt) return 'closed';
    if(now<edition.closesAt) return 'open';
    return edition.releaseAt?'awaiting':'published';
  }
  return edition.releaseAt&&edition.status!=='open'?'awaiting':edition.status;
}
function validEdition(doc){
  return doc && Number.isInteger(doc.year) && doc.year>=2000 && doc.year<=2200 &&
    string(doc.title,100,true) && string(doc.intro,400) && ['closed','open','scheduled','published'].includes(doc.status) &&
    ['heroEyebrow','heroAction','heroStatus'].every(key=>doc[key]===undefined||string(doc[key],100)) &&
    (doc.releaseAt==null||(timestamp(doc.releaseAt)&&(doc.status!=='scheduled'||doc.releaseAt>=doc.closesAt))) &&
    (doc.status!=='scheduled' || (timestamp(doc.opensAt) && timestamp(doc.closesAt) && doc.opensAt<doc.closesAt)) &&
    Array.isArray(doc.categories) && doc.categories.length<=50 &&
    new Set(doc.categories.map(c=>c?.id)).size===doc.categories.length &&
    doc.categories.every(c=>c && validId(c.id) && string(c.name,100,true) && string(c.description,400) &&
      string(c.historicalResult,240) && Array.isArray(c.games) && c.games.length<=50 &&
      new Set(c.games.map(g=>g?.id)).size===c.games.length && c.games.every(g=>g && validId(g.id) &&
        string(g.name,130,true) && string(g.description,400) && validImage(g.image) &&
        (g.source===undefined||knownGameSources.has(g.source)||validLudoSource(g.source)) &&
        (g.gallery===undefined||validGallery(g.gallery)) &&
        (g.historicalVotes==null||validVoteCount(g.historicalVotes)) &&
        (g.historicalPercent==null||validPercent(g.historicalPercent)) &&
        (g.historicalWinner===undefined||typeof g.historicalWinner==='boolean')));
}
const normalize = doc => ({...doc,categories:doc.categories.map(c=>({...c,historicalResult:c.historicalResult??''}))});
const comparableName = name => name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const slugName = name => name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const sameGame = (left,right) => left.id===right.id || comparableName(left.name)===comparableName(right.name);
function withArchive(doc){
  const archive=archiveEditions.get(doc.year);
  if(!archive||doc.historyVersion===archive.historyVersion) return doc;
  if(!doc.categories.length&&doc.status==='closed') return {...doc,...archive};
  const archiveGames=archive.categories.flatMap(category=>category.games);
  const categories=doc.categories.map(category=>({
    ...category,
    games:category.games.map(game=>{
      const entry=archiveGames.find(item=>sameGame(item,game));
      if(!entry||(!game.image?.startsWith(archiveCoverSource)&&game.image)) return game;
      return {...game,image:entry.image,...(entry.source?{source:entry.source}:{})};
    })
  }));
  if(doc.year===2024) categories.push(...archive.categories.filter(item=>
    !categories.some(category=>category.id===item.id||comparableName(category.name)===comparableName(item.name))));
  return {...doc,categories,historyVersion:archive.historyVersion};
}
function mergeBallot(doc){
  const importedIds=new Set(ballot2026.categories.map(category=>category.id));
  const categories=ballot2026.categories.map(category=>{
    const previous=doc.categories.find(item=>item.id===category.id) ??
      doc.categories.find(item=>!importedIds.has(item.id) && comparableName(item.name)===comparableName(category.name));
    if(!previous) return category;
    importedIds.add(previous.id);
    const additions=category.games.filter(game=>!previous.games.some(item=>sameGame(item,game)));
    const games=previous.games.map(item=>{
      const preset=category.games.find(game=>sameGame(item,game));
      if(!preset) return item;
      return {...preset,...item,description:item.description||preset.description,image:item.image||preset.image};
    });
    return {...previous,name:doc.ballotVersion?previous.name:category.name,description:previous.description||category.description,games:[...games,...additions]};
  });
  const complete=[...categories,...doc.categories.filter(category=>!importedIds.has(category.id))];
  if(!doc.ballotVersion) return {...doc,ballotVersion:ballot2026.version,categories:complete};
  const previousIds=new Set(doc.categories.map(category=>category.id));
  const updated=new Map(complete.map(category=>[category.id,category]));
  return {...doc,ballotVersion:ballot2026.version,categories:[
    ...doc.categories.map(category=>updated.get(category.id)??category),
    ...complete.filter(category=>!previousIds.has(category.id))
  ]};
}
async function installBallot(q){
  const row=await q("SELECT revision,document FROM editions WHERE year=2026 AND coalesce(json_extract(document,'$.ballotVersion'),0)<?",ballot2026.version).first();
  if(!row) return;
  const doc=JSON.stringify(mergeBallot(normalize(JSON.parse(row.document))));
  await q(`UPDATE editions SET revision=revision+1, document=? WHERE year=2026 AND revision=?`,doc,row.revision).run();
}
function countResults(edition,totals){
  return edition.categories.map(category=>{
    const ranking=category.games.map(({id,name,image})=>({
      id,name,image,votes:totals.get(edition.year+'/'+category.id+'/'+id)??0
    })).filter(game=>game.votes>0).sort((a,b)=>b.votes-a.votes || a.name.localeCompare(b.name,'pt-BR'));
    const highest=ranking[0]?.votes??0;
    const archive=highest?[]:category.games.filter(game=>validPercent(game.historicalPercent))
      .map(({id,name,image,historicalPercent,historicalWinner,historicalVotes})=>({
        id,name,image,percent:historicalPercent,winner:historicalWinner===true,votes:historicalVotes
      })).sort((a,b)=>Number(b.winner)-Number(a.winner)||b.percent-a.percent);
    const counted=archive.length>0&&archive.every(game=>validVoteCount(game.votes));
    return {
      category:category.id,
      winners:archive.length?archive.filter(game=>game.winner):ranking.filter(game=>game.votes===highest),
      totalVotes:(counted?archive:ranking).reduce((sum,game)=>sum+game.votes,0),
      counted,
      ranking:archive.length?archive:ranking,
      historical:archive.length>0,
      historicalResult:highest?'':category.historicalResult
    };
  });
}
const cookie = (value,age) => 'epa_session='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const escapeHtml = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const landingUrl = year => publicOrigin+'/'+year;
const showNominees = (doc,status) => status==='open'||(doc.year===2026&&['closed','awaiting'].includes(status));
async function loadEdition(q,year){
  const saved=await q('SELECT revision,document FROM editions WHERE year=?',year).first();
  if(!saved) return defaults.find(doc=>doc.year===year)??null;
  const doc=withArchive(normalize(JSON.parse(saved.document)));
  return year===2026&&doc.ballotVersion!==ballot2026.version?mergeBallot(doc):doc;
}
async function landing(q,year){
  const doc=await loadEdition(q,year);
  if(!doc) return fail('Edição não encontrada.',404);
  const now=Date.now();
  const status=publicStatus(doc,now);
  const published=status==='published';
  const nominees=showNominees(doc,status);
  const title=doc.title+' | Jogos de Tabuleiro';
  const intro=doc.intro||'Confira a edição '+year+' da premiação de jogos de tabuleiro do EPA.';
  const canonical=landingUrl(year);
  const section=published?'Resultados':nominees?'Jogos indicados':'Votação';
  const tallies=published?(await q('SELECT category,game,count(*) AS total FROM votes WHERE year=? GROUP BY category,game',year).all()).results:[];
  const results=new Map(published?countResults(doc,new Map(tallies.map(v=>[year+'/'+v.category+'/'+v.game,v.total])))
    .map(result=>[result.category,result]):[]);
  const content=published||nominees?doc.categories.map(category=>{
    const result=results.get(category.id);
    const names=published?result?.winners.map(game=>game.name):category.games.map(game=>game.name);
    const pictures=published?result?.winners.filter(game=>game.image).map(game=>
      '<img class="server-cover" src="'+escapeHtml(game.image)+'" alt="" loading="lazy">').join(''):'';
    return '<section class="category"><h3>'+escapeHtml(category.name)+'</h3>'+
      (category.description?'<p>'+escapeHtml(category.description)+'</p>':'')+(pictures||'')+
      (names?.length?'<p>'+escapeHtml(names.join(' · '))+'</p>':'')+'</section>';
  }).join(''):'';
  const archive=defaults.filter(other=>other.year!==year).map(other=>
    '<a class="archive-card" href="/'+other.year+'"><strong>'+escapeHtml(other.title)+'</strong></a>').join('');
  const heading=doc.title==='EPA '+year?'EPA <em>'+year+'</em>':escapeHtml(doc.title);
  const body=page
    .replace(/<title>[^<]*<\/title>/,()=>'<title>'+escapeHtml(title)+'</title>')
    .replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+escapeHtml(intro)+'">\n'+
      '<link rel="canonical" href="'+canonical+'">\n<meta property="og:title" content="'+escapeHtml(title)+'">\n'+
      '<meta property="og:description" content="'+escapeHtml(intro)+'">\n<meta property="og:url" content="'+canonical+'">')
    .replace(/id="(brand-year|current-year)">2026/g,(_,id)=>'id="'+id+'">'+year)
    .replace(/id="hero-eyebrow">[^<]*</,()=> 'id="hero-eyebrow">'+escapeHtml(doc.heroEyebrow||'Prêmio de jogos de tabuleiro')+'<')
    .replace(/<h1 id="title">.*?<\/h1>/,()=>'<h1 id="title">'+heading+'</h1>')
    .replace(/id="intro">[^<]*</,()=> 'id="intro">'+escapeHtml(intro)+'<')
    .replace(/id="edition-action">[^<]*</,()=> 'id="edition-action">'+escapeHtml(doc.heroAction||(published?'Ver resultados':nominees?'Ver indicados':'Ver edição'))+'<')
    .replace(/id="status">[^<]*</,()=> 'id="status">'+escapeHtml(doc.heroStatus||statusLabels[status])+'<')
    .replace(/id="category-title">[^<]*</,()=> 'id="category-title">'+section+'<')
    .replace(/<div id="categories" aria-busy="true">.*?<\/div>/,()=>'<div id="categories">'+(content||'<p class="empty">'+statusLabels[status]+'.</p>')+'</div>')
    .replace('<div class="archive-grid" id="archives"></div>',()=>'<div class="archive-grid" id="archives">'+archive+'</div>');
  return new Response(body,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache',
    'Content-Security-Policy':`default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' ${ludopediaCoverSource} ${ludopediaGallerySource} ${archiveCoverSource} https://cf.geekdo-images.com; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'`,
    'X-Content-Type-Options':'nosniff'}});
}
function audioExtension(buffer){
  const bytes=new Uint8Array(buffer,0,Math.min(buffer.byteLength,12));
  const header=new TextDecoder().decode(bytes);
  if(header.startsWith('ID3')||(bytes[0]===255&&(bytes[1]&224)===224)) return 'mp3';
  if(header.startsWith('OggS')) return 'ogg';
  if(new TextDecoder().decode(bytes.subarray(4,8))==='ftyp') return 'm4a';
  return null;
}
const musicSetting = q => q("SELECT value FROM settings WHERE key='background-music'").first();
const writeMusic = (q,key) => q("INSERT INTO settings(key,value) VALUES('background-music',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",key).run();
const submissionPrefix = year => 'submission:'+year+':';
async function fetchLudoPage(url){
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(5000),headers:{Accept:'text/html'}});
  if(!response.ok||!response.headers.get('Content-Type')?.includes('text/html')) return '';
  return (await response.text()).slice(0,1200000);
}
async function importLudopedia(name){
  const known=presetGames.find(game=>validLudoSource(game.source)&&comparableName(game.name)===comparableName(name));
  if(known){
    const gallery=known.gallery??media2026[known.source.split('/').at(-1)];
    return {image:known.image,source:known.source,gallery:gallery?{players:gallery.players,minutes:gallery.minutes,photos:gallery.photos}:undefined};
  }
  const origin='https://ludopedia.com.br';
  const matches=(html,pattern)=>[...new Set(html.match(pattern)??[])];
  function extract(html,source){
    const title=html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.split('|')[0]?.trim()?.replaceAll('&amp;','&').replaceAll('&#039;',"'");
    if(!title||!comparableName(title).includes(comparableName(name))) return null;
    const image=matches(html,/https:\/\/storage\.googleapis\.com\/ludopedia-capas\/\d+(?:_[mt])?\.jpg/g)[0]?.replace(/_[mt]\.jpg$/,'.jpg');
    if(!image) return null;
    const photos=matches(html,/https:\/\/storage\.googleapis\.com\/ludopedia-imagens-jogo\/[a-z0-9]+_\d+(?:_t)?\.(?:jpe?g|png|webp)/gi)
      .map(url=>url.replace(/_t\./,'.'));
    return {image,source,gallery:{photos:[...new Set(photos)].slice(0,6)}};
  }
  const slug=slugName(name);
  if(!slug) return null;
  const direct=origin+'/jogo/'+slug;
  const first=extract(await fetchLudoPage(direct),direct);
  if(first) return first;
  const search=await fetchLudoPage(origin+'/search_jogo?search='+encodeURIComponent(name));
  const paths=matches(search,/https:\/\/ludopedia\.com\.br\/jogo\/[a-z0-9-]+/g)
    .filter(path=>path!==direct&&validLudoSource(path)&&comparableName(path.split('/').at(-1)).includes(comparableName(name)));
  if(paths.length!==1) return null;
  return extract(await fetchLudoPage(paths[0]),paths[0]);
}
async function serveMusic(req,env,q,key){
  const ext=/^[a-f0-9-]{36}\.(mp3|m4a|ogg)$/.exec(key)?.[1];
  if(!ext||(await musicSetting(q))?.value!==key) return fail('Música não encontrada.',404);
  const stored=env.IMAGES_KV ? await env.IMAGES_KV.get('audio-'+key,'arrayBuffer') : (await env.IMAGES.get('audio-'+key))?.body;
  if(!stored) return fail('Música não encontrada.',404);
  const data=stored instanceof ArrayBuffer?stored:await new Response(stored).arrayBuffer();
  const headers={'Cache-Control':'public,max-age=300','Content-Type':audioTypes[ext],'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'};
  const range=req.headers.get('Range');
  if(!range) return new Response(data,{headers:{...headers,'Content-Length':data.byteLength}});
  const match=/^bytes=(\d*)-(\d*)$/.exec(range);
  const endOfFile=data.byteLength-1;
  const low=match?.[1]?Number(match[1]):Math.max(0,data.byteLength-Number(match?.[2]));
  const high=match?.[1]&&match[2]?Math.min(endOfFile,Number(match[2])):endOfFile;
  if(!match||!Number.isSafeInteger(low)||!Number.isSafeInteger(high)||low>high) return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+data.byteLength}});
  return new Response(data.slice(low,high+1),{status:206,headers:{...headers,'Content-Length':high-low+1,'Content-Range':`bytes ${low}-${high}/${data.byteLength}`}});
}
async function handle(req,env){
  const url=new URL(req.url);
  const path=url.pathname;
  const db=env.DB;
  const q=(sql,...params)=>db.prepare(sql).bind(...params);
  if(path==='/robots.txt'&&req.method==='GET') return new Response('User-agent: *\nDisallow: /api/\nSitemap: '+publicOrigin+'/sitemap.xml\n',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
  if(path==='/sitemap.xml'&&req.method==='GET') return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    defaults.map(doc=>'<url><loc>'+landingUrl(doc.year)+'</loc></url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8'}});
  if(path==='/'+googleFile&&req.method==='GET') return new Response('google-site-verification: '+googleFile,{headers:{'Content-Type':'text/plain; charset=utf-8'}});
  if((path==='/'||/^\/\d{4}\/?$/.test(path))&&req.method==='GET') return landing(q,Number(path.split('/')[1])||Number(url.searchParams.get('edicao'))||2026);
  if(path.startsWith('/trilha/')&&req.method==='GET') return serveMusic(req,env,q,path.slice(8));
  if(path.startsWith('/fotos/') && req.method==='GET'){
    const key=path.slice(7);
    const extension=/^[a-f0-9]{64}\.(png|jpg|webp|avif)$/.exec(key)?.[1];
    if(!extension) return fail('Foto não encontrada.',404);
    const body=env.IMAGES_KV ? await env.IMAGES_KV.get(key,'stream') : (await env.IMAGES.get(key))?.body;
    if(!body) return fail('Foto não encontrada.',404);
    return new Response(body,{headers:{
      'Cache-Control':'public,max-age=31536000,immutable',
      'X-Content-Type-Options':'nosniff',
      'Content-Type':photoTypes[extension]
    }});
  }
  if(!path.startsWith('/api/')) return fail('Página não encontrada.',404);
  if(req.method!=='GET' && req.method!=='POST') return fail('Método inválido.',405);
  if(req.method==='POST' && req.headers.get('Origin')!==url.origin) return fail('Origem inválida.',403);
  const session=req.headers.get('Cookie')?.match(/(?:^|;\s*)epa_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const sessionHash=session ? await digest(session) : '';
  const user=session ? await q('SELECT u.id,u.username,u.is_admin FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?',sessionHash,Date.now()).first() : null;
  const accountManagement=['/api/admin/users','/api/admin/promote','/api/admin/delete-user'].includes(path);
  const claim=user && (path==='/api/state'||accountManagement)
    ? await q("SELECT value FROM settings WHERE key='admin-claimed'").first()
    : null;
  const canManageUsers=Boolean(user?.is_admin);
  if(accountManagement){
    if(!user) return fail('Entre na sua conta para continuar.',401);
    if(!canManageUsers) return fail('Acesso restrito à administração.',403);
  }
  if(path==='/api/admin/users' && req.method==='GET'){
    const search=(url.searchParams.get('q')??'').trim().toLowerCase();
    const after=url.searchParams.get('after')??'';
    if(!/^[a-z0-9_.-]{0,32}$/.test(search)||(after!==''&&!validUsername(after))) return fail('Digite um nome de usuário válido.');
    const pageSize=30;
    const rows=(await q('SELECT id,username,is_admin FROM users WHERE username>? AND instr(username,?)>0 ORDER BY username LIMIT ?',after,search,pageSize+1).all()).results;
    const users=rows.slice(0,pageSize).map(row=>({
      username:row.username,
      admin:!!row.is_admin,
      owner:row.id===claim?.value,
      canDelete:row.id!==user.id&&row.id!==claim?.value
    }));
    return json({users,nextCursor:rows.length>pageSize?users.at(-1).username:null});
  }
  if(path==='/api/admin/user-votes'&&req.method==='GET'){
    if(!user?.is_admin) return fail('Acesso restrito à administração.',403);
    const username=url.searchParams.get('username');
    if(!validUsername(username)) return fail('Informe um nome de usuário válido.');
    const rows=(await q(`SELECT v.year,v.category,v.game,e.document FROM votes v JOIN users u ON u.id=v.user_id
      JOIN editions e ON e.year=v.year WHERE u.username=? ORDER BY v.year DESC,v.category`,username).all()).results;
    return json({votes:rows.map(({document,...vote})=>{
      const category=JSON.parse(document).categories.find(item=>item.id===vote.category);
      return {...vote,categoryName:category?.name??vote.category,gameName:category?.games.find(game=>game.id===vote.game)?.name??vote.game};
    })});
  }
  if(path==='/api/state' && req.method==='GET'){
    await installBallot(q);
    const now=Date.now();
    const rows=(await q('SELECT year, revision, document FROM editions ORDER BY year DESC').all()).results;
    const docs=new Map(defaults.map(doc=>[doc.year,{...normalize(doc),revision:0}]));
    for(const row of rows) docs.set(row.year,{...withArchive(normalize(JSON.parse(row.document))),revision:row.revision});
    const ordered=[...docs.values()].sort((a,b)=>b.year-a.year);
    const tallies=(await q(`SELECT v.year,v.category,v.game,count(*) AS total
      FROM votes v JOIN editions e ON e.year=v.year
      WHERE ${editionStatusSql}='published' OR (${editionStatusSql}='scheduled' AND ${closesAtSql}<=?) OR ${releaseAtSql}<=? OR ?=1
      GROUP BY v.year,v.category,v.game`,now,now,user?.is_admin??0).all()).results
      .filter(v=>user?.is_admin || publicStatus(docs.get(v.year),now)==='published');
    const totals=new Map(tallies.map(v=>[v.year+'/'+v.category+'/'+v.game,v.total]));
    const results=Object.fromEntries(ordered
      .filter(doc=>publicStatus(doc,now)==='published')
      .map(doc=>[doc.year,countResults(doc,totals)]));
    const editions=ordered.map(doc=>{
      const viewStatus=publicStatus(doc,now);
      if(user?.is_admin) return {...doc,viewStatus};
      const nominees=showNominees(doc,viewStatus);
      const categories=!nominees&&viewStatus!=='published'?[]:doc.categories.map(c=>({
        ...c,
        historicalResult:viewStatus==='published'?c.historicalResult:'',
        games:nominees?c.games:[]
      }));
      return {...doc,viewStatus,categories};
    });
    const voteRows=user ? (await q('SELECT year,category,game FROM votes WHERE user_id=? ORDER BY year DESC, category',user.id).all()).results : [];
    const votes=voteRows.map(v=>{
      const category=docs.get(v.year)?.categories.find(c=>c.id===v.category);
      const game=category?.games.find(g=>g.id===v.game);
      return {...v,categoryName:category?.name??v.category,gameName:game?.name??v.game};
    });
    const upcoming=ordered.flatMap(doc=>doc.status==='scheduled'?[doc.opensAt,doc.closesAt,doc.releaseAt]:[doc.releaseAt])
      .filter(value=>value>now);
    const nextTransitionAt=upcoming.length?Math.min(...upcoming):null;
    const track=(await musicSetting(q))?.value;
    const receipts=user?(await q("SELECT key FROM settings WHERE key LIKE 'submission:%:' || ?",user.id).all()).results:[];
    const submitted=receipts.map(row=>Number(row.key.split(':')[1])).filter(year=>docs.has(year));
    return json({editions,tallies,results,votes,submitted,media2026,music:track?'/trilha/'+track:null,nextTransitionAt,serverTime:now,user:user?{username:user.username,admin:!!user.is_admin}:null,canClaim:!!user && !claim && !!env.EPA_ADMIN_CODE,canManageUsers});
  }
  if(req.method!=='POST') return fail('Página não encontrada.',404);
  if(path==='/api/admin/music'){
    if(!user?.is_admin) return fail('Acesso restrito à administração.',403);
    const size=Number(req.headers.get('Content-Length'));
    if(!Number.isSafeInteger(size)||size<12||size>maxAudioSize) return fail('Escolha um MP3, M4A ou OGG de até 10 MB.',413);
    const data=await req.arrayBuffer();
    const extension=audioExtension(data);
    if(data.byteLength!==size||!extension) return fail('Arquivo de áudio inválido. Escolha um MP3, M4A ou OGG.');
    const key=crypto.randomUUID()+'.'+extension;
    const previous=(await musicSetting(q))?.value;
    const storage=env.IMAGES_KV??env.IMAGES;
    await storage.put('audio-'+key,data);
    await writeMusic(q,key);
    if(previous&&storage.delete) await storage.delete('audio-'+previous).catch(()=>{});
    return json({url:'/trilha/'+key});
  }
  if(path==='/api/photo'){
    if(!user?.is_admin) return fail('Acesso restrito à administração.',403);
    const type=req.headers.get('Content-Type');
    const size=Number(req.headers.get('Content-Length'));
    if(!Object.hasOwn(photoExtensions,type??'')||!size||size>5*1024*1024) return fail('Escolha uma foto JPG, PNG, WebP ou AVIF de até 5 MB.');
    const data=await req.arrayBuffer();
    if(data.byteLength!==size) return fail('Tamanho inválido.');
    const key=bytesHex(new Uint8Array(await crypto.subtle.digest('SHA-256',data)))+'.'+photoExtensions[type];
    if(env.IMAGES_KV) await env.IMAGES_KV.put(key,data);
    else await env.IMAGES.put(key,data,{httpMetadata:{contentType:type}});
    return json({url:'/fotos/'+key});
  }
  if(!req.headers.get('Content-Type')?.startsWith('application/json') || Number(req.headers.get('Content-Length'))>2000000) return fail('Envie um JSON válido.');
  const raw=await req.text();
  if(raw.length>2000000) return fail('Dados muito grandes.',413);
  let body;
  try {body=JSON.parse(raw);} catch {return fail('Dados inválidos.');}
  if(!body || typeof body!=='object' || Array.isArray(body)) return fail('Dados inválidos.');
  if(path==='/api/register'||path==='/api/login'){
    const username=typeof body.username==='string'?body.username.trim().toLowerCase():'';
    const password=body.password;
    if(!validUsername(username)||!string(password,128)||password.length<10) return fail('Use um usuário de 3 a 32 caracteres e uma senha de pelo menos 10 caracteres.');
    let account=await q('SELECT id,password FROM users WHERE username=?',username).first();
    if(path==='/api/register'){
      if(account) return fail('Esse nome de usuário já está em uso.',409);
      const salt=token();
      const id=crypto.randomUUID();
      const stored=salt+':'+await passwordHash(password,salt);
      const result=await q('INSERT OR IGNORE INTO users(id,username,password) VALUES(?,?,?)',id,username,stored).run();
      if(!result.meta.changes) return fail('Esse nome de usuário já está em uso.',409);
      account={id};
    }else{
      const [salt,expected]=(account?.password??(username+':'+username)).split(':');
      if(!equal(await passwordHash(password,salt),expected)||!account) return fail('Usuário ou senha inválidos.',401);
    }
    const newToken=token();
    await db.batch([
      q('DELETE FROM sessions WHERE expires<=? OR token=?',Date.now(),sessionHash),
      q('INSERT INTO sessions VALUES(?,?,?)',await digest(newToken),account.id,Date.now()+168*hour)
    ]);
    return json({ok:true},200,{'Set-Cookie':cookie(newToken,604800)});
  }
  if(path==='/api/logout'){
    await q('DELETE FROM sessions WHERE token=?',sessionHash).run();
    return json({ok:true},200,{'Set-Cookie':cookie('',0)});
  }
  if(!user) return fail('Entre na sua conta para continuar.',401);
  if(path==='/api/admin/promote'){
    if(!validUsername(body.username)) return fail('Informe um nome de usuário válido.');
    const updated=await q('UPDATE users SET is_admin=1 WHERE username=? RETURNING username',body.username).first();
    return updated ? json({username:updated.username,admin:true}) : fail('Usuário não encontrado.',404);
  }
  if(path==='/api/admin/delete-user'){
    if(!validUsername(body.username)) return fail('Informe um nome de usuário válido.');
    const target=await q('SELECT id FROM users WHERE username=?',body.username).first();
    if(!target) return fail('Usuário não encontrado.',404);
    if(target.id===user.id||target.id===claim?.value) return fail('A conta ativa e a conta titular são protegidas.',409);
    const authorization='EXISTS(SELECT 1 FROM users WHERE id=? AND is_admin=1)';
    const [, , ,result]=await db.batch([
      q('DELETE FROM votes WHERE user_id=? AND '+authorization,target.id,user.id),
      q("DELETE FROM settings WHERE key LIKE 'submission:%:' || ? AND "+authorization,target.id,user.id),
      q('DELETE FROM sessions WHERE user_id=? AND '+authorization,target.id,user.id),
      q('DELETE FROM users WHERE id=? AND '+authorization,target.id,user.id)
    ]);
    return result.meta.changes?json({ok:true}):fail('A conta já foi removida ou o acesso mudou.',409);
  }
  if(path==='/api/claim'){
    if(!env.EPA_ADMIN_CODE || typeof body.code!=='string' || body.code.length>100 || !equal(body.code,env.EPA_ADMIN_CODE)) return fail('Código inválido.',403);
    const [claim]=await db.batch([
      q("INSERT OR IGNORE INTO settings VALUES('admin-claimed',?)",user.id),
      q("UPDATE users SET is_admin=1 WHERE id=? AND EXISTS(SELECT 1 FROM settings WHERE key='admin-claimed' AND value=?)",user.id,user.id)
    ]);
    return claim.meta.changes ? json({ok:true}) : fail('A administração já foi ativada.',409);
  }
  if(path==='/api/vote') return fail('Atualize a página e use Enviar votação para registrar todas as escolhas.',409);
  if(path==='/api/submit-ballot'){
    const {year,choices}=body;
    if(!Number.isInteger(year)||!Array.isArray(choices)||!choices.length||choices.length>50||
       !choices.every(item=>item&&validId(item.category)&&validId(item.game))) return fail('Escolhas inválidas.');
    const saved=await q('SELECT revision,document FROM editions WHERE year=?',year).first();
    const now=Date.now();
    if(!saved) return fail('A votação está fechada.',409);
    const doc=JSON.parse(saved.document);
    if(publicStatus(doc,now)!=='open') return fail('A votação está fechada.',409);
    const key=submissionPrefix(year)+user.id;
    if(await q('SELECT value FROM settings WHERE key=?',key).first()) return fail('Sua votação já foi enviada.',409);
    const entries=new Map(choices.map(choice=>[choice.category,choice.game]));
    if(entries.size!==choices.length||entries.size!==doc.categories.length||
      doc.categories.some(category=>!category.games.some(game=>game.id===entries.get(category.id)))){
      return fail('Selecione um jogo válido em cada categoria antes de enviar.',409);
    }
    const receipt=crypto.randomUUID();
    const ownReceipt='EXISTS(SELECT 1 FROM settings WHERE key=? AND value=?)';
    const freshTime="CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)";
    const [lock]=await db.batch([
      q(`INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE
        EXISTS(SELECT 1 FROM editions e WHERE e.year=? AND e.revision=?
          AND (${editionStatusSql}='open' OR
            (${editionStatusSql}='scheduled' AND ${opensAtSql}<=${freshTime} AND ${closesAtSql}>${freshTime}))
          AND (${releaseAtSql} IS NULL OR ${releaseAtSql}>${freshTime}))
        AND EXISTS(SELECT 1 FROM users WHERE id=?)`,key,receipt,year,saved.revision,user.id),
      q('DELETE FROM votes WHERE user_id=? AND year=? AND '+ownReceipt,user.id,year,key,receipt),
      q(`INSERT INTO votes(user_id,year,category,game) SELECT ?,?,json_extract(value,'$.category'),
        json_extract(value,'$.game') FROM json_each(?) WHERE ${ownReceipt}`,user.id,year,JSON.stringify(choices),key,receipt)
    ]);
    return lock.meta.changes?json({ok:true}):fail('A edição mudou ou sua votação já foi enviada. Atualize a página.',409);
  }
  if(!user.is_admin) return fail('Acesso restrito à administração.',403);
  if(path==='/api/admin/import-game'){
    if(!string(body.name,130,true)||body.name.trim().length<3) return fail('Digite pelo menos três letras do nome.');
    let game;
    try{game=await importLudopedia(body.name.trim());}
    catch{return fail('A Ludopedia está indisponível. Tente novamente ou use o envio manual.',502);}
    return game?json(game):fail('Não encontrei uma ficha confiável na Ludopedia. Confira o nome ou use o envio manual.',404);
  }
  if(path==='/api/admin/delete-vote'){
    const {username,year,category,game}=body;
    if(!validUsername(username)||!Number.isInteger(year)||!validId(category)||!validId(game)) return fail('Voto inválido.');
    const deleted=await q(`DELETE FROM votes WHERE user_id=(SELECT id FROM users WHERE username=?)
      AND year=? AND category=? AND game=?`,username,year,category,game).run();
    return deleted.meta.changes?json({ok:true}):fail('Esse voto já saiu ou mudou.',409);
  }
  if(path==='/api/admin/remove-music'){
    const previous=(await musicSetting(q))?.value;
    if(previous){
      await q("DELETE FROM settings WHERE key='background-music' AND value=?",previous).run();
      const storage=env.IMAGES_KV??env.IMAGES;
      if(storage.delete) await storage.delete('audio-'+previous).catch(()=>{});
    }
    return json({ok:true});
  }
  if(path==='/api/admin/reset-votes'){
    const {year,revision}=body;
    if(!Number.isInteger(year)||!Number.isInteger(revision)||revision<1) return fail('Edição inválida.');
    const saved=await q('SELECT document FROM editions WHERE year=? AND revision=?',year,revision).first();
    if(!saved) return fail('A edição mudou. Reabra o painel e tente novamente.',409);
    const {opensAt,closesAt,releaseAt,...doc}=JSON.parse(saved.document);
    doc.status='closed';
    const [votes,,edition]=await db.batch([
      q('DELETE FROM votes WHERE year=? AND EXISTS(SELECT 1 FROM editions WHERE year=? AND revision=?)',year,year,revision),
      q('DELETE FROM settings WHERE key LIKE ? AND EXISTS(SELECT 1 FROM editions WHERE year=? AND revision=?)',submissionPrefix(year)+'%',year,revision),
      q('UPDATE editions SET revision=revision+1, document=? WHERE year=? AND revision=?',JSON.stringify(doc),year,revision)
    ]);
    return edition.meta.changes?json({deleted:votes.meta.changes}):fail('A edição mudou. Reabra o painel e tente novamente.',409);
  }
  if(path==='/api/edition'){
    const {doc,revision}=body;
    if(doc?.status==='scheduled' && (!timestamp(doc.opensAt)||!timestamp(doc.closesAt)||doc.opensAt>=doc.closesAt)) return fail('Preencha as duas datas. O encerramento deve ser depois da abertura.');
    if(doc?.status==='scheduled'&&doc.releaseAt!=null&&doc.releaseAt<doc.closesAt) return fail('Programe os resultados para depois do encerramento da votação.');
    if(!Number.isInteger(revision)||revision<0||!validEdition(doc)) return fail('Preencha os dados da edição e mantenha nomes únicos por item.');
    if(['open','scheduled'].includes(doc.status) && (!doc.categories.length || doc.categories.some(c=>c.games.length<2))) return fail('Para abrir a votação, cadastre pelo menos dois jogos em cada categoria.');
    if(doc.year===2026) doc.ballotVersion=ballot2026.version;
    if(archiveEditions.has(doc.year)) doc.historyVersion=archiveEditions.get(doc.year).historyVersion;
    const result=await q(`INSERT INTO editions(year,revision,document) SELECT ?,1,? WHERE ?=0 OR EXISTS(SELECT 1 FROM editions WHERE year=?)
      ON CONFLICT(year) DO UPDATE SET revision=editions.revision+1, document=excluded.document
      WHERE editions.revision=? AND NOT EXISTS (
        SELECT 1 FROM votes v WHERE v.year=editions.year AND NOT EXISTS(
          SELECT 1 FROM json_each(excluded.document,'$.categories') c, json_each(c.value,'$.games') g
          WHERE json_extract(c.value,'$.id')=v.category AND json_extract(g.value,'$.id')=v.game
        )
      )`,doc.year,JSON.stringify(doc),revision,doc.year,revision).run();
    return result.meta.changes ? json({ok:true}) : fail('A edição foi alterada em outra sessão ou há votos em um jogo que você tentou remover.',409);
  }
  return fail('Página não encontrada.',404);
}
export default {async fetch(req,env){
  try{return await handle(req,env);}catch(error){
    console.error(error);
    return fail('Não foi possível concluir a operação. Tente novamente.',500);
  }
}};
