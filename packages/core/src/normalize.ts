// 标题标准化：全角转半角（NFKC），统一卡号里的各种横线，压缩空白。
// 注意：片假名长音「ー」只在英数字之间才视为横线，避免破坏日文单词。

const DASH_LIKE = /[\u2010-\u2015\u2212\u30FC\uFF70]/g;

export function normalizeTitle(input: string): string {
  const nfkc = input.normalize('NFKC');
  let out = '';
  for (let i = 0; i < nfkc.length; i++) {
    const ch = nfkc[i] ?? '';
    DASH_LIKE.lastIndex = 0;
    if (DASH_LIKE.test(ch) && isAsciiAlnum(nfkc[i - 1]) && isAsciiAlnum(nfkc[i + 1])) {
      out += '-';
    } else {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function isAsciiAlnum(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}
