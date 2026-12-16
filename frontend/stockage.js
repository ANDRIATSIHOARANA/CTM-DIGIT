// Où sont rangées les demandes des clients.
// 1. "serveur" : le petit serveur Django du dossier serveur/ (vraie utilisation).
// 2. "claude"  : la base de la page de démonstration publiée sur claude.ai.
// 3. "local"   : ce téléphone seulement (secours, pour essayer sans rien installer).

const CLE_LOCALE = "mesure_demandes_v1", CLE_CAL = "mesure_calibration_v1";

function cookie(nom) {
  const m = document.cookie.match(new RegExp("(?:^|; )" + nom + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]) : "";
}

const serveur = (base) => {
  const api = async (chemin, opts = {}) => {
    const r = await fetch(base + chemin, {
      credentials: "same-origin",
      ...opts,
      headers: { "Content-Type": "application/json", "X-CSRFToken": cookie("csrftoken"), ...(opts.headers || {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error("connexion"), { code: 401 });
    if (!r.ok) throw new Error("Erreur du serveur (" + r.status + ")");
    return r.status === 204 ? null : r.json();
  };
  return {
    mode: "serveur",
    libelle: "Serveur du tailleur",
    besoinConnexion: true,
    etat: () => api("/api/etat"),
    connexion: (utilisateur, mot_de_passe) => api("/api/connexion", { method: "POST", body: { utilisateur, mot_de_passe } }),
    deconnexion: () => api("/api/deconnexion", { method: "POST" }),
    ajouter: (d) => api("/api/demandes", { method: "POST", body: d }),
    lister: () => api("/api/demandes"),
    lire: (id) => api("/api/demandes/" + encodeURIComponent(id)),
    maj: (id, patch) => api("/api/demandes/" + encodeURIComponent(id), { method: "PATCH", body: patch }),
    supprimer: (id) => api("/api/demandes/" + encodeURIComponent(id), { method: "DELETE" }),
    lireCalibration: () => api("/api/calibration"),
    ecrireCalibration: (cal) => api("/api/calibration", { method: "PUT", body: cal }),
  };
};

const claudeDb = (db) => {
  const col = () => db.collection("demandes");
  const lister = async () => {
    const s = await col().get();
    return s.docs.map(x => ({ ...x.data(), id: x.id })).sort((a, b) => (b.cree || "").localeCompare(a.cree || ""));
  };
  return {
    mode: "claude",
    libelle: "Page de démonstration (claude.ai)",
    besoinConnexion: false,
    etat: async () => ({ ok: true, tailleur: true }),
    ajouter: async (d) => {
      const id = "D" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await db.doc("demandes/" + id).set({ ...d, id });
      return { id };
    },
    lister,
    lire: async (id) => { const s = await db.doc("demandes/" + id).get(); return s.exists ? { ...s.data(), id } : null; },
    maj: async (id, patch) => { await db.doc("demandes/" + id).update(patch); return { id }; },
    supprimer: async (id) => { await db.doc("demandes/" + id).delete(); return null; },
    lireCalibration: async () => { const s = await db.doc("reglages/calibration").get(); return s.exists ? s.data() : null; },
    ecrireCalibration: async (cal) => { await db.doc("reglages/calibration").set(cal); return cal; },
  };
};

const local = () => {
  const lireTout = () => { try { return JSON.parse(localStorage.getItem(CLE_LOCALE) || "[]"); } catch { return []; } };
  const ecrireTout = (l) => { try { localStorage.setItem(CLE_LOCALE, JSON.stringify(l)); } catch (e) { throw new Error("Mémoire du téléphone pleine : supprimez d'anciennes demandes."); } };
  return {
    mode: "local",
    libelle: "Ce téléphone seulement",
    besoinConnexion: false,
    etat: async () => ({ ok: true, tailleur: true }),
    ajouter: async (d) => { const l = lireTout(); const id = "D" + Date.now().toString(36); l.unshift({ ...d, id }); ecrireTout(l); return { id }; },
    lister: async () => lireTout(),
    lire: async (id) => lireTout().find(x => x.id === id) || null,
    maj: async (id, patch) => { const l = lireTout(); const i = l.findIndex(x => x.id === id); if (i >= 0) { l[i] = { ...l[i], ...patch }; ecrireTout(l); } return { id }; },
    supprimer: async (id) => { ecrireTout(lireTout().filter(x => x.id !== id)); return null; },
    lireCalibration: async () => { try { return JSON.parse(localStorage.getItem(CLE_CAL) || "null"); } catch { return null; } },
    ecrireCalibration: async (cal) => { try { localStorage.setItem(CLE_CAL, JSON.stringify(cal)); } catch {} return cal; },
  };
};

let choisi = null;
export async function stockage() {
  if (choisi) return choisi;
  // 1. Serveur Django à la même adresse ?
  try {
    const r = await fetch("api/etat", { credentials: "same-origin" });
    if (r.ok && (r.headers.get("content-type") || "").includes("json")) {
      const base = new URL("api/etat", location.href).pathname.replace(/\/api\/etat$/, "");
      return (choisi = serveur(base));
    }
  } catch {}
  // 2. Base de la page claude.ai ?
  if (window.claude && typeof window.claude.use === "function") {
    const db = await Promise.race([window.claude.use("db"), new Promise(r => setTimeout(() => r(null), 12000))]).catch(() => null);
    if (db) return (choisi = claudeDb(db));
  }
  // 3. Ce téléphone
  return (choisi = local());
}
