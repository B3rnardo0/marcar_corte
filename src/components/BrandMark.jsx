import React from 'react';
import { Scissors } from 'lucide-react';

export function BrandMark({ size = 'md' }) {
  const dims =
    size === 'sm'
      ? 'h-9 w-9 rounded-xl'
      : size === 'lg'
        ? 'h-14 w-14 rounded-2xl'
        : 'h-11 w-11 rounded-2xl';
  const iconDims =
    size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';

  return (
    <div
      className={`flex shrink-0 items-center justify-center border border-amber-500/40 bg-gradient-to-br from-amber-500/20 to-amber-700/10 text-amber-400 shadow-amber ${dims}`}
    >
      <Scissors className={iconDims} />
    </div>
  );
}
