
// ============================================================
// CONFIGURAÇÕES RÁPIDAS — mexa só aqui
// ============================================================
// ============================================================
// CONFIGURACAO DO RANKING - edite tudo aqui, nada mais precisa
// ser alterado em outra parte do arquivo.
// ============================================================
const CONFIG = {
  mesReferencia: "Setembro",
  ano: "2026",

  // Cidade/UF da filial — usada na arte "Destaque do Mês" (subtítulo,
  // embaixo do cargo). Troque pelo local real da sua filial.
  filialLocalizacao: "Alta Floresta D'Oeste - RO",

  // no mes o numero de vendas fica sempre oculto (proposital, gera
  // suspense) - so a % da meta e mostrada. Deixe false.
  mostrarVendasMensal: false,

  // botao "Anunciar Destaque" na tela cheia - ative so no fim do mes
  mostrarBotaoDestaque: false,

  // ---------- card "Meta da Semana" ----------
  semana: {
    dataLabel: "22 a 28 de Setembro",
    periodo: "01/09/2026 a 07/09/2026",
    vendasAtual: 4,     // soma de todas as vendas da semana (externo+interno)
    meta: 25,
    diasCorridos: 7,    // usado so para calcular a media diaria
  },

  // ---------- ritmo do mes (define verde/amarelo/vermelho) ----------
  mesRitmo: {
    diaAtual: 20,     // em que dia do mes estamos
    diasNoMes: 30,    // quantos dias tem o mes
  },

  // ---------- Metas da Filial (M1 / M2 / M3) ----------
  // semanal = vendas acumuladas na semana vs meta semanal de cada faixa
  // mensal  = vendas acumuladas no mês vs meta mensal de cada faixa
  metasFilial: {
    semanal: {
      m1: { atual: 4,  meta: 25 },
      m2: { atual: 4,  meta: 20 },
      m3: { atual: 4,  meta: 15 },
    },
    mensal: {
      m1: { atual: 72, meta: 100 },
      m2: { atual: 58, meta: 80  },
      m3: { atual: 40, meta: 60  },
    },
  },

  // ---------- grafico "Evolucao da Semana" ----------
  evolucaoSemana: [
    { dia: "Seg", vendas: 1 },
    { dia: "Ter", vendas: 2 },
    { dia: "Qua", vendas: 1 },
    { dia: "Qui", vendas: 0 },
    { dia: "Sex", vendas: 0 },
    { dia: "Sab", vendas: 0 },
    { dia: "Dom", vendas: 0 },
  ],

  // ---------- grafico "Vendas por Tipo de Plano" ----------
  vendasPorPlano: [
    { nome: "Plano 500MB", vendas: 2, cor: "#21d9ff" },
    { nome: "Plano 600MB", vendas: 1, cor: "#7c5cff" },
    { nome: "Plano 700MB", vendas: 1, cor: "#ffc94d" },
  ],

  // "Conquistas Recentes" agora é 100% automático — as entradas vêm de
  // detectarConquistasIndividuais() conforme os vendedores batem cada
  // meta de verdade. Fica vazio até a primeira conquista real acontecer.
  conquistas: [],
};

const PHOTOS = {
  lohayne: 'assets/images/team/lohayne.webp',
  gabriella: 'assets/images/team/gabriella.webp',
  lorena: 'assets/images/team/lorena.webp',
  ian: 'assets/images/team/ian.webp',
  william: 'assets/images/team/william.webp'
};

// ============================================================
// DADOS DE VENDAS — EDITE AQUI TODA SEMANA / TODO MÊS
// ============================================================
// ============================================================
// DADOS DE VENDAS - edite aqui toda semana / todo mes.
// "meta" dentro de cada vendedor e a meta semanal (ou mensal)
// individual dele - usada para calcular a % mostrada nos cards.
// ============================================================
const DATA = {
  semanal: {
    // não existe meta individual semanal (só mensal) — aqui é só a
    // quantidade de vendas na semana + "evolucao" (usado no card
    // "Maior Evolução" dos Destaques da Semana, é só um número que
    // você atualiza toda semana comparando com a semana anterior)
    meta: { atual: 4, meta: 25 },
    externo: [
      { id: 'ian',    vendas: 0, evolucao: 0 },
      { id: 'william', vendas: 1, evolucao: 1 },
    ],
    interno: [
      { id: 'lohayne',   vendas: 0, evolucao: 0 },
      { id: 'gabriella', vendas: 3, evolucao: 2 },
      { id: 'lorena',    vendas: 0, evolucao: -1 },
    ]
  },
  mensal: {
    // meta = meta individual mensal de cada vendedor (usada pra
    // calcular a % da meta e o selo de ritmo no ranking mensal)
    meta: { atual: 72, meta: 95 },
    externo: [
      // meta individual do vendedor externo = 14 vendas (nível de 20%
      // de comissão; a partir de 15 vendas a comissão sobe pra 40%)
      { id: 'ian',    vendas: 5,  meta: 14 },
      { id: 'william', vendas: 9,  meta: 14 },
    ],
    interno: [
      // meta individual do vendedor interno = 30 vendas (M3, o nível
      // base). Faixas maiores de comissão: M2 = 38 vendas, M1 = 47
      // vendas — ainda não usadas no cálculo, é só pra referência.
      { id: 'gabriella', vendas: 23, meta: 30 },
      { id: 'lorena',    vendas: 20, meta: 30 },
      { id: 'lohayne',   vendas: 17, meta: 30 },
    ]
  }
};

const RANK_STYLE = {
  1: { color: '#ffc94d', dark: '#c98f1c', glow: 'rgba(255,201,77,0.35)', height: 150, crown: true  },
  2: { color: '#cbd3dc', dark: '#8b93a1', glow: 'rgba(203,211,220,0.3)', height: 110, crown: false },
  3: { color: '#dd9a5c', dark: '#9c6431', glow: 'rgba(221,154,92,0.3)',  height: 80,  crown: false },
};

// ============================================================
// PESSOAS - nome + foto de cada vendedor, tudo puxado pelo "id".
// So existe aqui uma vez. Em qualquer lugar do arquivo que voce
// usar o id certo, o nome e a foto certos aparecem sozinhos.
// ============================================================
const PESSOAS = {
  // "sobrenome" e opcional, so usado na arte "Destaque do Mes"
  // (mostra o nome completo la). Deixe '' se nao quiser usar.
  lohayne:   { nome: 'Lohayne',   sobrenome: '', foto: PHOTOS.lohayne },
  gabriella: { nome: 'Gabriella', sobrenome: 'Gobatto', foto: PHOTOS.gabriella },
  lorena:    { nome: 'Lorena',    sobrenome: '', foto: PHOTOS.lorena },
  ian:       { nome: 'Ian',       sobrenome: '', foto: PHOTOS.ian },
  william:   { nome: 'William',   sobrenome: '', foto: PHOTOS.william },
};

// ============================================================
// MURAL DE DESTAQUES — histórico de quem ganhou cada mês
// Ao fechar um mês, adicione um novo bloco { mes, interno, externo }
// no TOPO da lista abaixo (assim o mais recente aparece primeiro).
// ============================================================
const HISTORICO_DESTAQUES = [
  {
    mes: "Setembro",
    interno: null,
    externo: null,
  },
  {
    mes: "Agosto",
    interno: { id: 'gabriella', vendas: 31 },
    externo: { id: 'william',    vendas: 14 },
  },
];

const reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

function formatVendas(v) {
  return `${v} ${v === 1 ? 'venda' : 'vendas'}`;
}

const numberAnimationByElement = new WeakMap();

function animateNumber(el, target, { duration = 900, suffixFn = null } = {}) {
  if (!el) return;
  const numericTarget = Number(target) || 0;
  const currentAnimation = numberAnimationByElement.get(el);
  const displayedValue = Number.parseInt(String(el.textContent || '').replace(/[^\d-]/g, ''), 10);
  if (currentAnimation?.target === numericTarget
    && (currentAnimation.frame || displayedValue === numericTarget)) return;
  if (currentAnimation?.frame) cancelAnimationFrame(currentAnimation.frame);

  const format = value => suffixFn ? suffixFn(value) : value;
  const from = Number.isFinite(displayedValue) ? displayedValue : 0;
  if (reduceMotion || from === numericTarget || duration <= 0) {
    el.textContent = format(numericTarget);
    numberAnimationByElement.set(el, { target: numericTarget, frame: 0 });
    return;
  }

  const animation = { target: numericTarget, frame: 0 };
  numberAnimationByElement.set(el, animation);
  const start = performance.now();
  function tick(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const value = Math.round(from + (numericTarget - from) * eased);
    el.textContent = format(value);
    if (p < 1) animation.frame = requestAnimationFrame(tick);
    else animation.frame = 0;
  }
  animation.frame = requestAnimationFrame(tick);
}
