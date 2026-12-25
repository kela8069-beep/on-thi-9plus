// Sends one exam to a friend as a file. Scores, mistakes and the user's own difficulty choices stay here.
import { download } from './html.js';
import { checkPack } from './pack.js';

const isPhone = () => matchMedia('(pointer: coarse)').matches;

export function fileNameOf(title) {
  const plain = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `de-${plain.replace(/^de-/, '').slice(0, 50) || 'on-thi'}`;
}

// Gives 'shared', 'saved' or 'cancelled'. Phones only pass on common file types, so there the file ends in .txt.
export async function sharePack(pack) {
  const text = JSON.stringify(checkPack(pack).pack);
  const name = fileNameOf(pack.title);
  if (isPhone() && navigator.canShare) {
    const files = [new File([text], `${name}.txt`, { type: 'text/plain' })];
    const data = { files, title: pack.title, text: `Đề "${pack.title}" của app Ôn thi 9+. Lưu tệp này, mở ${new URL('./', location.href.split('#')[0])} rồi bấm Luyện đề, Nhập đề, "Tôi có tệp đề của app".` };
    if (navigator.canShare(data)) {
      try { await navigator.share(data); return 'shared'; } catch (error) {
        if (error.name === 'AbortError') return 'cancelled';
        console.warn('Sharing failed, saving the file instead:', error.message);
      }
    }
  }
  download(new Blob([text], { type: 'application/json' }), `${name}.json`);
  return 'saved';
}
