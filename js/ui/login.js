// Innlogging: engangskode/lenke på e-post, valgfritt eget passord. Kun inviterte adresser slipper inn.
import { h, toast, modal } from './dom.js';
import { CONFIG } from '../config.js';
import { branchSelect, DEFAULT_BRANCH } from '../core/branches.js';
import { ROLES } from '../data/perms.js';

export function renderLogin(host, api) {
  host.replaceChildren();
  const box = h('div.login-card');
  host.append(box);
  let email = localStorage.getItem('nrof-last-email') || '';

  const emailStep = (msg) => {
    const i = h('input', { type: 'email', autocomplete: 'email', required: true, placeholder: 'navn@eksempel.no', value: email });
    const send = h('button.primary', { type: 'submit', text: 'Send innloggingskode' });
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault();
      email = i.value.trim().toLowerCase();
      if (!email) return;
      send.disabled = true; send.textContent = 'Sender …';
      try { await api.sendCode(email); localStorage.setItem('nrof-last-email', email); codeStep(); }
      catch (err) { toast(err.message, 'err', 7000); send.disabled = false; send.textContent = 'Send innloggingskode'; }
    } }, h('label', { text: 'E-postadresse', for: 'loginEmail' }), Object.assign(i, { id: 'loginEmail' }), send);
    box.replaceChildren(
      h('h1', { text: CONFIG.appName }), h('p.muted', { text: (CONFIG.clubName ? CONFIG.clubName + ' · ' : '') + 'Stagebygger for NROF nivå 3' }),
      msg ? h('p.notice', { text: msg }) : '',
      form,
      h('p.muted.small', { text: 'Du får en e-post med en 6-sifret kode og en innloggingslenke. Bruk den som passer. Ingen passord å huske – men du kan lage et i «Min konto» etterpå.' }),
      h('button.link', { type: 'button', text: 'Logg inn med passord i stedet', onclick: passwordStep }));
    i.focus();
  };

  const codeStep = () => {
    const i = h('input#loginCode', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{6,10}', maxlength: '10', placeholder: '123456', required: true });
    const go = h('button.primary', { type: 'submit', text: 'Logg inn' });
    box.replaceChildren(
      h('h1', { text: 'Sjekk e-posten' }),
      h('p', { text: `Vi har sendt en kode til ${email}. Skriv den inn her, eller klikk lenken i e-posten (på denne enheten).` }),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        go.disabled = true;
        try { await api.verifyCode(email, i.value.replace(/\s/g, '')); }
        catch (err) { toast(err.message, 'err', 6000); go.disabled = false; }
      } }, h('label', { for: 'loginCode', text: 'Kode fra e-posten' }), i, go),
      h('p.muted.small', { text: 'Ikke fått noe? Sjekk søppelpost. Koden varer i en time. Får du «ikke invitert», må en administrator invitere adressen.' }),
      h('button.link', { type: 'button', text: '← Bruk en annen adresse / send ny kode', onclick: () => emailStep() }));
    i.focus();
  };

  const passwordStep = () => {
    const e1 = h('input#pwEmail', { type: 'email', autocomplete: 'username', value: email, required: true });
    const p1 = h('input#pwPass', { type: 'password', autocomplete: 'current-password', required: true });
    box.replaceChildren(
      h('h1', { text: 'Logg inn med passord' }),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        email = e1.value.trim().toLowerCase();
        try { await api.passwordLogin(email, p1.value); localStorage.setItem('nrof-last-email', email); } catch (err) { toast(err.message, 'err', 6000); }
      } }, h('label', { for: 'pwEmail', text: 'E-post' }), e1, h('label', { for: 'pwPass', text: 'Passord' }), p1, h('button.primary', { type: 'submit', text: 'Logg inn' })),
      h('button.link', { type: 'button', text: 'Glemt passord? Send meg en lenke for å lage nytt', onclick: async () => {
        email = e1.value.trim().toLowerCase();
        if (!email) return toast('Skriv inn e-postadressen først.', 'warn');
        try { await api.resetPassword(email); toast('Sjekk e-posten for en lenke til å lage nytt passord.'); } catch (err) { toast(err.message, 'err', 6000); }
      } }),
      h('button.link', { type: 'button', text: '← Logg inn med kode i stedet', onclick: () => emailStep() }));
  };

  emailStep();
}

/** Brukeren er logget inn, men ikke aktivert (ikke invitert eller sperret). */
export function renderInactive(host, api) {
  host.replaceChildren(h('div.login-card', {},
    h('h1', { text: 'Ingen tilgang ennå' }),
    h('p', { text: `Du er logget inn som ${api.user?.email}, men kontoen er ikke aktivert. Be en administrator i klubben om å gi deg tilgang.` }),
    h('button', { type: 'button', text: 'Logg ut', onclick: () => api.signOut().then(() => location.reload()) })));
}

/** Første innlogging: velg lokalavdeling (Bergen forhåndsvalgt). Etterpå kan bare administrator endre den. */
export function renderBranchPick(host, api, done) {
  const sel = branchSelect(h, DEFAULT_BRANCH, { id: 'branchPick' });
  const go = h('button.primary', { type: 'submit', text: 'Fortsett' });
  host.replaceChildren(h('div.login-card', {},
    h('h1', { text: 'Velg lokalavdeling' }),
    h('p', { text: 'Hvilken NROF-lokalavdeling hører du til? Du velger dette bare én gang. Senere er det administrator som kan endre det.' }),
    h('form', { onsubmit: async (e) => {
      e.preventDefault();
      go.disabled = true;
      try { await api.updateMyBranch(sel.value); toast(`Lokalavdeling: ${sel.value}.`); done(); }
      catch (err) { toast(err.message, 'err', 6000); go.disabled = false; }
    } }, h('label', { for: 'branchPick', text: 'Lokalavdeling' }), sel, go),
    h('button.link', { type: 'button', text: 'Logg ut', onclick: () => api.signOut().then(() => location.reload()) })));
  sel.focus();
}

/** «Min konto»: navn, valgfritt passord, utlogging. */
export function openAccount(api, { forceNewPassword = false } = {}) {
  const u = api.user;
  const name = h('input#accName', { type: 'text', maxlength: '80', value: u.full_name || '' });
  const p1 = h('input#accPw1', { type: 'password', autocomplete: 'new-password', minlength: '8' });
  const p2 = h('input#accPw2', { type: 'password', autocomplete: 'new-password', minlength: '8' });
  const body = h('div.pad', {},
    forceNewPassword ? h('p.notice', { text: 'Lag et nytt passord for kontoen din.' }) : null,
    h('p', {}, h('strong', { text: u.email }), ' · ', ROLES[u.role]?.name || u.role, u.branch ? ' · NROF ' + u.branch : ''),
    h('div.field', {}, h('label', { for: 'accName', text: 'Kallenavn (vises i biblioteket og når noen velger medarrangører)' }), name),
    h('div.actions', {}, h('button', { type: 'button', text: 'Lagre kallenavn', onclick: async () => { try { await api.updateMyName(name.value.trim().slice(0, 80)); toast('Kallenavnet er lagret.'); } catch (e) { toast(e.message, 'err'); } } })),
    api.mode === 'supabase' ? h('fieldset.box', {}, h('legend', { text: 'Passord (valgfritt)' }),
      h('p.muted.small', { text: 'Med passord kan du logge inn uten å vente på e-post. Minst 8 tegn. Du kan alltid logge inn med kode i stedet.' }),
      h('div.field', {}, h('label', { for: 'accPw1', text: 'Nytt passord' }), p1),
      h('div.field', {}, h('label', { for: 'accPw2', text: 'Gjenta passord' }), p2),
      h('button', { type: 'button', text: 'Lagre passord', onclick: async () => {
        if (p1.value.length < 8) return toast('Passordet må ha minst 8 tegn.', 'warn');
        if (p1.value !== p2.value) return toast('Passordene er ikke like.', 'warn');
        try { await api.setPassword(p1.value); p1.value = p2.value = ''; toast('Passordet er lagret.'); } catch (e) { toast(e.message, 'err'); }
      } })) : h('p.muted', { text: 'Lokal modus: ingen innlogging. Koble til Supabase for delt bibliotek og brukere (se README).' }),
    api.mode === 'supabase' ? h('div.actions', {}, h('button.danger', { type: 'button', text: 'Logg ut', onclick: () => api.signOut().then(() => location.reload()) })) : null);
  modal('Min konto', body);
}
