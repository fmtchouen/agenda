// @ts-nocheck
// Fonction Supabase « rappels » : envoie les notifications de l'agenda.
// Rien à configurer : elle crée elle-même ses clés et lit les rappels dans la base.
// Réglage nécessaire : « Verify JWT » désactivé (l'appel est protégé par un secret interne).
import postgres from "npm:postgres@3.4.5";

const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...l: Uint8Array[]) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
const EC = { name: "ECDH", namedCurve: "P-256" };

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
// Chiffrement du message pour l'appareil (RFC 8291) : seul le téléphone peut le lire
async function encrypt(text: string, p256dh: string, auth: string) {
  const ua = raw(p256dh), me = await crypto.subtle.generateKey(EC, true, ["deriveBits"]) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", me.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, EC, false, []) }, me.privateKey, 256));
  const ikm = await hkdf(raw(auth), shared, cat(enc.encode("WebPush: info\0"), ua, pub), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, body);
}
async function vapid(endpoint: string, pub: string, jwk: JsonWebKey) {
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const p = b64(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." + b64(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: "https://fmtchouen.github.io/agenda/" })));
  return `vapid t=${p}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(p)))}, k=${pub}`;
}
const known = (u: string) => /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(new URL(u).hostname);

Deno.serve(async (req) => {
  const given = req.headers.get("x-agenda-secret");
  if (!given) return Response.json({ pret: true });
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
  try {
    const read = async () => Object.fromEntries((await sql`select cle, valeur from private.reglages`).map((r) => [r.cle, r.valeur]));
    let cfg = await read();
    if (!cfg.secret || given !== cfg.secret) return Response.json({ erreur: "refusé" }, { status: 401 });
    if (!cfg.vapid_public) {
      const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
      const pub = b64(await crypto.subtle.exportKey("raw", k.publicKey)), prv = JSON.stringify(await crypto.subtle.exportKey("jwk", k.privateKey));
      // une seule requête : les deux clés vont toujours ensemble
      await sql`insert into private.reglages (cle, valeur) select * from (values ('vapid_public', ${pub}::text), ('vapid_prive', ${prv}::text)) v(cle, valeur) where not exists (select 1 from private.reglages where cle = 'vapid_public') on conflict do nothing`;
      cfg = await read();
    }
    const due = await sql`update public.rappels set envoye = true where not envoye and a <= now() returning user_id, cle, a, titre, texte`;
    let sent = 0, failed = 0;
    for (const r of due) {
      if (Date.now() - new Date(r.a).getTime() > 6 * 3600e3) continue; // trop tard pour être utile
      const text = JSON.stringify({ web_push: 8030, notification: { title: r.titre, body: r.texte, tag: r.cle, navigate: "https://fmtchouen.github.io/agenda/" } });
      for (const d of await sql`select endpoint, p256dh, auth from public.abonnements where user_id = ${r.user_id}`) {
        try {
          if (!known(d.endpoint)) continue;
          const res = await fetch(d.endpoint, { method: "POST", headers: { Authorization: await vapid(d.endpoint, cfg.vapid_public, JSON.parse(cfg.vapid_prive)), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "21600", Urgency: "high" }, body: await encrypt(text, d.p256dh, d.auth) });
          if (res.ok) sent++; else { failed++; console.error("envoi refusé", res.status, (await res.text()).slice(0, 200)); }
          if (res.status === 404 || res.status === 410) await sql`delete from public.abonnements where endpoint = ${d.endpoint}`;
        } catch (e) { failed++; console.error("envoi impossible", String(e)); }
      }
    }
    return Response.json({ rappels: due.length, envoyes: sent, echecs: failed });
  } catch (e) { console.error(String(e)); return Response.json({ erreur: "interne" }, { status: 500 }); }
  finally { await sql.end({ timeout: 2 }); }
});
