/**
 * Inicialização do cliente Supabase e utilitários compartilhados
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_CONFIG, SCHEDULE, BARBERSHOP } from './config.js';

/**
 * Verifica se as credenciais reais do Supabase já foram preenchidas em js/config.js
 */
export function isSupabaseConfigured() {
  const { url, anonKey } = SUPABASE_CONFIG;
  if (!url || !anonKey) return false;
  if (url.includes('COLE_SUA_') || anonKey.includes('COLE_SUA_')) return false;
  return url.startsWith('https://') && anonKey.length > 20;
}

/**
 * Instância única do cliente Supabase (null enquanto estiver sem credenciais)
 */
export const supabase = isSupabaseConfigured()
  ? createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey)
  : null;

/* ============================================================
 * UTILITÁRIOS DE FORMATAÇÃO E HORÁRIOS
 * ============================================================ */

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function formatCurrency(value) {
  const num = Number(value) || 0;
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatDuration(minutes) {
  const total = Number(minutes) || 0;
  if (total >= 60) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}min`;
  }
  return `${total} min`;
}

export function timeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(isoDate, deltaDays) {
  const d = parseISODate(isoDate);
  d.setDate(d.getDate() + deltaDays);
  return toISODate(d);
}

export function formatDateLong(isoDate) {
  const d = parseISODate(isoDate);
  const formatted = d.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatDateShort(isoDate) {
  const d = parseISODate(isoDate);
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function isDayOpen(isoDate) {
  const d = parseISODate(isoDate);
  return SCHEDULE.openDays.includes(d.getDay());
}

/**
 * Gera todos os horários da grade do expediente configurado (pulando almoço se ativo)
 */
export function generateDaySlots() {
  const slots = [];
  const start = timeToMinutes(SCHEDULE.startTime);
  const end = timeToMinutes(SCHEDULE.endTime);
  const step = SCHEDULE.slotIntervalMinutes;

  const lunchEnabled = Boolean(SCHEDULE.lunchBreak?.enabled);
  const lunchStart = lunchEnabled ? timeToMinutes(SCHEDULE.lunchBreak.start) : -1;
  const lunchEnd = lunchEnabled ? timeToMinutes(SCHEDULE.lunchBreak.end) : -1;

  for (let min = start; min < end; min += step) {
    if (lunchEnabled && min >= lunchStart && min < lunchEnd) {
      continue;
    }
    slots.push(minutesToTime(min));
  }
  return slots;
}

/**
 * Aplica máscara de telefone brasileiro (XX) XXXXX-XXXX ou (XX) XXXX-XXXX
 */
export function maskPhoneBR(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

/**
 * Normaliza telefone para wa.me (adiciona DDI 55 se necessário)
 */
export function normalizeWhatsAppDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function buildBarbershopWhatsAppUrl(message) {
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${BARBERSHOP.whatsappNumber}?text=${encoded}`;
}

export function buildCustomerWhatsAppUrl(phone, message) {
  const target = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${target}?text=${encoded}`;
}

/**
 * Refresh seguro dos ícones Lucide
 */
export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

/**
 * Notificação toast discreta no canto superior direito
 */
export function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'fixed top-5 right-5 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100%-2.5rem)] pointer-events-none';
    document.body.appendChild(container);
  }

  const styles = {
    success: 'bg-zinc-900 border-amber-500/60 text-zinc-100',
    error: 'bg-zinc-900 border-red-500/70 text-red-100',
    info: 'bg-zinc-900 border-zinc-700 text-zinc-100',
  };

  const icons = {
    success: 'check-circle-2',
    error: 'alert-circle',
    info: 'info',
  };

  const iconColors = {
    success: 'text-amber-500',
    error: 'text-red-400',
    info: 'text-zinc-400',
  };

  const toast = document.createElement('div');
  toast.className = `pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-lg border shadow-2xl transition-all duration-300 opacity-0 translate-y-2 ${styles[type] || styles.info}`;
  toast.innerHTML = `
    <i data-lucide="${icons[type] || icons.info}" class="w-5 h-5 shrink-0 mt-0.5 ${iconColors[type] || iconColors.info}"></i>
    <p class="text-sm leading-snug flex-1">${escapeHtml(message)}</p>
  `;

  container.appendChild(toast);
  refreshIcons();

  requestAnimationFrame(() => {
    toast.classList.remove('opacity-0', 'translate-y-2');
  });

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 4200);
}

/* ============================================================
 * ARMAZENAMENTO LOCAL PARA MODO DEMONSTRAÇÃO
 * (Usado automaticamente apenas enquanto js/config.js não tiver
 *  a URL e Anon Key do Supabase configuradas.)
 * ============================================================ */
const DEMO_STORAGE_KEYS = {
  appointments: 'ratao_demo_appointments_v1',
  blocked: 'ratao_demo_blocked_v1',
};

export function readDemoAppointments() {
  try {
    return JSON.parse(localStorage.getItem(DEMO_STORAGE_KEYS.appointments) || '[]');
  } catch {
    return [];
  }
}

export function writeDemoAppointments(list) {
  localStorage.setItem(DEMO_STORAGE_KEYS.appointments, JSON.stringify(list));
}

export function readDemoBlockedSlots() {
  try {
    return JSON.parse(localStorage.getItem(DEMO_STORAGE_KEYS.blocked) || '[]');
  } catch {
    return [];
  }
}

export function writeDemoBlockedSlots(list) {
  localStorage.setItem(DEMO_STORAGE_KEYS.blocked, JSON.stringify(list));
}
