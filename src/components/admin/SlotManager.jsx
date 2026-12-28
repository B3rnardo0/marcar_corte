import React, { useMemo, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { QUICK_BLOCK_REASONS, SHOP_CONFIG } from '../../lib/config';
import {
  buildBusyMinutesSet,
  generateTimeSlots,
} from '../../lib/schedule';
import { Spinner } from '../Spinner';

const OPERATING_SLOTS = generateTimeSlots({ includeLunch: false });

export function SlotManager({
  blockedSlots,
  appointments,
  loading,
  togglingTime,
  onToggleSlot,
}) {
  const [selectedReason, setSelectedReason] = useState(QUICK_BLOCK_REASONS[2]);

  const blockedByTime = useMemo(() => {
    const map = new Map();
    for (const row of blockedSlots) {
      map.set(row.time, row);
    }
    return map;
  }, [blockedSlots]);

  const occupiedByAppointmentSet = useMemo(() => {
    const rows = appointments
      .filter((a) => a.status !== 'cancelled')
      .map((a) => ({
        slot_time: a.time,
        duration_minutes: a.services?.duration_minutes || SHOP_CONFIG.slotIntervalMinutes,
      }));
    return buildBusyMinutesSet(rows);
  }, [appointments]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-[#18181b] py-12 text-sm text-zinc-400">
        <Spinner className="h-5 w-5 text-amber-400" />
        Carregando grade de horários...
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-800 bg-[#18181b] p-4 sm:p-5">
      <div>
        <h3 className="text-base font-bold text-zinc-50">
          Gerenciar bloqueios do dia
        </h3>
        <p className="mt-0.5 text-xs text-zinc-400">
          Toque em um horário para bloquear ou desbloquear rapidamente.
          {SHOP_CONFIG.lunchBreak
            ? ` (Almoço automático: ${SHOP_CONFIG.lunchBreak.start}–${SHOP_CONFIG.lunchBreak.end})`
            : ''}
        </p>
      </div>

      {/* Seletor rápido de motivo */}
      <div className="space-y-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Motivo ao bloquear:
        </span>
        <div className="flex flex-wrap gap-2">
          {QUICK_BLOCK_REASONS.map((reason) => {
            const active = selectedReason === reason;
            return (
              <button
                key={reason}
                type="button"
                onClick={() => setSelectedReason(reason)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : 'border-zinc-700 bg-[#121214] text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                }`}
              >
                {reason}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grade de horários */}
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
        {OPERATING_SLOTS.map((slot) => {
          const blockedRow = blockedByTime.get(slot.time);
          const isBooked = occupiedByAppointmentSet.has(slot.time);
          const isToggling = togglingTime === slot.time;

          if (isBooked && !blockedRow) {
            return (
              <div
                key={slot.time}
                className="flex min-h-[60px] flex-col items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/10 px-2 py-2 text-center"
                title="Horário ocupado por agendamento de cliente"
              >
                <span className="text-sm font-extrabold text-amber-300">
                  {slot.time}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-amber-200/80">
                  Agendado
                </span>
              </div>
            );
          }

          return (
            <button
              key={slot.time}
              type="button"
              disabled={isToggling}
              onClick={() => onToggleSlot(slot.time, blockedRow, selectedReason)}
              className={`flex min-h-[60px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition active:scale-95 disabled:opacity-60 ${
                blockedRow
                  ? 'border-red-500/45 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                  : 'border-zinc-700/80 bg-[#1e1e1e] text-zinc-100 hover:border-amber-500/50 hover:bg-[#252529]'
              }`}
              title={
                blockedRow
                  ? `Bloqueado (${blockedRow.reason}). Clique para desbloquear.`
                  : 'Clique para bloquear este horário'
              }
            >
              {isToggling ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <>
                  <span className="flex items-center gap-1 text-sm font-extrabold">
                    {blockedRow ? (
                      <Lock className="h-3.5 w-3.5 text-red-400" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    {slot.time}
                  </span>
                  <span
                    className={`mt-0.5 max-w-full truncate text-[10px] font-medium ${
                      blockedRow ? 'text-red-300/90' : 'text-zinc-500'
                    }`}
                  >
                    {blockedRow ? blockedRow.reason : 'Livre'}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-500">
        Dica: mantenha motivos genéricos (ex: &ldquo;Encaixe presencial&rdquo; ou &ldquo;Folga&rdquo;), sem dados pessoais de clientes.
      </p>
    </div>
  );
}
