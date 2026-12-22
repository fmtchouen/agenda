// Connexion à Supabase : écran de connexion, lecture, écriture, mises à jour entre appareils.
{
const cfg = window.AGENDA_CONFIG || {}, okCfg = /^(https:\/\/|http:\/\/localhost)/.test(cfg.url || '') && (cfg.key || '').length > 20 && !/^COLLE/.test(cfg.key) && !/^sb_secret_/.test(cfg.key);
const AUTH = 'agenda-connexion';
let sb = null, subs = {}, writes = 0, epoch = 0, running = false, again = false;
if (okCfg && window.supabase) sb = supabase.createClient(cfg.url.trim().replace(/\/+$/, ''), cfg.key.trim(), { auth: { storageKey: AUTH, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

const css = document.createElement('style');
css.textContent = `#gate{position:fixed;inset:0;z-index:20;overflow:auto;display:grid;place-items:center;padding:max(24px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));background:linear-gradient(var(--s0),var(--s1))}
#gate form{width:min(380px,100%);background:var(--card);color:var(--ink);border-radius:30px;padding:26px 22px;box-shadow:0 10px 40px #45142a33;text-align:center}
#gate img{width:92px;height:92px;border-radius:24px;margin-bottom:12px}#gate label{display:block;text-align:left;font-weight:800;margin:14px 0 5px}#gate .pri{width:100%;margin-top:18px}#gate p{margin-top:8px}`;
document.head.append(css);

const wait = ms => new Promise(r => setTimeout(r, ms));
const known = () => { try { return !!localStorage.getItem(AUTH) } catch { return false } };
const french = e => /invalid login/i.test(e?.message || '') ? 'E-mail ou mot de passe incorrect.' : e?.status === 429 ? 'Trop d’essais. Attends quelques minutes.' : /fetch|network|load failed/i.test(e?.message || '') || !navigator.onLine ? 'Pas de connexion internet, ou agenda en pause.' : 'La connexion a échoué. Réessaie dans un instant.';

function gate(html, onSubmit) {
  return new Promise(done => {
    const g = document.createElement('div'); g.id = 'gate'; g.innerHTML = `<form novalidate><img src="icone-192.png" alt="">${html}<p class="err" role="alert"></p></form>`; document.body.append(g);
    const f = g.querySelector('form'), err = g.querySelector('.err');
    g.querySelector('[data-close]')?.addEventListener('click', () => { g.remove(); done(false) });
    f.addEventListener('submit', async e => {
      e.preventDefault(); e.stopPropagation(); const b = f.querySelector('.pri'); b.disabled = true; err.textContent = 'Un instant…';
      const m = await onSubmit(f).catch(french); b.disabled = false;
      if (m) err.textContent = m; else { g.remove(); done(true) }
    });
  });
}
const login = () => gate(`<h2>L’agenda d’Elsy</h2><p class="dim">Connecte-toi pour retrouver ton jardin.</p><label for="g-mail">E-mail</label><input id="g-mail" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false"><label for="g-pass">Mot de passe</label><input id="g-pass" name="password" type="password" autocomplete="current-password"><button class="pri">Entrer</button>`, async f => {
  const email = f.email.value.trim(), password = f.password.value; if (!email || !password) return 'Remplis les deux cases.';
  const { error } = await sb.auth.signInWithPassword({ email, password }); return error ? french(error) : '';
});

async function session() {
  for (;;) {
    const { data } = await sb.auth.getSession().catch(() => ({ data: {} }));
    if (data?.session) return;
    if (known()) { await wait(5000); continue }   // déjà connectée, mais sans réseau : l'agenda reste utilisable
    await login();
  }
}
async function fetchAll() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('items').select('coll,id,data').order('coll').order('id').range(from, from + 999);
    if (error) throw error; rows.push(...data); if (data.length < 1000) return rows;
  }
}
async function refresh() {
  if (running) { again = true; return } running = true;
  try {
    do {
      again = false; if (writes) { await wait(250); again = true; continue }
      const e = epoch, rows = await fetchAll();
      if (writes || e !== epoch) { again = true; continue }   // une écriture a eu lieu pendant la lecture : on relit
      for (const c in subs) subs[c]({ metadata: { fromCache: false }, docs: rows.filter(r => r.coll === c).map(r => ({ id: r.id, data: () => r.data })) });
    } while (again);
  } catch { /* hors ligne : on réessaiera */ }
  running = false;
}
async function write(op) { writes++; try { const { error } = await op(); if (error) throw { code: 'unavailable', message: error.message } } finally { writes--; epoch++ } }

window.agendaCloud = {
  async connect(say) {
    if (!sb) { say('Configuration à terminer : complète le fichier config.js.'); await gate('<h2>Presque prêt</h2><p>Il reste à compléter le fichier config.js avec l’adresse et la clé publishable du projet Supabase.</p><button type="button" class="pri" data-close>Regarder l’agenda sans compte</button>', async () => ''); return null }
    await session();
    sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.reload() });
    if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
    const pi = () => this.pushInit().catch(() => {}); setTimeout(pi, 600);
    let t; const soon = () => { clearTimeout(t); t = setTimeout(refresh, 300) };
    setTimeout(refresh, 0);
    sb.channel('agenda').on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, soon).subscribe();
    addEventListener('online', soon); document.addEventListener('visibilitychange', () => { if (!document.hidden) { soon(); pi() } });
    setInterval(() => { if (!document.hidden) refresh() }, 45000);
    return {
      doc: p => { const [coll, id] = p.split('/'); return {
        set: data => write(() => sb.from('items').upsert({ coll, id, data, updated_at: new Date().toISOString() }, { onConflict: 'user_id,coll,id' })),
        delete: () => write(() => sb.from('items').delete().eq('coll', coll).eq('id', id)) } },
      collection: c => ({ onSnapshot(cb) { subs[c] = cb } })
    };
  },
  // ----- Notifications -----
  pushState: 'setup',
  async pushInit() {
    const set = v => { if (this.pushState !== v) { this.pushState = v; window.agendaRefresh?.() } };
    const { data: key, error } = await sb.rpc('cle_notifications');
    if (error || !key) return set('setup');
    this.key = key;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return set('install');
    if (Notification.permission === 'denied') return set('denied');
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') { const { error } = await this.saveSub(sub); return set(error ? 'off' : 'on') }
    set('off');
  },
  saveSub(sub) { const j = sub.toJSON(); return sb.rpc('abonner', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }) },
  async pushOn() {
    try {
      if (await Notification.requestPermission() !== 'granted') { this.pushState = Notification.permission === 'denied' ? 'denied' : 'off'; return 'Notifications non autorisées' }
      const b = atob(this.key.replace(/-/g, '+').replace(/_/g, '/')), reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(b, c => c.charCodeAt(0)) });
      const { error } = await this.saveSub(sub); if (error) return 'L’activation a échoué. Vérifie ta connexion.';
      this.pushState = 'on'; return '';
    } catch { return 'L’activation a échoué. Ferme et rouvre l’agenda, puis réessaie.' }
  },
  async pushOff() {
    try { const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (sub) { await sb.from('abonnements').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe() } } catch {}
    this.pushState = 'off';
  },
  async pushTest() { const { error } = await sb.from('rappels').insert({ cle: 'essai.' + Date.now(), a: new Date().toISOString(), titre: 'Ça marche !', texte: 'Tes rappels arriveront ici.' }); return error ? 'L’essai n’est pas parti. Vérifie ta connexion.' : '' },
  async setReminders(liste) { if (!this.key) return false; const { error } = await sb.rpc('poser_rappels', { liste }); return !error },
  async password(toast) {
    const ok = await gate('<h2>Nouveau mot de passe</h2><label for="g-new">Au moins 8 caractères</label><input id="g-new" name="nouveau" type="password" autocomplete="new-password"><button class="pri">Enregistrer</button><button type="button" class="lnk" data-close style="margin-top:8px">Annuler</button>', async f => {
      const v = f.nouveau.value; if (v.length < 8) return 'Il faut au moins 8 caractères.';
      const { error } = await sb.auth.updateUser({ password: v }); return error ? (/different/i.test(error.message) ? 'Choisis un mot de passe différent de l’ancien.' : french(error)) : '';
    });
    if (ok) toast('Mot de passe changé');
  },
  async logout() { if (this.pushState === 'on') await this.pushOff(); try { await sb?.auth.signOut({ scope: 'local' }) } catch {} try { localStorage.removeItem(AUTH) } catch {} location.reload() }
};
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');
}
