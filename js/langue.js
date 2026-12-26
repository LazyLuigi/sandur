// Les deux langues du jeu : l'anglais d'abord, le francais au choix. Les deux textes s'ecrivent cote a cote, la ou ils servent : L2('Wave', 'Vague').
// La radio, elle, parle toujours anglais.
export const langue = { fr: false };
export const L2 = (en, fr) => langue.fr ? fr : en;
export const virgule = s => langue.fr ? s.replace('.', ',') : s; // 1.2 km ou 1,2 km
export const milliers = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, langue.fr ? ' ' : ','); // 12,500 ou 12 500
export const deux = t => langue.fr ? t.replace(/ ([:!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0') : t; // en francais, pas de deux-points seul en debut de ligne
// les textes de la page : l'anglais est dans index.html, le francais juste a cote, dans data-fr
export function traduire(v) {
  langue.fr = v === 'fr'; document.documentElement.lang = langue.fr ? 'fr' : 'en';
  for (const e of document.querySelectorAll('[data-fr]')) { if (e.dataset.en === undefined) e.dataset.en = e.textContent; e.textContent = langue.fr ? e.dataset.fr : e.dataset.en; }
  for (const e of document.querySelectorAll('[data-fr-nom]')) { if (e.dataset.enNom === undefined) e.dataset.enNom = e.getAttribute('aria-label'); e.setAttribute('aria-label', langue.fr ? e.dataset.frNom : e.dataset.enNom); }
}
