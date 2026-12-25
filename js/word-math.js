// Turns an equation typed in Word (OMML) into MathML, which browsers can show.
const NS = 'http://www.w3.org/1998/Math/MathML';
const kids = (el, name) => [...(el?.children || [])].filter((c) => !name || c.localName === name);
const kid = (el, name) => kids(el, name)[0] || null;
const val = (el, name) => { const c = kid(el, name); return c ? [...c.attributes].find((a) => a.localName === 'val')?.value ?? '' : null; };

function make(tag, ...children) {
  const el = document.createElementNS(NS, tag);
  el.append(...children);
  return el;
}
const set = (el, attrs) => { Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v)); return el; };
const isOff = (el, name) => { const v = val(el, name); return v === null || v === '0' || v === 'off' || v === 'false'; };
const row = (el) => make('mrow', ...kids(el).flatMap(read));
const part = (el, name) => row(kid(el, name));

// Numbers, names and signs of one run.
function run(r) {
  const pr = kid(r, 'rPr');
  const upright = ['p', 'b'].includes(val(pr, 'sty')) || !!kid(pr, 'nor');
  const bold = /b/.test(val(pr, 'sty') || '');
  const text = kids(r, 't').map((t) => t.textContent).join('');
  if (kid(pr, 'nor')) return [make('mtext', text.replace(/ /g, '\u00a0'))];
  return (text.match(/\d+(?:[.,]\d+)*|\p{L}\p{M}*|\s+|[^\s\d\p{L}]/gu) || []).map((t) => {
    if (/^\s/.test(t)) return set(make('mspace'), { width: '0.25em' });
    const el = make(/^\d/.test(t) ? 'mn' : /^\p{L}/u.test(t) ? 'mi' : 'mo', t === '-' ? '−' : t);
    if (el.localName === 'mi' && upright) el.setAttribute('mathvariant', 'normal');
    if (bold) el.setAttribute('style', 'font-weight:bold');
    return el;
  });
}

const READ = {
  r: run,
  f: (el) => { const f = make('mfrac', part(el, 'num'), part(el, 'den')); if (val(kid(el, 'fPr'), 'type') === 'noBar') f.setAttribute('linethickness', '0'); return [f]; },
  sSup: (el) => [make('msup', part(el, 'e'), part(el, 'sup'))],
  sSub: (el) => [make('msub', part(el, 'e'), part(el, 'sub'))],
  sSubSup: (el) => [make('msubsup', part(el, 'e'), part(el, 'sub'), part(el, 'sup'))],
  sPre: (el) => [make('mmultiscripts', part(el, 'e'), make('mprescripts'), part(el, 'sub'), part(el, 'sup'))],
  rad: (el) => [!isOff(kid(el, 'radPr'), 'degHide') || !kid(el, 'deg')?.children.length ? make('msqrt', part(el, 'e')) : make('mroot', part(el, 'e'), part(el, 'deg'))],
  d: (el) => {
    const pr = kid(el, 'dPr');
    const sign = (name, usual) => set(make('mo', val(pr, name) ?? usual), { stretchy: 'true', fence: 'true' });
    return [make('mrow', sign('begChr', '('), ...kids(el, 'e').flatMap((e, i) => (i ? [sign('sepChr', '|'), row(e)] : [row(e)])), sign('endChr', ')'))];
  },
  nary: (el) => {
    const pr = kid(el, 'naryPr');
    const sign = val(pr, 'chr') || '∫';
    const under = (val(pr, 'limLoc') || (sign === '∫' ? 'subSup' : 'undOvr')) === 'undOvr';
    return [make(under ? 'munderover' : 'msubsup', set(make('mo', sign), { largeop: 'true' }), part(el, 'sub'), part(el, 'sup')), part(el, 'e')];
  },
  func: (el) => [part(el, 'fName'), set(make('mspace'), { width: '0.17em' }), part(el, 'e')],
  limLow: (el) => [make('munder', part(el, 'e'), part(el, 'lim'))],
  limUpp: (el) => [make('mover', part(el, 'e'), part(el, 'lim'))],
  groupChr: (el) => { const pr = kid(el, 'groupChrPr'); const top = val(pr, 'pos') === 'top'; return [make(top ? 'mover' : 'munder', part(el, 'e'), set(make('mo', val(pr, 'chr') || '⏟'), { stretchy: 'true' }))]; },
  acc: (el) => [set(make('mover', part(el, 'e'), set(make('mo', { '\u20d7': '→', '\u0302': '^', '\u0305': '‾', '\u0303': '~', '\u0307': '˙' }[val(kid(el, 'accPr'), 'chr') || '\u0302'] || '^'), { stretchy: 'true' })), { accent: 'true' })],
  bar: (el) => [val(kid(el, 'barPr'), 'pos') === 'top' ? make('mover', part(el, 'e'), set(make('mo', '‾'), { stretchy: 'true' })) : make('munder', part(el, 'e'), set(make('mo', '_'), { stretchy: 'true' }))],
  m: (el) => [make('mtable', ...kids(el, 'mr').map((r) => make('mtr', ...kids(r, 'e').map((e) => make('mtd', row(e))))))],
  eqArr: (el) => [set(make('mtable', ...kids(el, 'e').map((e) => make('mtr', make('mtd', row(e))))), { columnalign: 'left', style: 'text-align:left' })],
  borderBox: (el) => [set(make('mrow', part(el, 'e')), { style: 'border:1px solid;padding:2px' })],
};
const SKIP = /Pr$/;
function read(el) {
  if (READ[el.localName]) return READ[el.localName](el);
  return SKIP.test(el.localName) ? [] : kids(el).flatMap(read);
}

export const toMathML = (oMath) => make('math', row(oMath));
