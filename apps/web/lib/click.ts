import type { MouseEvent } from 'react';

// 按住 Cmd、Ctrl 点是要开新标签页，照常让浏览器处理
export const plainClick = (e: MouseEvent): boolean => e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
