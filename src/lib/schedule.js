import { SHOP_CONFIG } from './config';

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAYS_FULL = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
];
const MONTHS_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export function timeToMinutes(timeStr) {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function toDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function getTodayKey() {
  return toDateKey(new Date());
}

export function shiftDateKey(dateKey, deltaDays) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + deltaDays);
  return toDateKey(date);
}

export function getUpcomingDates(days = SHOP_CONFIG.bookingDaysAhead) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() + index);
    const dayOfWeek = date.getDay();
    const isOpen = SHOP_CONFIG.openDays.includes(dayOfWeek);

    return {
      key: toDateKey(date),
      date,
      weekdayShort: WEEKDAYS_SHORT[dayOfWeek],
      weekdayFull: WEEKDAYS_FULL[dayOfWeek],
      dayNumber: String(date.getDate()).padStart(2, '0'),
      monthShort: MONTHS_SHORT[date.getMonth()],
      isToday: index === 0,
      isTomorrow: index === 1,
      isOpen,
    };
  });
}

export function isTimeInLunchBreak(slotMinutes) {
  if (!SHOP_CONFIG.lunchBreak) return false;
  const lunchStart = timeToMinutes(SHOP_CONFIG.lunchBreak.start);
  const lunchEnd = timeToMinutes(SHOP_CONFIG.lunchBreak.end);
  return slotMinutes >= lunchStart && slotMinutes < lunchEnd;
}

/**
 * Gera os horários de atendimento dentro do expediente configurado.
 */
export function generateTimeSlots({ includeLunch = false } = {}) {
  const openMinutes = timeToMinutes(SHOP_CONFIG.openTime);
  const closeMinutes = timeToMinutes(SHOP_CONFIG.closeTime);
  const step = SHOP_CONFIG.slotIntervalMinutes;
  const slots = [];

  for (let mins = openMinutes; mins < closeMinutes; mins += step) {
    const inLunch = isTimeInLunchBreak(mins);
    if (inLunch && !includeLunch) continue;
    slots.push({
      time: minutesToTime(mins),
      minutes: mins,
      isLunch: inLunch,
    });
  }

  return slots;
}

/**
 * Expande os horários ocupados (agendamentos com duração + bloqueios) em um Set
 * de intervalos HH:mm para verificação instantânea.
 */
export function buildBusyMinutesSet(busyRows = []) {
  const step = SHOP_CONFIG.slotIntervalMinutes;
  const busySet = new Set();

  for (const row of busyRows) {
    const start = timeToMinutes(row.slot_time);
    const duration = Number(row.duration_minutes) || step;
    for (let offset = 0; offset < duration; offset += step) {
      busySet.add(minutesToTime(start + offset));
    }
  }

  return busySet;
}

/**
 * Verifica se um horário pode receber um serviço com determinada duração.
 */
export function getSlotAvailability({
  slotTime,
  dateKey,
  durationMinutes,
  busySet,
  now = new Date(),
}) {
  const step = SHOP_CONFIG.slotIntervalMinutes;
  const start = timeToMinutes(slotTime);
  const close = timeToMinutes(SHOP_CONFIG.closeTime);
  const safeDuration = Math.max(Number(durationMinutes) || step, step);
  const end = start + safeDuration;

  // Verifica se já passou (apenas para o dia de hoje)
  if (dateKey === toDateKey(now)) {
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    if (start <= nowMinutes) {
      return { available: false, reason: 'past' };
    }
  }

  // Não permite ultrapassar o horário de fechamento
  if (end > close) {
    return { available: false, reason: 'closing' };
  }

  // Não permite atravessar o horário de almoço ou cair em horário ocupado/bloqueado
  for (let mins = start; mins < end; mins += step) {
    if (isTimeInLunchBreak(mins)) {
      return { available: false, reason: 'lunch' };
    }
    if (busySet.has(minutesToTime(mins))) {
      return { available: false, reason: 'busy' };
    }
  }

  return { available: true, reason: null };
}

/**
 * Calcula o status ao vivo da barbearia (Aberto / Pausa / Fechado).
 */
export function getShopStatus(now = new Date()) {
  const day = now.getDay();
  const isOpenDay = SHOP_CONFIG.openDays.includes(day);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const openMinutes = timeToMinutes(SHOP_CONFIG.openTime);
  const closeMinutes = timeToMinutes(SHOP_CONFIG.closeTime);

  if (!isOpenDay) {
    return {
      isOpen: false,
      label: 'Fechado hoje',
      detail: `Abrimos amanhã às ${SHOP_CONFIG.openTime}`,
      tone: 'closed',
    };
  }

  if (nowMinutes < openMinutes) {
    return {
      isOpen: false,
      label: 'Fechado agora',
      detail: `Abre hoje às ${SHOP_CONFIG.openTime}`,
      tone: 'closed',
    };
  }

  if (nowMinutes >= closeMinutes) {
    return {
      isOpen: false,
      label: 'Fechado agora',
      detail: `Encerrado às ${SHOP_CONFIG.closeTime}`,
      tone: 'closed',
    };
  }

  if (isTimeInLunchBreak(nowMinutes)) {
    return {
      isOpen: false,
      label: 'Em pausa',
      detail: `Retorna às ${SHOP_CONFIG.lunchBreak.end}`,
      tone: 'pause',
    };
  }

  return {
    isOpen: true,
    label: 'Aberto agora',
    detail: `Até as ${SHOP_CONFIG.closeTime}`,
    tone: 'open',
  };
}
