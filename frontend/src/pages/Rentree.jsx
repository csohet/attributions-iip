import { useEffect, useState } from 'react';
import {
  IconCheck, IconAlertTriangle, IconCopy, IconCalendarEvent, IconScale,
} from '@tabler/icons-react';
import Assistant from '../components/Assistant.jsx';
import { authHeaders } from '../lib/api.js';
import { demander } from '../lib/dialogue.jsx';
import { BulleAide, EnteteCarte, MenuPoints } from '../components/ui.jsx';
import { FriseEtapes } from '../components/graphiques.jsx';

/**
 * Rentrée — ouverture d'une année scolaire.
 *
 * Deux natures d'échéances, deux traitements :
 *  · les échéances légales sont décrites une fois dans le référentiel des
 *    types (règle de date + base légale) : si décret et circulaire n'ont pas
 *    changé, on les reconduit d'un clic ;
 *  · les événements de l'établissement ne se déduisent d'aucun texte : on
 *    reporte ceux de l'an dernier, décalés d'un an, à ajuster.
 */
export default function Rentree({ annee }) {
  const [veille, setVeille] = useState(null);
  const [evenements, setEvenements] = useState([]);
  const [message, setMessage] = useState(null);
  const [detailOuvert, setDetailOuvert] = useState(false);
  /* 3.5.986 — UN TRAIN : 1 Veille réglementaire · 2 Checklist d'ouverture, et un « Étape suivante » en bas (Charles, 4 décembre
     2026 : « tout d'un coup, tout est bon, on code »). */
  const [etape, setEtape] = useState('veille');

  const anneePrecedente = (() => {
    if (!annee) return '';
    const [a1, a2] = annee.split('-').map(Number);
    return `${a1 - 1}-${a2 - 1}`;
  })();

  async function charger() {
    if (!annee) return;
    const [v, e] = await Promise.all([
      fetch(`/api/rentree/veille?annee=${annee}`, { headers: authHeaders() }).then(r => r.ok ? r.json() : null),
      fetch(`/api/rentree/evenements?annee=${annee}`, { headers: authHeaders() }).then(r => r.ok ? r.json() : []),
    ]);
    setVeille(v);
    setEvenements(Array.isArray(e) ? e : []);
  }
  useEffect(() => { charger(); /* eslint-disable-next-line */ }, [annee]);

  async function confirmerVeille(sansChangement) {
    if (!sansChangement) {
      setDetailOuvert(true);
      setMessage({ type: 'info', texte: "Ajustez les types concernés dans Configuration → Référentiel des échéances, puis confirmez-les ici." });
      return;
    }
    const rep = await fetch('/api/rentree/veille', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ annee, sans_changement: true }),
    });
    const j = await rep.json();
    if (!rep.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setMessage({ type: 'ok', texte: `${j.confirmes} type(s) d'échéance reconduits pour ${annee}` });
    await charger();
  }

  async function confirmerType(id) {
    const rep = await fetch('/api/rentree/veille', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ annee, types_confirmes: [id] }),
    });
    if (rep.ok) await charger();
  }

  async function instancier() {
    const rep = await fetch('/api/echeancier/instancier', {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ annee }),
    });
    const j = await rep.json();
    if (!rep.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setMessage({ type: 'ok', texte: `Échéances générées pour ${annee}` });
    await charger();
  }

  async function reporterEvenements() {
    if (!(await demander(`Reporter les événements de ${anneePrecedente} vers ${annee} ?\nLes dates sont décalées de 52 semaines — un samedi reste un samedi — et restent à ajuster.`))) return;
    const rep = await fetch('/api/rentree/reporter-evenements', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ annee, annee_source: anneePrecedente }),
    });
    const j = await rep.json();
    if (!rep.ok) { setMessage({ type: 'err', texte: j.error || 'Erreur' }); return; }
    setMessage({
      type: j.reportes ? 'ok' : 'info',
      texte: j.reportes
        ? `${j.reportes} événement(s) reporté(s) depuis ${anneePrecedente}${j.ignores ? ` · ${j.ignores} déjà présent(s)` : ''}`
        : `Aucun événement à reporter depuis ${anneePrecedente}`,
    });
    await charger();
  }

  return (
    <div className="p-5 space-y-4 max-w-none">
      <div className="flex flex-nowrap items-center gap-2">
        <h2 className="titre-ecran mb-0">Rentrée {annee}</h2>
        <BulleAide titre="La rentrée">
          Ouvrir l'année : reconduire ce qui est réglementaire, puis suivre la checklist d'ouverture. Les moments propres à
          l'établissement (portes ouvertes, sorties, exercice d'évacuation…) se placent dans l'Agenda de l'école.
        </BulleAide>
        <span className="flex-1" />
        {/* 3.5.986 — LES MOMENTS DE L'ANNÉE ONT UNE PLACE : l'Agenda de l'école. Le report des événements de l'an dernier reste
            possible, dans « Plus » (le report décale les dates de 52 semaines : un samedi reste un samedi ; à vérifier ensuite). */}
        <a href="/organisation?onglet=agenda" className="text-second text-iip-blue hover:underline whitespace-nowrap">
          {evenements.length} moment(s) dans l’Agenda de l’école →</a>
        <MenuPoints libelle="Plus" items={[
          { label: `Reporter les événements de ${anneePrecedente}`, onClick: reporterEvenements },
        ]} />
      </div>

      {/* 3.5.986 — un message neutre, liseré d'état (plus d'aplat vert, rouge ou bleu) */}
      {message && (
        <div className="bloc-etat px-4 py-2.5 text-sm flex items-center justify-between" data-etat={message.type === 'err' ? 'corriger' : 'neutre'}>
          <span>{message.texte}</span>
          <button onClick={() => setMessage(null)} className="ml-3 opacity-60">✕</button>
        </div>
      )}

      <div className="max-w-xl">
        <FriseEtapes choisie={etape} onChoisir={setEtape} etapes={[
          { cle: 'veille', libelle: 'Veille réglementaire', etat: veille?.confirme ? 'fait' : etape === 'veille' ? 'courant' : 'avenir' },
          { cle: 'checklist', libelle: 'Checklist d’ouverture', etat: etape === 'checklist' ? 'courant' : 'avenir' },
        ]} />
      </div>

      {/* ── Veille réglementaire ── */}
      {etape === 'veille' && <section className="carte overflow-hidden">
        <EnteteCarte icone={IconScale} titre="Veille réglementaire"
          sous={veille ? `${veille.revus}/${veille.total} type(s) confirmé(s)` : null} />

        <div className="p-4">
          {!veille ? (
            <div className="text-sm text-slate-400">Chargement…</div>
          ) : veille.confirme ? (
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 text-sm text-emerald-700">
                <IconCheck size={16} /> Les échéances légales sont confirmées pour {annee}.
              </div>
              <button onClick={instancier}
                className="bouton bouton-fort">
                Générer les échéances de l'année
              </button>
            </div>
          ) : (
            <>
              <p className="text-sm text-slate-700 mb-3 flex items-center gap-1.5">
                Le décret ou la circulaire de rentrée ont-ils modifié les échéances légales ?
                <BulleAide titre="Les échéances légales">
                  Les dates sont calculées à partir des règles enregistrées une fois pour toutes.
                  Si rien n'a changé, elles se reconduisent sans ressaisie.
                </BulleAide>
              </p>
              <div className="flex gap-2 flex-wrap">
                <button onClick={() => confirmerVeille(true)}
                  className="bouton bouton-fort">
                  Rien n'a changé — reconduire
                </button>
                <button onClick={() => confirmerVeille(false)}
                  className="bouton">
                  Un texte a changé — revoir les types
                </button>
                {veille.a_revoir?.length > 0 && (
                  <button onClick={() => setDetailOuvert(o => !o)}
                    className="px-3 py-1.5 text-sm text-slate-500">
                    {detailOuvert ? 'Masquer' : `Voir les ${veille.a_revoir.length} type(s)`}
                  </button>
                )}
              </div>

              {detailOuvert && veille.a_revoir?.length > 0 && (
                <div className="mt-3 border-t border-slate-100 divide-y divide-slate-100">
                  {veille.a_revoir.map(t => (
                    <div key={t.id} className="flex items-start justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-800">{t.libelle}</div>
                        <div className="text-xs text-slate-500">
                          {t.base_legale || 'Sans base légale renseignée'}
                          {t.derniere_revue && ` · dernière revue ${t.derniere_revue}`}
                        </div>
                      </div>
                      <button onClick={() => confirmerType(t.id)}
                        className="flex-none bouton">
                        Inchangé
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>}

      {/* ── Checklist d'ouverture ── */}
      {etape === 'checklist' && annee && <Assistant cle="annee" params={{ annee }} />}

      {etape === 'veille' && (
        <div className="flex justify-end pt-3 border-t border-slate-200">
          <button type="button" className="bouton" onClick={() => setEtape('checklist')}>Étape suivante : la checklist d’ouverture →</button>
        </div>)}
    </div>
  );
}
