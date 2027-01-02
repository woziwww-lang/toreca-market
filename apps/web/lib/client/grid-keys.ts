// 方向键在卡的网格里怎么走。返回 null 表示这个键不归我们管；走不动时留在原地
export function nextIndex(key: string, index: number, count: number, columns: number): number | null {
  if (count === 0) return null;
  const from = index < 0 ? 0 : index;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[key];
  if (step === undefined) return null;
  const to = from + step;
  if (to >= 0 && to < count) return to;
  // 最后一行没排满时，往下到最后一张
  if (key === 'ArrowDown' && Math.floor(from / columns) < Math.floor((count - 1) / columns)) return count - 1;
  return from;
}
