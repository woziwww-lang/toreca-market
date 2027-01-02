'use client';

import type { CardSummary } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { printedNo } from '@/lib/format.ts';
import { shortName } from '@/lib/platforms.ts';

// 这次打开网站后已经显示过的图。再次出现时（列表→大卡、换版本）直接显示，不再淡入
const shown = new Set<string>();

// 卡面：官网的图，浏览器直接去取，不经过我们的服务器（所以不用 next/image，它会转存一份）。
// 下面一直垫着一张素色空卡，写着卡号和名字：图没到、官网没有、加载失败时都看得到是哪张。
// 对读屏隐藏，因为同样的信息都写在卡的下面。
export function CardFace({ card, size = 'tile', eager = false }: { card: CardSummary; size?: 'thumb' | 'tile' | 'large'; eager?: boolean }) {
  const t = useTranslations('card');
  const [failed, setFailed] = useState(false);
  const seen = card.image !== null && shown.has(card.image.url);
  const name = card.characters[0] ? shortName(card.characters[0]) : card.nameJa;
  return (
    <div className="face" aria-hidden>
      <div className="absolute inset-0 flex flex-col justify-between p-[8%] text-quiet">
        {size !== 'thumb' && <span className="num text-[17px] leading-none font-bold">{printedNo(card.cardNo)}</span>}
        {size === 'large' && (failed || !card.image) && <span className="text-[13px]">{t(failed ? 'imageFailed' : 'noImage')}</span>}
        <span lang="ja" className={`line-clamp-3 leading-tight font-bold text-ink ${size === 'thumb' ? 'text-[13px]' : ''}`}>
          {name}
        </span>
      </div>
      {card.image && !failed && (
        <img
          src={card.image.url}
          alt=""
          width={372}
          height={520}
          loading={eager || seen ? 'eager' : 'lazy'}
          decoding={size === 'large' || seen ? 'sync' : 'async'}
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 size-full object-cover"
          data-loaded={seen || undefined}
          onLoad={(e) => {
            shown.add(e.currentTarget.src);
            e.currentTarget.dataset['loaded'] = 'true';
          }}
          onError={() => setFailed(true)}
        />
      )}
      {card.image?.borrowedFrom && !failed && size !== 'thumb' && (
        <span className="note absolute inset-x-0 bottom-0 bg-ink py-0.5 text-center text-[13px] text-on-ink">{t('borrowed', { no: card.image.borrowedFrom })}</span>
      )}
    </div>
  );
}
