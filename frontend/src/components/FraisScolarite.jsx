// Lucie © 2026 Charles Sohet — tous droits réservés. Programme protégé par le droit d'auteur (Code de droit économique, livre XI). Voir COPYRIGHT.
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { EnteteCarte } from './ui.jsx';
import { authHeaders } from '../lib/api.js';
import { useDroits } from '../lib/droits.js';
import { saisir, informer } from '../lib/dialogue.jsx';
import { FenetreDesinscrire } from './Desinscription.jsx';
import PreviewModal from './PreviewModal.jsx';
import RappelImpayes from './RappelImpayes.jsx';
import { PastilleEtat, TuileEtat } from './ui.jsx';
import { SortiesFiche } from '../lib/sortiesFiche.jsx';

/**
 * Frais de scolarité — RDE, titre V, art. 16 à 20.
 *
 * À distinguer du droit d'inscription, qui revient à la Fédération : ces frais
 * sont fixés par l'établissement et lui restent acquis.
 *
 *   frais administratifs = frais fixes + tarif par période du PAE
 *   acompte              = droit d'inscription (+ DIS) + frais fixes
 *   solde                = tarif × périodes, dû pour l'échéance (art. 17 §2)
 *
 * L'acompte n'est PAS un supplément : il s'impute sur le total (art. 16 §3).
 * Le calcul vient du serveur, qui retient les mêmes périodes que le droit
 * d'inscription — mêmes UE, mêmes dispenses — pour que les deux documents ne
 * se contredisent jamais.
 */
/* L'ONGLET FINANCES EN DEUX COLONNES : le même calcul, rendu en deux
   parties — `partie="du"` (frais d'inscription, décompte, analyse VA, barème) et `partie="paye"` (comment payer, versements, étalement,
   remboursements) ; sans `partie`, tout, comme avant. */
export default function FraisScolarite({ etudId, annee, partie = null, recharge: rechargeExterne = 0, onChange }) {
  const [f, setF] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [detailOuvert, setDetailOuvert] = useState(false);

  const [recharge, setRecharge] = useState(0);
  const [desinscrire, setDesinscrire] = useState(false);
  const [qrPaiement, setQrPaiement] = useState(null);
  // LES REMBOURSEMENTS À FAIRE : unités retirées après un refus en seconde session ; la ligne s'efface quand le
  // remboursement est encodé (un versement négatif, nature « remboursement »).
  const [aRembourser, setARembourser] = useState([]);
  useEffect(() => {
    fetch(`/api/refus-seconde/etudiant/${etudId}/remboursements`, { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : [])).then(l => setARembourser(Array.isArray(l) ? l : [])).catch(() => setARembourser([]));
  }, [etudId, recharge]);
  useEffect(() => {
    if (!f?.virement?.epc) { setQrPaiement(null); return; }
    QRCode.toDataURL(f.virement.epc, { errorCorrectionLevel: 'M', margin: 2, width: 192 }).then(setQrPaiement).catch(() => setQrPaiement(null));
  }, [f?.virement?.epc]);
  const droits = useDroits();
  useEffect(() => {
    let vivant = true;
    (async () => {
      setErreur(null);
      const rep = await fetch(`/api/frais-scolarite/etudiant/${etudId}?annee=${annee}`,
        { headers: authHeaders() });
      if (!vivant) return;
      if (rep.ok) setF(await rep.json());
      else setErreur((await rep.json().catch(() => ({}))).error || 'Calcul indisponible.');
    })();
    return () => { vivant = false; };
  }, [etudId, annee, recharge, rechargeExterne]);
  useEffect(() => { if (recharge) onChange?.(); }, [recharge]); // eslint-disable-line react-hooks/exhaustive-deps

  const eur = n => (n ?? 0).toFixed(2).replace('.', ',') + ' €';
  async function exonerer(d, motifDonne) {
    let motif = null;
    if (motifDonne !== null) {
      // Une boîte annulée rend null : on n'envoie rien (null, côté serveur, retirerait la dispense).
      motif = await saisir({ titre: 'Dispenser cette demande du forfait', obligatoire: true,
        message: 'Pourquoi cette demande ne paie-t-elle pas le forfait d’analyse ?' });
      if (!String(motif || '').trim()) return;
    }
    const rep = await fetch(`/api/frais-scolarite/va-exoneration/${d.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ motif }) });
    const j = await rep.json().catch(() => ({}));
    if (!rep.ok) { informer(`❌ ${j.error || 'Refusé'}`); return; }
    setRecharge(x => x + 1);
  }
  const num = n => String(n ?? 0).replace('.', ',');
  const fr = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
  const aujourdHui = () => new Date().toLocaleDateString('sv-SE');
  // Encaisser : la route est admin/éditeur/secrétariat (la direction et le secrétariat passent comme éditeur).
  const peutEncaisser = droits.passe('admin', 'editeur');
  const [saisie, setSaisie] = useState(null);
  async function encaisser() {
    const rep = await fetch('/api/frais-scolarite/paiement', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ etudiant_id: etudId, annee_scolaire: annee, ...saisie, montant: String(saisie.montant).replace(',', '.') }) });
    const j = await rep.json().catch(() => ({}));
    if (!rep.ok) { informer(`❌ ${j.error || 'Refusé'}`); return; }
    setSaisie(null); setRecharge(x => x + 1);
  }
  /* L'ÉTALEMENT : le secrétariat pose un plan d'échéances sur ce qui reste dû ; les versements s'y imputent seuls. */
  const [plan, setPlan] = useState(null);      // { n, premiere, echeances: [{date, montant}], motif }
  const [rappel, setRappel] = useState(false);  // le rappel des impayés, pour cet étudiant
  const [apercu, setApercu] = useState(null);
  const moisProchain = () => { const d = new Date(); d.setMonth(d.getMonth() + 1, 1); return d.toLocaleDateString('sv-SE'); };

  /* L'ÉTALEMENT SUR MESURE : l'établissement fixe ce qui se paie AUJOURD'HUI (rien, le droit d'inscription, l'acompte, ou un
     montant), puis le reste s'étale en N fois égales ou à « X € par mois » ; chaque échéance reste modifiable, et l'on en
     ajoute ou retire. */
  const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
  const vers = x => r2(x).toFixed(2).replace('.', ',');
  const lu = x => Number(String(x ?? '').replace(',', '.')) || 0;
  /* CE QUI EST DÉJÀ PAYÉ : les versements de Lucie, et pour une année reprise ce que l'ancien logiciel a encaissé (le décompte
     de la reprise : un paiement couvre le droit d'inscription d'abord, puis les frais). */
  const dec = f?.reprise?.decompte || null;
  const payeTout = dec ? Number(dec.paye) || 0 : Number(f?.verse) || 0;
  const resteDI = dec ? Math.min(Number(f?.restant) || 0, Math.max(0, r2(dec.di_reste)))
    : Math.max(0, r2((Number(f?.droit_inscription) || 0) + (Number(f?.droit_specifique) || 0) - payeTout));
  const resteAcompte = Math.min(Number(f?.restant) || 0, Math.max(0, r2((Number(f?.acompte) || 0) - payeTout)));
  const auj = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
  const moisApres = (d0, i) => { const [a, m, j] = d0.split('-').map(Number); const mo = m - 1 + i, an = a + Math.floor(mo / 12), mm = (mo % 12) + 1, der = new Date(an, mm, 0).getDate();
    return `${an}-${String(mm).padStart(2, '0')}-${String(Math.min(j, der)).padStart(2, '0')}`; };
  const maintenantDe = p => Math.min(f.restant, p.maintenant === 'di' ? resteDI : p.maintenant === 'acompte' ? resteAcompte : p.maintenant === 'montant' ? lu(p.montantMaintenant) : 0);
  const composer = p => {
    const tout = r2(f.restant), now = r2(maintenantDe(p)), reste = r2(tout - now);
    const lignes = now > 0 ? [{ date: auj(), montant: vers(now) }] : [];
    if (reste > 0.005) {
      if (p.mode === 'mensuel' && lu(p.parMois) > 0) {
        const pm = r2(lu(p.parMois)), n = Math.min(24, Math.ceil(reste / pm - 0.0001));
        for (let i = 0; i < n; i++) lignes.push({ date: moisApres(p.premiere, i), montant: vers(i === n - 1 ? reste - pm * (n - 1) : pm) });
      } else {
        const nb = Math.max(1, Math.min(12, Number(p.n) || 1)), tot = Math.round(reste * 100), part = Math.floor(tot / nb);
        for (let i = 0; i < nb; i++) lignes.push({ date: moisApres(p.premiere, i), montant: vers((i === nb - 1 ? tot - part * (nb - 1) : part) / 100) });
      }
    }
    return lignes;
  };
  const regler = maj => setPlan(p => { const q = { ...p, ...maj }; return { ...q, echeances: composer(q) }; });
  const ouvrirPlan = () => { const q = { n: 3, mode: 'fois', parMois: '', premiere: moisProchain(), maintenant: resteDI > 0 ? 'di' : 'rien', montantMaintenant: '', motif: '' };
    setPlan({ ...q, echeances: composer(q) }); };
  async function poserPlan() {
    const rep = await fetch('/api/frais-scolarite/etalement', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ etudiant_id: etudId, annee_scolaire: annee, motif: plan.motif,
        echeances: plan.echeances.map(x => ({ date: x.date, montant: String(x.montant).replace(',', '.') })) }) });
    const j = await rep.json().catch(() => ({}));
    if (!rep.ok) { informer(`❌ ${j.error || 'Refusé'}`); return; }
    setPlan(null); setRecharge(x => x + 1);
  }
  async function annulerPlan() {
    const motif = await saisir({ titre: 'Annuler le plan de paiement', obligatoire: true,
      message: 'Le plan reste au dossier, annulé, avec ce motif et votre nom. Le solde redevient dû à l’échéance ordinaire.' });
    if (!String(motif || '').trim()) return;
    const rep = await fetch(`/api/frais-scolarite/etalement/${f.etalement.id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ motif }) });
    const j = await rep.json().catch(() => ({}));
    if (!rep.ok) { informer(`❌ ${j.error || 'Refusé'}`); return; }
    setRecharge(x => x + 1);
  }
  async function imprimerPlan() {
    const rep = await fetch(`/api/frais-scolarite/etudiant/${etudId}/etalement/document?annee=${encodeURIComponent(annee)}`, { headers: authHeaders() });
    const j = await rep.json().catch(() => ({}));
    if (!rep.ok) { informer(`❌ ${j.error || 'Refusé'}`); return; }
    setApercu({ html: j.html, titre: j.titre });
  }
  async function annulerVersement(p) {
    const motif = await saisir({ titre: `Annuler le versement de ${eur(p.montant)}`, obligatoire: true,
      message: 'Le versement reste lisible, barré, avec ce motif et votre nom.' });
    if (!String(motif || '').trim()) return;
    const rep = await fetch(`/api/frais-scolarite/paiement/${p.id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ motif }) });
    const j = await rep.json().catch(() => ({}));
    if (!rep.ok) { informer(`❌ ${j.error || 'Refusé'}`); return; }
    setRecharge(x => x + 1);
  }

  if (erreur) return <div className="text-sm text-slate-400">{erreur}</div>;
  if (!f) return <div className="py-4 text-sm text-slate-400">Calcul en cours…</div>;

  const b = f.bareme || {};
  const soldeRegle = f.verse >= f.total;

  return (<>
    {desinscrire && <FenetreDesinscrire etudId={etudId} annee={annee} onFermer={() => setDesinscrire(false)} onFait={() => { setDesinscrire(false); setRecharge(x => x + 1); }} />}
    <section className="carte overflow-hidden">
      <EnteteCarte titre={partie === 'paye' ? 'Ce qui est payé' : partie === 'du' ? 'Frais d’inscription (IIP)' : 'Calcul des frais'}
        sous={partie === 'paye' ? `Versements, comment payer, étalement · ${annee}` : `RDE art. 16 à 20 · ${annee}${b.defaut ? ' · barème par défaut' : ''}`}>
        {/* DÉSINSCRIRE AUSSI D'ICI : la même fenêtre que l'icône de la liste — aperçu du remboursement (RDE art. 19), puis confirmation. */}
        {peutEncaisser && partie !== 'du' && f.restant > 0.004 && <button type="button" className="bouton" onClick={() => setRappel(true)}>Envoyer un rappel</button>}
        {peutEncaisser && partie !== 'du' && <button type="button" className="bouton" onClick={() => setDesinscrire(true)}>Désinscrire et calculer le remboursement</button>}
      </EnteteCarte>

      <div className="p-4 space-y-3">
        {partie !== 'paye' && (<>
        {/* La formule est écrite en toutes lettres : c'est elle qu'on vient
            vérifier quand un étudiant conteste, pas le seul résultat. */}
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div className="text-second text-slate-600 space-y-0.5">
            {f.sans_frais ? (
              <div>Aucun frais d’inscription complémentaire : la section <b>{f.section}</b> n’en perçoit pas
                (Configuration → Coût des périodes).</div>
            ) : (<>
            <div>
              Frais fixes : <b>{eur(b.frais_fixes)}</b>
            </div>
            <div>
              Périodes du PAE : <b>{f.periodes}</b> × {num(b.par_periode)} €
              = <b>{eur(f.frais_variables)}</b>
            </div></>)}
            <div className="text-xs text-slate-400">
              Hors UE en dispense complète : une unité valorisée n'est pas suivie.
            </div>
          </div>

          <div className="text-right">
            <div className="intertitre">
              Frais administratifs
            </div>
            <div className="text-2xl font-bold text-iip-blue leading-tight">
              {eur(f.frais_administratifs)}
            </div>
          </div>
        </div>

        {/* LE DÉCOMPTE D'UNE ANNÉE REPRISE : DI, FI, ce qui est payé, ce qui reste — l'ancien logiciel fait foi. */}
        {f.reprise?.decompte && (() => { const d = f.reprise.decompte;
          const etat = (paye, reste) => reste > 0.004 ? <PastilleEtat etat="surveiller">reste {eur(reste)}</PastilleEtat> : <PastilleEtat etat="reussi">payé</PastilleEtat>;
          return (
          <div className="pt-3 border-t border-slate-200">
            <table className="w-full text-second">
              <thead><tr className="intertitre border-b"><th className="py-1 text-left">Décompte {annee}</th><th className="py-1 text-right w-28">Dû</th><th className="py-1 text-right w-28">Payé</th><th className="py-1 text-left pl-4 w-40">État</th></tr></thead>
              <tbody>
                <tr className="border-b border-slate-100"><td className="py-1">Droit d’inscription{d.dis ? ' + droit spécifique' : ''}{f.exonere_di ? ' (exonéré)' : ''}</td>
                  <td className="py-1 text-right">{eur(d.di_du)}</td><td className="py-1 text-right">{eur(d.di_paye)}</td><td className="py-1 pl-4">{etat(d.di_paye, d.di_reste)}</td></tr>
                <tr className="border-b border-slate-100"><td className="py-1">Frais d’inscription (FI){f.forfait_va?.du ? ', analyse VA comprise' : ''}</td>
                  <td className="py-1 text-right">{eur(d.fi_du)}</td><td className="py-1 text-right">{eur(d.fi_paye)}</td><td className="py-1 pl-4">{etat(d.fi_paye, d.fi_reste)}</td></tr>
                <tr className="font-semibold"><td className="py-1">Total</td><td className="py-1 text-right">{eur(d.total)}</td><td className="py-1 text-right">{eur(d.paye)}</td>
                  <td className="py-1 pl-4">{d.a_rembourser > 0 ? <PastilleEtat etat="corriger">à rembourser {eur(d.a_rembourser)}</PastilleEtat> : etat(d.paye, d.reste)}</td></tr>
              </tbody>
            </table>
            <div className={`mt-2 text-base font-bold ${d.reste > 0 ? 'text-amber-700' : d.a_rembourser > 0 ? '' : 'text-emerald-700'}`}>
              {d.a_rembourser > 0 ? `À rembourser : ${eur(d.a_rembourser)}` : d.reste > 0 ? `Reste à payer : ${eur(d.reste)}` : 'En ordre : tout est payé.'}
            </div>
          </div>); })()}
        {/* Ce que l'étudiant verse et quand. L'acompte s'impute sur le total. */}
        {!f.reprise && <div className="pt-3 border-t border-slate-200 grid gap-3
                        sm:grid-cols-3 text-second">
          <div>
            <div className="intertitre">
              Acompte à l'inscription
            </div>
            <div className="text-base font-bold text-slate-700">{eur(f.acompte)}</div>
            <div className="text-xs text-slate-400">
              Droit d'inscription + frais fixes · s'impute sur le total
            </div>
          </div>
          <div>
            <div className="intertitre">
              Solde
            </div>
            <div className="text-base font-bold text-slate-700">{eur(f.solde)}</div>
            {f.echeance_solde && (
              <div className="text-xs text-slate-400">
                pour le {fr(f.echeance_solde)}
              </div>
            )}
          </div>
          <div>
            <div className="intertitre">
              Total dû
            </div>
            <div className="text-base font-bold text-iip-blue">{eur(f.total)}</div>
            <div className={`text-xs font-semibold ${soldeRegle ? 'text-emerald-700' : 'text-amber-700'}`}>
              Versé {eur(f.verse)}
              {!soldeRegle && ` · reste ${eur(f.restant)}`}
            </div>
          </div>
        </div>}

        {!f.reprise && !f.acompte_verse && f.verse > 0 && (
          <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200
                          text-second text-amber-900">
            L'acompte n'est pas entièrement versé : {eur(f.verse)} sur {eur(f.acompte)}.
          </div>
        )}

        {/* LE FORFAIT D'ANALYSE DES DEMANDES DE VALORISATION. */}
        {f.forfait_va?.demandes?.length > 0 && (
          <div className="border-t border-slate-200 pt-3 space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-iip-blue">Analyse des demandes de valorisation</span>
              <span className="text-sm font-bold">{eur(f.forfait_va.du)}</span>
            </div>
            <div className="text-xs text-slate-500">Chaque demande se compare aux frais d’inscription de SON unité : non inscrit,
              {` ${eur(f.forfait_va.par_ue)}`} ; frais de l’unité plus bas, portés à ce montant ; sinon {eur(f.forfait_va.supplement_ue)}. Admission : {eur(f.forfait_va.forfait_admission)}.</div>
            <table className="w-full text-second">
              <tbody>{f.forfait_va.demandes.map(d => (
                <tr key={d.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-1">{d.nature === 'admission' ? 'Admission' : `${d.nature} · UE ${d.ue_num}${d.ue_nom ? ` — ${d.ue_nom}` : ''}`}</td>
                  <td className="py-1 text-slate-500">{d.exoneree ? `dispensée du forfait : ${d.exo_motif}` : d.calcul}</td>
                  <td className="py-1 text-right font-semibold whitespace-nowrap">{d.exoneree ? '—' : eur(d.du)}</td>
                  <td className="py-1 text-right">
                    {droits.passe('admin', 'editeur') && (d.exoneree
                      ? <button type="button" className="bouton h-7 px-2" onClick={() => exonerer(d, null)}>Rétablir</button>
                      : <button type="button" className="bouton h-7 px-2" onClick={() => exonerer(d)}>Dispenser…</button>)}
                  </td>
                </tr>))}
              </tbody>
            </table>
          </div>
        )}

        </>)}
        {partie !== 'du' && (<>
        {/* COMMENT PAYER : la communication structurée rattache le virement à ce
            dossier quand l'extrait de compte est importé — Étudiants → Extraits de compte. */}
        {f.virement?.communication && (
          <div className="border-t border-slate-200 pt-3 text-second text-slate-600 flex flex-wrap items-center gap-x-6 gap-y-1">
            {qrPaiement && <img src={qrPaiement} alt="QR code de paiement" width={96} height={96}
              title="À scanner avec l’application bancaire : compte, montant et communication se remplissent seuls." />}
            <div className="flex flex-col gap-1">
              <span>Communication structurée : <b className="text-iip-blue tabular-nums select-all">{f.virement.communication}</b></span>
              <span>Compte : {f.virement.iban ? <b className="select-all">{f.virement.iban}</b>
                : <span className="text-amber-700">à renseigner dans Configuration → Identité (sans lui, pas de QR code)</span>}</span>
              {f.virement.montant && f.virement.epc && <span>Le QR code porte <b>{eur(f.virement.montant)}</b>{f.acompte_verse ? '' : ' (acompte)'}.</span>}
            </div>
          </div>
        )}

        {/* LES VERSEMENTS : la route existait, aucun écran ne l'appelait — les
            versements ne s'encodaient donc pas, et « reste à payer » était faux pour tous.
            Un versement s'ANNULE avec un motif, il ne s'efface pas. */}
        {/* L'ANNÉE REPRISE : l'ancien logiciel a facturé ; c'est son montant qui fait foi. */}
        {f.reprise && (
          <div className="bloc-etat px-3 py-2 text-second" data-etat={f.reprise.rembourser_reste > 0 || f.reprise.restant > 0 ? 'surveiller' : 'reussi'}>
            <b>{annee} : frais facturés par l’ancien logiciel — c’est ce montant qui fait foi.</b>{' '}
            {f.reprise.dans_la_liste
              ? <>Selon sa liste des impayés : {f.reprise.du > 0 ? `${eur(f.reprise.du)} dus` : ''}{f.reprise.a_rembourser > 0 ? `${eur(f.reprise.a_rembourser)} à rembourser (trop-perçu)` : ''}{!f.reprise.du && !f.reprise.a_rembourser ? 'rien de dû' : ''}.</>
              : <>L’étudiant n’est pas dans sa liste des impayés : il est en ordre.</>}
            {f.reprise.verse_apres ? <> Encodé depuis la reprise : {eur(f.reprise.verse_apres)}.</> : null}
            {' '}{f.reprise.rembourser_reste > 0 ? <b>Remboursement à faire : {eur(f.reprise.rembourser_reste)} (un versement négatif, nature « Remboursement »).</b>
              : f.reprise.restant > 0 ? <b>Reste à payer : {eur(f.reprise.restant)}.</b> : <b>Plus rien à payer.</b>}
            <span className="text-slate-500"> Payé : les versements encodés. Dû : ce qui a été payé plus ce que l’ancien logiciel réclame encore. Le calcul de Lucie ({eur(f.reprise.decompte?.total_lucie)}) reste affiché pour mémoire.</span>
          </div>)}
        {aRembourser.map(x => (
          <div key={x.id} className="bloc-etat px-3 py-2 text-second" data-etat="surveiller">
            <b>Remboursement à faire : {eur(x.reste)}</b> — unités retirées après le refus en seconde session de l’UE {x.ue_num} {x.ue_nom}
            {' '}({x.annee_scolaire}, le {String(x.traite_le || '').slice(0, 10).split('-').reverse().join('/')}). Il s’encode comme un versement négatif, nature « Remboursement ».
          </div>))}
        {/* L'ÉTALEMENT */}
        {(f.etalement || (peutEncaisser && f.restant > 0)) && (
        <div className="border-t border-slate-200 pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-iip-blue">Étalement du paiement</span>
            {f.etalement && <span className="flex gap-2">
              {/* Le plan à signer passe au bandeau de la fiche. */}
              <SortiesFiche items={[{ label: 'Plan de paiement à signer', onClick: imprimerPlan }]} />
              <button type="button" className="bouton-sortir bouton h-8" onClick={imprimerPlan}>Le plan à signer</button>
              {peutEncaisser && <button type="button" className="bouton h-8" onClick={ouvrirPlan}>Refaire le plan</button>}
              {peutEncaisser && <button type="button" className="bouton bouton-detruire h-8" onClick={annulerPlan}>Annuler</button>}
            </span>}
            {!f.etalement && peutEncaisser && !plan && <button type="button" className="bouton h-8" onClick={ouvrirPlan}>Étaler le paiement</button>}
          </div>
          {f.etalement && (<>
            <p className="text-second text-slate-500 m-0">
              {eur(f.etalement.montant)} étalés en {f.etalement.echeances.length} échéances — accordé le {fr(f.etalement.accorde_le)}{f.etalement.accorde_par ? ` par ${f.etalement.accorde_par}` : ''} · {f.etalement.motif}.
              {' '}Les versements encodés depuis s’imputent dans l’ordre : {eur(f.etalement.verse_sur_plan)} versés sur le plan.
            </p>
            <table className="w-full text-second">
              <thead><tr className="intertitre border-b">
                <th className="py-1 text-left w-10">N°</th><th className="py-1 text-left w-28">Échéance</th>
                <th className="py-1 text-right w-24">Montant</th><th className="py-1 text-right w-24">Versé</th><th className="py-1 text-left pl-4">État</th></tr></thead>
              <tbody>{f.etalement.echeances.map(x => (
                <tr key={x.rang} className="border-b border-slate-100 last:border-0">
                  <td className="py-1">{x.rang}</td><td className="py-1">{fr(x.date)}</td>
                  <td className="py-1 text-right font-semibold">{eur(x.montant)}</td>
                  <td className="py-1 text-right text-slate-500">{eur(x.paye)}</td>
                  <td className="py-1 pl-4">{x.payee ? <PastilleEtat etat="reussi">versée</PastilleEtat>
                    : x.en_retard ? <PastilleEtat etat="corriger">en retard · reste {eur(x.reste)}</PastilleEtat>
                    : <PastilleEtat etat="neutre">à venir</PastilleEtat>}</td>
                </tr>))}</tbody>
            </table>
          </>)}
          {plan && (
            <div className="space-y-2 text-second">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-0.5">À payer aujourd’hui
                  <select className="controle" value={plan.maintenant} onChange={e => regler({ maintenant: e.target.value })}>
                    <option value="rien">rien</option>
                    {resteDI > 0 && <option value="di">le droit d’inscription ({eur(resteDI)})</option>}
                    {resteAcompte > 0 && <option value="acompte">l’acompte : droit + frais fixes ({eur(resteAcompte)})</option>}
                    <option value="montant">un montant…</option>
                  </select></label>
                {plan.maintenant === 'montant' && <label className="flex flex-col gap-0.5">Montant
                  <input className="controle w-28 text-right" inputMode="decimal" value={plan.montantMaintenant} onChange={e => regler({ montantMaintenant: e.target.value })} /></label>}
                <label className="flex flex-col gap-0.5">Le reste
                  <select className="controle" value={plan.mode} onChange={e => regler({ mode: e.target.value })}>
                    <option value="fois">en plusieurs fois égales</option>
                    <option value="mensuel">un montant par mois</option>
                  </select></label>
                {plan.mode === 'fois'
                  ? <label className="flex flex-col gap-0.5">Nombre
                      <select className="controle" value={plan.n} onChange={e => regler({ n: Number(e.target.value) })}>
                        {[1, 2, 3, 4, 5, 6, 8, 10, 12].map(n => <option key={n} value={n}>{n} fois</option>)}</select></label>
                  : <label className="flex flex-col gap-0.5">Par mois
                      <input className="controle w-28 text-right" inputMode="decimal" placeholder="ex. 50" value={plan.parMois} onChange={e => regler({ parMois: e.target.value })} /></label>}
                <label className="flex flex-col gap-0.5">À partir du
                  <input type="date" className="controle" value={plan.premiere} onChange={e => regler({ premiere: e.target.value })} /></label>
                <span className="text-slate-500 pb-2">sur {eur(f.restant)} restant dus{payeTout > 0 ? ` · ${eur(payeTout)} déjà payés${dec ? ' (dont l’ancien logiciel)' : ''}` : ''}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {plan.echeances.map((x, i) => (
                  <span key={i} className="flex items-center gap-1 border border-slate-200 rounded-champ px-2 py-1">
                    <b>{i + 1}</b>
                    <input type="date" className="controle !h-8" value={x.date} onChange={e => setPlan(p => ({ ...p, echeances: p.echeances.map((y, k) => (k === i ? { ...y, date: e.target.value } : y)) }))} />
                    <input className="controle !h-8 w-24 text-right" inputMode="decimal" value={x.montant} onChange={e => setPlan(p => ({ ...p, echeances: p.echeances.map((y, k) => (k === i ? { ...y, montant: e.target.value } : y)) }))} /> €
                    <button type="button" className="text-slate-400 hover:text-slate-700 px-1" title="Retirer cette échéance" aria-label="Retirer cette échéance"
                      onClick={() => setPlan(p => ({ ...p, echeances: p.echeances.filter((_, k) => k !== i) }))}>×</button>
                  </span>))}
                <button type="button" className="bouton !h-9" onClick={() => setPlan(p => { const der = p.echeances[p.echeances.length - 1];
                  const t = p.echeances.reduce((s2, y) => s2 + lu(y.montant), 0);
                  return { ...p, echeances: [...p.echeances, { date: der ? moisApres(der.date, 1) : p.premiere, montant: vers(Math.max(0, f.restant - t)) }] }; })}>+ une échéance</button>
                <button type="button" className="bouton !h-9" title="La dernière échéance prend ce qui manque (ou rend le trop)" onClick={() => setPlan(p => {
                  if (!p.echeances.length) return p; const avant = p.echeances.slice(0, -1).reduce((s2, y) => s2 + lu(y.montant), 0);
                  return { ...p, echeances: p.echeances.map((y, k) => (k === p.echeances.length - 1 ? { ...y, montant: vers(f.restant - avant) } : y)) }; })}>Ajuster la dernière</button>
              </div>
              {(() => { const t = plan.echeances.reduce((s, x) => s + (Number(String(x.montant).replace(',', '.')) || 0), 0);
                return Math.abs(t - f.restant) > 0.005 && <p className="m-0" style={{ color: 'var(--c-attente)' }}>Les échéances font {eur(t)} pour {eur(f.restant)} restant dus{t < f.restant ? ' : le reste suivra l’échéance ordinaire.' : '.'}</p>; })()}
              <label className="flex flex-col gap-0.5">Motif (la demande de l’étudiant, sa situation)
                <textarea className="controle !h-auto py-1.5" rows={3} spellCheck lang="fr" data-correcteur="oui" data-reponses="etalement-motif" value={plan.motif} onChange={e => setPlan(p => ({ ...p, motif: e.target.value }))} /></label>
              <div className="flex gap-2">
                <button type="button" className="bouton bouton-fort h-9" disabled={String(plan.motif).trim().length < 3} onClick={poserPlan}>{f.etalement ? 'Remplacer le plan' : 'Accorder l’étalement'}</button>
                <button type="button" className="bouton h-9" onClick={() => setPlan(null)}>Annuler</button>
              </div>
            </div>)}
        </div>)}
        {apercu && <PreviewModal html={apercu.html} titre={apercu.titre} onClose={() => setApercu(null)} />}
        {rappel && <RappelImpayes ids={[etudId]} onFermer={() => setRappel(false)} />}
        <div className="border-t border-slate-200 pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-iip-blue">Versements</span>
            {/* OÙ VIRER UN REMBOURSEMENT : le compte encodé dans Identité, en lecture.
                Le serveur ne le rend qu'à la direction et au secrétariat. */}
            {'compte_etudiant' in f && (
              <span className="text-second text-slate-600 ml-auto mr-2" title="Compte de l’étudiant pour un remboursement (fiche → Identité)">
                {f.compte_etudiant
                  ? <>Remboursement vers <b className="font-mono">{String(f.compte_etudiant.iban).replace(/(.{4})/g, '$1 ').trim()}</b>
                      {f.compte_etudiant.bic ? ` · ${f.compte_etudiant.bic}` : ''}{f.compte_etudiant.titulaire_compte ? ` · au nom de ${f.compte_etudiant.titulaire_compte}` : ''}</>
                  : <span className="text-slate-400">Pas de compte bancaire encodé (fiche → Identité)</span>}
              </span>)}
            {peutEncaisser && !saisie && (
              <button type="button" className="bouton h-8" onClick={() => setSaisie({ date_paiement: aujourdHui(),
                montant: f.restant > 0 ? String(f.acompte_verse ? f.restant : Math.min(f.restant, f.acompte - f.verse)).replace('.', ',') : '',
                nature: f.acompte_verse ? 'solde' : 'acompte', moyen: 'virement', remarque: '' })}>Encoder un versement</button>)}
          </div>
          {saisie && (
            <div className="flex flex-wrap items-end gap-2 text-second">
              <label className="flex flex-col gap-0.5">Date
                <input type="date" className="controle" value={saisie.date_paiement} onChange={e => setSaisie(x => ({ ...x, date_paiement: e.target.value }))} /></label>
              <label className="flex flex-col gap-0.5">Montant (€)
                <input className="controle w-28 text-right" inputMode="decimal" value={saisie.montant} onChange={e => setSaisie(x => ({ ...x, montant: e.target.value }))} /></label>
              <label className="flex flex-col gap-0.5">Nature
                <select className="controle" value={saisie.nature} onChange={e => setSaisie(x => ({ ...x, nature: e.target.value }))}>
                  {[['acompte', 'Acompte'], ['solde', 'Solde'], ['analyse_va', 'Analyse VA'], ['duplicata', 'Duplicata'], ['autre', 'Autre'], ['remboursement', 'Remboursement (négatif)']]
                    .map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select></label>
              <label className="flex flex-col gap-0.5">Moyen
                <select className="controle" value={saisie.moyen} onChange={e => setSaisie(x => ({ ...x, moyen: e.target.value }))}>
                  {[['virement', 'Virement'], ['bancontact', 'Bancontact'], ['especes', 'Espèces'], ['autre', 'Autre']]
                    .map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select></label>
              <label className="flex flex-col gap-0.5 flex-1 min-w-[10rem]">Remarque
                <input className="controle" value={saisie.remarque} placeholder="communication du virement…" onChange={e => setSaisie(x => ({ ...x, remarque: e.target.value }))} /></label>
              <button type="button" className="bouton bouton-fort h-9" onClick={encaisser}>Enregistrer</button>
              <button type="button" className="bouton h-9" onClick={() => setSaisie(null)}>Annuler</button>
            </div>)}
          {f.paiements.length ? (
            <table className="w-full text-second">
              <thead>
                <tr className="intertitre border-b">
                  <th className="py-1 text-left w-28">Date</th>
                  <th className="py-1 text-left">Nature</th>
                  <th className="py-1 text-left">Moyen</th>
                  <th className="py-1 text-left">Encodé par</th>
                  <th className="py-1 text-right w-24">Montant</th>
                  <th className="w-20" />
                </tr>
              </thead>
              <tbody>
                {f.paiements.map(p => (
                  <tr key={p.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-1 text-slate-600">{fr(p.date_paiement)}</td>
                    <td className="py-1 text-slate-600">{p.nature || '—'}{p.remarque ? <span className="text-slate-400"> · {p.remarque}</span> : ''}</td>
                    <td className="py-1 text-slate-500">{p.moyen || '—'}</td>
                    <td className="py-1 text-slate-500">{p.encode_par || '—'}</td>
                    <td className="py-1 text-right font-semibold">{eur(p.montant)}</td>
                    <td className="py-1 text-right">{peutEncaisser && (
                      <button type="button" className="text-xs text-slate-400 hover:text-iip-texte underline" onClick={() => annulerVersement(p)}>annuler</button>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-second text-slate-400 m-0">Aucun versement encodé.</p>}
          {!!f.paiements_annules?.length && (
            <button type="button" onClick={() => setDetailOuvert(o => !o)} className="text-second text-slate-500 underline">
              {detailOuvert ? 'Masquer les versements annulés' : `${f.paiements_annules.length} versement(s) annulé(s)`}
            </button>)}
          {detailOuvert && f.paiements_annules?.map(p => (
            <div key={p.id} className="text-second text-slate-500">
              <span className="line-through decoration-slate-400">{fr(p.date_paiement)} · {p.nature} · {eur(p.montant)}</span>
              {' '}— annulé le {fr(String(p.annule_le).slice(0, 10))} par {p.annule_par} : {p.annule_motif}
            </div>))}
        </div>

        </>)}
        {/* Le barème complet : ces tarifs-là ne dépendent pas du PAE, mais on
            vient les chercher ici et nulle part ailleurs. */}
        {partie !== 'paye' && <div className="pt-3 border-t border-slate-200 text-xs text-slate-500
                        flex flex-wrap gap-x-5 gap-y-1">
          <span>Duplicata de carte : <b>{eur(b.duplicata_carte)}</b></span>
          <span>Duplicata de document : <b>{eur(b.duplicata_document)}</b></span>
          <span>Copie d'épreuve : <b>{eur(b.copie_epreuve_page)}</b> la page</span>
        </div>}
      </div>
    </section>
  </>);
}


/* LES TROIS TUILES EN TÊTE DE L'ONGLET FINANCES (projet B) : dû pour l'année, payé, reste — ou en ordre, ou à rembourser. Une
   année reprise suit le décompte de l'ancien logiciel. */
export function SyntheseFinances({ etudId, annee, recharge = 0 }) {
  const [f, setF] = useState(null);
  useEffect(() => {
    let vivant = true;
    fetch(`/api/frais-scolarite/etudiant/${etudId}?annee=${annee}`, { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : null)).then(j => { if (vivant) setF(j); }).catch(() => {});
    return () => { vivant = false; };
  }, [etudId, annee, recharge]);
  if (!f) return null;
  const eur = n => (Number(n) || 0).toFixed(2).replace('.', ',') + ' €';
  const d = f.reprise?.decompte;
  const total = d ? d.total : f.total, paye = d ? d.paye : f.verse, reste = d ? d.reste : f.restant;
  const rembourser = d ? d.a_rembourser : 0;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <TuileEtat valeur={eur(total)} libelle={`dû pour ${annee}`} precision={d ? `ancien logiciel · Lucie calcule ${eur(d.total_lucie)}` : `DI ${eur(f.droit_inscription)}${f.droit_specifique ? ` · DIS ${eur(f.droit_specifique)}` : ''} · frais ${eur(f.frais_administratifs)}`} />
      <TuileEtat etat={paye > 0 ? 'reussi' : 'neutre'} valeur={eur(paye)} libelle="payé" precision={`${f.paiements?.length || 0} versement(s) encodé(s)`} />
      {rembourser > 0
        ? <TuileEtat etat="corriger" valeur={eur(rembourser)} libelle="à rembourser" precision="un versement négatif, nature « Remboursement »" />
        : reste > 0.004
          ? <TuileEtat etat="surveiller" valeur={eur(reste)} libelle="reste à payer" precision={f.etalement ? `étalé : prochaine échéance ${f.etalement.prochaine ? eur(f.etalement.prochaine.reste) : '—'}` : (d ? 'ancien logiciel' : `échéance ${String(f.echeance_solde || '').split('-').reverse().join('/')}`)} />
          : <TuileEtat etat="reussi" valeur="En ordre" libelle="plus rien à payer" />}
    </div>);
}
