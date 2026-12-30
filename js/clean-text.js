// Text pasted from other places: repaired so that it shows in the font of the app.
import { symbolChar } from './metafile.js';

// Old Vietnamese fonts keep their own codes. TCVN3 (.VnTime): one code for each letter.
const TCVN3 = Object.fromEntries(['µà', '¸á', '¶ả', '·ã', '¹ạ', '¨ă', '»ằ', '¾ắ', '¼ẳ', '½ẵ', 'Æặ', '©â', 'Çầ', 'Êấ', 'Èẩ', 'Éẫ', 'Ëậ', '®đ', 'Ìè', 'Ðé', 'Îẻ', 'Ïẽ', 'Ñẹ', 'ªê', 'Òề', 'Õế', 'Óể', 'Ôễ', 'Öệ',
  '×ì', 'Ýí', 'Øỉ', 'Üĩ', 'Þị', 'ßò', 'ãó', 'áỏ', 'âõ', 'äọ', '«ô', 'åồ', 'èố', 'æổ', 'çỗ', 'éộ', '¬ơ', 'êờ', 'íớ', 'ëở', 'ìỡ', 'îợ', 'ïù', 'óú', 'ñủ', 'òũ', 'ôụ', '\u00adư', 'õừ', 'øứ', 'öử', '÷ữ', 'ùự',
  'úỳ', 'ýý', 'ûỷ', 'üỹ', 'þỵ', '¡Ă', '¢Â', '§Đ', '£Ê', '¤Ô', '¥Ơ', '¦Ư'].map((p) => [p[0], p[1]]));
// VNI: a plain letter followed by the code of its marks.
const VNI_TONES = { ù: '\u0301', ø: '\u0300', û: '\u0309', õ: '\u0303', ï: '\u0323' };
const VNI_HAT = { â: '', á: '\u0301', à: '\u0300', å: '\u0309', ã: '\u0303', ä: '\u0323' };
const VNI_BREVE = { ê: '', é: '\u0301', è: '\u0300', ú: '\u0309', ü: '\u0303', ë: '\u0323' };
const VNI_ALONE = { ñ: 'đ', ô: 'ơ', ö: 'ư', æ: 'ỉ', ó: 'ĩ', ò: 'ị', î: 'ỵ' };

const isUnicode = (text) => /[ăđơưĂĐƠƯ\u1ea0-\u1ef9]/.test(text);
const count = (text, pattern) => (text.match(pattern) || []).length;
const eachLetter = (work) => (letters) => { const low = letters.toLowerCase(); const out = work(low); return letters === low || out === null ? out ?? letters : letters === letters.toUpperCase() ? out.toUpperCase() : out[0].toUpperCase() + out.slice(1); };

function fromVni(text) {
  return text.replace(/([aeoô])([âáàåãä])|(a)([êéèúüë])|([aeouyôö])([ùøûõï])|[ñôöæóòî]/gi, eachLetter((m) => {
    const [a, b] = m;
    if (!b) return VNI_ALONE[a];
    if (b in VNI_TONES) return ({ ô: 'ơ', ö: 'ư' }[a] || a) + VNI_TONES[b];
    if (a !== 'ô' && b in VNI_HAT) return `${a}\u0302${VNI_HAT[b]}`;
    return a === 'a' && b in VNI_BREVE ? `a\u0306${VNI_BREVE[b]}` : null;
  }));
}

// One line at a time: a note can mix lines from several places.
export function fromOldFonts(text) {
  if (!isUnicode(text)) {
    // Codes no Vietnamese or formula text has next to its letters; two of them are enough.
    if (count(text, /[a-zA-Z][¸µ¶·¹¨©ª«¬®»¾¼½]|[®§©¨ª«¬][a-zA-Zµ¸¶·¹×ÝØÜÞßãáâäåèæçéêíëìîï]/g) >= 2) return text.replace(/[\u00a1-\u00ff]/g, (c) => TCVN3[c] || c);
    if (count(text, /[aeouyôö][ùøûïåäëü]|ñ[aeiouyôö]|ö[aeiouùøûõï]/gi) >= 2 && /[øûïåäëüñö]/i.test(text)) return fromVni(text);
  }
  return text;
}

export function cleanText(value) {
  return String(value ?? '').normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map(fromOldFonts).join('\n')
    .replace(/[\uf020-\uf0ff]/g, (c) => symbolChar(c.charCodeAt(0)) || '•')                              // the Symbol font of Word
    .replace(/[\u{1d400}-\u{1d7ff}\ufb00-\ufb06\uff01-\uff5e]/gu, (c) => c.normalize('NFKC'))            // letters drawn as mathematical signs
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => `$${tex.trim()}$`).replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => `$$$$${tex.trim()}$$$$`)
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\ufffc\ufffd\u0000-\u0008\u000b-\u001f\ue000-\uefff\uf100-\uf8ff]/g, '')
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000\t]/g, ' ').normalize('NFC');
}

// Handles a paste event: the text goes into the field repaired. Pictures on the clipboard go to onPicture, when there is one.
export function pasteClean(e, onPicture = null) {
  const field = e.target;
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  const text = e.clipboardData?.getData('text/plain') || '';
  if (files.length && !text && onPicture) { e.preventDefault(); onPicture(files); return; }
  if (!text) return;
  e.preventDefault();
  field.setRangeText(cleanText(text), field.selectionStart, field.selectionEnd, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
export const cleanPaste = (field, onPicture) => field.addEventListener('paste', (e) => pasteClean(e, onPicture));
