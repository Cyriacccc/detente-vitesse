// DupFit : envoi des notifications (rappels de séance et de nutrition).
// Appelé toutes les 10 minutes par pg_cron (Supabase) avec l'en-tête x-rappels. Aucune clé secrète ici :
// le mot de passe arrive avec l'appel, et la fonction rappels_dus (supabase.sql) ne répond qu'avec le bon mot de passe.
import * as webpush from "web-push";

const SB_URL = process.env.SUPABASE_URL || "https://wmefikjvmqealolnunez.supabase.co";
const SB_CLE = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_L2pzhWr0X02KDjq2Kn6Icw_0nS7TESD";
const rpc = (f, corps) => fetch(SB_URL + "/rest/v1/rpc/" + f, { method: "POST", headers: { apikey: SB_CLE, "content-type": "application/json" }, body: JSON.stringify(corps) });
const json = (res, code, obj) => res.status(code).json(obj);

export default async function handler(req, res) {
  const secret = String(req.headers["x-rappels"] || "");
  if (req.method !== "POST" || !/^[0-9a-f]{64}$/.test(secret)) return json(res, 401, { erreur: "auth" });
  const r = await rpc("rappels_dus", { p_secret: secret }).catch(() => null);
  if (!r || !r.ok) { console.error("DupFit rappels : refusé ou indisponible", r?.status); return json(res, 403, { erreur: "refuse" }); }
  const d = await r.json();
  const envois = Array.isArray(d?.envois) ? d.envois : [];
  if (!envois.length) return json(res, 200, { envoyes: 0 });
  webpush.setVapidDetails("https://dupfit.vercel.app", d.pub, d.priv);
  let ok = 0;
  await Promise.all(envois.map(async e => {
    try {
      await webpush.sendNotification({ endpoint: e.endpoint, keys: { p256dh: e.p256dh, auth: e.auth } },
        JSON.stringify({ titre: e.titre, corps: e.corps, url: e.url }), { TTL: 3600, urgency: "high" });
      ok++;
    } catch (x) {
      if (x?.statusCode === 404 || x?.statusCode === 410) await rpc("push_oublier", { p_secret: secret, p_endpoint: e.endpoint }).catch(() => {});
      else console.error("DupFit rappels : envoi impossible", x?.statusCode, String(x?.body || x?.message || "").slice(0, 200));
    }
  }));
  return json(res, 200, { envoyes: ok, total: envois.length });
}
