// Interaktiv omvisning: lyser opp én del av skjermen om gangen, med en pil og en kort forklaring.
// Åpnes av seg selv første gang man logger inn (huskes på profilen og på enheten), og fra «? Hjelp» – hele omvisningen eller ett kapittel.
// Mens omvisningen pågår, er resten av appen dempet og kan ikke klikkes; menyene og fanene åpnes av omvisningen selv.
import { h } from './dom.js';

const SEEN = 'nrof-tour-v1';
export const tourSeenKey = (userId) => `${SEEN}:${userId || 'lokal'}`;
/** Skal omvisningen åpnes av seg selv? Nei hvis brukeren har sett den (på profilen) eller den er vist på denne enheten. */
export const tourDue = (user, store = localStorage) => !user?.tour_seen_at && !store.getItem(tourSeenKey(user?.id));

/** Kapitlene i Hjelp: [nøkkel, tittel, forklaring]. */
export const CHAPTERS = [
  ['all', 'Hele omvisningen', 'Alt det viktigste – ca. tre minutter'],
  ['stage', 'Lage en stage', 'Ny stage og banemal, hente objekter, tegne linjer, flytte og rotere'],
  ['brief', 'Brief, kontroll og utskrift', 'Egenskaper, stagebriefen, kontroll mot reglementet, lagring og utskrift'],
  ['match', 'Stevne og skåring', 'Lage stevne, øvelser, medarrangører, skyttere, skåring og resultater'],
];

const mobile = () => matchMedia('(max-width: 620px)').matches;
const palGroup = (type) => () => document.querySelector(`#palette .pal[data-type="${type}"]`)?.closest('.pal-group');

// Hvert steg: kapitler det hører til, mål (CSS-velger, liste med velgere eller funksjon), reserve på mobil,
// hva som må gjøres først (åpne meny, bytte fane eller side), og teksten.
const STEPS = [
  { parts: ['all'], anyPage: true, title: 'Velkommen til banebyggeren',
    html: `<p>Omvisningen viser det viktigste: hvordan du lager en stage, henter objekter og tegner linjer, fyller ut briefen, skriver ut og lager et stevne.</p>
      <p>Bla med <b>Neste</b> og <b>Tilbake</b> (eller piltastene). <kbd>Esc</kbd> avslutter. Du finner omvisningen igjen under <b>? Hjelp</b>.</p>` },
  { parts: ['all', 'match'], target: '.topbar .pages', anyPage: true, title: 'Bygger og Stevne',
    html: `<p><b>Bygger</b> er der du tegner og skriver stager.</p><p><b>Stevne</b> samler øvelsene, skytterlista, skåringen og resultatlista.</p>` },
  { parts: ['all', 'stage'], target: ['#hentMenu > button', '#hentMenu .menu-list'], menu: 'hentMenu', title: '📂 Hent ▾ – start her',
    html: `<p><b>＋ Ny stage</b>: gi stagen navn, velg rifle, pistol eller kombinert og start på en <b>banemal</b> – voll, trekasse og begrensninger kommer ferdig på plass. Ingen mal? Velg størrelse og banetype (rett, L eller hestesko) i stedet.</p>
      <p><b>📚 Banebibliotek</b>: stagene til klubben og dine private stager, banemalene og «Slettet» (kan gjenopprettes), med historikk.</p>
      <p><b>📄 Importer fil</b>: åpne en stage som er lagret som fil.</p>` },
  { parts: ['all', 'stage'], target: '#palette', mobileTarget: '.mob-bar [data-mob="pal"]', side: 'right', title: 'Objekter – klikk eller dra inn',
    html: `<p>Klikk et objekt, så legges det midt i skissen. Eller dra det rett dit det skal stå. Søk etter navn øverst.</p>
      <p>Mål som slippes på trekassen, settes i nærmeste blinkholder. En NS som slippes på en pappfigur, stiftes foran den.</p>` },
  { parts: ['all', 'stage'], target: palGroup('ao'), mobileTarget: '.mob-bar [data-mob="pal"]', side: 'right', scroll: true, title: 'Linjer: AO, skytelinje, sperrebånd …',
    html: `<p>Klikk en linjetype og klikk punktene i skissen. <b>Dobbeltklikk</b> eller <kbd>Enter</kbd> avslutter, <kbd>Backspace</kbd> angrer siste punkt, <kbd>Esc</kbd> avbryter.</p>
      <p>Sperrebånd får kjegler i hjørnene. Velg en linje for å dra i punktene. Et valgt punkt slettes med <kbd>Delete</kbd>.</p>` },
  { parts: ['all', 'stage'], target: '#views', inside: true, title: 'Skissen',
    html: `<p><b>Klikk</b> for å velge, <b>dra</b> for å flytte. Dra en ramme i tomt område for å velge flere, eller hold <kbd>Shift</kbd> og klikk.</p>
      <p><kbd>R</kbd> roterer 15° (<kbd>Shift</kbd>+<kbd>R</kbd> motsatt vei) · <kbd>M</kbd> speilvender · <kbd>L</kbd> låser · <kbd>Delete</kbd> sletter · <kbd>Ctrl</kbd>+<kbd>D</kbd> dupliserer · <kbd>Ctrl</kbd>+<kbd>C</kbd>/<kbd>V</kbd> kopierer · <kbd>Ctrl</kbd>+<kbd>Z</kbd> angrer · piltastene flytter litt.</p>
      <p>Objektene fester seg til hjørner, kanter og blinkholdere (snapping). Hold <kbd>Alt</kbd> for fri plassering. Rullehjulet zoomer, dra med høyre knapp eller rullehjulet for å flytte utsnittet.</p>` },
  { parts: ['all', 'stage'], target: '.toolbar', title: 'Verktøylinja',
    html: `<p><b>2D · Delt · 3D</b> bytter visning. <b>📏 Målebånd</b> (<kbd>D</kbd>) måler avstander. <b>🧲 Snapping</b> (<kbd>S</kbd>) slås av og på.</p>
      <p>Angre og gjør om, zoom og <b>Vis hele</b>. <b>👁 Visning ▾</b>: rutenett, hvilke navn som vises i skissen og størrelsen på symboler og tekst.</p>` },
  { parts: ['all', 'stage'], target: '.toolbar .seg[aria-label="Visning"]', title: '3D',
    html: `<p>Velg <b>3D</b> eller <b>Delt</b> for å se stagen i 3D. 2D og 3D er samme modell i meter – det du endrer det ene stedet, vises det andre.</p>
      <p>I 3D kan du gå rundt med <b>👁 Skytterens øye</b> (<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>), gjøre vegger og biler <b>🧱 gjennomsiktige</b> og lagre et <b>📷 bilde</b>.</p>` },
  { parts: ['all', 'brief'], target: '.editor > .side', mobileTarget: '.mob-bar [data-mob="side"]', tab: 'props', side: 'left', title: 'Egenskaper',
    html: `<p>Velg et objekt i skissen, så vises egenskapene her: navn og forklaring, våpen og treffkrav for målene, farge, høyde, størrelse, plassering og rotasjon. For bilene velger du modell (og hardtop på Amarok).</p>
      <p>Nederst: <b>🔒 Lås</b>, <b>⇋ Speilvend</b>, <b>⧉ Dupliser</b> og <b>🗑 Slett</b>. Velger du flere objekter, kan du justere, fordele og rotere dem samlet.</p>` },
  { parts: ['all', 'brief'], target: '.editor > .side', mobileTarget: '.mob-bar [data-mob="side"]', tab: 'stage', side: 'left', title: 'Stage / brief',
    html: `<p>Her fyller du ut det som står på briefen: navn, skyteanlegg og bane, skytebaneleder, øvelsestype og beskrivelsen etter 8.14 – sikkerhetsvinkler, operasjonsområde, start- og sluttsignal, startposisjon og utgangstilstand for våpenet. Til slutt gjennomføringen.</p>
      <p>Antall mål og minimum antall skudd fylles ut av seg selv. <b>Sett inn eksempelbrief</b> gir et utgangspunkt. Her stiller du også magasiner og banen, og legger stagen i et stevne du arrangerer.</p>` },
  { parts: ['all', 'brief'], target: '#sideWide', when: () => !mobile(), title: '⟷ Bredere panel',
    html: `<p>Gjør panelet bredt, så er briefen lettere å skrive. Du kan også dra i venstrekanten av panelet. Dobbeltklikk på kanten gir vanlig bredde igjen.</p>` },
  { parts: ['all', 'brief'], target: '.editor > .side', mobileTarget: '.mob-bar [data-mob="side"]', tab: 'checks', side: 'left', title: 'Kontroll',
    html: `<p>Kontroll sjekker stagen mot reglementet mens du tegner – sikkerhetsavstander, skuddantall, briefen og mer. Merket på fanen viser om noe må rettes.</p>
      <p>Klikk et funn for å se objektet. Advarsler du har vurdert som greie, kan du <b>ignorere</b> – og gjenopprette senere.</p>` },
  { parts: ['all', 'brief'], target: '.editor > .side', mobileTarget: '.mob-bar [data-mob="side"]', tab: 'targets', side: 'left', title: 'Mål',
    html: `<p>Alle målene i stagen med nummer, type og treffkrav. Klikk en rad for å velge målet i skissen.</p>` },
  { parts: ['all', 'brief'], target: ['#lagreMenu > button', '#lagreMenu .menu-list'], menu: 'lagreMenu', title: '💾 Lagre ▾',
    html: `<p>Første gang velger du om stagen skal ligge i <b>klubbiblioteket</b> eller i ditt <b>private</b> bibliotek. Etterpå lagres endringene automatisk noen sekunder etter at du slutter å endre. <kbd>Ctrl</kbd>+<kbd>S</kbd> lagrer med en gang.</p>
      <p><b>Lagre som ny stage</b> lager en kopi. <b>Lagre som banemal</b> tar vare på voller, trekasser og andre faste ting (superbruker og administrator). Jobber flere i samme stage, hentes de andres endringer inn av seg selv.</p>` },
  { parts: ['all', 'brief'], target: '#printBtn', title: '🖨 Skriv ut',
    html: `<p>A4-brief med skisse. Velg om du vil ha en egen side med stor 2D-skisse eller 3D-bilde, stående eller liggende, og skåringsskjema til slutt.</p>
      <p>Lagrede stager får en QR-kode som åpner stagen på mobilen. <kbd>Ctrl</kbd>+<kbd>P</kbd> gjør det samme.</p>` },
  { parts: ['all', 'match'], target: '#matchBtn', page: 'match', title: 'Stevne',
    html: `<p>Her ligger stevnene du har laget eller er medarrangør for. Et nytt stevne er privat til du deler det med medarrangører under <b>Oppsett</b>.</p>
      <p>Stagene i et stevne er skjult for resten av klubben til dagen etter stevnet. Da står det for eksempel <span class="hidden-tag">🔒 Skjult til 22.12.2026</span> ved stagen.</p>` },
  { parts: ['all', 'match'], target: ['#page-match .page-head .primary', '#page-match .empty-state .primary'], page: 'match', when: (ctx) => ctx.canRunMatches?.(), title: '＋ Nytt stevne',
    html: `<p>Gi stevnet navn og dato, og legg inn øvelsene – gjerne før de er tegnet.</p>
      <p><b>✏ Tegn i byggeren</b> åpner en ny stage med navn, type og banemal fra øvelsen, og kobler den til stevnet når du lagrer. Ferdige stager kan også hentes fra biblioteket.</p>` },
  { parts: ['all', 'match'], page: 'match', title: 'Skyttere, skåring og resultater',
    html: `<p>Inne i et stevne finner du fanene <b>Oppsett</b> (øvelser, tilgang og skytterlista – kan importeres fra Excel eller CSV), <b>Skåring</b> og <b>Resultater</b>.</p>
      <p>Tid føres inn fra timeren (<b>45,32</b> eller <b>1:23,45</b>), og tidstilleggene regnes ut etter reglementet. Skåringen virker uten nett – resultatene sendes når nettet er tilbake.</p>
      <p>Under <b>Oppsett → Tilgang</b> kan du velge <b>skårere</b>: medlemmer som bare fører skåring på stevnedagen. Under <b>Resultater</b> lager du en QR-kode, så skytterne kan følge lista på mobilen.</p>` },
  { parts: ['all'], target: '#helpBtn', page: 'editor', title: '? Hjelp',
    html: `<p>Her finner du omvisningen igjen – hele eller ett kapittel – sammen med hurtigtastene og en eksempelstage du kan prøve deg på.</p>
      <p>Virker noe ikke, eller savner du noe? Velg <b>Meld fra om feil</b> eller <b>Foreslå en forbedring</b> samme sted.</p>` },
  { parts: ['all'], target: '#userMenuBtn', anyPage: true, title: 'Kontoen din',
    html: `<p>Kallenavnet ditt (vises for de andre), passord hvis du vil logge inn uten kode, og <b>Logg ut</b>.</p><p>Lykke til med banebyggingen!</p>` },
];

let active = null;

// Pila mellom kortet og det som lyses opp: rotasjon og retningen den «nikker» mot målet.
const ARROW = { below: [0, 0, -1], above: [180, 0, 1], right: [-90, -1, 0], left: [90, 1, 0] };

/**
 * Starter omvisningen. part: 'all' | 'stage' | 'brief' | 'match'.
 * ctx: { openMenu(id), closeMenus(), setRightTab(t), showPage(p), page(), canRunMatches(), onEnd(done) }
 */
export function startTour(ctx, part = 'all') {
  active?.close();
  const steps = STEPS.filter((s) => s.parts.includes(part) && (!s.when || s.when(ctx)));
  const chapter = CHAPTERS.find(([k]) => k === part)?.[1] || '';
  let i = 0, token = 0;

  const blocker = h('div.tour-block');
  const spot = h('div.tour-spot');
  const arrow = h('div.tour-arrow', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 3 12h5.5v10.5h7V12H21z"/></svg>' });
  const card = h('div.tour-card', { role: 'dialog', 'aria-modal': 'true' });
  const root = h('div.tour', {}, blocker, spot, arrow, card);
  // Klikk i omvisningen skal ikke nå dokumentet (der lukkes menyene ved klikk utenfor) eller skissen.
  for (const ev of ['click', 'pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => e.stopPropagation());
  document.body.append(root);
  document.body.classList.add('touring');

  const onKey = (e) => {
    const k = e.key;
    const onBtn = card.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON';
    if (k === 'Tab' || ((k === 'Enter' || k === ' ') && onBtn)) { e.stopPropagation(); return; } // vanlig tastaturbruk i kortet
    if (k === 'Escape') close();
    else if (k === 'ArrowRight' || k === 'Enter') next();
    else if (k === 'ArrowLeft') back();
    e.preventDefault();
    e.stopPropagation(); // hurtigtastene i byggeren skal ikke slå inn mens omvisningen er åpen
  };
  const onResize = () => place();
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);

  const tour = {
    close: () => close(),
    next: () => next(),
    back: () => back(),
    get step() { return i; },
    get count() { return steps.length; },
    get title() { return steps[i]?.title; },
    /** Hvor kortet står: 'below' | 'above' | 'right' | 'left' | 'inside' | 'center', og om noe er lyst opp. */
    get placement() { return card.dataset.place; },
    get lit() { return !spot.hidden; },
  };
  active = tour;

  function close(done = false) {
    if (!root.isConnected) return;
    token++;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    root.remove();
    document.body.classList.remove('touring');
    for (const [el, top] of scrolls) el.scrollTop = top; // paletten står der den sto før omvisningen
    ctx.closeMenus?.();
    if (active === tour) active = null;
    ctx.onEnd?.(done);
  }
  // Rullefelt omvisningen ruller i (paletten), og hvor de sto før.
  const scrolls = new Map();
  function reveal(el) {
    for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) if (p.scrollHeight > p.clientHeight && !scrolls.has(p)) scrolls.set(p, p.scrollTop);
    el?.scrollIntoView({ block: 'nearest' });
  }
  function next() { if (i < steps.length - 1) go(i + 1); else close(true); }
  function back() { if (i > 0) go(i - 1); }

  function find(step) {
    if (!step.target) return null;
    const sel = mobile() && step.mobileTarget ? step.mobileTarget : step.target;
    const list = typeof sel === 'function' ? [sel()] : (Array.isArray(sel) ? sel : [sel]).map((q) => document.querySelector(q));
    const els = list.filter((el) => el && el.getClientRects().length && el.getBoundingClientRect().width > 0);
    return els.length ? els : null;
  }
  function rectOf(els) {
    if (!els) return null;
    const rs = els.map((el) => el.getBoundingClientRect());
    const W = innerWidth, H = innerHeight;
    const r = {
      left: Math.max(0, Math.min(...rs.map((q) => q.left))), top: Math.max(0, Math.min(...rs.map((q) => q.top))),
      right: Math.min(W, Math.max(...rs.map((q) => q.right))), bottom: Math.min(H, Math.max(...rs.map((q) => q.bottom))),
    };
    return r.right - r.left < 2 || r.bottom - r.top < 2 ? null : r;
  }

  async function go(n) {
    const my = ++token;
    i = n;
    const step = steps[i];
    // Det steget trenger: riktig side, åpen meny eller riktig fane.
    const page = step.page || (step.anyPage ? null : 'editor');
    ctx.closeMenus?.();
    if (page && ctx.page?.() !== page) await ctx.showPage?.(page);
    if (my !== token) return;
    if (step.menu) ctx.openMenu?.(step.menu);
    if (step.tab) ctx.setRightTab?.(step.tab);
    render(step);
    // Det som lastes inn (Stevne-siden) eller ligger langt nede i paletten: vent litt og prøv igjen.
    for (let t = 0; t < 15 && step.target && !find(step); t++) {
      await new Promise((r) => setTimeout(r, 120));
      if (my !== token) return;
    }
    if (step.scroll) reveal(find(step)?.[0]);
    place();
    card.querySelector('.tour-next')?.focus({ preventScroll: true });
  }

  function render(step) {
    const last = i === steps.length - 1;
    card.replaceChildren(
      h('div.tour-head', {}, h('span.tour-count', { text: `${i + 1} av ${steps.length}` }), part !== 'all' ? h('span.tour-chapter', { text: chapter }) : null),
      h('h3', { text: step.title }),
      h('div.tour-text', { html: step.html }),
      h('div.tour-actions', {},
        h('button.link.tour-skip', { type: 'button', text: i === 0 && part === 'all' ? 'Hopp over' : 'Avslutt', onclick: () => close() }),
        h('span.tour-gap'),
        i > 0 ? h('button.tour-back', { type: 'button', text: '← Tilbake', onclick: back }) : null,
        h('button.primary.tour-next', { type: 'button', text: last ? 'Ferdig' : i === 0 ? 'Start →' : 'Neste →', onclick: next })));
    card.setAttribute('aria-label', step.title);
    place();
  }

  function place() {
    if (!root.isConnected) return;
    const step = steps[i];
    const r = rectOf(find(step));
    const W = innerWidth, H = innerHeight, M = 10, GAP = 40, PAD = 6;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const clampX = (x) => Math.min(Math.max(x, M), Math.max(M, W - cw - M)), clampY = (y) => Math.min(Math.max(y, M), Math.max(M, H - ch - M));
    arrow.hidden = true;
    spot.hidden = !r;
    blocker.classList.toggle('dim', !r); // ingenting å lyse opp: hele skjermen dempes
    if (!r) {
      card.dataset.place = 'center';
      card.style.left = clampX((W - cw) / 2) + 'px';
      card.style.top = clampY((H - ch) / 2) + 'px';
      return;
    }
    Object.assign(spot.style, { left: r.left - PAD + 'px', top: r.top - PAD + 'px', width: r.right - r.left + 2 * PAD + 'px', height: r.bottom - r.top + 2 * PAD + 'px' });
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    const tries = {
      below: () => r.bottom + GAP + ch <= H - M && [clampX(cx - cw / 2), r.bottom + GAP],
      above: () => r.top - GAP - ch >= M && [clampX(cx - cw / 2), r.top - GAP - ch],
      right: () => r.right + GAP + cw <= W - M && [r.right + GAP, clampY(cy - ch / 2)],
      left: () => r.left - GAP - cw >= M && [r.left - GAP - cw, clampY(cy - ch / 2)],
    };
    const big = r.right - r.left > W * 0.5 && r.bottom - r.top > H * 0.45;
    const order = step.inside || big ? [] : [step.side, 'below', 'above', 'right', 'left'].filter((k, n, a) => k && a.indexOf(k) === n);
    for (const k of order) {
      const p = tries[k]();
      if (!p) continue;
      const [x, y] = p;
      card.dataset.place = k;
      card.style.left = x + 'px';
      card.style.top = y + 'px';
      // Pila står i mellomrommet og peker på det som lyses opp.
      const [deg, dx, dy] = ARROW[k];
      const ax = k === 'right' ? x - GAP / 2 : k === 'left' ? x + cw + GAP / 2 : Math.min(Math.max(cx, x + 24), x + cw - 24);
      const ay = k === 'below' ? y - GAP / 2 : k === 'above' ? y + ch + GAP / 2 : Math.min(Math.max(cy, y + 24), y + ch - 24);
      Object.assign(arrow.style, { left: ax + 'px', top: ay + 'px' });
      arrow.style.setProperty('--dx', dx); arrow.style.setProperty('--dy', dy);
      arrow.firstChild.style.transform = `rotate(${deg}deg)`;
      arrow.hidden = false;
      return;
    }
    // Stort område (skissen) eller ikke plass rundt: kortet står inne i området, øverst.
    card.dataset.place = 'inside';
    card.style.left = clampX(cx - cw / 2) + 'px';
    card.style.top = clampY(r.top + 18) + 'px';
  }

  go(0);
  return tour;
}

/** Omvisningen som er åpen (for testene), eller null. */
export const currentTour = () => active;
