'use client';

import type { CardSummary, SkuSummary } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useBrowseParams, useCovered } from '@/lib/client/browse.ts';
import { rememberCard } from '@/lib/client/cards.ts';
import { nextIndex } from '@/lib/client/grid-keys.ts';
import { useWide } from '@/lib/client/wide.ts';
import { plainClick } from '@/lib/click.ts';
import { CardLoader } from './card-view.tsx';
import { CardTile, GRID } from './card-tile.tsx';

export interface Entry {
  id: string;
  card: CardSummary;
  grade?: { key: string; label: string } | undefined;
  sku?: SkuSummary;
  price?: ReactNode;
}

type Props = {
  heading: ReactNode;
  entries: Entry[] | undefined;
  children?: ReactNode; // 没有卡可列时显示的：骨架、出错、空
  dim?: boolean; // 旧结果，新的还没到
  onOpen?: () => void;
};

// 卡的列表。手机、平板：点一张进单卡页。电脑：左边列表，右边一直放着选中那张的大卡，点了直接换，不跳页
export function CardSplit({ heading, entries, children, dim = false, onOpen }: Props) {
  const t = useTranslations('card');
  const wide = useWide();
  const [turn, setTurn] = useState(0);
  const some = entries && entries.length > 0;
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-10 xl:grid-cols-[minmax(0,1fr)_42rem] min-[90rem]:grid-cols-[minmax(0,1fr)_50rem]">
      <div className="min-w-0">
        {heading}
        {some ? <Tiles entries={entries} wide={wide} dim={dim} onTurn={setTurn} onOpen={onOpen} /> : children}
      </div>
      {some && wide && (
        <aside aria-label={t('title')} className="sticky top-18 -mx-3 max-h-[calc(100svh-4.5rem)] self-start overflow-y-auto px-3 pt-8 pb-6">
          <Pane entries={entries} turn={turn} onTurn={setTurn} />
        </aside>
      )}
    </div>
  );
}

// 选中哪张写在网址里（?card=7&g=PSA-10）：刷新、切换语言都还在。没写就是第一张
function useSelection(entries: Entry[]): { cardId: number; grade: string | null; index: number } {
  const params = useBrowseParams();
  const raw = params.get('card') ?? '';
  const first = entries[0];
  if (!/^[1-9]\d{0,14}$/.test(raw)) return { cardId: first?.card.cardId ?? 0, grade: first?.grade?.key ?? null, index: 0 };
  const cardId = Number(raw);
  const grade = params.get('g');
  const exact = entries.findIndex((e) => e.card.cardId === cardId && (e.grade?.key ?? null) === grade);
  return { cardId, grade, index: exact >= 0 ? exact : entries.findIndex((e) => e.card.cardId === cardId) };
}

function select(cardId: number, grade: string | null): void {
  const url = new URL(window.location.href);
  url.searchParams.set('card', String(cardId));
  if (grade) url.searchParams.set('g', grade);
  else url.searchParams.delete('g');
  window.history.replaceState(null, '', url);
}

function Tiles({ entries, wide, dim, onTurn, onOpen }: { entries: Entry[]; wide: boolean; dim: boolean; onTurn: (turn: number) => void; onOpen: (() => void) | undefined }) {
  const { index } = useSelection(entries);
  const covered = useCovered();
  const [opened, setOpened] = useState<string>(); // 手机上刚点开的那张，返回时好找
  const list = useRef<HTMLUListElement>(null);

  function pick(i: number) {
    const entry = entries[i];
    if (!entry || i === index) return;
    rememberCard(entry.card, entry.sku);
    onTurn(i > index ? 1 : -1);
    select(entry.card.cardId, entry.grade?.key ?? null);
  }

  // 方向键换卡。正在打字、正在用别的控件时不管
  const press = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const at = e.target instanceof Element ? e.target : null;
    if (at && at !== document.body && !list.current?.contains(at)) return;
    const links = [...(list.current?.querySelectorAll<HTMLElement>('a.tile') ?? [])];
    const columns = links.filter((a) => a.offsetTop === links[0]?.offsetTop).length;
    const to = nextIndex(e.key, index, links.length, columns);
    if (to === null) return;
    e.preventDefault(); // 方向键默认会滚动页面
    links[to]?.focus({ preventScroll: true });
    links[to]?.scrollIntoView({ block: 'nearest' });
    pick(to);
  });
  useEffect(() => {
    if (!wide || covered) return;
    const listener = (e: KeyboardEvent) => press(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [wide, covered]);

  return (
    <ul ref={list} className={`${GRID} transition-opacity ${dim ? 'opacity-50' : ''}`}>
      {entries.map((e, i) => (
        <li key={e.id}>
          <CardTile
            card={e.card}
            grade={e.grade}
            {...(e.sku ? { sku: e.sku } : {})}
            eager={i < 4}
            current={wide && i === index}
            marked={wide ? i === index : e.id === opened}
            onOpen={(event) => {
              onOpen?.();
              if (!plainClick(event)) return;
              if (!wide) return setOpened(e.id);
              event.preventDefault();
              pick(i);
            }}
          >
            {e.price}
          </CardTile>
        </li>
      ))}
    </ul>
  );
}

function Pane({ entries, turn, onTurn }: { entries: Entry[]; turn: number; onTurn: (turn: number) => void }) {
  const { cardId, grade, index } = useSelection(entries);
  const entry = entries[index];
  return (
    <CardLoader
      id={cardId}
      wanted={grade}
      known={entry && { card: entry.card, sku: entry.sku }}
      layout="pane"
      turn={turn}
      onGrade={(key) => select(cardId, key)}
      onVersion={(card, key, direction, event) => {
        onTurn(direction);
        if (!plainClick(event)) return;
        event.preventDefault();
        select(card.cardId, key ?? null);
      }}
    />
  );
}
