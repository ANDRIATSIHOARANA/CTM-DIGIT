import * as M from "./mesure.js";
import { stockage } from "./stockage.js";

const VERSION_ALGO = "v2-photo-anthropometrie-2026-12-17";
const JOURS_PHOTOS = 90; // HYPOTHÈSE : durée de conservation des photos, à fixer avec le tailleur
const app = document.getElementById("app");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cm = (v) => (typeof v === "number" && isFinite(v)) ? v.toFixed(1).replace(".", ",") : "—";
const num = (s) => { const v = parseFloat(String(s ?? "").replace(",", ".")); return isFinite(v) ? v : NaN; };
const $ = (s) => app.querySelector(s);
const date = (iso) => { try { return new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }); } catch { return ""; } };

let S = null;           // stockage
let cal = null;         // correction apprise
let client = nouveauClient();
function nouveauClient() {
  return { etape: 1, accord: false, garderPhotos: false, nom: "", tel: "", taille: "", poids: "", coupe: "classique", vetement: "veste et pantalon",
    face: null, profil: null, resultat: null, manuel: {}, envoye: null };
}

// ---------------- Démarrage ----------------
(async () => {
  route();
  window.addEventListener("hashchange", route);
  S = await stockage();
  document.getElementById("mode").textContent = "Données : " + S.libelle;
  try { cal = await S.lireCalibration(); } catch { cal = null; }
  route();
})();

function route() {
  const h = location.hash.replace("#", "") || "accueil";
  if (h === "client") return ecranClient();
  if (h === "tailleur") return ecranTailleur();
  return ecranAccueil();
}

function ecranAccueil() {
  app.innerHTML = `
  <section class="hero accueil-hero">
    <div class="hero-texte">
      <p class="eyebrow">CTM-DIGITALISER · INNOVATION SUR MESURE</p>
      <h1>Votre prise de mesure,<br>directement depuis chez vous</h1>
      <p class="hero-copy">Plus besoin de mètre ruban ni de tiers. Notre outil à caméra réalise vos mesures en quelques minutes, avec la précision d'un professionnel.</p>
      <div class="hero-etapes"><span>1. Prenez une photo</span><span>2. Photo de face</span><span>3. Photo de profil</span></div>
      <button class="cta-or" id="aller-client">Commencer la prise de mesure</button>
      <p class="assurance">Solution confidentielle · Résultat vérifié par le tailleur</p>
    </div>
    <div class="visuel-mesure" aria-label="Aperçu de la prise de mesure">
      <div class="visuel-haut"><span>Capture en direct</span><span class="statut">Cadre valide</span></div>
      <div class="visuel-corps">
        <div class="cadre-silhouette">
          <svg viewBox="0 0 120 220" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="60" cy="22" r="13"/><path d="M60 38v70M38 46h44M38 46l-14 56M82 46l14 56M60 108l-16 100M60 108l16 100"/><path d="M60 38l-22 8M60 38l22 8M60 108l-22 0M60 108l22 0" stroke="#d7b86a"/></g></svg>
        </div>
        <div class="mesures-apercu">
          <p><span>Carrure</span><b>46,5 cm</b></p>
          <p><span>Poitrine</span><b>102,3 cm</b></p>
          <p><span>Taille</span><b>88,0 cm</b></p>
          <p><span>Bassin</span><b>104,0 cm</b></p>
        </div>
      </div>
    </div>
  </section>
  <div class="choix accueil-actions">
    <button id="aller-client-secondaire"><span><b>Je suis client</b>Me faire mesurer en quelques minutes</span></button>
    <button class="sec" id="aller-tailleur"><span><b>Espace tailleur</b>Relire, corriger et valider les mesures</span></button>
  </div>`;
  $("#aller-client").onclick = () => { client = nouveauClient(); location.hash = "client"; };
  $("#aller-client-secondaire").onclick = () => { client = nouveauClient(); location.hash = "client"; };
  $("#aller-tailleur").onclick = () => { location.hash = "tailleur"; };
  const entree = $("#entree-mesure"); if (entree) entree.onclick = () => { client = nouveauClient(); location.hash = "client"; };
}

// ---------------- Parcours client ----------------
function barre(n) {
  return `<div class="etapes" aria-label="Étape ${n} sur 6">${[1, 2, 3, 4, 5, 6].map(i => `<span class="${i < n ? "f" : i === n ? "c" : ""}"></span>`).join("")}</div>`;
}
function aller(n) { client.etape = n; ecranClient(); window.scrollTo(0, 0); }

function ecranClient() {
  const c = client;
  if (c.envoye) return ecranEnvoye();
  ({ 1: etapeConsentement, 2: etapeInfos, 3: etapePreparation, 4: () => etapePhoto("face"), 5: () => etapePhoto("profil"), 6: etapeResultat })[c.etape]();
}

function etapeConsentement() {
  app.innerHTML = barre(1) + `
  <h2>Avant de commencer</h2>
  <div class="carte">
    <p><b>Ce que fait l'application.</b> Elle analyse vos deux photos <b>dans votre téléphone</b> pour estimer vos mesures. Les photos ne sont pas envoyées pour le calcul.</p>
    <p><b>Ce qui est envoyé au tailleur.</b> Votre nom, votre numéro de téléphone, votre taille, votre poids et les mesures estimées. Rien d'autre, sauf si vous cochez la deuxième case.</p>
    <p><b>Vos droits.</b> Vous pouvez demander au tailleur de voir, corriger ou supprimer vos données à tout moment (loi malgache n° 2014-038 sur les données personnelles).</p>
  </div>
  <label class="case"><input type="checkbox" id="accord" ${client.accord ? "checked" : ""}>
    <span>J'accepte que mes mesures, ma taille, mon poids et mes coordonnées soient envoyés au tailleur pour la confection de mes vêtements. <b>(obligatoire)</b></span></label>
  <label class="case"><input type="checkbox" id="garder" ${client.garderPhotos ? "checked" : ""}>
    <span>J'accepte d'envoyer aussi une petite copie de mes photos, gardée <b>${JOURS_PHOTOS} jours</b> au maximum, pour que le tailleur vérifie les mesures et améliore l'outil. <b>(facultatif)</b></span></label>
  <div class="actions"><button class="sec" id="ret">Retour</button><button id="suite" ${client.accord ? "" : "disabled"}>Continuer</button></div>`;
  $("#accord").onchange = (e) => { client.accord = e.target.checked; $("#suite").disabled = !client.accord; };
  $("#garder").onchange = (e) => { client.garderPhotos = e.target.checked; };
  $("#ret").onclick = () => { location.hash = "accueil"; };
  $("#suite").onclick = () => aller(2);
}

function etapeInfos() {
  const c = client;
  app.innerHTML = barre(2) + `
  <h2>Vos informations</h2>
  <form id="f" novalidate>
    <label for="nom">Nom et prénom</label><input id="nom" autocomplete="name" value="${esc(c.nom)}" required>
    <label for="tel">Téléphone (pour que le tailleur vous rappelle)</label><input id="tel" type="tel" autocomplete="tel" inputmode="tel" value="${esc(c.tel)}">
    <label for="taille">Taille en cm, mesurée pieds nus</label><input id="taille" inputmode="decimal" placeholder="ex. 172" value="${esc(c.taille)}">
    <p class="aide">Très important : toutes les longueurs sont calculées à partir de votre taille. Mesurez-la contre un mur, sans chaussures.</p>
    <label for="poids">Poids en kg</label><input id="poids" inputmode="decimal" placeholder="ex. 70" value="${esc(c.poids)}">
    <p class="aide">Le poids aide à mieux estimer les tours (poitrine, taille, hanches).</p>
    <label for="sexe">Sexe</label><select id="sexe" disabled><option>Homme</option></select>
    <p class="aide">Cette première version mesure seulement les hommes adultes.</p>
    <label for="vet">Vêtement</label><select id="vet">${["veste et pantalon", "veste", "pantalon"].map(v => `<option ${v === c.vetement ? "selected" : ""}>${v}</option>`).join("")}</select>
    <label for="coupe">Coupe préférée</label><select id="coupe">${[["ajustée", "Ajustée (près du corps)"], ["classique", "Classique"], ["confort", "Confort (ample)"]].map(([v, t]) => `<option value="${v}" ${v === c.coupe ? "selected" : ""}>${t}</option>`).join("")}</select>
    <div id="err"></div>
    <div class="actions"><button type="button" class="sec" id="ret">Retour</button><button id="suite">Continuer</button></div>
  </form>`;
  $("#ret").onclick = () => aller(1);
  $("#f").onsubmit = (e) => {
    e.preventDefault();
    Object.assign(c, { nom: $("#nom").value.trim(), tel: $("#tel").value.trim(), taille: $("#taille").value.trim(), poids: $("#poids").value.trim(), vetement: $("#vet").value, coupe: $("#coupe").value });
    const t = num(c.taille), p = num(c.poids), err = [];
    if (!c.nom) err.push("Indiquez votre nom.");
    if (!(t >= 130 && t <= 220)) err.push("La taille doit être en centimètres, entre 130 et 220 (ex. 172).");
    if (!(p >= 35 && p <= 200)) err.push("Le poids doit être en kilos, entre 35 et 200 (ex. 70).");
    if (err.length) { $("#err").innerHTML = err.map(x => `<div class="alerte">${esc(x)}</div>`).join(""); return; }
    aller(3);
    M.chargerDetecteur().catch(() => {}); // on commence à charger le modèle pendant la lecture des consignes
  };
}

const SILHOUETTE_FACE = `<svg viewBox="0 0 120 220" aria-hidden="true"><g fill="none" stroke="#e6f5c8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
<circle cx="60" cy="22" r="13" fill="#e6f5c8" stroke="none"/><path d="M60 38v70M38 46h44M38 46l-14 56M82 46l14 56M60 108l-16 100M60 108l16 100"/></g></svg>`;
const SILHOUETTE_PROFIL = `<svg viewBox="0 0 120 220" aria-hidden="true"><g fill="none" stroke="#e6f5c8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
<circle cx="62" cy="22" r="13" fill="#e6f5c8" stroke="none"/><path d="M60 38v70M60 46l2 58M60 108l-2 100M58 208h10"/></g></svg>`;

function etapePreparation() {
  app.innerHTML = barre(3) + `
  <h2>Préparez la photo</h2>
  <div class="poses"><figure>${SILHOUETTE_FACE}<figcaption>Photo 1 : de face, bras un peu écartés, jambes un peu écartées</figcaption></figure>
  <figure>${SILHOUETTE_PROFIL}<figcaption>Photo 2 : de côté, bras le long du corps</figcaption></figure></div>
  <ul class="liste">
    <li>Habits fins et près du corps (t-shirt, pantalon fin), <b>pieds nus</b>.</li>
    <li>Devant un mur ou un fond uni, bien éclairé.</li>
    <li>Une autre personne tient le téléphone <b>droit (vertical)</b>, à hauteur de votre taille, à environ <b>2,5 m</b>.</li>
    <li>Tout le corps doit être visible, de la tête aux pieds, avec un peu d'espace autour.</li>
    <li>Pas de mode « grand-angle » (0,5×) : gardez l'objectif normal.</li>
    <li>Même distance pour les deux photos.</li>
  </ul>
  <div class="actions"><button class="sec" id="ret">Retour</button><button id="suite">Je suis prêt</button></div>`;
  $("#ret").onclick = () => aller(2);
  $("#suite").onclick = () => aller(4);
}

// ---- Prise de photo (étapes 4 et 5) ----
let flux = null;
function arreterCamera() { if (flux) { flux.getTracks().forEach(t => t.stop()); flux = null; } window.removeEventListener("deviceorientation", surInclinaison); }
let inclinaison = null;
function surInclinaison(e) { if (e.beta !== null) inclinaison = { beta: e.beta, gamma: e.gamma }; }

function etapePhoto(type) {
  arreterCamera();
  const c = client, n = type === "face" ? 4 : 5, p = c[type];
  const titre = type === "face" ? "Photo 1 : de face" : "Photo 2 : de profil";
  const consigne = type === "face" ? "Debout, face au téléphone, bras un peu écartés du corps, jambes un peu écartées." : "Tournez-vous de côté (épaule vers le téléphone), bras le long du corps, regard droit devant.";
  app.innerHTML = barre(n) + `
  <h2>${titre}</h2>
  <p>${consigne}</p>
  <div id="zone">${p ? `<img class="photo" src="${p.controle}" alt="Photo analysée : silhouette en vert">
    ${p.problemes.length ? p.problemes.map(x => `<div class="alerte">${esc(x)}</div>`).join("") : `<div class="bon">Photo correcte : la personne est bien détectée.</div>`}` : ""}</div>
  <div id="cam" class="cache"></div>
  <div class="actions" id="boutons">
    <label class="btn ${p ? "sec" : ""}" style="margin:0">${p ? "Reprendre la photo" : "Prendre la photo"}<input type="file" accept="image/*" capture="environment" id="fichier" class="cache"></label>
    <button class="sec" id="direct">Caméra avec minuteur</button>
    <label class="btn sec" style="margin:0">Choisir dans la galerie<input type="file" accept="image/*" id="galerie" class="cache"></label>
  </div>
  <div class="actions"><button class="sec" id="ret">Retour</button><button id="suite" ${p ? "" : "disabled"}>${p && p.problemes.length ? "Continuer quand même" : "Continuer"}</button></div>`;
  const traiter = async (fichier) => {
    if (!fichier) return;
    $("#zone").innerHTML = `<div class="chargement"><div class="roue"></div><div id="msg">Analyse de la photo… (la première fois, le téléphone télécharge l'outil d'analyse, environ 25 Mo)</div></div>`;
    try {
      await M.chargerDetecteur();
      const canvas = await M.chargerPhoto(fichier);
      const det = M.detecter(canvas);
      const problemes = M.verifierPhoto(det, type);
      c[type] = { canvas, det, problemes, controle: M.imageControle(canvas, det, null, 520) };
      c.resultat = null;
    } catch (e) {
      console.error(e);
      $("#zone").innerHTML = `<div class="alerte">L'analyse n'a pas marché sur ce téléphone (${esc(e.message || e)}). Essayez avec un autre navigateur (Chrome) ou un autre téléphone.</div>`;
      return;
    }
    etapePhoto(type);
  };
  $("#fichier").onchange = (e) => traiter(e.target.files[0]);
  $("#galerie").onchange = (e) => traiter(e.target.files[0]);
  $("#direct").onclick = () => cameraDirecte(type, traiter);
  $("#ret").onclick = () => { arreterCamera(); aller(n - 1); };
  $("#suite").onclick = () => { arreterCamera(); aller(n + 1); };
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) $("#direct").classList.add("cache");
}

async function cameraDirecte(type, traiter) {
  const zone = $("#cam");
  try {
    flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  } catch (e) {
    zone.classList.remove("cache");
    zone.innerHTML = `<div class="alerte">La caméra n'est pas accessible ici. Utilisez le bouton « Prendre la photo ».</div>`;
    $("#direct").classList.add("cache");
    return;
  }
  try { if (typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch {}
  window.addEventListener("deviceorientation", surInclinaison);
  zone.classList.remove("cache");
  zone.innerHTML = `<div class="camera"><video playsinline muted autoplay></video>
    <svg class="guide" viewBox="0 0 100 100" preserveAspectRatio="none"><rect x="25" y="4" width="50" height="92" fill="none" stroke="#e6f5c8" stroke-width=".6" stroke-dasharray="2 2"/></svg>
    <div class="info" id="incl">Tenez le téléphone droit. Toute la personne doit être dans le cadre pointillé.</div><div class="compte cache" id="compte"></div></div>
    <div class="actions"><button id="declenche">Photo dans 10 secondes</button><button class="sec" id="fermer">Fermer la caméra</button></div>`;
  $("#zone").innerHTML = "";
  const video = zone.querySelector("video");
  video.srcObject = flux;
  const minuteur = setInterval(() => {
    if (!flux) return clearInterval(minuteur);
    const el = $("#incl");
    if (!el || !inclinaison) return;
    const ecart = Math.abs(90 - Math.abs(inclinaison.beta)), cote = Math.abs(inclinaison.gamma);
    const droit = ecart < 6 && cote < 6;
    el.textContent = droit ? "Téléphone bien droit ✓" : `Redressez le téléphone (penché de ${Math.round(Math.max(ecart, cote))}°)`;
    el.style.background = droit ? "rgba(31,138,76,.8)" : "rgba(255,111,89,.85)";
  }, 300);
  $("#fermer").onclick = () => { arreterCamera(); clearInterval(minuteur); zone.classList.add("cache"); zone.innerHTML = ""; };
  $("#declenche").onclick = async () => {
    $("#declenche").disabled = true;
    const ct = $("#compte"); ct.classList.remove("cache");
    for (let i = 10; i > 0; i--) { ct.textContent = i; await new Promise(r => setTimeout(r, 1000)); if (!flux) return; }
    ct.textContent = "";
    const cv = document.createElement("canvas");
    cv.width = video.videoWidth; cv.height = video.videoHeight;
    cv.getContext("2d").drawImage(video, 0, 0);
    arreterCamera(); clearInterval(minuteur);
    const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", 0.92));
    traiter(blob);
  };
}

// ---- Résultat (étape 6) ----
function plancheMensuration(r) {
  const carte = (index) => {
    const [cle, libelle, explication] = M.MESURES[index];
    return `<div class="mesure-plan"><span class="numero">${index + 1}</span><div><b>${esc(libelle)}</b><small>${esc(explication || "Mesure automatique")}</small></div><strong>${cm(r.corrigees[cle])} cm</strong></div>`;
  };
  return `<section class="plan-mensuration">
    <div class="plan-en-tete"><p>COSTARD MAISON · CTM-DIGITALISER</p><h3>SQUELETTE COMPLET DES MENSURATIONS</h3><span>12 mesures indispensables · Veste / Pantalon</span></div>
    <div class="plan-corps">
      <div class="liste-mesures gauche">${[0,1,2,3,4].map(carte).join("")}</div>
      <div class="silhouette-mensuration">
        <svg viewBox="0 0 220 520" role="img" aria-label="Silhouette technique avec 12 points de mensuration"><g fill="none" stroke="#d7b86a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="110" cy="38" r="25"/><path d="M110 64v105M78 82h64M78 82l-26 145M142 82l26 145M110 169l-36 220M110 169l36 220M74 389l-20 92M146 389l20 92M54 481l24 0M166 481l-24 0"/>
          <path d="M82 90l28 22 28-22M52 227l58 18 58-18M70 169l40 58 40-58M58 275l52 20 52-20M74 389l36-34 36 34" stroke="#8fa89e"/>
          <g fill="#d7b86a" stroke="none"><circle cx="82" cy="108" r="4"/><circle cx="138" cy="108" r="4"/><circle cx="110" cy="82" r="4"/><circle cx="52" cy="227" r="4"/><circle cx="168" cy="227" r="4"/><circle cx="74" cy="169" r="4"/><circle cx="146" cy="169" r="4"/><circle cx="58" cy="275" r="4"/><circle cx="162" cy="275" r="4"/><circle cx="74" cy="389" r="4"/><circle cx="146" cy="389" r="4"/><circle cx="110" cy="481" r="4"/></g>
        </g></svg>
      </div>
      <div class="liste-mesures droite">${[5,6,7,8,9,10,11].map(carte).join("")}</div>
    </div>
  </section>`;
}

function etapeResultat() {
  const c = client;
  if (!c.face || !c.profil) return aller(!c.face ? 4 : 5);
  if (!c.resultat) {
    const t = num(c.taille), p = num(c.poids);
    const r = M.mesurer(c.face.det, c.profil.det, t);
    const corrigees = {};
    for (const [k] of M.MESURES) corrigees[k] = M.appliquerCorrection(k, r.mesures[k], t, p, cal);
    r.corrigees = corrigees;
    r.controleFace = M.imageControle(c.face.canvas, c.face.det, r.face, 480);
    r.controleProfil = M.imageControle(c.profil.canvas, c.profil.det, r.profil, 480);
    c.resultat = r;
  }
  const r = c.resultat;
  const avecCal = cal && cal.mesures && Object.keys(cal.mesures).length;
  app.innerHTML = barre(6) + `
  <h2>Vos mesures estimées</h2>
  <p>Confiance : <span class="badge ${r.confiance === "élevée" ? "" : r.confiance}">${esc(r.confiance)}</span></p>
  ${r.alertes.length ? `<details class="carte"><summary>Pourquoi ? (${r.alertes.length} remarque${r.alertes.length > 1 ? "s" : ""})</summary>${r.alertes.map(a => `<div class="alerte">${esc(a)}</div>`).join("")}</details>` : ""}
  ${r.confiance === "faible" ? `<div class="alerte">La confiance est faible. Le mieux est de reprendre les photos en suivant les consignes. Vous pouvez aussi envoyer quand même : le tailleur vous appellera pour vérifier.</div>` : ""}
  ${plancheMensuration(r)}
  <div class="carte"><table><thead><tr><th>Mesure</th><th>Estimation</th></tr></thead><tbody>
  ${M.MESURES.map(([k, lib, expl]) => `<tr><td>${lib}${expl ? `<div class="petit">${expl}</div>` : ""}</td><td class="n grandes">${cm(r.corrigees[k])} <span class="petit">cm</span></td></tr>`).join("")}
  </tbody></table>
  <p class="petit">${avecCal ? `Estimations corrigées avec les ${cal.n} clients déjà validés par le tailleur.` : "Estimations brutes : l'outil n'a pas encore appris des corrections du tailleur."} Ce sont des pré-mesures, le tailleur les vérifie.</p></div>
  <details class="carte"><summary>Vous avez un mètre ruban ? Ajoutez vos mesures (facultatif)</summary>
    <h3>Veste / Haut du corps</h3>
    <label for="m-carrure"><b>1. Carrure / Épaules</b></label>
    <p class="aide">Mesurer d'un bord de l'épaule à l'autre, en passant dans le dos. Une veste existante peut aider.</p>
    <input id="m-carrure" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.carrure ?? "")}">
    <label for="m-longueur_manche"><b>2. Manche</b></label>
    <p class="aide">Placer le mètre là où la manche rejoint le corps de la veste et mesurer jusqu'à la longueur souhaitée.</p>
    <input id="m-longueur_manche" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.longueur_manche ?? "")}">
    <label for="m-longueur_veste"><b>3. Longueur de veste</b></label>
    <p class="aide">Mesurer depuis l'extrémité supérieure de l'épaule, près du cou, jusqu'à la longueur souhaitée.</p>
    <input id="m-longueur_veste" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.longueur_veste ?? "")}">
    <label for="m-tour_poitrine"><b>4. Tour de poitrine</b></label>
    <p class="aide">Mesurer autour de la partie la plus large de la poitrine, sans gonfler le torse.</p>
    <input id="m-tour_poitrine" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.tour_poitrine ?? "")}">
    <label for="m-tour_ventre"><b>5. Ventre / Taille haute</b></label>
    <p class="aide">Mesurer autour de la partie la plus large du ventre.</p>
    <input id="m-tour_ventre" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.tour_ventre ?? "")}">
    <label for="m-tour_biceps"><b>6. Tour du biceps</b></label>
    <p class="aide">Mesurer autour de la partie la plus large du biceps.</p>
    <input id="m-tour_biceps" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.tour_biceps ?? "")}">
    <h3>Pantalon / Bas du corps</h3>
    <label for="m-tour_taille_pantalon"><b>7. Tour de taille pantalon</b></label>
    <p class="aide">Mesurer à l'endroit choisi pour porter le pantalon, ajusté sans serrer ni laisser trop de jeu.</p>
    <input id="m-tour_taille_pantalon" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.tour_taille_pantalon ?? "")}">
    <label for="m-tour_hanches"><b>8. Bassin / Fessiers</b></label>
    <p class="aide">Mesurer autour de la partie la plus large du bassin ou des fessiers.</p>
    <input id="m-tour_hanches" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.tour_hanches ?? "")}">
    <label for="m-tour_genou"><b>9. Tour du genou</b></label>
    <p class="aide">Mesurer autour de la rotule, ajusté, en laissant l'espace d'un doigt.</p>
    <input id="m-tour_genou" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.tour_genou ?? "")}">
    <label for="m-ouverture_jambe"><b>10. Bas de jambe / Ouverture</b></label>
    <p class="aide">Mesurer d'un côté à l'autre, puis multiplier cette mesure par 2.</p>
    <input id="m-ouverture_jambe" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.ouverture_jambe ?? "")}">
    <label for="m-tour_cuisse"><b>11. Tour de cuisse</b></label>
    <p class="aide">Repérer la partie la plus large de la cuisse puis mesurer autour.</p>
    <input id="m-tour_cuisse" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.tour_cuisse ?? "")}">
    <label for="m-longueur_pantalon"><b>12. Longueur de pantalon</b></label>
    <p class="aide">Mesurer depuis la taille jusqu'au sol ou jusqu'à la longueur souhaitée en portant vos chaussures.</p>
    <input id="m-longueur_pantalon" inputmode="decimal" placeholder="cm" value="${esc(c.manuel.longueur_pantalon ?? "")}">
  </details>
  <div id="err"></div>
  <div class="actions"><button class="sec" id="refaire">Reprendre les photos</button><button id="envoyer">Envoyer au tailleur</button></div>`;
  $("#refaire").onclick = () => { c.face = c.profil = c.resultat = null; aller(4); };
  $("#envoyer").onclick = async () => {
    const b = $("#envoyer"); b.disabled = true; b.textContent = "Envoi…";
    for (const [k] of M.MESURES) {
      const el = $("#m-" + k);
      if (el) {
        const v = num(el.value);
        if (isFinite(v)) c.manuel[k] = v;
        else delete c.manuel[k];
      }
    }
    const arrondi = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "number" && isFinite(v)).map(([k, v]) => [k, Math.round(v * 10) / 10]));
    const maintenant = new Date();
    const d = {
      cree: maintenant.toISOString(), statut: "nouvelle",
      nom: c.nom, telephone: c.tel, taille: num(c.taille), poids: num(c.poids), sexe: "homme", coupe: c.coupe, vetement: c.vetement,
      consentement: { mesures: true, photos: c.garderPhotos, date: maintenant.toISOString(), texte_version: "2026-12-16" },
      estimations: arrondi(r.mesures), corrigees: arrondi(r.corrigees), manuelles: c.manuel,
      confiance: r.confiance, alertes: r.alertes, version_algo: VERSION_ALGO, calibration_n: cal ? cal.n : 0,
      photos: c.garderPhotos ? { face: r.controleFace, profil: r.controleProfil, expire: new Date(maintenant.getTime() + JOURS_PHOTOS * 864e5).toISOString() } : null,
    };
    try {
      const res = await S.ajouter(d);
      c.envoye = { id: res.id, date: maintenant };
      c.face = c.profil = null; // on oublie les photos dans le téléphone
      ecranEnvoye();
    } catch (e) {
      b.disabled = false; b.textContent = "Envoyer au tailleur";
      $("#err").innerHTML = `<div class="alerte">L'envoi n'a pas marché : ${esc(e.message || e)}. Vérifiez la connexion internet et réessayez.</div>`;
    }
  };
}

function ecranEnvoye() {
  const c = client, r = c.resultat;
  const texte = `Mes mesures (estimées par photo, à vérifier) :\n` + M.MESURES.map(([k, lib]) => `${lib} : ${cm(r.corrigees[k])} cm`).join("\n") + `\nRéférence : ${c.envoye.id}`;
  app.innerHTML = `
  <section class="hero"><h1>C'est envoyé</h1><p>Le tailleur va relire vos mesures et vous appeler si besoin. Gardez votre référence : <b>${esc(c.envoye.id)}</b></p><div class="ruban" aria-hidden="true"></div></section>
  <p>Pour voir, corriger ou supprimer vos données, contactez le tailleur en donnant cette référence.</p>
  <div class="actions"><button class="sec" id="copier">Copier mes mesures</button><button id="fin">Terminer</button></div>
  <p id="copie" class="petit"></p>`;
  $("#copier").onclick = async () => { try { await navigator.clipboard.writeText(texte); $("#copie").textContent = "Copié."; } catch { $("#copie").textContent = texte; } };
  $("#fin").onclick = () => { client = nouveauClient(); location.hash = "accueil"; };
}

// ---------------- Espace tailleur ----------------
let ouverte = null;
async function ecranTailleur() {
  arreterCamera();
  if (!S) { app.innerHTML = `<div class="chargement"><div class="roue"></div><div>Connexion…</div></div>`; return; }
  if (S.besoinConnexion) {
    let etat = null;
    try { etat = await S.etat(); } catch {}
    if (!etat || !etat.tailleur) return ecranConnexion();
  }
  if (ouverte) return ecranDemande(ouverte);
  app.innerHTML = `<div class="chargement"><div class="roue"></div><div>Chargement des demandes…</div></div>`;
  let liste;
  try { liste = await S.lister(); } catch (e) { if (e.code === 401) return ecranConnexion(); app.innerHTML = `<div class="alerte">${esc(e.message)}</div>`; return; }
  await purgerPhotos(liste);
  const nv = liste.filter(d => d.statut !== "validée").length, val = liste.length - nv;
  const calTxt = cal && cal.n ? `Correction apprise sur ${cal.n} client${cal.n > 1 ? "s" : ""} validé${cal.n > 1 ? "s" : ""} (${Object.keys(cal.mesures || {}).length} mesures corrigées).` : "Pas encore de correction apprise : il faut au moins 5 clients validés.";
  app.innerHTML = `
  <h2>Espace tailleur</h2>
  <p><span class="grandes">${nv}</span> à relire · <span class="grandes">${val}</span> validée${val > 1 ? "s" : ""}</p>
  <input id="cherche" type="search" placeholder="Chercher un nom ou une référence" aria-label="Chercher">
  <div id="liste"></div>
  <div class="carte"><h3>Apprendre de vos corrections</h3><p>${calTxt}</p>
    <p class="petit">À partir de 5 clients validés, l'outil enlève l'écart moyen entre ses estimations et vos mesures. À partir de 15, il utilise aussi la taille et le poids.</p>
    <div class="actions"><button id="apprendre" ${val >= 5 ? "" : "disabled"}>Recalculer la correction</button><button class="sec" id="export">Exporter (tableur)</button>${S.mode === "serveur" ? `<button class="sec" id="deco">Se déconnecter</button>` : ""}</div>
    <p id="msg" class="petit"></p></div>
  ${S.mode === "local" ? `<p class="petit">Attention : en mode « ce téléphone seulement », le tailleur ne voit que les demandes faites sur ce même téléphone. Pour recevoir les demandes des clients, il faut installer le serveur (voir le mode d'emploi).</p>` : ""}`;
  const dessiner = () => {
    const q = $("#cherche").value.trim().toLowerCase();
    const l = liste.filter(d => !q || (d.nom || "").toLowerCase().includes(q) || String(d.id).toLowerCase().includes(q));
    $("#liste").innerHTML = l.length ? l.map(d => `<button class="dem" data-id="${esc(d.id)}"><span><b>${esc(d.nom || "Sans nom")}</b><br><span class="petit">${esc(date(d.cree))} · ${esc(d.taille)} cm · ${esc(d.poids)} kg</span></span>
      <span class="q"><span class="badge ${d.statut === "validée" ? "gris" : ""}">${esc(d.statut)}</span><br><span class="petit">confiance ${esc(d.confiance)}</span></span></button>`).join("") : `<p class="petit">Aucune demande pour l'instant.</p>`;
    app.querySelectorAll(".dem").forEach(b => b.onclick = () => { ouverte = b.dataset.id; ecranDemande(ouverte); window.scrollTo(0, 0); });
  };
  $("#cherche").oninput = dessiner;
  dessiner();
  $("#apprendre").onclick = async () => {
    const nouv = M.apprendreCorrection(liste);
    try { await S.ecrireCalibration(nouv); cal = nouv; $("#msg").textContent = `Correction recalculée sur ${nouv.n} clients validés.`; } catch (e) { $("#msg").textContent = "Erreur : " + e.message; }
  };
  $("#export").onclick = () => exporter(liste);
  if ($("#deco")) $("#deco").onclick = async () => { await S.deconnexion().catch(() => {}); ecranConnexion(); };
}

async function purgerPhotos(liste) {
  const maintenant = new Date().toISOString();
  for (const d of liste) {
    if (d.photos && d.photos.expire && d.photos.expire < maintenant) {
      try { await S.maj(d.id, { photos: null }); d.photos = null; } catch {}
    }
  }
}

function ecranConnexion() {
  app.innerHTML = `<h2>Espace tailleur</h2><form id="f" class="carte">
    <label for="u">Identifiant</label><input id="u" autocomplete="username">
    <label for="p">Mot de passe</label><input id="p" type="password" autocomplete="current-password">
    <div id="err"></div><div class="actions"><button>Se connecter</button></div></form>`;
  $("#f").onsubmit = async (e) => {
    e.preventDefault();
    try { await S.connexion($("#u").value, $("#p").value); ecranTailleur(); }
    catch { $("#err").innerHTML = `<div class="alerte">Identifiant ou mot de passe incorrect.</div>`; }
  };
}

async function ecranDemande(id) {
  app.innerHTML = `<div class="chargement"><div class="roue"></div><div>Chargement…</div></div>`;
  let d;
  try { d = await S.lire(id); } catch (e) { d = null; }
  if (!d) { ouverte = null; return ecranTailleur(); }
  const fin = d.finales || {};
  const valeurInit = (k) => fin[k] ?? d.manuelles?.[k] ?? d.corrigees?.[k] ?? d.estimations?.[k];
  app.innerHTML = `
  <button class="sec" id="retour">← Toutes les demandes</button>
  <h2 style="margin-top:16px">${esc(d.nom)}</h2>
  <p>${d.telephone ? `Tél. <b>${esc(d.telephone)}</b> · ` : ""}${esc(d.taille)} cm · ${esc(d.poids)} kg · ${esc(d.vetement)} · coupe ${esc(d.coupe)}<br>
  <span class="petit">Reçue le ${esc(date(d.cree))} · réf. ${esc(d.id)}</span></p>
  <p>Confiance : <span class="badge ${d.confiance === "élevée" ? "" : esc(d.confiance)}">${esc(d.confiance)}</span> <span class="badge ${d.statut === "validée" ? "gris" : ""}">${esc(d.statut)}</span></p>
  ${(d.alertes || []).map(a => `<div class="alerte">${esc(a)}</div>`).join("")}
  ${d.photos && d.photos.face ? `<div class="images"><img alt="Photo de face analysée" src="${esc(d.photos.face)}"><img alt="Photo de profil analysée" src="${esc(d.photos.profil)}"></div>
    <p class="petit">Vert : silhouette détectée. Rouge : points du corps. Bleu : niveaux utilisés. Photos supprimées automatiquement le ${esc(date(d.photos.expire))}.</p>` : `<p class="petit">Le client n'a pas envoyé de photos (ou elles ont été supprimées).</p>`}
  <div class="carte scroll"><table><thead><tr><th>Mesure</th><th>Photo</th><th>Client</th><th>Retenue (cm)</th></tr></thead><tbody>
  ${M.MESURES.map(([k, lib]) => `<tr><td>${lib}</td><td class="n">${cm(d.corrigees?.[k])}</td><td class="n">${cm(d.manuelles?.[k])}</td>
    <td><input id="v-${k}" inputmode="decimal" aria-label="${lib} retenue" value="${esc(typeof valeurInit(k) === "number" ? (Math.round(valeurInit(k) * 10) / 10) : "")}"></td></tr>`).join("")}
  </tbody></table><p class="petit">Mesurez le client vous-même quand c'est possible et tapez vos valeurs : c'est ce qui permet à l'outil de s'améliorer.</p></div>
  <label for="note">Note</label><textarea id="note" rows="3">${esc(d.note || "")}</textarea>
  <div id="msg"></div>
  <div class="actions"><button id="valider">${d.statut === "validée" ? "Enregistrer les corrections" : "Valider les mesures"}</button><button class="sec" id="copier">Copier les mesures</button></div>
  <div class="actions"><button class="danger" id="suppr">Supprimer cette demande</button></div>`;
  $("#retour").onclick = () => { ouverte = null; ecranTailleur(); };
  $("#valider").onclick = async () => {
    const finales = {};
    for (const [k] of M.MESURES) { const v = num($("#v-" + k).value); if (isFinite(v)) finales[k] = v; }
    try {
      await S.maj(id, { finales, note: $("#note").value, statut: "validée", valide_le: new Date().toISOString() });
      $("#msg").innerHTML = `<div class="bon">Enregistré.</div>`;
      setTimeout(() => { ouverte = null; ecranTailleur(); }, 700);
    } catch (e) { $("#msg").innerHTML = `<div class="alerte">${esc(e.message)}</div>`; }
  };
  $("#copier").onclick = async () => {
    const t = `${d.nom} (${d.taille} cm)\n` + M.MESURES.map(([k, lib]) => `${lib} : ${$("#v-" + k).value} cm`).join("\n");
    try { await navigator.clipboard.writeText(t); $("#msg").innerHTML = `<div class="bon">Copié.</div>`; } catch { $("#msg").innerHTML = `<pre>${esc(t)}</pre>`; }
  };
  $("#suppr").onclick = () => {
    $("#msg").innerHTML = `<div class="alerte">Supprimer définitivement ${esc(d.nom)} ? <div class="actions"><button class="danger" id="oui">Oui, supprimer</button><button class="sec" id="non">Annuler</button></div></div>`;
    $("#non").onclick = () => { $("#msg").innerHTML = ""; };
    $("#oui").onclick = async () => { await S.supprimer(id); ouverte = null; ecranTailleur(); };
  };
}

function exporter(liste) {
  const cles = M.MESURES.map(m => m[0]);
  const ent = ["reference", "date", "nom", "telephone", "taille", "poids", "statut", "confiance", ...cles.map(k => "photo_" + k), ...cles.map(k => "tailleur_" + k)];
  const csvc = (v) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lignes = liste.map(d => [d.id, d.cree, d.nom, d.telephone, d.taille, d.poids, d.statut, d.confiance, ...cles.map(k => d.estimations?.[k] ?? ""), ...cles.map(k => d.finales?.[k] ?? "")].map(csvc).join(";"));
  const csv = [ent.join(";"), ...lignes].join("\n");
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
    a.download = "mesures.csv"; a.click();
  } catch {}
  navigator.clipboard?.writeText(csv).then(() => { $("#msg").textContent = "Tableau copié (et téléchargé si le navigateur l'autorise). Collez-le dans Excel."; }).catch(() => { $("#msg").textContent = "Téléchargement lancé."; });
}
