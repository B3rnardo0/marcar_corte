/**
 * Lógica do painel administrativo e autenticação do barbeiro - Ratão do Corte
 */
import { BARBERSHOP, DEMO_SERVICES, SCHEDULE } from './config.js';
import {
  supabase,
  isSupabaseConfigured,
  escapeHtml,
  formatCurrency,
  formatDuration,
  timeToMinutes,
  getTodayISO,
  addDaysISO,
  formatDateLong,
  formatDateShort,
  generateDaySlots,
  buildCustomerWhatsAppUrl,
  refreshIcons,
  showToast,
  readDemoAppointments,
  writeDemoAppointments,
  readDemoBlockedSlots,
  writeDemoBlockedSlots,
} from './supabase.js';

const DEMO_SESSION_KEY = 'ratao_demo_admin_session';

const state = {
  demoMode: !isSupabaseConfigured(),
  user: null,
  selectedDate: getTodayISO(),
  statusFilter: 'all',
  servicesMap: new Map(), // id -> service
  appointments: [],
  blockedSlots: [], // [{ id, date, time, reason }]
  loadingData: false,
  confirmResolver: null,
};

/* ============================================================
 * INICIALIZAÇÃO E AUTENTICAÇÃO
 * ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  refreshIcons();

  if (state.demoMode) {
    // Pré-carrega serviços de demonstração
    DEMO_SERVICES.forEach((s) => state.servicesMap.set(String(s.id), s));

    const hasDemoSession = sessionStorage.getItem(DEMO_SESSION_KEY) === '1';
    if (hasDemoSession) {
      state.user = { email: 'modo-demonstracao@local' };
      showDashboardView();
      await loadDashboardData();
    } else {
      showLoginView();
    }
    return;
  }

  // Sessão real via Supabase Auth
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;

    if (data?.session?.user) {
      state.user = data.session.user;
      showDashboardView();
      await loadServicesMap();
      await loadDashboardData();
    } else {
      showLoginView();
    }

    supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT' || !session?.user) {
        state.user = null;
        showLoginView();
      } else if (event === 'SIGNED_IN') {
        state.user = session.user;
        showDashboardView();
        await loadServicesMap();
        await loadDashboardData();
      }
    });
  } catch (err) {
    console.error('Erro ao verificar sessão:', err);
    showLoginView();
  }
});

function showLoginView() {
  document.getElementById('admin-loading')?.classList.add('hidden');
  document.getElementById('dashboard-view')?.classList.add('hidden');
  document.getElementById('login-view')?.classList.remove('hidden');

  if (state.demoMode) {
    document.getElementById('login-demo-notice')?.classList.remove('hidden');
    document.getElementById('demo-login-btn')?.classList.remove('hidden');
  }

  refreshIcons();
}

function showDashboardView() {
  document.getElementById('admin-loading')?.classList.add('hidden');
  document.getElementById('login-view')?.classList.add('hidden');
  document.getElementById('dashboard-view')?.classList.remove('hidden');

  const emailEl = document.getElementById('admin-user-email');
  if (emailEl) {
    emailEl.textContent = state.demoMode ? 'Modo demonstração' : state.user?.email || 'Barbeiro';
  }

  if (state.demoMode) {
    document.getElementById('admin-demo-banner')?.classList.remove('hidden');
  }

  const dateInput = document.getElementById('admin-date-input');
  if (dateInput) dateInput.value = state.selectedDate;
  updateSelectedDateLabel();
  refreshIcons();
}

function setupEventListeners() {
  // Login
  document.getElementById('login-form')?.addEventListener('submit', handleLoginSubmit);
  document.getElementById('toggle-password-btn')?.addEventListener('click', togglePasswordVisibility);
  document.getElementById('demo-login-btn')?.addEventListener('click', async () => {
    sessionStorage.setItem(DEMO_SESSION_KEY, '1');
    state.user = { email: 'modo-demonstracao@local' };
    showDashboardView();
    await loadDashboardData();
  });

  // Logout
  document.getElementById('logout-btn')?.addEventListener('click', handleLogout);

  // Navegação de datas
  const dateInput = document.getElementById('admin-date-input');
  dateInput?.addEventListener('change', async (e) => {
    if (!e.target.value) return;
    await changeDate(e.target.value);
  });

  document.getElementById('prev-day-btn')?.addEventListener('click', () => {
    changeDate(addDaysISO(state.selectedDate, -1));
  });
  document.getElementById('next-day-btn')?.addEventListener('click', () => {
    changeDate(addDaysISO(state.selectedDate, 1));
  });
  document.getElementById('today-btn')?.addEventListener('click', () => {
    changeDate(getTodayISO());
  });
  document.getElementById('admin-refresh-btn')?.addEventListener('click', async () => {
    await loadDashboardData();
    showToast('Agenda atualizada.', 'info');
  });

  // Filtros de status
  document.querySelectorAll('[data-status-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.getAttribute('data-status-filter') || 'all';
      updateFilterPills();
      renderAppointmentsList();
    });
  });

  // Atalhos de motivo do bloqueio
  document.querySelectorAll('[data-reason-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const input = document.getElementById('block-reason-input');
      if (input) input.value = chip.getAttribute('data-reason-chip') || '';
    });
  });

  // Ações em lote de bloqueio
  document.getElementById('block-all-free-btn')?.addEventListener('click', handleBlockAllFree);
  document.getElementById('unblock-all-btn')?.addEventListener('click', handleUnblockAll);

  // Modal de confirmação
  document.getElementById('confirm-modal-cancel')?.addEventListener('click', () => closeConfirmModal(false));
  document.getElementById('confirm-modal-ok')?.addEventListener('click', () => closeConfirmModal(true));
  document.getElementById('confirm-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'confirm-modal') closeConfirmModal(false);
  });
}

function togglePasswordVisibility() {
  const input = document.getElementById('login-password');
  const icon = document.getElementById('toggle-password-icon');
  if (!input) return;

  const isPassword = input.type === 'password';
  input.type = isPassword ? 'text' : 'password';
  if (icon) {
    icon.setAttribute('data-lucide', isPassword ? 'eye-off' : 'eye');
    refreshIcons();
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const errorEl = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit-btn');
  const email = document.getElementById('login-email')?.value.trim() || '';
  const password = document.getElementById('login-password')?.value || '';

  const showError = (msg) => {
    if (!errorEl) return;
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  };
  errorEl?.classList.add('hidden');

  if (state.demoMode) {
    showError('O Supabase ainda não foi configurado em js/config.js. Use o botão "Testar Painel (Modo Demonstração)" abaixo.');
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> Entrando...`;
    refreshIcons();
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    state.user = data.user;
    showToast('Login realizado com sucesso!', 'success');
  } catch (err) {
    console.error('Erro no login:', err);
    if (String(err?.message || '').toLowerCase().includes('invalid login credentials')) {
      showError('E-mail ou senha incorretos. Verifique suas credenciais.');
    } else {
      showError('Não foi possível entrar agora. Verifique sua conexão e tente novamente.');
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i data-lucide="log-in" class="w-4 h-4"></i> Entrar no Painel`;
      refreshIcons();
    }
  }
}

async function handleLogout() {
  if (state.demoMode) {
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    state.user = null;
    showLoginView();
    return;
  }

  try {
    await supabase.auth.signOut();
    showToast('Você saiu do painel.', 'info');
  } catch (err) {
    console.error('Erro ao sair:', err);
    showToast('Erro ao encerrar sessão.', 'error');
  }
}

/* ============================================================
 * CARREGAMENTO DE DADOS DO DIA
 * ============================================================ */
async function loadServicesMap() {
  if (state.demoMode) return;
  try {
    const { data, error } = await supabase
      .from('services')
      .select('id, name, duration_minutes, price, active');
    if (error) throw error;
    state.servicesMap.clear();
    (data || []).forEach((s) => state.servicesMap.set(String(s.id), s));
  } catch (err) {
    console.error('Erro ao carregar serviços no painel:', err);
  }
}

async function changeDate(isoDate) {
  state.selectedDate = isoDate;
  const input = document.getElementById('admin-date-input');
  if (input) input.value = isoDate;
  updateSelectedDateLabel();
  await loadDashboardData();
}

function updateSelectedDateLabel() {
  const label = document.getElementById('selected-date-label');
  if (!label) return;
  const isToday = state.selectedDate === getTodayISO();
  label.textContent = `${formatDateLong(state.selectedDate)}${isToday ? ' (Hoje)' : ''}`;
}

async function loadDashboardData() {
  state.loadingData = true;
  const listContainer = document.getElementById('appointments-list-container');
  if (listContainer) {
    listContainer.innerHTML = `
      <div class="py-10 flex items-center justify-center gap-2.5 text-sm text-zinc-400">
        <i data-lucide="loader-2" class="w-4 h-4 text-amber-500 animate-spin"></i>
        Carregando dados de ${escapeHtml(formatDateShort(state.selectedDate))}...
      </div>
    `;
    refreshIcons();
  }

  try {
    if (state.demoMode) {
      state.appointments = readDemoAppointments()
        .filter((a) => a.date === state.selectedDate)
        .map((a) => ({
          ...a,
          service: state.servicesMap.get(String(a.service_id)) || {
            name: 'Serviço',
            duration_minutes: a.duration_minutes || 30,
            price: 0,
          },
        }))
        .sort((a, b) => a.time.localeCompare(b.time));

      state.blockedSlots = readDemoBlockedSlots()
        .filter((b) => b.date === state.selectedDate)
        .sort((a, b) => a.time.localeCompare(b.time));
    } else {
      const [appsRes, blockedRes] = await Promise.all([
        supabase
          .from('appointments')
          .select('id, service_id, customer_name, customer_phone, date, time, status, created_at, services ( id, name, duration_minutes, price )')
          .eq('date', state.selectedDate)
          .order('time', { ascending: true }),
        supabase
          .from('blocked_slots')
          .select('id, date, time, reason')
          .eq('date', state.selectedDate)
          .order('time', { ascending: true }),
      ]);

      if (appsRes.error) throw appsRes.error;
      if (blockedRes.error) throw blockedRes.error;

      state.appointments = (appsRes.data || []).map((row) => ({
        ...row,
        time: String(row.time).slice(0, 5),
        service: row.services || state.servicesMap.get(String(row.service_id)) || {
          name: 'Serviço',
          duration_minutes: 30,
          price: 0,
        },
      }));

      state.blockedSlots = (blockedRes.data || []).map((row) => ({
        ...row,
        time: String(row.time).slice(0, 5),
      }));
    }

    renderKPIs();
    renderAppointmentsList();
    renderSlotsManager();
  } catch (err) {
    console.error('Erro ao carregar agenda do dia:', err);
    showToast('Erro ao carregar os dados do dia.', 'error');
    if (listContainer) {
      listContainer.innerHTML = `
        <div class="py-8 text-center text-sm text-red-400">
          Não foi possível carregar os agendamentos. Verifique sua sessão e tente novamente.
        </div>
      `;
    }
  } finally {
    state.loadingData = false;
  }
}

/* ============================================================
 * KPIS DO DIA
 * ============================================================ */
function renderKPIs() {
  const scheduled = state.appointments.filter((a) => a.status === 'scheduled');
  const completed = state.appointments.filter((a) => a.status === 'completed');
  const cancelled = state.appointments.filter((a) => a.status === 'cancelled');
  const active = [...scheduled, ...completed];

  const estimatedRevenue = active.reduce((sum, a) => sum + Number(a.service?.price || 0), 0);
  const completedRevenue = completed.reduce((sum, a) => sum + Number(a.service?.price || 0), 0);

  document.getElementById('kpi-total-appointments').textContent = String(active.length);
  document.getElementById('kpi-appointments-sub').textContent =
    `${scheduled.length} pendente${scheduled.length === 1 ? '' : 's'} de atendimento`;

  document.getElementById('kpi-estimated-revenue').textContent = formatCurrency(estimatedRevenue);
  document.getElementById('kpi-revenue-sub').textContent = `${formatCurrency(completedRevenue)} já concluídos`;

  document.getElementById('kpi-completed-count').textContent = String(completed.length);
  document.getElementById('kpi-cancelled-sub').textContent =
    `${cancelled.length} cancelado${cancelled.length === 1 ? '' : 's'}`;

  document.getElementById('kpi-blocked-count').textContent = String(state.blockedSlots.length);
}

/* ============================================================
 * LISTA DE AGENDAMENTOS
 * ============================================================ */
function updateFilterPills() {
  document.querySelectorAll('[data-status-filter]').forEach((btn) => {
    const isActive = btn.getAttribute('data-status-filter') === state.statusFilter;
    btn.className = isActive
      ? 'filter-pill px-3 py-1.5 rounded-md text-xs font-semibold bg-amber-500 text-zinc-950 transition-colors'
      : 'filter-pill px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-800 text-zinc-300 hover:text-white transition-colors';
  });
}

function getStatusBadge(status) {
  switch (status) {
    case 'completed':
      return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">Concluído</span>';
    case 'cancelled':
      return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-500/15 border border-red-500/30 text-red-400">Cancelado</span>';
    default:
      return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-400">Agendado</span>';
  }
}

function renderAppointmentsList() {
  const container = document.getElementById('appointments-list-container');
  if (!container) return;

  const filtered =
    state.statusFilter === 'all'
      ? state.appointments
      : state.appointments.filter((a) => a.status === state.statusFilter);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="py-12 text-center">
        <i data-lucide="calendar-off" class="w-9 h-9 text-zinc-600 mx-auto mb-3"></i>
        <p class="text-sm font-medium text-zinc-300">Nenhum agendamento encontrado para este filtro.</p>
        <p class="text-xs text-zinc-500 mt-1">Os novos horários marcados pelo site aparecerão aqui automaticamente.</p>
      </div>
    `;
    refreshIcons();
    return;
  }

  const buildWaLink = (app) => {
    const msg = [
      `Olá, ${app.customer_name}! Tudo bem?`,
      `Aqui é da ${BARBERSHOP.name}. Estou entrando em contato sobre seu agendamento de *${app.service?.name || 'corte'}* no dia *${formatDateShort(app.date)}* às *${app.time}*.`,
    ].join(' ');
    return buildCustomerWhatsAppUrl(app.customer_phone, msg);
  };

  // Tabela para desktop
  const tableHtml = `
    <div class="hidden lg:block overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-400">
            <th class="pb-3 pr-4 font-semibold">Horário</th>
            <th class="pb-3 pr-4 font-semibold">Cliente</th>
            <th class="pb-3 pr-4 font-semibold">Serviço</th>
            <th class="pb-3 pr-4 font-semibold">Valor</th>
            <th class="pb-3 pr-4 font-semibold">Status</th>
            <th class="pb-3 text-right font-semibold">Ações</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-white/5 text-sm">
          ${filtered
            .map((app) => {
              const waUrl = buildWaLink(app);
              const isCancelled = app.status === 'cancelled';
              return `
                <tr class="${isCancelled ? 'opacity-55' : 'hover:bg-white/[0.02]'} transition-colors">
                  <td class="py-4 pr-4 font-bold text-white whitespace-nowrap">${escapeHtml(app.time)}</td>
                  <td class="py-4 pr-4">
                    <p class="font-medium text-zinc-100">${escapeHtml(app.customer_name)}</p>
                    <p class="text-xs text-zinc-400">${escapeHtml(app.customer_phone)}</p>
                  </td>
                  <td class="py-4 pr-4">
                    <p class="text-zinc-200">${escapeHtml(app.service?.name || 'Serviço')}</p>
                    <p class="text-xs text-zinc-500">${escapeHtml(formatDuration(app.service?.duration_minutes || 30))}</p>
                  </td>
                  <td class="py-4 pr-4 font-semibold text-amber-400 whitespace-nowrap">
                    ${escapeHtml(formatCurrency(app.service?.price || 0))}
                  </td>
                  <td class="py-4 pr-4 whitespace-nowrap">${getStatusBadge(app.status)}</td>
                  <td class="py-4 text-right whitespace-nowrap">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <a
                        href="${waUrl}"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 transition-colors"
                        title="Chamar cliente no WhatsApp"
                      >
                        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="w-3.5 h-3.5 shrink-0"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                        WhatsApp
                      </a>
                      ${
                        app.status === 'scheduled'
                          ? `
                            <button
                              type="button"
                              data-action="complete"
                              data-app-id="${escapeHtml(app.id)}"
                              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 transition-colors"
                              title="Marcar como concluído"
                            >
                              <i data-lucide="check" class="w-3.5 h-3.5"></i>
                              Concluir
                            </button>
                          `
                          : ''
                      }
                      ${
                        app.status !== 'cancelled'
                          ? `
                            <button
                              type="button"
                              data-action="cancel"
                              data-app-id="${escapeHtml(app.id)}"
                              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 transition-colors"
                              title="Cancelar e liberar horário"
                            >
                              <i data-lucide="x" class="w-3.5 h-3.5"></i>
                              Cancelar
                            </button>
                          `
                          : ''
                      }
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  // Cards para telas menores (mobile/tablet)
  const cardsHtml = `
    <div class="lg:hidden space-y-3">
      ${filtered
        .map((app) => {
          const waUrl = buildWaLink(app);
          const isCancelled = app.status === 'cancelled';
          return `
            <article class="bg-[#121214] border border-white/10 rounded-xl p-4 space-y-3 ${isCancelled ? 'opacity-60' : ''}">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <span class="font-bold text-lg text-amber-400 mr-2">${escapeHtml(app.time)}</span>
                  <span class="font-semibold text-white">${escapeHtml(app.customer_name)}</span>
                  <p class="text-xs text-zinc-400 mt-0.5">${escapeHtml(app.customer_phone)}</p>
                </div>
                ${getStatusBadge(app.status)}
              </div>

              <div class="flex items-center justify-between text-xs pt-2 border-t border-white/5">
                <span class="text-zinc-300">
                  ${escapeHtml(app.service?.name || 'Serviço')} • ${escapeHtml(formatDuration(app.service?.duration_minutes || 30))}
                </span>
                <span class="font-bold text-amber-400 text-sm">
                  ${escapeHtml(formatCurrency(app.service?.price || 0))}
                </span>
              </div>

              <div class="flex flex-wrap gap-2 pt-1">
                <a
                  href="${waUrl}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-400"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="w-3.5 h-3.5 shrink-0"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                  WhatsApp
                </a>
                ${
                  app.status === 'scheduled'
                    ? `
                      <button
                        type="button"
                        data-action="complete"
                        data-app-id="${escapeHtml(app.id)}"
                        class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-sky-500/15 border border-sky-500/30 text-sky-300"
                      >
                        <i data-lucide="check" class="w-3.5 h-3.5"></i>
                        Concluir
                      </button>
                    `
                    : ''
                }
                ${
                  app.status !== 'cancelled'
                    ? `
                      <button
                        type="button"
                        data-action="cancel"
                        data-app-id="${escapeHtml(app.id)}"
                        class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-red-500/10 border border-red-500/30 text-red-300"
                      >
                        <i data-lucide="x" class="w-3.5 h-3.5"></i>
                        Cancelar
                      </button>
                    `
                    : ''
                }
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;

  container.innerHTML = tableHtml + cardsHtml;

  container.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.getAttribute('data-action');
      const appId = btn.getAttribute('data-app-id');
      if (action === 'complete') {
        await updateAppointmentStatus(appId, 'completed');
      } else if (action === 'cancel') {
        const app = state.appointments.find((a) => String(a.id) === String(appId));
        const ok = await openConfirmModal(
          'Cancelar agendamento',
          `Deseja cancelar o horário de ${app?.customer_name || 'cliente'} às ${app?.time || ''}? O horário será liberado automaticamente para novos clientes.`,
          'Sim, cancelar',
          true
        );
        if (ok) {
          await updateAppointmentStatus(appId, 'cancelled');
        }
      }
    });
  });

  refreshIcons();
}

async function updateAppointmentStatus(appId, newStatus) {
  try {
    if (state.demoMode) {
      const list = readDemoAppointments();
      const idx = list.findIndex((a) => String(a.id) === String(appId));
      if (idx !== -1) {
        list[idx].status = newStatus;
        writeDemoAppointments(list);
      }
    } else {
      const { error } = await supabase
        .from('appointments')
        .update({ status: newStatus })
        .eq('id', appId);
      if (error) throw error;
    }

    showToast(
      newStatus === 'completed'
        ? 'Atendimento marcado como concluído!'
        : 'Agendamento cancelado e horário liberado!',
      'success'
    );
    await loadDashboardData();
  } catch (err) {
    console.error('Erro ao atualizar status:', err);
    showToast('Não foi possível atualizar o agendamento.', 'error');
  }
}

/* ============================================================
 * GERENCIADOR DE HORÁRIOS E BLOQUEIOS
 * ============================================================ */
function findCoveringAppointment(timeStr) {
  const slotMin = timeToMinutes(timeStr);
  const slotEnd = slotMin + SCHEDULE.slotIntervalMinutes;

  return state.appointments.find((a) => {
    if (a.status === 'cancelled') return false;
    const start = timeToMinutes(a.time);
    const dur = Number(a.service?.duration_minutes || 30);
    const end = start + dur;
    return slotMin < end && slotEnd > start;
  });
}

function renderSlotsManager() {
  const grid = document.getElementById('admin-slots-grid');
  if (!grid) return;

  const allSlots = generateDaySlots();
  const blockedByTime = new Map(state.blockedSlots.map((b) => [b.time, b]));

  grid.innerHTML = allSlots
    .map((time) => {
      const app = findCoveringAppointment(time);
      const block = blockedByTime.get(time);

      if (app) {
        const firstName = String(app.customer_name || 'Cliente').split(' ')[0];
        return `
          <div
            class="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-left opacity-90 cursor-default"
            title="Ocupado por ${escapeHtml(app.customer_name)} (${escapeHtml(app.service?.name || '')})"
          >
            <div class="flex items-center justify-between gap-1 mb-1">
              <span class="text-sm font-bold text-amber-400">${time}</span>
              <i data-lucide="user" class="w-3.5 h-3.5 text-amber-500/80"></i>
            </div>
            <p class="text-[11px] font-medium text-white truncate">${escapeHtml(firstName)}</p>
            <p class="text-[10px] text-zinc-400 truncate">${escapeHtml(app.service?.name || 'Agendado')}</p>
          </div>
        `;
      }

      if (block) {
        return `
          <button
            type="button"
            data-toggle-block="${time}"
            data-blocked="true"
            class="slot-blocked-pattern rounded-xl border border-red-500/50 hover:border-red-400 p-3 text-left transition-all"
            title="Clique para desbloquear este horário"
          >
            <div class="flex items-center justify-between gap-1 mb-1">
              <span class="text-sm font-bold text-red-300">${time}</span>
              <i data-lucide="lock" class="w-3.5 h-3.5 text-red-400"></i>
            </div>
            <p class="text-[11px] font-medium text-red-200 truncate">Bloqueado</p>
            <p class="text-[10px] text-zinc-400 truncate">${escapeHtml(block.reason || 'Clique p/ liberar')}</p>
          </button>
        `;
      }

      return `
        <button
          type="button"
          data-toggle-block="${time}"
          data-blocked="false"
          class="rounded-xl border border-emerald-500/25 bg-[#121214] hover:border-red-400/60 hover:bg-red-500/10 p-3 text-left transition-all group"
          title="Clique para bloquear este horário"
        >
          <div class="flex items-center justify-between gap-1 mb-1">
            <span class="text-sm font-bold text-white group-hover:text-red-300">${time}</span>
            <i data-lucide="unlock" class="w-3.5 h-3.5 text-emerald-400/80 group-hover:text-red-400"></i>
          </div>
          <p class="text-[11px] font-medium text-emerald-400 group-hover:text-red-200">Livre</p>
          <p class="text-[10px] text-zinc-500 group-hover:text-zinc-300">Clique p/ bloquear</p>
        </button>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-toggle-block]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const time = btn.getAttribute('data-toggle-block');
      const isBlocked = btn.getAttribute('data-blocked') === 'true';
      btn.disabled = true;
      await toggleSlotBlock(time, isBlocked);
    });
  });

  refreshIcons();
}

async function toggleSlotBlock(time, currentlyBlocked) {
  const reasonInput = document.getElementById('block-reason-input');
  const reason = reasonInput?.value.trim() || 'Bloqueado pelo barbeiro';

  try {
    if (currentlyBlocked) {
      if (state.demoMode) {
        const list = readDemoBlockedSlots().filter(
          (b) => !(b.date === state.selectedDate && b.time === time)
        );
        writeDemoBlockedSlots(list);
      } else {
        const { error } = await supabase
          .from('blocked_slots')
          .delete()
          .eq('date', state.selectedDate)
          .eq('time', time);
        if (error) throw error;
      }
      showToast(`Horário ${time} liberado.`, 'success');
    } else {
      if (state.demoMode) {
        const list = readDemoBlockedSlots();
        const exists = list.some((b) => b.date === state.selectedDate && b.time === time);
        if (!exists) {
          list.push({
            id: `demo-block-${Date.now()}-${time}`,
            date: state.selectedDate,
            time,
            reason,
          });
          writeDemoBlockedSlots(list);
        }
      } else {
        const { error } = await supabase.from('blocked_slots').insert({
          date: state.selectedDate,
          time,
          reason,
        });
        if (error && error.code !== '23505') throw error;
      }
      showToast(`Horário ${time} bloqueado.`, 'info');
    }

    await loadDashboardData();
  } catch (err) {
    console.error('Erro ao alterar bloqueio:', err);
    showToast('Erro ao atualizar bloqueio de horário.', 'error');
    renderSlotsManager();
  }
}

async function handleBlockAllFree() {
  const allSlots = generateDaySlots();
  const blockedTimes = new Set(state.blockedSlots.map((b) => b.time));
  const freeSlots = allSlots.filter(
    (time) => !blockedTimes.has(time) && !findCoveringAppointment(time)
  );

  if (freeSlots.length === 0) {
    showToast('Não há horários livres para bloquear neste dia.', 'info');
    return;
  }

  const reason =
    document.getElementById('block-reason-input')?.value.trim() || 'Dia bloqueado';

  const ok = await openConfirmModal(
    'Bloquear todos os horários livres',
    `Deseja bloquear os ${freeSlots.length} horários livres do dia ${formatDateShort(state.selectedDate)} com o motivo "${reason}"?`,
    'Bloquear horários',
    true
  );
  if (!ok) return;

  try {
    if (state.demoMode) {
      const list = readDemoBlockedSlots();
      freeSlots.forEach((time) => {
        list.push({
          id: `demo-block-${Date.now()}-${time}`,
          date: state.selectedDate,
          time,
          reason,
        });
      });
      writeDemoBlockedSlots(list);
    } else {
      const rows = freeSlots.map((time) => ({
        date: state.selectedDate,
        time,
        reason,
      }));
      const { error } = await supabase.from('blocked_slots').insert(rows);
      if (error) throw error;
    }

    showToast(`${freeSlots.length} horários bloqueados.`, 'success');
    await loadDashboardData();
  } catch (err) {
    console.error('Erro ao bloquear horários em lote:', err);
    showToast('Erro ao bloquear horários.', 'error');
  }
}

async function handleUnblockAll() {
  if (state.blockedSlots.length === 0) {
    showToast('Não há bloqueios para remover neste dia.', 'info');
    return;
  }

  const ok = await openConfirmModal(
    'Liberar todos os bloqueios',
    `Deseja remover todos os ${state.blockedSlots.length} bloqueios do dia ${formatDateShort(state.selectedDate)}?`,
    'Liberar todos',
    false
  );
  if (!ok) return;

  try {
    if (state.demoMode) {
      const list = readDemoBlockedSlots().filter((b) => b.date !== state.selectedDate);
      writeDemoBlockedSlots(list);
    } else {
      const { error } = await supabase
        .from('blocked_slots')
        .delete()
        .eq('date', state.selectedDate);
      if (error) throw error;
    }

    showToast('Todos os bloqueios do dia foram removidos.', 'success');
    await loadDashboardData();
  } catch (err) {
    console.error('Erro ao liberar bloqueios:', err);
    showToast('Erro ao liberar bloqueios.', 'error');
  }
}

/* ============================================================
 * MODAL DE CONFIRMAÇÃO
 * ============================================================ */
function openConfirmModal(title, message, okLabel = 'Confirmar', danger = false) {
  return new Promise((resolve) => {
    state.confirmResolver = resolve;
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-message');
    const okBtn = document.getElementById('confirm-modal-ok');

    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (okBtn) {
      okBtn.textContent = okLabel;
      okBtn.className = danger
        ? 'px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors'
        : 'px-4 py-2 rounded-lg text-sm font-semibold bg-amber-600 hover:bg-amber-500 text-zinc-950 transition-colors';
    }

    modal?.classList.remove('hidden');
  });
}

function closeConfirmModal(result) {
  document.getElementById('confirm-modal')?.classList.add('hidden');
  if (state.confirmResolver) {
    state.confirmResolver(result);
    state.confirmResolver = null;
  }
}
