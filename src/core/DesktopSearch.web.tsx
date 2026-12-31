import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
const { createPortal } = require('react-dom') as {
  createPortal: (children: ReactElement, target: HTMLElement) => ReactElement;
};

export function DesktopSearch({ children }: { children: ReactElement }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setTarget(document.getElementById('desktop-search-slot'));
  }, []);
  return target ? createPortal(children, target) : children;
}
