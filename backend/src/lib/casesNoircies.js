// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
/* UNE CASE COCHÉE SE NOIRCIT, ELLE NE SE CROISE PAS. Une seule règle pour les trois façons dont Lucie coche :
   - les pièces composées (HTML, Word écrit par Lucie) emploient le glyphe CASE_NOIRE au lieu de ☒ / ☑ ;
   - les formulaires Word officiels (cases « FORMCHECKBOX » des modèles FWB, STIB…) : `noircirWord` remplace, à la
     dernière étape, chaque case cochée par un carré plein dans la police et la taille de la case ; une case vide reste
     un champ de Word, que l'on peut encore cocher ;
   - les formulaires PDF (pdf-lib) : `noircirPdf` remplit l'intérieur de la case. */

export const CASE_NOIRE = '■';
export const CASE_VIDE = '☐';
export const caseTexte = v => (v ? CASE_NOIRE : CASE_VIDE);

/** Les cases cochées d'un document.xml de Word, rendues en carré plein. */
export function noircirWord(xml) {
  return String(xml).replace(
    /<w:r\b(?:(?!<\/w:r>)[\s\S])*?<w:fldChar w:fldCharType="begin"[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:checkBox>([\s\S]*?)<\/w:checkBox>[\s\S]*?<w:fldChar w:fldCharType="end"\s*\/>\s*<\/w:r>/g,
    (tout, corps) => {
      const coche = /<w:checked(?:\s+w:val="(?:1|true)")?\s*\/>/.test(corps)
        || (!/<w:checked\s+w:val="(?:0|false)"/.test(corps) && /<w:default w:val="(?:1|true)"\s*\/>/.test(corps));
      if (!coche) return tout;
      // La première exécution porte la mise en forme de la case (police, taille) : on la garde.
      /* LA CASE COCHÉE A LA TAILLE DE LA CASE VIDE : Word dessine une case de formulaire à la hauteur du texte, le carré
         plein « ■ » n'en fait qu'environ les deux tiers. On l'agrandit d'autant et on l'abaisse sur la ligne. */
      let rPr = (/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(tout.slice(0, tout.indexOf('<w:fldChar'))) || [''])[0];
      const sz = Number((/<w:sz w:val="(\d+)"/.exec(rPr) || [])[1]) || 20;
      const grand = Math.round(sz * 1.5);
      let sans = rPr ? rPr.replace(/<w:sz w:val="\d+"\/>|<w:szCs w:val="\d+"\/>|<w:position w:val="-?\d+"\/>|<w:rFonts\b[^>]*\/>/g, '') : '<w:rPr></w:rPr>';
      // UNE SEULE POLICE POUR LE CARRÉ : sa taille ne dépend plus de la police du texte voisin (Times, Calibri…).
      sans = sans.replace('<w:rPr>', `<w:rPr><w:rFonts w:ascii="DejaVu Sans" w:hAnsi="DejaVu Sans" w:cs="DejaVu Sans"/>`);
      // L'ordre des propriétés est celui du schéma de Word : position et taille avant le surlignage, le soulignement, la langue…
      const ajout = `<w:position w:val="-${Math.round(sz * 0.04)}"/><w:sz w:val="${grand}"/><w:szCs w:val="${grand}"/>`;
      const apres = /<w:(?:highlight|u|effect|bdr|shd|fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath)\b/.exec(sans);
      rPr = apres ? sans.slice(0, apres.index) + ajout + sans.slice(apres.index) : sans.replace('</w:rPr>', `${ajout}</w:rPr>`);
      return `<w:r>${rPr}<w:t>${CASE_NOIRE}</w:t></w:r>`;
    });
}

/** Une case de PDF (coin haut gauche x, haut ; côté en points) remplie de la couleur donnée. pdf-lib : y compte du bas. */
export function noircirPdf(page, x, haut, cote, couleur) {
  const H = page.getSize().height;
  const marge = Math.max(1.2, cote * 0.16);
  page.drawRectangle({ x: x + marge, y: H - haut - cote + marge, width: cote - 2 * marge, height: cote - 2 * marge, color: couleur });
}
