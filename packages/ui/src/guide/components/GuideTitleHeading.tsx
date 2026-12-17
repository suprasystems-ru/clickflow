import type { ReactNode } from 'react';

export function GuideTitleHeading({ children }: { children: ReactNode }) {
  return (
    <h1 className="guide-title-font text-[32px] font-extrabold leading-tight text-foreground whitespace-pre-wrap break-words">
      {children}
    </h1>
  );
}
