import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Calendar,
  ChevronLeft,
  ChevronRight,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { SHOP_CONFIG } from '../lib/config';
import { getTodayKey, shiftDateKey } from '../lib/schedule';
import { formatDateLong } from '../lib/format';
import { BrandMark } from '../components/BrandMark';
import { Spinner } from '../components/Spinner';
import { useToast } from '../components/ToastProvider';
import { AdminLogin } from '../components/admin/AdminLogin';
import { KpiCards } from '../components/admin/KpiCards';
import { AppointmentsList } from '../components/admin/AppointmentsList';
import { SlotManager } from '../components/admin/SlotManager';

export default function AdminPage() {
  const { showToast } = useToast();

  const [session, setSession] = useState(null);
  const [authChecking, setAuthChecking] = useState(isSupabaseConfigured);

  const todayKey = useMemo(() => getTodayKey(), []);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [activeTab, setActiveTab] = useState('appointments');

  const [appointments, setAppointments] = useState([]);
  const [blockedSlots, setBlockedSlots] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [busyApptId, setBusyApptId] = useState(null);
  const [togglingTime, setTogglingTime] = useState(null);

  // Monitora sessão do Supabase Auth
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthChecking(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setAuthChecking(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const fetchDayData = useCallback(
    async (dateKey) => {
      if (!supabase || !session) return;
      setLoadingData(true);

      const [apptsRes, blocksRes] = await Promise.all([
        supabase
          .from('appointments')
          .select(
            'id, service_id, customer_name, customer_phone, date, time, status, created_at, services(name, duration_minutes, price)'
          )
          .eq('date', dateKey)
          .order('time', { ascending: true }),
        supabase
          .from('blocked_slots')
          .select('id, date, time, reason')
          .eq('date', dateKey)
          .order('time', { ascending: true }),
      ]);

      if (apptsRes.error || blocksRes.error) {
        showToast('Erro ao carregar dados do dia.', 'error');
      } else {
        setAppointments(apptsRes.data || []);
        setBlockedSlots(blocksRes.data || []);
      }

      setLoadingData(false);
    },
    [session, showToast]
  );

  useEffect(() => {
    if (session) {
      fetchDayData(selectedDate);
    }
  }, [session, selectedDate, fetchDayData]);

  const kpis = useMemo(() => {
    const active = appointments.filter((a) => a.status !== 'cancelled');
    const completed = active.filter((a) => a.status === 'completed');

    const estimatedRevenue = active.reduce(
      (sum, item) => sum + (Number(item.services?.price) || 0),
      0
    );
    const completedRevenue = completed.reduce(
      (sum, item) => sum + (Number(item.services?.price) || 0),
      0
    );

    return {
      totalActive: active.length,
      completedCount: completed.length,
      estimatedRevenue,
      completedRevenue,
      blockedCount: blockedSlots.length,
    };
  }, [appointments, blockedSlots]);

  const handleUpdateStatus = async (appointmentId, newStatus) => {
    if (!supabase) return;
    setBusyApptId(appointmentId);

    const { error } = await supabase
      .from('appointments')
      .update({ status: newStatus })
      .eq('id', appointmentId);

    setBusyApptId(null);

    if (error) {
      showToast('Não foi possível atualizar o status.', 'error');
      return;
    }

    setAppointments((prev) =>
      prev.map((item) =>
        item.id === appointmentId ? { ...item, status: newStatus } : item
      )
    );

    showToast(
      newStatus === 'completed'
        ? 'Atendimento marcado como concluído!'
        : 'Agendamento cancelado. Horário liberado!',
      'success'
    );
  };

  const handleDeleteAppointment = async (appointmentId) => {
    if (!supabase) return;
    setBusyApptId(appointmentId);

    const { error } = await supabase
      .from('appointments')
      .delete()
      .eq('id', appointmentId);

    setBusyApptId(null);

    if (error) {
      showToast('Não foi possível excluir o agendamento.', 'error');
      return;
    }

    setAppointments((prev) => prev.filter((item) => item.id !== appointmentId));
    showToast('Agendamento excluído.', 'info');
  };

  const handleToggleBlockSlot = async (time, existingBlock, reason) => {
    if (!supabase) return;
    setTogglingTime(time);

    if (existingBlock) {
      const { error } = await supabase
        .from('blocked_slots')
        .delete()
        .eq('id', existingBlock.id);

      setTogglingTime(null);
      if (error) {
        showToast('Erro ao desbloquear horário.', 'error');
        return;
      }
      setBlockedSlots((prev) => prev.filter((b) => b.id !== existingBlock.id));
      showToast(`Horário ${time} liberado!`, 'success');
      return;
    }

    const { data, error } = await supabase
      .from('blocked_slots')
      .insert({
        date: selectedDate,
        time,
        reason: reason || 'Bloqueado',
      })
      .select('id, date, time, reason')
      .single();

    setTogglingTime(null);

    if (error) {
      showToast('Erro ao bloquear horário.', 'error');
      return;
    }

    setBlockedSlots((prev) =>
      [...prev, data].sort((a, b) => a.time.localeCompare(b.time))
    );
    showToast(`Horário ${time} bloqueado (${reason}).`, 'info');
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAppointments([]);
    setBlockedSlots([]);
    showToast('Você saiu do painel.', 'info');
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 text-sm text-zinc-400">
        <Spinner className="h-6 w-6 text-amber-400" />
        Verificando acesso...
      </div>
    );
  }

  if (!session) {
    return <AdminLogin />;
  }

  return (
    <div className="min-h-screen pb-14">
      {/* Header do Painel */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#0f0f0f]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark size="sm" />
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-wide text-zinc-50">
                Painel · {SHOP_CONFIG.name}
              </h1>
              <p className="truncate text-xs text-zinc-400">
                {session.user?.email}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#18181b] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-amber-500/40 hover:text-amber-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ver site</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#18181b] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:text-red-300"
              title="Sair do painel"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pt-5">
        {/* Filtro de Data */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-[#18181b] p-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDate((prev) => shiftDateKey(prev, -1))}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-700 bg-[#121214] text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-300"
              aria-label="Dia anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="h-10 rounded-xl border border-zinc-700 bg-[#121214] px-3 text-sm font-semibold text-zinc-100 outline-none focus:border-amber-500"
              aria-label="Selecionar data"
            />

            <button
              type="button"
              onClick={() => setSelectedDate((prev) => shiftDateKey(prev, 1))}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-700 bg-[#121214] text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-300"
              aria-label="Próximo dia"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="ml-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300 transition hover:bg-amber-500/20"
              >
                Hoje
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-xs font-medium capitalize text-zinc-400 md:inline">
              {formatDateLong(selectedDate)}
            </span>
            <button
              type="button"
              onClick={() => fetchDayData(selectedDate)}
              disabled={loadingData}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-700 bg-[#121214] px-3 text-xs font-semibold text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`}
              />
              Atualizar
            </button>
          </div>
        </div>

        {/* KPIs do Dia */}
        <KpiCards
          totalActive={kpis.totalActive}
          completedCount={kpis.completedCount}
          estimatedRevenue={kpis.estimatedRevenue}
          completedRevenue={kpis.completedRevenue}
          blockedCount={kpis.blockedCount}
        />

        {/* Abas de navegação */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-zinc-800 bg-[#18181b] p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('appointments')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
              activeTab === 'appointments'
                ? 'bg-amber-500 text-black shadow-amber'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100'
            }`}
          >
            <Calendar className="h-4 w-4" />
            Agendamentos ({kpis.totalActive})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('blocks')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
              activeTab === 'blocks'
                ? 'bg-amber-500 text-black shadow-amber'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100'
            }`}
          >
            <Ban className="h-4 w-4" />
            Bloqueios ({kpis.blockedCount})
          </button>
        </div>

        {activeTab === 'appointments' ? (
          <AppointmentsList
            appointments={appointments}
            loading={loadingData}
            busyId={busyApptId}
            onUpdateStatus={handleUpdateStatus}
            onDelete={handleDeleteAppointment}
          />
        ) : (
          <SlotManager
            blockedSlots={blockedSlots}
            appointments={appointments}
            loading={loadingData}
            togglingTime={togglingTime}
            onToggleSlot={handleToggleBlockSlot}
          />
        )}
      </main>
    </div>
  );
}
