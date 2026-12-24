import './build.mjs';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, open, unlink } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const { default: worker } = await import('./dist/server/index.js');
await mkdir('.local/images',{recursive:true});
const sqlite = new DatabaseSync('.local/epa.sqlite');
sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='editions'").get()) {
  sqlite.exec('BEGIN');
  try {
    sqlite.exec(await readFile('drizzle/0000_initial.sql','utf8'));
    sqlite.exec('COMMIT');
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}
const DB = {
  prepare(sql){
    const statement=sqlite.prepare(sql);
    return {bind(...params){return {
      first:async()=>statement.get(...params),
      all:async()=>({results:statement.all(...params)}),
      run:()=>({meta:statement.run(...params)})
    };}};
  },
  async batch(statements){
    sqlite.exec('BEGIN');
    try {
      const results=statements.map(statement=>statement.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  }
};
const mime={jpg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif'};
const IMAGES = {
  put:(key,buffer)=>writeFile('.local/images/'+key,Buffer.from(buffer)),
  delete:key=>unlink('.local/images/'+key),
  async get(key){
    try{
      const file=await open('.local/images/'+key);
      return {body:Readable.toWeb(file.createReadStream()),writeHttpMetadata:headers=>headers.set('Content-Type',mime[key.split('.').pop()])};
    }catch(error){if(error.code!=='ENOENT')throw error;return null;}
  }
};
const codePath='.local/admin-code';
let code;
try{code=(await readFile(codePath,'utf8')).trim();}
catch(error){
  if(error.code!=='ENOENT')throw error;
  code=randomBytes(18).toString('base64url');
  await writeFile(codePath,code,{flag:'wx'});
}
const port=Number(process.argv.slice(2).find(arg=>arg!=='--open')??4173);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Informe uma porta entre 1 e 65535.');
const origin='http://localhost:'+port;
createServer(async (incoming,outgoing)=>{
  if(incoming.headers.host!=='localhost:'+port){outgoing.writeHead(421).end();return;}
  try{
    const init={method:incoming.method,headers:incoming.headers};
    if(!['GET','HEAD'].includes(incoming.method)){init.body=Readable.toWeb(incoming);init.duplex='half';}
    const response=await worker.fetch(new Request(origin+incoming.url,init),{DB,IMAGES,EPA_ADMIN_CODE:code});
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    if(response.body)Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  }catch(error){console.error(error);outgoing.writeHead(500).end();}
}).listen(port,'127.0.0.1',()=>{
  console.log('EPA: '+origin);
  console.log('Codigo de administracao local: .local/admin-code');
  if(process.argv.includes('--open')&&process.platform==='win32'){
    const browser=spawn('explorer.exe',[origin],{stdio:'ignore',windowsHide:true});
    browser.on('error',()=>console.log('Abra '+origin+' no navegador.'));
    browser.unref();
  }
});
