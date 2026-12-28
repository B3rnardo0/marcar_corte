import { SHOP_CONFIG } from './config';
import { parseDateKey } from './schedule';

export function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number(value) || 0);
}

export function formatDuration(minutes) {
  const mins = Number(minutes) || 0;
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    const rest = mins % 60;
    return rest === 0 ? `${hours}h` : `${hours}h ${rest}min`;
  }
  return `${mins} min`;
}

export function formatDateLong(dateKey) {
  if (!dateKey) return '';
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(date);
}

export function formatDateShort(dateKey) {
  if (!dateKey) return '';
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

export function maskPhoneBR(rawValue) {
  const digits = String(rawValue || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function onlyDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

export function isValidPhoneBR(value) {
  const digits = onlyDigits(value);
  return digits.length === 10 || digits.length === 11;
}

/**
 * Monta o link wa.me para o cliente enviar o comprovante à barbearia.
 */
export function buildShopWhatsAppReceiptUrl({
  serviceName,
  servicePrice,
  dateKey,
  time,
  customerName,
}) {
  const message = [
    `Olá, *${SHOP_CONFIG.name}*!`,
    'Acabei de agendar um horário pelo site:',
    '',
    `👤 *Cliente:* ${customerName}`,
    `✂️ *Serviço:* ${serviceName} (${formatCurrency(servicePrice)})`,
    `📅 *Data:* ${formatDateShort(dateKey)}`,
    `⏰ *Horário:* ${time}`,
    '',
    'Aguardo confirmação. Obrigado!',
  ].join('\n');

  return `https://wa.me/${SHOP_CONFIG.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

/**
 * Monta o link wa.me para o barbeiro chamar o cliente pelo painel.
 */
export function buildClientWhatsAppUrl({
  phone,
  customerName,
  serviceName,
  dateKey,
  time,
}) {
  let digits = onlyDigits(phone);
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  const firstName = (customerName || '').trim().split(' ')[0] || 'tudo bem';
  const message = [
    `Fala, ${firstName}! Aqui é da barbearia *${SHOP_CONFIG.name}*.`,
    `Passando para confirmar seu horário de *${serviceName}* no dia *${formatDateShort(dateKey)}* às *${time}*.`,
  ].join('\n');

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
