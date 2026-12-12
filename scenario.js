/* Scenarioberekeningen: wat levert extra aflossen, sparen, beleggen of pensioen op? Alleen pure functies. */
(function (root) {
  'use strict';
  const C = root && root.Calc ? root.Calc : require('./calc.js');

  /* De schulden zoals ze er aan het begin van maand m0 voor staan. */
  function schulden(data, m0, renteNa) {
    const uit = [];
    data.hypotheek.forEach(d => {
      const rijen = C.schemaDeel(d), start = C.mi(d.start);
      const saldo = m0 <= start ? d.bedrag : (rijen[m0 - start - 1] ? rijen[m0 - start - 1].saldo : 0);
      const korter = (d.extra || []).some(e => e.effect === 'looptijd' && C.mi(e.maand) < m0);
      const gepland = {};
      (d.extra || []).forEach(e => {
        const k = Math.max(C.mi(e.maand), start);
        if (k >= m0) gepland[k] = (gepland[k] || 0) + e.bedrag;
      });
      const wijz = (d.wijzigingen || []).map(w => ({ m: C.mi(w.vanaf), rente: w.rente })).sort((a, b) => a.m - b.m);
      const vast = d.rentevastTot ? C.mi(d.rentevastTot) : null;
      const rente = m => {
        let r = d.rente, sinds = start;
        wijz.forEach(w => { if (w.m <= m) { r = w.rente; sinds = w.m; } });
        // Na de rentevaste periode geldt de aanname, tenzij er al een nieuwe rente is ingevuld.
        if (renteNa !== '' && vast !== null && m >= vast && sinds < vast) return renteNa;
        return r;
      };
      uit.push({ soort: 'hyp', id: d.id, naam: d.naam, type: d.type, start, saldo, orig: d.bedrag, aftrekbaar: d.aftrekbaar, gepland, rente,
        eind: korter && rijen.length ? rijen[rijen.length - 1].m + 1 : start + d.looptijd });
    });
    data.leningen.forEach(l => {
      const s = C.standLening(l, m0 - 1), start = C.mi(l.peildatum), gepland = {};
      (l.extra || []).forEach(e => {
        const k = Math.max(C.mi(e.maand), start);
        if (k >= m0) gepland[k] = (gepland[k] || 0) + e.bedrag;
      });
      uit.push({ soort: 'len', id: l.id, naam: l.naam, start, saldo: s.restschuld, orig: l.saldo, bedrag: s.bedrag, gepland, rente: () => l.rente });
    });
    return uit;
  }

  /* Eén maand van één schuld. Past d.saldo aan. */
  function stap(d, m, extra) {
    if (m < d.start || d.saldo <= 0.005) return { rente: 0, betaling: 0, extra: 0 };
    const gepland = Math.min(d.gepland[m] || 0, d.saldo);
    d.saldo -= gepland;
    const x = Math.min(Math.max(0, extra), d.saldo);
    d.saldo -= x;
    if (d.saldo <= 0.005) { d.saldo = 0; return { rente: 0, betaling: gepland, extra: x }; }
    const r = d.rente(m) / 100 / 12, rente = d.saldo * r;
    if (d.soort === 'len') {
      const betaling = Math.min(d.bedrag, d.saldo + rente);
      d.saldo = Math.max(0, d.saldo + rente - betaling);
      return { rente, betaling: betaling + gepland, extra: x };
    }
    const n = Math.max(1, d.eind - m);
    let afl = d.type === 'annuiteit' ? C.annuiteit(d.saldo, r, n) - rente : d.type === 'lineair' ? d.saldo / n : (n === 1 ? d.saldo : 0);
    afl = Math.min(afl, d.saldo);
    d.saldo -= afl;
    return { rente, betaling: rente + afl + gepland, extra: x };
  }

  function box3(spaar, beleg, a) {
    const totaal = spaar + beleg, vrij = a.vrij * 2;
    if (totaal <= vrij) return 0;
    const rendement = spaar * a.fSpaar / 100 + beleg * a.fBeleg / 100;
    return rendement * (totaal - vrij) / totaal * a.b3tarief / 100;
  }

  /* Eén maand van alle schulden. `doel` zegt hoeveel extra naar hypotheek of leningen gaat. */
  function maandSchulden(lijst, m, doel, a) {
    const rest = { hyp: doel.hyp || 0, len: doel.len || 0 };
    let betaling = 0, rente = 0, aftrek = 0;
    const eersteJaarExtra = {};
    // Gekozen schuld eerst, daarna de hoogste rente.
    const volgorde = lijst.slice().sort((p, q) => (q.id === doel.id) - (p.id === doel.id) || q.rente(m) - p.rente(m));
    volgorde.forEach(d => {
      const s = stap(d, m, rest[d.soort]);
      rest[d.soort] -= s.extra;
      betaling += s.betaling;
      rente += s.rente;
      if (d.aftrekbaar) aftrek += s.rente;
      if (s.extra) eersteJaarExtra[d.id] = s.extra;
    });
    const tarief = a.tarief > 0 ? a.tarief : C.tariefVoor(C.jaarVan(m));
    const voordeel = Math.max(0, aftrek - a.woz * a.forfait / 100 / 12) * tarief / 100;
    return { betaling, rente, voordeel, over: rest.hyp + rest.len, extra: eersteJaarExtra };
  }

  /* Referentie: alleen de gewone termijnen (en al geplande aflossingen). */
  function basis(data, a) {
    const lijst = schulden(data, a.m0, a.renteNa), maanden = [];
    for (let k = 0; k < a.maanden; k++) {
      const s = maandSchulden(lijst, a.m0 + k, {}, a);
      s.schuld = lijst.reduce((t, d) => t + d.saldo, 0);
      maanden.push(s);
    }
    return maanden;
  }

  /* verdeling: fracties {hyp, len, spaar, beleg, pensioen}, samen 1; `id` = schuld die voorgaat. */
  function simuleer(data, a, ref, verdeling, rendement) {
    const lijst = schulden(data, a.m0, a.renteNa);
    const rSpaar = a.spaarrente / 100 / 12, rBeleg = Math.pow(1 + rendement / 100, 1 / 12) - 1;
    let pot = a.bedrag + a.eenmalig, spaar = 0, beleg = 0, pensioen = 0, inleg = 0;
    let bufferGat = a.eerstBuffer ? Math.max(0, a.bufferGat) : 0;
    let renteBespaard = 0, belasting = 0, last = 0;
    const perJaar = [], eersteJaar = {};
    for (let k = 0; k < a.maanden; k++) {
      const m = a.m0 + k;
      inleg += a.bedrag + (k === 0 ? a.eenmalig : 0);
      if (a.box3 && C.maandVan(m) === 1) {
        const al = data.sparen.reduce((t, s) => t + C.standSparen(s, m).saldo, 0);
        const heffing = Math.max(0, box3(al + Math.max(0, spaar), beleg, a) - box3(al, 0, a));
        const totaal = Math.max(0, spaar) + beleg;
        if (totaal > 0 && heffing > 0) {
          const deel = Math.min(1, heffing / totaal);
          if (spaar > 0) spaar *= 1 - deel;
          beleg *= 1 - deel;
          belasting += Math.min(heffing, totaal);
        }
      }
      let vrij = pot;
      if (vrij > 0 && bufferGat > 0) {
        const naarBuffer = Math.min(vrij, bufferGat);
        spaar += naarBuffer; bufferGat -= naarBuffer; vrij -= naarBuffer;
      }
      const pos = Math.max(0, vrij);
      const s = maandSchulden(lijst, m, { hyp: pos * (verdeling.hyp || 0), len: pos * (verdeling.len || 0), id: verdeling.id }, a);
      spaar += pos * (verdeling.spaar || 0) + s.over + Math.min(0, vrij);
      beleg += pos * (verdeling.beleg || 0);
      pensioen += pos * (verdeling.pensioen || 0) / (1 - Math.min(a.pensioenNu, 90) / 100);
      if (k < 12) for (const id in s.extra) eersteJaar[id] = (eersteJaar[id] || 0) + s.extra[id];

      spaar *= spaar > 0 ? 1 + rSpaar : 1;
      beleg *= 1 + rBeleg;
      pensioen *= 1 + rBeleg;

      // Wat je minder betaalt dan in de referentie komt volgende maand weer in de pot; minder renteaftrek gaat eraf.
      const vrijgevallen = (ref[k].betaling - s.betaling) - (ref[k].voordeel - s.voordeel);
      renteBespaard += ref[k].rente - s.rente;
      last = vrijgevallen;
      pot = a.bedrag + vrijgevallen;

      if ((k + 1) % 12 === 0 || k === a.maanden - 1) {
        const schuld = lijst.reduce((t, d) => t + d.saldo, 0);
        const rest = k === a.maanden - 1 ? vrijgevallen : 0;
        perJaar.push(spaar + rest + beleg + pensioen * (1 - a.pensioenLater / 100) + ref[k].schuld - schuld);
      }
    }
    spaar += last;
    const schuld = lijst.reduce((t, d) => t + d.saldo, 0);
    const minderSchuld = ref[a.maanden - 1].schuld - schuld;
    const pensioenNetto = pensioen * (1 - a.pensioenLater / 100);
    return {
      waarde: spaar + beleg + pensioenNetto + minderSchuld,
      inleg, spaar, beleg, pensioen: pensioenNetto, minderSchuld, renteBespaard, belasting,
      lasterLager: last, perJaar, eersteJaar
    };
  }

  /* Alle keuzes naast elkaar. */
  function vergelijk(data, a) {
    const ref = basis(data, a), start = schulden(data, a.m0, a.renteNa);
    const keuzes = [];
    start.filter(d => d.saldo > 0.005 && d.start <= a.m0).forEach(d => {
      keuzes.push({ soort: d.soort, id: d.id, naam: `Extra aflossen: ${d.naam}`, schuld: d, zeker: true, verdeling: { [d.soort]: 1, id: d.id } });
    });
    keuzes.push({ soort: 'spaar', naam: 'Sparen', zeker: true, verdeling: { spaar: 1 } });
    keuzes.push({ soort: 'beleg', naam: 'Beleggen', zeker: false, verdeling: { beleg: 1 } });
    keuzes.push({ soort: 'pensioen', naam: 'Extra pensioen (lijfrente)', zeker: false, verdeling: { pensioen: 1 } });
    const mix = a.mix, totaal = mix.hyp + mix.len + mix.spaar + mix.beleg + mix.pensioen;
    if (Math.abs(totaal - 100) < 0.01) {
      keuzes.push({ soort: 'mix', naam: 'Mijn verdeling', zeker: !(mix.beleg || mix.pensioen),
        verdeling: { hyp: mix.hyp / 100, len: mix.len / 100, spaar: mix.spaar / 100, beleg: mix.beleg / 100, pensioen: mix.pensioen / 100 } });
    }
    keuzes.forEach(k => {
      k.uit = simuleer(data, a, ref, k.verdeling, a.rendVerwacht);
      if (!k.zeker) {
        k.laag = simuleer(data, a, ref, k.verdeling, a.rendLaag).waarde;
        k.hoog = simuleer(data, a, ref, k.verdeling, a.rendHoog).waarde;
      }
    });
    return keuzes.sort((p, q) => q.uit.waarde - p.uit.waarde);
  }

  /* Maandlast van de hypotheek als vandaag een andere rente zou gelden. */
  function maandlastBijRente(data, m, rente) {
    return schulden(data, m, '').filter(d => d.soort === 'hyp').reduce((t, d) => {
      if (rente !== '') d.rente = () => rente;
      return t + stap(d, m, 0).betaling;
    }, 0);
  }

  const api = { schulden, stap, box3, basis, simuleer, vergelijk, maandlastBijRente };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Scenario = api;
})(typeof window !== 'undefined' ? window : null);
