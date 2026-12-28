import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Scissors,
  User,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { SHOP_CONFIG } from '../lib/config';
import {
  buildBusyMinutesSet,
  generateTimeSlots,
  getShopStatus,
  getSlotAvailability,
  getUpcomingDates,
} from '../lib/schedule';
import {
  buildShopWhatsAppReceiptUrl,
  formatCurrency,
  formatDateLong,
  formatDateShort,
  formatDuration,
  isValidPhoneBR,
  maskPhoneBR,
} from '../lib/format';
import { BrandMark } from '../components/BrandMark';
import { ConfigWarning } from '../components/ConfigWarning';
import { Spinner } from '../components/Spinner';
import { useToast } from '../components/ToastProvider';

const ALL_TIME_SLOTS = generateTimeSlots({ includeLunch: false });

export default function BookingPage() {
  const { showToast } = useToast();

  const dates = useMemo(() => getUpcomingDates(SHOP_CONFIG.bookingDaysAhead), []);
  const firstOpenDate = useMemo(
    () => dates.find((d) => d.isOpen)?.key || '',
    [dates]
  );

  const [now, setNow] = useState(() => new Date());
  const [services, setServices] = useState([]);
  const [loadingServices, setLoadingServices] = useState(isSupabaseConfigured);
  const [servicesError, setServicesError] = useState('');

  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedDate, setSelectedDate] = useState(firstOpenDate);
  const [busyRows, setBusyRows] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState('');
  const [selectedTime, setSelectedTime] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  const dateSectionRef = useRef(null);
  const timeSectionRef = useRef(null);
  const detailsSectionRef = useRef(null);

  // Atualiza status aberto/fechado e horários passados a cada 60s
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const shopStatus = useMemo(() => getShopStatus(now), [now]);

  const selectedService = useMemo(
    () => services.find((item) => item.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const busySet = useMemo(() => buildBusyMinutesSet(busyRows), [busyRows]);

  const evaluatedSlots = useMemo(() => {
    const duration = selectedService?.duration_minutes || SHOP_CONFIG.slotIntervalMinutes;
    return ALL_TIME_SLOTS.map((slot) => ({
      ...slot,
      ...getSlotAvailability({
        slotTime: slot.time,
        dateKey: selectedDate,
        durationMinutes: duration,
        busySet,
        now,
      }),
    }));
  }, [selectedService, selectedDate, busySet, now]);

  const hasAvailableSlot = useMemo(
    () => evaluatedSlots.some((slot) => slot.available),
    [evaluatedSlots]
  );

  const nextOpenDateAfterSelected = useMemo(() => {
    const currentIdx = dates.findIndex((d) => d.key === selectedDate);
    if (currentIdx === -1) return null;
    return dates.slice(currentIdx + 1).find((d) => d.isOpen) || null;
  }, [dates, selectedDate]);

  // Busca serviços ativos
  const fetchServices = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    setLoadingServices(true);
    setServicesError('');

    const { data, error } = await supabase
      .from('services')
      .select('id, name, duration_minutes, price, active')
      .eq('active', true)
      .order('price', { ascending: true });

    if (error) {
      setServicesError('Não foi possível carregar os serviços. Tente novamente.');
      showToast('Erro ao carregar serviços.', 'error');
    } else {
      setServices(data || []);
    }
    setLoadingServices(false);
  }, [showToast]);

  useEffect(() => {
    fetchServices();
  }, [fetchServices]);

  // Busca horários ocupados/bloqueados da data selecionada via RPC segura (sem PII)
  const fetchBusySlots = useCallback(async (dateKey) => {
    if (!isSupabaseConfigured || !supabase || !dateKey) return;
    setLoadingSlots(true);
    setSlotsError('');

    const { data, error } = await supabase.rpc('get_busy_slots', {
      p_date: dateKey,
    });

    if (error) {
      setSlotsError('Não foi possível consultar os horários desta data.');
      setBusyRows([]);
    } else {
      setBusyRows(data || []);
    }
    setLoadingSlots(false);
  }, []);

  useEffect(() => {
    if (!selectedDate || !isSupabaseConfigured) return;
    let active = true;

    setLoadingSlots(true);
    setSlotsError('');

    supabase
      .rpc('get_busy_slots', { p_date: selectedDate })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSlotsError('Não foi possível consultar os horários desta data.');
          setBusyRows([]);
        } else {
          setBusyRows(data || []);
        }
        setLoadingSlots(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDate]);

  // Se o serviço ou a data mudarem e o horário antes selecionado ficar inválido, limpa
  useEffect(() => {
    if (!selectedTime) return;
    const current = evaluatedSlots.find((s) => s.time === selectedTime);
    if (!current || !current.available) {
      setSelectedTime('');
    }
  }, [evaluatedSlots, selectedTime]);

  const scrollToRef = (ref) => {
    window.setTimeout(() => {
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  const handleSelectService = (serviceId) => {
    setSelectedServiceId(serviceId);
    scrollToRef(dateSectionRef);
  };

  const handleSelectDate = (dateKey) => {
    if (dateKey === selectedDate) return;
    setSelectedDate(dateKey);
    setSelectedTime('');
    if (selectedService) {
      scrollToRef(timeSectionRef);
    }
  };

  const handleSelectTime = (slotTime) => {
    setSelectedTime(slotTime);
    scrollToRef(detailsSectionRef);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isSupabaseConfigured || !supabase) {
      showToast('Configure o Supabase antes de agendar.', 'error');
      return;
    }

    if (!selectedService) {
      showToast('Escolha um serviço primeiro.', 'info');
      return;
    }
    if (!selectedDate) {
      showToast('Escolha uma data para o corte.', 'info');
      return;
    }
    if (!selectedTime) {
      showToast('Escolha um horário disponível.', 'info');
      return;
    }

    const trimmedName = customerName.trim();
    if (trimmedName.length < 2) {
      showToast('Informe seu nome completo.', 'error');
      return;
    }

    if (!isValidPhoneBR(customerPhone)) {
      showToast('Informe um WhatsApp válido com DDD.', 'error');
      return;
    }

    setSubmitting(true);

    // IMPORTANTE: não encadear .select() pois anon não tem permissão SELECT em appointments
    const { error } = await supabase.from('appointments').insert({
      service_id: selectedService.id,
      customer_name: trimmedName,
      customer_phone: customerPhone,
      date: selectedDate,
      time: selectedTime,
      status: 'scheduled',
    });

    setSubmitting(false);

    if (error) {
      if (error.code === '23505') {
        showToast(
          'Esse horário acabou de ser ocupado ou bloqueado. Escolha outro!',
          'error',
          5000
        );
        setSelectedTime('');
        fetchBusySlots(selectedDate);
        return;
      }
      showToast('Não foi possível confirmar seu agendamento. Tente novamente.', 'error');
      return;
    }

    setConfirmedBooking({
      serviceName: selectedService.name,
      serviceDuration: selectedService.duration_minutes,
      servicePrice: selectedService.price,
      dateKey: selectedDate,
      time: selectedTime,
      customerName: trimmedName,
      customerPhone,
    });
    showToast('Horário agendado com sucesso!', 'success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetBooking = () => {
    setConfirmedBooking(null);
    setSelectedServiceId('');
    setSelectedTime('');
    setCustomerName('');
    setCustomerPhone('');
    fetchBusySlots(selectedDate);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentStep = !selectedService
    ? 1
    : !selectedDate
      ? 2
      : !selectedTime
        ? 3
        : 4;

  const statusToneClass =
    shopStatus.tone === 'open'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : shopStatus.tone === 'pause'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
        : 'border-red-500/30 bg-red-500/10 text-red-300';

  const statusDotClass =
    shopStatus.tone === 'open'
      ? 'bg-emerald-400'
      : shopStatus.tone === 'pause'
        ? 'bg-amber-400'
        : 'bg-red-400';

  return (
    <div className="min-h-screen pb-14">
      {/* Cabeçalho */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#0f0f0f]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3.5">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <BrandMark />
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-wide text-zinc-50 sm:text-lg">
                {SHOP_CONFIG.name}
              </h1>
              <p className="flex items-center gap-1 truncate text-xs text-zinc-400">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span className="truncate">{SHOP_CONFIG.address}</span>
              </p>
            </div>
          </Link>

          <Link
            to="/admin"
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#18181b] px-3 py-2 text-xs font-medium text-zinc-400 transition hover:border-amber-500/40 hover:text-amber-300"
            title="Painel administrativo do barbeiro"
          >
            <Lock className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Área do Barbeiro</span>
            <span className="sm:hidden">Barbeiro</span>
          </Link>
        </div>

        {/* Status em tempo real */}
        <div className="border-t border-zinc-800/60 bg-[#141416]/70">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${statusToneClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
              {shopStatus.label}
            </span>
            <span className="text-zinc-400">
              {SHOP_CONFIG.openTime} às {SHOP_CONFIG.closeTime}
              {SHOP_CONFIG.lunchBreak
                ? ` · Pausa ${SHOP_CONFIG.lunchBreak.start}-${SHOP_CONFIG.lunchBreak.end}`
                : ''}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-5">
        {!isSupabaseConfigured && <ConfigWarning />}

        {/* Tela de Sucesso */}
        {confirmedBooking ? (
          <section className="animate-fade-up mt-2 overflow-hidden rounded-3xl border border-amber-500/30 bg-[#18181b] shadow-2xl">
            <div className="bg-gradient-to-br from-amber-500/20 via-amber-600/10 to-transparent px-6 pt-8 pb-6 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h2 className="text-2xl font-extrabold text-zinc-50">
                Agendamento confirmado!
              </h2>
              <p className="mt-1.5 text-sm text-zinc-400">
                Seu horário já está reservado na agenda do {SHOP_CONFIG.name}.
              </p>
            </div>

            <div className="space-y-4 px-6 pb-7">
              <div className="divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-[#1e1e1e] text-sm">
                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <span className="text-zinc-400">Serviço</span>
                  <span className="text-right font-semibold text-zinc-100">
                    {confirmedBooking.serviceName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <span className="text-zinc-400">Duração / Valor</span>
                  <span className="font-semibold text-amber-400">
                    {formatDuration(confirmedBooking.serviceDuration)} ·{' '}
                    {formatCurrency(confirmedBooking.servicePrice)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <span className="text-zinc-400">Data</span>
                  <span className="text-right font-semibold capitalize text-zinc-100">
                    {formatDateLong(confirmedBooking.dateKey)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <span className="text-zinc-400">Horário</span>
                  <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 font-bold text-amber-400">
                    {confirmedBooking.time}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <span className="text-zinc-400">Cliente</span>
                  <span className="text-right font-medium text-zinc-100">
                    {confirmedBooking.customerName}
                  </span>
                </div>
              </div>

              <a
                href={buildShopWhatsAppReceiptUrl({
                  serviceName: confirmedBooking.serviceName,
                  servicePrice: confirmedBooking.servicePrice,
                  dateKey: confirmedBooking.dateKey,
                  time: confirmedBooking.time,
                  customerName: confirmedBooking.customerName,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 px-5 py-4 text-base font-bold text-white shadow-lg transition hover:bg-emerald-500 active:scale-[0.99]"
              >
                <MessageCircle className="h-5 w-5" />
                Enviar comprovante no WhatsApp
              </a>

              <button
                type="button"
                onClick={handleResetBooking}
                className="w-full rounded-2xl border border-zinc-700 bg-transparent px-5 py-3.5 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
              >
                Fazer novo agendamento
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-7">
            {/* Indicador de progresso */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { num: 1, label: 'Serviço', done: Boolean(selectedService) },
                { num: 2, label: 'Data', done: Boolean(selectedDate && selectedService) },
                { num: 3, label: 'Horário', done: Boolean(selectedTime) },
                { num: 4, label: 'Confirmar', done: false },
              ].map((step) => {
                const isActive = currentStep === step.num;
                return (
                  <div
                    key={step.num}
                    className={`rounded-xl border px-2 py-2 text-center transition ${
                      isActive
                        ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                        : step.done
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-zinc-800/90 bg-[#18181b]/70 text-zinc-500'
                    }`}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider">
                      {step.done ? '✓ ' : `${step.num}. `}
                      {step.label}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* PASSO 1: SERVIÇO */}
            <section className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500 text-xs font-extrabold text-black">
                  1
                </span>
                <div>
                  <h2 className="text-lg font-bold text-zinc-50">
                    Escolha o serviço
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Toque no corte ou combo desejado
                  </p>
                </div>
              </div>

              {loadingServices ? (
                <div className="flex items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-[#18181b] py-10 text-sm text-zinc-400">
                  <Spinner className="h-5 w-5 text-amber-400" />
                  Carregando serviços...
                </div>
              ) : servicesError ? (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-center">
                  <p className="text-sm text-red-200">{servicesError}</p>
                  <button
                    type="button"
                    onClick={fetchServices}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-red-500/20 px-4 py-2 text-xs font-semibold text-red-100 hover:bg-red-500/30"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Tentar novamente
                  </button>
                </div>
              ) : services.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800 bg-[#18181b] p-6 text-center text-sm text-zinc-400">
                  Nenhum serviço disponível no momento.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {services.map((service) => {
                    const isSelected = service.id === selectedServiceId;
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => handleSelectService(service.id)}
                        className={`group relative flex min-h-[88px] w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition active:scale-[0.99] ${
                          isSelected
                            ? 'border-amber-500 bg-gradient-to-br from-amber-500/15 to-[#1e1e1e] shadow-amber'
                            : 'border-zinc-800 bg-[#1e1e1e] hover:border-zinc-700 hover:bg-[#232327]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <Scissors
                              className={`h-4 w-4 shrink-0 ${
                                isSelected ? 'text-amber-400' : 'text-zinc-500 group-hover:text-amber-400/80'
                              }`}
                            />
                            <span className="truncate text-[15px] font-bold text-zinc-50">
                              {service.name}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
                            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900/90 px-2 py-0.5">
                              <Clock className="h-3 w-3 text-amber-500/90" />
                              {formatDuration(service.duration_minutes)}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <span className="text-lg font-extrabold text-amber-400">
                            {formatCurrency(service.price)}
                          </span>
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                              isSelected
                                ? 'border-amber-400 bg-amber-500 text-black'
                                : 'border-zinc-700 bg-zinc-900/60 text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* PASSO 2: DATA */}
            <section ref={dateSectionRef} className="scroll-mt-32 space-y-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold ${
                    selectedService
                      ? 'bg-amber-500 text-black'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  2
                </span>
                <div>
                  <h2 className="text-lg font-bold text-zinc-50">
                    Escolha a data
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Próximos {SHOP_CONFIG.bookingDaysAhead} dias (domingos fechados)
                  </p>
                </div>
              </div>

              <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
                {dates.map((item) => {
                  const isSelected = item.key === selectedDate;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      disabled={!item.isOpen}
                      onClick={() => handleSelectDate(item.key)}
                      className={`flex w-[74px] shrink-0 flex-col items-center justify-center rounded-2xl border py-3 transition ${
                        !item.isOpen
                          ? 'cursor-not-allowed border-zinc-800/60 bg-[#141416] text-zinc-600 opacity-50'
                          : isSelected
                            ? 'border-amber-500 bg-amber-500 text-black shadow-amber'
                            : 'border-zinc-800 bg-[#1e1e1e] text-zinc-200 hover:border-amber-500/40 active:scale-95'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-semibold uppercase ${
                          isSelected ? 'text-black/80' : 'text-zinc-400'
                        }`}
                      >
                        {item.isToday ? 'Hoje' : item.weekdayShort}
                      </span>
                      <span className="mt-0.5 text-2xl font-extrabold leading-tight">
                        {item.dayNumber}
                      </span>
                      <span
                        className={`text-[10px] font-medium uppercase ${
                          isSelected ? 'text-black/75' : 'text-zinc-500'
                        }`}
                      >
                        {item.isOpen ? item.monthShort : 'Fech.'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* PASSO 3: HORÁRIO */}
            <section ref={timeSectionRef} className="scroll-mt-32 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold ${
                      selectedService && selectedDate
                        ? 'bg-amber-500 text-black'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    3
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-zinc-50">
                      Escolha o horário
                    </h2>
                    <p className="text-xs capitalize text-zinc-400">
                      {selectedDate ? formatDateLong(selectedDate) : 'Selecione uma data'}
                    </p>
                  </div>
                </div>

                {isSupabaseConfigured && (
                  <button
                    type="button"
                    onClick={() => fetchBusySlots(selectedDate)}
                    disabled={loadingSlots}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#18181b] px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-amber-500/40 hover:text-amber-300 disabled:opacity-50"
                    title="Atualizar horários disponíveis"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loadingSlots ? 'animate-spin' : ''}`}
                    />
                    Atualizar
                  </button>
                )}
              </div>

              {!selectedService ? (
                <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#18181b]/60 p-5 text-center text-sm text-zinc-400">
                  Selecione um serviço acima para ver os horários compatíveis.
                </div>
              ) : loadingSlots ? (
                <div className="flex items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-[#18181b] py-10 text-sm text-zinc-400">
                  <Spinner className="h-5 w-5 text-amber-400" />
                  Verificando agenda...
                </div>
              ) : slotsError ? (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-center text-sm text-red-200">
                  {slotsError}
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-zinc-800 bg-[#18181b] p-4">
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                    {evaluatedSlots.map((slot) => {
                      const isSelected = slot.time === selectedTime;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => handleSelectTime(slot.time)}
                          className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border text-sm font-bold transition ${
                            !slot.available
                              ? 'cursor-not-allowed border-zinc-800/70 bg-[#141416] text-zinc-600 line-through'
                              : isSelected
                                ? 'border-amber-400 bg-amber-500 text-black shadow-amber'
                                : 'border-zinc-700/80 bg-[#1e1e1e] text-zinc-100 hover:border-amber-500/60 hover:bg-amber-500/10 hover:text-amber-300 active:scale-95'
                          }`}
                          title={
                            slot.available
                              ? `Disponível às ${slot.time}`
                              : slot.reason === 'past'
                                ? 'Horário já passou'
                                : slot.reason === 'busy'
                                  ? 'Horário ocupado ou bloqueado'
                                  : 'Tempo insuficiente para o serviço escolhido'
                          }
                        >
                          {slot.time}
                        </button>
                      );
                    })}
                  </div>

                  {!hasAvailableSlot && (
                    <div className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-center text-sm text-amber-100">
                      <p>Não há mais horários livres para esta data.</p>
                      {nextOpenDateAfterSelected && (
                        <button
                          type="button"
                          onClick={() => handleSelectDate(nextOpenDateAfterSelected.key)}
                          className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-black hover:bg-amber-400"
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          Ver {nextOpenDateAfterSelected.weekdayFull} (
                          {nextOpenDateAfterSelected.dayNumber}/
                          {nextOpenDateAfterSelected.monthShort})
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-zinc-800/80 pt-3 text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm border border-zinc-600 bg-[#1e1e1e]" />
                      Disponível
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                      Selecionado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm border border-zinc-800 bg-[#141416]" />
                      Indisponível / ocupado
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* PASSO 4: DADOS E CONFIRMAÇÃO */}
            <section ref={detailsSectionRef} className="scroll-mt-32 space-y-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold ${
                    selectedService && selectedDate && selectedTime
                      ? 'bg-amber-500 text-black'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  4
                </span>
                <div>
                  <h2 className="text-lg font-bold text-zinc-50">
                    Seus dados e confirmação
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Rápido e sem precisar criar conta
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleSubmit}
                className="space-y-4 rounded-2xl border border-zinc-800 bg-[#18181b] p-4 sm:p-5"
              >
                {/* Resumo dinâmico */}
                {selectedService && selectedDate && selectedTime && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                    <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                      Resumo do seu horário
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-100">
                      <span className="font-semibold">
                        {selectedService.name} · {formatDuration(selectedService.duration_minutes)}
                      </span>
                      <span className="font-extrabold text-amber-400">
                        {formatCurrency(selectedService.price)}
                      </span>
                    </div>
                    <p className="mt-1 text-zinc-300">
                      {formatDateShort(selectedDate)} às{' '}
                      <strong className="text-white">{selectedTime}</strong>
                    </p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="customer-name"
                    className="block text-sm font-medium text-zinc-200"
                  >
                    Nome completo
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="customer-name"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="Ex: Carlos Eduardo Silva"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="h-12 w-full rounded-xl border border-zinc-700 bg-[#121214] pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="customer-phone"
                    className="block text-sm font-medium text-zinc-200"
                  >
                    WhatsApp
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="customer-phone"
                      type="tel"
                      inputMode="tel"
                      required
                      autoComplete="tel"
                      placeholder="(38) 99999-9999"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(maskPhoneBR(e.target.value))}
                      className="h-12 w-full rounded-xl border border-zinc-700 bg-[#121214] pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !isSupabaseConfigured ||
                    !selectedService ||
                    !selectedDate ||
                    !selectedTime
                  }
                  className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-600 to-amber-500 px-5 py-3.5 text-base font-extrabold text-black shadow-amber transition hover:from-amber-500 hover:to-amber-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
                >
                  {submitting ? (
                    <>
                      <Spinner className="h-5 w-5 text-black" />
                      Confirmando horário...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-5 w-5" />
                      Confirmar Agendamento
                    </>
                  )}
                </button>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
