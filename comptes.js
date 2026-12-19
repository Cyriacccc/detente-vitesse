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
  ["sem","vue"].forEach(k=>{if(R[k]||L[k])o[k]={...(R[k]||{}),...(L[k]||{})}});if(!L.actif&&R.actif)o.actif=R.actif;return o}
 const msg=t=>{const e=document.getElementById("dvSync");if(e)e.textContent=t};
 async function envoyer(S){if(!sb||!pret)return;const j=JSON.stringify(S);if(j===dernierEnvoi)return;
  const{error}=await sb.from("donnees").upsert({user_id:uid,data:JSON.parse(j),maj:new Date().toISOString()});
  if(error){msg("Sauvegarde en ligne impossible pour l'instant. Tes séances restent sur cet appareil.");return}dernierEnvoi=j;msg("Séances sauvegardées dans ton compte.")}
 window.DV_push=S=>{attente=S;clearTimeout(minuteur);minuteur=setTimeout(()=>{envoyer(attente)},1500)};
 addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&attente){clearTimeout(minuteur);envoyer(attente)}});
 window.DV_deconnexion=async()=>{try{if(attente)await envoyer(attente);await sb?.auth.signOut()}catch(e){}try{localStorage.removeItem(tk)}catch(e){}location.replace("connexion.html")};
 addEventListener("load",async()=>{try{
  sb=supabase.createClient(C.url,C.cle);
  sb.auth.onAuthStateChange(ev=>{if(ev==="SIGNED_OUT")location.replace("connexion.html")});
  const{data:s}=await sb.auth.getSession();if(!s.session)return location.replace("connexion.html");
  const{data,error}=await sb.from("donnees").select("data").eq("user_id",uid).maybeSingle();if(error)throw error;
  const L=lit(),R=(data&&data.data)||{},F=fusion(L,R),jF=JSON.stringify(F);pret=true;dernierEnvoi=JSON.stringify(R);
  if(jF!==JSON.stringify(L)){localStorage.setItem(KEY,jF);if(!sessionStorage.getItem("dv-recharge")){sessionStorage.setItem("dv-recharge","1");return location.reload()}}
  sessionStorage.removeItem("dv-recharge");if(jF!==dernierEnvoi)envoyer(F);else msg("Séances sauvegardées dans ton compte.")
 }catch(e){msg("Connexion à ton compte impossible pour l'instant. Tes séances restent sur cet appareil.")}});
})();
