(function () {
  'use strict';
  const C = window.Calc, S = window.Store, Sc = window.Scenario;
  let data = S.laad();

  /* ---------- hulpjes ---------- */
  const $ = (q, el = document) => el.querySelector(q);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eurFmt = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
  const eur0Fmt = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, minimumFractionDigits: 0 });
  const eur = v => eurFmt.format(Math.abs(v) < 0.005 ? 0 : v);
  const eur0 = v => eur0Fmt.format(Math.abs(v) < 0.5 ? 0 : v);
  const pct = v => new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 }).format(v) + '%';
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const maandTekst = ym => { const [y, m] = ym.split('-'); return `${MAANDEN[m - 1]} ${y}`; };
  const pad = x => String(x).padStart(2, '0');
  const vandaag = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const dagTekst = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long' });
  const nuM = () => C.mi(S.nuYm());
  const naam = i => data.instellingen.namen[i];
  const wieNaam = w => w === 'samen' ? 'Samen' : naam(Number(w));
  const som = (a, f) => a.reduce((t, x) => t + f(x), 0);

  function leesGetal(t) {
    let v = String(t).trim().replace(/[€\s%]/g, '');
    if (!v) return '';
    if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
    else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(v) ? Number(v) : NaN;
  }
  const getalTekst = v => v === '' || v === undefined || v === null ? '' : String(v).replace('.', ',');

  const CATEGORIEEN = ['Boodschappen', 'Vervoer', 'Uit eten', 'Huishouden', 'Kinderen', 'Kleding', 'Gezondheid', 'Vrije tijd', 'Cadeaus', 'Vakantie', 'Huisdieren', 'Overig'];
  const LASTCAT = ['Energie en water', 'Verzekeringen', 'Gemeente en waterschap', 'Internet en telefoon', 'Abonnementen', 'Kinderopvang en school', 'Vervoer', 'VvE en onderhoud', 'Goede doelen', 'Overig'];
  const SOORT_INK = { salaris: 'Salaris', vakantiegeld: 'Vakantiegeld', '13e': '13e maand', bonus: 'Bonus', toeslag: 'Toeslag', overig: 'Overig inkomen' };
  const SOORT_LENING = { persoonlijk: 'Persoonlijke lening', studie: 'Studieschuld (DUO)', auto: 'Autolening', krediet: 'Doorlopend krediet of roodstand', familie: 'Lening van familie', overig: 'Overig' };
  const FREQ = { week: 'per week', '4weken': 'per 4 weken', maand: 'per maand', kwartaal: 'per kwartaal', halfjaar: 'per half jaar', jaar: 'per jaar', eenmalig: 'eenmalig' };
  const TYPE_HYP = { annuiteit: 'Annuïtair', lineair: 'Lineair', aflossingsvrij: 'Aflossingsvrij' };

  /* ---------- gegevens wijzigen ---------- */
  function bewaar() { S.bewaar(data); }
  function zet(col, obj) {
    obj = S.schoon(S.VORMEN[col], { ...obj, id: obj.id || S.nieuwId(), ts: Date.now() });
    const i = data[col].findIndex(x => x.id === obj.id);
    if (i < 0) data[col].push(obj); else data[col][i] = obj;
    bewaar();
    return obj;
  }
  const vind = (col, id) => data[col].find(x => x.id === id);
  function verwijder(col, id) {
    const i = data[col].findIndex(x => x.id === id);
    if (i < 0) return;
    const [oud] = data[col].splice(i, 1);
    data.deleted[id] = Date.now();
    bewaar(); render();
    meld('Verwijderd', 'Ongedaan maken', () => { delete data.deleted[id]; zet(col, oud); render(); });
  }
  function zetInst(wijziging) {
    Object.assign(data.instellingen, wijziging, { ts: Date.now() });
    bewaar();
  }

  let meldTimer;
  function meld(tekst, actie, fn) {
    const el = $('#melding');
    el.innerHTML = `<span>${esc(tekst)}</span>${actie ? `<button type="button">${esc(actie)}</button>` : ''}`;
    el.classList.add('aan');
    if (actie) $('button', el).onclick = () => { el.classList.remove('aan'); fn(); };
    clearTimeout(meldTimer);
    meldTimer = setTimeout(() => el.classList.remove('aan'), actie ? 7000 : 3000);
  }

  /* ---------- formulieren ---------- */
  function veldHtml(f, v) {
    const id = 'v_' + f.k;
    const help = f.help ? `<small>${esc(f.help)}</small>` : '';
    if (f.type === 'check') return `<label class="vink" data-veld="${f.k}"><input type="checkbox" id="${id}" name="${f.k}" ${v ? 'checked' : ''}> <span>${esc(f.label)}</span>${help}</label>`;
    let inp;
    if (f.type === 'select') {
      inp = `<select id="${id}" name="${f.k}">${f.opties.map(([o, l]) => `<option value="${esc(o)}" ${String(o) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    } else if (f.type === 'maand') {
      const [y, m] = v ? v.split('-') : ['', ''];
      inp = `<span class="maandveld"><select id="${id}" name="${f.k}__m" aria-label="${esc(f.label)}: maand">${f.leeg ? '<option value="">geen</option>' : ''}${MAANDEN.map((naamM, i) => `<option value="${pad(i + 1)}" ${pad(i + 1) === m ? 'selected' : ''}>${naamM}</option>`).join('')}</select><input name="${f.k}__j" inputmode="numeric" maxlength="4" placeholder="jaar" value="${esc(y)}" aria-label="${esc(f.label)}: jaar"></span>`;
    } else if (f.type === 'geld' || f.type === 'getal') {
      inp = `<span class="${f.type === 'geld' ? 'geldveld' : ''}"><input id="${id}" name="${f.k}" inputmode="decimal" autocomplete="off" value="${esc(getalTekst(v))}"></span>`;
    } else if (f.type === 'datum') {
      inp = `<input type="date" id="${id}" name="${f.k}" value="${esc(v)}">`;
    } else {
      inp = `<input id="${id}" name="${f.k}" value="${esc(v)}" maxlength="200" ${f.lijst ? `list="l_${f.k}"` : ''}>${f.lijst ? `<datalist id="l_${f.k}">${f.lijst.map(o => `<option value="${esc(o)}">`).join('')}</datalist>` : ''}`;
    }
    return `<div class="veld" data-veld="${f.k}"><label for="${id}">${esc(f.label)}</label>${inp}${help}</div>`;
  }

  function leesForm(form, velden) {
    const uit = {}, fouten = [];
    velden.forEach(f => {
      const el = form.elements;
      const zichtbaar = !form.querySelector(`[data-veld="${f.k}"]`).hidden;
      if (f.type === 'check') uit[f.k] = el[f.k].checked;
      else if (f.type === 'maand') {
        const m = el[f.k + '__m'].value, j = el[f.k + '__j'].value.trim();
        if (f.leeg && (!m || !j)) uit[f.k] = '';
        else if (!/^(19|20|21)\d\d$/.test(j)) { if (zichtbaar) fouten.push(`${f.label}: vul een jaartal van 4 cijfers in.`); uit[f.k] = S.nuYm(); }
        else uit[f.k] = `${j}-${m}`;
      } else if (f.type === 'geld' || f.type === 'getal') {
        const g = leesGetal(el[f.k].value);
        if (zichtbaar && Number.isNaN(g)) fouten.push(`${f.label}: dit is geen getal.`);
        else if (zichtbaar && f.verplicht && !(g > 0)) fouten.push(`${f.label}: vul een bedrag of getal boven 0 in.`);
        else if (zichtbaar && g < 0 && !f.negatief) fouten.push(`${f.label}: mag niet negatief zijn.`);
        uit[f.k] = g === '' || Number.isNaN(g) ? 0 : g;
      } else {
        uit[f.k] = el[f.k].value.trim();
        if (zichtbaar && f.verplicht && !uit[f.k]) fouten.push(`${f.label} is nog leeg.`);
      }
    });
    return { uit, fouten };
  }

  function dialoog(titel, velden, waarden, opslaan, uitleg) {
    const d = $('#dialoog');
    const v = {};
    velden.forEach(f => { v[f.k] = waarden[f.k] !== undefined ? waarden[f.k] : (f.std !== undefined ? f.std : ''); });
    d.innerHTML = `<form novalidate><h2>${esc(titel)}</h2>${uitleg ? `<p class="stil">${esc(uitleg)}</p>` : ''}
      <div class="velden">${velden.map(f => veldHtml(f, v[f.k])).join('')}</div>
      <p class="fout" role="alert" hidden></p>
      <div class="knoppen"><button type="button" class="knop stille" data-sluit>Annuleren</button><button class="knop" type="submit">Opslaan</button></div></form>`;
    const form = $('form', d);
    const toon = () => {
      const huidig = leesForm(form, velden).uit;
      velden.forEach(f => { if (f.als) form.querySelector(`[data-veld="${f.k}"]`).hidden = !f.als(huidig); });
    };
    toon();
    form.addEventListener('change', toon);
    $('[data-sluit]', d).onclick = () => d.close();
    form.onsubmit = ev => {
      ev.preventDefault();
      const { uit, fouten } = leesForm(form, velden);
      if (fouten.length) { const p = $('.fout', d); p.textContent = fouten[0]; p.hidden = false; return; }
      d.close();
      opslaan(uit);
      render();
      meld('Opgeslagen');
    };
    d.showModal();
  }

  const persoonOpties = () => [[0, naam(0)], [1, naam(1)]];
  const wieOpties = () => [['samen', 'Samen'], ['0', naam(0)], ['1', naam(1)]];

  const FORMS = {
    inkomens: () => [
      { k: 'persoon', label: 'Van wie', type: 'select', opties: persoonOpties(), std: 0 },
      { k: 'soort', label: 'Soort', type: 'select', opties: Object.entries(SOORT_INK), std: 'salaris' },
      { k: 'omschrijving', label: 'Werkgever of omschrijving', help: 'Loonsverhoging? Voeg een nieuw salaris toe met dezelfde omschrijving en de ingangsmaand.' },
      { k: 'bedrag', label: 'Netto bedrag', type: 'geld', verplicht: true },
      { k: 'frequentie', label: 'Hoe vaak', type: 'select', opties: [['maand', 'per maand'], ['4weken', 'per 4 weken'], ['jaar', 'per jaar'], ['eenmalig', 'eenmalig']], std: 'maand' },
      { k: 'maand', label: 'Uitbetaald in', type: 'select', opties: MAANDEN.map((m, i) => [i + 1, m]), std: 5, als: v => v.frequentie === 'jaar' },
      { k: 'vanaf', label: 'Vanaf (bij eenmalig: de maand)', type: 'maand', std: S.nuYm() },
      { k: 'tot', label: 'Tot en met', type: 'maand', leeg: true, help: 'Laat leeg als het doorloopt.' }
    ],
    hypotheek: () => [
      { k: 'naam', label: 'Naam', std: `Leningdeel ${data.hypotheek.length + 1}`, verplicht: true },
      { k: 'type', label: 'Vorm', type: 'select', opties: Object.entries(TYPE_HYP), std: 'annuiteit' },
      { k: 'bedrag', label: 'Oorspronkelijk geleend bedrag', type: 'geld', verplicht: true },
      { k: 'start', label: 'Eerste maandtermijn', type: 'maand', std: S.nuYm() },
      { k: 'looptijd', label: 'Looptijd in maanden', type: 'getal', std: 360, verplicht: true, help: '360 maanden is 30 jaar.' },
      { k: 'rente', label: 'Rente per jaar (%)', type: 'getal', help: 'De rente bij de start. Latere wijzigingen voeg je toe bij het leningdeel.' },
      { k: 'rentevastTot', label: 'Rente staat vast tot', type: 'maand', leeg: true },
      { k: 'aftrekbaar', label: 'Rente is aftrekbaar (box 1)', type: 'check', std: true, help: 'Zet uit voor een aflossingsvrij deel van na 2012.' }
    ],
    leningen: () => [
      { k: 'naam', label: 'Naam', verplicht: true },
      { k: 'soort', label: 'Soort', type: 'select', opties: Object.entries(SOORT_LENING), std: 'persoonlijk' },
      { k: 'saldo', label: 'Openstaand bedrag', type: 'geld', verplicht: true },
      { k: 'peildatum', label: 'Dit bedrag geldt per', type: 'maand', std: S.nuYm(), help: 'Aflossing begint in deze maand. Ligt die in de toekomst (aanloopfase), dan telt de app tot dan geen rente.' },
      { k: 'rente', label: 'Rente per jaar (%)', type: 'getal' },
      { k: 'maandbedrag', label: 'Maandbedrag', type: 'geld', help: 'Weet je dit niet, vul dan hieronder de resterende looptijd in.' },
      { k: 'looptijd', label: 'Resterende looptijd in maanden', type: 'getal', verplicht: true, als: v => !(v.maandbedrag > 0) }
    ],
    sparen: () => [
      { k: 'naam', label: 'Naam', verplicht: true },
      { k: 'saldo', label: 'Saldo', type: 'geld' },
      { k: 'peildatum', label: 'Saldo geldt per', type: 'maand', std: S.nuYm() },
      { k: 'rente', label: 'Rente per jaar (%)', type: 'getal' },
      { k: 'inleg', label: 'Inleg per maand', type: 'geld' },
      { k: 'doel', label: 'Spaardoel', type: 'geld', help: 'Leeg laten als je geen doel hebt.' }
    ],
    lasten: () => [
      { k: 'naam', label: 'Naam', verplicht: true, help: 'Hypotheek en leningen niet hier invullen; die tellen al mee.' },
      { k: 'categorie', label: 'Categorie', type: 'select', opties: LASTCAT.map(c => [c, c]), std: 'Overig' },
      { k: 'bedrag', label: 'Bedrag', type: 'geld', verplicht: true },
      { k: 'frequentie', label: 'Hoe vaak', type: 'select', opties: ['maand', 'week', '4weken', 'kwartaal', 'halfjaar', 'jaar'].map(f => [f, FREQ[f]]), std: 'maand' },
      { k: 'dag', label: 'Afschrijfdag van de maand', type: 'getal', std: 1, als: v => !['week', '4weken'].includes(v.frequentie) },
      { k: 'maand', label: 'Eerste maand in het jaar', type: 'select', opties: MAANDEN.map((m, i) => [i + 1, m]), std: 1, als: v => ['kwartaal', 'halfjaar', 'jaar'].includes(v.frequentie) },
      { k: 'wie', label: 'Wie betaalt', type: 'select', opties: wieOpties(), std: 'samen' }
    ],
    uitgaven: () => [
      { k: 'bedrag', label: 'Bedrag', type: 'geld', verplicht: false, negatief: true, help: 'Geld terug? Vul een negatief bedrag in.' },
      { k: 'categorie', label: 'Categorie', type: 'select', opties: CATEGORIEEN.map(c => [c, c]), std: 'Boodschappen' },
      { k: 'datum', label: 'Datum', type: 'datum', std: vandaag(), verplicht: true },
      { k: 'betaler', label: 'Betaald door', type: 'select', opties: [['samen', 'Gezamenlijke rekening'], ['0', naam(0)], ['1', naam(1)]], std: 'samen' },
      { k: 'gedeeld', label: 'Kosten van ons samen', type: 'check', std: true },
      { k: 'notitie', label: 'Notitie' }
    ],
    taken: () => [
      { k: 'tekst', label: 'Taak', verplicht: true },
      { k: 'datum', label: 'Datum', type: 'datum' },
      { k: 'wie', label: 'Wie', type: 'select', opties: wieOpties(), std: 'samen' },
      { k: 'herhaal', label: 'Herhalen', type: 'select', opties: [['', 'niet'], ['week', 'elke week'], ['maand', 'elke maand'], ['jaar', 'elk jaar']] }
    ]
  };
  const TITEL = { inkomens: 'inkomen', hypotheek: 'leningdeel', leningen: 'lening', sparen: 'spaarrekening', lasten: 'vaste last', uitgaven: 'uitgave', taken: 'taak' };

  function bewerk(col, id, voor) {
    const oud = id ? vind(col, id) : null;
    const start = { ...(voor || {}), ...(oud || {}) };
    if (oud && col === 'leningen' && !oud.looptijd) start.looptijd = '';
    if (oud && col === 'sparen' && !oud.doel) start.doel = '';
    if (oud && col === 'leningen' && !oud.maandbedrag) start.maandbedrag = '';
    dialoog(`${oud ? 'Wijzig' : ['inkomens', 'hypotheek'].includes(col) ? 'Nieuw' : 'Nieuwe'} ${TITEL[col]}`, FORMS[col](), start, uit => {
      zet(col, { ...(oud || {}), ...uit });
    });
  }

  /* ---------- berekende stand ---------- */
  function stand() {
    const m = nuM(), inst = data.instellingen;
    const delen = data.hypotheek.map(d => { const rijen = C.schemaDeel(d); return { d, rijen, s: C.standDeel(d, rijen, m) }; });
    const leningen = data.leningen.map(l => ({ l, s: C.standLening(l, m) }));
    const sparen = data.sparen.map(sp => ({ sp, s: C.standSparen(sp, m) }));
    const jaar = C.jaarVan(m);
    const belasting = C.belastingWoning({ delen: data.hypotheek, schemas: delen.map(x => x.rijen), jaar, woz: inst.woz, forfaitPct: inst.forfait, tarief: inst.tarief });
    const ink = [0, 1].map(p => C.inkomenGemiddeld(data.inkomens, m, p));
    const hyp = som(delen, x => x.s.maandlast);
    const len = som(leningen, x => x.s.betaling);
    const vast = som(data.lasten, C.lastPerMaand);
    const spaar = som(data.sparen, x => x.inleg);
    const budget = Object.values(inst.budgetten).reduce((a, x) => a + x, 0);
    const uitMaand = som(data.uitgaven.filter(u => u.datum.startsWith(S.nuYm())), u => u.bedrag);
    const dagelijks = budget || uitMaand;
    const teruggaaf = belasting.voordeel / 12;
    const inkomen = ink[0] + ink[1];
    return {
      m, delen, leningen, sparen, belasting, ink, inkomen, hyp, len, vast, spaar, budget, uitMaand, dagelijks, teruggaaf,
      over: inkomen - hyp - len - vast - spaar - dagelijks,
      restHyp: som(delen, x => x.s.restschuld), restLen: som(leningen, x => x.s.restschuld), spaarTotaal: som(sparen, x => x.s.saldo)
    };
  }

  /* ---------- onderdelen ---------- */
  const kop = (titel, knop) => `<header class="paginakop"><h1>${esc(titel)}</h1>${knop || ''}</header>`;
  const leeg = (tekst, knop) => `<div class="leeg"><p>${esc(tekst)}</p>${knop || ''}</div>`;
  const nieuwKnop = (col, tekst, extra = '') => `<button class="knop" data-act="nieuw" data-col="${col}" ${extra}>${esc(tekst)}</button>`;
  const rijKnoppen = (col, id) => `<span class="rijknoppen"><button class="tekstknop" data-act="bewerk" data-col="${col}" data-id="${id}">Wijzig</button><button class="tekstknop gevaar" data-act="weg" data-col="${col}" data-id="${id}">Verwijder</button></span>`;
  const cijfer = (label, waarde, sub) => `<div class="cijfer"><span>${esc(label)}</span><strong>${waarde}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  const balk = (deel, totaal, kleur = '') => `<div class="balk"><i class="${kleur}" style="width:${totaal > 0 ? Math.max(0, Math.min(100, deel / totaal * 100)) : 0}%"></i></div>`;

  /* ---------- grafieken (eigen SVG, werkt offline) ---------- */
  function grafiekJaar() {
    const m = nuM();
    const schemas = data.hypotheek.map(d => ({ d, r: C.schemaDeel(d) }));
    const leningen = data.leningen.map(l => C.schemaLening(l));
    const spaar = som(data.sparen, x => x.inleg);
    const budget = Object.values(data.instellingen.budgetten).reduce((a, x) => a + x, 0);
    const reeks = Array.from({ length: 12 }, (_, k) => {
      const mm = m + k;
      const inn = C.inkomenInMaand(data.inkomens, mm);
      const uit = som(schemas, x => { const s = C.standDeel(x.d, x.r, mm); return s.maandlast; })
        + som(leningen, s => (s.rijen.find(r => r.m === mm) || {}).betaling || 0)
        + som(data.lasten, l => C.lastInMaand(l, mm)) + spaar + budget;
      return { mm, saldo: inn - uit, inn, uit };
    });
    const max = Math.max(1, ...reeks.map(r => Math.abs(r.saldo)));
    const heeftNeg = reeks.some(r => r.saldo < 0), heeftPos = reeks.some(r => r.saldo >= 0);
    const H = 120, nul = heeftNeg && heeftPos ? H / 2 + 8 : heeftNeg ? 14 : H - 6, schaal = heeftNeg && heeftPos ? H / 2 - 12 : H - 26;
    const kort = v => Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 }) + 'k' : Math.round(v).toString();
    const staven = reeks.map((r, k) => {
      const h = Math.abs(r.saldo) / max * schaal, x = k * 40 + 7, y = r.saldo >= 0 ? nul - h : nul;
      return `<g><title>${maandTekst(C.ym(r.mm))}: in ${eur(r.inn)}, uit ${eur(r.uit)}, over ${eur(r.saldo)}</title>
        <rect x="${x}" y="${y}" width="26" height="${Math.max(1, h)}" rx="2" class="${r.saldo >= 0 ? 'plus' : 'min'}"/>
        <text x="${x + 13}" y="${r.saldo >= 0 ? y - 4 : y + h + 11}" class="waarde">${kort(r.saldo)}</text>
        <text x="${x + 13}" y="${H + 26}">${MAANDEN[C.maandVan(r.mm) - 1].slice(0, 3)}</text></g>`;
    }).join('');
    return `<svg class="grafiek" viewBox="0 0 480 ${H + 32}" role="img" aria-label="Wat er de komende 12 maanden per maand overblijft"><line x1="0" x2="480" y1="${nul}" y2="${nul}" class="as"/>${staven}</svg>`;
  }

  function grafiekSchuld(delen) {
    if (!delen.length) return '';
    const van = Math.min(...delen.map(x => C.mi(x.d.start)));
    const tot = Math.max(...delen.map(x => x.rijen.length ? x.rijen[x.rijen.length - 1].m : C.mi(x.d.start))) + 1;
    const punten = [];
    for (let m = van; m <= tot; m += 3) {
      punten.push([m, som(delen, x => {
        const i = m - C.mi(x.d.start);
        return i < 0 ? 0 : i === 0 ? x.d.bedrag : (x.rijen[i - 1] ? x.rijen[i - 1].saldo : 0);
      })]);
    }
    punten.push([tot, 0]);
    const max = Math.max(1, ...punten.map(p => p[1]));
    const X = m => 8 + (m - van) / Math.max(1, tot - van) * 464, Y = v => 130 - v / max * 112;
    const lijn = punten.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
    const m = nuM(), nu = m >= van && m <= tot ? `<line x1="${X(m)}" x2="${X(m)}" y1="14" y2="130" class="nulijn"/><text x="${X(m)}" y="10">nu</text>` : '';
    return `<svg class="grafiek" viewBox="0 0 480 150" role="img" aria-label="Verloop van de hypotheekschuld van ${C.jaarVan(van)} tot ${C.jaarVan(tot)}">
      <path d="${lijn}L${X(tot)} 130L${X(van)} 130Z" class="vlak"/><path d="${lijn}" class="lijn"/><line x1="0" x2="480" y1="130" y2="130" class="as"/>${nu}
      <text x="8" y="145" class="links">${C.jaarVan(van)}</text><text x="472" y="145" class="rechts">${C.jaarVan(tot - 1)}</text><text x="12" y="${Y(max) - 4}" class="links">${eur0(max)}</text></svg>`;
  }

  /* ---------- schermen ---------- */
  const PAGINAS = {
    overzicht() {
      const heeftIets = S.COLLECTIES.some(c => data[c].length);
      if (!heeftIets) return `${kop('Welkom bij je huishoudboekje')}
        <div class="welkom"><p>Vul eerst je inkomen in, daarna de hypotheek, leningen en vaste lasten. Alles blijft op dit apparaat.</p>
        <div class="knoppen links">${nieuwKnop('inkomens', 'Salaris invullen')}<a class="knop stille" href="#instellingen">Namen instellen</a><button class="knop stille" data-act="voorbeeld">Voorbeeld bekijken</button></div>
        <p class="stil">Heb je al een back-up? Zet hem terug bij <a href="#instellingen">Instellingen</a>.</p></div>`;
      const t = stand();
      const posten = [['hyp', 'Hypotheek', t.hyp, 'hypotheek'], ['len', 'Leningen', t.len, 'leningen'], ['vast', 'Vaste lasten', t.vast, 'vastelasten'], ['spaar', 'Sparen', t.spaar, 'sparen'],
        ['dag', t.budget ? 'Dagelijks (budget)' : 'Dagelijks (tot nu toe)', Math.max(0, t.dagelijks), 'dagelijks'], ['over', 'Over', Math.max(0, t.over), '']];
      const basis = Math.max(t.inkomen, som(posten, p => p[2])) || 1;
      const stroom = `<div class="stroom" aria-hidden="true">
        <div class="stroombalk in">${[0, 1].map(p => t.ink[p] > 0 ? `<i class="p${p}" style="flex:${t.ink[p]}"><b>${esc(naam(p))}</b></i>` : '').join('')}${basis > t.inkomen ? `<i class="gat" style="flex:${basis - t.inkomen}"></i>` : ''}</div>
        <div class="stroombalk">${posten.map(p => p[2] > 0 ? `<i class="k-${p[0]}" style="flex:${p[2]}"></i>` : '').join('')}</div></div>`;
      const legenda = `<ul class="legenda">${posten.map(p => `<li><i class="k-${p[0]}"></i>${p[3] ? `<a href="#${p[3]}">${p[1]}</a>` : `<span>${p[1]}</span>`}<b>${eur0(p[0] === 'over' ? t.over : p[2])}</b></li>`).join('')}</ul>`;

      const d0 = new Date(vandaag() + 'T12:00');
      const komt = [];
      data.lasten.forEach(l => {
        if (l.frequentie === 'week' || l.frequentie === '4weken') return;
        for (let k = 0; k < 3; k++) {
          const mm = nuM() + k;
          if (!C.valtIn(l, mm)) continue;
          const y = C.jaarVan(mm), mnd = C.maandVan(mm);
          const dag = Math.min(l.dag, new Date(y, mnd, 0).getDate());
          const iso = `${y}-${pad(mnd)}-${pad(dag)}`;
          const verschil = (new Date(iso + 'T12:00') - d0) / 864e5;
          if (verschil >= 0 && verschil <= 30) komt.push({ iso, tekst: l.naam, rechts: eur(l.bedrag) });
        }
      });
      data.taken.filter(x => !x.klaar && x.datum && (new Date(x.datum + 'T12:00') - d0) / 864e5 <= 30)
        .forEach(x => komt.push({ iso: x.datum, tekst: x.tekst, rechts: wieNaam(x.wie), laat: x.datum < vandaag() }));
      komt.sort((a, b) => a.iso.localeCompare(b.iso));

      const v = C.sleutel(data.instellingen.verdeling, data.instellingen.aandeel, t.ink[0], t.ink[1]);
      const gezamenlijk = t.hyp + som(data.lasten.filter(l => l.wie === 'samen'), C.lastPerMaand)
        + Math.max(0, t.budget || som(data.uitgaven.filter(u => u.gedeeld && u.datum.startsWith(S.nuYm())), u => u.bedrag));
      const eigen = p => som(data.lasten.filter(l => l.wie === String(p)), C.lastPerMaand);
      const verdeelKaart = t.ink[0] > 0 && t.ink[1] > 0 ? `<section class="blok"><h2>Samen verdelen</h2>
        <p class="stil">Gezamenlijke kosten (hypotheek, gedeelde vaste lasten en dagelijks) zijn ${eur0(gezamenlijk)} per maand. Leningen en sparen tellen hier niet mee.</p>
        <table><thead><tr><th></th><th>${esc(naam(0))}</th><th>${esc(naam(1))}</th></tr></thead><tbody>
        <tr><th>Aandeel</th><td>${pct(Math.round(v[0] * 1000) / 10)}</td><td>${pct(Math.round(v[1] * 1000) / 10)}</td></tr>
        <tr><th>Bijdrage</th>${[0, 1].map(p => `<td>${eur0(gezamenlijk * v[p])}</td>`).join('')}</tr>
        <tr><th>Eigen vaste lasten</th>${[0, 1].map(p => `<td>${eur0(eigen(p))}</td>`).join('')}</tr>
        <tr class="totaal"><th>Vrij te besteden</th>${[0, 1].map(p => `<td>${eur0(t.ink[p] - gezamenlijk * v[p] - eigen(p))}</td>`).join('')}</tr></tbody></table>
        <p class="stil"><a href="#instellingen">Verdeelsleutel aanpassen</a></p></section>` : '';

      const woz = data.instellingen.woz;
      const netto = t.spaarTotaal + woz - t.restHyp - t.restLen;
      return `${kop('Overzicht', `<button class="knop" data-act="snel">Uitgave toevoegen</button>`)}
        <section class="held">
          <p class="heldlabel">${t.over >= 0 ? 'Gemiddeld over per maand' : 'Gemiddeld tekort per maand'}</p>
          <p class="heldbedrag ${t.over < 0 ? 'rood' : ''}">${eur0(Math.abs(t.over))}</p>
          <p class="stil">van ${eur0(t.inkomen)} netto inkomen${t.teruggaaf > 1 ? `. Met hypotheekrenteaftrek komt daar ongeveer ${eur0(t.teruggaaf)} per maand bij (niet meegeteld)` : ''}.</p>
          ${stroom}${legenda}
          <div class="knoppen links"><a class="knop stille" href="#scenarios">Wat kan ik het beste met dit geld doen?</a></div>
        </section>
        <div class="raster">
          <section class="blok"><h2>Komende 30 dagen</h2>${komt.length ? `<ul class="regels">${komt.slice(0, 10).map(k => `<li class="${k.laat ? 'laat' : ''}"><span><b>${esc(k.tekst)}</b><small>${esc(dagTekst(k.iso))}${k.laat ? ', te laat' : ''}</small></span><span>${esc(k.rechts)}</span></li>`).join('')}</ul>` : '<p class="stil">Niets gepland. Vaste lasten met een afschrijfdag en taken met een datum verschijnen hier.</p>'}</section>
          <section class="blok"><h2>Vermogen</h2><ul class="regels">
            <li><span>Spaargeld</span><span>${eur0(t.spaarTotaal)}</span></li>
            <li><span>Woningwaarde (WOZ)</span><span>${woz ? eur0(woz) : '<a href="#hypotheek">invullen</a>'}</span></li>
            <li><span>Hypotheek</span><span>− ${eur0(t.restHyp)}</span></li>
            <li><span>Leningen</span><span>− ${eur0(t.restLen)}</span></li>
            <li class="totaal"><span>Netto vermogen</span><span class="${netto < 0 ? 'rood' : ''}">${eur0(netto)}</span></li></ul></section>
          <section class="blok breed"><h2>Komende 12 maanden</h2><p class="stil">Wat er per maand echt overblijft, met vakantiegeld en jaarrekeningen in de juiste maand.${t.budget ? '' : ' Zonder dagbudget tellen dagelijkse uitgaven hier niet mee.'}</p>${grafiekJaar()}</section>
          ${verdeelKaart}
        </div>`;
    },

    dagelijks() {
      const tabs = [['uitgaven', 'Uitgaven'], ['boodschappen', 'Boodschappen'], ['taken', 'Taken'], ['notitie', 'Notitie']];
      const nav = `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${ui.tab === k}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>`;
      return kop('Dagelijks') + nav + DAG[ui.tab]();
    },

    inkomen() {
      const m = nuM();
      const actief = new Set(C.actieveInkomens(data.inkomens, m).map(x => x.id));
      return `${kop('Inkomen', nieuwKnop('inkomens', 'Inkomen toevoegen'))}
        <div class="raster">${[0, 1].map(p => {
          const eigen = data.inkomens.filter(x => x.persoon === p).sort((a, b) => b.vanaf.localeCompare(a.vanaf));
          const avg = C.inkomenGemiddeld(data.inkomens, m, p);
          return `<section class="blok persoon p${p}"><h2>${esc(naam(p))}</h2>
            ${cijfer('Netto, gemiddeld per maand', eur(avg), `${eur0(avg * 12)} per jaar`)}
            ${eigen.length ? `<ul class="regels">${eigen.map(x => {
              const status = x.frequentie === 'eenmalig' ? 'eenmalig in ' + maandTekst(x.vanaf) : actief.has(x.id) ? 'vanaf ' + maandTekst(x.vanaf) : C.mi(x.vanaf) > m ? 'gaat in ' + maandTekst(x.vanaf) : 'eerder';
              return `<li class="${!actief.has(x.id) && x.frequentie !== 'eenmalig' ? 'oud' : ''}"><span><b>${esc(x.omschrijving || SOORT_INK[x.soort])}</b><small>${esc(SOORT_INK[x.soort])}, ${esc(status)}</small>${rijKnoppen('inkomens', x.id)}</span><span>${eur(x.bedrag)}<small>${x.frequentie === 'jaar' ? 'per jaar, in ' + MAANDEN[x.maand - 1] : FREQ[x.frequentie]}</small></span></li>`;
            }).join('')}</ul>` : '<p class="stil">Nog niets ingevuld.</p>'}
            <button class="knop stille" data-act="nieuw" data-col="inkomens" data-persoon="${p}">${data.inkomens.some(x => x.persoon === p) ? 'Nog een inkomen' : 'Salaris invullen'}</button></section>`;
        }).join('')}</div>`;
    },

    hypotheek() {
      const t = stand(), inst = data.instellingen, b = t.belasting, m = nuM();
      const knop = nieuwKnop('hypotheek', 'Leningdeel toevoegen');
      if (!data.hypotheek.length) return kop('Hypotheek', knop) + leeg('Voeg elk leningdeel apart toe. Je vindt bedrag, rente en startmaand op je jaaroverzicht of in de offerte.');
      const jaren = {};
      t.delen.forEach(x => x.rijen.forEach(r => {
        const j = C.jaarVan(r.m);
        const o = jaren[j] || (jaren[j] = { rente: 0, afl: 0, per: {} });
        o.rente += r.rente; o.afl += r.aflossing + r.extra + (r.slot || 0); o.per[x.d.id] = r.saldo;
      }));
      const signalen = data.hypotheek.filter(d => d.rentevastTot && C.mi(d.rentevastTot) - m <= 12 && C.mi(d.rentevastTot) >= m)
        .map(d => `<p class="let-op">De rentevaste periode van ${esc(d.naam)} eindigt in ${maandTekst(d.rentevastTot)}. Vergelijk op tijd nieuwe rentes.</p>`).join('');
      return `${kop('Hypotheek', knop)}${signalen}
        <div class="cijfers">
          ${cijfer('Restschuld', eur0(t.restHyp), inst.woz ? `${pct(Math.round(t.restHyp / inst.woz * 100))} van de WOZ-waarde` : '')}
          ${cijfer('Bruto maandlast', eur(t.hyp), `rente ${eur0(som(t.delen, x => x.s.rente))}, aflossing ${eur0(som(t.delen, x => x.s.aflossing))}`)}
          ${cijfer('Netto, geschat', eur(Math.max(0, t.hyp - t.teruggaaf)), `na ongeveer ${eur0(t.teruggaaf)} belastingvoordeel`)}
        </div>
        ${t.delen.map(({ d, s }) => {
          const wz = d.wijzigingen.slice().sort((a, b) => a.vanaf.localeCompare(b.vanaf));
          return `<section class="blok"><div class="blokkop"><h2>${esc(d.naam)}</h2><span class="label">${TYPE_HYP[d.type]}, ${pct(s.tarief)}</span></div>
          <div class="cijfers klein">${cijfer('Restschuld', eur0(s.restschuld), `van ${eur0(d.bedrag)}`)}${cijfer('Per maand', eur(s.maandlast), s.nogNietGestart ? `start ${maandTekst(d.start)}` : '')}${cijfer('Laatste termijn', maandTekst(s.eind), d.rentevastTot ? `rente vast tot ${maandTekst(d.rentevastTot)}` : '')}</div>
          ${balk(d.bedrag - s.restschuld, d.bedrag)}
          ${wz.length || d.extra.length ? `<ul class="regels compact">${wz.map(w => `<li><span>Rente ${pct(w.rente)} vanaf ${maandTekst(w.vanaf)}</span><button class="tekstknop gevaar" data-act="subweg" data-col="hypotheek" data-id="${d.id}" data-sub="wijzigingen" data-subid="${w.id}">Verwijder</button></li>`).join('')}
            ${d.extra.map(x => `<li><span>Extra afgelost ${eur0(x.bedrag)} in ${maandTekst(x.maand)}, ${x.effect === 'looptijd' ? 'kortere looptijd' : 'lagere maandlast'}</span><button class="tekstknop gevaar" data-act="subweg" data-col="hypotheek" data-id="${d.id}" data-sub="extra" data-subid="${x.id}">Verwijder</button></li>`).join('')}</ul>` : ''}
          <div class="knoppen links"><button class="knop stille" data-act="rentewijz" data-id="${d.id}">Rente wijzigen</button><button class="knop stille" data-act="extra" data-col="hypotheek" data-id="${d.id}">Extra aflossen</button>${rijKnoppen('hypotheek', d.id)}</div></section>`;
        }).join('')}
        <section class="blok"><h2>Schuld door de jaren heen</h2>${grafiekSchuld(t.delen)}</section>
        <section class="blok"><h2>Belasting eigen woning ${C.jaarVan(m)}</h2>
          <form class="inline" data-form="woning">
            <label>WOZ-waarde<input name="woz" inputmode="decimal" value="${esc(inst.woz || '')}"></label>
            <label>Eigenwoningforfait (%)<input name="forfait" inputmode="decimal" value="${esc(getalTekst(inst.forfait))}"></label>
            <label>Aftrektarief (%)<input name="tarief" inputmode="decimal" placeholder="${esc(getalTekst(C.tariefVoor(C.jaarVan(m))))}" value="${esc(inst.tarief ? getalTekst(inst.tarief) : '')}"></label>
            <button class="knop stille">Bijwerken</button></form>
          <ul class="regels compact"><li><span>Aftrekbare rente dit jaar</span><span>${eur0(b.rente)}</span></li><li><span>Eigenwoningforfait</span><span>− ${eur0(b.forfait)}</span></li><li class="totaal"><span>Geschat voordeel dit jaar (${pct(b.tarief)})</span><span>${eur0(b.voordeel)}</span></li></ul>
          <p class="stil">Een schatting. De app houdt geen rekening met je belastingschijf, financieringskosten, de regeling bij weinig of geen hypotheekschuld of het hogere forfait voor zeer dure woningen.</p></section>
        <details class="blok"><summary>Jaaroverzicht per jaar</summary><div class="schuif"><table><thead><tr><th>Jaar</th><th>Rente</th><th>Aflossing</th><th>Schuld eind van het jaar</th></tr></thead><tbody>
          ${Object.entries(jaren).map(([j, o]) => `<tr class="${+j === C.jaarVan(m) ? 'nu' : ''}"><th>${j}</th><td>${eur0(o.rente)}</td><td>${eur0(o.afl)}</td><td>${eur0(Object.values(o.per).reduce((a, x) => a + x, 0) + som(t.delen.filter(x => C.jaarVan(C.mi(x.d.start)) > +j), x => x.d.bedrag))}</td></tr>`).join('')}</tbody></table></div></details>`;
    },

    leningen() {
      const t = stand();
      const knop = nieuwKnop('leningen', 'Lening toevoegen');
      if (!data.leningen.length) return kop('Leningen', knop) + leeg('Hier komen je persoonlijke lening, studieschuld, autolening of krediet.');
      return `${kop('Leningen', knop)}<div class="cijfers">${cijfer('Totaal open', eur0(t.restLen))}${cijfer('Deze maand', eur(t.len))}${cijfer('Rente nog te betalen', eur0(som(t.leningen, x => x.s.renteResterend)), 'bij het huidige maandbedrag')}</div>
        <div class="raster">${t.leningen.map(({ l, s }) => `<section class="blok"><div class="blokkop"><h2>${esc(l.naam)}</h2><span class="label">${esc(SOORT_LENING[l.soort])}, ${pct(l.rente)}</span></div>
          <div class="cijfers klein">${cijfer('Nog open', eur0(s.restschuld), `was ${eur0(l.saldo)} in ${maandTekst(l.peildatum)}`)}${cijfer('Per maand', eur(s.bedrag))}${cijfer('Afbetaald in', s.eind ? maandTekst(s.eind) : 'onbekend', `nog ${eur0(s.renteResterend)} rente`)}</div>
          ${s.nooit ? '<p class="let-op">Met dit maandbedrag los je niet af. Verhoog het bedrag of controleer de rente.</p>' : ''}
          ${balk(l.saldo - s.restschuld, l.saldo)}
          ${l.extra.length ? `<ul class="regels compact">${l.extra.map(x => `<li><span>Extra afgelost ${eur0(x.bedrag)} in ${maandTekst(x.maand)}</span><button class="tekstknop gevaar" data-act="subweg" data-col="leningen" data-id="${l.id}" data-sub="extra" data-subid="${x.id}">Verwijder</button></li>`).join('')}</ul>` : ''}
          <div class="knoppen links"><button class="knop stille" data-act="extra" data-col="leningen" data-id="${l.id}">Extra aflossen</button>${rijKnoppen('leningen', l.id)}</div></section>`).join('')}</div>`;
    },

    sparen() {
      const t = stand();
      const knop = nieuwKnop('sparen', 'Spaarrekening toevoegen');
      if (!data.sparen.length) return kop('Sparen', knop) + leeg('Voeg een spaarrekening of spaarpotje toe, met rente en eventueel een doel.');
      return `${kop('Sparen', knop)}<div class="cijfers">${cijfer('Totaal gespaard', eur0(t.spaarTotaal), 'geschat vanaf je laatste saldo')}${cijfer('Inleg per maand', eur0(t.spaar))}${cijfer('Rente per jaar', eur0(som(t.sparen, x => x.s.renteJaar)))}</div>
        <div class="raster">${t.sparen.map(({ sp, s }) => `<section class="blok"><div class="blokkop"><h2>${esc(sp.naam)}</h2><span class="label">${pct(sp.rente)}</span></div>
          ${cijfer('Saldo, geschat', eur(s.saldo), `${eur0(sp.saldo)} in ${maandTekst(sp.peildatum)}, plus ${eur0(sp.inleg)} per maand`)}
          ${sp.doel ? `${balk(s.saldo, sp.doel, 'k-spaar')}<p class="stil">Doel ${eur0(sp.doel)}: ${s.maanden === 0 ? 'bereikt' : s.maanden === null ? 'niet haalbaar zonder inleg' : 'bereikt in ' + maandTekst(C.ym(nuM() + s.maanden))}</p>` : ''}
          <div class="knoppen links">${rijKnoppen('sparen', sp.id)}</div></section>`).join('')}</div>`;
    },

    vastelasten() {
      const knop = nieuwKnop('lasten', 'Vaste last toevoegen');
      if (!data.lasten.length) return kop('Vaste lasten', knop) + leeg('Energie, verzekeringen, abonnementen, gemeentebelasting: alles wat vast terugkomt.');
      const groepen = {};
      data.lasten.forEach(l => (groepen[l.categorie] = groepen[l.categorie] || []).push(l));
      const tot = som(data.lasten, C.lastPerMaand);
      return `${kop('Vaste lasten', knop)}<div class="cijfers">${cijfer('Per maand', eur(tot))}${cijfer('Per jaar', eur0(tot * 12))}</div>
        ${Object.entries(groepen).sort((a, b) => som(b[1], C.lastPerMaand) - som(a[1], C.lastPerMaand)).map(([g, l]) => `<section class="blok"><div class="blokkop"><h2>${esc(g)}</h2><span class="label">${eur(som(l, C.lastPerMaand))} per maand</span></div>
        <ul class="regels">${l.map(x => `<li><span><b>${esc(x.naam)}</b><small>${esc(wieNaam(x.wie))}</small>${rijKnoppen('lasten', x.id)}</span><span>${eur(x.bedrag)}<small>${FREQ[x.frequentie]}</small></span></li>`).join('')}</ul></section>`).join('')}`;
    },

    instellingen() {
      const i = data.instellingen;
      return `${kop('Instellingen')}
        <section class="blok"><h2>Jullie namen en verdeling</h2>
          <form class="inline" data-form="namen">
            <label>Persoon 1<input name="n0" value="${esc(i.namen[0])}" maxlength="40"></label>
            <label>Persoon 2<input name="n1" value="${esc(i.namen[1])}" maxlength="40"></label>
            <label>Gezamenlijke kosten verdelen<select name="verdeling">${[['inkomen', 'naar inkomen'], ['gelijk', 'ieder de helft'], ['eigen', 'eigen percentage']].map(([k, l]) => `<option value="${k}" ${i.verdeling === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label>Aandeel persoon 1 (%), bij eigen percentage<input name="aandeel" inputmode="decimal" value="${esc(getalTekst(i.aandeel))}"></label>
            <button class="knop">Opslaan</button></form></section>
        <section class="blok"><h2>Back-up en delen</h2>
          <p>Je gegevens staan alleen in deze browser. Maak regelmatig een back-up${data.meta.laatsteBackup ? ` (laatste: ${esc(dagTekst(data.meta.laatsteBackup))})` : ''}.</p>
          <p class="stil">Met twee telefoons? De een downloadt een back-up en stuurt die door, de ander kiest “Samenvoegen”. Per regel wint de laatste wijziging.</p>
          <div class="knoppen links"><button class="knop" data-act="backup">Back-up downloaden</button>
          <label class="knop stille">Samenvoegen<input type="file" accept=".json,application/json" data-import="samen" class="verborgen"></label>
          <label class="knop stille">Back-up terugzetten<input type="file" accept=".json,application/json" data-import="vervang" class="verborgen"></label>
          <button class="knop stille" data-act="csv">Uitgaven als CSV</button></div></section>
        <section class="blok"><h2>Alles wissen</h2><p class="stil">Verwijdert alle gegevens van dit apparaat.</p><button class="knop rood-knop" data-act="wis">Alles wissen</button></section>`;
    },

    scenarios() {
      const tabs = [['keuzes', 'Wat doe ik met mijn geld?'], ['als', 'Wat als er iets verandert?']];
      const nav = `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${ui.sc === k}" data-act="sctab" data-tab="${k}">${l}</button>`).join('')}</div>`;
      const begin = kop("Scenario's") + nav;
      if (!data.inkomens.length) return begin + leeg('Vul eerst je inkomen in. Daarna kan de app keuzes voor je doorrekenen.', nieuwKnop('inkomens', 'Salaris invullen'));
      if (ui.sc === 'als') {
        const w = ui.als;
        return `${begin}<div class="knoppen links voorbeelden">${[['stop1', `${naam(1)} stopt met werken`], ['stop0', `${naam(0)} stopt met werken`], ['minder', `${naam(0)} werkt minder`], ['rente', 'Hypotheekrente 5%'], ['opslag', 'Allebei 4% opslag'], ['niets', 'Leegmaken']].map(([k, l]) => `<button class="knop stille" data-act="preset" data-p="${k}">${esc(l)}</button>`).join('')}</div>
          <form class="blok inline" data-live="als">
            ${invoer('pct0', `Netto inkomen ${esc(naam(0))} (+ of − %)`, w.pct0)}
            ${invoer('pct1', `Netto inkomen ${esc(naam(1))} (+ of − %)`, w.pct1)}
            ${invoer('extraInk', 'Extra inkomen per maand', w.extraInk)}
            ${invoer('extraKost', 'Extra kosten per maand', w.extraKost)}
            ${data.hypotheek.length ? invoer('rente', 'Hypotheekrente (%)', w.rente, 'placeholder="huidige"') : ''}
          </form><div id="uitkomst">${uitkomstAls()}</div>`;
      }
      const sc = data.instellingen.scenario, { auto } = aannames();
      const veld = (k, l) => invoer(k, l, sc[k], auto[k] !== undefined ? `placeholder="${esc(getalTekst(auto[k]))}"` : '');
      return `${begin}<form data-live="keuzes">
          <div class="blok"><div class="inline">${veld('bedrag', 'Bedrag per maand')}${veld('eenmalig', 'Eenmalig bedrag (bonus, vakantiegeld)')}${veld('jaren', 'Periode in jaren')}${veld('buffer', 'Gewenste buffer')}</div>
            <label class="vink"><input type="checkbox" name="eerstBuffer" ${sc.eerstBuffer ? 'checked' : ''}> <span>Eerst de buffer aanvullen</span></label>
            <p class="stil">Grijze cijfers stelt de app voor: wat nu gemiddeld overblijft, en als buffer 3 maanden uitgaven. Dat laatste is een vuistregel; het Nibud heeft een bufferberekenaar voor een bedrag op maat.</p></div>
          <details class="blok"><summary>Eigen verdeling meerekenen</summary><p class="stil">Verdeel 100% over de mogelijkheden. Aflossen gaat eerst naar de hoogste rente.</p>
            <div class="inline">${veld('mixHyp', 'Hypotheek (%)')}${veld('mixLen', 'Leningen (%)')}${veld('mixSpaar', 'Sparen (%)')}${veld('mixBeleg', 'Beleggen (%)')}${veld('mixPensioen', 'Pensioen (%)')}</div></details>
          <details class="blok"><summary>Aannames aanpassen</summary>
            <div class="inline">${veld('spaarrente', 'Spaarrente (%)')}${veld('rendLaag', 'Rendement tegenvallend (%)')}${veld('rendVerwacht', 'Rendement verwacht (%)')}${veld('rendHoog', 'Rendement meevallend (%)')}${veld('renteNa', 'Hypotheekrente na rentevaste periode (%)')}${veld('pensioenNu', 'Belastingtarief nu, voor pensioen (%)')}${veld('pensioenLater', 'Belastingtarief bij uitkering (%)')}</div>
            <label class="vink"><input type="checkbox" name="box3" ${sc.box3 ? 'checked' : ''}> <span>Vermogensbelasting (box 3) meerekenen</span></label>
            <div class="inline">${veld('vrij', 'Heffingsvrij vermogen per persoon')}${veld('fSpaar', 'Forfait spaargeld (%)')}${veld('fBeleg', 'Forfait beleggingen (%)')}${veld('b3tarief', 'Tarief box 3 (%)')}</div>
            <p class="stil">Rendementen zijn na kosten en niet gegarandeerd. De box 3-cijfers zijn de verwachte cijfers voor 2027 en gelden hier voor alle jaren; er komt later een nieuw stelsel. Gerekend is met fiscale partners, zonder de mogelijkheid om je werkelijke rendement op te geven. Schulden tellen niet mee in box 3. Het tarief voor hoge inkomens is 49,5%.</p></details>
        </form><div id="uitkomst">${uitkomstKeuzes()}</div>`;
    },

    meer() {
      return `${kop('Meer')}<ul class="menu">${[['scenarios', "Scenario's: wat doe ik met mijn salaris?"], ['leningen', 'Leningen'], ['sparen', 'Sparen'], ['vastelasten', 'Vaste lasten'], ['instellingen', 'Instellingen en back-up']].map(([k, l]) => `<li><a href="#${k}">${l}</a></li>`).join('')}</ul>`;
    }
  };

  const ui = { tab: 'uitgaven', maand: S.nuYm(), sc: 'keuzes', als: { pct0: 0, pct1: 0, extraInk: 0, extraKost: 0, rente: '' } };

  /* ---------- scenario's ---------- */
  function aannames() {
    const i = data.instellingen, sc = i.scenario, t = stand();
    const rekeningen = som(t.sparen, x => x.s.saldo);
    const gemRente = rekeningen > 0 ? som(t.sparen, x => x.s.saldo * x.sp.rente) / rekeningen : 1.5;
    const uitgaven = t.hyp + t.len + t.vast + Math.max(0, t.dagelijks);
    const auto = {
      bedrag: Math.max(0, Math.floor(t.over / 25) * 25),
      buffer: Math.round(uitgaven * 3 / 100) * 100,
      spaarrente: Math.round(gemRente * 100) / 100
    };
    const of = k => sc[k] === '' ? auto[k] : sc[k];
    const a = {
      ...sc, bedrag: of('bedrag'), buffer: of('buffer'), spaarrente: of('spaarrente'),
      m0: t.m + 1, maanden: Math.round(sc.jaren) * 12, bufferGat: Math.max(0, of('buffer') - t.spaarTotaal),
      woz: i.woz, forfait: i.forfait, tarief: i.tarief,
      mix: { hyp: sc.mixHyp, len: sc.mixLen, spaar: sc.mixSpaar, beleg: sc.mixBeleg, pensioen: sc.mixPensioen }
    };
    return { a, auto, t };
  }

  const KLEUR = { hyp: 'k-hyp', len: 'k-len', spaar: 'k-spaar', beleg: 'k-vast', pensioen: 'k-dag', mix: 'k-over' };

  function adviesStappen(keuzes, a, t) {
    const stappen = [];
    if (a.bedrag <= 0 && a.eenmalig <= 0) return ['Er blijft nu niets over om te verdelen. Kijk eerst naar je vaste lasten en dagelijkse uitgaven, of vul hierboven zelf een bedrag in.'];
    if (a.bufferGat > 0) {
      const na = Math.max(0, a.bufferGat - a.eenmalig);
      stappen.push(`<b>Vul eerst je buffer aan.</b> Je komt ${eur0(a.bufferGat)} tekort op ${eur0(a.buffer)}. ${na === 0 ? 'Je eenmalige bedrag dekt dat.' : a.bedrag > 0 ? `Met ${eur0(a.bedrag)} per maand duurt dat ongeveer ${Math.ceil(na / a.bedrag)} maanden.` : 'Met alleen je eenmalige bedrag lukt dat nog niet.'}`);
    } else stappen.push(`<b>Je buffer is op orde</b> (${eur0(t.spaarTotaal)} gespaard, doel ${eur0(a.buffer)}).`);
    const duur = keuzes.filter(k => k.schuld && k.schuld.rente(a.m0) * (k.schuld.aftrekbaar ? 1 - (a.tarief || C.tariefVoor(C.jaarVan(a.m0))) / 100 : 1) >= a.rendVerwacht);
    if (duur.length) stappen.push(`<b>Los dure schulden eerst af:</b> ${duur.map(k => `${esc(k.schuld.naam)} (${pct(k.schuld.rente(a.m0))})`).join(', ')}. Die rente bespaar je zeker en is minstens zo hoog als het verwachte beleggingsrendement.`);
    const zeker = keuzes.find(k => k.zeker && k.soort !== 'mix');
    if (zeker) stappen.push(`<b>Zonder risico levert “${esc(zeker.naam)}” het meeste op:</b> ${eur0(zeker.uit.waarde)} na ${a.jaren} jaar.`);
    const beleg = keuzes.find(k => k.soort === 'beleg');
    if (a.jaren < 5) stappen.push('<b>Beleggen past slecht bij een korte periode.</b> Heb je het geld binnen 5 jaar nodig, kies dan sparen of aflossen.');
    else if (zeker && beleg.uit.waarde > zeker.uit.waarde) stappen.push(`<b>Beleggen kan meer opleveren:</b> verwacht ${eur0(beleg.uit.waarde - zeker.uit.waarde)} extra, maar bij tegenvallend rendement kom je uit op ${eur0(beleg.laag)}. Doe dit alleen met geld dat je lang kunt missen.`);
    else if (zeker) stappen.push('<b>Beleggen loont bij deze aannames niet:</b> het verwachte resultaat is niet hoger dan de beste zekere keuze.');
    const pensioen = keuzes.find(k => k.soort === 'pensioen');
    if (zeker && pensioen.uit.waarde > zeker.uit.waarde) stappen.push('<b>Extra pensioen scoort hoog door het belastingvoordeel.</b> Het geld staat wel vast tot je pensioen en je hebt er jaarruimte voor nodig.');
    return stappen;
  }

  function uitkomstKeuzes() {
    const { a, t } = aannames();
    const mixTotaal = Object.values(a.mix).reduce((x, y) => x + y, 0);
    const mixFout = mixTotaal > 0 && Math.abs(mixTotaal - 100) >= 0.01 ? `<p class="let-op">Je eigen verdeling telt op tot ${pct(mixTotaal)}. Maak er 100% van om hem mee te vergelijken.</p>` : '';
    const keuzes = Sc.vergelijk(data, a);
    const max = Math.max(1, ...keuzes.map(k => Math.max(k.uit.waarde, k.hoog || 0)));
    const breed = v => Math.max(0, Math.min(100, v / max * 100));
    const inleg = keuzes[0].uit.inleg;
    return `${mixFout}
      <section class="blok"><h2>Zo zou ik het aanpakken</h2><ol class="stappen">${adviesStappen(keuzes, a, t).map(s => `<li>${s}</li>`).join('')}</ol>
        <p class="stil">Rekenregels op basis van jouw cijfers en aannames, geen persoonlijk financieel advies.</p></section>
      <section class="blok"><h2>Wat je er na ${a.jaren} jaar aan hebt</h2>
        <p class="stil">Je legt in totaal ${eur0(inleg)} in. Het bedrag telt spaargeld, beleggingen en pensioen (na belasting) en de extra afgeloste schuld.${a.eerstBuffer && a.bufferGat > 0 ? ' Elke keuze vult eerst de buffer aan.' : ''}</p>
        <ul class="keuzes">${keuzes.map(k => {
          const u = k.uit, d = k.schuld;
          const boete = d && d.soort === 'hyp' && (u.eersteJaar[d.id] || 0) > d.orig * 0.1 + 1;
          const info = [`${u.waarde >= u.inleg ? 'winst' : 'verlies'} ${eur0(Math.abs(u.waarde - u.inleg))}`];
          if (u.renteBespaard > 1) info.push(`${eur0(u.renteBespaard)} rente bespaard`);
          if (u.lasterLager > 1) info.push(`maandlast straks ${eur0(u.lasterLager)} lager`);
          if (u.belasting > 1) info.push(`${eur0(u.belasting)} box 3`);
          info.push(k.soort === 'pensioen' ? 'vast tot pensioen' : k.zeker ? (k.soort === 'spaar' ? 'vrij opneembaar' : 'zit vast in je huis of lening') : k.soort === 'beleg' ? 'waarde kan dalen' : 'deels onzeker');
          return `<li><div class="keuzekop"><b>${esc(k.naam)}</b><strong>${eur0(u.waarde)}</strong></div>
            <div class="balk dik"><i class="${KLEUR[k.soort]}" style="width:${breed(u.waarde)}%"></i></div>
            ${k.zeker ? '' : `<small>Tussen ${eur0(k.laag)} en ${eur0(k.hoog)}, afhankelijk van het rendement</small>`}
            <small>${esc(info.join(', '))}</small>
            ${boete ? '<small class="rood">Meer dan 10% van dit leningdeel in het eerste jaar: kijk of je bank dan boete rekent.</small>' : ''}</li>`;
        }).join('')}</ul></section>`;
  }

  function uitkomstAls() {
    const t = stand(), w = ui.als;
    const hyp = w.rente === '' ? t.hyp : Sc.maandlastBijRente(data, t.m, w.rente);
    const ink = Math.max(0, t.ink[0] * (1 + w.pct0 / 100)) + Math.max(0, t.ink[1] * (1 + w.pct1 / 100)) + w.extraInk;
    const nieuw = { ink, hyp, over: ink - hyp - t.len - t.vast - w.extraKost - t.spaar - t.dagelijks };
    const rij = (l, a, b, klas = '') => `<tr class="${klas}"><th>${l}</th><td>${eur0(a)}</td><td>${eur0(b)}</td><td>${Math.abs(b - a) < 0.5 ? '' : (b > a ? '+' : '−') + ' ' + eur0(Math.abs(b - a))}</td></tr>`;
    const tekort = -nieuw.over;
    let conclusie;
    if (nieuw.over >= 0) conclusie = `<p><b>Dit kun je dragen:</b> er blijft ${eur0(nieuw.over)} per maand over.</p>`;
    else if (tekort <= t.spaar) conclusie = `<p class="let-op">Je komt ${eur0(tekort)} per maand tekort. Dat los je op door minder dan ${eur0(t.spaar)} per maand te sparen.</p>`;
    else conclusie = `<p class="let-op">Je komt ${eur0(tekort)} per maand tekort. Stop je met sparen, dan is het tekort ${eur0(tekort - t.spaar)} en kan je spaargeld dat ongeveer ${Math.floor(t.spaarTotaal / (tekort - t.spaar))} maanden opvangen.</p>`;
    return `<section class="blok">${conclusie}<div class="schuif"><table><thead><tr><th>Per maand</th><th>Nu</th><th>Dan</th><th>Verschil</th></tr></thead><tbody>
      ${rij('Inkomen', t.inkomen, nieuw.ink)}${rij('Hypotheek', t.hyp, nieuw.hyp)}${rij('Leningen', t.len, t.len)}${rij('Vaste lasten', t.vast, t.vast + w.extraKost)}${rij('Sparen', t.spaar, t.spaar)}${rij('Dagelijks', t.dagelijks, t.dagelijks)}${rij('Over', t.over, nieuw.over, 'totaal')}</tbody></table></div>
      <p class="stil">Vul een verandering in netto inkomen in. Minder werken scheelt netto meestal minder dan bruto, en toeslagen kunnen meebewegen.</p></section>`;
  }

  function invoer(naamVeld, label, waarde, extra = '') {
    return `<label>${label}<input name="${naamVeld}" inputmode="decimal" autocomplete="off" value="${esc(getalTekst(waarde))}" ${extra}></label>`;
  }

  const DAG = {
    uitgaven() {
      const inMaand = data.uitgaven.filter(u => u.datum.startsWith(ui.maand)).sort((a, b) => b.datum.localeCompare(a.datum) || b.ts - a.ts);
      const totaal = som(inMaand, u => u.bedrag);
      const inst = data.instellingen, m = C.mi(ui.maand);
      const perCat = {};
      inMaand.forEach(u => { perCat[u.categorie] = (perCat[u.categorie] || 0) + u.bedrag; });
      const cats = [...new Set([...Object.keys(inst.budgetten), ...Object.keys(perCat)])].sort((a, b) => (perCat[b] || 0) - (perCat[a] || 0));
      const max = Math.max(1, ...cats.map(c => Math.max(perCat[c] || 0, inst.budgetten[c] || 0)));
      const v = C.sleutel(inst.verdeling, inst.aandeel, C.inkomenGemiddeld(data.inkomens, m, 0), C.inkomenGemiddeld(data.inkomens, m, 1));
      const saldo = C.verrekening(inMaand, v);
      const dagen = {};
      inMaand.forEach(u => (dagen[u.datum] = dagen[u.datum] || []).push(u));
      const budget = Object.values(inst.budgetten).reduce((a, x) => a + x, 0);
      return `<form class="snel blok" data-form="snel" novalidate>
          <label class="groot">Bedrag<span class="geldveld"><input name="bedrag" id="snelbedrag" inputmode="decimal" autocomplete="off" placeholder="0,00"></span></label>
          <label>Categorie<select name="categorie">${CATEGORIEEN.map(c => `<option ${c === ui.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label>Betaald door<select name="betaler">${[['samen', 'Gezamenlijke rekening'], ['0', naam(0)], ['1', naam(1)]].map(([k, l]) => `<option value="${k}" ${k === ui.betaler ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label>Datum<input type="date" name="datum" value="${vandaag()}"></label>
          <label>Notitie<input name="notitie" maxlength="200"></label>
          <label class="vink"><input type="checkbox" name="gedeeld" checked> <span>Kosten van ons samen</span></label>
          <button class="knop">Toevoegen</button></form>
        <div class="maandkiezer"><button class="knop stille" data-act="maand" data-d="-1" aria-label="Vorige maand">‹</button><h2>${maandTekst(ui.maand)}</h2><button class="knop stille" data-act="maand" data-d="1" aria-label="Volgende maand">›</button></div>
        <div class="cijfers">${cijfer('Uitgegeven', eur(totaal), budget ? `van ${eur0(budget)} budget` : '')}${budget ? cijfer(budget - totaal >= 0 ? 'Nog te besteden' : 'Boven budget', eur(Math.abs(budget - totaal))) : ''}
          ${cijfer('Onderling verrekenen', eur(Math.abs(saldo)), saldo > 0 ? `${naam(1)} betaalt ${naam(0)}` : saldo < 0 ? `${naam(0)} betaalt ${naam(1)}` : 'jullie staan gelijk')}</div>
        <div class="raster">
        <section class="blok"><div class="blokkop"><h2>Per categorie</h2><button class="tekstknop" data-act="budget">Budgetten instellen</button></div>
          ${cats.length ? `<ul class="cats">${cats.map(c => { const u = perCat[c] || 0, bg = inst.budgetten[c]; return `<li class="${bg && u > bg ? 'over' : ''}"><span>${esc(c)}</span><span>${eur0(u)}${bg ? ` <small>van ${eur0(bg)}</small>` : ''}</span>${balk(u, bg || max)}</li>`; }).join('')}</ul>` : '<p class="stil">Nog geen uitgaven in deze maand.</p>'}</section>
        <section class="blok"><h2>Uitgaven</h2>${inMaand.length ? Object.entries(dagen).map(([d, l]) => `<h3>${esc(dagTekst(d))}</h3><ul class="regels">${l.map(u => `<li><span><b>${esc(u.notitie || u.categorie)}</b><small>${esc(u.categorie)}, ${u.betaler === 'samen' ? 'gezamenlijk' : esc(wieNaam(u.betaler))}${u.gedeeld ? '' : ', voor zichzelf'}</small>${rijKnoppen('uitgaven', u.id)}</span><span>${eur(u.bedrag)}</span></li>`).join('')}</ul>`).join('') : '<p class="stil">Vul hierboven een bedrag in en kies “Toevoegen”.</p>'}</section></div>`;
    },

    boodschappen() {
      const l = data.boodschappen.slice().sort((a, b) => a.klaar - b.klaar);
      return `<section class="blok smal"><form class="toevoegen" data-form="boodschap"><input name="tekst" placeholder="Melk, brood, wasmiddel" aria-label="Nieuwe boodschap" maxlength="200" autocomplete="off"><button class="knop">Toevoegen</button></form>
        ${l.length ? `<ul class="vinklijst">${l.map(x => `<li class="${x.klaar ? 'klaar' : ''}"><label><input type="checkbox" data-vink="boodschappen" data-id="${x.id}" ${x.klaar ? 'checked' : ''}> <span>${esc(x.tekst)}</span></label><button class="tekstknop gevaar" data-act="weg" data-col="boodschappen" data-id="${x.id}">Verwijder</button></li>`).join('')}</ul>
        ${l.some(x => x.klaar) ? '<button class="knop stille" data-act="opruimen">Afgevinkte opruimen</button>' : ''}` : '<p class="stil">De lijst is leeg. Meerdere dingen tegelijk? Zet er komma’s tussen.</p>'}</section>`;
    },

    taken() {
      const l = data.taken.slice().sort((a, b) => a.klaar - b.klaar || (a.datum || '9999').localeCompare(b.datum || '9999'));
      return `<section class="blok smal">${nieuwKnop('taken', 'Taak toevoegen')}
        ${l.length ? `<ul class="vinklijst">${l.map(x => `<li class="${x.klaar ? 'klaar' : ''} ${!x.klaar && x.datum && x.datum < vandaag() ? 'laat' : ''}"><label><input type="checkbox" data-vink="taken" data-id="${x.id}" ${x.klaar ? 'checked' : ''}> <span>${esc(x.tekst)}<small>${x.datum ? esc(dagTekst(x.datum)) + ', ' : ''}${esc(wieNaam(x.wie))}${x.herhaal ? ', elk' + (x.herhaal === 'jaar' ? ' jaar' : 'e ' + x.herhaal) : ''}</small></span></label>${rijKnoppen('taken', x.id)}</li>`).join('')}</ul>` : '<p class="stil">Bijvoorbeeld: meterstanden doorgeven, belastingaangifte, verzekering opzeggen.</p>'}</section>`;
    },

    notitie() {
      return `<section class="blok smal"><label for="notitie">Vrije notitie, wordt vanzelf bewaard</label><textarea id="notitie" rows="12" maxlength="20000">${esc(data.instellingen.notitie)}</textarea></section>`;
    }
  };

  /* ---------- navigatie en tekenen ---------- */
  const NAV = [['overzicht', 'Overzicht', 'M3 11 12 4l9 7M5 10v10h14V10'], ['scenarios', "Scenario's", 'M4 19V5M4 19h16M7 15l4-5 3 3 5-7'], ['dagelijks', 'Dagelijks', 'M5 4h14v17l-3-2-2 2-2-2-2 2-2-2-3 2zM9 9h6M9 13h6'], ['inkomen', 'Inkomen', 'M3 7h18v12H3zM3 7l13-3v3M16 13h2'], ['hypotheek', 'Hypotheek', 'M4 21V9l8-6 8 6v12M9 21v-7h6v7'], ['leningen', 'Leningen', 'M3 6h18v12H3zM3 10h18M7 15h4'], ['sparen', 'Sparen', 'M5 8h14l-1 12H6zM8 8V5h8v3M12 11v6'], ['vastelasten', 'Vaste lasten', 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4'], ['instellingen', 'Instellingen', 'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4'], ['meer', 'Meer', 'M5 12h.01M12 12h.01M19 12h.01']];
  const pagina = () => { const h = location.hash.slice(1); return PAGINAS[h] ? h : 'overzicht'; };

  function render() {
    const p = pagina();
    const inMeer = ['scenarios', 'leningen', 'sparen', 'vastelasten', 'instellingen'];
    $('#nav').innerHTML = `<div class="merk">Huishoudboekje</div>${NAV.map(([k, l, d]) => `<a href="#${k}" class="n-${k} ${inMeer.includes(k) ? 'inmeer' : ''} ${k === 'meer' && inMeer.includes(p) ? 'deels' : ''}" ${k === p ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${l}</span></a>`).join('')}`;
    const banners = [];
    if (S.fout()) banners.push(`<p class="let-op">${esc(S.fout())}</p>`);
    if (data.meta.voorbeeld) banners.push('<p class="let-op">Je bekijkt voorbeeldgegevens. <button class="tekstknop" data-act="wisvoorbeeld">Voorbeeld wissen en zelf beginnen</button></p>');
    else if (data.hypotheek.length + data.inkomens.length + data.uitgaven.length > 4) {
      const lb = data.meta.laatsteBackup;
      const tijden = S.COLLECTIES.flatMap(c => data[c].map(x => x.ts)).filter(Boolean);
      const sinds = lb ? Date.parse(lb) : tijden.length ? Math.min(...tijden) : Date.now();
      if ((Date.now() - sinds) / 864e5 > 30) banners.push('<p class="let-op">Je laatste back-up is meer dan een maand oud. <a href="#instellingen">Back-up maken</a></p>');
    }
    $('#main').innerHTML = banners.join('') + PAGINAS[p]();
  }

  /* ---------- acties ---------- */
  function download(naamBestand, inhoud, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([inhoud], { type }));
    a.download = naamBestand;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function voorbeeld() {
    const m = nuM(), j = C.jaarVan(m);
    data = S.normaliseer({
      instellingen: { namen: ['Sanne', 'Daan'], woz: 415000, budgetten: { Boodschappen: 600, Vervoer: 220, 'Uit eten': 150, 'Vrije tijd': 150 }, ts: Date.now() },
      meta: { voorbeeld: true },
      inkomens: [
        { persoon: 0, soort: 'salaris', omschrijving: 'Werkgever Sanne', bedrag: 2950, vanaf: `${j}-01` },
        { persoon: 1, soort: 'salaris', omschrijving: 'Werkgever Daan', bedrag: 2600, vanaf: `${j - 1}-01` },
        { persoon: 0, soort: 'vakantiegeld', bedrag: 2100, frequentie: 'jaar', maand: 5, vanaf: `${j}-01` },
        { persoon: 1, soort: 'vakantiegeld', bedrag: 1850, frequentie: 'jaar', maand: 5, vanaf: `${j}-01` }
      ],
      hypotheek: [
        { naam: 'Annuïtair deel', type: 'annuiteit', bedrag: 260000, start: '2021-03', looptijd: 360, rente: 2.1, rentevastTot: '2031-03' },
        { naam: 'Aflossingsvrij deel', type: 'aflossingsvrij', bedrag: 60000, start: '2021-03', looptijd: 360, rente: 2.4, aftrekbaar: false, rentevastTot: '2031-03' }
      ],
      leningen: [{ naam: 'Studieschuld Daan', soort: 'studie', saldo: 14500, peildatum: `${j}-01`, rente: 2.33, maandbedrag: 95 }],
      sparen: [{ naam: 'Buffer', saldo: 9000, peildatum: `${j}-01`, rente: 1.5, inleg: 300, doel: 15000 }],
      lasten: [['Energie', 'Energie en water', 165, 'maand', 1], ['Water', 'Energie en water', 22, 'maand', 15], ['Zorgverzekering', 'Verzekeringen', 310, 'maand', 24], ['Inboedel en opstal', 'Verzekeringen', 28, 'maand', 3], ['Internet en tv', 'Internet en telefoon', 55, 'maand', 18], ['Gemeentebelasting', 'Gemeente en waterschap', 980, 'jaar', 28], ['Streaming', 'Abonnementen', 24, 'maand', 12]]
        .map(([naamL, categorie, bedrag, frequentie, dag]) => ({ naam: naamL, categorie, bedrag, frequentie, dag, maand: 2 })),
      uitgaven: [['Boodschappen', 84.35, '0', 2], ['Vervoer', 72, '1', 3], ['Uit eten', 56.5, '0', 6], ['Boodschappen', 61.2, 'samen', 8], ['Boodschappen', 92.1, '1', 11]]
        .map(([categorie, bedrag, betaler, dag]) => ({ categorie, bedrag, betaler, datum: `${S.nuYm()}-${pad(Math.min(dag, new Date().getDate()))}` })),
      boodschappen: [{ tekst: 'Koffie' }, { tekst: 'Wasmiddel' }],
      taken: [{ tekst: 'Meterstanden noteren', datum: vandaag(), herhaal: 'maand' }]
    });
    bewaar(); render();
  }

  function leegmaken() {
    data = S.normaliseer({});
    bewaar(); render();
  }

  const ACTIES = {
    nieuw: el => bewerk(el.dataset.col, null, el.dataset.persoon !== undefined ? { persoon: Number(el.dataset.persoon) } : undefined),
    bewerk: el => bewerk(el.dataset.col, el.dataset.id),
    weg: el => verwijder(el.dataset.col, el.dataset.id),
    subweg: el => {
      const { col, id, sub, subid } = el.dataset;
      const o = vind(col, id);
      if (!confirm('Deze regel verwijderen?')) return;
      zet(col, { ...o, [sub]: o[sub].filter(x => x.id !== subid) });
      render();
    },
    rentewijz: el => {
      const d = vind('hypotheek', el.dataset.id);
      dialoog(`Rente wijzigen: ${d.naam}`, [
        { k: 'vanaf', label: 'Nieuwe rente vanaf', type: 'maand', std: d.rentevastTot || S.nuYm() },
        { k: 'rente', label: 'Nieuwe rente per jaar (%)', type: 'getal', verplicht: true },
        { k: 'rentevastTot', label: 'Nu vast tot', type: 'maand', leeg: true }
      ], {}, uit => zet('hypotheek', { ...d, rentevastTot: uit.rentevastTot || d.rentevastTot, wijzigingen: d.wijzigingen.filter(w => w.vanaf !== uit.vanaf).concat({ vanaf: uit.vanaf, rente: uit.rente }) }));
    },
    extra: el => {
      const { col, id } = el.dataset, o = vind(col, id);
      const velden = [{ k: 'bedrag', label: 'Bedrag', type: 'geld', verplicht: true }, { k: 'maand', label: 'In de maand', type: 'maand', std: S.nuYm() }];
      if (col === 'hypotheek' && o.type !== 'aflossingsvrij') velden.push({ k: 'effect', label: 'Daarna', type: 'select', opties: [['maandlast', 'lagere maandlast'], ['looptijd', 'kortere looptijd']] });
      dialoog(`Extra aflossen: ${o.naam}`, velden, {}, uit => zet(col, { ...o, extra: o.extra.concat(uit) }),
        col === 'leningen' ? 'Een bedrag vóór de peildatum telt in de peilmaand. Zit het al in het openstaande bedrag, voeg het dan niet toe.' : 'Controleer bij je bank of je boetevrij mag aflossen.');
    },
    tab: el => { ui.tab = el.dataset.tab; render(); },
    sctab: el => { ui.sc = el.dataset.tab; render(); },
    preset: el => {
      const leegAls = { pct0: 0, pct1: 0, extraInk: 0, extraKost: 0, rente: '' };
      const p = { stop0: { pct0: -100 }, stop1: { pct1: -100 }, minder: { pct0: -15 }, rente: { rente: 5 }, opslag: { pct0: 4, pct1: 4 }, niets: {} }[el.dataset.p];
      ui.als = { ...leegAls, ...p };
      render();
    },
    maand: el => { ui.maand = C.ym(C.mi(ui.maand) + Number(el.dataset.d)); render(); },
    snel: () => { ui.tab = 'uitgaven'; ui.maand = S.nuYm(); location.hash = 'dagelijks'; render(); setTimeout(() => $('#snelbedrag')?.focus(), 30); },
    budget: () => dialoog('Budget per maand', CATEGORIEEN.map((c, i) => ({ k: 'c' + i, label: c, type: 'geld' })),
      Object.fromEntries(CATEGORIEEN.map((c, i) => ['c' + i, data.instellingen.budgetten[c] || ''])),
      uit => zetInst({ budgetten: Object.fromEntries(CATEGORIEEN.map((c, i) => [c, uit['c' + i]]).filter(x => x[1] > 0)) }), 'Leeg laten betekent geen budget.'),
    opruimen: () => {
      data.boodschappen.filter(x => x.klaar).forEach(x => { data.deleted[x.id] = Date.now(); });
      data.boodschappen = data.boodschappen.filter(x => !x.klaar);
      bewaar(); render();
    },
    backup: () => {
      data.meta.laatsteBackup = vandaag(); bewaar();
      download(`huishoudboekje ${vandaag()}.json`, JSON.stringify({ app: 'huishoudboekje', ...data }, null, 1), 'application/json');
      render();
    },
    csv: () => {
      const cel = v => { let t = String(v); if (/^[=+\-@\t]/.test(t) && !/^-\d+(,\d+)?$/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
      const rijen = [['Datum', 'Bedrag', 'Categorie', 'Betaald door', 'Samen', 'Notitie']].concat(data.uitgaven.slice().sort((a, b) => a.datum.localeCompare(b.datum))
        .map(u => [u.datum, getalTekst(u.bedrag), u.categorie, u.betaler === 'samen' ? 'Gezamenlijk' : wieNaam(u.betaler), u.gedeeld ? 'ja' : 'nee', u.notitie]));
      download(`uitgaven ${vandaag()}.csv`, '﻿' + rijen.map(r => r.map(cel).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
    },
    wis: () => { if (confirm('Alle gegevens op dit apparaat verwijderen? Dit kan niet ongedaan worden gemaakt.')) { leegmaken(); location.hash = 'overzicht'; meld('Alles is gewist'); } },
    voorbeeld: () => voorbeeld(),
    wisvoorbeeld: () => { if (confirm('Voorbeeld wissen? Ook wat je zelf hebt toegevoegd verdwijnt.')) leegmaken(); }
  };

  document.addEventListener('click', ev => {
    const el = ev.target.closest('[data-act]');
    if (el && ACTIES[el.dataset.act]) ACTIES[el.dataset.act](el);
  });

  document.addEventListener('submit', ev => {
    const live = ev.target.closest('[data-live]');
    if (live) { ev.preventDefault(); scenarioInvoer(live); return; }
    const f = ev.target.closest('[data-form]');
    if (!f) return;
    ev.preventDefault();
    const v = k => f.elements[k].value.trim();
    const soort = f.dataset.form;
    if (soort === 'snel') {
      const bedrag = leesGetal(v('bedrag'));
      if (!bedrag) { meld('Vul een geldig bedrag in'); f.elements.bedrag.focus(); return; }
      ui.cat = v('categorie'); ui.betaler = v('betaler');
      const datum = v('datum') || vandaag();
      zet('uitgaven', { bedrag, categorie: ui.cat, betaler: ui.betaler, datum, notitie: v('notitie'), gedeeld: f.elements.gedeeld.checked });
      ui.maand = datum.slice(0, 7);
      render(); meld(`${eur(bedrag)} toegevoegd`); $('#snelbedrag').focus();
    } else if (soort === 'boodschap') {
      v('tekst').split(',').map(x => x.trim()).filter(Boolean).forEach(tekst => zet('boodschappen', { tekst }));
      render(); $('[data-form="boodschap"] input').focus();
    } else if (soort === 'woning') {
      const g = ['woz', 'forfait', 'tarief'].map(k => leesGetal(v(k)));
      if (g.some(x => Number.isNaN(x) || x < 0)) { meld('Controleer de getallen'); return; }
      zetInst({ woz: g[0] || 0, forfait: g[1] === '' ? 0.35 : g[1], tarief: g[2] || 0 });
      render(); meld('Bijgewerkt');
    } else if (soort === 'namen') {
      const a = leesGetal(v('aandeel'));
      zetInst({ namen: [v('n0') || 'Persoon 1', v('n1') || 'Persoon 2'], verdeling: v('verdeling'), aandeel: typeof a === 'number' && a >= 0 && a <= 100 ? a : 50 });
      render(); meld('Opgeslagen');
    }
  });

  // Scenarioformulieren rekenen direct mee; alleen de uitkomst wordt opnieuw getekend.
  function scenarioInvoer(form) {
    const als = form.dataset.live === 'als';
    const huidig = als ? ui.als : data.instellingen.scenario;
    const nieuw = { ...huidig };
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') { nieuw[el.name] = el.checked; continue; }
      const g = leesGetal(el.value);
      if (Number.isNaN(g)) { meld('Dit is geen getal'); return; }
      // Leeg: de app vult zelf een waarde in (of 0 als er geen voorstel is).
      const magLeeg = ['bedrag', 'buffer', 'spaarrente', 'renteNa', 'rente'].includes(el.name);
      nieuw[el.name] = g === '' && !magLeeg ? (als ? 0 : undefined) : g;
    }
    if (als) ui.als = nieuw;
    else zetInst({ scenario: S.normaliseer({ instellingen: { scenario: nieuw } }).instellingen.scenario });
    $('#uitkomst').innerHTML = als ? uitkomstAls() : uitkomstKeuzes();
  }

  document.addEventListener('change', ev => {
    const el = ev.target;
    const live = el.closest('[data-live]');
    if (live) { scenarioInvoer(live); return; }
    if (el.dataset.vink) {
      const col = el.dataset.vink, o = vind(col, el.dataset.id);
      if (col === 'taken' && el.checked && o.herhaal) {
        // Herhalende taak schuift door naar de volgende keer.
        const d = new Date((o.datum || vandaag()) + 'T12:00');
        if (o.herhaal === 'week') d.setDate(d.getDate() + 7);
        else {
          const dag = d.getDate();
          d.setDate(1); d.setMonth(d.getMonth() + (o.herhaal === 'jaar' ? 12 : 1));
          d.setDate(Math.min(dag, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
        }
        const volgende = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        zet(col, { ...o, datum: volgende, klaar: false });
        meld(`Volgende keer: ${dagTekst(volgende)}`);
      } else zet(col, { ...o, klaar: el.checked });
      render();
    } else if (el.dataset.import && el.files[0]) {
      const lezer = new FileReader();
      lezer.onload = () => {
        let x;
        try { x = JSON.parse(lezer.result); if (!x || x.app !== 'huishoudboekje') throw new Error(); }
        catch (_) { meld('Dit is geen back-up van deze app'); return; }
        if (el.dataset.import === 'vervang') {
          if (!confirm('Alles op dit apparaat vervangen door de back-up?')) return;
          data = S.normaliseer(x);
        } else {
          if (data.meta.voorbeeld) data = S.normaliseer({});
          data = S.samenvoegen(data, x);
        }
        bewaar(); render(); meld('Back-up ingelezen');
      };
      lezer.readAsText(el.files[0]);
      el.value = '';
    }
  });

  document.addEventListener('input', ev => {
    if (ev.target.id === 'notitie') zetInst({ notitie: ev.target.value });
  });

  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  window.addEventListener('storage', ev => { if (ev.key === S.SLEUTEL) { data = S.laad(); render(); } });
  // Na middernacht of een nieuwe maand opnieuw rekenen.
  let dagNu = vandaag();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && vandaag() !== dagNu) { dagNu = vandaag(); ui.maand = S.nuYm(); render(); }
  });

  render();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
