// Passagem: sala privada do proprietário + salas compartilhadas por links secretos.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { audit, body, clientKey, error, guard, json, login, logout, isPublicIcon, isPublicPwaAsset, requireOwner, securityError, session } from './security.js'
import { addText, alive, cancelUpload, cleanup, cleanupRoom, closeRoom, createRoom, finishUpload, incoming, items, limits, roomByPin, roomPin, rooms, sendFile, spaceFor, startUpload, touch, ttlMs, uploadState, validRoom, writeChunk } from './storage.js'
import {relay} from './relay.js'
import {mcp} from './mcp.js'
import {closeStream, feed, listStreams, nextPulls, openStream, pull, pullState, setLimit, streamThumb} from './streams.js'
import {thumbnail} from './thumbnails.js'
import {documentPreview} from './previews.js'
import {sendPublicIcon} from './public-icons.js'
const PORT=Number(process.env.PORT||3000)
const WEB=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../web/dist')
const VERSION=process.env.APP_VERSION||'development'
const iconDiagnosticSeen=new Set()
// Qualquer pessoa cria sala; visitantes têm limite por origem (proprietário não).
const ROOMS_PER_HOUR=Number(process.env.ROOMS_PER_HOUR||10),roomCreations=new Map()
function roomQuota(req){
 const k=clientKey(req),now=Date.now(),recent=(roomCreations.get(k)||[]).filter(t=>now-t<3600e3)
 if(recent.length>=ROOMS_PER_HOUR)throw error(429,'Você criou muitas salas em pouco tempo. Tente novamente mais tarde.')
 recent.push(now);roomCreations.set(k,recent);if(roomCreations.size>10000)roomCreations.clear()
}
// Entrada por código: só erros contam, e acertar não zera a conta. O teto global freia ataque de muitos endereços;
// quem já está na sala, ou usa o link/QR, não passa por aqui.
const JOIN_MAX=Number(process.env.JOIN_MAX_ATTEMPTS||10),JOIN_GLOBAL=Number(process.env.JOIN_GLOBAL_ATTEMPTS||200),JOIN_WINDOW=15*60e3
if(![JOIN_MAX,JOIN_GLOBAL].every(n=>Number.isInteger(n)&&n>0))throw new Error('Limites de entrada inválidos.')
let joinMisses=[]
async function join(req,res){
 const {code}=await body(req,256,['code']);if(typeof code!=='string'||!/^\d{6}$/.test(code))throw error(400,'Digite os 6 números do código.')
 const k=clientKey(req),now=Date.now();joinMisses=joinMisses.filter(m=>now-m.at<JOIN_WINDOW);const mine=joinMisses.filter(m=>m.k===k)
 if(mine.length>=JOIN_MAX||joinMisses.length>=JOIN_GLOBAL){const oldest=mine.length>=JOIN_MAX?mine[0]:joinMisses[0],retry=Math.max(1,Math.ceil((oldest.at+JOIN_WINDOW-now)/1000));audit(req,'room-join','','blocked');return json(res,429,{erro:'Muitas tentativas. Aguarde ou use o link da sala.',retryAfter:retry},{'Retry-After':String(retry)})}
 const c=roomByPin(code);if(!c){joinMisses.push({k,at:now});audit(req,'room-join','','denied');throw error(404,'Nenhuma sala com esse código.')}
 audit(req,'room-join',c);return json(res,200,{code:c})
}
// Presença: quantos aparelhos consultaram a sala há pouco. Só em memória, identificador sorteado por página.
const presence=new Map(),PRESENCE_MS=9000
function devices(req,c){
 const now=Date.now(),id=req.headers['x-passagem-device'],m=presence.get(c)||new Map()
 for(const[k,t]of m)if(now-t>PRESENCE_MS)m.delete(k)
 if(/^[a-f0-9]{16}$/.test(id||'')&&(m.has(id)||m.size<50))m.set(id,now)
 if(m.size)presence.set(c,m);else presence.delete(c)
 return m.size
}
async function api(req,res,url){
 const parts=url.pathname.split('/').filter(Boolean).slice(1)
 if(parts[0]==='relay')return relay(req,res,parts.slice(1))
 if(parts.length===1&&parts[0]==='session'&&req.method==='GET'){const s=session(req);return json(res,200,{isAdmin:!!s,...(s?{csrfToken:s.csrf}:{})})}
 if(parts.length===1&&parts[0]==='login'&&req.method==='POST')return login(req,res)
 if(parts.length===1&&parts[0]==='logout'&&req.method==='POST')return logout(req,res)
 if(parts.length===1&&parts[0]==='join'&&req.method==='POST')return join(req,res)
 if(parts.length===1&&parts[0]==='rooms'&&req.method==='POST'){if(!session(req))roomQuota(req);const c=createRoom();audit(req,'room-create',c);return json(res,201,{code:c,pin:roomPin(c)})}
 if(parts.length===2&&parts[0]==='rooms'&&req.method==='DELETE'){requireOwner(req);if(!validRoom(parts[1]))throw error(404,'Sala não encontrada.');closeRoom(parts[1]);audit(req,'room-close',parts[1]);return json(res,200,{ok:true})}
 const [c,kind,id,operation]=parts
 if(!validRoom(c))throw error(404,'Sala não encontrada.')
 if(c==='1')requireOwner(req)
 cleanupRoom(c)
 if(!alive(c))throw error(404,'Sala não encontrada ou expirada.')
 if(parts.length===1&&req.method==='GET')return json(res,200,{items:items(c),incoming:incoming(c,req.headers['x-passagem-device']),ttlHours:c==='1'?null:ttlMs/3600e3,itemTtlHours:ttlMs/3600e3,now:Date.now(),...limits,isPrivate:c==='1',pin:roomPin(c),devices:devices(req,c),streams:listStreams(c),maxNow:spaceFor(c),isAdmin:!!session(req),...(c==='1'?{sharedRooms:rooms()}:{})})
 if(parts.length===2&&kind==='text'&&req.method==='POST'){const {text}=await body(req,1024*1024,['text']);const item=addText(c,text);audit(req,'text-create',c);return json(res,201,item)}
 if(kind==='streams'){
  if(parts.length===2&&req.method==='POST'){const s=await openStream(req,c,await body(req,70000,['name','size','thumb','limit']));audit(req,'stream-open',c);return json(res,201,s)}
  if(parts.length===3&&req.method==='PATCH'){const r=setLimit(req,c,id,await body(req,200,['limit']));audit(req,'stream-limit',c);return json(res,200,r)}
  if(parts.length===3&&req.method==='DELETE'){closeStream(req,c,id);audit(req,'stream-close',c);return json(res,200,{ok:true})}
  if(parts.length===4&&operation==='file'&&['GET','HEAD'].includes(req.method)){if(req.method==='GET')audit(req,'stream-download',c);return pull(req,res,c,id,url.searchParams.get('d'))}
  if(parts.length===4&&operation==='thumb'&&req.method==='GET'){const image=streamThumb(c,id);res.writeHead(200,{'Content-Type':'image/webp','Content-Length':image.length});return res.end(image)}
  if(parts.length===4&&operation==='next'&&req.method==='GET'){const r=await nextPulls(req,res,c,id,(url.searchParams.get('known')||'').split(','));if(!res.destroyed)json(res,200,r);return}
  if(parts.length===5&&operation==='pulls'&&req.method==='PATCH')return json(res,200,await feed(req,c,id,parts[4]))
  if(parts.length===5&&operation==='pulls'&&req.method==='GET')return json(res,200,pullState(req,c,id,parts[4]))
  throw error(404,'Não encontrado.')
 }
 if(parts.length===2&&kind==='uploads'&&req.method==='POST'){const data=await body(req,2048,['name','size','type']);const upload=startUpload(c,data,req.headers['x-passagem-device']);audit(req,'upload-start',c);return json(res,201,upload)}
 if(parts.length===3&&kind==='uploads'){
  if(req.method==='GET')return json(res,200,uploadState(c,id))
  if(req.method==='PATCH'){const state=await writeChunk(c,id,req);audit(req,'upload-chunk',c);return json(res,200,state)}
  if(req.method==='DELETE'){cancelUpload(c,id);audit(req,'upload-cancel',c);return json(res,200,{ok:true})}
 }
 if(parts.length===4&&kind==='uploads'&&operation==='complete'&&req.method==='POST'){const item=finishUpload(c,id);audit(req,'file-create',c);return json(res,201,item)}
 if(parts.length===3&&kind==='preview'&&req.method==='GET'){const preview=await documentPreview(c,id);audit(req,'document-preview',c);return json(res,200,preview)}
 if(parts.length===5&&kind==='preview'&&operation==='page'&&req.method==='GET'){if(!/^[1-9][0-9]{0,3}$/.test(parts[4]))throw error(400,'Página inválida.');const result=await thumbnail(c,id,Number(parts[4]));const image=Buffer.isBuffer(result)?result:fs.readFileSync(result);audit(req,'pdf-page-read',c);res.writeHead(200,{'Content-Type':'image/webp','Content-Length':image.length});return res.end(image)}
 if(parts.length===3&&kind==='thumbnail'&&req.method==='GET'){const file=await thumbnail(c,id);audit(req,'thumbnail-read',c);res.writeHead(200,{'Content-Type':'image/webp','Content-Length':fs.statSync(file).size});const stream=fs.createReadStream(file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());return stream.pipe(res)}
 if(parts.length===3&&kind==='media'&&['GET','HEAD'].includes(req.method))return sendFile(req,res,c,id,true)
 if(parts.length===3&&kind==='file'&&['GET','HEAD'].includes(req.method)){audit(req,'file-download',c);return sendFile(req,res,c,id)}
 if(parts.length===3&&kind==='item'&&req.method==='DELETE'){remove(req,res,c,id);return}
 throw error(404,'Não encontrado.')
}
import {removeItem} from './storage.js'
function remove(req,res,c,id){const roomClosed=removeItem(c,id);audit(req,'item-delete',c);json(res,200,{ok:true,roomClosed})}
function staticFile(req,res,url){
 let decoded
 try{decoded=decodeURIComponent(url.pathname)}catch{throw error(400,'Endereço inválido.')}
 if(decoded.includes('\\')||decoded.split('/').some(p=>p.startsWith('.'))||/\.(?:map|tsx?|jsx|lock|ya?ml|env)$/i.test(decoded)||/^\/(?:src|server|node_modules|docs)(?:\/|$)/i.test(decoded))throw error(404,'Não encontrado.')
 if(!['GET','HEAD'].includes(req.method))throw error(405,'Método não permitido.')
 let file=path.resolve(WEB,'.'+decoded)
 if(file!==WEB&&!file.startsWith(WEB+path.sep))throw error(404,'Não encontrado.')
 if(!fs.existsSync(file)||fs.statSync(file).isDirectory()){
  if(decoded.startsWith('/assets/')||path.extname(decoded))throw error(404,'Não encontrado.')
  file=path.join(WEB,'index.html')
 }
 if(!fs.existsSync(file))throw error(503,'Interface indisponível.')
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.webmanifest':'application/manifest+json'}
 res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream')
 if(isPublicPwaAsset(decoded)){
  res.setHeader('Cache-Control',isPublicIcon(decoded)?'public, max-age=14400':'no-cache')
  res.setHeader('Access-Control-Allow-Origin','*')
  if(process.env.ICON_DIAGNOSTICS==='true'){
   const ua=req.headers['user-agent']||'',origin=req.headers.origin
   const event={event:'public-icon-read',path:decoded,origin:origin==='null'?'opaque':origin?'supplied':'absent',agent:/CFNetwork/.test(ua)?'system':/iPhone|iPad/.test(ua)?'ios':/AppleWebKit/.test(ua)?'webkit':'other',fetchDestination:['image','document','empty'].includes(req.headers['sec-fetch-dest'])?req.headers['sec-fetch-dest']:'absent'}
   const key=JSON.stringify(event);if(!iconDiagnosticSeen.has(key)&&iconDiagnosticSeen.size<100){iconDiagnosticSeen.add(key);console.log(key)}
  }
 }

 if(/^\/(?:apple-touch-icon[^/]*\.png|icons\/[^/]+\.png)$/.test(decoded))res.setHeader('Cache-Control','public, max-age=86400')
 if(isPublicIcon(decoded))return sendPublicIcon(req,res,file)
 if(decoded === '/manifest.webmanifest')res.setHeader('Cache-Control','no-cache')
 if(decoded.startsWith('/assets/'))res.setHeader('Cache-Control','public, max-age=31536000, immutable')
 res.setHeader('Content-Length',fs.statSync(file).size)
 if(req.method==='HEAD')return res.end()
 const stream=fs.createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res)
}
http.createServer({requestTimeout:120000,headersTimeout:15000,maxHeaderSize:16384},(req,res)=>{
 (async()=>{
  const url=new URL(req.url,'http://local')
  if(!guard(req,res,url))return
  if(url.pathname==='/health'&&req.method==='GET')return json(res,200,{ok:true})
  if(url.pathname==='/version'&&req.method==='GET')return json(res,200,{version:VERSION})
  if(url.pathname.startsWith('/api/'))return api(req,res,url)
  if(await mcp(req,res,url))return
  return staticFile(req,res,url)
 })().catch(e=>securityError(req,res,e))
}).listen(PORT,()=>console.log(`Passagem em :${PORT}`))
setInterval(()=>{const now=Date.now();for(const[c,m]of presence)if([...m.values()].every(t=>now-t>PRESENCE_MS))presence.delete(c)},60000).unref()
setInterval(()=>{try{cleanup()}catch(e){console.error(JSON.stringify({event:'cleanup-failed',code:e.code||'internal'}))}},60000).unref()
