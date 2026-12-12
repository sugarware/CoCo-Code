/* CoCo manual-update worker, protocol 1. Keep this file unchanged for app releases. */
const ROOT=self.registration.scope;
const PREFIX='coco-manual:'+ROOT+':';
const META=PREFIX+'meta';
const KEY=new URL('__coco_active__',ROOT).href;
const url=p=>new URL(p,ROOT).href;
const required=['index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
let queue=Promise.resolve();
function serial(fn){const p=queue.then(fn,fn);queue=p.catch(()=>{});return p;}
async function state(){const r=await (await caches.open(META)).match(KEY);return r?await r.json():null;}
async function setState(s){await (await caches.open(META)).put(KEY,new Response(JSON.stringify(s)));}
async function fresh(p){const r=await fetch(url(p),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r;}
async function latest(){const m=await (await fresh('version.json')).json();if(!/^\d+\.\d+(?:\.\d+)?$/.test(m.version)||m.protocol!==1||!required.every(p=>/^[a-f0-9]{64}$/.test(m.files?.[p]||'')))throw Error('Invalid release');return m;}
function newer(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d>0;}return false;}
async function stage(m){const name=PREFIX+m.version+'-'+m.files['index.html'].slice(0,16);const c=await caches.open(name);try{for(const p of required){const r=await fresh(p);const bytes=await r.clone().arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==m.files[p])throw Error('Integrity: '+p);await c.put(url(p),r);}return name;}catch(e){await caches.delete(name);throw e;}}
async function cached(s,p){return s?.active?(await caches.open(s.active)).match(url(p)):null;}
async function bootstrap(){let s=await state();if(await cached(s,'index.html'))return s;const m=await latest();const active=await stage(m);s={version:m.version,active};await setState(s);return s;}
self.addEventListener('install',e=>{e.waitUntil(serial(bootstrap).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim());});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);if(!u.href.startsWith(ROOT))return;const p=u.pathname.slice(new URL(ROOT).pathname.length);if(e.request.mode==='navigate'&&(p===''||p==='index.html')){e.respondWith((async()=>{let s=await state();let r=await cached(s,'index.html');if(r)return r;if(s?.previous){r=await cached({active:s.previous.active},'index.html');if(r){await serial(()=>setState(s.previous));return r;}}s=await serial(bootstrap);return cached(s,'index.html');})());return;}if(required.includes(p)){e.respondWith((async()=>await cached(await state(),p)||fetch(e.request))());}});
self.addEventListener('message',e=>{const port=e.ports[0];if(!port)return;e.waitUntil(serial(async()=>{const msg=e.data||{};let s=await state();if(msg.type==='status')return {version:s?.version, cached:!!(await cached(s,'index.html'))};if(msg.type==='check'){const m=await latest();return {version:m.version,available:!!s&&newer(m.version,s.version)};}if(msg.type==='update'){const m=await latest();if(m.version!==msg.version||!s||!newer(m.version,s.version))throw Error('Release changed');const active=await stage(m);await setState({version:m.version,active,previous:{version:s.version,active:s.active}});return {version:m.version};}if(msg.type==='boot-ok'){if(s?.version===msg.version&&s.previous){const old=s.previous.active;await setState({version:s.version,active:s.active});await caches.delete(old);}return {};}throw Error('Unknown command');}).then(data=>port.postMessage({ok:true,...data}),err=>port.postMessage({ok:false,error:String(err)})));});
