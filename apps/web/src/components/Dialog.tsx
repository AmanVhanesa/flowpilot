'use client';

import { type ReactNode, useEffect, useRef } from 'react';

/** Mount it to open it. The native element handles focus, Escape and the backdrop. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      aria-labelledby="dialog-title"
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-lg p-0 text-ink"
    >
      <div className="p-6">
        <h2 id="dialog-title" className="mb-5 text-xl font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
