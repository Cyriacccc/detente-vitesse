const V = "dv-22",F=["./","index.html","connexion.html","config.js","supabase.js","comptes.js","moteur.js","mouvements.js","three.min.js","athlete.js","athlete.bin","sprites.webp","manifest.webmanifest","icone-180.png","icone-192.png","icone-512.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
// Réseau d'abord (pour recevoir les mises à jour), cache si pas de réseau
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET")return;const u=new URL(r.url);if(u.origin!==location.origin&&!/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))return;
 e.respondWith(fetch(r).then(res=>{if(res.ok||res.type==="opaque"){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==="navigate"?caches.match("index.html"):Response.error()))))});
// Notifications (rappels de séance et de nutrition), envoyées par api/rappels
self.addEventListener("push",e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={corps:e.data&&e.data.text()}}
 e.waitUntil(self.registration.showNotification(d.titre||"DupFit",{body:d.corps||"",icon:"icone-192.png",badge:"icone-192.png",data:{url:d.url||"./"},tag:d.titre||"dupfit"}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const u=new URL(e.notification.data?.url||"./",self.registration.scope).href;
 e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(L=>{const c=L.find(x=>x.url.startsWith(self.registration.scope));if(c){c.focus();return c.navigate(u).catch(()=>{})}return clients.openWindow(u)}))});
