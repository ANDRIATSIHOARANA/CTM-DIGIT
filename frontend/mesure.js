// Calcul des mesures à partir de 2 photos (face + profil) et de la taille.
// Portage en JavaScript du script de faisabilité (faisabilite/faisabilite.py).
// Tout tourne dans le téléphone : aucune photo n'est envoyée pour le calcul.

export const MESURES = [
  // clé, libellé, explication courte (fiche finale V1), cible de précision (cm)
  ["carrure", "Carrure", "ligne droite, pointe à pointe d'épaule", 1.5],
  ["longueur_manche", "Manche", "pointe d'épaule → os du poignet, bras tendu", 1.5],
  ["longueur_veste", "Longueur veste", "haut de l'épaule côté cou → bas des fesses", 1.5],
  ["tour_poitrine", "Tour de poitrine", "", 3],
  ["tour_ventre", "Tour du ventre", "partie la plus large du ventre", 3],
  ["tour_biceps", "Tour du biceps", "partie la plus large du biceps", 3],
  ["tour_taille_pantalon", "Tour de taille (pantalon)", "ceinture, sous le nombril", 3],
  ["tour_hanches", "Bassin / Fessiers", "partie la plus large du bassin", 3],
  ["tour_genou", "Tour du genou", "autour de la rotule", 3],
  ["ouverture_jambe", "Ouverture de jambe", "d'un côté à l'autre, puis x2", 1.5],
  ["tour_cuisse", "Tour de cuisse", "partie la plus large de la cuisse", 3],
  ["longueur_pantalon", "Longueur pantalon", "ceinture côté → sol", 1.5],
];

// Points MediaPipe Pose
const NEZ = 0, EP_G = 11, EP_D = 12, CO_G = 13, CO_D = 14, PO_G = 15, PO_D = 16;
const HA_G = 23, HA_D = 24, GE_G = 25, GE_D = 26, CH_G = 27, CH_D = 28;
const TA_G = 29, TA_D = 30, OR_G = 31, OR_D = 32;

// HYPOTHÈSES (les mêmes que le script de faisabilité)
const NIVEAU_POITRINE = 0.28;     // fraction épaules -> hanches
const ZONE_TAILLE = [0.45, 0.85]; // le plus fin dans cette zone ≈ nombril
const NIVEAU_CEINTURE = 0.5;      // à mi-chemin taille -> points de hanche
const POSITION_EPAULE_COU = 0.5;
const ZONE_HANCHES = [0.85, 1.25];

// ---------- Détecteur MediaPipe ----------
let detecteur = null, enCours = null;
export function chargerDetecteur(base = ".") {
  if (!enCours) enCours = creerDetecteur(base).catch(e => { enCours = null; throw e; });
  return enCours;
}
async function creerDetecteur(base) {
  const { FilesetResolver, PoseLandmarker } = await import(base + "/vendor/mediapipe/vision_bundle.mjs");
  const fichiers = await FilesetResolver.forVisionTasks(new URL(base + "/vendor/mediapipe/wasm", location.href).href);
  // Le modèle (9 Mo) : fichier .task ; sur la page de démonstration claude.ai, copie en texte (base64).
  let modele;
  const r = await fetch(new URL(base + "/modeles/pose_landmarker_full.task", location.href).href).catch(() => null);
  if (r && r.ok && !(r.headers.get("content-type") || "").includes("html")) modele = new Uint8Array(await r.arrayBuffer());
  else {
    const t = await (await fetch(new URL(base + "/modeles/pose_landmarker_full.b64.txt", location.href).href)).text();
    const bin = atob(t.trim()); modele = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) modele[i] = bin.charCodeAt(i);
  }
  const options = (delegate) => ({
    baseOptions: { modelAssetBuffer: modele, delegate },
    runningMode: "IMAGE",
    numPoses: 1,
    outputSegmentationMasks: true,
  });
  try {
    detecteur = await PoseLandmarker.createFromOptions(fichiers, options("CPU"));
  } catch (e) {
    detecteur = await PoseLandmarker.createFromOptions(fichiers, options("GPU"));
  }
  return detecteur;
}

// Charge une photo (fichier) dans un canvas, hauteur max 1280 px (rotation du téléphone appliquée)
export async function chargerPhoto(fichier, hMax = 1280) {
  let src;
  try { src = await createImageBitmap(fichier, { imageOrientation: "from-image" }); }
  catch { src = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(fichier); }); }
  const f = Math.min(1, hMax / src.height);
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * f); c.height = Math.round(src.height * f);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function detecter(canvas) {
  const res = detecteur.detect(canvas);
  if (!res.landmarks || !res.landmarks.length) { res.close?.(); return null; }
  const w = canvas.width, h = canvas.height;
  const pts = res.landmarks[0].map(p => [p.x * w, p.y * h]);
  const vis = res.landmarks[0].map(p => p.visibility ?? 1);
  let masque = null;
  if (res.segmentationMasks && res.segmentationMasks.length) {
    const mk = res.segmentationMasks[0];
    const f = mk.getAsFloat32Array();
    const m = new Uint8Array(mk.width * mk.height);
    for (let i = 0; i < f.length; i++) m[i] = f[i] > 0.5 ? 1 : 0;
    masque = { d: m, w: mk.width, h: mk.height };
    if (mk.width !== w || mk.height !== h) masque = redimMasque(masque, w, h);
  }
  res.close?.();
  if (!masque) return null;
  return { pts, vis, masque: nettoyerMasque(masque) };
}

function redimMasque(m, w, h) {
  const d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(m.h - 1, Math.floor(y * m.h / h));
    for (let x = 0; x < w; x++) d[y * w + x] = m.d[sy * m.w + Math.min(m.w - 1, Math.floor(x * m.w / w))];
  }
  return { d, w, h };
}

// Garde la plus grande zone (la personne) et bouche les petits trous
export function nettoyerMasque(m) {
  const { w, h } = m, lab = new Int32Array(w * h), pile = new Int32Array(w * h);
  let n = 0, meilleur = 0, taille = 0;
  for (let i = 0; i < w * h; i++) {
    if (!m.d[i] || lab[i]) continue;
    n++; let sp = 0, cpt = 0; pile[sp++] = i; lab[i] = n;
    while (sp) {
      const p = pile[--sp]; cpt++;
      const x = p % w, y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (m.d[q] && !lab[q]) { lab[q] = n; pile[sp++] = q; }
      }
    }
    if (cpt > taille) { taille = cpt; meilleur = n; }
  }
  let d = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = lab[i] === meilleur ? 1 : 0;
  d = eroder(dilater(d, w, h, 2), w, h, 2); // fermeture 5x5
  return { d, w, h };
}
function dilater(d, w, h, r) { return morpho(d, w, h, r, true); }
function eroder(d, w, h, r) { return morpho(d, w, h, r, false); }
function morpho(d, w, h, r, dil) {
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = dil ? 0 : 1;
    for (let k = -r; k <= r; k++) { const xx = Math.min(w - 1, Math.max(0, x + k)); const p = d[y * w + xx]; if (dil ? p : !p) { v = dil ? 1 : 0; break; } }
    t[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = dil ? 0 : 1;
    for (let k = -r; k <= r; k++) { const yy = Math.min(h - 1, Math.max(0, y + k)); const p = t[yy * w + x]; if (dil ? p : !p) { v = dil ? 1 : 0; break; } }
    o[y * w + x] = v;
  }
  return o;
}

// ---------- Géométrie ----------
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const milieu = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function segmentAuRang(m, y, xc) {
  y = clamp(Math.round(y), 0, m.h - 1);
  const o = y * m.w;
  let x = clamp(Math.round(xc), 0, m.w - 1);
  if (!m.d[o + x]) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < m.w; i++) if (m.d[o + i] && Math.abs(i - x) < bd) { bd = Math.abs(i - x); best = i; }
    if (best < 0) return null;
    x = best;
  }
  let g = x, d = x;
  while (g > 0 && m.d[o + g - 1]) g--;
  while (d < m.w - 1 && m.d[o + d + 1]) d++;
  return [g, d];
}

function hautEtSol(m) {
  let haut = -1, sol = -1;
  for (let y = 0; y < m.h; y++) {
    let r = false; for (let x = 0; x < m.w; x++) if (m.d[y * m.w + x]) { r = true; break; }
    if (r) { if (haut < 0) haut = y; sol = y; }
  }
  return [haut, sol];
}
function colonnesOccupees(m) {
  let g = -1, d = -1;
  for (let x = 0; x < m.w; x++) { for (let y = 0; y < m.h; y++) if (m.d[y * m.w + x]) { if (g < 0) g = x; d = x; break; } }
  return [g, d];
}
function somme(m) { let s = 0; for (let i = 0; i < m.d.length; i++) s += m.d[i]; return s; }

function intervalleAuRang(m, y, x) {
  if (y < 0 || y >= m.h) return null;
  let debut = -1;
  for (let x0 = 0; x0 <= m.w; x0++) {
    const plein = x0 < m.w && !!m.d[y * m.w + x0];
    if (plein && debut < 0) debut = x0;
    if (!plein && debut >= 0) {
      const fin = x0 - 1;
      if (debut <= x && x <= fin) return [debut, fin];
      debut = -1;
    }
  }
  let meilleur = null;
  let distance = Infinity;
  debut = -1;
  for (let x0 = 0; x0 <= m.w; x0++) {
    const plein = x0 < m.w && !!m.d[y * m.w + x0];
    if (plein && debut < 0) debut = x0;
    if (!plein && debut >= 0) {
      const fin = x0 - 1;
      const centre = (debut + fin) / 2;
      const ecart = Math.abs(centre - x);
      if (ecart < distance) { distance = ecart; meilleur = [debut, fin]; }
      debut = -1;
    }
  }
  return meilleur;
}

function largeurAuRang(m, y, x) {
  const intervalle = intervalleAuRang(m, y, x);
  return intervalle ? intervalle[1] - intervalle[0] + 1 : NaN;
}

function hautEpauleCou(m, pts, hPx) {
  const ep = milieu(pts[EP_G], pts[EP_D]), ys = [];
  for (const e of [EP_G, EP_D]) {
    const x = Math.round(ep[0] + POSITION_EPAULE_COU * (pts[e][0] - ep[0]));
    if (x < 0 || x >= m.w) continue;
    const y0 = Math.max(Math.round(ep[1] - 0.06 * hPx), 1), y1 = Math.min(Math.round(ep[1] + 0.02 * hPx), m.h - 1);
    let t = null;
    for (let y = y0; y <= y1; y++) if (m.d[y * m.w + x] && !m.d[(y - 1) * m.w + x]) t = y;
    if (t !== null) ys.push(t);
  }
  if (!ys.length) return ep[1] - 0.025 * hPx; // HYPOTHÈSE de secours
  return ys.reduce((a, b) => a + b, 0) / ys.length;
}

function xBrasA(y, pts, cote) {
  const [e, c, p] = cote === "g" ? [EP_G, CO_G, PO_G] : [EP_D, CO_D, PO_D];
  for (const [a, b] of [[e, c], [c, p]]) {
    const ya = pts[a][1], yb = pts[b][1];
    if (Math.min(ya, yb) <= y && y <= Math.max(ya, yb) && Math.abs(yb - ya) > 1) {
      const t = (y - ya) / (yb - ya);
      return pts[a][0] + t * (pts[b][0] - pts[a][0]);
    }
  }
  return null;
}

export function analyserFace(m, pts, tailleCm) {
  const a = { px: {}, niveaux: {}, y: {}, alertes: [], echelle: NaN, haut: 0, sol: 0 };
  if (somme(m) < 1000) { a.alertes.push("silhouette introuvable (face)"); return a; }
  let [haut, sol] = hautEtSol(m);
  const yPieds = Math.max(pts[TA_G][1], pts[TA_D][1], pts[OR_G][1], pts[OR_D][1]);
  if (yPieds > sol + 0.02 * (sol - haut)) {
    a.alertes.push("silhouette coupée avant les pieds : sol pris sur les points des pieds");
    sol = Math.round(yPieds);
  }
  a.haut = haut; a.sol = sol;
  const hPx = sol - haut;
  a.echelle = tailleCm / hPx;
  if (haut <= 2 || sol >= m.h - 3) a.alertes.push("personne coupée en haut ou en bas de la photo");
  const [cg, cd] = colonnesOccupees(m);
  if (cg <= 2 || cd >= m.w - 3) a.alertes.push("personne coupée sur le côté");

  const ep = milieu(pts[EP_G], pts[EP_D]), ha = milieu(pts[HA_G], pts[HA_D]);
  const L = ha[1] - ep[1];
  if (L <= 0) { a.alertes.push("pose incohérente (hanches au-dessus des épaules)"); return a; }
  const xc = (ep[0] + ha[0]) / 2;
  const ch = milieu(pts[CH_G], pts[CH_D]);
  const angle = Math.atan2(ch[0] - ep[0], ch[1] - ep[1]) * 180 / Math.PI;
  if (Math.abs(angle) > 4) a.alertes.push(`corps ou téléphone incliné (${angle.toFixed(1)}°)`);

  const largeur = (y) => {
    const s = segmentAuRang(m, y, xc);
    if (!s) return [NaN, false];
    let colle = false;
    for (const c of ["g", "d"]) { const xb = xBrasA(y, pts, c); if (xb !== null && s[0] <= xb && xb <= s[1]) colle = true; }
    return [s[1] - s[0] + 1, colle];
  };
  const zone = ([z0, z1], plusGrand, msg) => {
    const res = [];
    for (let y = Math.round(ep[1] + z0 * L); y <= Math.round(ep[1] + z1 * L); y++) { const [w, c] = largeur(y); res.push([w, c, y]); }
    let ok = res.filter(r => !r[1] && !isNaN(r[0]));
    if (!ok.length) { a.alertes.push(msg); ok = res.filter(r => !isNaN(r[0])); }
    if (!ok.length) return [NaN, ep[1] + (z0 + z1) / 2 * L];
    ok.sort((p, q) => plusGrand ? q[0] - p[0] : p[0] - q[0]);
    return [ok[0][0], ok[0][2]];
  };

  const yP = ep[1] + NIVEAU_POITRINE * L;
  const [lP, colleP] = largeur(yP);
  if (colleP) a.alertes.push("bras collé au torse au niveau poitrine");
  const [lT, yT] = zone(ZONE_TAILLE, false, "bras collé au torse au niveau taille");
  const [lH, yH] = zone(ZONE_HANCHES, true, "mains ou bras collés aux hanches");
  const yC = yT + NIVEAU_CEINTURE * (ha[1] - yT);
  const [lC, colleC] = largeur(yC);
  if (colleC) a.alertes.push("mains ou bras collés au niveau de la ceinture");

  const yBicepsG = pts[EP_G][1] + 0.42 * (pts[CO_G][1] - pts[EP_G][1]);
  const yBicepsD = pts[EP_D][1] + 0.42 * (pts[CO_D][1] - pts[EP_D][1]);
  const yBiceps = Math.round((yBicepsG + yBicepsD) / 2);
  const lBicepsG = largeurAuRang(m, yBiceps, pts[EP_G][0] + 0.42 * (pts[CO_G][0] - pts[EP_G][0]));
  const lBicepsD = largeurAuRang(m, yBiceps, pts[EP_D][0] + 0.42 * (pts[CO_D][0] - pts[EP_D][0]));

  const yGenou = Math.round((pts[GE_G][1] + pts[GE_D][1]) / 2);
  const lGenouG = largeurAuRang(m, yGenou, pts[GE_G][0]);
  const lGenouD = largeurAuRang(m, yGenou, pts[GE_D][0]);

  const yCuisseG = pts[HA_G][1] + 0.55 * (pts[GE_G][1] - pts[HA_G][1]);
  const yCuisseD = pts[HA_D][1] + 0.55 * (pts[GE_D][1] - pts[HA_D][1]);
  const yCuisse = Math.round((yCuisseG + yCuisseD) / 2);
  const lCuisseG = largeurAuRang(m, yCuisse, pts[HA_G][0] + 0.55 * (pts[GE_G][0] - pts[HA_G][0]));
  const lCuisseD = largeurAuRang(m, yCuisse, pts[HA_D][0] + 0.55 * (pts[GE_D][0] - pts[HA_D][0]));

  const yCheville = Math.round((pts[TA_G][1] + pts[TA_D][1]) / 2);
  const lOuvertureG = largeurAuRang(m, yCheville, pts[TA_G][0]);
  const lOuvertureD = largeurAuRang(m, yCheville, pts[TA_D][0]);

  const yCou = hautEpauleCou(m, pts, hPx);
  const bras = (e, c, p) => dist(pts[e], pts[c]) + dist(pts[c], pts[p]);

  a.px = {
    carrure: dist(pts[EP_G], pts[EP_D]),
    longueur_manche: (bras(EP_G, CO_G, PO_G) + bras(EP_D, CO_D, PO_D)) / 2,
    longueur_veste: yH - yCou,
    longueur_pantalon: sol - yC,
    largeur_poitrine: lP, largeur_taille: lT, largeur_taille_pantalon: lC, largeur_hanches: lH,
    largeur_biceps: (lBicepsG + lBicepsD) / 2,
    largeur_genou: (lGenouG + lGenouD) / 2,
    largeur_cuisse: (lCuisseG + lCuisseD) / 2,
    largeur_ouverture: ((lOuvertureG + lOuvertureD) / 2) * 2,
  };
  a.niveaux = {
    poitrine: (sol - yP) / hPx, taille: (sol - yT) / hPx, taille_pantalon: (sol - yC) / hPx,
    hanches: (sol - yH) / hPx,
    biceps: (sol - yBiceps) / hPx,
    genou: (sol - yGenou) / hPx,
    cuisse: (sol - yCuisse) / hPx,
    ouverture: (sol - yCheville) / hPx,
  };
  a.y = { poitrine: yP, taille: yT, ceinture: yC, hanches: yH, biceps: yBiceps,
    genou: yGenou, cuisse: yCuisse, ouverture: yCheville, "épaule-cou": yCou };
  return a;
}

export function analyserProfil(m, tailleCm, niveaux) {
  const a = { px: {}, y: {}, alertes: [], echelle: NaN, haut: 0, sol: 0 };
  if (somme(m) < 1000) { a.alertes.push("silhouette introuvable (profil)"); return a; }
  const [haut, sol] = hautEtSol(m);
  a.haut = haut; a.sol = sol;
  const hPx = sol - haut;
  a.echelle = tailleCm / hPx;
  for (const nom of ["poitrine", "taille", "taille_pantalon", "hanches", "biceps", "genou", "cuisse", "ouverture"]) {
    if (!(nom in niveaux)) continue;
    const y = sol - niveaux[nom] * hPx, yi = clamp(Math.round(y), 0, m.h - 1);
    let s = 0, n = 0;
    for (let x = 0; x < m.w; x++) if (m.d[yi * m.w + x]) { s += x; n++; }
    if (!n) { a.alertes.push(`profil : rien au niveau ${nom}`); continue; }
    const seg = segmentAuRang(m, y, s / n); // HYPOTHÈSE : le bras reste dans l'épaisseur du torse
    a.px["profondeur_" + nom] = seg[1] - seg[0] + 1;
    a.y[nom === "taille_pantalon" ? "ceinture" : nom] = y;
  }
  return a;
}

export function perimetreEllipse(l, p) {
  const A = l / 2, B = p / 2, h = ((A - B) / (A + B)) ** 2;
  return Math.PI * (A + B) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h)));
}

export function combiner(face, profil) {
  const alertes = [...face.alertes, ...profil.alertes], m = {};
  if (!Object.keys(face.px).length) return { mesures: m, alertes };
  const s = face.echelle;
  for (const k of ["carrure", "longueur_manche", "longueur_veste", "longueur_pantalon"]) m[k] = face.px[k] * s;
  for (const nom of ["poitrine", "taille", "taille_pantalon", "hanches"]) {
    const l = (face.px["largeur_" + nom] ?? NaN) * s;
    const p = (profil.px["profondeur_" + nom] ?? NaN) * profil.echelle;
    m["largeur_" + nom] = l; m["profondeur_" + nom] = p;
    m["tour_" + nom] = (isNaN(l) || isNaN(p)) ? NaN : perimetreEllipse(l, p);
    if (!isNaN(l) && !isNaN(p) && !(0.4 < p / l && p / l < 1.6)) alertes.push(`rapport profondeur/largeur suspect au niveau ${nom}`);
  }
  m.tour_ventre = m.tour_taille_pantalon;
  const plages = {
    biceps: [5, 25, 0.25, 1.25],
    genou: [10, 35, 0.25, 1.25],
    cuisse: [25, 80, 0.30, 1.30],
  };
  for (const nom of ["biceps", "genou", "cuisse"]) {
    const l = face.px["largeur_" + nom] * s;
    const p = profil.px["profondeur_" + nom] * profil.echelle;
    m["largeur_" + nom] = l;
    m["profondeur_" + nom] = p;
    const [lMin, lMax, rMin, rMax] = plages[nom];
    const tour = isNaN(l) || isNaN(p) ? NaN : perimetreEllipse(l, p);
    const rapport = l > 0 ? p / l : NaN;
    if (!isFinite(tour) || l < lMin || l > lMax || rapport < rMin || rapport > rMax || tour < PLAUSIBLE["tour_" + nom][0] || tour > PLAUSIBLE["tour_" + nom][1]) {
      m["tour_" + nom] = NaN;
      alertes.push(`${nom} mal séparé sur les photos : saisie au mètre recommandée`);
    } else {
      m["tour_" + nom] = Math.round(tour * 10) / 10;
    }
  }
  const lOuverture = face.px.largeur_ouverture * s;
  m.largeur_ouverture = lOuverture;
  if (!isFinite(lOuverture) || lOuverture < 15 || lOuverture > 50) {
    m.ouverture_jambe = NaN;
    alertes.push("ouverture de jambe mal visible : saisie au mètre recommandée");
  } else {
    m.ouverture_jambe = Math.round(lOuverture * 10) / 10;
  }
  for (const [k, lib] of MESURES) {
    const [a, b] = PLAUSIBLE[k], v = m[k];
    if (typeof v === "number" && isFinite(v) && (v < a || v > b)) alertes.push(`valeur peu probable : ${lib.toLowerCase()} ${v.toFixed(0)} cm`);
  }
  return { mesures: m, alertes };
}

// HYPOTHÈSE : fourchettes plausibles pour un homme adulte (cm) ; en dehors, la photo est sans doute mauvaise
const PLAUSIBLE = {
  carrure: [30, 60], longueur_manche: [45, 80], longueur_veste: [55, 100], tour_poitrine: [70, 150],
  tour_taille_pantalon: [60, 150], tour_hanches: [70, 150], longueur_pantalon: [80, 125],
  tour_ventre: [55, 150], tour_biceps: [20, 70], tour_genou: [25, 70], ouverture_jambe: [15, 50], tour_cuisse: [40, 90],
};

export function confiance(alertes) {
  if (alertes.some(x => /introuvable|coupée|incohérente|non détectée|peu probable/.test(x))) return "faible";
  if (alertes.length >= 2) return "faible";
  if (alertes.length === 1) return "moyenne";
  return "élevée";
}

// Analyse rapide d'une seule photo juste après la prise, pour dire au client de recommencer
export function verifierPhoto(det, type) {
  if (!det) return ["Personne non détectée. Reprenez la photo, en entier, sur un fond uni."];
  const a = [];
  const [haut, sol] = hautEtSol(det.masque), [cg, cd] = colonnesOccupees(det.masque);
  if (haut <= 2 || sol >= det.masque.h - 3) a.push("La tête ou les pieds sont coupés : reculez un peu.");
  if (cg <= 2 || cd >= det.masque.w - 3) a.push("Le corps touche le bord de la photo.");
  if (sol - haut < 0.45 * det.masque.h) a.push("La personne est trop petite sur la photo : rapprochez-vous un peu.");
  if (type === "face") {
    if (Math.min(...[EP_G, EP_D, HA_G, HA_D, CH_G, CH_D].map(i => det.vis[i])) < 0.5) a.push("Certaines parties du corps sont mal visibles.");
    if (Math.abs(det.pts[EP_G][0] - det.pts[EP_D][0]) < 0.12 * (sol - haut)) a.push("On dirait une photo de côté : pour celle-ci, mettez-vous de face.");
  } else {
    if (Math.abs(det.pts[EP_G][0] - det.pts[EP_D][0]) > 0.15 * (sol - haut)) a.push("On dirait une photo de face : tournez-vous de côté.");
  }
  return a;
}

// Mesure complète
export function mesurer(detF, detP, tailleCm) {
  if (!detF) return { mesures: {}, alertes: ["personne non détectée sur la photo de face"], confiance: "faible" };
  if (!detP) return { mesures: {}, alertes: ["personne non détectée sur la photo de profil"], confiance: "faible" };
  const fa = analyserFace(detF.masque, detF.pts, tailleCm);
  if (Math.min(...[EP_G, EP_D, HA_G, HA_D, CH_G, CH_D].map(i => detF.vis[i])) < 0.5) fa.alertes.push("certains points clés peu visibles (face)");
  const pr = analyserProfil(detP.masque, tailleCm, fa.niveaux);
  if (!isNaN(fa.echelle) && !isNaN(pr.echelle)) {
    const e = Math.abs(fa.echelle / pr.echelle - 1);
    if (e > 0.05) pr.alertes.push(`hauteur différente entre face et profil (${Math.round(e * 100)} %) : distance ou cadrage différents ?`);
  }
  const { mesures, alertes } = combiner(fa, pr);
  return { mesures, alertes, confiance: confiance(alertes), face: fa, profil: pr };
}

// Image de contrôle (silhouette en vert, points en rouge, niveaux en bleu), réduite pour l'envoi
export function imageControle(canvas, det, analyse, hSortie = 480) {
  const f = hSortie / canvas.height;
  const c = document.createElement("canvas");
  c.width = Math.round(canvas.width * f); c.height = hSortie;
  const g = c.getContext("2d");
  g.drawImage(canvas, 0, 0, c.width, c.height);
  if (det) {
    const m = det.masque, img = g.getImageData(0, 0, c.width, c.height);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (m.d[Math.min(m.h - 1, Math.floor(y / f)) * m.w + Math.min(m.w - 1, Math.floor(x / f))]) {
        const i = (y * c.width + x) * 4; img.data[i] *= 0.7; img.data[i + 1] = img.data[i + 1] * 0.7 + 70; img.data[i + 2] *= 0.7;
      }
    }
    g.putImageData(img, 0, 0);
    g.fillStyle = "#e0302a";
    for (const i of [NEZ, EP_G, EP_D, CO_G, CO_D, PO_G, PO_D, HA_G, HA_D, GE_G, GE_D, CH_G, CH_D]) {
      g.beginPath(); g.arc(det.pts[i][0] * f, det.pts[i][1] * f, 3, 0, 7); g.fill();
    }
  }
  if (analyse) {
    g.strokeStyle = "#1e6bff"; g.fillStyle = "#1e6bff"; g.lineWidth = 1.5; g.font = "11px sans-serif";
    for (const [nom, y] of Object.entries(analyse.y || {})) {
      g.beginPath(); g.moveTo(0, y * f); g.lineTo(c.width, y * f); g.stroke(); g.fillText(nom, 4, y * f - 3);
    }
  }
  return c.toDataURL("image/jpeg", 0.72);
}

// ---------- Correction apprise sur les mesures validées par le tailleur ----------
// Tant qu'il y a moins de 5 clients validés : valeur brute.
// De 5 à 14 : on enlève l'écart moyen (biais). À partir de 15 : petite régression
// valeur_tailleur = a + b × photo + c × taille + d × poids (avec un léger frein).
export function apprendreCorrection(demandes) {
  const cal = { date: new Date().toISOString(), n: 0, mesures: {} };
  const ok = demandes.filter(d => d.statut === "validée" && d.finales && d.estimations);
  cal.n = ok.length;
  for (const [k] of MESURES) {
    const rows = ok.map(d => [d.estimations[k], d.finales[k], d.taille, d.poids]).filter(r => r.every(v => typeof v === "number" && isFinite(v)));
    if (rows.length < 5) continue;
    const ecarts = rows.map(r => r[1] - r[0]);
    const biais = ecarts.reduce((a, b) => a + b, 0) / rows.length;
    if (rows.length < 15) { cal.mesures[k] = { type: "biais", biais, n: rows.length }; continue; }
    const X = rows.map(r => [1, r[0], r[2], r[3]]), y = rows.map(r => r[1]);
    const coef = moindresCarres(X, y, 1.0);
    cal.mesures[k] = coef ? { type: "lineaire", coef, n: rows.length } : { type: "biais", biais, n: rows.length };
  }
  return cal;
}
export function appliquerCorrection(k, brut, taille, poids, cal) {
  const c = cal && cal.mesures && cal.mesures[k];
  if (c) {
    if (typeof brut !== "number" || !isFinite(brut)) return brut;
    if (c.type === "biais") return brut + c.biais;
    const v = c.coef[0] + c.coef[1] * brut + c.coef[2] * taille + c.coef[3] * (poids || 0);
    return isFinite(v) ? v : brut;
  }

  const profil = estimationAnthropometrique(k, taille, poids);
  if (!isFinite(profil)) return brut;
  if (typeof brut !== "number" || !isFinite(brut)) return Math.round(profil * 10) / 10;

  const poidsPhoto = {
    carrure: 0.15,
    longueur_manche: 0.15,
    longueur_veste: 0.15,
    longueur_pantalon: 0.20,
    ouverture_jambe: 0.35,
  }[k] ?? 0.55;
  const v = poidsPhoto * brut + (1 - poidsPhoto) * profil;
  return Math.round(v * 10) / 10;
}

function estimationAnthropometrique(k, taille, poids) {
  if (!(taille >= 130 && taille <= 220) || !(poids >= 35 && poids <= 200)) return NaN;
  const bmi = poids / (taille / 100) ** 2;
  const ecartBmi = clamp(bmi - 22, -4, 10);
  const longueurs = {
    carrure: 0.24 * taille,
    longueur_manche: 0.32 * taille,
    longueur_veste: 0.40 * taille,
    longueur_pantalon: 0.503 * taille,
  };
  if (k in longueurs) return longueurs[k];

  const tours = {
    tour_poitrine: 68 + 0.096 * taille + 1.8 * ecartBmi,
    tour_ventre: 70 + 0.080 * taille + 2.3 * ecartBmi,
    tour_taille_pantalon: 72 + 0.080 * taille + 2.5 * ecartBmi,
    tour_hanches: 82 + 0.095 * taille + 1.5 * ecartBmi,
    tour_biceps: 20.8 + 0.070 * taille + 0.7 * ecartBmi,
    tour_genou: 25 + 0.075 * taille + 0.25 * ecartBmi,
    tour_cuisse: 36 + 0.120 * taille + 1.2 * ecartBmi,
    ouverture_jambe: 22.5 + 0.5 * ecartBmi,
  };
  return tours[k] ?? NaN;
}
function moindresCarres(X, y, frein) {
  const p = X[0].length, A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
  for (let i = 0; i < X.length; i++) for (let j = 0; j < p; j++) { b[j] += X[i][j] * y[i]; for (let k = 0; k < p; k++) A[j][k] += X[i][j] * X[i][k]; }
  for (let j = 1; j < p; j++) A[j][j] += frein;
  for (let c = 0; c < p; c++) {
    let piv = c; for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-9) return null;
    [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = 0; r < p; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < p; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  return b.map((v, i) => v / A[i][i]);
}
