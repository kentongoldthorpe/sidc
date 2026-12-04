// SymbolRenderer adapter over milsymbol (Spatial Illusions). The library is injected:
// main.js passes the browser global `ms`; tests pass the vendored bundle loaded in Node.
// A code with the app's extension (custom modifiers, combined icons, text: D54) is checked as its
// standard code and drawn with its extras (custom-icons.js).
import { standardSidc, hasExtras } from '../../domain/sidc.js';
import { customIconDrawer } from './custom-icons.js';

/** milsymbol option names for our label and modifiers. */
const OPTION_NAMES = Object.freeze({
  label: 'uniqueDesignation',
  higherFormation: 'higherFormation',
  additionalInformation: 'additionalInformation',
  staffComments: 'staffComments',
  dtg: 'dtg',
  quantity: 'quantity',
  direction: 'direction',
  reinforcedReduced: 'reinforcedReduced',
});

/** The white behind a masked label. */
export const LABEL_MASK = '#ffffff';
/**
 * labelMask (D97, D100): a white edge round each letter of the label and modifiers, painted under the
 * letter, so the text reads over lines and other symbols without a box that could cover a neighbour.
 */
const maskLabels = (svg) => svg.replace(/<text\b[^>]*class="milsymbol-textfields"[^>]*>/g, (tag) => tag
  .replace(/\sstroke-width="[^"]*"/, '').replace(/\sstroke="[^"]*"/, '')
  .replace(/\s*>$/, ` stroke="${LABEL_MASK}" stroke-width="11" stroke-linejoin="round" paint-order="stroke">`));

/** Turns milsymbol's isValid(true) report into readable warnings. */
function warningsFrom(report) {
  const warnings = [];
  if (!report.affiliation || report.affiliation === 'undefined') warnings.push('Affiliation (standard identity) not recognised');
  if (report.dimension === '') warnings.push('Symbol set / battle dimension not recognised');
  if (report.icon === false) warnings.push('Symbol icon (entity) not recognised');
  if (report.mobility === false) warnings.push('Mobility indicator not recognised');
  if (report.drawInstructions === false) warnings.push('Symbol could not be drawn');
  return warnings;
}

const round = (n) => Math.round(n * 100) / 100;

/** @implements {import('../../application/ports/symbol-renderer.js').SymbolRenderer} */
export class MilsymbolRenderer {
  #ms;
  #custom;

  constructor(ms) {
    if (typeof ms?.Symbol !== 'function') throw new TypeError('MilsymbolRenderer: the milsymbol library (ms) is required');
    this.#ms = ms;
    this.#custom = customIconDrawer(ms);
  }

  render(sidc, { label = '', modifiers = {}, size = 40, labelMask = false } = {}) {
    const options = { size };
    for (const [key, value] of Object.entries({ label, ...modifiers })) {
      if (key in OPTION_NAMES && value !== '') options[OPTION_NAMES[key]] = value;
    }
    const code = String(sidc);
    const extended = hasExtras(code);
    const checked = new this.#ms.Symbol(extended ? standardSidc(code) : code, options);
    const warnings = [...warningsFrom(checked.isValid(true)), ...(extended ? this.#custom.warnings(code) : [])];
    // milsymbol accepts an unknown symbol set as "valid" but draws a dot; we do not.
    const valid = checked.isValid() === true && warnings.length === 0;
    const symbol = extended && valid ? new this.#ms.Symbol(this.#custom.drawable(code), options) : checked;
    const { width, height } = symbol.getSize();
    const anchor = symbol.getAnchor();
    return {
      svg: labelMask ? maskLabels(symbol.asSVG()) : symbol.asSVG(),
      valid,
      warnings: valid ? [] : (warnings.length ? warnings : ['Symbol not recognised']),
      anchor: { x: round(anchor.x), y: round(anchor.y) },
      width: round(width),
      height: round(height),
    };
  }
}
