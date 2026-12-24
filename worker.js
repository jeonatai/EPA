const hour = 3600000;
const photoTypes = {jpg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif'};
const photoExtensions = Object.fromEntries(Object.entries(photoTypes).map(([ext,mime])=>[mime,ext]));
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
const validImage = value => string(value,300) && (!value ||
  presetCovers.has(value) ||
  /^\/fotos\/[a-f0-9]{64}\.(png|jpg|webp|avif)$/.test(value) ||
  (value.startsWith(archiveCoverSource) && /^[a-zA-Z0-9_-]+\.png$/.test(value.slice(archiveCoverSource.length))));
const timestamp = value => Number.isSafeInteger(value) && value>0 && value<=8640000000000000;
const editionStatusSql = "json_extract(e.document,'$.status')";
const opensAtSql = "json_extract(e.document,'$.opensAt')";
const closesAtSql = "json_extract(e.document,'$.closesAt')";
function publicStatus(edition,now){
  if(edition.status!=='scheduled') return edition.status;
  if(now<edition.opensAt) return 'closed';
  return now<edition.closesAt ? 'open' : 'published';
}
function validEdition(doc){
  return doc && Number.isInteger(doc.year) && doc.year>=2000 && doc.year<=2200 &&
    string(doc.title,100,true) && string(doc.intro,400) && ['closed','open','scheduled','published'].includes(doc.status) &&
    (doc.status!=='scheduled' || (timestamp(doc.opensAt) && timestamp(doc.closesAt) && doc.opensAt<doc.closesAt)) &&
    Array.isArray(doc.categories) && doc.categories.length<=50 &&
    new Set(doc.categories.map(c=>c?.id)).size===doc.categories.length &&
    doc.categories.every(c=>c && validId(c.id) && string(c.name,100,true) && string(c.description,400) &&
      string(c.historicalResult,240) && Array.isArray(c.games) && c.games.length<=50 &&
      new Set(c.games.map(g=>g?.id)).size===c.games.length && c.games.every(g=>g && validId(g.id) &&
        string(g.name,130,true) && string(g.description,400) && validImage(g.image) &&
        (g.source===undefined||knownGameSources.has(g.source)) &&
        (g.historicalVotes==null||validVoteCount(g.historicalVotes)) &&
        (g.historicalPercent==null||validPercent(g.historicalPercent)) &&
        (g.historicalWinner===undefined||typeof g.historicalWinner==='boolean')));
}
const normalize = doc => ({...doc,categories:doc.categories.map(c=>({...c,historicalResult:c.historicalResult??''}))});
const comparableName = name => name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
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
    return {...previous,name:category.name,description:previous.description||category.description,games:[...games,...additions]};
  });
  return {...doc,ballotVersion:ballot2026.version,categories:[...categories,...doc.categories.filter(category=>!importedIds.has(category.id))]};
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
async function handle(req,env){
  const url=new URL(req.url);
  const path=url.pathname;
  const db=env.DB;
  const q=(sql,...params)=>db.prepare(sql).bind(...params);
  if(path==='/' && req.method==='GET') return new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' ${ludopediaCoverSource} ${ludopediaGallerySource} ${archiveCoverSource} https://cf.geekdo-images.com; connect-src 'self'; base-uri 'none'; form-action 'self'`,'X-Content-Type-Options':'nosniff'}});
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
  const accountManagement=path==='/api/admin/users'||path==='/api/admin/promote';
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
      owner:row.id===claim?.value
    }));
    return json({users,nextCursor:rows.length>pageSize?users.at(-1).username:null});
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
      WHERE ${editionStatusSql}='published' OR (${editionStatusSql}='scheduled' AND ${closesAtSql}<=?) OR ?=1
      GROUP BY v.year,v.category,v.game`,now,user?.is_admin??0).all()).results
      .filter(v=>user?.is_admin || publicStatus(docs.get(v.year),now)==='published');
    const totals=new Map(tallies.map(v=>[v.year+'/'+v.category+'/'+v.game,v.total]));
    const results=Object.fromEntries(ordered
      .filter(doc=>publicStatus(doc,now)==='published')
      .map(doc=>[doc.year,countResults(doc,totals)]));
    const editions=ordered.map(doc=>{
      const viewStatus=publicStatus(doc,now);
      if(user?.is_admin) return {...doc,viewStatus};
      const showNominees=viewStatus==='open'||(doc.year===2026&&viewStatus==='closed');
      const categories=viewStatus==='closed'&&!showNominees?[]:doc.categories.map(c=>({
        ...c,
        historicalResult:viewStatus==='published'?c.historicalResult:'',
        games:showNominees?c.games:[]
      }));
      return {...doc,viewStatus,categories};
    });
    const voteRows=user ? (await q('SELECT year,category,game FROM votes WHERE user_id=? ORDER BY year DESC, category',user.id).all()).results : [];
    const votes=voteRows.map(v=>{
      const category=docs.get(v.year)?.categories.find(c=>c.id===v.category);
      const game=category?.games.find(g=>g.id===v.game);
      return {...v,categoryName:category?.name??v.category,gameName:game?.name??v.game};
    });
    const upcoming=ordered.filter(doc=>doc.status==='scheduled')
      .flatMap(doc=>[doc.opensAt,doc.closesAt]).filter(value=>value>now);
    const nextTransitionAt=upcoming.length?Math.min(...upcoming):null;
    return json({editions,tallies,results,votes,media2026,nextTransitionAt,serverTime:now,user:user?{username:user.username,admin:!!user.is_admin}:null,canClaim:!!user && !claim && !!env.EPA_ADMIN_CODE,canManageUsers});
  }
  if(req.method!=='POST') return fail('Página não encontrada.',404);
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
  if(path==='/api/claim'){
    if(!env.EPA_ADMIN_CODE || typeof body.code!=='string' || body.code.length>100 || !equal(body.code,env.EPA_ADMIN_CODE)) return fail('Código inválido.',403);
    const [claim]=await db.batch([
      q("INSERT OR IGNORE INTO settings VALUES('admin-claimed',?)",user.id),
      q("UPDATE users SET is_admin=1 WHERE id=? AND EXISTS(SELECT 1 FROM settings WHERE key='admin-claimed' AND value=?)",user.id,user.id)
    ]);
    return claim.meta.changes ? json({ok:true}) : fail('A administração já foi ativada.',409);
  }
  if(path==='/api/vote'){
    const {year,category,game}=body;
    if(!Number.isInteger(year)||!validId(category)||!validId(game)) return fail('Escolha inválida.');
    const now=Date.now();
    const result=await q(`INSERT INTO votes(user_id,year,category,game)
      SELECT ?,e.year,?,? FROM editions e, json_each(e.document,'$.categories') c, json_each(c.value,'$.games') g
      WHERE e.year=? AND (${editionStatusSql}='open' OR
        (${editionStatusSql}='scheduled' AND ${opensAtSql}<=? AND ${closesAtSql}>?))
        AND json_extract(c.value,'$.id')=? AND json_extract(g.value,'$.id')=?
      ON CONFLICT(user_id,year,category) DO UPDATE SET game=excluded.game`,user.id,category,game,year,now,now,category,game).run();
    return result.meta.changes ? json({ok:true}) : fail('A votação está fechada ou essa opção saiu da categoria.',409);
  }
  if(!user.is_admin) return fail('Acesso restrito à administração.',403);
  if(path==='/api/edition'){
    const {doc,revision}=body;
    if(doc?.status==='scheduled' && (!timestamp(doc.opensAt)||!timestamp(doc.closesAt)||doc.opensAt>=doc.closesAt)) return fail('Preencha as duas datas. O encerramento deve ser depois da abertura.');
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
