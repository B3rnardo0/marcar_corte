/**
 * ============================================================
 * CONFIGURAÇÕES CENTRAIS - RATÃO DO CORTE
 * ============================================================
 * Edite este arquivo para conectar seu projeto Supabase e
 * personalizar os dados da barbearia em um único lugar.
 */

export const SUPABASE_CONFIG = {
  // Cole aqui a "Project URL" do seu painel Supabase (Settings -> API)
  url: 'https://hpjnwtcjwbayxftfrjxz.supabase.co',

  // Cole aqui a chave "anon public" ou "Publishable key" do seu painel Supabase
  anonKey: 'sb_publishable_mo4lo_pfR2_01QpKeDoFwA_F7yc2NV9',
};

export const BARBERSHOP = {
  name: 'Ratão do Corte',
  shortName: 'Ratão do Corte',
  tagline: 'Corte de precisão, navalha afiada e atendimento com hora marcada.',
  description:
    'Tradição de barbearia clássica com acabamento moderno. Agende seu horário online em poucos segundos, sem filas e sem espera.',

  // WhatsApp no formato internacional (somente dígitos) para links wa.me
  whatsappNumber: '553899651059',
  whatsappDisplay: '(38) 9965-1059',

  // Instagram da barbearia
  instagramHandle: '@icarowsft7',
  instagramUrl: 'https://www.instagram.com/icarowsft7/',

  // Endereço
  address: {
    street: 'Rua Rio Verde, 219 - Planalto',
    cityState: 'Montes Claros - MG',
    zip: '39404-671',
    reference: 'Pizzaria Bom Gosto',
    googleMapsUrl:
      'https://share.google/C3qhvWKLfANSrWnEw',
    googleMapsEmbedUrl:
      'https://maps.google.com/maps?q=Rua%20Rio%20Verde,%20219%20-%20Planalto,%20Montes%20Claros%20-%20MG,%2039404-671&t=&z=16&ie=UTF8&iwloc=&output=embed',
  },

  // Texto exibido no Hero e Rodapé
  hoursSummary: 'Seg a Sáb • 09:00 às 19:00',
  hoursTable: [
    { days: 'Segunda a Sexta', hours: '09:00 – 19:00 (Almoço 12:00 – 13:30)' },
    { days: 'Sábado', hours: '09:00 – 19:00 (Almoço 12:00 – 13:30)' },
    { days: 'Domingo', hours: 'Fechado' },
  ],
};

export const SCHEDULE = {
  // Dias em que a barbearia abre (0 = Dom, 1 = Seg, 2 = Ter, 3 = Qua, 4 = Qui, 5 = Sex, 6 = Sáb)
  openDays: [1, 2, 3, 4, 5, 6],

  // Horário de início e término do expediente (formato HH:mm)
  startTime: '09:00',
  endTime: '19:00',

  // Intervalo da grade de horários (em minutos)
  slotIntervalMinutes: 30,

  // Pausa para almoço (defina enabled: false se atender direto)
  lunchBreak: {
    enabled: true,
    start: '12:00',
    end: '13:30',
  },

  // Quantos dias à frente o cliente pode agendar
  daysAhead: 14,

  // Antecedência mínima (em minutos) para horários no mesmo dia
  minLeadMinutes: 15,
};

// Descrições exibidas nos cards de serviços
export const SERVICE_DESCRIPTIONS = {
  barba: 'Modelagem completa e acabamento alinhado na navalha.',
  corte: 'Corte degradê ou social com acabamento limpo e finalização.',
  'corte + barba': 'Corte + Barba disfarçada ou feita + Sobrancelha.',
  'corte + sobrancelha + bigode': 'Corte alinhado com design de sobrancelha e bigode.',
  'luzes completa': 'Luzes + Corte + Sobrancelha + Bigode.',
  'luzes simples': 'Apenas as luzes.',
  'nevou completo': 'Nevou + Corte + Sobrancelha + Bigode.',
  'nevou simples': 'Apenas o nevou.',
  'pigmentação completa': 'Pigmentação + Corte + Sobrancelha + Bigode.',
  'pigmentação simples': 'Apenas a pigmentação.',
  'plano mensal':
    'Corte + Sobrancelha + Bigode (se for fazer alguma química no cabelo, o preço do corte é abatido).',
  'relaxamento completo': 'Relaxamento + Corte + Bigode + Sobrancelha.',
  'relaxamento simples': 'Apenas o relaxamento.',
};

// Serviços usados automaticamente apenas no MODO DEMONSTRAÇÃO (antes de conectar o Supabase)
export const DEMO_SERVICES = [
  {
    id: 'demo-corte',
    name: 'Corte',
    duration_minutes: 30,
    price: 25,
    active: true,
  },
  {
    id: 'demo-barba',
    name: 'Barba',
    duration_minutes: 20,
    price: 20,
    active: true,
  },
  {
    id: 'demo-corte-sobrancelha-bigode',
    name: 'Corte + Sobrancelha + Bigode',
    duration_minutes: 40,
    price: 30,
    active: true,
  },
  {
    id: 'demo-corte-barba',
    name: 'Corte + Barba',
    duration_minutes: 60,
    price: 40,
    active: true,
  },
  {
    id: 'demo-pigmentacao-simples',
    name: 'Pigmentação Simples',
    duration_minutes: 30,
    price: 30,
    active: true,
  },
  {
    id: 'demo-pigmentacao-completa',
    name: 'Pigmentação Completa',
    duration_minutes: 50,
    price: 60,
    active: true,
  },
  {
    id: 'demo-relaxamento-simples',
    name: 'Relaxamento Simples',
    duration_minutes: 20,
    price: 30,
    active: true,
  },
  {
    id: 'demo-relaxamento-completo',
    name: 'Relaxamento Completo',
    duration_minutes: 50,
    price: 60,
    active: true,
  },
  {
    id: 'demo-luzes-simples',
    name: 'Luzes Simples',
    duration_minutes: 120,
    price: 40,
    active: true,
  },
  {
    id: 'demo-luzes-completa',
    name: 'Luzes Completa',
    duration_minutes: 180,
    price: 70,
    active: true,
  },
  {
    id: 'demo-nevou-simples',
    name: 'Nevou Simples',
    duration_minutes: 120,
    price: 60,
    active: true,
  },
  {
    id: 'demo-nevou-completo',
    name: 'Nevou Completo',
    duration_minutes: 180,
    price: 90,
    active: true,
  },
  {
    id: 'demo-plano-mensal',
    name: 'Plano Mensal',
    duration_minutes: 40,
    price: 95,
    active: true,
  },
];
