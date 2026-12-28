/**
 * Lógica do site público e agendamento automático - Ratão do Corte
 */
import {
  BARBERSHOP,
  SCHEDULE,
  SERVICE_DESCRIPTIONS,
  DEMO_SERVICES,
} from './config.js';
import {
  supabase,
  isSupabaseConfigured,
  escapeHtml,
  formatCurrency,
  formatDuration,
  timeToMinutes,
  getTodayISO,
  addDaysISO,
  parseISODate,
  isDayOpen,
  formatDateLong,
  formatDateShort,
  generateDaySlots,
  maskPhoneBR,
  buildBarbershopWhatsAppUrl,
  refreshIcons,
  showToast,
  readDemoAppointments,
  writeDemoAppointments,
  readDemoBlockedSlots,
} from './supabase.js';

const state = {
  services: [],
  selectedService: null,
  selectedDate: null,
  selectedTime: null,
  bookedSlots: [], // [{ slot_time, duration_minutes }]
  blockedTimes: new Set(), // Set('HH:mm')
  loadingSlots: false,
  submitting: false,
};

const demoMode = !isSupabaseConfigured();

/* ============================================================
 * INICIALIZAÇÃO
 * ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  hydrateBrandDetails();
  setupNavigation();
  setupPhoneMask();
  setupEventListeners();

  if (demoMode) {
    document.getElementById('demo-mode-banner')?.classList.remove('hidden');
  }

  refreshIcons();
  await loadServices();
  renderDatesGrid();
  updateStepperUI();
  updateSummaryUI();
});

function hydrateBrandDetails() {
  const heroHours = document.getElementById('hero-hours-badge');
  const heroDesc = document.getElementById('hero-description');
  const street = document.getElementById('location-street');
  const city = document.getElementById('location-city');
  const ref = document.getElementById('location-ref');
  const hoursList = document.getElementById('location-hours-list');
  const mapsBtn = document.getElementById('maps-link-btn');
  const mapIframe = document.getElementById('location-map-iframe');
  const waBtn = document.getElementById('whatsapp-link-btn');
  const igBtn = document.getElementById('instagram-link-btn');
  const footerWa = document.getElementById('footer-whatsapp');
  const footerWaText = document.getElementById('footer-whatsapp-text');
  const footerIg = document.getElementById('footer-instagram');
  const footerIgText = document.getElementById('footer-instagram-text');
  const yearEl = document.getElementById('current-year');

  if (heroHours) heroHours.textContent = BARBERSHOP.hoursSummary;
  if (heroDesc) heroDesc.textContent = BARBERSHOP.description;
  if (street) street.textContent = BARBERSHOP.address.street;
  if (city) city.textContent = `${BARBERSHOP.address.cityState} • ${BARBERSHOP.address.zip}`;
  if (ref) ref.textContent = BARBERSHOP.address.reference;
  if (mapsBtn) mapsBtn.href = BARBERSHOP.address.googleMapsUrl;
  if (mapIframe && BARBERSHOP.address.googleMapsEmbedUrl) {
    mapIframe.src = BARBERSHOP.address.googleMapsEmbedUrl;
  }

  const waDirectUrl = `https://wa.me/${BARBERSHOP.whatsappNumber}`;
  if (waBtn) waBtn.href = waDirectUrl;
  if (igBtn) igBtn.href = BARBERSHOP.instagramUrl;
  if (footerWa) footerWa.href = waDirectUrl;
  if (footerWaText) footerWaText.textContent = BARBERSHOP.whatsappDisplay;
  if (footerIg) footerIg.href = BARBERSHOP.instagramUrl;
  if (footerIgText) footerIgText.textContent = BARBERSHOP.instagramHandle;
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  if (hoursList && Array.isArray(BARBERSHOP.hoursTable)) {
    hoursList.innerHTML = BARBERSHOP.hoursTable
      .map(
        (item) => `
          <li class="flex flex-wrap justify-between gap-2 text-zinc-400">
            <span>${escapeHtml(item.days)}</span>
            <span class="${item.hours.toLowerCase().includes('fechado') ? 'text-zinc-500' : 'text-zinc-200 font-medium'}">${escapeHtml(item.hours)}</span>
          </li>
        `
      )
      .join('');
  }
}

function setupNavigation() {
  const header = document.getElementById('main-header');
  const menuBtn = document.getElementById('mobile-menu-btn');
  const mobileMenu = document.getElementById('mobile-menu');
  const menuIcon = document.getElementById('mobile-menu-icon');

  const onScroll = () => {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 24);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  if (menuBtn && mobileMenu) {
    menuBtn.addEventListener('click', () => {
      const isOpen = !mobileMenu.classList.contains('hidden');
      mobileMenu.classList.toggle('hidden', isOpen);
      menuBtn.setAttribute('aria-expanded', String(!isOpen));
      if (menuIcon) {
        menuIcon.setAttribute('data-lucide', isOpen ? 'menu' : 'x');
        refreshIcons();
      }
    });

    document.querySelectorAll('.mobile-nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
        menuBtn.setAttribute('aria-expanded', 'false');
        if (menuIcon) {
          menuIcon.setAttribute('data-lucide', 'menu');
          refreshIcons();
        }
      });
    });
  }
}

function setupPhoneMask() {
  const phoneInput = document.getElementById('customer-phone');
  if (!phoneInput) return;

  phoneInput.addEventListener('input', (e) => {
    const masked = maskPhoneBR(e.target.value);
    e.target.value = masked;
  });
}

function setupEventListeners() {
  const refreshBtn = document.getElementById('refresh-slots-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      if (!state.selectedDate || !state.selectedService) return;
      await fetchAndRenderSlots(state.selectedDate);
      showToast('Horários atualizados.', 'info');
    });
  }

  const form = document.getElementById('booking-form');
  if (form) {
    form.addEventListener('submit', handleBookingSubmit);
  }

  const newBookingBtn = document.getElementById('new-booking-btn');
  if (newBookingBtn) {
    newBookingBtn.addEventListener('click', resetBookingFlow);
  }
}

/* ============================================================
 * CARREGAMENTO E RENDERIZAÇÃO DE SERVIÇOS
 * ============================================================ */
async function loadServices() {
  const showcaseGrid = document.getElementById('services-showcase-grid');
  const bookingGrid = document.getElementById('booking-services-grid');

  try {
    if (demoMode) {
      state.services = DEMO_SERVICES.filter((s) => s.active);
    } else {
      const { data, error } = await supabase
        .from('services')
        .select('id, name, duration_minutes, price, active')
        .eq('active', true)
        .order('price', { ascending: true });

      if (error) throw error;
      // Ordenação lógica dos serviços no catálogo e na agenda
      const orderHint = [
        'corte',
        'barba',
        'corte + sobrancelha + bigode',
        'corte + barba',
        'pigmentação simples',
        'pigmentação completa',
        'relaxamento simples',
        'relaxamento completo',
        'luzes simples',
        'luzes completa',
        'nevou simples',
        'nevou completo',
        'plano mensal',
      ];
      state.services = (data || []).sort((a, b) => {
        const ia = orderHint.indexOf(a.name.trim().toLowerCase());
        const ib = orderHint.indexOf(b.name.trim().toLowerCase());
        if (ia === -1 && ib === -1) return Number(a.price) - Number(b.price);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      });
    }

    if (state.services.length === 0) {
      const emptyMsg =
        '<div class="col-span-full py-10 text-center text-zinc-400 text-sm">Nenhum serviço ativo cadastrado no momento.</div>';
      if (showcaseGrid) showcaseGrid.innerHTML = emptyMsg;
      if (bookingGrid) bookingGrid.innerHTML = emptyMsg;
      return;
    }

    renderServicesShowcase();
    renderBookingServices();
    refreshIcons();
  } catch (err) {
    console.error('Erro ao carregar serviços:', err);
    const errHtml = `
      <div class="col-span-full py-8 px-4 text-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 text-sm">
        Não foi possível carregar os serviços do banco de dados. Verifique a conexão e as chaves em <code>js/config.js</code>.
      </div>
    `;
    if (showcaseGrid) showcaseGrid.innerHTML = errHtml;
    if (bookingGrid) bookingGrid.innerHTML = errHtml;
  }
}

function getServiceDescription(name) {
  const key = String(name || '').trim().toLowerCase();
  return (
    SERVICE_DESCRIPTIONS[key] ||
    'Atendimento personalizado com acabamento profissional e horário reservado.'
  );
}

function renderServicesShowcase() {
  const container = document.getElementById('services-showcase-grid');
  if (!container) return;

  container.innerHTML = state.services
    .map((service) => {
      const isMonthly = service.name.trim().toLowerCase() === 'plano mensal';
      if (isMonthly) {
        return `
          <article class="sm:col-span-2 lg:col-span-3 group relative bg-gradient-to-r from-amber-500/15 via-[#1e1e1e] to-[#18181b] border border-amber-500/40 hover:border-amber-400 rounded-xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-6 transition-all duration-200">
            <div class="flex items-start gap-4">
              <div class="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                <i data-lucide="crown" class="w-6 h-6 text-amber-400"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2 mb-1.5">
                  <span class="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-950 bg-amber-500 px-2 py-0.5 rounded">Destaque</span>
                  <span class="inline-flex items-center gap-1 text-xs font-medium text-amber-300/90">
                    <i data-lucide="clock" class="w-3 h-3"></i>
                    ${escapeHtml(formatDuration(service.duration_minutes))}
                  </span>
                </div>
                <h3 class="font-display text-2xl font-bold text-white mb-1">
                  ${escapeHtml(service.name)}
                </h3>
                <p class="text-sm text-zinc-300 leading-relaxed max-w-2xl">
                  ${escapeHtml(getServiceDescription(service.name))}
                </p>
              </div>
            </div>

            <div class="flex items-center justify-between md:justify-end gap-5 shrink-0 pt-4 md:pt-0 border-t md:border-t-0 border-white/10">
              <span class="font-display text-3xl font-bold text-amber-400 whitespace-nowrap">
                ${escapeHtml(formatCurrency(service.price))}
              </span>
              <button
                type="button"
                data-showcase-service-id="${escapeHtml(service.id)}"
                class="text-sm font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 px-5 py-2.5 rounded-lg transition-colors whitespace-nowrap"
              >
                Agendar
              </button>
            </div>
          </article>
        `;
      }

      return `
        <article class="group bg-[#18181b] border border-white/10 hover:border-amber-500/50 rounded-xl p-6 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5">
          <div>
            <div class="flex items-start justify-between gap-3 mb-4">
              <div class="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                <i data-lucide="scissors" class="w-5 h-5 text-amber-500 -rotate-45"></i>
              </div>
              <span class="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 bg-zinc-900 border border-white/5 px-2.5 py-1 rounded-full">
                <i data-lucide="clock" class="w-3 h-3 text-amber-500"></i>
                ${escapeHtml(formatDuration(service.duration_minutes))}
              </span>
            </div>

            <h3 class="font-display text-xl font-bold text-white mb-2 group-hover:text-amber-400 transition-colors">
              ${escapeHtml(service.name)}
            </h3>
            <p class="text-sm text-zinc-400 leading-relaxed mb-6">
              ${escapeHtml(getServiceDescription(service.name))}
            </p>
          </div>

          <div class="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
            <span class="font-display text-2xl font-bold text-amber-500">
              ${escapeHtml(formatCurrency(service.price))}
            </span>
            <button
              type="button"
              data-showcase-service-id="${escapeHtml(service.id)}"
              class="text-xs font-semibold text-zinc-200 group-hover:text-zinc-950 bg-zinc-800 group-hover:bg-amber-500 px-3.5 py-2 rounded-md transition-colors"
            >
              Agendar
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('[data-showcase-service-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const serviceId = btn.getAttribute('data-showcase-service-id');
      selectService(serviceId);
      document.getElementById('agendar')?.scrollIntoView({ behavior: 'smooth' });
    });
  });
}

function renderBookingServices() {
  const container = document.getElementById('booking-services-grid');
  if (!container) return;

  container.innerHTML = state.services
    .map((service) => {
      const isSelected = state.selectedService?.id === service.id;
      const isMonthly = service.name.trim().toLowerCase() === 'plano mensal';
      const description = SERVICE_DESCRIPTIONS[service.name.trim().toLowerCase()] || '';
      return `
        <button
          type="button"
          data-booking-service-id="${escapeHtml(service.id)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
          class="card-selectable ${isSelected ? 'is-selected' : ''} ${isMonthly ? 'sm:col-span-2' : ''} text-left rounded-xl p-4 sm:p-5 w-full flex flex-col justify-between gap-3"
        >
          <div class="flex items-start justify-between gap-3 w-full">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="block text-base font-semibold text-white">
                  ${escapeHtml(service.name)}
                </span>
                ${isMonthly ? '<span class="text-[10px] font-bold uppercase tracking-wider text-zinc-950 bg-amber-500 px-1.5 py-0.5 rounded">Plano</span>' : ''}
              </div>
              ${description ? `<span class="block text-xs text-zinc-400 leading-relaxed mt-1">${escapeHtml(description)}</span>` : ''}
              <span class="inline-flex items-center gap-1.5 text-xs text-zinc-400 mt-1.5">
                <i data-lucide="clock" class="w-3.5 h-3.5 text-amber-500/80"></i>
                Duração: ${escapeHtml(formatDuration(service.duration_minutes))}
              </span>
            </div>
            <span class="w-5 h-5 rounded-full border ${isSelected ? 'border-amber-500 bg-amber-500 text-zinc-950' : 'border-zinc-600'} flex items-center justify-center shrink-0 mt-0.5">
              ${isSelected ? '<i data-lucide="check" class="w-3.5 h-3.5 stroke-[3]"></i>' : ''}
            </span>
          </div>

          <div class="flex items-center justify-between w-full pt-2 border-t border-white/5">
            <span class="text-xs text-zinc-500">Valor do serviço</span>
            <span class="font-display text-lg font-bold text-amber-500">
              ${escapeHtml(formatCurrency(service.price))}
            </span>
          </div>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-booking-service-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectService(btn.getAttribute('data-booking-service-id'));
    });
  });

  refreshIcons();
}

function selectService(serviceId) {
  const found = state.services.find((s) => String(s.id) === String(serviceId));
  if (!found) return;

  const previousDuration = state.selectedService?.duration_minutes;
  state.selectedService = found;

  // Se o serviço mudou de duração, o horário selecionado pode deixar de caber
  if (state.selectedTime && previousDuration !== found.duration_minutes) {
    state.selectedTime = null;
  }

  renderBookingServices();
  unlockStep('step-2-card', 'step-2-badge', true);

  const s1Status = document.getElementById('step-1-status');
  if (s1Status) {
    s1Status.textContent = found.name;
    s1Status.className = 'text-xs font-medium text-amber-400';
  }

  // Se já existe uma data selecionada, revalida os horários para a nova duração
  if (state.selectedDate) {
    fetchAndRenderSlots(state.selectedDate);
  }

  updateStepperUI();
  updateSummaryUI();
}

/* ============================================================
 * PASSO 2: SELEÇÃO DE DATA (PRÓXIMOS 14 DIAS)
 * ============================================================ */
function renderDatesGrid() {
  const container = document.getElementById('booking-dates-grid');
  if (!container) return;

  const todayISO = getTodayISO();
  const days = [];

  for (let i = 0; i < SCHEDULE.daysAhead; i++) {
    const iso = addDaysISO(todayISO, i);
    const d = parseISODate(iso);
    const open = isDayOpen(iso);
    const weekday = d
      .toLocaleDateString('pt-BR', { weekday: 'short' })
      .replace('.', '')
      .toUpperCase();
    const dayNum = String(d.getDate()).padStart(2, '0');
    const monthShort = d
      .toLocaleDateString('pt-BR', { month: 'short' })
      .replace('.', '')
      .toUpperCase();

    days.push({ iso, weekday, dayNum, monthShort, open, isToday: i === 0 });
  }

  container.innerHTML = days
    .map((day) => {
      const isSelected = state.selectedDate === day.iso;
      if (!day.open) {
        return `
          <button
            type="button"
            disabled
            class="rounded-lg border border-white/5 bg-zinc-900/40 px-2 py-3 text-center opacity-40 cursor-not-allowed"
            title="Barbearia fechada neste dia"
          >
            <span class="block text-[10px] font-semibold tracking-wider text-zinc-500">${day.weekday}</span>
            <span class="block text-lg font-bold text-zinc-500 my-0.5">${day.dayNum}</span>
            <span class="block text-[10px] uppercase text-red-400/80 font-medium">Fechado</span>
          </button>
        `;
      }

      return `
        <button
          type="button"
          data-booking-date="${day.iso}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
          class="card-selectable ${isSelected ? 'is-selected' : ''} rounded-lg px-2 py-3 text-center"
        >
          <span class="block text-[10px] font-semibold tracking-wider ${isSelected ? 'text-amber-400' : 'text-zinc-400'}">
            ${day.isToday ? 'HOJE' : day.weekday}
          </span>
          <span class="block text-lg font-bold text-white my-0.5">${day.dayNum}</span>
          <span class="block text-[10px] text-zinc-500 font-medium">${day.monthShort}</span>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-booking-date]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const dateISO = btn.getAttribute('data-booking-date');
      await selectDate(dateISO);
    });
  });
}

async function selectDate(dateISO) {
  state.selectedDate = dateISO;
  state.selectedTime = null;

  renderDatesGrid();
  unlockStep('step-3-card', 'step-3-badge', true);
  unlockStep('step-4-card', 'step-4-badge', false);

  updateStepperUI();
  updateSummaryUI();

  await fetchAndRenderSlots(dateISO);
}

/* ============================================================
 * PASSO 3: CONSULTA E GRADE DE HORÁRIOS DISPONÍVEIS
 * ============================================================ */
async function fetchAndRenderSlots(dateISO) {
  const area = document.getElementById('booking-slots-area');
  if (!area || !dateISO) return;

  state.loadingSlots = true;
  area.innerHTML = `
    <div class="py-10 flex items-center justify-center gap-3 text-sm text-zinc-400">
      <i data-lucide="loader-2" class="w-5 h-5 text-amber-500 animate-spin"></i>
      Consultando disponibilidade para ${escapeHtml(formatDateShort(dateISO))}...
    </div>
  `;
  refreshIcons();

  try {
    if (demoMode) {
      const demoApps = readDemoAppointments().filter(
        (a) => a.date === dateISO && a.status !== 'cancelled'
      );
      state.bookedSlots = demoApps.map((a) => {
        const svc = state.services.find((s) => String(s.id) === String(a.service_id));
        return {
          slot_time: a.time,
          duration_minutes: Number(svc?.duration_minutes || a.duration_minutes || 30),
        };
      });

      const demoBlocked = readDemoBlockedSlots().filter((b) => b.date === dateISO);
      state.blockedTimes = new Set(demoBlocked.map((b) => b.time.slice(0, 5)));
    } else {
      // Consulta segura via RPC (não expõe nome nem telefone dos clientes)
      const [bookedRes, blockedRes] = await Promise.all([
        supabase.rpc('get_booked_slots', { p_date: dateISO }),
        supabase.from('blocked_slots').select('date, time').eq('date', dateISO),
      ]);

      if (bookedRes.error) throw bookedRes.error;
      if (blockedRes.error) throw blockedRes.error;

      state.bookedSlots = (bookedRes.data || []).map((row) => ({
        slot_time: String(row.slot_time).slice(0, 5),
        duration_minutes: Number(row.duration_minutes || 30),
      }));

      state.blockedTimes = new Set(
        (blockedRes.data || []).map((row) => String(row.time).slice(0, 5))
      );
    }

    // Se o horário que estava selecionado ficou ocupado após atualizar, limpa
    if (state.selectedTime) {
      const check = evaluateSlotAvailability(dateISO, state.selectedTime);
      if (!check.available) {
        state.selectedTime = null;
        unlockStep('step-4-card', 'step-4-badge', false);
        updateSummaryUI();
      }
    }

    renderSlotsGrid(dateISO);
  } catch (err) {
    console.error('Erro ao buscar horários:', err);
    area.innerHTML = `
      <div class="py-6 px-4 text-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 text-sm">
        Erro ao consultar os horários disponíveis. Clique em "Atualizar horários" para tentar novamente.
      </div>
    `;
  } finally {
    state.loadingSlots = false;
  }
}

function evaluateSlotAvailability(dateISO, timeStr) {
  const duration = Number(state.selectedService?.duration_minutes || SCHEDULE.slotIntervalMinutes);
  const candStart = timeToMinutes(timeStr);
  const candEnd = candStart + duration;
  const closeMin = timeToMinutes(SCHEDULE.endTime);

  // 1) Verifica se já passou (somente para a data de hoje)
  if (dateISO === getTodayISO()) {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (candStart < nowMin + SCHEDULE.minLeadMinutes) {
      return { available: false, reason: 'past', label: 'Encerrado' };
    }
  }

  // 2) Verifica se ultrapassa o horário de fechamento
  if (candEnd > closeMin) {
    return { available: false, reason: 'closing', label: 'Indisp.' };
  }

  // 3) Verifica se invade a pausa de almoço configurada
  if (SCHEDULE.lunchBreak?.enabled) {
    const lunchStart = timeToMinutes(SCHEDULE.lunchBreak.start);
    const lunchEnd = timeToMinutes(SCHEDULE.lunchBreak.end);
    if (candStart < lunchEnd && candEnd > lunchStart) {
      return { available: false, reason: 'lunch', label: 'Almoço' };
    }
  }

  // 4) Verifica conflito com horários bloqueados pelo barbeiro
  for (const blockedTime of state.blockedTimes) {
    const blkStart = timeToMinutes(blockedTime);
    const blkEnd = blkStart + SCHEDULE.slotIntervalMinutes;
    if (candStart < blkEnd && candEnd > blkStart) {
      return { available: false, reason: 'blocked', label: 'Bloqueado' };
    }
  }

  // 5) Verifica conflito com agendamentos já existentes
  for (const booked of state.bookedSlots) {
    const bStart = timeToMinutes(booked.slot_time);
    const bEnd = bStart + Number(booked.duration_minutes || 30);
    if (candStart < bEnd && candEnd > bStart) {
      return { available: false, reason: 'booked', label: 'Ocupado' };
    }
  }

  return { available: true, reason: 'free', label: 'Livre' };
}

function renderSlotsGrid(dateISO) {
  const area = document.getElementById('booking-slots-area');
  if (!area) return;

  const allSlots = generateDaySlots().map((time) => ({
    time,
    ...evaluateSlotAvailability(dateISO, time),
  }));

  // Oculta horários que já passaram no dia de hoje para manter a grade limpa
  const visibleSlots = allSlots.filter((s) => s.reason !== 'past');
  const availableCount = visibleSlots.filter((s) => s.available).length;

  if (visibleSlots.length === 0 || availableCount === 0) {
    area.innerHTML = `
      <div class="py-8 px-4 text-center rounded-xl border border-white/10 bg-[#121214]">
        <i data-lucide="calendar-x" class="w-8 h-8 text-zinc-500 mx-auto mb-3"></i>
        <p class="text-sm font-medium text-zinc-200 mb-1">
          Não há horários disponíveis para ${escapeHtml(formatDateShort(dateISO))}.
        </p>
        <p class="text-xs text-zinc-500">
          Por favor, selecione outra data no passo 2.
        </p>
      </div>
    `;
    refreshIcons();
    return;
  }

  const morning = visibleSlots.filter((s) => timeToMinutes(s.time) < 12 * 60);
  const afternoon = visibleSlots.filter((s) => timeToMinutes(s.time) >= 12 * 60);

  const renderGroup = (title, icon, items) => {
    if (items.length === 0) return '';
    return `
      <div>
        <div class="flex items-center gap-2 mb-3">
          <i data-lucide="${icon}" class="w-4 h-4 text-amber-500/80"></i>
          <h4 class="text-xs font-semibold uppercase tracking-wider text-zinc-400">${title}</h4>
        </div>
        <div class="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
          ${items
            .map((slot) => {
              const isSelected = state.selectedTime === slot.time;
              if (!slot.available) {
                return `
                  <button
                    type="button"
                    disabled
                    class="rounded-lg border border-white/5 bg-zinc-900/50 py-2.5 px-2 text-center opacity-45 cursor-not-allowed"
                    title="Horário indisponível (${escapeHtml(slot.label)})"
                  >
                    <span class="block text-sm font-medium text-zinc-500 line-through">${slot.time}</span>
                    <span class="block text-[10px] text-zinc-600 mt-0.5">${escapeHtml(slot.label)}</span>
                  </button>
                `;
              }

              return `
                <button
                  type="button"
                  data-booking-time="${slot.time}"
                  aria-pressed="${isSelected ? 'true' : 'false'}"
                  class="card-selectable ${isSelected ? 'is-selected' : ''} rounded-lg py-2.5 px-2 text-center"
                >
                  <span class="block text-sm font-semibold ${isSelected ? 'text-amber-400' : 'text-white'}">${slot.time}</span>
                  <span class="block text-[10px] ${isSelected ? 'text-amber-500/90' : 'text-emerald-400/80'} mt-0.5">
                    ${isSelected ? 'Selecionado' : 'Disponível'}
                  </span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  };

  area.innerHTML = `
    <div class="space-y-6">
      ${renderGroup('Manhã', 'sun', morning)}
      ${renderGroup('Tarde / Noite', 'sunset', afternoon)}
      <div class="pt-3 border-t border-white/5 flex flex-wrap items-center gap-4 text-xs text-zinc-500">
        <span class="inline-flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-sm bg-emerald-400/70"></span>
          ${availableCount} horário${availableCount === 1 ? '' : 's'} livre${availableCount === 1 ? '' : 's'}
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-sm bg-zinc-700"></span>
          Ocupado / Bloqueado
        </span>
      </div>
    </div>
  `;

  area.querySelectorAll('[data-booking-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectTime(btn.getAttribute('data-booking-time'));
    });
  });

  refreshIcons();
}

function selectTime(timeStr) {
  state.selectedTime = timeStr;
  if (state.selectedDate) {
    renderSlotsGrid(state.selectedDate);
  }
  unlockStep('step-4-card', 'step-4-badge', true);
  updateStepperUI();
  updateSummaryUI();

  // Foca suavemente no campo de nome para acelerar o preenchimento
  const nameInput = document.getElementById('customer-name');
  if (nameInput && !nameInput.value) {
    setTimeout(() => {
      document.getElementById('step-4-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }
}

/* ============================================================
 * PASSO 4: ENVIO DO AGENDAMENTO E CONFIRMAÇÃO
 * ============================================================ */
async function handleBookingSubmit(event) {
  event.preventDefault();
  if (state.submitting) return;

  const formError = document.getElementById('booking-form-error');
  const submitBtn = document.getElementById('booking-submit-btn');
  const nameInput = document.getElementById('customer-name');
  const phoneInput = document.getElementById('customer-phone');

  const showError = (msg) => {
    if (!formError) return;
    formError.textContent = msg;
    formError.classList.remove('hidden');
  };
  const clearError = () => {
    if (!formError) return;
    formError.textContent = '';
    formError.classList.add('hidden');
  };

  clearError();

  if (!state.selectedService || !state.selectedDate || !state.selectedTime) {
    showError('Selecione o serviço, a data e o horário antes de confirmar.');
    return;
  }

  const customerName = nameInput?.value.trim() || '';
  const customerPhone = phoneInput?.value.trim() || '';
  const phoneDigits = customerPhone.replace(/\D/g, '');

  if (customerName.length < 2) {
    showError('Por favor, informe seu nome completo.');
    nameInput?.focus();
    return;
  }

  if (phoneDigits.length < 10) {
    showError('Por favor, informe um número de WhatsApp válido com DDD.');
    phoneInput?.focus();
    return;
  }

  // Revalida se o horário não passou enquanto o cliente preenchia o formulário
  const check = evaluateSlotAvailability(state.selectedDate, state.selectedTime);
  if (!check.available) {
    showError('Este horário não está mais disponível. Selecione outro horário na grade acima.');
    state.selectedTime = null;
    await fetchAndRenderSlots(state.selectedDate);
    updateSummaryUI();
    return;
  }

  state.submitting = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `
      <i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>
      Confirmando...
    `;
    refreshIcons();
  }

  try {
    const payload = {
      service_id: state.selectedService.id,
      customer_name: customerName,
      customer_phone: maskPhoneBR(customerPhone),
      date: state.selectedDate,
      time: state.selectedTime,
      status: 'scheduled',
    };

    if (demoMode) {
      const existing = readDemoAppointments();
      const conflict = existing.some(
        (a) =>
          a.date === payload.date &&
          a.time === payload.time &&
          a.status !== 'cancelled'
      );
      if (conflict) {
        const err = new Error('Horário já reservado.');
        err.code = '23505';
        throw err;
      }

      existing.push({
        id: `demo-${Date.now()}`,
        ...payload,
        duration_minutes: state.selectedService.duration_minutes,
        created_at: new Date().toISOString(),
      });
      writeDemoAppointments(existing);
    } else {
      // Importante: não encadeamos .select() pois o usuário anônimo não tem
      // permissão de SELECT na tabela appointments (proteção de privacidade RLS).
      const { error } = await supabase.from('appointments').insert(payload);
      if (error) throw error;
    }

    showConfirmationScreen({
      name: payload.customer_name,
      phone: payload.customer_phone,
      service: state.selectedService,
      date: payload.date,
      time: payload.time,
    });

    showToast('Horário agendado com sucesso!', 'success');
  } catch (err) {
    console.error('Erro ao salvar agendamento:', err);
    if (err?.code === '23505') {
      showError(
        'Este horário acabou de ser reservado por outro cliente. Por favor, escolha outro horário.'
      );
      state.selectedTime = null;
      unlockStep('step-4-card', 'step-4-badge', false);
      await fetchAndRenderSlots(state.selectedDate);
      updateStepperUI();
      updateSummaryUI();
    } else {
      showError(
        'Não foi possível concluir seu agendamento agora. Tente novamente em instantes ou chame no WhatsApp.'
      );
    }
  } finally {
    state.submitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `
        <i data-lucide="check" class="w-4 h-4"></i>
        Confirmar Agendamento
      `;
      refreshIcons();
    }
  }
}

function showConfirmationScreen({ name, phone, service, date, time }) {
  const flow = document.getElementById('booking-flow-container');
  const stepper = document.getElementById('booking-stepper');
  const confirmation = document.getElementById('booking-confirmation');

  document.getElementById('confirm-name').textContent = name;
  document.getElementById('confirm-phone').textContent = phone;
  document.getElementById('confirm-service').textContent =
    `${service.name} (${formatDuration(service.duration_minutes)})`;
  document.getElementById('confirm-date').textContent = formatDateLong(date);
  document.getElementById('confirm-time').textContent = time;
  document.getElementById('confirm-price').textContent = formatCurrency(service.price);

  const waMessage = [
    `Olá, ${BARBERSHOP.name}! Acabei de agendar um horário pelo site:`,
    '',
    `• *Cliente:* ${name}`,
    `• *WhatsApp:* ${phone}`,
    `• *Serviço:* ${service.name} (${formatCurrency(service.price)})`,
    `• *Data:* ${formatDateLong(date)} (${formatDateShort(date)})`,
    `• *Horário:* ${time}`,
    '',
    'Aguardo confirmação. Obrigado!',
  ].join('\n');

  const waBtn = document.getElementById('confirm-whatsapp-btn');
  if (waBtn) {
    waBtn.href = buildBarbershopWhatsAppUrl(waMessage);
  }

  flow?.classList.add('hidden');
  stepper?.classList.add('hidden');
  confirmation?.classList.remove('hidden');

  refreshIcons();
  document.getElementById('agendar')?.scrollIntoView({ behavior: 'smooth' });
}

function resetBookingFlow() {
  state.selectedService = null;
  state.selectedDate = null;
  state.selectedTime = null;
  state.bookedSlots = [];
  state.blockedTimes = new Set();

  const form = document.getElementById('booking-form');
  form?.reset();
  document.getElementById('booking-form-error')?.classList.add('hidden');

  const s1Status = document.getElementById('step-1-status');
  if (s1Status) {
    s1Status.textContent = 'Obrigatório';
    s1Status.className = 'text-xs text-zinc-500';
  }

  document.getElementById('booking-slots-area').innerHTML = `
    <p class="text-sm text-zinc-500 py-6 text-center">
      Selecione um serviço e uma data para consultar os horários disponíveis.
    </p>
  `;

  unlockStep('step-2-card', 'step-2-badge', false);
  unlockStep('step-3-card', 'step-3-badge', false);
  unlockStep('step-4-card', 'step-4-badge', false);

  renderBookingServices();
  renderDatesGrid();
  updateStepperUI();
  updateSummaryUI();

  document.getElementById('booking-confirmation')?.classList.add('hidden');
  document.getElementById('booking-flow-container')?.classList.remove('hidden');
  document.getElementById('booking-stepper')?.classList.remove('hidden');

  document.getElementById('agendar')?.scrollIntoView({ behavior: 'smooth' });
}

/* ============================================================
 * HELPERS VISUAIS DOS PASSOS E RESUMO
 * ============================================================ */
function unlockStep(cardId, badgeId, enabled) {
  const card = document.getElementById(cardId);
  const badge = document.getElementById(badgeId);
  if (!card) return;

  card.classList.toggle('opacity-50', !enabled);
  card.classList.toggle('pointer-events-none', !enabled);
  card.setAttribute('aria-disabled', String(!enabled));

  if (badge) {
    badge.className = enabled
      ? 'w-7 h-7 rounded-full bg-amber-500 text-zinc-950 text-xs font-bold flex items-center justify-center'
      : 'w-7 h-7 rounded-full bg-zinc-800 text-zinc-400 text-xs font-bold flex items-center justify-center';
  }
}

function updateStepperUI() {
  const completedSteps = {
    1: Boolean(state.selectedService),
    2: Boolean(state.selectedDate),
    3: Boolean(state.selectedTime),
    4: false,
  };

  let activeStep = 1;
  if (state.selectedService && !state.selectedDate) activeStep = 2;
  else if (state.selectedService && state.selectedDate && !state.selectedTime) activeStep = 3;
  else if (state.selectedService && state.selectedDate && state.selectedTime) activeStep = 4;

  document.querySelectorAll('[data-step-indicator]').forEach((el) => {
    const step = Number(el.getAttribute('data-step-indicator'));
    const numEl = el.querySelector('.step-num');
    const textEl = el.querySelector('span:last-child');

    if (step === activeStep) {
      el.className = 'step-pill flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-amber-500/70 bg-[#1e1e1e]';
      if (numEl) {
        numEl.className = 'step-num w-6 h-6 rounded-full bg-amber-500 text-zinc-950 text-xs font-bold flex items-center justify-center shrink-0';
        numEl.textContent = String(step);
      }
      if (textEl) textEl.className = 'text-xs sm:text-sm font-semibold text-white truncate';
    } else if (completedSteps[step]) {
      el.className = 'step-pill flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10';
      if (numEl) {
        numEl.className = 'step-num w-6 h-6 rounded-full bg-amber-500/25 text-amber-400 text-xs font-bold flex items-center justify-center shrink-0';
        numEl.innerHTML = '<i data-lucide="check" class="w-3.5 h-3.5"></i>';
      }
      if (textEl) textEl.className = 'text-xs sm:text-sm font-medium text-amber-200 truncate';
    } else {
      el.className = 'step-pill flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#18181b]';
      if (numEl) {
        numEl.className = 'step-num w-6 h-6 rounded-full bg-zinc-800 text-zinc-400 text-xs font-bold flex items-center justify-center shrink-0';
        numEl.textContent = String(step);
      }
      if (textEl) textEl.className = 'text-xs sm:text-sm font-medium text-zinc-400 truncate';
    }
  });

  refreshIcons();
}

function updateSummaryUI() {
  const sService = document.getElementById('summary-service');
  const sDuration = document.getElementById('summary-duration');
  const sDate = document.getElementById('summary-date');
  const sTime = document.getElementById('summary-time');
  const sPrice = document.getElementById('summary-price');

  if (sService) {
    sService.textContent = state.selectedService ? state.selectedService.name : 'Não selecionado';
    sService.className = state.selectedService
      ? 'text-right font-semibold text-white'
      : 'text-right font-medium text-zinc-500';
  }
  if (sDuration) {
    sDuration.textContent = state.selectedService
      ? formatDuration(state.selectedService.duration_minutes)
      : '—';
    sDuration.className = state.selectedService
      ? 'text-right font-medium text-zinc-200'
      : 'text-right font-medium text-zinc-500';
  }
  if (sDate) {
    sDate.textContent = state.selectedDate ? formatDateShort(state.selectedDate) : 'Não selecionada';
    sDate.className = state.selectedDate
      ? 'text-right font-medium text-white'
      : 'text-right font-medium text-zinc-500';
  }
  if (sTime) {
    sTime.textContent = state.selectedTime || 'Não selecionado';
    sTime.className = state.selectedTime
      ? 'text-right font-bold text-amber-400'
      : 'text-right font-medium text-zinc-500';
  }
  if (sPrice) {
    sPrice.textContent = state.selectedService
      ? formatCurrency(state.selectedService.price)
      : 'R$ 0,00';
  }
}
