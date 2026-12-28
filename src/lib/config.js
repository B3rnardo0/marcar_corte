/**
 * Configurações centrais da barbearia RATAO DO CORTE.
 * Altere aqui endereço, WhatsApp, horários ou intervalo de almoço.
 */
export const SHOP_CONFIG = {
  name: 'RATAO DO CORTE',
  tagline: 'Estilo, precisão e atendimento pontual',
  address: 'Atendimento com hora marcada · Centro',
  // Formato wa.me: apenas dígitos (DDI + DDD + número), sem "+" ou espaços.
  whatsappNumber: '553899651059',
  // Dias abertos: 0 = Domingo, 1 = Segunda ... 6 = Sábado
  openDays: [1, 2, 3, 4, 5, 6],
  // Expediente
  openTime: '09:00',
  closeTime: '19:00',
  slotIntervalMinutes: 30,
  // Deixe null se não quiser pular horário de almoço automaticamente
  lunchBreak: {
    start: '12:00',
    end: '13:00',
  },
  // Quantidade de dias exibidos no seletor horizontal do cliente
  bookingDaysAhead: 14,
};

export const QUICK_BLOCK_REASONS = [
  'Almoço',
  'Folga',
  'Encaixe presencial',
  'Compromisso pessoal',
];
