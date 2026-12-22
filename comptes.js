/* Comptes : chaque utilisateur a ses propres données, gardées sur l'appareil et dans la base Supabase. */
(function(){
 const C=window.DV_CONFIG||{};window.DV_COMPTES=!!(C.url&&C.cle);if(!window.DV_COMPTES)return;
 const tk="sb-"+new URL(C.url).hostname.split(".")[0]+"-auth-token";let ses=null;try{ses=JSON.parse(localStorage.getItem(tk))}catch(e){}
 const user=ses&&(ses.user||(ses.currentSession&&ses.currentSession.user));
 if(!user||!user.id){window.DV_KEY="detente-vitesse-attente";location.replace("connexion.html"+location.hash);return}
 const uid=user.id,KEY="detente-vitesse-1-"+uid;window.DV_KEY=KEY;window.DV_USER=user.email||"";
 let sb=null,pret=false,attente=null,minuteur=0,dernierEnvoi="";
 const lit=()=>{try{return JSON.parse(localStorage.getItem(KEY)||"{}")}catch(e){return{}}};
 /* Fusion : pour chaque séance ou test, la version la plus récente gagne */
 const parId=(a={},b={})=>{const o={...a};Object.entries(b||{}).forEach(([k,r])=>{if(r&&(!o[k]||(o[k].maj||0)<(r.maj||0)))o[k]=r});return o};
 function fusion(L,R){const o={...R,...L};o.h=parId(L.h,R.h);o.t=parId(L.t,R.t);
  if(R.profil&&(!L.profil||(L.profil.maj||0)<(R.profil.maj||0)))o.profil=R.profil;
  {const m={};[...(Array.isArray(R.ia)?R.ia:[]),...(Array.isArray(L.ia)?L.ia:[])].forEach(x=>{if(x&&x.id&&(!m[x.id]||(m[x.id].maj||0)<(x.maj||0)))m[x.id]=x});if(R.ia||L.ia)o.ia=Object.values(m)}
  ["sem","vue","mesC"].forEach(k=>{if(R[k]||L[k])o[k]={...(R[k]||{}),...(L[k]||{})}});
  if(R.nut||L.nut){const a=R.nut||{},b=L.nut||{},n=(b.maj||0)>=(a.maj||0)?{...a,...b}:{...b,...a};n.j={...(a.j||{}),...(b.j||{})};n.pds={...(a.pds||{}),...(b.pds||{})};n.o={...(a.o||{}),...(b.o||{})};n.r={...(a.r||{}),...(b.r||{})};o.nut=n}if(!L.actif&&R.actif)o.actif=R.actif;return o}
 const msg=t=>{const e=document.getElementById("dvSync");if(e)e.textContent=t};
 async function envoyer(S){if(!sb||!pret)return;const j=JSON.stringify(S);if(j===dernierEnvoi)return;
  const{error}=await sb.from("donnees").upsert({user_id:uid,data:JSON.parse(j),maj:new Date().toISOString()});
  if(error){msg("Sauvegarde en ligne impossible pour l'instant. Tes séances restent sur cet appareil.");return}dernierEnvoi=j;msg("Séances sauvegardées dans ton compte.")}
 /* Groupes d'amis : chacun partage son pseudo et le résumé de ses séances avec les membres de ses groupes */
 let gMin=0,gDer="";const gSb=async()=>{for(let i=0;i<50&&!sb;i++)await new Promise(r=>setTimeout(r,200));if(!sb)throw new Error("hors ligne");return sb};
 window.DV_G={uid,
  async liste(){const s=await gSb(),g=await s.from("groupes").select("id,nom,code,cree_le").order("cree_le");if(g.error)throw g.error;let m=[];
   if(g.data.length){const r=await s.from("membres").select("groupe_id,user_id,pseudo,stats,maj").in("groupe_id",g.data.map(x=>x.id));if(r.error)throw r.error;m=r.data}return{groupes:g.data,membres:m,moi:uid}},
  async creer(nom,pseudo){const r=await (await gSb()).rpc("creer_groupe",{p_nom:nom,p_pseudo:pseudo});if(r.error)throw r.error;return r.data},
  async rejoindre(code,pseudo){const r=await (await gSb()).rpc("rejoindre_groupe",{p_code:code,p_pseudo:pseudo});if(r.error)throw r.error;return r.data},
  async quitter(id){const r=await (await gSb()).from("membres").delete().eq("groupe_id",id).eq("user_id",uid);if(r.error)throw r.error},
  publier(st,vite){clearTimeout(gMin);const go=async()=>{if(!sb||!pret)return;const j=JSON.stringify(st);if(j===gDer)return;const r=await sb.from("membres").update({stats:st,maj:new Date().toISOString()}).eq("user_id",uid);if(!r.error)gDer=j};
   if(vite){gDer="";go()}else gMin=setTimeout(go,3000)}};
 window.DV_push=S=>{attente=S;clearTimeout(minuteur);minuteur=setTimeout(()=>{envoyer(attente)},1500)};
 addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&attente){clearTimeout(minuteur);envoyer(attente)}});
 window.DV_deconnexion=async()=>{try{if(attente)await envoyer(attente);await sb?.auth.signOut()}catch(e){}try{localStorage.removeItem(tk)}catch(e){}location.replace("connexion.html")};
 addEventListener("load",async()=>{try{
  sb=supabase.createClient(C.url,C.cle);window.DV_sb=sb;
  sb.auth.onAuthStateChange(ev=>{if(ev==="SIGNED_OUT")location.replace("connexion.html")});
  const{data:s}=await sb.auth.getSession();if(!s.session)return location.replace("connexion.html");
  const{data,error}=await sb.from("donnees").select("data").eq("user_id",uid).maybeSingle();if(error)throw error;
  const L=lit(),R=(data&&data.data)||{},F=fusion(L,R),jF=JSON.stringify(F);pret=true;dernierEnvoi=JSON.stringify(R);
  if(jF!==JSON.stringify(L)){localStorage.setItem(KEY,jF);if(!sessionStorage.getItem("dv-recharge")){sessionStorage.setItem("dv-recharge","1");return location.reload()}}
  sessionStorage.removeItem("dv-recharge");if(jF!==dernierEnvoi)envoyer(F);else msg("Séances sauvegardées dans ton compte.")
 }catch(e){msg("Connexion à ton compte impossible pour l'instant. Tes séances restent sur cet appareil.")}});
})();

/* ---------- Mon compte ---------- */
(function(){if(!window.DV_COMPTES||!window.DV_USER&&window.DV_KEY==="detente-vitesse-attente")return;
 const esc=t=>String(t).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";"),$=i=>document.getElementById(i);
 const st=document.createElement("style");st.textContent=".hero{position:relative}#dvCompte{position:absolute;top:calc(var(--st,0px) + 12px);right:14px;width:46px;height:46px;border-radius:50%;border:2px solid #fff8;background:#fff2;color:#fff;font:800 20px 'Barlow Condensed',sans-serif;cursor:pointer;z-index:2}#dvCompte:active{background:#fff4}.dvc label{display:block;font-weight:600;font-size:15px;margin:12px 0 5px}.dvc input{width:100%;font:inherit;padding:12px;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);color:inherit;min-height:48px;box-sizing:border-box}.dvc h3{margin:22px 0 4px}.dvc .rouge{background:var(--red);color:#fff}.dvRet{position:sticky;top:0;z-index:2;display:inline-flex;align-items:center;margin:12px 0 10px;padding:0 16px;min-height:44px;border:0;border-radius:99px;background:var(--soft);color:var(--link);font-weight:700;box-shadow:0 4px 14px -6px #0003}#dvCompte{-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}.dvc .msgc{min-height:22px;font-size:15px;margin:8px 0 0}";document.head.appendChild(st);
 function bouton(){const h=document.querySelector("#vue-programmes .hero");if(!h||$("dvCompte"))return;const b=document.createElement("button");b.id="dvCompte";b.type="button";b.setAttribute("aria-label","Mon compte");b.textContent=(window.DV_USER||"?")[0].toUpperCase();b.onclick=ouvrir;h.appendChild(b)}
 addEventListener("DOMContentLoaded",bouton);addEventListener("load",bouton);
 window.DV_compte=ouvrir;
 function ouvrir(){const dlg=window.DV_dlg;if(typeof dlg!=="function")return;
  dlg("Mon compte",`<div class="dvc"><button type="button" class="dvRet" data-ret>‹ Retour à l'appli</button><p>Connecté avec <b>${esc(window.DV_USER)}</b></p><p class="mute" id="dvcSync" style="font-size:14px">${esc(($("dvSync")||{}).textContent||"")}</p>
  <h3>Changer de mot de passe</h3><form id="dvcMdp" novalidate><label for="dvcA">Mot de passe actuel</label><input type="password" id="dvcA" autocomplete="current-password"><label for="dvcN">Nouveau mot de passe</label><input type="password" id="dvcN" autocomplete="new-password" minlength="6"><button class="btn" style="margin-top:14px">Changer le mot de passe</button><p class="msgc" id="dvcM1" role="status"></p></form>
  <h3>Mes données</h3><p class="mute" style="font-size:14px">Tes séances sont dans ton compte. Tu peux aussi en garder une copie.</p><button class="btn alt" type="button" data-bk="exp">Exporter mes données</button>
  <button class="btn alt" type="button" id="dvcOut" style="margin-top:22px">Se déconnecter</button>
  <h3>Supprimer mon compte</h3><p class="mute" style="font-size:14px">Ton compte et toutes tes séances seront effacés définitivement. Écris SUPPRIMER pour confirmer.</p><input id="dvcS" autocomplete="off" aria-label="Écris SUPPRIMER pour confirmer"><button class="btn rouge" type="button" id="dvcDel" style="margin-top:10px">Supprimer définitivement</button><p class="msgc" id="dvcM2" role="status"></p><button class="btn" type="button" data-ret style="margin-top:26px">Retour à l'appli</button></div>`);
  document.querySelectorAll("#dlg [data-ret]").forEach(b=>b.onclick=()=>document.getElementById("dlg").close());
  $("dvcOut").onclick=()=>window.DV_deconnexion();
  $("dvcMdp").onsubmit=async e=>{e.preventDefault();const m=t=>$("dvcM1").textContent=t,a=$("dvcA").value,n=$("dvcN").value;if(!a)return m("Entre ton mot de passe actuel.");if(n.length<6)return m("Le nouveau mot de passe doit faire au moins 6 caractères.");
   const sb=window.DV_sb;if(!sb)return m("Pas de connexion à ton compte pour l'instant.");m("Un instant…");
   try{let r=await sb.auth.signInWithPassword({email:window.DV_USER,password:a});if(r.error)return m("Mot de passe actuel incorrect.");r=await sb.auth.updateUser({password:n});if(r.error)throw r.error;$("dvcA").value=$("dvcN").value="";m("Mot de passe changé.")}catch(err){m("Impossible de changer le mot de passe : "+(err.message||"erreur"))}};
  $("dvcDel").onclick=async()=>{const m=t=>$("dvcM2").textContent=t;if($("dvcS").value.trim().toUpperCase()!=="SUPPRIMER")return m("Écris SUPPRIMER dans la case pour confirmer.");const sb=window.DV_sb;if(!sb)return m("Pas de connexion à ton compte pour l'instant.");m("Suppression…");
   try{const{error}=await sb.rpc("supprimer_mon_compte");if(error)throw error;try{localStorage.removeItem(window.DV_KEY)}catch(e){}await sb.auth.signOut().catch(()=>{});try{Object.keys(localStorage).filter(k=>/^sb-.*-auth-token$/.test(k)).forEach(k=>localStorage.removeItem(k))}catch(e){}location.replace("connexion.html#supprime")}
   catch(err){m(/supprimer_mon_compte|function/i.test(err.message||"")?"La suppression n'est pas encore activée sur le serveur.":"Suppression impossible : "+(err.message||"erreur"))}}}
})();
