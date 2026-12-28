import React, { useState } from 'react';
import {
  CalendarX2,
  Check,
  Clock,
  MessageCircle,
  Phone,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildClientWhatsAppUrl,
  formatCurrency,
  formatDuration,
} from '../../lib/format';
import { Spinner } from '../Spinner';

const STATUS_META = {
  scheduled: {
    label: 'Agendado',
    className: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  },
  completed: {
    label: 'Concluído',
    className: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  cancelled: {
    label: 'Cancelado',
    className: 'border-red-500/30 bg-red-500/10 text-red-300',
  },
};

export function AppointmentsList({
  appointments,
  loading,
  busyId,
  onUpdateStatus,
  onDelete,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-[#18181b] py-12 text-sm text-zinc-400">
        <Spinner className="h-5 w-5 text-amber-400" />
        Carregando agendamentos...
      </div>
    );
  }

  if (appointments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-[#18181b] px-6 py-12 text-center">
        <CalendarX2 className="h-10 w-10 text-zinc-600" />
        <p className="mt-3 text-sm font-semibold text-zinc-200">
          Nenhum agendamento nesta data
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          Quando um cliente marcar pelo site, aparecerá aqui automaticamente.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {appointments.map((appt) => {
        const status = STATUS_META[appt.status] || STATUS_META.scheduled;
        const serviceName = appt.services?.name || 'Serviço';
        const servicePrice = appt.services?.price ?? 0;
        const serviceDuration = appt.services?.duration_minutes ?? 30;
        const isBusy = busyId === appt.id;
        const isCancelled = appt.status === 'cancelled';
        const isCompleted = appt.status === 'completed';

        return (
          <article
            key={appt.id}
            className={`rounded-2xl border p-4 transition ${
              isCancelled
                ? 'border-zinc-800/70 bg-[#141416] opacity-75'
                : 'border-zinc-800 bg-[#1e1e1e]'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`flex min-w-[68px] flex-col items-center justify-center rounded-xl border px-2.5 py-2 ${
                    isCancelled
                      ? 'border-zinc-800 bg-zinc-900 text-zinc-500 line-through'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-400'
                  }`}
                >
                  <span className="text-base font-extrabold leading-none">
                    {appt.time}
                  </span>
                  <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-400 no-underline">
                    <Clock className="h-2.5 w-2.5" />
                    {formatDuration(serviceDuration)}
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[15px] font-bold text-zinc-50">
                      {appt.customer_name}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${status.className}`}
                    >
                      {status.label}
                    </span>
                  </div>

                  <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-300">
                    <Scissors className="h-3.5 w-3.5 text-amber-500" />
                    <span>{serviceName}</span>
                    <span className="text-zinc-600">•</span>
                    <span className="font-bold text-amber-400">
                      {formatCurrency(servicePrice)}
                    </span>
                  </p>

                  <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
                    <Phone className="h-3 w-3 text-zinc-500" />
                    {appt.customer_phone}
                  </p>
                </div>
              </div>

              <a
                href={buildClientWhatsAppUrl({
                  phone: appt.customer_phone,
                  customerName: appt.customer_name,
                  serviceName,
                  dateKey: appt.date,
                  time: appt.time,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25"
                title="Chamar cliente no WhatsApp"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            </div>

            {/* Ações */}
            <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-zinc-800/80 pt-3">
              {!isCompleted && !isCancelled && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onUpdateStatus(appt.id, 'completed')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50 sm:flex-none"
                >
                  {isBusy ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Concluir
                </button>
              )}

              {!isCancelled && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onUpdateStatus(appt.id, 'cancelled')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs font-bold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50 sm:flex-none"
                  title="Cancelar e liberar este horário novamente"
                >
                  {isBusy ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <X className="h-3.5 w-3.5" />
                  )}
                  Cancelar
                </button>
              )}

              {confirmDeleteId === appt.id ? (
                <div className="ml-auto flex items-center gap-1.5">
                  <span className="text-[11px] text-red-300">Excluir mesmo?</span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onDelete(appt.id);
                    }}
                    className="rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-500 disabled:opacity-50"
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                  >
                    Não
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmDeleteId(appt.id)}
                  className="ml-auto inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-500 transition hover:bg-zinc-800 hover:text-red-300 disabled:opacity-50"
                  title="Excluir registro"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Excluir</span>
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
