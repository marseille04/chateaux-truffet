/* Châteaux de France, recensement de Jean-Claude Truffet : catalogue, filtres, fiches, carte */
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[_'’`-]/g, " ");
const nf = n => n.toLocaleString("fr-FR");
const ROM = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI"];
const siecleHTML = n => n === 1 ? "I<sup>er</sup>" : `${ROM[n]}<sup>e</sup>`;
const siecleTxt = n => n === 1 ? "Ier" : `${ROM[n]}e`;
const EPOQUES = [
  ["Moyen Âge", n => n <= 15], ["Renaissance", n => n === 16],
  ["Époque moderne", n => n === 17 || n === 18], ["Époque contemporaine", n => n >= 19]];
const photo = (c, i = 1) => `p/${c.dep}/${c.id}-${i}.webp`;

let META, ROWS = [], BYID = new Map(), DEPS = [], REGIONS = [];
const FICHES = new Map();           // cache des fichiers département
let LISTE = [];                     // résultat filtré et trié
let affiches = 0; const PAS = 48;
let dernierHashListe = "#/";
let texteCharge = false, texteEnCours = null;

const S = { q: "", region: "", dep: "", commune: "", fam: new Set(), sie: new Set(), mode: "o", gps: false, texte: false, tri: "nom" };

/* ---------- chargement ---------- */
fetch("d/index.json").then(r => r.json()).then(j => {
  META = j.meta;
  ROWS = j.c.map(a => {
    const [id, nom, dep, commune, canton, fam, type, periode, siecles, np, lat, lon, hab] = a;
    const d = META.depts[dep] || [dep, ""];
    const c = { id, nom, dep, commune, canton, fam, type, periode, siecles, np, lat, lon, hab, depNom: d[0], region: d[1] };
    c.k = norm([nom, commune, canton, hab, type, d[0]].join(" "));
    c.kn = norm(nom); c.kc = norm(commune);
    return c;
  });
  ROWS.forEach(c => BYID.set(c.id, c));
  DEPS = [...new Set(ROWS.map(c => c.dep))].sort();
  REGIONS = [...new Set(DEPS.map(d => (META.depts[d] || [, ""])[1]))].filter(Boolean).sort((a, b) => a.localeCompare(b, "fr"));
  $("#n-total").textContent = nf(ROWS.length);
  $("#a-total").textContent = nf(ROWS.length);
  $("#a-photos").textContent = nf(META.photos);
  $("#a-deps").textContent = DEPS.length;
  initFiltres();
  route();
}).catch(e => { $("#compte").textContent = "Impossible de charger les données."; console.error(e); });

function chargerDep(dep) {
  if (!FICHES.has(dep)) FICHES.set(dep, fetch(`d/f/${dep}.json`).then(r => r.json()));
  return FICHES.get(dep);
}

/* ---------- filtres ---------- */
function initFiltres() {
  const fr = $("#f-region");
  REGIONS.forEach(r => fr.add(new Option(r, r)));
  remplirDeps();
  // familles
  const cf = $("#f-familles");
  META.familles.forEach((f, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "puce"; b.dataset.v = i; b.setAttribute("aria-pressed", "false");
    b.innerHTML = `${esc(f)} <small></small>`;
    b.onclick = () => { bascule(S.fam, i); maj(); };
    cf.append(b);
  });
  // siècles groupés par époque
  const cs = $("#f-siecles"), presents = new Set(ROWS.flatMap(c => c.siecles));
  EPOQUES.forEach(([nom, t]) => {
    const ns = [...presents].filter(t).sort((a, b) => a - b);
    if (!ns.length) return;
    cs.insertAdjacentHTML("beforeend", `<p class="groupe-s">${nom}</p>`);
    const box = document.createElement("div"); box.className = "puces";
    ns.forEach(n => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "puce"; b.dataset.v = n; b.setAttribute("aria-pressed", "false");
      b.innerHTML = `${siecleHTML(n)} <small></small>`;
      b.title = `${siecleTxt(n)} siècle`;
      b.onclick = () => { bascule(S.sie, n); maj(); };
      box.append(b);
    });
    cs.append(box);
  });
  let t;
  $("#q").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value; maj(); }, 160); });
  fr.onchange = e => { S.region = e.target.value; S.dep = ""; S.commune = ""; $("#f-commune").value = ""; remplirDeps(); maj(); };
  $("#f-dep").onchange = e => { S.dep = e.target.value; S.commune = ""; $("#f-commune").value = ""; maj(); };
  let tc;
  $("#f-commune").addEventListener("input", e => { clearTimeout(tc); tc = setTimeout(() => { S.commune = e.target.value.trim(); maj(); }, 200); });
  $$("input[name=mode-s]").forEach(r => r.onchange = e => { S.mode = e.target.value; maj(); });
  $("#f-gps").onchange = e => { S.gps = e.target.checked; maj(); };
  $("#f-texte").onchange = e => { S.texte = e.target.checked; if (S.texte) chargerTextes(); maj(); };
  $("#tri").onchange = e => { S.tri = e.target.value; maj(); };
  $("#raz").onclick = () => { raz(); maj(); };
  $("#ouvrir-filtres").onclick = () => $("#filtres").classList.add("ouvert");
  $("#fermer-filtres").onclick = () => $("#filtres").classList.remove("ouvert");
  new IntersectionObserver(es => { if (es[0].isIntersecting) afficherSuite(); }, { rootMargin: "800px" }).observe($("#suite"));
}
function bascule(set, v) { set.has(v) ? set.delete(v) : set.add(v); }
function raz() {
  Object.assign(S, { q: "", region: "", dep: "", commune: "", mode: "o", gps: false, texte: false });
  S.fam.clear(); S.sie.clear();
  $("#q").value = ""; $("#f-region").value = ""; $("#f-commune").value = ""; $("#f-gps").checked = false; $("#f-texte").checked = false;
  $("input[name=mode-s][value=o]").checked = true;
  remplirDeps();
}
function remplirDeps() {
  const fd = $("#f-dep"), v = S.dep;
  fd.length = 1;
  DEPS.filter(d => !S.region || (META.depts[d] || [])[1] === S.region)
    .forEach(d => fd.add(new Option(`${d} · ${(META.depts[d] || [d])[0]}`, d)));
  fd.value = v;
}

function chargerTextes() {
  if (texteCharge || texteEnCours) return;
  let n = 0;
  const etat = $("#etat-texte");
  etat.textContent = `chargement des textes… 0 / ${DEPS.length}`;
  texteEnCours = Promise.all(DEPS.map(d => chargerDep(d).then(f => {
    for (const [id, t] of Object.entries(f)) { const c = BYID.get(id); if (c) c.kt = norm(t.h + " " + t.a + " " + t.ha + " " + t.dv); }
    etat.textContent = `chargement des textes… ${++n} / ${DEPS.length}`;
  }))).then(() => { texteCharge = true; etat.textContent = ""; maj(); });
}

/* test d'une fiche, en ignorant éventuellement un critère (pour les compteurs) */
function correspond(c, sauf) {
  if (sauf !== "fam" && S.fam.size && !S.fam.has(c.fam)) return false;
  if (sauf !== "sie" && S.sie.size) {
    if (S.mode === "o") { if (!S.sie.has(c.siecles[0])) return false; }
    else if (!c.siecles.some(n => S.sie.has(n))) return false;
  }
  if (S.region && c.region !== S.region) return false;
  if (S.dep && c.dep !== S.dep) return false;
  if (S.commune && !c.kc.includes(norm(S.commune))) return false;
  if (S.gps && c.lat == null) return false;
  if (MOTS.length) {
    const k = S.texte && c.kt ? c.k + " " + c.kt : c.k;
    for (const m of MOTS) if (!k.includes(m)) return false;
  }
  return true;
}
let MOTS = [];

const TRIS = {
  "nom": (a, b) => a.nom.localeCompare(b.nom, "fr"),
  "-nom": (a, b) => b.nom.localeCompare(a.nom, "fr"),
  "commune": (a, b) => a.commune.localeCompare(b.commune, "fr") || a.nom.localeCompare(b.nom, "fr"),
  "dep": (a, b) => a.dep.localeCompare(b.dep) || a.commune.localeCompare(b.commune, "fr"),
  "anc": (a, b) => (a.siecles[0] || 99) - (b.siecles[0] || 99) || a.nom.localeCompare(b.nom, "fr"),
  "-anc": (a, b) => (b.siecles[0] || 0) - (a.siecles[0] || 0) || a.nom.localeCompare(b.nom, "fr"),
  "photos": (a, b) => b.np - a.np || a.nom.localeCompare(b.nom, "fr"),
};

function maj(sansHash) {
  MOTS = norm(S.q).split(/\s+/).filter(Boolean);
  LISTE = ROWS.filter(c => correspond(c)).sort(TRIS[S.tri] || TRIS.nom);
  // compteurs
  const cf = new Map(), cs = new Map();
  for (const c of ROWS) {
    if (correspond(c, "fam")) cf.set(c.fam, (cf.get(c.fam) || 0) + 1);
    if (correspond(c, "sie")) (S.mode === "o" ? c.siecles.slice(0, 1) : c.siecles).forEach(n => cs.set(n, (cs.get(n) || 0) + 1));
  }
  $$("#f-familles .puce").forEach(b => { const v = +b.dataset.v, n = cf.get(v) || 0; b.querySelector("small").textContent = nf(n); b.setAttribute("aria-pressed", S.fam.has(v)); b.disabled = !n && !S.fam.has(v); });
  $$("#f-siecles .puce").forEach(b => { const v = +b.dataset.v, n = cs.get(v) || 0; b.querySelector("small").textContent = nf(n); b.setAttribute("aria-pressed", S.sie.has(v)); b.disabled = !n && !S.sie.has(v); });
  // communes proposées
  const coms = new Set();
  for (const c of ROWS) if ((!S.region || c.region === S.region) && (!S.dep || c.dep === S.dep)) coms.add(c.commune);
  const dl = $("#l-communes");
  if (dl.dataset.k !== S.region + "|" + S.dep) {
    dl.dataset.k = S.region + "|" + S.dep;
    dl.innerHTML = [...coms].filter(Boolean).sort((a, b) => a.localeCompare(b, "fr")).map(c => `<option value="${esc(c)}">`).join("");
  }
  const tot = ROWS.length;
  $("#compte").innerHTML = LISTE.length === tot ? `<b>${nf(tot)}</b> châteaux` : `<b>${nf(LISTE.length)}</b> château${LISTE.length > 1 ? "x" : ""} sur ${nf(tot)}`;
  if (S.texte && !texteCharge) $("#compte").innerHTML += ` <small>(recherche dans les textes en cours de chargement)</small>`;
  actifs();
  $("#grille").innerHTML = ""; affiches = 0; afficherSuite();
  if (!sansHash) ecrireHash();
  if (CARTE && !$("#vue-carte").hidden) majCarte();
}

function actifs() {
  const a = [];
  if (S.q) a.push([`« ${S.q} »`, () => { S.q = ""; $("#q").value = ""; }]);
  if (S.region) a.push([S.region, () => { S.region = ""; $("#f-region").value = ""; remplirDeps(); }]);
  if (S.dep) a.push([`${S.dep} · ${(META.depts[S.dep] || [""])[0]}`, () => { S.dep = ""; $("#f-dep").value = ""; }]);
  if (S.commune) a.push([S.commune, () => { S.commune = ""; $("#f-commune").value = ""; }]);
  S.fam.forEach(f => a.push([META.familles[f], () => S.fam.delete(f)]));
  S.sie.forEach(n => a.push([`${siecleTxt(n)} siècle${S.mode === "t" ? " (toute période)" : ""}`, () => S.sie.delete(n)]));
  if (S.gps) a.push(["sur la carte", () => { S.gps = false; $("#f-gps").checked = false; }]);
  const box = $("#actifs"); box.innerHTML = "";
  a.forEach(([t, f]) => { const b = document.createElement("button"); b.textContent = t; b.title = "Retirer ce filtre"; b.onclick = () => { f(); maj(); }; box.append(b); });
  $("#nb-filtres").textContent = a.length ? `(${a.length})` : "";
}

function carteHTML(c) {
  const img = c.np ? `<img src="${photo(c)}" alt="" loading="lazy" decoding="async" width="320" height="240">` : `<span class="sans-photo">sans photographie</span>`;
  const s = c.siecles.length ? `<span class="etiq s">${c.siecles.map(siecleHTML).join(" – ")}</span>` : "";
  return `<li class="carte-c"><a href="#/c/${c.id}">
    <div class="vignette">${img}${c.np > 1 ? `<span class="nbp">${c.np} photos</span>` : ""}</div>
    <div class="corps"><h3>${esc(c.nom)}</h3><span class="lieu">${esc(c.commune)} · ${esc(c.depNom)} (${c.dep})</span>
    <span class="meta"><span class="etiq">${esc(META.familles[c.fam])}</span>${s}</span></div></a></li>`;
}
function afficherSuite() {
  if ($("#vue-liste").hidden || affiches >= LISTE.length) {
    $("#suite").innerHTML = LISTE.length || !ROWS.length ? "" : `<p class="vide">Aucun château ne correspond à ces critères.</p>`;
    return;
  }
  $("#grille").insertAdjacentHTML("beforeend", LISTE.slice(affiches, affiches + PAS).map(carteHTML).join(""));
  affiches += PAS;
  $("#suite").textContent = affiches < LISTE.length ? "…" : "";
}

/* ---------- adresse (hash) ---------- */
function ecrireHash() {
  const p = new URLSearchParams();
  if (S.q) p.set("q", S.q); if (S.region) p.set("region", S.region); if (S.dep) p.set("dep", S.dep);
  if (S.commune) p.set("commune", S.commune); if (S.fam.size) p.set("type", [...S.fam].join(","));
  if (S.sie.size) p.set("siecle", [...S.sie].join(",")); if (S.mode !== "o") p.set("mode", S.mode);
  if (S.gps) p.set("gps", "1"); if (S.texte) p.set("texte", "1"); if (S.tri !== "nom") p.set("tri", S.tri);
  const h = "#/" + (p.toString() ? "?" + p : "");
  dernierHashListe = h;
  if (location.hash !== h && (location.hash.startsWith("#/?") || location.hash === "#/" || location.hash === "")) history.replaceState(null, "", h);
}
function lireHash(qs) {
  const p = new URLSearchParams(qs);
  raz();
  S.q = p.get("q") || ""; S.region = p.get("region") || ""; S.dep = p.get("dep") || ""; S.commune = p.get("commune") || "";
  (p.get("type") || "").split(",").filter(Boolean).forEach(v => S.fam.add(+v));
  (p.get("siecle") || "").split(",").filter(Boolean).forEach(v => S.sie.add(+v));
  S.mode = p.get("mode") === "t" ? "t" : "o"; S.gps = p.get("gps") === "1"; S.texte = p.get("texte") === "1"; S.tri = p.get("tri") || "nom";
  $("#q").value = S.q; $("#f-region").value = S.region; remplirDeps(); $("#f-commune").value = S.commune;
  $(`input[name=mode-s][value=${S.mode}]`).checked = true; $("#f-gps").checked = S.gps; $("#f-texte").checked = S.texte; $("#tri").value = S.tri;
  if (S.texte) chargerTextes();
}

let premiereListe = true;
function route() {
  if (!ROWS.length) return;
  const h = location.hash || "#/";
  $$(".vue").forEach(v => v.hidden = true);
  $("#filtres").classList.remove("ouvert");
  $$(".menu a").forEach(a => a.classList.remove("actif"));
  let m;
  if ((m = h.match(/^#\/c\/([\w-]+)/))) { afficherFiche(m[1]); return; }
  if (h.startsWith("#/carte")) { montrer("carte"); if (premiereListe) { maj(true); premiereListe = false; } afficherCarte(); document.title = "Carte, Châteaux de France de Jean-Claude Truffet"; return; }
  if (h.startsWith("#/auteur")) { montrer("auteur"); window.scrollTo(0, 0); document.title = "L'auteur, Jean-Claude Truffet"; return; }
  montrer("liste");
  document.title = "Châteaux de France, le recensement de Jean-Claude Truffet";
  const qs = h.includes("?") ? h.slice(h.indexOf("?")) : "";
  if (premiereListe || "#/" + qs !== dernierHashListe) { lireHash(qs); maj(); premiereListe = false; }
  else afficherSuite();
}
function montrer(v) {
  $("#vue-" + v).hidden = false;
  if (v !== "fiche") window.chateauxAudience?.vue(v === "liste" ? "catalogue" : v);
  const n = v === "fiche" ? "liste" : v;
  $$(`.menu a[data-nav=${n}]`).forEach(a => a.classList.add("actif"));
  $(".menu a[data-nav=liste]").href = dernierHashListe;
}
window.addEventListener("hashchange", route);

/* ---------- fiche ---------- */
function paragraphes(t) { return String(t || "").split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join(""); }
function periodeHTML(c) {
  if (!c.siecles.length) return esc(c.periode || "non précisée");
  const s = c.siecles.slice().sort((a, b) => a - b);
  return s.length === 1 ? `${siecleHTML(s[0])} siècle` : `${s.map(siecleHTML).join(", ")} siècles`;
}
let MINI = null;
async function afficherFiche(id) {
  const c = BYID.get(id), v = $("#vue-fiche");
  montrer("fiche");
  if (!c) { v.innerHTML = `<div class="fiche"><p class="vide">Cette fiche n'existe pas.</p><p><a href="#/">Retour au catalogue</a></p></div>`; return; }
  if (premiereListe) { maj(true); premiereListe = false; }
  document.title = `${c.nom} (${c.commune}), Châteaux de France de Jean-Claude Truffet`;
  v.innerHTML = `<div class="fiche"><p class="vide">Chargement…</p></div>`;
  window.scrollTo(0, 0);
  let t;
  try { t = (await chargerDep(c.dep))[id] || {}; } catch (e) { t = {}; }
  if (location.hash !== "#/c/" + id) return;
  const i = LISTE.indexOf(c), prec = i > 0 ? LISTE[i - 1] : null, suiv = i >= 0 && i < LISTE.length - 1 ? LISTE[i + 1] : null;
  const gal = Array.from({ length: c.np }, (_, k) => `<button type="button" data-i="${k}" aria-label="Agrandir la photo ${k + 1}"><img src="${photo(c, k + 1)}" alt="${esc(c.nom)}, photo ${k + 1}" loading="${k < 4 ? "eager" : "lazy"}"></button>`).join("");
  const voisins = ROWS.filter(x => x !== c && x.dep === c.dep && (x.kc === c.kc || (c.canton && x.canton === c.canton)))
    .sort((a, b) => (b.kc === c.kc) - (a.kc === c.kc) || a.nom.localeCompare(b.nom, "fr")).slice(0, 12);
  const liens = (t.l || []).map(([lab, href]) => `<li><a href="${esc(href)}" target="_blank" rel="noopener">${esc(lab)}</a></li>`).join("");
  v.innerHTML = `<article class="fiche">
    <div class="fiche-nav">
      <a class="btn-sec" href="${esc(dernierHashListe)}">← Retour à la liste</a>
      <span>${prec ? `<a class="btn-sec" href="#/c/${prec.id}" title="${esc(prec.nom)}">‹ Précédent</a>` : ""}
      ${suiv ? `<a class="btn-sec" href="#/c/${suiv.id}" title="${esc(suiv.nom)}">Suivant ›</a>` : ""}</span>
    </div>
    <nav class="ariane" aria-label="Fil d'Ariane">
      <a href="#/?region=${encodeURIComponent(c.region)}">${esc(c.region)}</a> ›
      <a href="#/?dep=${c.dep}">${esc(c.depNom)} (${c.dep})</a> ›
      <a href="#/?dep=${c.dep}&commune=${encodeURIComponent(c.commune)}">${esc(c.commune)}</a>
    </nav>
    <p class="surtitre">${esc(META.familles[c.fam])}</p>
    <h1>${esc(c.nom)}</h1>
    <p class="sous-titre">${esc(c.commune)}${c.canton && c.canton !== c.commune ? `, canton de ${esc(c.canton)}` : ""}</p>
    <div class="badges">
      <span class="badge"><b>Édifice</b>${esc(c.type || "non précisé")}</span>
      <span class="badge"><b>Époque</b>${periodeHTML(c)}</span>
      <span class="badge"><b>Photos</b>${c.np}</span>
    </div>
    ${c.np ? `<div class="galerie">${gal}</div>` : ""}
    <div class="fiche-corps">
      <div class="texte">
        ${t.h ? `<h2>Histoire</h2><div class="lettrine">${paragraphes(t.h)}</div>` : ""}
        ${t.a ? `<h2>Architecture</h2>${paragraphes(t.a)}` : ""}
        ${t.ha ? `<h2>Les habitants</h2>${paragraphes(t.ha)}` : ""}
        ${t.dv ? `<h2>Informations diverses</h2>${paragraphes(t.dv)}` : ""}
        ${!t.h && !t.a ? `<p><i>Aucun texte n'accompagne cette fiche.</i></p>` : ""}
      </div>
      <aside class="cote">
        <div class="encart auteur-encart"><p>Fiche établie par Jean-Claude Truffet</p></div>
        <div class="encart"><h3>En bref</h3><dl>
          <dt>Commune</dt><dd>${esc(c.commune)}</dd>
          ${c.canton ? `<dt>Canton</dt><dd>${esc(c.canton)}</dd>` : ""}
          <dt>Département</dt><dd>${esc(c.depNom)} (${c.dep})</dd>
          <dt>Région</dt><dd>${esc(c.region)}</dd>
          <dt>Type</dt><dd>${esc(c.type || "non précisé")}</dd>
          <dt>Période</dt><dd>${esc(c.periode || "non précisée")}</dd>
          ${c.lat != null ? `<dt>GPS</dt><dd>${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}</dd>` : ""}
        </dl></div>
        ${c.lat != null ? `<div id="minicarte" class="minicarte" aria-label="Situation sur la carte"></div>` : ""}
        ${liens ? `<div class="encart"><h3>Liens</h3><ul>${liens}</ul></div>` : ""}
        ${voisins.length ? `<div class="encart voisins"><h3>À proximité</h3><ul>${voisins.map(x => `<li><a href="#/c/${x.id}">${esc(x.nom)}</a> <small>${esc(x.commune)}</small></li>`).join("")}</ul></div>` : ""}
      </aside>
    </div>
  </article>`;
  window.chateauxAudience?.vue("f:" + id);
  $$(".galerie button", v).forEach(b => b.onclick = () => ouvrirVisionneuse(c, +b.dataset.i));
  if (c.lat != null && window.L) {
    if (MINI) { MINI.remove(); MINI = null; }
    MINI = L.map("minicarte", { scrollWheelZoom: false, attributionControl: false }).setView([c.lat, c.lon], 11);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18 }).addTo(MINI);
    L.marker([c.lat, c.lon]).addTo(MINI);
  }
}

/* ---------- visionneuse ---------- */
const VIS = { c: null, i: 0 };
function ouvrirVisionneuse(c, i) { VIS.c = c; VIS.i = i; $("#visionneuse").hidden = false; montrerVis(); $(".v-fermer").focus(); }
function montrerVis() {
  const c = VIS.c, v = $("#visionneuse");
  $("img", v).src = photo(c, VIS.i + 1); $("img", v).alt = `${c.nom}, photo ${VIS.i + 1}`;
  $("figcaption", v).textContent = `${c.nom}, ${c.commune} · ${VIS.i + 1} / ${c.np} · Jean-Claude Truffet`;
}
function pas(d) { VIS.i = (VIS.i + d + VIS.c.np) % VIS.c.np; montrerVis(); }
$(".v-fermer").onclick = () => $("#visionneuse").hidden = true;
$(".v-prec").onclick = () => pas(-1);
$(".v-suiv").onclick = () => pas(1);
$("#visionneuse").addEventListener("click", e => { if (e.target.id === "visionneuse") e.currentTarget.hidden = true; });
document.addEventListener("keydown", e => {
  if ($("#visionneuse").hidden) return;
  if (e.key === "Escape") $("#visionneuse").hidden = true;
  if (e.key === "ArrowLeft") pas(-1);
  if (e.key === "ArrowRight") pas(1);
});

/* ---------- carte ---------- */
let CARTE = null, GROUPE = null;
function afficherCarte() {
  if (!window.L) { setTimeout(afficherCarte, 200); return; }
  if (!CARTE) {
    CARTE = L.map("carte", { preferCanvas: true }).setView([46.6, 2.4], 6);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© contributeurs OpenStreetMap" }).addTo(CARTE);
  }
  setTimeout(() => CARTE.invalidateSize(), 50);
  majCarte();
}
function majCarte() {
  if (GROUPE) CARTE.removeLayer(GROUPE);
  GROUPE = L.markerClusterGroup({ chunkedLoading: true, showCoverageOnHover: false, maxClusterRadius: 50 });
  const pts = LISTE.filter(c => c.lat != null);
  GROUPE.addLayers(pts.map(c => L.marker([c.lat, c.lon], { title: c.nom }).bindPopup(() =>
    `<a class="popup" href="#/c/${c.id}">${c.np ? `<img src="${photo(c)}" alt="">` : ""}<span><b>${esc(c.nom)}</b>${esc(c.commune)} (${c.dep})<br><small>${esc(META.familles[c.fam])}</small></span></a>`)));
  CARTE.addLayer(GROUPE);
  $("#carte-compte").textContent = `${nf(pts.length)} château${pts.length > 1 ? "x" : ""} localisé${pts.length > 1 ? "s" : ""} sur ${nf(LISTE.length)} sélectionné${LISTE.length > 1 ? "s" : ""}.`;
  if (pts.length && pts.length < LISTE.length + 1 && LISTE.length < ROWS.length) CARTE.fitBounds(GROUPE.getBounds(), { maxZoom: 12, padding: [30, 30] });
}
