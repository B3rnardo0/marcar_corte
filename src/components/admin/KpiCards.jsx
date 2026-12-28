import React from 'react';
import { Ban, CalendarCheck2, CircleDollarSign } from 'lucide-react';
import { formatCurrency } from '../../lib/format';

export function KpiCards({
  totalActive,
  completedCount,
  estimatedRevenue,
  completedRevenue,
  blockedCount,
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border border-zinc-800 bg-[#1e1e1e] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Agendamentos
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <CalendarCheck2 className="h-4 w-4" />
          </span>
        </div>
        <p className="mt-2.5 text-3xl font-extrabold text-zinc-50">
          {totalActive}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          {completedCount} {completedCount === 1 ? 'concluído' : 'concluídos'}
        </p>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-[#1e1e1e] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Faturamento estimado
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <CircleDollarSign className="h-4 w-4" />
          </span>
        </div>
        <p className="mt-2.5 text-3xl font-extrabold text-amber-400">
          {formatCurrency(estimatedRevenue)}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          Realizado: {formatCurrency(completedRevenue)}
        </p>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-[#1e1e1e] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Bloqueados
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-700/50 text-zinc-300">
            <Ban className="h-4 w-4" />
          </span>
        </div>
        <p className="mt-2.5 text-3xl font-extrabold text-zinc-50">
          {blockedCount}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          {blockedCount === 1 ? 'horário indisponível' : 'horários indisponíveis'}
        </p>
      </div>
    </div>
  );
}
