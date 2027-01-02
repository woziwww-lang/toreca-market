import type { ReactNode, SVGProps } from 'react';

// 全站图标：24 格、线宽 1.9、圆头。fill 为 true 时是选中的实心样子
function Icon({ children, ...rest }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      {children}
    </svg>
  );
}
type P = SVGProps<SVGSVGElement> & { solid?: boolean };

export const HomeIcon = ({ solid, ...p }: P) => (
  <Icon {...p}>
    <path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z" fill={solid ? 'currentColor' : 'none'} />
  </Icon>
);
export const SearchIcon = ({ solid, ...p }: P) => (
  <Icon {...p} strokeWidth={solid ? 3 : 1.9}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </Icon>
);
export const SettingsIcon = ({ solid, ...p }: P) => (
  <Icon {...p} strokeWidth={solid ? 2.6 : 1.9}>
    <path d="M4 7h8M18 7h2M4 17h2M12 17h8" />
    <circle cx="15" cy="7" r="2.6" fill={solid ? 'currentColor' : 'none'} />
    <circle cx="9" cy="17" r="2.6" fill={solid ? 'currentColor' : 'none'} />
  </Icon>
);
export const HeartIcon = ({ solid, ...p }: P) => (
  <Icon {...p}>
    <path d="M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z" fill={solid ? 'currentColor' : 'none'} />
  </Icon>
);
export const BackIcon = (p: P) => (
  <Icon {...p}>
    <path d="M14.5 5 7.5 12l7 7" />
  </Icon>
);
export const CloseIcon = (p: P) => (
  <Icon {...p}>
    <path d="m7 7 10 10M17 7 7 17" />
  </Icon>
);
export const CheckIcon = (p: P) => (
  <Icon {...p} strokeWidth={3}>
    <path d="m5.5 12.5 4.5 4.5 8.5-10" />
  </Icon>
);
export const OutIcon = (p: P) => (
  <Icon {...p}>
    <path d="M9 6h9v9M18 6 7 17" />
  </Icon>
);
