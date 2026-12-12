/* Rekenmotor: alleen pure functies, geen DOM. Ook te testen met Node. */
(function (root) {
  'use strict';

  // Maanden worden bewaard als "JJJJ-MM" en intern als doorlopend getal.
  const mi = ym => { const [y, m] = String(ym).split('-').map(Number); return y * 12 + (m - 1); };
  const ym = i => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
  const jaarVan = i => Math.floor(i / 12);
  const maandVan = i => (i % 12) + 1;
  const rond = n => Math.round((n + Number.EPSILON) * 100) / 100;

  function annuiteit(saldo, r, n) {
    if (n <= 0) return saldo;
    if (r === 0) return saldo / n;
    return saldo * r / (1 - Math.pow(1 + r, -n));
  }

  /* Aflosschema van één leningdeel.
     Extra aflossingen gaan in vóór de rente van die maand wordt berekend. */
  function schemaDeel(d) {
    const start = mi(d.start), n = Math.max(1, Math.round(d.looptijd));
    const wijz = (d.wijzigingen || []).slice().sort((a, b) => mi(a.vanaf) - mi(b.vanaf));
    const extra = {};
    (d.extra || []).forEach(e => {
      const k = Math.max(mi(e.maand), start);
      (extra[k] = extra[k] || []).push(e);
    });
    let saldo = d.bedrag, rente = d.rente, eind = n, termijn = null, vast = d.bedrag / n;
    const rijen = [];
    for (let i = 0; i < eind && saldo > 0.005; i++) {
      const m = start + i;
      let herbereken = termijn === null;
      wijz.forEach(w => {
        const wm = mi(w.vanaf);
        if ((wm === m || (i === 0 && wm < m)) && w.rente !== rente) { rente = w.rente; herbereken = true; }
      });
      const r = rente / 100 / 12;
      let extraNu = 0;
      (extra[m] || []).forEach(e => {
        const b = Math.min(e.bedrag, saldo);
        saldo -= b; extraNu += b;
        if (e.effect === 'looptijd' && d.type !== 'aflossingsvrij') {
          // Zelfde termijn (of aflossing) houden en eerder klaar zijn.
          if (d.type === 'lineair') eind = i + Math.ceil(saldo / vast - 1e-9);
          else {
            if (herbereken) termijn = annuiteit(saldo + b, r, eind - i);
            const k = r === 0 ? saldo / termijn : -Math.log(1 - saldo * r / termijn) / Math.log(1 + r);
            eind = i + Math.max(0, Math.ceil(k - 1e-6));
            herbereken = false;
          }
        } else {
          herbereken = true;
          if (d.type === 'lineair') vast = saldo / (eind - i);
        }
      });
      if (saldo <= 0.005) {
        rijen.push({ m, rente: 0, aflossing: 0, extra: extraNu, saldo: 0, tarief: rente });
        break;
      }
      if (herbereken && d.type === 'annuiteit') termijn = annuiteit(saldo, r, eind - i);
      if (termijn === null) termijn = 0;
      const interest = saldo * r;
      let afl = 0;
      if (d.type === 'annuiteit') afl = termijn - interest;
      else if (d.type === 'lineair') afl = vast;
      const laatste = i === eind - 1;
      let slot = 0;
      if (d.type === 'aflossingsvrij') { if (laatste) slot = saldo; }
      else if (laatste || afl > saldo) afl = saldo;
      saldo = Math.max(0, saldo - afl - slot);
      rijen.push({ m, rente: interest, aflossing: afl, slot, extra: extraNu, saldo, tarief: rente });
    }
    return rijen;
  }

  /* Stand van een leningdeel in maand `nu` (getal). */
  function standDeel(d, rijen, nu) {
    const start = mi(d.start);
    const leeg = { rente: 0, aflossing: 0, maandlast: 0, tarief: d.rente };
    if (!rijen.length) return { ...leeg, restschuld: 0, eind: d.start };
    const eind = ym(rijen[rijen.length - 1].m);
    if (nu < start) return { ...leeg, restschuld: d.bedrag, eind, nogNietGestart: true };
    const rij = rijen[nu - start];
    if (!rij) return { ...leeg, restschuld: 0, eind, klaar: true };
    return {
      restschuld: rij.saldo, rente: rij.rente, aflossing: rij.aflossing,
      maandlast: rij.rente + rij.aflossing, tarief: rij.tarief, eind
    };
  }

  /* Gewone leningen: saldo op een peildatum, vast maandbedrag. */
  function schemaLening(l, max = 600) {
    const start = mi(l.peildatum), r = l.rente / 100 / 12;
    const bedrag = l.maandbedrag > 0 ? l.maandbedrag : annuiteit(l.saldo, r, l.looptijd || 0);
    const extra = {};
    (l.extra || []).forEach(e => {
      const k = Math.max(mi(e.maand), start);
      extra[k] = (extra[k] || 0) + e.bedrag;
    });
    let saldo = l.saldo;
    const rijen = [];
    for (let i = 0; i < max && saldo > 0.005; i++) {
      const m = start + i;
      const e = Math.min(extra[m] || 0, saldo);
      saldo -= e;
      const rente = saldo * r;
      const betaling = Math.min(bedrag, saldo + rente);
      saldo = Math.max(0, saldo + rente - betaling);
      rijen.push({ m, rente, aflossing: betaling - rente, betaling, extra: e, saldo });
    }
    return { rijen, bedrag, nooit: saldo > 0.005 };
  }

  function standLening(l, nu) {
    const s = schemaLening(l);
    const start = mi(l.peildatum);
    const i = nu - start;
    const rij = s.rijen[i];
    const restschuld = i < 0 ? l.saldo : rij ? rij.saldo : (s.nooit && s.rijen.length ? s.rijen[s.rijen.length - 1].saldo : 0);
    return {
      restschuld,
      betaling: rij ? rij.betaling : 0,
      bedrag: s.bedrag,
      nooit: s.nooit,
      eind: s.rijen.length && !s.nooit ? ym(s.rijen[s.rijen.length - 1].m) : null,
      renteResterend: s.rijen.filter(x => x.m > nu).reduce((a, x) => a + x.rente, 0)
    };
  }

  /* ---------- Inkomen en vaste lasten ---------- */
  const PER_MAAND = { week: 52 / 12, '4weken': 13 / 12, maand: 1, kwartaal: 1 / 3, halfjaar: 1 / 6, jaar: 1 / 12, eenmalig: 0 };

  // Salaris met dezelfde persoon en omschrijving: de nieuwste ingangsdatum vervangt de oudere.
  function actieveInkomens(lijst, m) {
    const geldig = lijst.filter(x => mi(x.vanaf) <= m && (!x.tot || mi(x.tot) >= m));
    const sal = {};
    const rest = [];
    geldig.forEach(x => {
      if (x.soort !== 'salaris') return rest.push(x);
      const k = x.persoon + '|' + x.omschrijving.trim().toLowerCase();
      if (!sal[k] || mi(sal[k].vanaf) < mi(x.vanaf)) sal[k] = x;
    });
    return Object.values(sal).concat(rest);
  }

  // Gemiddeld per maand (jaarbedragen uitgesmeerd).
  function inkomenGemiddeld(lijst, m, persoon) {
    return actieveInkomens(lijst, m)
      .filter(x => persoon === undefined || x.persoon === persoon)
      .reduce((a, x) => a + x.bedrag * (PER_MAAND[x.frequentie] || 0), 0);
  }

  function valtIn(x, m) {
    const stap = { kwartaal: 3, halfjaar: 6, jaar: 12 }[x.frequentie];
    if (!stap) return true;
    return (((maandVan(m) - x.maand) % stap) + stap) % stap === 0;
  }

  // Wat er in een bepaalde maand echt binnenkomt.
  function inkomenInMaand(lijst, m) {
    const eenmalig = lijst.filter(x => x.frequentie === 'eenmalig' && mi(x.vanaf) === m)
      .reduce((a, x) => a + x.bedrag, 0);
    return eenmalig + actieveInkomens(lijst, m).reduce((a, x) => {
      if (x.frequentie === 'eenmalig') return a;
      if (x.frequentie === 'jaar') return a + (valtIn(x, m) ? x.bedrag : 0);
      return a + x.bedrag * PER_MAAND[x.frequentie];
    }, 0);
  }

  const lastPerMaand = x => x.bedrag * PER_MAAND[x.frequentie];

  function lastInMaand(x, m) {
    if (x.frequentie === 'week' || x.frequentie === '4weken') return lastPerMaand(x);
    return valtIn(x, m) ? x.bedrag : 0;
  }

  /* ---------- Sparen ---------- */
  function standSparen(s, nu) {
    const r = s.rente / 100 / 12;
    let saldo = s.saldo;
    for (let m = mi(s.peildatum); m < nu; m++) saldo = saldo * (1 + r) + s.inleg;
    let maanden = null;
    if (s.doel > 0) {
      let t = saldo, k = 0;
      while (t < s.doel - 0.005 && k < 1200) { t = t * (1 + r) + s.inleg; k++; }
      maanden = t >= s.doel - 0.005 ? k : null;
    }
    return { saldo, renteJaar: saldo * s.rente / 100, maanden };
  }

  /* ---------- Belasting eigen woning (schatting) ---------- */
  const AFTREKTARIEF = { 2023: 36.93, 2024: 36.97, 2025: 37.48, 2026: 37.56, 2027: 38.16 };
  function tariefVoor(jaar) {
    if (AFTREKTARIEF[jaar]) return AFTREKTARIEF[jaar];
    return jaar < 2023 ? AFTREKTARIEF[2023] : AFTREKTARIEF[2027];
  }

  function belastingWoning({ delen, schemas, jaar, woz, forfaitPct, tarief }) {
    let rente = 0;
    delen.forEach((d, i) => {
      if (!d.aftrekbaar) return;
      schemas[i].forEach(r => { if (jaarVan(r.m) === jaar) rente += r.rente; });
    });
    const forfait = woz * forfaitPct / 100;
    const pct = tarief > 0 ? tarief : tariefVoor(jaar);
    const voordeel = rente > 0 ? Math.max(0, rente - forfait) * pct / 100 : 0;
    return { rente, forfait, tarief: pct, voordeel };
  }

  /* ---------- Samen verdelen ---------- */
  function sleutel(verdeling, aandeel, ink0, ink1) {
    if (verdeling === 'gelijk') return [0.5, 0.5];
    if (verdeling === 'eigen') return [aandeel / 100, 1 - aandeel / 100];
    const t = ink0 + ink1;
    return t > 0 ? [ink0 / t, ink1 / t] : [0.5, 0.5];
  }

  // Positief: persoon 2 moet aan persoon 1 betalen. Negatief: andersom.
  function verrekening(uitgaven, verdeel) {
    let saldo = 0;
    uitgaven.forEach(u => {
      if (!u.gedeeld || u.betaler === 'samen') return;
      if (u.betaler === '0') saldo += u.bedrag * verdeel[1];
      else saldo -= u.bedrag * verdeel[0];
    });
    return rond(saldo);
  }

  const api = {
    mi, ym, jaarVan, maandVan, rond, annuiteit, schemaDeel, standDeel, schemaLening, standLening,
    PER_MAAND, actieveInkomens, inkomenGemiddeld, inkomenInMaand, lastPerMaand, lastInMaand, valtIn,
    standSparen, tariefVoor, belastingWoning, sleutel, verrekening
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Calc = api;
})(this);
