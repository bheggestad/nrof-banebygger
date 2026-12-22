// Radene i resultatlista (stevnesiden, utskriften og resultatlista på mobil).
import { esc } from './dom.js';
import { fmtSec } from '../core/time.js';

export const FLAG_TEXT = { dnf: 'brutt', dqStage: 'DQ øvelse', dq: 'DQ' };

/** Totaltiden på én øvelse, med «brutt» eller «DQ øvelse» etter når det gjelder. */
export const cellHtml = (r, stageId) => [fmtSec(r.per[stageId]), r.flags[stageId] ? `<small class="flag">${FLAG_TEXT[r.flags[stageId]]}</small>` : ''].filter(Boolean).join(' ');

export const resultHeadHtml = (names) => `<tr><th>Pl.</th><th>Navn</th><th>Klasse</th>${names.map((n, i) => `<th title="${esc(n)}">Ø${i + 1}</th>`).join('')}<th>Total</th></tr>`;

/** list: fra results() i core/scoring.js (eller én klasse av den). Plasseringen gjelder lista som vises. */
export const resultRowsHtml = (list, stageIds) => list.map((r, i) => `<tr><td>${r.dq ? 'DQ' : r.complete ? i + 1 : '–'}</td><td>${esc(r.competitor.name)}</td><td>${esc(r.competitor.cls || '')}</td>${stageIds.map((id) => `<td>${cellHtml(r, id)}</td>`).join('')}<td>${r.dq ? '' : r.complete ? `<strong>${fmtSec(r.total)}</strong>` : r.done ? `<small class="flag">${r.done} av ${stageIds.length}</small>` : ''}</td></tr>`).join('');
