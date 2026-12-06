// A slide display list (slide-layout.js, paint-slide.js) as a PowerPoint file (D104): one slide whose
// parts are PowerPoint's own objects, so they can be moved, resized and restyled there:
//   image → a picture holding the symbol's SVG (with a PNG beside it for versions that cannot show SVG)
//   text  → a text box
//   rect  → a rectangle;  line / path → a line or freeform
// No DOM: the PNGs are made by the caller (a canvas, in the browser) and passed in.
//
//   slidePptx(slide, { pngOf, title })  → Promise<Uint8Array>   (.pptx bytes)
import { writeZip } from '../files/xlsx.js';

const SLIDE_H_EMU = 6858000; // 7.5 inches: PowerPoint's slide height for 16:9 and 4:3
const EMU_PER_PT = 12700;
const encoder = new TextEncoder();
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const hex = (color) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(color ?? '').trim()) ?? /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(String(color ?? '').trim());
  if (!m) return '000000';
  return (m.length === 2 ? m[1] : `${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`).toUpperCase();
};
const NAMES = Object.freeze({ 'chart-unit': 'Unit', 'chart-name': 'Name', 'chart-line': 'Line', 'chart-plate': 'Plate', banner: 'Marking', title: 'Title' });

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = (list) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `${REL}/${type}`}" Target="${target}"/>`).join('')}</Relationships>`;

const THEME = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="COA Builder"><a:themeElements>`
  + '<a:clrScheme name="COA Builder"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>'
  + '<a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6>'
  + '<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>'
  + '<a:fontScheme name="COA Builder"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>'
  + '<a:fmtScheme name="COA Builder"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>'
  + '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>'
  + '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'
  + '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>'
  + '</a:themeElements></a:theme>';
const EMPTY_TREE = '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>';
const CLR_MAP = 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';

/**
 * @param {{ width: number, height: number, title?: string, items: object[] }} slide a display list
 * @param {{ pngOf: (svg: string, width: number, height: number) => Promise<Uint8Array|null>, title?: string }} options
 *   pngOf: the picture PowerPoint shows where it cannot show SVG (older versions); null leaves that symbol out
 * @returns {Promise<Uint8Array>}
 */
export async function slidePptx(slide, { pngOf, title = slide.title ?? 'Slide' }) {
  const emu = SLIDE_H_EMU / slide.height;
  const E = (px) => Math.round(px * emu);
  const cx = E(slide.width); const cy = SLIDE_H_EMU;
  const media = new Map(); // svg text → { n, png }
  for (const item of slide.items) {
    if (item.kind !== 'image' || media.has(item.svg)) continue;
    const png = await pngOf(item.svg, item.w, item.h);
    media.set(item.svg, png ? { n: media.size + 1, png } : null);
  }
  const pictures = [...media.entries()].filter(([, m]) => m);
  let id = 1;
  const nv = (item, fallback) => `<p:cNvPr id="${++id}" name="${esc(`${NAMES[item.role] ?? fallback} ${id}`)}"${item.kind === 'image' ? ' descr="Military symbol"' : ''}/>`;
  const xfrm = (x, y, w, h, flip = '') => `<a:xfrm${flip}><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${Math.max(0, E(w))}" cy="${Math.max(0, E(h))}"/></a:xfrm>`;
  const stroke = (color, width, dash) => `<a:ln w="${Math.max(3175, E(width))}" cap="rnd"><a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill>${dash ? '<a:prstDash val="dash"/>' : ''}<a:round/></a:ln>`;
  const shapes = [];
  for (const item of slide.items) {
    if (item.kind === 'rect') {
      shapes.push(`<p:sp><p:nvSpPr>${nv(item, 'Rectangle')}<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(item.x, item.y, item.w, item.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex(item.fill)}"/></a:solidFill>${item.stroke ? stroke(item.stroke, 1) : '<a:ln><a:noFill/></a:ln>'}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`);
    } else if (item.kind === 'line' || (item.kind === 'path' && item.points.length === 2 && !item.closed)) {
      const [a, b] = item.kind === 'line' ? [{ x: item.x1, y: item.y1 }, { x: item.x2, y: item.y2 }] : item.points;
      const flip = `${b.x < a.x ? ' flipH="1"' : ''}${b.y < a.y ? ' flipV="1"' : ''}`;
      shapes.push(`<p:cxnSp><p:nvCxnSpPr>${nv(item, 'Line')}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y), flip)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${stroke(item.color, item.width, item.dash)}</p:spPr></p:cxnSp>`);
    } else if (item.kind === 'path') {
      if (item.points.length < 2) continue;
      const xs = item.points.map((p) => p.x); const ys = item.points.map((p) => p.y);
      const x0 = Math.min(...xs); const y0 = Math.min(...ys);
      const w = Math.max(1, E(Math.max(...xs) - x0)); const h = Math.max(1, E(Math.max(...ys) - y0));
      const pt = (p) => `<a:pt x="${E(p.x - x0)}" y="${E(p.y - y0)}"/>`;
      const path = `<a:path w="${w}" h="${h}"${item.fill ? '' : ' fill="none"'}><a:moveTo>${pt(item.points[0])}</a:moveTo>${item.points.slice(1).map((p) => `<a:lnTo>${pt(p)}</a:lnTo>`).join('')}${item.closed ? '<a:close/>' : ''}</a:path>`;
      shapes.push(`<p:sp><p:nvSpPr>${nv(item, 'Freeform')}<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${E(x0)}" y="${E(y0)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${path}</a:pathLst></a:custGeom>${item.fill && /^#/.test(item.fill) ? `<a:solidFill><a:srgbClr val="${hex(item.fill)}"/></a:solidFill>` : '<a:noFill/>'}${stroke(item.color, item.width, item.dash)}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`);
    } else if (item.kind === 'text') {
      // A box wide enough for the text (or its given width), placed so the text sits where the slide has it.
      const w = item.maxWidth ?? Math.max(item.size, item.text.length * item.size * 0.62);
      const h = item.size * 1.5;
      const x = item.align === 'center' ? item.x - w / 2 : item.align === 'right' ? item.x - w : item.x;
      const algn = { center: 'ctr', right: 'r' }[item.align] ?? 'l';
      const sz = Math.max(100, Math.round(((item.size * emu) / EMU_PER_PT) * 100));
      shapes.push(`<p:sp><p:nvSpPr>${nv(item, 'Text')}<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(x, item.y - h / 2, w, h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>`
        + `<p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="${algn}"/><a:r><a:rPr lang="en-US" sz="${sz}"${item.weight >= 600 ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${hex(item.color)}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>${esc(item.text)}</a:t></a:r></a:p></p:txBody></p:sp>`);
    } else if (item.kind === 'image') {
      const m = media.get(item.svg);
      if (!m) continue;
      shapes.push(`<p:pic><p:nvPicPr>${nv(item, 'Picture')}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdP${m.n}"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="rIdS${m.n}"/></a:ext></a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(item.x, item.y, item.w, item.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
    } // clip-start / clip-end: PowerPoint objects are not clipped
  }
  const tree = `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join('')}</p:spTree></p:cSld>`;

  const text = (name, body) => ({ name, data: encoder.encode(body) });
  const P = 'application/vnd.openxmlformats-officedocument.presentationml';
  return writeZip([
    text('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="svg" ContentType="image/svg+xml"/>`
      + `<Override PartName="/ppt/presentation.xml" ContentType="${P}.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${P}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${P}.slideLayout+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="${P}.slide+xml"/>`
      + '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'),
    text('_rels/.rels', rels([['rId1', 'officeDocument', 'ppt/presentation.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml']])),
    text('docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title><dc:creator>COA Builder</dc:creator></cp:coreProperties>`),
    text('ppt/presentation.xml', `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`),
    text('ppt/_rels/presentation.xml.rels', rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'theme', 'theme/theme1.xml']])),
    text('ppt/theme/theme1.xml', THEME),
    text('ppt/slideMasters/slideMaster1.xml', `${XML}<p:sldMaster ${NS}>${EMPTY_TREE.replace('<p:cSld>', '<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>')}<p:clrMap ${CLR_MAP}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`),
    text('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']])),
    text('ppt/slideLayouts/slideLayout1.xml', `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">${EMPTY_TREE.slice('<p:cSld>'.length)}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`),
    text('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']])),
    text('ppt/slides/slide1.xml', `${XML}<p:sld ${NS}>${tree}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`),
    text('ppt/slides/_rels/slide1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ...pictures.flatMap(([, m]) => [[`rIdP${m.n}`, 'image', `../media/image${m.n}.png`], [`rIdS${m.n}`, 'image', `../media/image${m.n}.svg`]])])),
    ...pictures.flatMap(([svg, m]) => [{ name: `ppt/media/image${m.n}.png`, data: m.png }, text(`ppt/media/image${m.n}.svg`, svg)]),
  ]);
}
