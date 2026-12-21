/* Compteurs agrégés du catalogue. Pas d’identifiant de visiteur ni de recherche dans les requêtes. */
(() => {
  "use strict";
  if (location.origin !== "https://marseille04.github.io" ||
      !location.pathname.startsWith("/chateaux-truffet/")) return;
  const controle = new URLSearchParams(location.search).get("controle-audience") === "1";
  const service = "https://compteur-chateaux.twiggymouse514.chatgpt.site/v1/" + (controle ? "controle" : "vue");
  const refus = "chateaux-truffet:opposition";
  const derniere = "chateaux-truffet:derniere-minute";
  const choix = document.getElementById("audience-choix");
  const etat = document.getElementById("audience-etat");
  const details = document.getElementById("audience-infos");
  const bloque = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1";
  const actif = () => {
    try { return !bloque() && localStorage.getItem(refus) !== "oui"; }
    catch { return false; }
  };
  function afficherChoix() {
    if (!choix || !etat) return;
    if (controle) { choix.hidden = true; details.open = true; etat.textContent = "Test du compteur sans enregistrement…"; return; }
    choix.hidden = bloque();
    etat.textContent = bloque() ? "Votre navigateur a demandé à ne pas participer à la mesure." :
      actif() ? "La mesure est active sur ce navigateur." : "La mesure est désactivée sur ce navigateur.";
    choix.textContent = actif() ? "Ne plus compter mes visites" : "Autoriser la mesure";
  }
  if (choix) choix.onclick = () => {
    try {
      if (actif()) {
        localStorage.setItem(refus, "oui"); localStorage.removeItem(derniere);
      } else localStorage.removeItem(refus);
      afficherChoix();
    } catch { etat.textContent = "Le stockage local est bloqué. Les visites ne sont pas comptées."; }
  };
  afficherChoix();
  window.addEventListener("storage", e => { if (e.key === refus) afficherChoix(); });
  const calendrier = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year:"numeric", month:"2-digit", day:"2-digit" });
  let precedent = "", attente = "";
  async function envoyer(page) {
    if (!controle && !actif()) return;
    const minute = Math.floor(Date.now() / 60000);
    let avant = 0;
    if (!controle) {
      try { avant = Number(localStorage.getItem(derniere)) || 0; localStorage.setItem(derniere, String(minute)); }
      catch { return; }
    }
    const nouveau = !avant || calendrier.format(avant * 60000) !== calendrier.format(minute * 60000);
    const visite = nouveau || minute - avant >= 30 || minute < avant;
    const corps = JSON.stringify({p: page, u: Number(nouveau), v: Number(visite)});
    try {
      const rep = await fetch(service, {
        method: "POST", body: corps, credentials: "omit", referrerPolicy: "no-referrer",
        mode: "cors", redirect: "error", keepalive: true
      });
      if (!rep.ok) throw Error();
      if (controle && etat && (await rep.json()).ok) etat.textContent = "Compteur joignable. Cette consultation est exclue des résultats.";
    } catch {
      if (controle && etat) etat.textContent = "Le test du compteur a échoué. Vérifiez la connexion et les éventuels bloqueurs.";
    }
  }
  function vue(page) {
    if (document.visibilityState === "hidden" || document.prerendering) { attente = page; return; }
    attente = "";
    if (page === precedent) return;
    precedent = page;
    envoyer(page).catch(() => {});
  }
  document.addEventListener("visibilitychange", () => { if (attente) vue(attente); });
  window.addEventListener("pageshow", e => { if (e.persisted && precedent) { const p = precedent; precedent = ""; vue(p); } });
  window.chateauxAudience = {vue};
  if (document.body.classList.contains("rapport")) vue("rapport");
})();
