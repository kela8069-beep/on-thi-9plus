// Reads a Word file (.docx). The text is laid out as a page of the same width, then drawn as pictures with the place of every line,
// so the rest of the app treats it like a PDF.
import { drawMetafile, symbolChar } from './metafile.js';
import { toMathML } from './word-math.js';

const PAGE_HEIGHT = 1080;     // CSS pixels
const MARGIN = 28;
const EMU = 9525;             // per CSS pixel
const XHTML = 'http://www.w3.org/1999/xhtml';
const CSS = `
  .sheet, .sheet * { box-sizing: border-box; margin: 0; padding: 0; }
  .sheet { background: transparent; color: #000; font: 16px/1.32 "Times New Roman", "Liberation Serif", Tinos, serif; letter-spacing: 0; text-align: left; white-space: pre-wrap; overflow-wrap: break-word; }
  .p { min-height: 8px; padding-bottom: 3px; }
  .tab { display: inline-block; width: 0; }
  .pic { display: inline-block; max-width: 100%; vertical-align: baseline; }
  .group { position: relative; display: inline-block; vertical-align: middle; }
  .group > * { position: absolute; }
  .lost { display: inline-block; border: 1px dashed #777; color: #777; font-size: 12px; padding: 2px 6px; }
  sup, sub { font-size: .66em; line-height: 0; }
  table { border-collapse: collapse; table-layout: fixed; margin: 4px 0; }
  td { padding: 2px 6px; vertical-align: top; overflow-wrap: break-word; }
  .lined > tbody > tr > td { border: 1px solid #000; }
  math { font-size: 1.05em; }`;

const kids = (el, name) => [...(el?.children || [])].filter((c) => !name || c.localName === name);
const kid = (el, name) => kids(el, name)[0] || null;
const deep = (el, name) => [...(el?.getElementsByTagNameNS('*', name) || [])];
const attr = (el, name) => (el ? [...el.attributes].find((a) => a.localName === name)?.value ?? null : null);
const val = (el, name) => attr(kid(el, name), 'val');
const twips = (v) => Number(v) / 15;

async function unzip(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('Not a zip file');
  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [name, extra, note] = [28, 30, 32].map((o) => view.getUint16(at + o, true));
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
    at += 46 + name + extra + note;
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const from = f.start + 30 + view.getUint16(f.start + 26, true) + view.getUint16(f.start + 28, true);
    const data = bytes.subarray(from, from + f.size);
    return f.method ? new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : data;
  };
}

const isOn = (el, name) => { const c = kid(el, name); return c ? !['0', 'false', 'none', 'off'].includes(attr(c, 'val')) : undefined; };
// The look of a run or a paragraph mark. Only what is written there, so styles can be laid over each other.
function lookOf(rPr) {
  const look = {};
  if (!rPr) return look;
  const set = (key, value) => { if (value !== undefined && value !== null) look[key] = value; };
  set('bold', isOn(rPr, 'b')); set('italic', isOn(rPr, 'i')); set('under', isOn(rPr, 'u')); set('strike', isOn(rPr, 'strike')); set('caps', isOn(rPr, 'caps')); set('hidden', isOn(rPr, 'vanish'));
  set('color', val(rPr, 'color')); set('size', val(rPr, 'sz')); set('shift', val(rPr, 'vertAlign')); set('mark', val(rPr, 'highlight')); set('raise', val(rPr, 'position'));
  set('shade', attr(kid(rPr, 'shd'), 'fill')); set('font', attr(kid(rPr, 'rFonts'), 'ascii'));
  return look;
}

const OPTION = /^\s*[a-d]\s*(?:[.)]|$)/i;
const textOf = (r) => kids(r, 't').map((t) => t.textContent).join('');
const isMarked = (look) => (look.mark && look.mark !== 'none') || look.under || (/^[0-9a-f]{6}$/i.test(look.color || '') && !/^0{6}$/.test(look.color));
// Whether the letters "A." to "D." are usually bold in this document. Most options are wrong, so most letters are unmarked.
function lettersAreBold(root) {
  const bold = deep(root, 'r').filter((r) => OPTION.test(textOf(r))).map((r) => !!lookOf(kid(r, 'rPr')).bold);
  return bold.filter(Boolean).length > bold.length / 2;
}

const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
export function countAs(n, format) {
  if (/letter/i.test(format)) { const c = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26)); return format.startsWith('upper') ? c.toUpperCase() : c; }
  if (/roman/i.test(format)) { let s = ''; let rest = n; ROMAN.forEach(([v, r]) => { while (rest >= v) { s += r; rest -= v; } }); return format.startsWith('upper') ? s.toUpperCase() : s; }
  return format === 'decimalZero' && n < 10 ? `0${n}` : String(n);
}
const WINGDINGS = { 0xe0: '→', 0xdf: '←', 0xe8: '➔', 0xf0: '⇨', 0xf3: '⇔', 0xfc: '✓', 0xfb: '✗', 0xd8: '➢', 0xa7: '▪', 0x6e: '■', 0x6f: '□', 0xa8: '□' };
const oddChar = (code, font) => (/wingdings/i.test(font || '') ? WINGDINGS[code & 0xff] || '•' : symbolChar(code) || '•');

class WordFile {
  constructor(read) { this.read = read; this.pictures = new Map(); this.counts = new Map(); this.floating = []; this.unread = 0; }

  async open() {
    const xml = async (name) => { const data = await this.read(name); return data && new DOMParser().parseFromString(new TextDecoder().decode(data), 'application/xml'); };
    const [doc, styles, numbering, rels] = await Promise.all(['word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels'].map(xml));
    this.body = doc && deep(doc, 'body')[0];
    if (!this.body) throw new Error('No text in the Word file');
    this.targets = new Map(deep(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
    this.styles = new Map(deep(styles, 'style').map((s) => [attr(s, 'styleId'), s]));
    this.plain = { size: '20', ...lookOf(kid(kid(deep(styles, 'docDefaults')[0], 'rPrDefault'), 'rPr')) };
    this.normal = [...this.styles].find(([, s]) => attr(s, 'type') === 'paragraph' && attr(s, 'default') === '1')?.[0];
    this.lists = new Map(deep(numbering, 'abstractNum').map((a) => [attr(a, 'abstractNumId'), a]));
    this.nums = new Map(kids(numbering?.documentElement, 'num').map((n) => [attr(n, 'numId'), n]));
    const page = deep(doc, 'sectPr').at(-1);
    const [size, edge] = [kid(page, 'pgSz'), kid(page, 'pgMar')];
    const text = size && edge ? twips(attr(size, 'w') - attr(edge, 'left') - attr(edge, 'right')) : 0;
    this.width = Math.round(Math.min(780, Math.max(480, text || 660)));
    return this;
  }

  // A style and everything it is based on, the most general first.
  chain(id) {
    const list = [];
    for (let s = this.styles.get(id); s && list.length < 12; s = this.styles.get(val(s, 'basedOn'))) list.unshift(s);
    return list;
  }

  async picture(id, width, height, crop) {
    const target = this.targets.get(id);
    const bytes = target && await this.read(target.startsWith('/') ? target.slice(1) : `word/${target}`.replace(/word\/\.\.\//, ''));
    if (!bytes) return null;
    if (/\.(wmf|emf)$/i.test(target)) return drawMetafile(bytes, width * 3, height * 3);
    try {
      const image = await createImageBitmap(new Blob([bytes]));
      const [l, t, r, b] = crop;
      const [w, h] = [image.width * (1 - l - r), image.height * (1 - t - b)];
      const scale = Math.min(1, (width * 2.5) / w);
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) });
      canvas.getContext('2d').drawImage(image, image.width * l, image.height * t, w, h, 0, 0, canvas.width, canvas.height);
      image.close();
      return canvas;
    } catch { return null; }
  }

  // An empty box of the right size. The picture itself is painted on the page later.
  async pictureBox(id, width, height, crop = [0, 0, 0, 0]) {
    if (!(width > 0 && height > 0)) return null;
    const canvas = await this.picture(id, width, height, crop);
    if (!canvas) { this.unread += 1; return Object.assign(this.make('span', 'lost'), { textContent: 'Hình trong file Word này app chưa đọc được' }); }
    const box = this.make('span', 'pic', `width:${width}px;aspect-ratio:${width}/${height}`);
    this.pictures.set(box, canvas);
    if (canvas.words && canvas.words.length <= 16) box.dataset.words = canvas.words;
    return box;
  }

  make(tag, name = '', style = '') {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (style) el.style.cssText = style;
    return el;
  }

  dress(el, look) {
    const s = el.style;
    if (look.bold) s.fontWeight = '700';
    if (look.italic) s.fontStyle = 'italic';
    if (look.under || look.strike) s.textDecoration = [look.under && 'underline', look.strike && 'line-through'].filter(Boolean).join(' ');
    if (look.caps) s.textTransform = 'uppercase';
    if (/^[0-9a-f]{6}$/i.test(look.color || '')) s.color = `#${look.color}`;
    if (look.mark && look.mark !== 'none') s.backgroundColor = look.mark.toLowerCase();
    else if (/^[0-9a-f]{6}$/i.test(look.shade || '') && !/^f{6}$/i.test(look.shade)) s.backgroundColor = `#${look.shade}`;
    s.fontSize = `${Number(look.size) / 1.5}px`;
    return el;
  }

  async drawing(el) {
    const size = deep(el, 'extent')[0];
    const [width, height] = [attr(size, 'cx') / EMU, attr(size, 'cy') / EMU];
    const data = deep(el, 'graphicData')[0];
    const top = kids(data)[0];
    if (!top) return null;
    if (top.localName === 'pic') return this.pic(top, width, height);
    if (top.localName !== 'wgp' && top.localName !== 'wsp') { this.unread += 1; return Object.assign(this.make('span', 'lost'), { textContent: 'Biểu đồ trong file Word này app chưa đọc được' }); }
    const group = this.make('span', 'group', `width:${width}px;height:${height}px`);
    if (top.localName === 'wsp') await this.shape(top, group, { x: 0, y: 0, w: width, h: height });
    else await this.shapes(top, group, { x: 0, y: 0, w: width, h: height });
    return group;
  }

  pic(el, width, height) {
    const crop = deep(el, 'srcRect')[0];
    return this.pictureBox(attr(deep(el, 'blip')[0], 'embed'), width, height, ['l', 't', 'r', 'b'].map((k) => Math.max(0, Number(attr(crop, k)) || 0) / 100000));
  }

  // Shapes drawn in Word. place: the box of the group on the page, in pixels.
  async shapes(group, host, place) {
    const frame = kid(kid(group, 'grpSpPr'), 'xfrm');
    const inner = (name, a, b) => [Number(attr(kid(frame, name), a)) || 0, Number(attr(kid(frame, name), b)) || 0];
    const [ox, oy] = inner('chOff', 'x', 'y');
    const [ew, eh] = inner('chExt', 'cx', 'cy');
    const [kx, ky] = [place.w / (ew || place.w * EMU), place.h / (eh || place.h * EMU)];
    for (const el of kids(group)) {
      const own = el.localName === 'graphicFrame' ? null : kid(kid(el, el.localName === 'grpSp' ? 'grpSpPr' : 'spPr'), 'xfrm');
      if (!own) continue;
      const box = { x: place.x + (attr(kid(own, 'off'), 'x') - ox) * kx, y: place.y + (attr(kid(own, 'off'), 'y') - oy) * ky, w: attr(kid(own, 'ext'), 'cx') * kx, h: attr(kid(own, 'ext'), 'cy') * ky };
      if (el.localName === 'grpSp') await this.shapes(el, host, box);
      else if (el.localName === 'wsp') await this.shape(el, host, box);
      else if (el.localName === 'pic') { const pic = await this.pic(el, box.w, box.h); if (pic) { pic.style.left = `${box.x}px`; pic.style.top = `${box.y}px`; pic.style.maxWidth = 'none'; host.append(pic); } }
    }
  }

  async shape(el, host, { x, y, w, h }) {
    const look = kid(el, 'spPr');
    const colorOf = (fill) => attr(deep(fill, 'srgbClr')[0], 'val');
    const line = kid(look, 'ln');
    const pen = kid(line, 'noFill') || (!line && !kid(el, 'style')) ? null : `#${colorOf(kid(line, 'solidFill')) || '000000'}`;
    const solid = kid(look, 'solidFill');
    const fill = solid && colorOf(solid) ? `#${colorOf(solid)}` : 'none';
    const kind = attr(kid(look, 'prstGeom'), 'prst');
    const thick = Math.max(1, (Number(attr(line, 'w')) || EMU) / EMU);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('style', `left:${x}px;top:${y}px;width:${Math.max(1, w)}px;height:${Math.max(1, h)}px;overflow:visible`);
    const add = (tag, attrs) => { const node = document.createElementNS(NS, tag); Object.entries({ fill, stroke: pen || 'none', 'stroke-width': thick, ...attrs }).forEach(([k, v]) => node.setAttribute(k, v)); svg.append(node); };
    const own = kid(look, 'xfrm');
    if (/line|connector/i.test(kind || '')) {
      const [fx, fy] = [attr(own, 'flipH') === '1', attr(own, 'flipV') === '1'];
      const from = [fx ? w : 0, fy ? h : 0];
      const to = [w - from[0], h - from[1]];
      add('path', { d: `M${from}L${to}`, fill: 'none' });
      const head = (tip, tail) => { const a = Math.atan2(tip[1] - tail[1], tip[0] - tail[0]); const wing = (d) => [tip[0] - 7 * Math.cos(a + d), tip[1] - 7 * Math.sin(a + d)]; add('path', { d: `M${tip}L${wing(0.4)}L${wing(-0.4)}Z`, fill: pen || '#000' }); };
      const has = (name) => !['none', null].includes(attr(kid(line, name), 'type'));
      if (has('tailEnd')) head(to, from);
      if (has('headEnd')) head(from, to);
    } else if (/ellipse|flowChartConnector/.test(kind || '')) add('ellipse', { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 });
    else if (kid(look, 'custGeom')) {
      deep(look, 'path').forEach((path) => {
        const [sx, sy] = [w / (Number(attr(path, 'w')) || w), h / (Number(attr(path, 'h')) || h)];
        const pts = (c) => kids(c, 'pt').map((q) => `${attr(q, 'x') * sx} ${attr(q, 'y') * sy}`).join(' ');
        add('path', { d: kids(path).map((c) => ({ moveTo: 'M', lnTo: 'L', cubicBezTo: 'C', quadBezTo: 'Q', close: 'Z' }[c.localName] || '') + pts(c)).filter((d) => d === 'Z' || d.length > 1).join('') });
      });
    } else if (/arrow$/i.test(kind || '') && !/curved|circular|bent|callout/i.test(kind)) {
      const flat = /^(right|left|leftRight)/.test(kind);
      const [a, b] = flat ? [w, h] : [h, w];
      const tip = Math.min(a / 2, b / 2);
      const shape = [[0, b / 4], [a - tip, b / 4], [a - tip, 0], [a, b / 2], [a - tip, b], [a - tip, b * 0.75], [0, b * 0.75]].map(([p, q]) => (flat ? [/^left/.test(kind) ? a - p : p, q] : [q, /^up/.test(kind) ? a - p : p]));
      add('path', { d: `M${shape.join('L')}Z` });
    } else if (pen || fill !== 'none') add('rect', { width: w, height: h });
    host.append(svg);
    const text = deep(el, 'txbxContent')[0];
    if (!text) return;
    const box = this.make('span', '', `left:${x}px;top:${y}px;width:${Math.max(12, w)}px;min-height:${h}px;padding:2px 4px;line-height:1.15`);
    await this.blocks(text, box);
    host.append(box);
  }

  async old(el) {
    const shape = deep(el, 'imagedata')[0]?.parentElement;
    if (!shape) {
      const text = deep(el, 'txbxContent')[0];
      if (!text) return null;
      const box = this.make('span', '', 'display:inline-block;border:1px solid #000;padding:2px 6px');
      await this.blocks(text, box);
      return box;
    }
    const size = (name) => { const m = new RegExp(`(?:^|;)\\s*${name}:([\\d.]+)(pt|in|cm|mm|px)?`).exec(shape.getAttribute('style') || ''); return m ? m[1] * ({ pt: 4 / 3, in: 96, cm: 37.8, mm: 3.78 }[m[2]] || 1) : 0; };
    return this.pictureBox(attr(kid(shape, 'imagedata'), 'id'), size('width'), size('height'));
  }

  async run(r, host, base) {
    const rPr = kid(r, 'rPr');
    const look = Object.assign({}, base, ...this.chain(val(rPr, 'rStyle')).map((s) => lookOf(kid(s, 'rPr'))), lookOf(rPr));
    if (look.hidden) return;
    const shift = { superscript: 'sup', subscript: 'sub' }[look.shift];
    const outer = this.dress(this.make('span'), look);
    // The right option is often bold as well as marked. The mark is taken off later, so the bold must not give it away:
    // a marked letter looks like the other letters, and the words after it like plain text.
    const isLetter = OPTION.test(textOf(r));
    const afterLetter = isLetter || kids(r.parentNode, 'r').some((o) => OPTION.test(textOf(o)) && o.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (afterLetter && isMarked(look)) {
      this.boldLetters ??= lettersAreBold(r.ownerDocument);
      outer.style.fontWeight = base.bold || (isLetter && this.boldLetters) ? '700' : '400';
    }
    const target = shift ? outer.appendChild(this.make(shift)) : outer;
    for (const el of kids(r)) {
      const name = el.localName;
      if (name === 't' || name === 'delText') {
        if (name === 't') target.append(el.textContent.replace(/[\uf020-\uf0ff]/g, (c) => oddChar(c.charCodeAt(0), look.font)));
      } else if (name === 'tab' || name === 'ptab') target.append(this.make('span', 'tab'));
      else if (name === 'br' || name === 'cr') { if (attr(el, 'type') !== 'page') target.append(this.make('br')); }
      else if (name === 'noBreakHyphen') target.append('-');
      else if (name === 'sym') target.append(oddChar(parseInt(attr(el, 'char'), 16), attr(el, 'font')));
      else if (['drawing', 'pict', 'object', 'AlternateContent'].includes(name)) {
        const from = name === 'AlternateContent' ? kids(kid(el, 'Choice'))[0] || kids(kid(el, 'Fallback'))[0] : el;
        if (!from) continue;
        const box = await (from.localName === 'drawing' ? this.drawing(from) : this.old(from));
        if (!box) continue;
        // A picture that floats on the page comes after the text of its paragraph.
        if (deep(from, 'anchor').length || /position:\s*absolute/.test(attr(kids(from).at(-1), 'style') || '')) { this.floating.push(box); continue; }
        if (name === 'object') box.style.verticalAlign = look.raise ? `${Number(look.raise) / 1.5}px` : 'baseline';
        target.append(box);
      }
    }
    if (outer.childNodes.length) host.append(outer);
  }

  async inline(el, host, base) {
    for (const c of kids(el)) {
      if (c.localName === 'r') await this.run(c, host, base);
      else if (c.localName === 'oMath') host.append(toMathML(c));
      else if (c.localName === 'oMathPara') kids(c, 'oMath').forEach((m) => { const row = this.make('span', '', 'display:block;text-align:center'); row.append(toMathML(m)); host.append(row); });
      else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'customXml', 'moveTo'].includes(c.localName)) await this.inline(c, host, base);
    }
  }

  // The number or letter Word puts in front of a list item.
  label(numId, level, look, host) {
    const num = this.nums.get(numId);
    const id = val(num, 'abstractNumId');
    const levels = kids(this.lists.get(id), 'lvl');
    const own = levels.find((l) => attr(l, 'ilvl') === String(level));
    if (!own) return null;
    const startOf = (i) => Number(val(kids(num, 'lvlOverride').find((o) => attr(o, 'ilvl') === String(i)), 'startOverride') ?? val(levels.find((l) => attr(l, 'ilvl') === String(i)), 'start') ?? 1);
    const restarts = kid(kid(num, 'lvlOverride'), 'startOverride') ? numId : id;     // a list that starts over counts on its own
    if (!this.counts.has(restarts)) this.counts.set(restarts, []);
    const count = this.counts.get(restarts);
    for (let i = 0; i < level; i++) count[i] ??= startOf(i);
    count[level] = count[level] === undefined ? startOf(level) : count[level] + 1;
    count.length = level + 1;
    const format = (i) => val(levels.find((l) => attr(l, 'ilvl') === String(i)), 'numFmt') || 'decimal';
    const text = format(level) === 'bullet' ? (val(own, 'lvlText') || '•').replace(/[\uf000-\uf0ff]/g, (c) => oddChar(c.charCodeAt(0), attr(deep(own, 'rFonts')[0], 'ascii'))).replace(/^o$/, '◦')
      : format(level) === 'none' ? '' : (val(own, 'lvlText') || '').replace(/%(\d)/g, (_, k) => countAs(count[k - 1] ?? 1, format(k - 1)));
    if (!text) return own;
    const span = this.dress(this.make('span'), { ...look, ...lookOf(kid(own, 'rPr')) });
    span.append(text);
    host.append(span, ' ');
    return own;
  }

  async paragraph(p, host) {
    const pPr = kid(p, 'pPr');
    const styles = this.chain(val(pPr, 'pStyle') || this.normal);
    const layers = [...styles.map((s) => kid(s, 'pPr')), pPr].filter(Boolean);
    const last = (name) => layers.map((l) => kid(l, name)).filter(Boolean).at(-1);
    const look = Object.assign({}, this.plain, ...styles.map((s) => lookOf(kid(s, 'rPr'))));
    const box = this.make('div', 'p');
    box.style.fontSize = `${Number(look.size) / 1.5}px`;
    const list = last('numPr');
    const numId = val(list, 'numId');
    const listLevel = numId && numId !== '0' ? this.label(numId, Number(val(list, 'ilvl') || 0), { ...look, ...lookOf(kid(pPr, 'rPr')) }, box) : null;
    const ind = [kid(kid(listLevel, 'pPr'), 'ind'), ...layers.map((l) => kid(l, 'ind'))].filter(Boolean);
    const indent = (...names) => names.map((n) => ind.map((i) => attr(i, n)).filter((v) => v !== null).at(-1)).find((v) => v !== undefined) || 0;
    const left = Math.max(0, twips(indent('left', 'start')));
    // Lists hang their number to the left of the text. Here the number is part of the text, so the line starts where the number does.
    const first = indent('hanging') ? -twips(indent('hanging')) : twips(indent('firstLine'));
    box.style.marginLeft = `${Math.min(this.width / 2, listLevel ? Math.max(0, left + first) : left)}px`;
    if (!listLevel && first) box.style.textIndent = `${Math.max(first, -left)}px`;
    const align = attr(last('jc'), 'val');
    if (['center', 'right', 'end'].includes(align)) box.style.textAlign = align === 'center' ? 'center' : 'right';
    box.stops = layers.flatMap((l) => kids(kid(l, 'tabs'), 'tab')).filter((t) => !['clear', 'bar'].includes(attr(t, 'val'))).map((t) => twips(attr(t, 'pos'))).sort((a, b) => a - b);
    const outside = this.floating;
    this.floating = [];
    await this.inline(p, box, look);
    host.append(box);
    if (this.floating.length) { const row = this.make('div', 'p', `text-indent:0;margin-left:${box.style.marginLeft}`); row.stops = []; row.append(...this.floating); host.append(row); }
    this.floating = outside;
  }

  async table(tbl, host) {
    const pr = kid(tbl, 'tblPr');
    const edges = kids(kid(pr, 'tblBorders'));
    const lined = edges.length ? edges.some((e) => !['none', 'nil'].includes(attr(e, 'val'))) : this.chain(val(pr, 'tblStyle')).some((s) => deep(s, 'tblBorders').length) || deep(tbl, 'tcBorders').some((b) => kids(b).some((e) => !['none', 'nil'].includes(attr(e, 'val'))));
    const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((c) => twips(attr(c, 'w')) || 40);
    const wide = cols.reduce((a, b) => a + b, 0);
    const table = this.make('table', lined ? 'lined' : '', `width:${Math.min(wide || this.width, this.width)}px;${attr(kid(pr, 'jc'), 'val') === 'center' ? 'margin-inline:auto' : ''}`);
    const group = table.appendChild(this.make('colgroup'));
    cols.forEach((w) => group.append(this.make('col', '', `width:${(w / wide) * 100}%`)));
    const body = table.appendChild(this.make('tbody'));
    const open = new Map();     // column -> the cell that goes on downwards
    for (const tr of kids(tbl, 'tr')) {
      const row = body.appendChild(this.make('tr'));
      let col = Number(val(kid(tr, 'trPr'), 'gridBefore')) || 0;
      if (col) { const gap = row.appendChild(this.make('td', '', 'border:0')); gap.colSpan = col; }
      for (const tc of kids(tr).flatMap((c) => (c.localName === 'sdt' ? kids(kid(c, 'sdtContent')) : c)).filter((c) => c.localName === 'tc')) {
        const tcPr = kid(tc, 'tcPr');
        const span = Number(val(tcPr, 'gridSpan')) || 1;
        const merge = kid(tcPr, 'vMerge');
        if (merge && attr(merge, 'val') !== 'restart' && open.has(col)) open.get(col).rowSpan += 1;
        else {
          const cell = row.appendChild(this.make('td'));
          cell.colSpan = span;
          if (val(tcPr, 'vAlign') === 'center') cell.style.verticalAlign = 'middle';
          const shade = attr(kid(tcPr, 'shd'), 'fill');
          if (/^[0-9a-f]{6}$/i.test(shade || '')) cell.style.backgroundColor = `#${shade}`;
          if (merge) open.set(col, cell); else open.delete(col);
          await this.blocks(tc, cell);
        }
        col += span;
      }
    }
    host.append(table);
  }

  async blocks(from, host) {
    for (const el of kids(from)) {
      if (el.localName === 'p') await this.paragraph(el, host);
      else if (el.localName === 'tbl') await this.table(el, host);
      else if (el.localName === 'sdt') await this.blocks(kid(el, 'sdtContent'), host);
      else if (el.localName === 'ins' || el.localName === 'customXml') await this.blocks(el, host);
    }
  }
}

// Each tab reaches to the next stop, so options A to D stand in columns as they do in Word.
function setTabs(sheet) {
  sheet.querySelectorAll('.tab').forEach((tab) => {
    const box = tab.closest('.p');
    const from = box.getBoundingClientRect().left - (parseFloat(box.style.marginLeft) || 0);
    const x = tab.getBoundingClientRect().left - from;
    const stop = box.stops.find((s) => s > x + 2) ?? (Math.floor(x / 48 + 0.05) + 1) * 48;
    if (stop <= sheet.clientWidth) tab.style.width = `${stop - x}px`;
  });
}

// The text of an element with a space where the page shows one, and the place of every sign in it. Fractions and powers are written "1/2" and "10^2".
// withFormulas: simple formulas that are pictures are read, too.
function textIn(block, withFormulas = false) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const places = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 1) {
      const parent = node.parentNode.localName;
      const sign = node.previousElementSibling && (parent === 'mfrac' ? '/' : parent === 'msup' ? '^' : '') || (node.localName === 'sup' && /\d$/.test(text) ? '^' : '');
      if (sign && places.at(-1)) { text += sign; places.push(places.at(-1)); }
      if (withFormulas && node.dataset?.words) { text += ` ${node.dataset.words}`; places.push(...Array(node.dataset.words.length + 1).fill(null)); }
      if (['tab', 'pic', 'p'].includes(node.className) || node.localName === 'br' || node.localName === 'td') { text += ' '; places.push(null); }
      continue;
    }
    for (let i = 0; i < node.data.length; i++) places.push({ node, i });
    text += node.data;
  }
  return { text, places };
}

// The words of one block as text items, the way a PDF gives them.
function wordsIn(block, origin, scale) {
  const { text, places } = textIn(block);
  const items = [];
  for (const m of text.matchAll(/\S+/g)) {
    const [a, b] = [places[m.index], places[m.index + m[0].length - 1]];
    const range = document.createRange();
    range.setStart(a.node, a.i);
    range.setEnd(b.node, b.i + 1);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length) continue;
    const first = rects[0];
    const right = Math.max(...rects.filter((r) => Math.abs(r.top - first.top) < first.height).map((r) => r.right));
    const size = parseFloat(getComputedStyle(a.node.parentElement).fontSize);
    const item = { str: m[0].normalize('NFC'), x: (first.left - origin.left) * scale, w: (right - first.left) * scale, h: size * scale, y: (first.top - origin.top + first.height * 0.8) * scale, top: first.top, bottom: first.bottom };
    const before = items.at(-1);
    // Small raised or lowered text belongs to the line it stands in.
    if (before && item.x > before.x && (first.top + first.bottom) / 2 > before.top && (first.top + first.bottom) / 2 < before.bottom) { item.y = before.y; item.top = before.top; item.bottom = before.bottom; }
    items.push(item);
  }
  return items;
}

// The simple formulas that are pictures, as items in the lines they stand in.
// words: what wordsIn gave for the same block.
function formulasIn(block, words, origin, scale) {
  return [...block.querySelectorAll('[data-words]')].map((box) => {
    const r = box.getBoundingClientRect();
    const x = (r.left - origin.left) * scale;
    const beside = words.filter((w) => w.top < r.bottom && w.bottom > r.top).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    return { str: box.dataset.words, x, w: r.width * scale, h: beside?.h ?? r.height * scale * 0.7, y: beside?.y ?? (r.top - origin.top + r.height * 0.75) * scale, top: r.top, bottom: r.bottom };
  });
}

// The rows of a table for table-rows.js. A cell that spans several rows is in each of them.
function rowsIn(table, origin, scale) {
  const open = [];
  return [...table.rows].flatMap((tr) => {
    const { top, bottom } = tr.getBoundingClientRect();
    const own = [...tr.cells].map((td) => ({ td, last: tr.rowIndex + td.rowSpan - 1 }));
    const all = [...open.filter((c) => c.last >= tr.rowIndex), ...own];
    open.push(...own.filter((c) => c.last > tr.rowIndex));
    if (all.some(({ td }) => td.querySelector('table'))) return [];
    const cells = all.map(({ td }) => {
      const r = td.getBoundingClientRect();
      const isPicture = !!td.querySelector('.pic:not([data-words]), .group, svg');
      return { x: (r.left - origin.left) * scale, w: r.width * scale, top: (r.top - origin.top) * scale, bottom: (r.bottom - origin.top) * scale, str: textIn(td, true).text.normalize('NFC').replace(/\s+/g, ' ').trim(), ...(isPicture && { isPicture }) };
    });
    return [{ top: (top - origin.top) * scale, bottom: (bottom - origin.top) * scale, cells: cells.sort((a, b) => a.x - b.x) }];
  });
}

async function paint(ctx, blocks, pictures, top, width, height, scale, sheetWidth) {
  for (const [box, canvas] of pictures) {
    if (!blocks.some((b) => b.contains(box))) continue;
    const r = box.getBoundingClientRect();
    if (canvas.width && r.width) ctx.drawImage(canvas, (r.left - top.left) * scale, (r.top - top.top) * scale, r.width * scale, r.height * scale);
  }
  const holder = document.createElementNS(XHTML, 'div');
  holder.setAttribute('class', 'sheet');
  holder.setAttribute('style', `width:${sheetWidth}px;padding:0 ${MARGIN}px`);
  blocks.forEach((b) => holder.append(b.cloneNode(true)));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width / scale} ${height / scale}"><foreignObject width="${width / scale}" height="${height / scale}"><div xmlns="${XHTML}"><style>${CSS}</style>${new XMLSerializer().serializeToString(holder)}</div></foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  ctx.drawImage(image, 0, 0);
}

// Returns { count, sizeOf(n), page(n), close() }: page(n) gives the lines of a page and draws it on demand. unread: pictures that could not be shown.
// isBare: the file holds only pictures, such as screenshots of questions. Then tops tells where they begin on the page.
export async function openWord(file, pageWidth) {
  const word = await new WordFile(await unzip(file)).open();
  const host = document.createElement('div');
  // Fixed, because the places are measured page by page and the user may scroll in between.
  host.style.cssText = 'position:fixed;left:-20000px;top:0;visibility:hidden';
  const root = host.attachShadow({ mode: 'open' });
  const sheetWidth = word.width + MARGIN * 2;
  const sheet = word.make('div', 'sheet', `width:${sheetWidth}px;padding:0 ${MARGIN}px`);
  root.append(Object.assign(document.createElement('style'), { textContent: CSS }), sheet);
  document.body.append(host);
  try {
    await word.blocks(word.body, sheet);
    setTabs(sheet);
    const scale = pageWidth / sheetWidth;
    const pages = [];
    let page = null;
    for (const block of sheet.children) {
      const r = block.getBoundingClientRect();
      if (!r.height) continue;
      if (!page || r.bottom - page.top > PAGE_HEIGHT) pages.push(page = { blocks: [], top: r.top, left: sheet.getBoundingClientRect().left, bottom: r.bottom });
      page.blocks.push(block);
      page.bottom = r.bottom;
    }
    const pad = 20;
    const sizeOf = (n) => ({ width: pageWidth, height: Math.round((pages[n - 1].bottom - pages[n - 1].top + pad * 2) * scale) });
    const isBare = word.pictures.size > 0 && sheet.textContent.replace(/[^\p{L}]/gu, '').length < 80 && !/c[âa]u\s*\d/i.test(sheet.textContent);
    return {
      count: pages.length,
      unread: word.unread,
      isBare,
      sizeOf,
      page(n) {
        const { blocks, top, left, bottom } = pages[n - 1];
        const origin = { left, top: top - pad };
        const words = blocks.map((b) => wordsIn(b, origin, scale));
        return {
          items: words.flat(),
          tops: () => [...word.pictures.keys()].filter((box) => blocks.some((b) => b.contains(box))).map((box) => box.getBoundingClientRect())
            .filter((r) => r.width > sheetWidth * 0.4 && r.height > 40).map((r) => Math.round((r.top - origin.top) * scale)).sort((a, b) => a - b),
          formulas: () => blocks.flatMap((b, i) => formulasIn(b, words[i], origin, scale)),
          rows: () => blocks.filter((b) => b.localName === 'table').flatMap((b) => rowsIn(b, origin, scale)),
          ...sizeOf(n),
          async draw(ctx) {
            ctx.save();
            const height = Math.round((bottom - top + pad) * scale);
            const shiftY = Math.round(pad * scale);
            ctx.translate(0, shiftY);
            await paint(ctx, blocks, word.pictures, { left, top }, pageWidth, height, scale, sheetWidth);
            ctx.restore();
          },
        };
      },
      close() { host.remove(); },
    };
  } catch (error) { host.remove(); throw error; }
}
