// What a workbook's edited sheets change, as a table to check before it is applied (D51): shown when a
// workbook is opened, and when sheets edited in the app are applied (D103).
import { el } from './dom.js';

const KIND = Object.freeze({ unit: 'Unit', line: 'Line', coa: 'COA' });
const ACTION = Object.freeze({ add: 'Add', change: 'Change', remove: 'Remove' });

/** How many things the preview (previewPlan) changes: none means the sheets are as the app wrote them. */
export const editCount = (p) => p.coas.length + p.forecasts.length + p.orbats.length + (p.types?.length ?? 0) + (p.systems?.length ?? 0) + (p.criteria?.length ?? 0) + (p.config?.length ?? 0) + (p.threatModels?.length ?? 0) + (p.sittemps?.length ?? 0) + (p.threatCoas?.length ?? 0) + (p.events ? 1 : 0) + (p.gaps ? 1 : 0) + (p.ao ? 1 : 0);

/** The table's head and body for a preview. */
export function changeRows(p) {
  return [
      el('thead', {}, el('tr', {}, ...['', 'Item', 'Change'].map((t) => el('th', { attrs: { scope: 'col' }, text: t })))),
      el('tbody', {},
        ...p.coas.flatMap((c) => [
          el('tr', { class: 'change-group' }, el('td', { attrs: { colspan: 3 }, text: c.isNew ? `New ${c.isLayer ? 'layer' : 'COA'} ${c.name}` : c.name })),
          ...c.changes.map((x) => el('tr', { class: `change-${x.action}`, dataset: { change: x.action } },
            el('td', { class: 'change-action', text: ACTION[x.action] }), el('td', { text: x.kind === 'coa' ? `${x.name} (heading)` : `${x.what ?? KIND[x.kind]} ${x.name || '(no name)'}` }), el('td', { text: x.detail }))),
        ]),
        ...(p.config ?? []).map((t) => el('tr', { class: 'change-change', dataset: { change: 'config' } },
          el('td', { class: 'change-action', text: ACTION[t.action] }), el('td', { text: t.name }), el('td', { text: t.detail }))),
        ...(p.systems ?? []).map((t) => el('tr', { class: `change-${t.action}`, dataset: { change: 'system' } },
          el('td', { class: 'change-action', text: ACTION[t.action] }), el('td', { text: `System ${t.name}` }), el('td', { text: t.detail }))),
        ...(p.criteria ?? []).map((t) => el('tr', { class: `change-${t.action}`, dataset: { change: 'criteria' } },
          el('td', { class: 'change-action', text: ACTION[t.action] }), el('td', { text: `Critical values ${t.name}` }), el('td', { text: t.detail }))),
        ...(p.types ?? []).map((t) => el('tr', { class: `change-${t.action}`, dataset: { change: 'type' } },
          el('td', { class: 'change-action', text: ACTION[t.action] }), el('td', { text: `Unit type ${t.name}` }), el('td', { text: t.detail }))),
        ...p.orbats.map((o) => el('tr', { class: 'change-change', dataset: { change: 'orbat' } },
          el('td', { class: 'change-action', text: o.isNew ? 'Add' : 'Change' }), el('td', { text: `Order of battle ${o.name}` }),
          el('td', { text: [o.added.length ? `${o.added.length} added (${o.added.slice(0, 4).join(', ')}${o.added.length > 4 ? ', …' : ''})` : '', o.changed.length ? `${o.changed.length} changed` : '', o.removed.length ? `${o.removed.length} removed (${o.removed.slice(0, 4).join(', ')})` : ''].filter(Boolean).join('; ') || 'no unit changes' }))),
        ...(p.threatModels ?? []).map((m) => el('tr', { class: 'change-change', dataset: { change: 'threat-model' } },
          el('td', { class: 'change-action', text: m.isNew ? 'Add' : 'Change' }), el('td', { text: `Threat model ${m.name}` }),
          el('td', { text: [m.renamed ? 'name or description' : '', m.zones ? 'zones and lanes' : '', ...[['added', m.added], ['moved', m.moved], ['changed', m.changed], ['removed', m.removed]].filter(([, l]) => l.length).map(([w, l]) => `${l.length} ${w} (${l.slice(0, 4).join(', ')}${l.length > 4 ? ', …' : ''})`)].filter(Boolean).join('; ') }))),
        ...(p.threatCoas ?? []).map((x) => el('tr', { class: `change-${x.action}`, dataset: { change: 'threat-coa' } },
          el('td', { class: 'change-action', text: ACTION[x.action] }), el('td', { text: `Threat COA ${x.name}` }), el('td', { text: x.detail }))),
        ...(p.sittemps ?? []).map((x) => el('tr', { class: `change-${x.action}`, dataset: { change: 'sittemp' } },
          el('td', { class: 'change-action', text: x.action === 'add' ? 'Place' : 'Change' }), el('td', { text: `Situation template ${x.name}` }), el('td', { text: x.detail }))),
        ...(p.events ? [el('tr', { class: 'change-change', dataset: { change: 'events' } },
          el('td', { class: 'change-action', text: 'Change' }), el('td', { text: 'Event matrix' }),
          el('td', { text: [['added', p.events.added], ['changed', p.events.changed], ['removed', p.events.removed]].filter(([, n]) => n).map(([w, n]) => `${n} ${w}`).join(', ') || `${p.events.rows} rows` }))] : []),
        ...(p.gaps ? [el('tr', { class: 'change-change', dataset: { change: 'gaps' } },
          el('td', { class: 'change-action', text: 'Change' }), el('td', { text: 'Gaps' }),
          el('td', { text: [['added', p.gaps.added], ['changed', p.gaps.changed], ['removed', p.gaps.removed]].filter(([, n]) => n).map(([w, n]) => `${n} ${w}`).join(', ') || `${p.gaps.rows} rows` }))] : []),
        ...p.forecasts.map((f) => el('tr', { class: 'change-change', dataset: { change: 'weather' } },
          el('td', { class: 'change-action', text: f.isNew ? 'Add' : 'Replace' }), el('td', { text: `Forecast ${f.name}` }),
          el('td', { text: [f.periods !== null ? `${f.periods} periods` : '', f.light !== null ? `${f.light} days of light data` : ''].filter(Boolean).join(', ') }))),
        ...(p.ao ? [el('tr', { class: `change-${p.ao.action === 'clear' ? 'remove' : 'change'}`, dataset: { change: 'ao' } },
          el('td', { class: 'change-action', text: { set: 'Set', change: 'Change', clear: 'Clear' }[p.ao.action] }), el('td', { text: `Area of operations${p.ao.name ? ` ${p.ao.name}` : ''}` }),
          el('td', { text: p.ao.action === 'clear' ? 'no rows: none' : `${p.ao.corners} corners, the first at ${p.ao.first}` }))] : []))];
}
