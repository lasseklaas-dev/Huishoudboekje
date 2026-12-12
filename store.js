/* Opslag in de browser, controle van ingelezen gegevens, back-up en samenvoegen. */
(function (root) {
  'use strict';
  const SLEUTEL = 'huishoudboekje.v1';
  const nuYm = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

  const s = (def = '') => v => typeof v === 'string' ? v.slice(0, 2000) : def;
  const n = (def = 0, min = 0, max = 1e10) => v => {
    const x = Number(v);
    return v === '' || v === null || !Number.isFinite(x) ? def : Math.min(max, Math.max(min, x));
  };
  const b = def => v => typeof v === 'boolean' ? v : def;
  const e = (...opts) => v => opts.includes(String(v)) ? String(v) : opts[0];
  const maand = leeg => v => /^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(v) ? v : (leeg ? '' : nuYm());
  const datum = v => /^\d{4}-\d\d-\d\d$/.test(v) ? v : '';
  const lijst = vorm => v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object').map(x => schoon(vorm, x)) : [];
  const persoon = v => Number(v) === 1 ? 1 : 0;

  const nieuwId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const id = v => typeof v === 'string' && /^[a-z0-9]{1,40}$/i.test(v) ? v : nieuwId();

  function schoon(vorm, x) {
    const uit = {};
    for (const k in vorm) uit[k] = vorm[k](x[k]);
    return uit;
  }

  const basis = { id, ts: n(0, 0, 1e15) };
  const VORMEN = {
    inkomens: { ...basis, persoon, soort: e('salaris', 'vakantiegeld', '13e', 'bonus', 'toeslag', 'overig'), omschrijving: s(), bedrag: n(), frequentie: e('maand', '4weken', 'jaar', 'eenmalig'), maand: n(5, 1, 12), vanaf: maand(), tot: maand(true) },
    hypotheek: {
      ...basis, naam: s('Leningdeel'), type: e('annuiteit', 'lineair', 'aflossingsvrij'), bedrag: n(), start: maand(), looptijd: n(360, 1, 600), rente: n(0, 0, 30), rentevastTot: maand(true), aftrekbaar: b(true),
      wijzigingen: lijst({ id, vanaf: maand(), rente: n(0, 0, 30) }),
      extra: lijst({ id, maand: maand(), bedrag: n(), effect: e('maandlast', 'looptijd') })
    },
    leningen: { ...basis, naam: s('Lening'), soort: e('persoonlijk', 'studie', 'auto', 'krediet', 'familie', 'overig'), saldo: n(), peildatum: maand(), rente: n(0, 0, 100), maandbedrag: n(), looptijd: n(0, 0, 600), extra: lijst({ id, maand: maand(), bedrag: n() }) },
    sparen: { ...basis, naam: s('Spaarrekening'), saldo: n(), peildatum: maand(), rente: n(0, 0, 30), inleg: n(), doel: n() },
    lasten: { ...basis, naam: s(), categorie: s('Overig'), bedrag: n(), frequentie: e('maand', 'week', '4weken', 'kwartaal', 'halfjaar', 'jaar'), dag: n(1, 1, 31), maand: n(1, 1, 12), wie: e('samen', '0', '1') },
    uitgaven: { ...basis, datum, bedrag: n(0, -1e10), categorie: s('Overig'), betaler: e('samen', '0', '1'), gedeeld: b(true), notitie: s() },
    boodschappen: { ...basis, tekst: s(), klaar: b(false) },
    taken: { ...basis, tekst: s(), datum, wie: e('samen', '0', '1'), herhaal: e('', 'week', 'maand', 'jaar'), klaar: b(false) }
  };
  const COLLECTIES = Object.keys(VORMEN);

  // Getal of leeg (leeg = de app stelt zelf een waarde voor).
  const optie = (def, min = 0, max = 1e10) => v => v === undefined ? def : (v === '' || v === null || !Number.isFinite(Number(v)) ? '' : Math.min(max, Math.max(min, Number(v))));
  const SCENARIO = {
    bedrag: optie(''), eenmalig: n(0), jaren: n(10, 1, 40), buffer: optie(''), eerstBuffer: b(true),
    spaarrente: optie('', 0, 30), rendLaag: n(1, -10, 30), rendVerwacht: n(5, -10, 30), rendHoog: n(8, -10, 30), renteNa: optie('', 0, 30),
    pensioenNu: n(38.16, 0, 60), pensioenLater: n(20, 0, 60),
    box3: b(true), vrij: n(60280), fSpaar: n(1.28, 0, 20), fBeleg: n(6.38, 0, 20), b3tarief: n(36, 0, 60),
    mixHyp: n(0, 0, 100), mixLen: n(0, 0, 100), mixSpaar: n(0, 0, 100), mixBeleg: n(0, 0, 100), mixPensioen: n(0, 0, 100)
  };

  function instellingen(x) {
    x = x && typeof x === 'object' ? x : {};
    const budgetten = {};
    if (x.budgetten && typeof x.budgetten === 'object') {
      for (const k of Object.keys(x.budgetten).slice(0, 50)) {
        const v = Number(x.budgetten[k]);
        if (v > 0 && k !== '__proto__') budgetten[k.slice(0, 60)] = v;
      }
    }
    const namen = Array.isArray(x.namen) ? x.namen : [];
    return {
      ts: n(0, 0, 1e15)(x.ts),
      namen: [s()(namen[0]) || 'Persoon 1', s()(namen[1]) || 'Persoon 2'],
      verdeling: e('inkomen', 'gelijk', 'eigen')(x.verdeling),
      aandeel: n(50, 0, 100)(x.aandeel),
      woz: n()(x.woz),
      forfait: n(0.35, 0, 10)(x.forfait),
      tarief: n(0, 0, 60)(x.tarief),
      budgetten,
      scenario: schoon(SCENARIO, x.scenario && typeof x.scenario === 'object' ? x.scenario : {}),
      notitie: typeof x.notitie === 'string' ? x.notitie.slice(0, 20000) : ''
    };
  }

  function normaliseer(x) {
    x = x && typeof x === 'object' ? x : {};
    const d = { versie: 1, instellingen: instellingen(x.instellingen), deleted: {}, meta: { laatsteBackup: datum(x.meta && x.meta.laatsteBackup), voorbeeld: !!(x.meta && x.meta.voorbeeld) } };
    COLLECTIES.forEach(c => { d[c] = lijst(VORMEN[c])(x[c]); });
    if (x.deleted && typeof x.deleted === 'object') {
      for (const k in x.deleted) if (/^[a-z0-9]{1,40}$/i.test(k)) d.deleted[k] = Number(x.deleted[k]) || 0;
    }
    return d;
  }

  /* Samenvoegen van twee apparaten: per regel wint de laatst gewijzigde; verwijderingen blijven gelden. */
  function samenvoegen(eigen, ander) {
    const uit = normaliseer(eigen);
    const a = normaliseer(ander);
    for (const k in a.deleted) uit.deleted[k] = Math.max(uit.deleted[k] || 0, a.deleted[k]);
    COLLECTIES.forEach(c => {
      const map = new Map(uit[c].map(x => [x.id, x]));
      a[c].forEach(x => { const h = map.get(x.id); if (!h || x.ts > h.ts) map.set(x.id, x); });
      uit[c] = [...map.values()].filter(x => !(uit.deleted[x.id] >= x.ts));
    });
    if (a.instellingen.ts > uit.instellingen.ts) uit.instellingen = a.instellingen;
    return uit;
  }

  let fout = '';
  function laad() {
    let ruw = null;
    try { ruw = localStorage.getItem(SLEUTEL); }
    catch (_) { fout = 'Deze browser staat opslaan niet toe (privévenster?). Wat je invoert is weg zodra je de app sluit.'; }
    if (!ruw) return normaliseer({});
    try { return normaliseer(JSON.parse(ruw)); }
    catch (_) {
      try { localStorage.setItem(SLEUTEL + '.beschadigd', ruw); } catch (__) { /* geen ruimte */ }
      fout = 'De opgeslagen gegevens waren niet leesbaar. Er is een kopie bewaard; zet je laatste back-up terug.';
      return normaliseer({});
    }
  }
  function bewaar(d) {
    try { localStorage.setItem(SLEUTEL, JSON.stringify(d)); fout = ''; }
    catch (_) { fout = 'Opslaan is niet gelukt. Maak nu een back-up via Instellingen.'; }
  }

  const api = { SLEUTEL, COLLECTIES, VORMEN, schoon, laad, bewaar, normaliseer, samenvoegen, nieuwId, nuYm, fout: () => fout };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Store = api;
})(this);
