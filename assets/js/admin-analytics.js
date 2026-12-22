// Analitica individual, fichas de progressao e relatorios associados.
let _analiticaRenderToken = 0;
const RANK_CARREIRA_ORDEM = ['D', 'C', 'B', 'A', 'S', 'SS'];
const RANK_CARREIRA_IMAGENS = {
  D: 'assets/images/ranks/rank-d.webp', C: 'assets/images/ranks/rank-c.webp',
  B: 'assets/images/ranks/rank-b.webp', A: 'assets/images/ranks/rank-a.webp',
  S: 'assets/images/ranks/rank-s.webp', SS: 'assets/images/ranks/rank-ss.webp',
};
const FAIXAS_XP_CARREIRA = [
  { rank: 'D', minimo: 0 }, { rank: 'C', minimo: 3000 },
  { rank: 'B', minimo: 9000 }, { rank: 'A', minimo: 18000 },
  { rank: 'S', minimo: 30000 }, { rank: 'SS', minimo: 45000 },
];
function calcularProgressoFaixa(valor, faixas) {
  const total = Math.max(0, Number(valor) || 0);
  const indiceAtual = faixas.reduce((indice, faixa, i) => total >= faixa.minimo ? i : indice, -1);
  const atual = indiceAtual >= 0 ? faixas[indiceAtual] : null;
  const proxima = faixas[indiceAtual + 1] || null;
  if (!proxima) return {
    valor: total, atual, proxima: null, dentroFaixa: 0, tamanhoFaixa: 0,
    percentual: 100, faltam: 0, maximo: true,
  };
  const inicio = atual?.minimo || 0;
  const tamanhoFaixa = proxima.minimo - inicio;
  const dentroFaixa = Math.max(0, total - inicio);
  return {
    valor: total, atual, proxima, dentroFaixa, tamanhoFaixa,
    percentual: tamanhoFaixa > 0 ? Math.min(100, dentroFaixa / tamanhoFaixa * 100) : 0,
    faltam: Math.max(0, proxima.minimo - total), maximo: false,
  };
}

function formatarPontosRank(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}

function preencherBarraProgressoFicha(prefixo, progresso, unidade) {
  const rank = document.getElementById(`an-card-${prefixo}-progress-rank`);
  const valor = document.getElementById(`an-card-${prefixo}-progress-value`);
  const barra = document.getElementById(`an-card-${prefixo}-progress-bar`);
  const trilho = barra?.closest('[role="progressbar"]');
  const nota = document.getElementById(`an-card-${prefixo}-progress-note`);
  if (!rank || !valor || !barra || !trilho || !nota) return;
  if (!progresso) {
    rank.textContent = 'Aguardando dados';
    valor.textContent = '—';
    barra.style.width = '0%';
    trilho.setAttribute('aria-valuenow', '0');
    nota.textContent = 'Dados insuficientes para calcular este progresso.';
    return;
  }
  rank.textContent = prefixo === 'career'
    ? (progresso.proxima ? `Próximo ${progresso.proxima.rank}` : `Rank ${progresso.atual?.rank || '—'}`)
    : progresso.atual ? `Rank ${progresso.atual.rank}` : `A caminho do rank ${progresso.proxima?.rank || '—'}`;
  valor.textContent = progresso.maximo
    ? `${formatarPontosRank(progresso.valor)}+ ${unidade}`
    : `${formatarPontosRank(progresso.dentroFaixa)} / ${formatarPontosRank(progresso.tamanhoFaixa)} ${unidade}${prefixo === 'career' || prefixo === 'month' ? ' nesta faixa' : ''}`;
  barra.style.width = `${progresso.percentual}%`;
  trilho.setAttribute('aria-valuenow', String(Math.round(progresso.percentual)));
  nota.textContent = progresso.maximo
    ? `Rank ${progresso.atual?.rank || ''} alcançado · faixa máxima atual.`
    : `Próximo rank ${progresso.proxima.rank} · faltam ${formatarPontosRank(progresso.faltam)} ${unidade}.`;
}

function formatarValorAnalitica(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function classificarRankCarreiraFechado(item, tipoFallback = 'interno') {
  const metaVendas = Number(item.meta_vendas || 0);
  const vendas = Number(item.vendas || 0);
  const renovacoes = Number(item.renovacoes || 0);
  const metaRenovacoes = Number(item.meta_renovacoes || 0);
  const ticket = Number(item.ticket_medio || 0);
  const tipo = item.tipo || tipoFallback;
  if (metaVendas <= 0 || ticket <= 0) return null;
  const pctVendas = vendas / metaVendas;
  const pctRenovacoes = metaRenovacoes > 0 ? renovacoes / metaRenovacoes : 0;
  const externo = tipo === 'externo';
  if (pctVendas >= 1.15 && (externo || pctRenovacoes >= 1.00) && ticket >= 130) return 'S';
  if (pctVendas >= 1.00 && (externo || pctRenovacoes >= 0.85) && ticket >= 120) return 'A';
  if (pctVendas >= 0.85 && (externo || pctRenovacoes >= 0.65) && ticket >= 115) return 'B';
  if (pctVendas >= 0.70 && (externo || pctRenovacoes >= 0.50) && ticket >= 110) return 'C';
  if (pctVendas >= 0.50 && ticket >= 105) return 'D';
  return null;
}

function calcularProgressoCarreira(historico, tipo) {
  const meses = new Map();
  (historico || []).forEach(item => {
    const chave = `${Number(item.ano)}-${String(Number(item.mes)).padStart(2, '0')}`;
    const atual = meses.get(chave);
    const rankCarreiraMes = classificarRankCarreiraFechado(item, tipo);
    // Se houve mais de um cadastro/regional para a mesma identidade no mês,
    // preserva o melhor rank de carreira calculado para esse período.
    if (!atual || RANK_CARREIRA_ORDEM.indexOf(rankCarreiraMes) > RANK_CARREIRA_ORDEM.indexOf(atual.rankCarreiraMes)) {
      meses.set(chave, { ...item, rankCarreiraMes });
    }
  });
  const ordenado = [...meses.values()].sort((a, b) => Number(a.ano) - Number(b.ano) || Number(a.mes) - Number(b.mes));
  let streakAtual = 0;
  for (let i = ordenado.length - 1; i >= 0; i--) {
    const item = ordenado[i];
    if (item.m1_vendas !== true) break;
    if (i < ordenado.length - 1) {
      const anterior = ordenado[i + 1];
      const mesAnterior = Number(item.ano) * 12 + Number(item.mes);
      const mesSeguinte = Number(anterior.ano) * 12 + Number(anterior.mes);
      if (mesSeguinte - mesAnterior !== 1) break;
    }
    streakAtual++;
  }
  let ssConquistado = false;
  for (let i = 0; i <= ordenado.length - 4; i++) {
    const janela = ordenado.slice(i, i + 4);
    const consecutivos = janela.every((item, index) => index === 0 || (Number(item.ano) * 12 + Number(item.mes)) - (Number(janela[index - 1].ano) * 12 + Number(janela[index - 1].mes)) === 1);
    if (consecutivos && janela.every(item => item.m1_vendas === true) && (tipo === 'externo' || janela[3].m1_renovacoes === true)) {
      ssConquistado = true;
      break;
    }
  }
  const melhoresRanks = ordenado.map(item => item.rankCarreiraMes).filter(rank => RANK_CARREIRA_ORDEM.includes(rank));
  const rankCarreira = ssConquistado ? 'SS' : melhoresRanks.reduce((melhor, rank) => RANK_CARREIRA_ORDEM.indexOf(rank) > RANK_CARREIRA_ORDEM.indexOf(melhor) ? rank : melhor, 'D');
  return { rankCarreira, streakAtual: Math.min(4, streakAtual), ssConquistado, mesesFechados: ordenado.length };
}

let _analiticaVendedores = [];
let _analiticaContextoPeriodo = null;
let _celebracaoContextoPeriodo = null;
const _contextosPeriodoHistorico = new Map();

const ADM_MONTH_LABELS = Array.from({ length: 12 }, (_, mes) =>
  new Date(2026, mes, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
);
function formatarMesSeletorADM(chave) {
  const correspondencia = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(chave || ''));
  if (!correspondencia) return 'Selecionar mês';
  const nomeMes = new Date(Number(correspondencia[1]), Number(correspondencia[2]) - 1, 1)
    .toLocaleDateString('pt-BR', { month: 'long' });
  return `${nomeMes.charAt(0).toLocaleUpperCase('pt-BR')}${nomeMes.slice(1)} de ${correspondencia[1]}`;
}
function chaveMesAtualLocalADM() {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
}

function atualizarSeletorMesADM(input) {
  const wrapper = input?.closest('.adm-month-picker');
  if (!wrapper) return;
  const botao = wrapper.querySelector('.adm-month-trigger');
  const rotulo = wrapper.querySelector('.adm-month-trigger-label');
  const anoEl = wrapper.querySelector('.adm-month-year');
  const grade = wrapper.querySelector('.adm-month-grid');
  if (!botao || !rotulo || !anoEl || !grade) return;

  const selecionado = input.value;
  const max = input.max || '9999-12';
  const min = input.min || '0001-01';
  const anoVisual = Number(wrapper.dataset.year || selecionado.slice(0, 4) || new Date().getFullYear());
  const indice = chave => Number(chave.slice(0, 4)) * 12 + Number(chave.slice(5, 7));
  const minimo = indice(min);
  const maximo = indice(max);
  const anoDisponivel = ano => (ano * 12 + 12) >= minimo && (ano * 12 + 1) <= maximo;

  rotulo.textContent = formatarMesSeletorADM(selecionado);
  botao.setAttribute('aria-label', `${input.dataset.monthLabel || 'Mês'}: ${formatarMesSeletorADM(selecionado)}`);
  botao.disabled = input.disabled;
  anoEl.textContent = String(anoVisual);
  wrapper.querySelectorAll('[data-adm-month-year-step]').forEach(controle => {
    const proximoAno = anoVisual + Number(controle.dataset.admMonthYearStep);
    controle.disabled = input.disabled || proximoAno < 1 || proximoAno > 9999 || !anoDisponivel(proximoAno);
  });
  const botaoAtual = wrapper.querySelector('[data-adm-month-current]');
  const mesAtual = chaveMesAtualLocalADM();
  if (botaoAtual) botaoAtual.disabled = input.disabled || indice(mesAtual) < minimo || indice(mesAtual) > maximo;

  grade.replaceChildren();
  ADM_MONTH_LABELS.forEach((label, index) => {
    const chave = `${anoVisual}-${String(index + 1).padStart(2, '0')}`;
    const valor = indice(chave);
    const opcao = document.createElement('button');
    opcao.type = 'button';
    opcao.className = 'adm-month-option';
    opcao.dataset.monthValue = chave;
    opcao.textContent = label;
    opcao.disabled = input.disabled || valor < minimo || valor > maximo;
    opcao.setAttribute('aria-pressed', String(chave === selecionado));
    if (chave === selecionado) opcao.classList.add('is-selected');
    grade.appendChild(opcao);
  });
}

function inicializarSeletoresMesADM() {
  document.querySelectorAll('#adm-panel input[type="month"]').forEach(input => {
    if (input.closest('.adm-month-picker')) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'adm-month-picker';
    wrapper.dataset.year = String(Number(input.value.slice(0, 4)) || new Date().getFullYear());
    const label = [...document.querySelectorAll('label[for]')].find(item => item.htmlFor === input.id)
      || input.closest('.adm-field')?.querySelector('label');
    wrapper.dataset.monthLabel = input.getAttribute('aria-label') || label?.textContent.trim() || 'Mês';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    input.hidden = true;
    input.setAttribute('aria-hidden', 'true');
    input.tabIndex = -1;

    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'adm-month-trigger';
    botao.id = `adm-month-trigger-${input.id}`;
    botao.setAttribute('aria-haspopup', 'dialog');
    botao.setAttribute('aria-expanded', 'false');
    botao.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M6 2.5v3M14 2.5v3M3 8h14"/></svg><span class="adm-month-trigger-label"></span><span class="adm-month-chevron" aria-hidden="true">⌄</span>';
    const popover = document.createElement('div');
    popover.className = 'adm-month-popover';
    popover.id = `adm-month-popover-${input.id}`;
    popover.hidden = true;
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', `Selecionar ${wrapper.dataset.monthLabel.toLowerCase()}`);
    botao.setAttribute('aria-controls', popover.id);
    popover.innerHTML = '<div class="adm-month-popover-head"><button type="button" data-adm-month-year-step="-1" aria-label="Ano anterior">‹</button><strong class="adm-month-year"></strong><button type="button" data-adm-month-year-step="1" aria-label="Próximo ano">›</button></div><div class="adm-month-grid" role="group" aria-label="Meses disponíveis"></div><button type="button" class="adm-month-current" data-adm-month-current>Este mês</button>';
    wrapper.append(botao, popover);

    if (label) label.htmlFor = botao.id;
    botao.addEventListener('click', () => {
      atualizarSeletorMesADM(input);
      popover.hidden = !popover.hidden;
      botao.setAttribute('aria-expanded', String(!popover.hidden));
      wrapper.classList.toggle('is-open', !popover.hidden);
      if (!popover.hidden) popover.querySelector('.adm-month-option[aria-pressed="true"]:not(:disabled), .adm-month-option:not(:disabled)')?.focus({ preventScroll: true });
    });
    popover.addEventListener('click', event => {
      const passo = event.target.closest('[data-adm-month-year-step]');
      if (passo) {
        wrapper.dataset.year = String(Number(wrapper.dataset.year) + Number(passo.dataset.admMonthYearStep));
        atualizarSeletorMesADM(input);
        return;
      }
      let valor = event.target.closest('[data-month-value]')?.dataset.monthValue;
      if (event.target.closest('[data-adm-month-current]')) valor = chaveMesAtualLocalADM();
      if (!valor) return;
      input.value = valor;
      wrapper.dataset.year = valor.slice(0, 4);
      atualizarSeletorMesADM(input);
      popover.hidden = true;
      botao.setAttribute('aria-expanded', 'false');
      wrapper.classList.remove('is-open');
      botao.focus({ preventScroll: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    input.addEventListener('change', () => atualizarSeletorMesADM(input));
    new MutationObserver(() => atualizarSeletorMesADM(input)).observe(input, { attributes: true, attributeFilter: ['disabled', 'min', 'max'] });
    atualizarSeletorMesADM(input);
  });

  if (!document.documentElement.dataset.admMonthPickerEvents) {
    document.documentElement.dataset.admMonthPickerEvents = 'bound';
    document.addEventListener('click', event => {
      if (event.target.closest('.adm-month-picker')) return;
      document.querySelectorAll('.adm-month-picker.is-open').forEach(wrapper => {
        wrapper.classList.remove('is-open');
        const popover = wrapper.querySelector('.adm-month-popover');
        const botao = wrapper.querySelector('.adm-month-trigger');
        if (popover) popover.hidden = true;
        botao?.setAttribute('aria-expanded', 'false');
      });
      if (event.target.closest('#adm-panel')) {
        setTimeout(() => document.querySelectorAll('#adm-panel input[type="month"]').forEach(atualizarSeletorMesADM), 0);
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      document.querySelectorAll('.adm-month-picker.is-open').forEach(wrapper => {
        wrapper.classList.remove('is-open');
        const popover = wrapper.querySelector('.adm-month-popover');
        const botao = wrapper.querySelector('.adm-month-trigger');
        if (popover) popover.hidden = true;
        botao?.setAttribute('aria-expanded', 'false');
        botao?.focus();
      });
    });
  }
}
window.atualizarSeletorMesADM = atualizarSeletorMesADM;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicializarSeletoresMesADM, { once: true });
else inicializarSeletoresMesADM();

function chaveMesPeriodo(mes) { return `${Number(mes?.ano)}-${String(Number(mes?.mesNum)).padStart(2, '0')}`; }

function periodoMesPorChave(chave) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(chave || ''))) throw new Error('Selecione um mês válido.');
  const [ano, mesNum] = chave.split('-').map(Number);
  const inicio = new Date(ano, mesNum - 1, 1);
  const fim = new Date(ano, mesNum, 0);
  const fmt = data => `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
  const mesNome = inicio.toLocaleDateString('pt-BR', { month: 'long' });
  return { de: fmt(inicio), ate: fmt(fim), mesNome, mesNum, ano, diasNoMes: fim.getDate(), diaAtual: fim.getDate(), diasRestantes: 0 };
}

function contextoAnaliticaAtual() {
  return { d: _ultimoProcessado, mes: _cache.mes, cache: _cache, vendedores: _cache.vendedores || [], filialId: String(window.FILIAL_ATUAL_ID || '') };
}

function contextoAnaliticaSelecionado() {
  if (_analiticaContextoPeriodo && _analiticaContextoPeriodo.filialId !== String(window.FILIAL_ATUAL_ID || '')) _analiticaContextoPeriodo = null;
  if (_celebracaoContextoPeriodo && _celebracaoContextoPeriodo.filialId !== String(window.FILIAL_ATUAL_ID || '')) _celebracaoContextoPeriodo = null;
  return _analiticaContextoPeriodo || contextoAnaliticaAtual();
}

function contextoCelebracaoSelecionado() {
  if (_celebracaoContextoPeriodo && _celebracaoContextoPeriodo.filialId !== String(window.FILIAL_ATUAL_ID || '')) _celebracaoContextoPeriodo = null;
  return _celebracaoContextoPeriodo || contextoAnaliticaAtual();
}

async function carregarContextoPeriodoHistorico(chave) {
  const mesAtual = chaveMesPeriodo(_cache.mes || calcularPeriodoMes());
  if (chave === mesAtual) return contextoAnaliticaAtual();
  const cacheKey = `${window.FILIAL_ATUAL_ID}:${chave}`;
  if (_contextosPeriodoHistorico.has(cacheKey)) return _contextosPeriodoHistorico.get(cacheKey);
  const carregar = (async () => {
    const mes = periodoMesPorChave(chave);
    const vendedores = (_cache.vendedores || []).filter(v => v.ativo !== false);
    const ids = vendedores.map(v => v.id);
    const [vendasMes, vendasOrigemMes, vendasFiliais, metasFilial, metasRenovCancel,
      metasRenovacaoFilial, metasRenovacaoIndividual, metas, renovacoesMes, ranksMensais] = await Promise.all([
      loadVendas(mes.de, mes.ate),
      loadVendasOrigem(mes.de, mes.ate),
      loadVendasOutrasFiliais(mes.de, mes.ate),
      loadMetasFilial(mes.mesNum, mes.ano),
      loadMetasRenovCancel(mes.mesNum, mes.ano),
      loadMetasRenovacaoFilial(mes.mesNum, mes.ano),
      loadMetasRenovacaoIndividual(mes.mesNum, mes.ano, ids),
      loadMetas(mes.mesNum, mes.ano, ids),
      loadRenovacoesMensais(mes.mesNum, mes.ano),
      loadRankMensalFilial(mes.mesNum, mes.ano),
    ]);
    if (_rankMensalErro) throw new Error(`Não foi possível consultar o rank de ${mes.mesNome} ${mes.ano}: ${_rankMensalErro}`);
    const encontrarPorId = (lista, id) => (lista || []).find(item => String(item.vendedor_id) === String(id));
    const intMes = [];
    const extMes = [];
    vendedores.filter(v => v.participa_ranking !== false).forEach(cadastro => {
      const rank = encontrarPorId(ranksMensais, cadastro.id) || {};
      const meta = encontrarPorId(metas, cadastro.id) || {};
      const vendasDiretas = (vendasMes || []).filter(item => String(item.vendedor_id) === String(cadastro.id)
        && !(cadastro.tipo === 'externo' && (item.fora_filial === true || isVendaRecebidaDeOutraFilial(item))));
      const vendasOrigem = cadastro.tipo === 'interno'
        ? (vendasOrigemMes || []).filter(item => String(item.vendedor_id) === String(cadastro.id) && item.tipo === 'interno') : [];
      const quantidadeDireta = vendasDiretas.length;
      const quantidadeOrigem = vendasOrigem.reduce((total, item) => total + Number(item.vendas || 0), 0);
      const valorDireto = vendasDiretas.reduce((total, item) => total + Number(item.valor_total ?? item.valor_plano ?? item.valor ?? 0), 0);
      const valorOrigem = vendasOrigem.reduce((total, item) => total + Number(item.valor || 0), 0);
      const vendas = Number(rank.vendas ?? quantidadeDireta + quantidadeOrigem);
      const valor = Number(rank.valor_vendas ?? valorDireto + valorOrigem);
      const registro = {
        ...cadastro, vendas, valor, valor_total: valor,
        meta: Number(rank.meta_vendas ?? (cadastro.tipo === 'interno' ? meta.meta_m3 : meta.meta_vendas) ?? 0),
      };
      (cadastro.tipo === 'externo' ? extMes : intMes).push(registro);
    });
    const d = { mes, intMes, extMes };
    const cache = {
      ..._cache, mes, vendasMes: vendasMes || [], vendasOrigemMes: vendasOrigemMes || [],
      vendasFiliais: vendasFiliais || [], metasFilial, metasRenovCancel, metasRenovacaoFilial,
      metasRenovacaoIndividual: metasRenovacaoIndividual || [], metas: metas || [],
      renovacoesMes: renovacoesMes || [], ranksMensais: ranksMensais || [],
    };
    return { d, mes, cache, vendedores, filialId: String(window.FILIAL_ATUAL_ID || '') };
  })();
  _contextosPeriodoHistorico.set(cacheKey, carregar);
  try { return await carregar; }
  catch (error) { _contextosPeriodoHistorico.delete(cacheKey); throw error; }
}

async function alterarPeriodoAnalitica(chave) {
  const input = document.getElementById('an-period-select');
  const resumo = document.getElementById('an-roster-summary');
  if (!chave) return;
  if (input) input.disabled = true;
  if (resumo) resumo.textContent = 'Carregando os resultados do período…';
  try {
    const contexto = await carregarContextoPeriodoHistorico(chave);
    _analiticaContextoPeriodo = chave === chaveMesPeriodo(_cache.mes || calcularPeriodoMes()) ? null : contexto;
    await renderizarAnaliticaPerfis();
  } catch (error) {
    console.error('[alterarPeriodoAnalitica]', error);
    if (input) input.value = chaveMesPeriodo(contextoAnaliticaSelecionado().mes || _cache.mes || calcularPeriodoMes());
    if (resumo) resumo.textContent = error.message || 'Não foi possível carregar este período.';
    showToast(error.message || 'Não foi possível carregar a análise deste mês.', 'error');
  } finally { if (input) input.disabled = false; }
}

async function alterarPeriodoCelebracoes(chave) {
  const input = document.getElementById('cel-periodo');
  if (!chave) return;
  if (input) input.max = chaveMesPeriodo(_cache.mes || calcularPeriodoMes());
  if (input) input.disabled = true;
  configurarBotoesCelebracao(true, 'Carregando resultados do mês…');
  try {
    const contexto = await carregarContextoPeriodoHistorico(chave);
    _celebracaoContextoPeriodo = chave === chaveMesPeriodo(_cache.mes || calcularPeriodoMes()) ? null : contexto;
    atualizarMetasCelebraveis();
    const info = document.getElementById('cel-preview-info');
    if (info && !document.getElementById('cel-vendedor')?.value) info.textContent = `Período selecionado: ${contexto.mes.mesNome} ${contexto.mes.ano}.`;
    configurarBotoesCelebracao(false);
  } catch (error) {
    console.error('[alterarPeriodoCelebracoes]', error);
    if (input) input.value = chaveMesPeriodo(contextoCelebracaoSelecionado().mes || _cache.mes || calcularPeriodoMes());
    configurarBotoesCelebracao(false, error.message || 'Não foi possível carregar este período.');
    showToast(error.message || 'Não foi possível carregar as celebrações deste mês.', 'error');
  } finally { if (input) input.disabled = false; }
}

function obterPerfilAnaliticoPorId(id) {
  const contexto = contextoAnaliticaSelecionado();
  if (!id || !contexto.d) return null;
  const cadastro = (contexto.vendedores || []).find(item => String(item.id) === String(id));
  const vendedorRegistrado = [...(contexto.d.intMes || []), ...(contexto.d.extMes || [])]
    .find(item => String(item.id) === String(id));
  const vendedor = vendedorRegistrado || (cadastro ? { ...cadastro, vendas: 0, valor: 0, valor_total: 0, meta: Number(cadastro.meta || 0) } : null);
  if (!vendedor) return null;
  const rank = (contexto.cache.ranksMensais || []).find(item => String(item.vendedor_id) === String(id)) || null;
  const renovacao = (contexto.cache.renovacoesMes || [])?.find(item => String(item.vendedor_id) === String(id));
  const metasVendas = (contexto.cache.metas || []).find(item => String(item.vendedor_id) === String(id)) || {};
  const metasRenovacao = (contexto.cache.metasRenovacaoIndividual || [])
    .find(item => String(item.vendedor_id) === String(id)) || {};
  return { vendedor, cadastro, rank, renovacao, metasVendas, metasRenovacao, tipo: vendedor.tipo || cadastro?.tipo || 'interno' };
}

function obterPerfilAnaliticoSelecionado() {
  return obterPerfilAnaliticoPorId(document.getElementById('an-vendedor-select')?.value);
}

function renderizarProgressoMetasFicha(vendas, metas = {}, tipo = 'interno', metaFallback = 0) {
  const atual = Math.max(0, Number(vendas) || 0);
  const externo = tipo === 'externo';
  const etapas = externo
    ? [{ nome: 'Meta', meta: Number(metas.meta_vendas || metaFallback || 0), descricao: 'Meta individual' }]
    : [
      { nome: 'M3', meta: Number(metas.meta_m3 || 0), descricao: 'Primeira etapa' },
      { nome: 'M2', meta: Number(metas.meta_m2 || 0), descricao: 'Etapa intermediária' },
      { nome: 'M1', meta: Number(metas.meta_m1 || 0), descricao: 'Etapa avançada' },
    ].filter(etapa => etapa.meta > 0);
  const container = document.getElementById('an-card-attributes-list');
  if (!container) return;
  if (!etapas.length) {
    container.innerHTML = '<p class="an-card-goal-empty">As metas deste período ainda não foram configuradas.</p>';
    return;
  }
  const indiceAtual = etapas.findIndex(etapa => atual < etapa.meta);
  const etapaAtual = indiceAtual < 0 ? null : etapas[indiceAtual];
  const percentualAtual = etapaAtual ? Math.min(100, Math.round(atual / etapaAtual.meta * 100)) : 100;
  const resumo = externo
    ? (etapaAtual ? 'Sua meta individual está em andamento.' : 'Meta individual concluída. Parabéns pelo resultado!')
    : (etapaAtual
      ? `${etapaAtual.nome} é sua etapa atual. Conclua esta meta para avançar à próxima.`
      : 'M3, M2 e M1 concluídas. Você alcançou todas as etapas do mês!');
  const linhas = etapas.map((etapa, indice) => {
    const concluida = atual >= etapa.meta;
    const emAndamento = !concluida && indice === indiceAtual;
    const percentual = concluida ? 100 : emAndamento ? Math.min(100, Math.round(atual / etapa.meta * 100)) : 0;
    const status = concluida
      ? 'Concluída'
      : emAndamento
        ? `${atual} de ${etapa.meta} · faltam ${etapa.meta - atual}`
        : `Depois da ${etapas[indice - 1]?.nome || 'etapa anterior'}`;
    return `<div class="an-card-goal-step${concluida ? ' is-complete' : ''}${emAndamento ? ' is-current' : ' is-locked'}"><span class="an-card-goal-badge">${concluida ? '✓' : escapeHtmlText(etapa.nome)}</span><div class="an-card-goal-copy"><div><b>${escapeHtmlText(etapa.nome)} · ${escapeHtmlText(etapa.descricao)}</b><small>${escapeHtmlText(status)}</small></div><i class="an-card-goal-track"><i style="width:${percentual}%"></i></i></div><strong>${escapeHtmlText(String(etapa.meta))} vendas</strong></div>`;
  }).join('');
  container.innerHTML = `<div class="an-card-goal-summary"><div><small>${etapaAtual ? `ETAPA ATUAL · ${escapeHtmlText(etapaAtual.nome)}` : 'JORNADA CONCLUÍDA'}</small><strong>${escapeHtmlText(resumo)}</strong></div>${etapaAtual ? `<b>${percentualAtual}%</b>` : '<b>✓</b>'}</div><div class="an-card-goal-steps">${linhas}</div>`;
}

function renderizarAtributosComerciais(selecionado, dados, contexto) {
  const chart = document.getElementById('an-radar-chart');
  const legend = document.getElementById('an-attributes-legend');
  const note = document.getElementById('an-attributes-note');
  const insights = document.getElementById('an-attributes-insights');
  if (!chart || !legend) return;
  const { vendas, metaVendas, ticket, referencia, renovacoes, metaRenovacoes, diasNoMes, ano, mesNum } = contexto;
  const { vendasDiretas = [], vendasOrigem = [] } = dados || {};
  const externo = selecionado.tipo === 'externo';
  const fim = new Date(ano, mesNum, 0).getDate();
  const hoje = new Date();
  const mesmoMes = hoje.getFullYear() === ano && hoje.getMonth() + 1 === mesNum;
  const diaCorte = mesmoMes ? Math.min(hoje.getDate(), fim) : fim;
  const vendasPorDia = new Map();
  const registrar = (item, quantidade = 1) => {
    const data = String(item.data_venda || item.dia || '').slice(0, 10);
    const dia = Number(data.slice(8, 10));
    if (!data || !dia || dia > diasNoMes) return;
    vendasPorDia.set(data, (vendasPorDia.get(data) || 0) + quantidade);
  };
  vendasDiretas.forEach(item => registrar(item, 1));
  vendasOrigem.forEach(item => registrar(item, Number(item.vendas || 0)));
  const fimAtual = new Date(ano, mesNum - 1, diaCorte);
  const inicioAtual = new Date(fimAtual); inicioAtual.setDate(inicioAtual.getDate() - 6);
  const inicioAnterior = new Date(inicioAtual); inicioAnterior.setDate(inicioAnterior.getDate() - 7);
  const fimAnterior = new Date(inicioAtual); fimAnterior.setDate(fimAnterior.getDate() - 1);
  const dataChave = data => `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
  const somarPeriodo = (inicio, fim) => [...vendasPorDia.entries()].reduce((total, [data, qtd]) => total + (data >= dataChave(inicio) && data <= dataChave(fim) ? qtd : 0), 0);
  const semanaAtual = somarPeriodo(inicioAtual, fimAtual);
  const semanaAnterior = somarPeriodo(inicioAnterior, fimAnterior);
  const janelaAnteriorCompleta = inicioAnterior >= new Date(ano, mesNum - 1, 1);
  const evolucao = janelaAnteriorCompleta && semanaAnterior > 0 ? Math.round((semanaAtual - semanaAnterior) / semanaAnterior * 100) : null;
  const detalheSemanal = !janelaAnteriorCompleta
    ? 'Ainda não há uma janela anterior completa de 7 dias dentro do mês.'
    : semanaAnterior > 0
      ? `${semanaAtual} ativações nos últimos 7 dias, contra ${semanaAnterior} nos 7 anteriores (${evolucao > 0 ? '+' : ''}${semanaAtual - semanaAnterior}). Usa a data de ativação.`
      : `${semanaAtual} ativações nos últimos 7 dias; a janela anterior teve 0, então não há base para calcular variação percentual.`;
  const indicadores = [
    { nome: 'Meta de vendas', curto: 'Vendas', valor: metaVendas > 0 ? vendas / metaVendas * 100 : null, detalhe: metaVendas > 0 ? `${Math.round(vendas / metaVendas * 100)}% da meta mensal` : 'Meta não cadastrada' },
    { nome: 'Ticket médio', curto: 'Ticket', valor: referencia > 0 ? ticket / referencia * 100 : null, detalhe: referencia > 0 ? `${Math.round(ticket / referencia * 100)}% da referência regional` : 'Referência indisponível' },
    { nome: 'Variação recente', curto: 'Variação', valor: evolucao == null ? null : (semanaAtual / semanaAnterior) * 100, detalhe: detalheSemanal, exibicao: evolucao == null ? 'Sem base' : `${evolucao > 0 ? '+' : ''}${evolucao}%` },
  ];
  if (!externo) indicadores.push({
    nome: 'Renovações', curto: 'Renovações',
    valor: metaRenovacoes > 0 ? renovacoes / metaRenovacoes * 100 : null,
    detalhe: metaRenovacoes > 0 ? `${Math.round(renovacoes / metaRenovacoes * 100)}% da meta M1` : 'Meta de renovação não cadastrada',
  });
  const cardIndicators = document.getElementById('an-card-attributes-list');
  if (cardIndicators) {
    renderizarProgressoMetasFicha(vendas, contexto.metasVendas, selecionado.tipo, metaVendas);
  }
  const indicadoresRadar = indicadores.filter(item => item.valor != null && Number.isFinite(item.valor));
  const maiorValorRadar = Math.max(100, ...indicadoresRadar.map(item => item.valor));
  const maximo = Math.max(150, Math.ceil(maiorValorRadar / 50) * 50);
  const niveisRadar = [...new Set([100, Math.round(maximo / 2 / 10) * 10, maximo])].filter(nivel => nivel > 0).sort((a, b) => a - b);
  const centroX = 210, centroY = 150, raio = 102;
  const quantidade = indicadoresRadar.length;
  const ponto = (indice, nivel) => {
    const angulo = (-90 + indice * 360 / quantidade) * Math.PI / 180;
    const distancia = raio * nivel / maximo;
    return [centroX + Math.cos(angulo) * distancia, centroY + Math.sin(angulo) * distancia];
  };
  const pontosPoligono = nivel => indicadoresRadar.map((_, i) => ponto(i, nivel).map(n => n.toFixed(1)).join(',')).join(' ');
  const grades = niveisRadar.map(nivel => `<polygon class="an-radar-grid ${nivel === 100 ? 'is-reference' : ''}" points="${pontosPoligono(nivel)}"></polygon>`).join('');
  const escalaRadar = quantidade ? niveisRadar.map(nivel => {
    const [, y] = ponto(0, nivel);
    return `<text class="an-radar-scale-label" x="216" y="${(y - 3).toFixed(1)}">${nivel}%</text>`;
  }).join('') : '';
  const eixos = indicadoresRadar.map((item, i) => {
    const [x, y] = ponto(i, maximo);
    const angulo = (-90 + i * 360 / quantidade) * Math.PI / 180;
    const lx = centroX + Math.cos(angulo) * 126;
    const ly = centroY + Math.sin(angulo) * 126;
    const ancoragem = lx < centroX - 10 ? 'end' : lx > centroX + 10 ? 'start' : 'middle';
    return `<line class="an-radar-axis" x1="${centroX}" y1="${centroY}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"></line><text class="an-radar-label" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${ancoragem}">${escapeHtmlText(item.curto)}</text>`;
  }).join('');
  const preenchimento = indicadoresRadar.map((item, i) => ponto(i, Math.min(maximo, Math.max(0, item.valor))).map(n => n.toFixed(1)).join(',')).join(' ');
  const dots = indicadoresRadar.map((item, i) => { const [x, y] = ponto(i, Math.min(maximo, Math.max(0, item.valor))); return `<circle class="an-radar-point" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"></circle>`; }).join('');
  chart.innerHTML = indicadoresRadar.length >= 3
    ? `<svg viewBox="0 0 420 300" role="img" aria-label="Radar dos indicadores comparáveis. Escala dinâmica até ${maximo} por cento; 100 por cento representa a meta ou referência, e para variação recente representa estabilidade frente aos sete dias anteriores.">${grades}${escalaRadar}${eixos}<polygon class="an-radar-area" points="${preenchimento}"></polygon>${dots}</svg>`
    : '<p class="an-radar-empty">Ainda não há três indicadores com meta ou referência para comparar neste gráfico.</p>';
  const legendaEscala = `Escala do radar: 0–${maximo}% · 100% = meta/referência; variação recente usa 100% como estabilidade.`;
  const scaleNote = document.getElementById('an-attributes-scale');
  const cardScaleNote = document.getElementById('an-card-attributes-scale');
  if (scaleNote) scaleNote.textContent = `Escala até ${maximo}% · referência 100%`;
  if (cardScaleNote) cardScaleNote.textContent = `Escala até ${maximo}% · referência 100%`;
  legend.innerHTML = indicadores.map(item => {
    const exibicao = item.exibicao || (item.valor == null ? 'Sem base' : `${Math.round(item.valor)}%`);
    return `<li><span><b>${escapeHtmlText(item.nome)}</b><small>${escapeHtmlText(item.detalhe)}</small></span><strong>${escapeHtmlText(exibicao)}</strong></li>`;
  }).join('');
  if (note) note.textContent = `${legendaEscala} A variação compara duas janelas de 7 dias pela data de ativação — ela não mede o início da negociação nem exige fechamento diário.${externo ? '' : ' Renovações contam apenas para vendedores internos.'}`;
  if (insights) {
    const comparaveis = indicadores.filter(item => item.valor != null && item.nome !== 'Renovações' && item.nome !== 'Variação recente');
    const maisForte = [...comparaveis].filter(item => item.valor >= 100).sort((a, b) => b.valor - a.valor)[0];
    const abaixo = [...comparaveis].filter(item => item.valor < 100).sort((a, b) => a.valor - b.valor)[0];
    const cards = [];
    if (maisForte) cards.push(`<article class="an-attribute-insight is-positive"><span>CONQUISTA DO PERÍODO</span><p>${escapeHtmlText(maisForte.nome)}: ${escapeHtmlText(maisForte.detalhe)}.</p></article>`);
    if (abaixo) {
      let textoAtencao = `${abaixo.nome} está em ${Math.round(abaixo.valor)}% da referência.`;
      if (abaixo.nome === 'Meta de vendas') textoAtencao = `Faltam ${Math.max(0, metaVendas - vendas)} vendas para alcançar a meta mensal.`;
      else if (abaixo.nome === 'Ticket médio') textoAtencao = `Ticket em ${Math.round(abaixo.valor)}% da referência regional; diferença de R$ ${formatarValorAnalitica(Math.max(0, referencia - ticket))}.`;
      else if (abaixo.nome === 'Variação recente') textoAtencao = `${semanaAtual} ativações nos últimos 7 dias vs. ${semanaAnterior} nos 7 anteriores; a variação usa a data de ativação.`;
      else if (abaixo.nome === 'Renovações') textoAtencao = `Foram registradas ${renovacoes} renovações em ${new Date(ano, mesNum - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })}.`;
      cards.push(`<article class="an-attribute-insight is-focus"><span>PRÓXIMO PASSO</span><p>${escapeHtmlText(textoAtencao)}</p></article>`);
    }
    insights.innerHTML = cards.join('');
    insights.hidden = cards.length === 0;
  }
  return { semanaAtual, semanaAnterior };
}

function renderizarGraficosPerfilAnalitico(selecionado) {
  const cache = contextoAnaliticaSelecionado().cache;
  const id = String(selecionado.cadastro?.id ?? selecionado.vendedor?.id ?? '');
  const externo = selecionado.tipo === 'externo';
  const vendasDiretas = (cache.vendasMes || []).filter(v => {
    if (String(v.vendedor_id) !== id) return false;
    return !(externo && (v.fora_filial === true || isVendaRecebidaDeOutraFilial(v)));
  });
  const vendasOrigem = !externo ? (cache.vendasOrigemMes || []).filter(v =>
    String(v.vendedor_id) === id && v.tipo === 'interno'
  ) : [];
  const origemPorDia = new Map();
  vendasOrigem.forEach(v => origemPorDia.set(v.dia, (origemPorDia.get(v.dia) || 0) + Number(v.vendas || 0)));
  const mesRef = cache.mes || {};
  const ano = Number(mesRef.ano || _ultimoProcessado?.mes?.ano || new Date().getFullYear());
  const mesNum = Number(mesRef.mesNum || _ultimoProcessado?.mes?.mesNum || new Date().getMonth() + 1);
  const diasNoMes = new Date(ano, mesNum, 0).getDate();
  const nomeMesRef = mesRef.mesNome || new Date(ano, mesNum - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  const vendasPorDia = Array.from({ length: diasNoMes }, (_, i) => ({ dia: i + 1, quantidade: 0 }));
  vendasDiretas.forEach(v => {
    const dia = Number(String(v.data_venda || '').slice(8, 10));
    if (dia > 0 && dia <= diasNoMes) vendasPorDia[dia - 1].quantidade++;
  });
  origemPorDia.forEach((quantidade, data) => {
    const dia = Number(String(data || '').slice(8, 10));
    if (dia > 0 && dia <= diasNoMes) vendasPorDia[dia - 1].quantidade += quantidade;
  });
  const totalDiario = vendasPorDia.reduce((total, item) => total + item.quantidade, 0);
  const maxDia = Math.max(1, ...vendasPorDia.map(item => item.quantidade));
  const chartDaily = document.getElementById('an-daily-chart');
  const chartTotal = document.getElementById('an-daily-total');
  const chartNote = document.getElementById('an-daily-note');
  const lastDay = document.getElementById('an-chart-last-day');
  if (chartDaily) {
    chartDaily.innerHTML = vendasPorDia.map(item => {
      const height = item.quantidade ? Math.max(5, Math.round(item.quantidade / maxDia * 100)) : 0;
      return `<span class="an-day-column" title="Dia ${item.dia}: ${item.quantidade} ativação(ões)" aria-label="Dia ${item.dia}: ${item.quantidade} ativação(ões)"><i style="height:${height}%"></i><small>${item.dia % 5 === 0 || item.dia === 1 ? item.dia : ''}</small></span>`;
    }).join('');
  }
  if (chartTotal) chartTotal.textContent = `${totalDiario} ativações`;
  if (chartNote) chartNote.textContent = vendasOrigem.length
    ? `Contagem pela data de ativação. Inclui ${vendasOrigem.reduce((t, v) => t + Number(v.vendas || 0), 0)} ativação(ões) originada(s) em outras filiais.`
    : 'Contagem distribuída pela data de ativação registrada no sistema.';
  if (lastDay) lastDay.textContent = String(diasNoMes);

  const planos = cache.planos || [];
  const categorias = cache.categoriasPlanos || [];
  const cores = ['#22d3ee', '#8b7cff', '#34d399', '#fbbf24', '#fb7185', '#60a5fa', '#f97316', '#c084fc'];
  const porPlano = new Map();
  const porCategoria = new Map();
  let planosSemDetalhe = 0;
  vendasDiretas.forEach(v => {
    const planoId = String(v.plano_id ?? v.planos?.id ?? '').trim();
    const plano = planos.find(p => String(p.id) === planoId);
    const nomeBase = plano?.nome || v.plano_nome || v.planos?.nome || 'Plano sem identificação';
    const velocidade = Number(plano?.velocidade_mb || v.planos?.velocidade_mb)
      || Number(String(nomeBase).match(/(\d+(?:[.,]\d+)?)\s*(?:mbps|mb)\b/i)?.[1]?.replace(',', '.'))
      || null;
    const ehServico = Boolean(plano?.eh_servico || v.planos?.eh_servico);
    const nome = ehServico
      ? nomeBase
      : `${nomeBase}${velocidade && !new RegExp(`${velocidade}\\s*(?:mbps|mb)`, 'i').test(nomeBase) ? ` ${velocidade} Mbps` : ''}`;
    if (!velocidade && !ehServico && /fibra/i.test(nomeBase)) planosSemDetalhe++;
    const categoria = categorias.find(c => String(c.id) === String(plano?.categoria_id))?.nome || 'Sem categoria';
    const qtd = v.quantidade == null ? 1 : Math.max(1, Number(v.quantidade) || 1);
    // O ID do catálogo é a identidade real do produto. O nome, por si só,
    // pode se repetir para várias velocidades de Uni Fibra.
    const chavePlano = planoId ? `id:${planoId}` : `nome:${nome}`;
    const atual = porPlano.get(chavePlano) || { nome, quantidade: 0, planoId, semVelocidade: !velocidade && !ehServico && /fibra/i.test(nomeBase) };
    atual.quantidade += qtd;
    porPlano.set(chavePlano, atual);
    porCategoria.set(categoria, (porCategoria.get(categoria) || 0) + qtd);
  });
  const totalPlanos = [...porPlano.values()].reduce((total, item) => total + item.quantidade, 0);
  const categoriasOrdenadas = [...porCategoria.entries()].sort((a, b) => b[1] - a[1]);
  const totalPlanEl = document.getElementById('an-plan-total');
  const mix = document.getElementById('an-plan-mix');
  const planNote = document.getElementById('an-plan-note');
  if (totalPlanEl) totalPlanEl.textContent = `${totalPlanos} planos`;
  if (planNote) {
    const observacoes = [];
    if (planosSemDetalhe) observacoes.push(`${planosSemDetalhe} registro(s) de Uni Fibra sem velocidade no catálogo`);
    if (vendasOrigem.length) observacoes.push(`${vendasOrigem.reduce((total, item) => total + Number(item.vendas || 0), 0)} venda(s) de outras filiais sem detalhamento do plano`);
    planNote.textContent = observacoes.length
      ? `${observacoes.join(' · ')}. Confira o cadastro do plano para distinguir as velocidades.`
      : 'Produtos separados pelo cadastro e velocidade.';
  }
  if (mix) {
    if (!totalPlanos) {
      mix.innerHTML = `<p class="an-chart-empty">Ainda não há planos identificados para este colaborador em ${escapeHtmlText(nomeMesRef)}.</p>`;
    } else {
      let cursor = 0;
      const stops = categoriasOrdenadas.map(([nome, quantidade], index) => {
        const inicio = cursor;
        cursor += quantidade / totalPlanos * 100;
        return `${cores[index % cores.length]} ${inicio.toFixed(2)}% ${cursor.toFixed(2)}%`;
      }).join(', ');
      const fatias = categoriasOrdenadas.map(([nome, quantidade], index) => `<li><i style="--an-swatch:${cores[index % cores.length]}"></i><span>${escapeHtmlText(nome)}</span><b>${quantidade} <small>${Math.round(quantidade / totalPlanos * 100)}%</small></b></li>`).join('');
      mix.innerHTML = `<div class="an-donut" style="--an-donut:${stops}" role="img" aria-label="Mix de ${totalPlanos} planos por categoria"><span><b>${totalPlanos}</b><small>planos</small></span></div><ul class="an-mix-legend">${fatias}</ul>`;
    }
  }
  const top = document.getElementById('an-top-plans');
  if (top) {
    const todosOrdenados = [...porPlano.values()].sort((a, b) => b.quantidade - a.quantidade);
    const ranking = todosOrdenados.slice(0, 6);
    const demaisProdutos = todosOrdenados.slice(6);
    const quantidadeDemais = demaisProdutos.reduce((total, item) => total + item.quantidade, 0);
    top.innerHTML = ranking.length
      ? ranking.map((item, index) => {
        const nomeExibido = item.semVelocidade && item.planoId ? `${item.nome} · ID ${item.planoId}` : item.nome;
        return `<div class="an-plan-row"><span class="an-plan-index">${index + 1}</span><span class="an-plan-name" title="${escapeHtmlText(nomeExibido)}">${escapeHtmlText(nomeExibido)}</span><span class="an-plan-track"><i style="width:${Math.round(item.quantidade / ranking[0].quantidade * 100)}%"></i></span><b>${item.quantidade}</b></div>`;
      }).join('') + (demaisProdutos.length
        ? `<div class="an-plan-row an-plan-row-other"><span class="an-plan-index">+</span><span class="an-plan-name" title="${demaisProdutos.length} outro(s) produto(s)">Outros produtos · ${demaisProdutos.length} tipo(s)</span><span class="an-plan-track"><i style="width:${Math.min(100, Math.round(quantidadeDemais / ranking[0].quantidade * 100))}%"></i></span><b>${quantidadeDemais}</b></div>`
        : '')
      : '<p class="an-chart-empty">Sem vendas de planos detalhadas neste período.</p>';
    if (planNote && ranking.length && porPlano.size > ranking.length) {
      planNote.textContent += ` Exibindo os ${ranking.length} mais vendidos entre ${porPlano.size} produtos.`;
    } else if (planNote && ranking.length) {
      planNote.textContent += ` ${ranking.length === 1 ? 'Produto identificado' : 'Todos os produtos identificados'} neste período.`;
    }
  }
  return { vendasDiretas, vendasOrigem, totalDiario };
}

function renderizarGradeAnalitica(vendedores = _analiticaVendedores) {
  const contexto = contextoAnaliticaSelecionado();
  const ranks = contexto.cache.ranksMensais || [];
  const mesLabel = `${contexto.mes?.mesNome || ''} ${contexto.mes?.ano || ''}`.trim();
  const grade = document.getElementById('an-roster-grid');
  const resumo = document.getElementById('an-roster-summary');
  if (!grade) return;
  const busca = String(document.getElementById('an-busca')?.value || '').trim().toLocaleLowerCase('pt-BR');
  const filtrados = vendedores.filter(item => !busca || String(item.nome || '').toLocaleLowerCase('pt-BR').includes(busca));
  const ordemRanks = ['SS', 'S', 'A', 'B', 'C', 'D'];
  filtrados.sort((a, b) => {
    const ra = ranks.find(r => String(r.vendedor_id) === String(a.id))?.rank_mensal || '';
    const rb = ranks.find(r => String(r.vendedor_id) === String(b.id))?.rank_mensal || '';
    const ia = ra ? ordemRanks.indexOf(ra) : ordemRanks.length;
    const ib = rb ? ordemRanks.indexOf(rb) : ordemRanks.length;
    return ia - ib || String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  });
  const comRank = vendedores.filter(item => ranks.some(r => String(r.vendedor_id) === String(item.id) && r.elegivel && r.rank_mensal)).length;
  if (resumo) resumo.textContent = `${vendedores.length} colaboradores · ${comRank} com rank em ${mesLabel}`;
  if (!filtrados.length) {
    grade.innerHTML = `<div class="an-roster-empty">${busca ? 'Nenhum colaborador encontrado com esse nome.' : 'Nenhum colaborador participante do ranking foi encontrado nesta filial.'}</div>`;
    return;
  }
  grade.innerHTML = filtrados.map(item => {
    const cadastro = (contexto.vendedores || []).find(v => String(v.id) === String(item.id));
    const rank = ranks.find(r => String(r.vendedor_id) === String(item.id));
    const rankLabel = rank?.elegivel ? rank.rank_mensal : null;
    const vendas = Number(rank?.vendas ?? item.vendas ?? 0);
    const meta = Number(rank?.meta_vendas ?? item.meta ?? 0);
    const pct = meta > 0 ? Math.min(100, Math.round(vendas / meta * 100)) : 0;
    const foto = cadastro?.foto_url || item.foto_url || PHOTOS[item.slug] || '';
    const inicial = escapeHtmlText(String(item.nome || '?').trim().charAt(0).toUpperCase());
    const avatar = foto
      ? `<img src="${escapeHtmlText(foto)}" alt="" loading="lazy" crossorigin="anonymous" data-an-avatar data-fallback="${inicial}">`
      : `<span>${inicial}</span>`;
    const emblema = rankLabel
      ? `<img src="${escapeHtmlText(RANK_CARREIRA_IMAGENS[rankLabel])}" alt="Rank ${escapeHtmlText(rankLabel)}" loading="lazy">`
      : `<span class="an-rank-placeholder" aria-label="Sem rank">—</span>`;
    const tipo = item.tipo === 'externo' ? 'Externo' : 'Interno';
    return `<button type="button" class="an-roster-card" data-an-select="${Number(item.id)}" aria-label="Abrir perfil de ${escapeHtmlText(item.nome)}">
      <span class="an-roster-card-top"><span class="an-roster-avatar">${avatar}</span><span class="an-roster-rank">${emblema}<small>${rankLabel ? `RANK ${escapeHtmlText(rankLabel)}` : 'EM PROGRESSO'}</small></span></span>
      <span class="an-roster-name">${escapeHtmlText(item.nome)}</span><span class="an-roster-role">${tipo} · ${vendas} venda${vendas === 1 ? '' : 's'} em ${escapeHtmlText(mesLabel)}</span>
      <span class="an-roster-progress-label"><span>JORNADA DO MÊS</span><b>${meta > 0 ? `${pct}%` : '—'}</b></span>
      <span class="an-roster-progress" role="progressbar" aria-label="Progresso das vendas na meta mensal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>
      <span class="an-roster-open">Abrir perfil <span aria-hidden="true">↗</span></span>
    </button>`;
  }).join('');
}

async function renderizarAnaliticaPerfis() {
  const select = document.getElementById('an-vendedor-select');
  const periodo = document.getElementById('an-periodo');
  const profile = document.getElementById('an-profile');
  const modal = document.getElementById('an-profile-modal');
  const grade = document.getElementById('an-roster-grid');
  if (!select || !profile || !modal || !grade) return;
  const token = ++_analiticaRenderToken;
  const selecionadoAntes = select.value;
  const perfilAberto = !modal.hidden;
  const contexto = contextoAnaliticaSelecionado();
  const d = contexto.d;
  if (!d) {
    select.replaceChildren(new Option('Aguardando dados da equipe…', ''));
    grade.innerHTML = '<div class="an-roster-empty">Carregando dados da equipe…</div>';
    profile.hidden = true;
    modal.hidden = true;
    document.body.classList.remove('an-modal-open');
    return;
  }
  const vendedoresMes = [...(d.intMes || []), ...(d.extMes || [])];
  const vendedores = (contexto.vendedores || [])
    .filter(cadastro => cadastro.ativo !== false && cadastro.participa_ranking !== false)
    .map(cadastro => {
      const doMes = vendedoresMes.find(item => String(item.id) === String(cadastro.id));
      return {
        ...cadastro,
        ...(doMes || {}),
        id: cadastro.id,
        nome: cadastro.nome || doMes?.nome || 'Colaborador',
        tipo: cadastro.tipo || doMes?.tipo || 'interno',
        vendas: Number(doMes?.vendas || 0),
        valor: Number(doMes?.valor ?? doMes?.valor_total ?? 0),
        meta: Number(doMes?.meta ?? cadastro.meta ?? 0),
      };
    })
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  _analiticaVendedores = vendedores;
  select.replaceChildren(new Option('Selecione um colaborador', ''));
  vendedores.forEach(item => {
    const cadastro = (contexto.vendedores || []).find(v => String(v.id) === String(item.id));
    const tipo = item.tipo === 'externo' ? 'Externo' : 'Interno';
    select.add(new Option(`${item.nome} · ${tipo}`, String(item.id)));
  });
  if (vendedores.some(item => String(item.id) === selecionadoAntes)) select.value = selecionadoAntes;
  if (periodo) {
    const mesNome = d.mes?.mesNome || CONFIG.mesReferencia || '';
    periodo.textContent = `${String(mesNome).trim()} ${d.mes?.ano || new Date().getFullYear()}`;
  }
  const seletorPeriodo = document.getElementById('an-period-select');
  if (seletorPeriodo) {
    seletorPeriodo.max = chaveMesPeriodo(_cache.mes || calcularPeriodoMes());
    if (!seletorPeriodo.value) seletorPeriodo.value = chaveMesPeriodo(_cache.mes || calcularPeriodoMes());
    atualizarSeletorMesADM(seletorPeriodo);
  }
  renderizarGradeAnalitica(vendedores);
  if (!vendedores.length) {
    profile.hidden = true;
    modal.hidden = true;
    document.body.classList.remove('an-modal-open');
    return;
  }
  if (perfilAberto && vendedores.some(item => String(item.id) === selecionadoAntes)) await renderizarPerfilAnalitico(token);
  else { profile.hidden = true; modal.hidden = true; document.body.classList.remove('an-modal-open'); }
}

async function renderizarPerfilAnalitico(token = ++_analiticaRenderToken, { quiet = false } = {}) {
  const selecionado = obterPerfilAnaliticoSelecionado();
  const profile = document.getElementById('an-profile');
  const modal = document.getElementById('an-profile-modal');
  if (!selecionado || !profile || !modal) return;
  const botaoRelatorioPDF = document.getElementById('an-relatorio-pdf-btn');
  if (botaoRelatorioPDF) {
    botaoRelatorioPDF.disabled = true;
    botaoRelatorioPDF.textContent = 'Prévia do mês em PDF';
    botaoRelatorioPDF.title = 'Preparando o relatório do período selecionado.';
  }
  const { vendedor, cadastro, rank, renovacao, metasVendas, metasRenovacao, tipo } = selecionado;
  const externo = tipo === 'externo';
  const vendas = Number(rank?.vendas ?? vendedor.vendas ?? 0);
  const metaVendas = Number(rank?.meta_vendas ?? vendedor.meta ?? 0);
  const renovacoes = Number(renovacao?.quantidade ?? rank?.renovacoes ?? 0);
  const metaRenovacoes = Number(rank?.meta_renovacoes || 0);
  const ticket = Number(rank?.ticket_medio ?? (vendedor.vendas ? Number(vendedor.valor || 0) / Number(vendedor.vendas) : 0));
  const referencia = Number(rank?.ticket_referencia || 0);
  const nomeMesAnalitico = contextoAnaliticaSelecionado().mes?.mesNome || 'período';
  const rankMensal = rank?.elegivel ? rank.rank_mensal : null;
  const fileira = document.getElementById('an-avatar');
  const foto = cadastro?.foto_url || vendedor.foto_url || PHOTOS[vendedor.slug] || '';
  fileira.replaceChildren();
  if (foto) {
    const img = new Image(); img.alt = ''; img.crossOrigin = 'anonymous'; img.src = foto;
    img.onerror = () => { fileira.textContent = String(vendedor.nome || '?').trim().charAt(0).toUpperCase(); };
    fileira.appendChild(img);
  } else fileira.textContent = String(vendedor.nome || '?').trim().charAt(0).toUpperCase();
  document.getElementById('an-nome').textContent = vendedor.nome;
  document.getElementById('an-filial-tipo').textContent = `${window.FILIAL_ATUAL?.nome || 'Filial selecionada'} · ${externo ? 'Vendedor externo' : 'Vendedor interno'}`;
  document.getElementById('an-rank-mensal').textContent = rankMensal || 'Sem rank';
  const rankMensalImg = document.getElementById('an-rank-mensal-img');
  rankMensalImg.hidden = !rankMensal;
  if (rankMensal) rankMensalImg.src = RANK_CARREIRA_IMAGENS[rankMensal]; else rankMensalImg.removeAttribute('src');
  document.getElementById('an-rank-mensal-status').textContent = rankMensal
    ? `${rank.vendas} vendas · ticket médio R$ ${ticket.toFixed(2).replace('.', ',')} · XP considera vendas, ticket e evolução semanal${externo ? '' : ' e renovações'}`
    : rank?.elegivel ? 'Ainda não atingiu 20 XP. Vendas, ticket, evolução semanal e renovações internas somam pontos ao longo do mês.' : 'Confira a meta individual de vendas para habilitar o cálculo.';
  const status = document.getElementById('an-status');
  if (status) status.textContent = 'Carregando histórico de carreira…';
  let historico = [];
  if (window._supabase && cadastro?.carreira_pessoa_id) {
    const { data, error } = await window._supabase.rpc('historico_rank_carreira_analitica', {
      p_carreira_pessoa_id: cadastro.carreira_pessoa_id,
      p_filial_id: Number(window.FILIAL_ATUAL_ID),
    });
    if (token !== _analiticaRenderToken) return;
    if (error) {
      console.warn('[renderizarPerfilAnalitico] falha ao carregar histórico de carreira:', error.message);
      if (status) status.textContent = 'Aplique supabase/historico-rank-carreira-analitica.sql para consultar o histórico seguro da carreira.';
    } else historico = data || [];
  }
  const carreira = calcularProgressoCarreira(historico, tipo);
  const rankCarreiraImg = document.getElementById('an-rank-carreira-img');
  document.getElementById('an-rank-carreira').textContent = carreira.rankCarreira;
  rankCarreiraImg.src = RANK_CARREIRA_IMAGENS[carreira.rankCarreira];
  document.getElementById('an-rank-carreira-status').textContent = carreira.mesesFechados
    ? `${carreira.mesesFechados} mês(es) fechado(s) · renovação da carreira: C 50%, B 65%, A 85%, S 100%`
    : 'Base inicial · o ciclo começa em outubro de 2026';
  const pctRenovacoes = metaRenovacoes > 0 ? Math.round(renovacoes / metaRenovacoes * 100) : null;
  const pctTicket = referencia > 0 ? Math.round(ticket / referencia * 100) : null;
  const contextoAnalitico = contextoAnaliticaSelecionado();
  const detalhesVendas = renderizarGraficosPerfilAnalitico(selecionado);
  const mesAnalitico = contextoAnalitico.mes || {};
  const leituraXPmensal = renderizarAtributosComerciais(selecionado, detalhesVendas, {
    vendas, metaVendas, ticket, referencia, renovacoes, metasVendas,
    metaRenovacoes: Number(metasRenovacao.meta_m1 || metasRenovacao.m1 || metaRenovacoes),
    diasNoMes: new Date(Number(mesAnalitico.ano || new Date().getFullYear()), Number(mesAnalitico.mesNum || new Date().getMonth() + 1), 0).getDate(),
    ano: Number(mesAnalitico.ano || new Date().getFullYear()),
    mesNum: Number(mesAnalitico.mesNum || new Date().getMonth() + 1),
  });
  const valorVendasDiretas = detalhesVendas.vendasDiretas.reduce((total, item) => total + Number(item.valor_total ?? item.valor_plano ?? item.valor ?? 0), 0);
  const valorVendasOrigem = detalhesVendas.vendasOrigem.reduce((total, item) => total + Number(item.valor || 0), 0);
  const valorVendido = valorVendasDiretas + valorVendasOrigem;
  const cards = [
    ['Vendas no mês', vendas.toLocaleString('pt-BR'), 'Vendas novas registradas no período selecionado'],
    ['Valor vendido', `R$ ${formatarValorAnalitica(valorVendido)}`, 'Soma dos valores registrados nas vendas'],
    ['Renovações', renovacoes.toLocaleString('pt-BR'), `Renovações registradas em ${nomeMesAnalitico}`],
    ['Ticket médio', `R$ ${formatarValorAnalitica(ticket)}`, referencia > 0 ? `${pctTicket}% da referência regional (R$ ${formatarValorAnalitica(referencia)})` : 'Referência indisponível'],
  ];
  document.getElementById('an-metrics').innerHTML = cards.map(([label, value, sub]) => `<article class="an-metric"><span>${label}</span><strong>${value}</strong><small>${sub}</small></article>`).join('');
  const opaRetro = document.getElementById('an-opa-retro');
  const opaSummary = document.getElementById('an-opa-summary');
  const opaStats = document.getElementById('an-opa-stats');
  const opaPeriod = document.getElementById('an-opa-period');
  if (opaRetro && opaSummary && opaStats) {
    const participaOpa = !externo && cadastro?.participa_ranking !== false;
    opaRetro.hidden = !participaOpa;
    if (participaOpa) {
      const mesOpa = Number(mesAnalitico.mesNum || mesAnalitico.mes);
      const anoOpa = Number(mesAnalitico.ano);
      opaPeriod.textContent = `${mesAnalitico.mesNome || 'Período'}${anoOpa ? ` de ${anoOpa}` : ''}`;
      opaSummary.textContent = 'Carregando atendimentos…';
      opaStats.replaceChildren();
      if (!window._supabase || !Number.isInteger(mesOpa) || mesOpa < 1 || mesOpa > 12 || !Number.isInteger(anoOpa)) {
        opaSummary.textContent = 'Não foi possível consultar os atendimentos deste período.';
        opaStats.innerHTML = '<article><span>Atendimentos contabilizados</span><strong>—</strong></article><article><span>Encerrados</span><strong>—</strong></article><article><span>Transferidos</span><strong>—</strong></article><article><span>Iniciados</span><strong>—</strong></article>';
      } else {
        const { data: opaData, error: opaError } = await window._supabase.from('opa_resultados_mensais')
          .select('iniciados, encerrados, transferidos, nota_atendimento')
          .eq('filial_id', Number(window.FILIAL_ATUAL_ID))
          .eq('vendedor_id', Number(cadastro?.id || vendedor.id))
          .eq('mes', mesOpa)
          .eq('ano', anoOpa)
          .maybeSingle();
        if (token !== _analiticaRenderToken) return;
        if (opaError) {
          console.warn('[renderizarPerfilAnalitico] falha ao carregar retrospectiva Opa:', opaError.message);
          opaSummary.textContent = 'Não foi possível carregar os atendimentos deste mês.';
          opaStats.innerHTML = '<article><span>Atendimentos contabilizados</span><strong>—</strong></article><article><span>Encerrados</span><strong>—</strong></article><article><span>Transferidos</span><strong>—</strong></article><article><span>Iniciados</span><strong>—</strong></article>';
        } else if (!opaData) {
          opaSummary.textContent = `Ainda não há resultados do Opa lançados para ${mesAnalitico.mesNome || 'este mês'}.`;
          opaStats.innerHTML = '<article><span>Atendimentos contabilizados</span><strong>—</strong></article><article><span>Encerrados</span><strong>—</strong></article><article><span>Transferidos</span><strong>—</strong></article><article><span>Iniciados</span><strong>—</strong></article>';
        } else {
          const iniciados = Number(opaData.iniciados || 0);
          const encerrados = Number(opaData.encerrados || 0);
          const transferidos = Number(opaData.transferidos || 0);
          const contabilizados = encerrados + transferidos;
          opaSummary.textContent = `Neste mês, você contabilizou ${contabilizados.toLocaleString('pt-BR')} atendimentos: ${encerrados.toLocaleString('pt-BR')} encerrados e ${transferidos.toLocaleString('pt-BR')} transferidos.`;
          const indicadoresOpa = [
            ['Atendimentos contabilizados', contabilizados],
            ['Encerrados', encerrados],
            ['Transferidos', transferidos],
            ['Iniciados', iniciados],
          ];
          if (opaData.nota_atendimento != null) indicadoresOpa.push(['Nota média do Opa', Number(opaData.nota_atendimento).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })]);
          opaStats.innerHTML = indicadoresOpa.map(([label, value], index) => `<article${index === 0 ? ' class="is-total"' : ''}><span>${label}</span><strong>${value}</strong></article>`).join('');
        }
      }
    }
  }
  const xpStatus = document.getElementById('an-xp-period-status');
  const xpTotal = document.getElementById('an-xp-total');
  const xpBreakdown = document.getElementById('an-xp-breakdown');
  const xpNote = document.getElementById('an-xp-note');
  if (xpStatus) xpStatus.textContent = 'Calculando período…';
  if (xpTotal) xpTotal.textContent = '—';
  if (xpBreakdown) xpBreakdown.replaceChildren();
  try {
    const periodoXP = contextoAnalitico.mes || calcularPeriodoMes();
    const mesXP = Number(periodoXP.mesNum || periodoXP.mes);
    const anoXP = Number(periodoXP.ano);
    if (!Number.isInteger(mesXP) || mesXP < 1 || mesXP > 12 || !Number.isInteger(anoXP)) {
      throw new Error(`Período inválido para calcular XP (${String(periodoXP.mesNum ?? periodoXP.mes)}/${String(periodoXP.ano)}).`);
    }
    const { data: xpData, error: xpError } = await window._supabase.rpc('calcular_xp_comercial_vendedor', {
      p_vendedor_id: Number(cadastro?.id || vendedor.id),
      p_mes: mesXP,
      p_ano: anoXP,
    });
    if (token !== _analiticaRenderToken) return;
    if (xpError) throw xpError;
    const xp = Array.isArray(xpData) ? xpData[0] : xpData;
    if (!xp) throw new Error('O cálculo não retornou dados para este colaborador.');
    if (botaoRelatorioPDF) {
      const fechado = String(xp.status || '').toLowerCase() === 'fechado';
      botaoRelatorioPDF.disabled = false;
      botaoRelatorioPDF.textContent = fechado ? 'Relatório final em PDF' : 'Prévia do mês em PDF';
      botaoRelatorioPDF.title = fechado
        ? 'Baixar o relatório individual deste mês fechado.'
        : 'Baixar uma prévia individual. Os dados podem mudar até o fechamento do mês.';
    }
    const formatarXP = valor => `${Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} XP`;
    const xpPeriodoEl = document.getElementById('an-xp-period-total');
    if (xpTotal) xpTotal.textContent = formatarXP(xp.xp_acumulado_carreira);
    if (xpPeriodoEl) xpPeriodoEl.textContent = formatarXP(xp.xp_total_periodo);
    carreira.progressoXP = calcularProgressoFaixa(xp.xp_acumulado_carreira, FAIXAS_XP_CARREIRA);
    carreira.rankCarreira = carreira.progressoXP.atual?.rank || 'D';
    rankCarreiraImg.hidden = false;
    rankCarreiraImg.src = RANK_CARREIRA_IMAGENS[carreira.rankCarreira];
    document.getElementById('an-rank-carreira').textContent = carreira.rankCarreira;
    document.getElementById('an-rank-carreira-status').textContent = carreira.progressoXP.proxima
      ? `${formatarPontosRank(carreira.progressoXP.valor)} XP acumulados · próximo rank ${carreira.progressoXP.proxima.rank}: faltam ${formatarPontosRank(carreira.progressoXP.faltam)} XP`
      : `Rank ${carreira.rankCarreira} alcançado · faixa máxima de XP.`;
    if (xpStatus) xpStatus.textContent = `${xp.status === 'fechado' ? 'Mês fechado' : 'Estimativa provisória'} · ${formatarXP(xp.xp_total_periodo)} no mês`;
    const ajusteTicket = Number(xp.xp_bonus_ticket || 0);
    const bonusMetas = Number(xp.xp_bonus_meta_vendas || 0) + Number(xp.xp_bonus_meta_renovacoes || 0);
    const linhasXP = [
      ['Vendas novas', Number(xp.xp_base_vendas || 0)],
      ['Ajuste pelo ticket', ajusteTicket],
      ['Renovações', Number(xp.xp_renovacoes || 0)],
      ['Bônus por metas', bonusMetas],
    ].filter(([, valor]) => Number(valor) !== 0);
    if (xpBreakdown) xpBreakdown.innerHTML = linhasXP.map(([nome, valor]) => `<div class="an-xp-line${Number(valor) < 0 ? ' is-negative' : ''}"><span>${nome}</span><strong>${Number(valor) > 0 ? '+' : ''}${formatarXP(valor)}</strong></div>`).join('');
    if (xpNote) {
      const ticketInfo = xp.multiplicador_ticket == null
        ? 'Ticket sem base válida; vendas recebem o XP-base, sem ajuste.'
        : `Ticket médio R$ ${formatarValorAnalitica(xp.ticket_medio)} · multiplicador ${Number(xp.multiplicador_ticket).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×.`;
      const campanhaInfo = xp.campanha_id ? ` Campanha configurada #${xp.campanha_id}.` : '';
      const metasInfo = xp.bonus_metas_ativo
        ? ' Os bônus de vendas e renovações usam as metas oficiais separadamente; o multiplicador de ticket não se aplica a eles.'
        : ' Bônus de metas desativado na configuração central.';
      xpNote.textContent = `${ticketInfo}${campanhaInfo}${metasInfo} O XP acumulado define a faixa de carreira; a pontuação mensal é calculada separadamente e pode variar até o fechamento.`;
    }
  } catch (xpError) {
    const erroXP = xpError?.message || 'Erro desconhecido ao consultar a função de XP.';
    const codigoXP = xpError?.code ? ` (${xpError.code})` : '';
    const dicaXP = xpError?.hint ? ` Dica do Supabase: ${xpError.hint}` : '';
    console.warn('[renderizarPerfilAnalitico] não foi possível carregar XP comercial:', xpError);
    if (xpStatus) xpStatus.textContent = `Falha ao consultar XP${codigoXP}`;
    if (xpTotal) xpTotal.textContent = '—';
    const xpPeriodoEl = document.getElementById('an-xp-period-total');
    if (xpPeriodoEl) xpPeriodoEl.textContent = '—';
    carreira.rankCarreira = null;
    carreira.progressoXP = null;
    rankCarreiraImg.hidden = true;
    document.getElementById('an-rank-carreira').textContent = '—';
    document.getElementById('an-rank-carreira-status').textContent = 'XP de carreira indisponível.';
    if (xpBreakdown) xpBreakdown.replaceChildren();
    if (xpNote) xpNote.textContent = `${erroXP}${dicaXP} O rank mensal continua usando a regra atual.`;
    if (botaoRelatorioPDF) {
      botaoRelatorioPDF.disabled = true;
      botaoRelatorioPDF.title = 'Não foi possível confirmar o fechamento deste mês.';
    }
  }
  if (status && !status.textContent.startsWith('Não foi possível')) status.textContent = '';
  await preencherFichaAnalitica(selecionado, carreira, detalhesVendas, leituraXPmensal, mesAnalitico);
  if (!quiet) {
    profile.hidden = false;
    modal.hidden = false;
    document.body.classList.add('an-modal-open');
    modal.querySelector('[data-an-close]:not(.an-modal-backdrop)')?.focus({ preventScroll: true });
  }
}

async function preencherFichaAnalitica(selecionado, carreira, detalhesVendas = {}, leituraXPmensal = null, mesAnalitico = contextoAnaliticaSelecionado().mes) {
  const { vendedor, cadastro, rank, renovacao, tipo } = selecionado;
  const externo = tipo === 'externo';
  const rankMensal = rank?.elegivel ? rank.rank_mensal : null;
  const vendas = Number(rank?.vendas ?? vendedor.vendas ?? 0);
  const metaVendas = Number(rank?.meta_vendas ?? vendedor.meta ?? 0);
  const renovacoes = Number(renovacao?.quantidade ?? rank?.renovacoes ?? 0);
  const metaRenovacoes = Number(rank?.meta_renovacoes || 0);
  const ticket = Number(rank?.ticket_medio ?? (vendedor.vendas ? Number(vendedor.valor || 0) / Number(vendedor.vendas) : 0));
  const referencia = Number(rank?.ticket_referencia || 0);
  const card = document.getElementById('an-card');
  const foto = cadastro?.foto_url || vendedor.foto_url || PHOTOS[vendedor.slug] || '';
  const avatar = document.getElementById('an-card-avatar');
  avatar.replaceChildren();
  if (foto) {
    const img = new Image(); img.alt = ''; img.crossOrigin = 'anonymous'; img.src = foto;
    img.onerror = () => { avatar.textContent = String(vendedor.nome || '?').trim().charAt(0).toUpperCase(); };
    avatar.appendChild(img);
  } else avatar.textContent = String(vendedor.nome || '?').trim().charAt(0).toUpperCase();
  const rankMensalImg = document.getElementById('an-card-month-rank-img');
  rankMensalImg.hidden = !rankMensal;
  if (rankMensal) rankMensalImg.src = RANK_CARREIRA_IMAGENS[rankMensal]; else rankMensalImg.removeAttribute('src');
  document.getElementById('an-card-month-rank').textContent = rankMensal || 'Sem rank';
  document.getElementById('an-card-month-note').textContent = rankMensal
    ? 'Rank mensal combina indicadores; metas de vendas aparecem nas etapas abaixo.'
    : 'A classificação mensal considera o desempenho deste período.';
  const rankCarreiraImg = document.getElementById('an-card-career-rank-img');
  rankCarreiraImg.hidden = !carreira.rankCarreira;
  if (carreira.rankCarreira) rankCarreiraImg.src = RANK_CARREIRA_IMAGENS[carreira.rankCarreira];
  else rankCarreiraImg.removeAttribute('src');
  document.getElementById('an-card-career-rank').textContent = carreira.rankCarreira || '—';
  document.getElementById('an-card-career-note').textContent = carreira.progressoXP
    ? 'Nível permanente da trajetória comercial.'
    : 'Progresso de carreira indisponível.';
  const periodo = mesAnalitico?.mesNome ? `${mesAnalitico.mesNome} ${mesAnalitico.ano || ''}` : CONFIG.mesReferencia || '';
  const nomeMesAnalitico = mesAnalitico?.mesNome || 'período';
  document.getElementById('an-card-period').textContent = periodo;
  document.getElementById('an-card-filial').textContent = window.FILIAL_ATUAL?.nome || 'UNI Internet';
  document.getElementById('an-card-name').textContent = vendedor.nome;
  document.getElementById('an-card-role').textContent = externo ? 'Vendedor externo' : 'Vendedor interno';
  document.getElementById('an-card-sales').textContent = vendas.toLocaleString('pt-BR');
  document.getElementById('an-card-sales-note').textContent = metaVendas > 0
    ? 'Vendas novas registradas no período selecionado'
    : 'Vendas novas no período · meta não cadastrada';
  document.getElementById('an-card-renewals').textContent = renovacoes.toLocaleString('pt-BR');
  document.getElementById('an-card-renewals-note').textContent = externo
    ? `Registros em ${nomeMesAnalitico}`
    : `Renovações registradas em ${nomeMesAnalitico}`;
  document.getElementById('an-card-ticket').textContent = `R$ ${formatarValorAnalitica(ticket)}`;
  document.getElementById('an-card-ticket-note').textContent = referencia > 0 ? `${Math.round(ticket / referencia * 100)}% da referência regional` : 'Referência indisponível';
  const valorVendido = (detalhesVendas.vendasDiretas || []).reduce((total, item) => total + Number(item.valor_total ?? item.valor_plano ?? item.valor ?? 0), 0)
    + (detalhesVendas.vendasOrigem || []).reduce((total, item) => total + Number(item.valor || 0), 0);
  document.getElementById('an-card-value').textContent = `R$ ${formatarValorAnalitica(valorVendido)}`;

  const copiarConteudo = (origemId, destinoId, seletor = null) => {
    const origem = document.getElementById(origemId);
    const destino = document.getElementById(destinoId);
    if (!origem || !destino) return;
    const conteudo = seletor ? origem.querySelector(seletor) : origem;
    destino.replaceChildren(...Array.from(conteudo?.childNodes || []).map(no => no.cloneNode(true)));
  };
  copiarConteudo('an-top-plans', 'an-card-top-plans');
  document.getElementById('an-card-plan-total').textContent = document.getElementById('an-plan-total')?.textContent || '—';
  const xpPeriod = document.getElementById('an-xp-period-total')?.textContent || '—';
  document.getElementById('an-card-xp-total').textContent = xpPeriod === '—' ? '— XP' : `+${xpPeriod}`;
  const statusXP = document.getElementById('an-xp-period-status')?.textContent || 'Estimativa do período';
  document.getElementById('an-card-xp-note').textContent = `${statusXP.split(' · ')[0]}. O XP pode mudar com novas vendas, cancelamentos ou ajustes até o fechamento.`;
  preencherBarraProgressoFicha('career', carreira.progressoXP, 'XP');
  document.getElementById('an-card-plan-note').textContent = document.getElementById('an-plan-note')?.textContent || '';
  document.getElementById('an-card-generated').textContent = new Date().toLocaleDateString('pt-BR');
  if (rankMensal) card.dataset.rank = String(rankMensal).toLowerCase(); else delete card.dataset.rank;
}

const _cacheEscalaDefinitivaAnalitica = new Map();
window.invalidarCacheEscalaDefinitivaAnalitica = () => _cacheEscalaDefinitivaAnalitica.clear();

async function carregarEscalaDefinitivaAnalitica(filialId, mes, ano) {
  const chave = `${filialId}:${ano}-${String(mes).padStart(2, '0')}`;
  if (_cacheEscalaDefinitivaAnalitica.has(chave)) return _cacheEscalaDefinitivaAnalitica.get(chave);
  const carregamento = (async () => {
    if (!window._supabase || !filialId) return { data: null, error: 'Filial indisponível' };
    const { data, error } = await window._supabase.from('escalas_mensais')
      .select('dados,situacao,atualizado_em')
      .eq('filial_id', filialId).eq('ano', ano).eq('mes', mes).eq('situacao', 'conferida').maybeSingle();
    return { data, error: error?.message || null };
  })();
  _cacheEscalaDefinitivaAnalitica.set(chave, carregamento);
  try { return await carregamento; }
  catch (error) { _cacheEscalaDefinitivaAnalitica.delete(chave); return { data: null, error: error.message || String(error) }; }
}

function normalizarNomeParaEscala(nome) {
  return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
}

async function gerarRelatorioAnaliticoPDF(evt, opcoes = {}) {
  const selecionado = opcoes.selecionado || obterPerfilAnaliticoSelecionado();
  const botao = opcoes.botao || evt?.currentTarget || document.getElementById('an-relatorio-pdf-btn');
  if (!selecionado || (!botao && !opcoes.returnBlob)) return null;
  let periodoFechado = document.getElementById('an-xp-period-status')?.textContent?.startsWith('Mês fechado') || false;
  if (botao && !opcoes.silent) {
    botao.disabled = true;
    botao.textContent = 'Preparando relatório…';
  }
  try {
    if (typeof window.jspdf === 'undefined' || !window.jspdf.jsPDF) await carregarLibsAdmin(['pdf']);
    if (typeof window.jspdf === 'undefined' || !window.jspdf.jsPDF) throw new Error('A biblioteca de PDF não carregou. Tente novamente.');

    const contexto = contextoAnaliticaSelecionado();
    const periodo = contexto.mes || {};
    const mes = Number(periodo.mesNum || periodo.mes);
    const ano = Number(periodo.ano);
    if (!Number.isInteger(mes) || mes < 1 || mes > 12 || !Number.isInteger(ano)) throw new Error('Não consegui identificar o mês do relatório.');

    const { data: xpData, error: xpError } = await window._supabase.rpc('calcular_xp_comercial_vendedor', {
      p_vendedor_id: Number(selecionado.cadastro?.id || selecionado.vendedor.id), p_mes: mes, p_ano: ano,
    });
    if (xpError) throw xpError;
    const xp = Array.isArray(xpData) ? xpData[0] : xpData;
    const fechado = String(xp?.status || '').toLowerCase() === 'fechado';
    periodoFechado = fechado;
    const partesMesAtual = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Manaus', year: 'numeric', month: '2-digit',
    }).formatToParts(new Date());
    const anoAtualManaus = Number(partesMesAtual.find(item => item.type === 'year')?.value);
    const mesAtualManaus = Number(partesMesAtual.find(item => item.type === 'month')?.value);
    const chaveMesSelecionado = ano * 12 + mes;
    const chaveMesAtual = anoAtualManaus * 12 + mesAtualManaus;
    const mesVigente = chaveMesSelecionado === chaveMesAtual;
    const mesEncerrado = chaveMesSelecionado < chaveMesAtual;

    const { vendedor, cadastro, rank, renovacao, metasVendas, metasRenovacao, tipo } = selecionado;
    const externo = tipo === 'externo';
    const vendedorId = String(cadastro?.id || vendedor.id);
    const filialVendedorId = Number(cadastro?.filial_id ?? vendedor.filial_id ?? window.FILIAL_ATUAL_ID);
    const incluiOpaNoRelatorio = !externo;
    const escalaCarregada = await carregarEscalaDefinitivaAnalitica(filialVendedorId, mes, ano);
    let resultadoOpa = null;
    if (incluiOpaNoRelatorio) {
      const { data, error } = await window._supabase.from('opa_resultados_mensais')
        .select('iniciados, encerrados, transferidos, nota_atendimento')
        .eq('filial_id', filialVendedorId)
        .eq('vendedor_id', Number(vendedorId))
        .eq('mes', mes)
        .eq('ano', ano)
        .maybeSingle();
      if (error) throw new Error(`Não foi possível carregar os atendimentos Opa para o PDF: ${error.message}`);
      resultadoOpa = data;
    }
    const resumoOpa = resultadoOpa ? {
      iniciados: Number(resultadoOpa.iniciados || 0),
      encerrados: Number(resultadoOpa.encerrados || 0),
      transferidos: Number(resultadoOpa.transferidos || 0),
      total: Number(resultadoOpa.encerrados || 0) + Number(resultadoOpa.transferidos || 0),
      nota: resultadoOpa.nota_atendimento == null ? null : Number(resultadoOpa.nota_atendimento),
    } : null;
    const vendasDiretas = (contexto.cache.vendasMes || []).filter(item => String(item.vendedor_id) === vendedorId);
    const vendasFora = await loadVendasEquipeEmOutrasFiliais(periodo.de, periodo.ate);
    const vendasOrigem = vendasFora.filter(item => String(item.vendedor_id) === vendedorId);
    const registros = [...vendasDiretas, ...vendasOrigem].map(item => {
      const origemId = Number(item.filial_origem_id);
      const destinoId = Number(item.filial_destino_id);
      const origemValida = Number.isInteger(origemId) && origemId > 0;
      const destinoValido = Number.isInteger(destinoId) && destinoId > 0;
      let origemTipo = 'origem_indefinida';
      if (item.fora_filial === true) origemTipo = 'fora_filial';
      else if (origemValida && destinoValido && origemId === filialVendedorId && destinoId === filialVendedorId) origemTipo = 'propria_regional';
      else if (origemValida && destinoValido && origemId === filialVendedorId && destinoId !== filialVendedorId) origemTipo = 'outra_regional_destino';
      else if (origemValida && origemId !== filialVendedorId) origemTipo = 'outra_regional_origem';
      const contaMeta = !externo || origemTipo === 'propria_regional';
      const planoId = String(item.plano_id ?? item.planos?.id ?? '').trim();
      const plano = (contexto.cache.planos || []).find(p => String(p.id) === planoId);
      const nomeBase = plano?.nome || item.plano_nome || item.planos?.nome || 'Plano sem identificação';
      const velocidade = Number(plano?.velocidade_mb || item.planos?.velocidade_mb)
        || Number(String(nomeBase).match(/(\d+(?:[.,]\d+)?)\s*(?:mbps|mb)\b/i)?.[1]?.replace(',', '.'))
        || null;
      const nomePlano = plano?.eh_servico || item.planos?.eh_servico
        ? nomeBase
        : `${nomeBase}${velocidade && !new RegExp(`${velocidade}\\s*(?:mbps|mb)`, 'i').test(nomeBase) ? ` ${velocidade} Mbps` : ''}`;
      return {
        data: dataLocalStr(item.data_venda),
        cliente: String(item.cliente || extrairClienteDeObservacao(item.observacao) || '').trim(),
        plano: nomePlano,
        valor: Number(item.valor_total ?? item.valor_plano ?? item.valor ?? 0),
        origemTipo,
        contaMeta,
      };
    }).sort((a, b) => a.data.localeCompare(b.data));
    const totalVendas = registros.length;
    const valorTotal = registros.reduce((total, item) => total + item.valor, 0);
    const registrosMeta = registros.filter(item => item.contaMeta);
    const vendasContabilizadasMeta = registrosMeta.length;
    const valorContabilizadoMeta = registrosMeta.reduce((total, item) => total + item.valor, 0);
    const vendasFechadas = Number(rank?.vendas ?? vendasContabilizadasMeta);
    const valorFechado = Number(rank?.valor_vendas ?? valorContabilizadoMeta);
    if (vendasFechadas !== vendasContabilizadasMeta || Math.abs(valorFechado - valorContabilizadoMeta) > 0.02) {
      throw new Error(`Os registros que contam para a meta somam ${vendasContabilizadasMeta} venda(s), mas o fechamento registra ${vendasFechadas}. Para evitar um PDF divergente, confira os dados deste mês antes de compartilhar.`);
    }
    const ticket = vendasContabilizadasMeta ? valorContabilizadoMeta / vendasContabilizadasMeta : 0;
    const contagemOrigem = Object.fromEntries(['propria_regional', 'outra_regional_destino', 'fora_filial', 'outra_regional_origem', 'origem_indefinida']
      .map(tipoOrigem => [tipoOrigem, registros.filter(item => item.origemTipo === tipoOrigem).length]));
    const renovacoes = Number(renovacao?.quantidade ?? rank?.renovacoes ?? 0);
    const referencia = Number(rank?.ticket_referencia || 0);
    const diasNoMes = new Date(ano, mes, 0).getDate();
    const vendasPorDia = Array.from({ length: diasNoMes }, (_, i) => ({ dia: i + 1, qtd: 0 }));
    registrosMeta.forEach(item => {
      const dia = Number(item.data.slice(8, 10));
      if (dia > 0 && dia <= diasNoMes) vendasPorDia[dia - 1].qtd++;
    });
    const diasComAtivacao = vendasPorDia.filter(item => item.qtd > 0).length;
    const porPlano = new Map();
    registrosMeta.forEach(item => porPlano.set(item.plano, (porPlano.get(item.plano) || 0) + 1));
    const listaPlanos = [...porPlano.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
    const nomeMes = periodo.mesNome || new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
    const formatoReais = valor => `R$ ${Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const formatoInteiro = valor => Number(valor || 0).toLocaleString('pt-BR');
    const metaVendas = externo
      ? Number(metasVendas.meta_vendas ?? rank?.meta_vendas ?? vendedor.meta ?? 0)
      : Number(metasVendas.meta_m1 ?? rank?.meta_vendas ?? 0);
    const metasEtapas = externo
      ? (metaVendas > 0 ? [{ nome: 'Meta individual', meta: metaVendas }] : [])
      : [
        { nome: 'M3 · etapa inicial', meta: Number(metasVendas.meta_m3 || 0) },
        { nome: 'M2 · etapa intermediária', meta: Number(metasVendas.meta_m2 || 0) },
        { nome: 'M1 · etapa avançada', meta: Number(metasVendas.meta_m1 || metaVendas) },
      ].filter(item => item.meta > 0);
    const escalaDados = escalaCarregada.data?.dados || {};
    const pessoasEscala = Array.isArray(escalaDados.people) ? escalaDados.people : [];
    const matchesPorId = pessoasEscala.filter(person => person.tipo_colaborador !== 'operacional'
      && person.vendedor_id != null && String(person.vendedor_id) === vendedorId);
    const matchesPorNome = pessoasEscala.filter(person => person.tipo_colaborador !== 'operacional'
      && normalizarNomeParaEscala(person.name) === normalizarNomeParaEscala(vendedor.nome));
    const pessoaEscala = matchesPorId.length === 1 ? matchesPorId[0] : matchesPorId.length === 0 && matchesPorNome.length === 1 ? matchesPorNome[0] : null;
    const diasEscala = Array.isArray(pessoaEscala?.days) ? pessoaEscala.days : [];
    const diasTrabalhoEscalados = diasEscala.filter(state => state === 'T' || state === 'V').length;
    const diasFolgaEscalados = diasEscala.filter(state => state === 'F').length;
    const diasFeriadoEscalados = diasEscala.filter(state => state === 'FO').length;
    const diasFeriasEscalados = diasEscala.filter(state => state === 'FA').length;
    const minutosTrabalhoPrevistos = diasTrabalhoEscalados * 504;
    const horasTrabalhoPrevistas = `${Math.floor(minutosTrabalhoPrevistos / 60)}h${String(minutosTrabalhoPrevistos % 60).padStart(2, '0')}`;
    const partesDataManaus = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const anoManaus = Number(partesDataManaus.find(part => part.type === 'year')?.value);
    const mesManaus = Number(partesDataManaus.find(part => part.type === 'month')?.value);
    const diaManaus = Number(partesDataManaus.find(part => part.type === 'day')?.value);
    const escalaMesVigente = ano === anoManaus && mes === mesManaus;
    const diaReferenciaEscala = escalaMesVigente ? diaManaus : mesEncerrado || periodoFechado ? diasNoMes : 0;
    const diasEscaladosDecorridos = diasEscala.slice(0, diaReferenciaEscala).filter(state => state === 'T' || state === 'V').length;
    const diasEscaladosRestantes = escalaMesVigente ? diasEscala.slice(diaReferenciaEscala).filter(state => state === 'T' || state === 'V').length : 0;
    const vendasPorDiaEscalado = diasEscaladosDecorridos > 0 ? vendasContabilizadasMeta / diasEscaladosDecorridos : null;
    const vendasEsperadasPeloRitmo = escalaMesVigente && diasTrabalhoEscalados > 0 && metaVendas > 0
      ? metaVendas * diasEscaladosDecorridos / diasTrabalhoEscalados : null;
    const vendasNecessariasPorDiaEscalado = escalaMesVigente && diasEscaladosRestantes > 0 && metaVendas > vendasContabilizadasMeta
      ? (metaVendas - vendasContabilizadasMeta) / diasEscaladosRestantes : null;
    const diasTrabalhoComVendas = new Set(registrosMeta.map(item => Number(item.data.slice(8, 10)))
      .filter((dia, index, lista) => dia > 0 && lista.indexOf(dia) === index && ['T', 'V'].includes(diasEscala[dia - 1]))).size;
    const resumoEscala = {
      disponivel: Boolean(pessoaEscala), erro: escalaCarregada.error,
      diasTrabalho: diasTrabalhoEscalados, diasFolga: diasFolgaEscalados,
      diasFeriado: diasFeriadoEscalados, diasFerias: diasFeriasEscalados,
      minutosTrabalhoPrevistos, horasTrabalhoPrevistas,
      diasDecorridos: diasEscaladosDecorridos, diasRestantes: diasEscaladosRestantes,
      vendasPorDiaEscalado, vendasEsperadasPeloRitmo, vendasNecessariasPorDiaEscalado,
      diasComVendas: diasTrabalhoComVendas, dias: diasEscala,
    };
    const metaRenovacaoM1 = Number(metasRenovacao.meta_m1 || 0);
    const metasRenovacaoEtapas = [
      { nome: 'M3 · etapa inicial', meta: Number(metasRenovacao.meta_m3 || 0) },
      { nome: 'M2 · etapa intermediária', meta: Number(metasRenovacao.meta_m2 || 0) },
      { nome: 'M1 · etapa avançada', meta: Number(metasRenovacao.meta_m1 || 0) },
    ].filter(etapa => etapa.meta > 0);
    const metasFilial = contexto.cache.metasFilial || {};
    const metasRenovCancel = contexto.cache.metasRenovCancel || {};
    const metasRenovacaoFilial = contexto.cache.metasRenovacaoFilial || {
      meta_m3: metasRenovCancel.renovacoes_m3,
      meta_m2: metasRenovCancel.renovacoes_m2,
      meta_m1: metasRenovCancel.renovacoes_m1,
    };
    const metasVendasRegionalEtapas = [
      { nivel: 'M3', meta: Number(metasFilial.mensal_m3 || 0) },
      { nivel: 'M2', meta: Number(metasFilial.mensal_m2 || 0) },
      { nivel: 'M1', meta: Number(metasFilial.mensal_m1 || 0) },
    ];
    const vendasFilial = (contexto.cache.vendasMes || []).filter(item => item.fora_filial !== true).length
      + (contexto.cache.vendasFiliais || []).reduce((total, item) => total + Number(item.quantidade || 1), 0);
    const renovacoesFilial = Array.isArray(contexto.cache.renovacoesMes)
      ? contexto.cache.renovacoesMes.reduce((total, item) => total + Number(item.quantidade || 0), 0)
      : null;
    const cancelamentosFilial = metasRenovCancel.cancelamentos_atual == null
      ? null : Number(metasRenovCancel.cancelamentos_atual);
    const metasFilialRenovacao = [metasRenovacaoFilial.meta_m3, metasRenovacaoFilial.meta_m2, metasRenovacaoFilial.meta_m1];
    const limitesCancelamento = [metasRenovCancel.cancelamentos_m3, metasRenovCancel.cancelamentos_m2, metasRenovCancel.cancelamentos_m1];

    const contagemPeriodo = (inicioDia, fimDia) => vendasPorDia.reduce((total, item) =>
      total + (item.dia >= inicioDia && item.dia <= fimDia ? item.qtd : 0), 0);
    const recente = contagemPeriodo(Math.max(1, diasNoMes - 6), diasNoMes);
    const anterior = contagemPeriodo(Math.max(1, diasNoMes - 13), Math.max(0, diasNoMes - 7));
    const variacaoRecente = anterior > 0 ? Math.round((recente - anterior) / anterior * 100) : null;
    const indicadores = [
      { nome: 'Meta individual de vendas', resultado: `${formatoInteiro(vendasContabilizadasMeta)} de ${formatoInteiro(metaVendas)} vendas`, percentual: metaVendas > 0 ? Math.round(vendasContabilizadasMeta / metaVendas * 100) : null, referencia: 'Somente vendas elegíveis para este perfil' },
      { nome: 'Ticket médio', resultado: formatoReais(ticket), percentual: referencia > 0 ? Math.round(ticket / referencia * 100) : null, referencia: 'Referência regional = 100%' },
      { nome: 'Ativações recentes', resultado: anterior > 0 ? `${recente} nos últimos 7 dias · ${anterior} nos 7 anteriores` : `${recente} nos últimos 7 dias`, percentual: variacaoRecente, referencia: 'Comparação pela data de ativação' },
    ];
    if (!externo) indicadores.push({
      nome: 'Renovações', resultado: metaRenovacaoM1 > 0 ? `${formatoInteiro(renovacoes)} de ${formatoInteiro(metaRenovacaoM1)}` : `${formatoInteiro(renovacoes)} registradas`,
      percentual: metaRenovacaoM1 > 0 ? Math.round(renovacoes / metaRenovacaoM1 * 100) : null,
      referencia: metaRenovacaoM1 > 0 ? 'Meta M1 individual do vendedor' : 'Sem meta individual de renovação cadastrada',
    });

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    if (typeof doc.autoTable !== 'function') throw new Error('A tabela do PDF não carregou. Tente novamente.');
    const azul = [14, 69, 111], ciano = [20, 177, 213], tinta = [24, 43, 63], muted = [94, 113, 132], pale = [237, 246, 251], line = [211, 225, 235];
    const cabecalho = (titulo, subtitulo = '') => {
      doc.setFillColor(...ciano); doc.rect(0, 0, 210, 3, 'F');
      doc.setFillColor(...azul); doc.rect(0, 3, 210, 25, 'F');
      const logoUni = document.querySelector('.header-logo .logo-dark')?.src;
      if (logoUni) {
        try { doc.addImage(logoUni, 'PNG', 16, 5, 27, 19); }
        catch (error) { console.warn('[gerarRelatorioAnaliticoPDF] não foi possível inserir o logo UNI:', error); }
      }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(220, 238, 248); doc.text('RELATÓRIO INDIVIDUAL DE DESEMPENHO', 50, 11);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(255, 255, 255); doc.text(titulo, 50, 21);
      if (subtitulo) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...muted); doc.text(subtitulo, 16, 37); }
      doc.setDrawColor(...line); doc.line(16, 44, 194, 44);
    };
    const tituloSecao = (texto, y) => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...azul); doc.text(texto.toUpperCase(), 16, y);
      return y + 6;
    };
    const desenharProgressoMetasVendedor = ({ titulo, realizado, etapas, unidade, semMeta }) => {
      const x = 16, largura = 178, altura = 68;
      doc.setLineWidth(.35);
      doc.setFillColor(...pale); doc.setDrawColor(...line); doc.roundedRect(x, y, largura, altura, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(...muted);
      doc.text(titulo.toLocaleUpperCase('pt-BR'), x + 5, y + 8);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...azul);
      doc.text(formatoInteiro(realizado), x + 5, y + 25);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...muted);
      doc.text(unidade, x + 5, y + 32);
      doc.setDrawColor(...line); doc.line(x + 46, y + 5, x + 46, y + 35);

      const indiceAtual = etapas.findIndex(etapa => realizado < etapa.meta);
      const concluido = etapas.length > 0 && indiceAtual < 0;
      const etapaAtual = etapas[indiceAtual >= 0 ? indiceAtual : etapas.length - 1];
      const areaX = x + 52, areaW = largura - 58;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...azul);
      if (etapaAtual) {
        const nomeEtapa = etapaAtual.nome.split(' · ')[0];
        doc.text(`${concluido ? 'TODAS AS ETAPAS CONCLUÍDAS' : `ETAPA ATUAL · ${nomeEtapa}`}`, areaX, y + 9);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...muted);
        const restante = Math.max(0, etapaAtual.meta - realizado);
        doc.text(concluido
          ? `${formatoInteiro(realizado)} ${unidade} · meta máxima alcançada`
          : `${formatoInteiro(Math.min(realizado, etapaAtual.meta))} de ${formatoInteiro(etapaAtual.meta)} · faltam ${formatoInteiro(restante)} ${unidade}`,
        areaX, y + 17);
        const percentual = concluido ? 100 : Math.min(100, realizado / etapaAtual.meta * 100);
        doc.setDrawColor(...line); doc.setLineWidth(2.2); doc.line(areaX, y + 24, areaX + areaW, y + 24);
        if (percentual > 0) { doc.setDrawColor(...ciano); doc.line(areaX, y + 24, areaX + areaW * percentual / 100, y + 24); }
        doc.setLineWidth(.35);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(5.8); doc.setTextColor(...muted);
        doc.text(concluido ? 'Meta do período concluída.' : `Próxima conquista: ${etapaAtual.nome}.`, areaX, y + 32);
      } else {
        doc.text('METAS NÃO CONFIGURADAS', areaX, y + 12);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...muted);
        doc.text(semMeta, areaX, y + 21);
      }

      doc.setDrawColor(...line); doc.setLineWidth(.35); doc.line(x + 5, y + 39, x + largura - 5, y + 39);
      const etapasVisiveis = etapas.length ? etapas : [{ nome: 'M3', meta: 0 }, { nome: 'M2', meta: 0 }, { nome: 'M1', meta: 0 }];
      const colW = (largura - 10) / etapasVisiveis.length;
      etapasVisiveis.forEach((etapa, index) => {
        const colX = x + 5 + index * colW;
        const etapaNivel = etapa.nome.split(' · ')[0];
        const atingida = etapa.meta > 0 && realizado >= etapa.meta;
        const aguardando = indiceAtual >= 0 && index > indiceAtual;
        const status = !etapa.meta ? 'Sem meta' : atingida ? 'Concluída' : aguardando ? `Após ${etapas[indiceAtual].nome.split(' · ')[0]}` : (mesEncerrado || periodoFechado) ? 'Não alcançada' : 'Em andamento';
        if (index > 0) { doc.setDrawColor(...line); doc.setLineWidth(.35); doc.line(colX, y + 43, colX, y + 63); }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...(atingida ? [21, 125, 104] : aguardando ? muted : ciano));
        doc.text(`${etapaNivel} · ${etapa.meta ? formatoInteiro(etapa.meta) : '—'} ${unidade}`, colX + 3, y + 49);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(5.6); doc.setTextColor(...muted);
        doc.text(status, colX + 3, y + 58);
      });
      y += altura + 5;
    };
    const desenharReferenciaMetasRegionais = (titulo, etapas, unidade) => {
      const x = 16, largura = 178, altura = 29;
      doc.setLineWidth(.35);
      doc.setFillColor(246, 249, 252); doc.setDrawColor(...line); doc.roundedRect(x, y, largura, altura, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(...muted);
      doc.text(titulo.toLocaleUpperCase('pt-BR'), x + 5, y + 7);
      const colW = (largura - 10) / 3;
      etapas.forEach((etapa, index) => {
        const colX = x + 5 + index * colW;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...azul);
        doc.text(`${etapa.nivel}  ${etapa.meta ? formatoInteiro(etapa.meta) : '—'}`, colX, y + 16);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(5.5); doc.setTextColor(...muted);
        doc.text(etapa.meta ? `${unidade} na filial` : 'não configurada', colX, y + 23);
      });
      y += altura + 4;
      textoQuebrado('Meta coletiva da filial. O progresso individual é exibido acima.', x + 1, y, largura - 2, 5.8);
      y += 8;
    };
    const textoQuebrado = (texto, x, y, largura, tamanho = 8) => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(tamanho); doc.setTextColor(...muted);
      const linhas = doc.splitTextToSize(texto, largura); doc.text(linhas, x, y); return linhas.length;
    };
    const ranksDoTipo = (contexto.cache.ranksMensais || [])
      .filter(item => String(item.tipo || '').toLowerCase() === tipo)
      .sort((a, b) => Number(b.vendas || 0) - Number(a.vendas || 0)
        || Number(b.valor_vendas || 0) - Number(a.valor_vendas || 0)
        || String(a.vendedor_nome || '').localeCompare(String(b.vendedor_nome || ''), 'pt-BR'));
    const posicaoIndex = ranksDoTipo.findIndex(item => String(item.vendedor_id) === vendedorId);
    const vendasNaPosicao = posicaoIndex >= 0 ? Number(ranksDoTipo[posicaoIndex].vendas || 0) : null;
    const valorNaPosicao = posicaoIndex >= 0 ? Number(ranksDoTipo[posicaoIndex].valor_vendas || 0) : null;
    const posicaoMes = posicaoIndex >= 0 ? posicaoIndex + 1 : null;
    const empatadosNaPosicao = posicaoIndex >= 0
      ? ranksDoTipo.filter(item => Number(item.vendas || 0) === vendasNaPosicao
        && Number(item.valor_vendas || 0) === valorNaPosicao).length
      : 0;
    const grupoLabel = externo ? 'vendedores externos' : 'vendedores internos';
    const geradoEm = new Date().toLocaleDateString('pt-BR');
    const filial = window.FILIAL_ATUAL?.nome || 'Filial selecionada';

    doc.setProperties({ title: `Relatório analítico — ${vendedor.nome} — ${nomeMes} ${ano}`, subject: 'Desempenho comercial individual', author: 'UNI Internet' });
    const statusPeriodo = periodoFechado
      ? 'FECHAMENTO CONSOLIDADO'
      : mesVigente ? 'PERÍODO EM ANDAMENTO'
        : mesEncerrado ? 'MÊS ENCERRADO · CONSOLIDAÇÃO PENDENTE' : 'PERÍODO FUTURO';
    cabecalho('Seu mês em análise', `${String(nomeMes).toLocaleUpperCase('pt-BR')} ${ano} · ${statusPeriodo}`);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(...tinta); doc.text(String(vendedor.nome || 'Colaborador'), 16, 56);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...muted);
    doc.text(`${externo ? 'Vendedor externo' : 'Vendedor interno'} · ${filial}`, 16, 62);
    doc.text(`Gerado em ${geradoEm}`, 194, 62, { align: 'right' });
    if (!periodoFechado) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(164, 91, 30);
      doc.text(mesVigente
        ? 'PRÉVIA: vendas e cancelamentos ainda podem ser atualizados até o fechamento do mês.'
        : 'MÊS ENCERRADO, MAS A CONSOLIDAÇÃO OFICIAL AINDA ESTÁ PENDENTE; dados podem mudar.', 16, 68);
    }

    let y = periodoFechado || mesVigente ? 72 : 77;
    doc.setFillColor(...pale); doc.setDrawColor(...line); doc.roundedRect(16, y, 178, 21, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...muted);
    doc.text(periodoFechado ? 'POSIÇÃO FINAL NO MÊS' : mesVigente ? 'POSIÇÃO ATUAL NO MÊS' : 'POSIÇÃO DO MÊS ENCERRADO', 21, y + 7);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...azul);
    doc.text(posicaoMes ? `${posicaoMes}º lugar${empatadosNaPosicao > 1 ? ' · empatado' : ''}` : 'Sem colocação', 21, y + 16);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...muted);
    const descricaoPosicao = posicaoMes
      ? `em vendas entre ${ranksDoTipo.length} ${grupoLabel} da filial ${filial}`
      : `Não foi possível calcular a colocação entre ${grupoLabel}.`;
    doc.text(doc.splitTextToSize(descricaoPosicao, 118).slice(0, 2), 70, y + 10);
    y += 29;
    y = tituloSecao('Resumo do período', y);
    const kpis = [
      { label: 'VENDAS REGISTRADAS', value: formatoInteiro(totalVendas), sub: `${formatoInteiro(vendasContabilizadasMeta)} contam para sua meta` },
      { label: 'VALOR TOTAL REGISTRADO', value: formatoReais(valorTotal), sub: 'Inclui vendas dentro e fora da área atendida pela filial' },
      { label: 'TICKET MÉDIO DA META', value: formatoReais(ticket), sub: referencia > 0 ? `${Math.round(ticket / referencia * 100)}% da referência` : 'Referência indisponível' },
      externo
        ? { label: 'DIAS COM ATIVAÇÕES', value: formatoInteiro(diasComAtivacao), sub: 'Dias do mês com vendas ativadas' }
        : { label: 'RENOVAÇÕES', value: formatoInteiro(renovacoes), sub: metaRenovacaoM1 > 0 ? `${Math.round(renovacoes / metaRenovacaoM1 * 100)}% da meta M1` : 'Registros do mês' },
    ];
    const gap = 3, cardW = (178 - gap * 3) / 4;
    kpis.forEach((item, index) => {
      const x = 16 + index * (cardW + gap);
      doc.setFillColor(248, 251, 253); doc.setDrawColor(...line); doc.roundedRect(x, y, cardW, 25, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6.2); doc.setTextColor(...muted); doc.text(item.label, x + 3, y + 6);
      doc.setFontSize(item.value.length > 15 ? 9 : 12); doc.setTextColor(...tinta); doc.text(item.value, x + 3, y + 14);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(5.8); doc.setTextColor(...muted); doc.text(doc.splitTextToSize(item.sub, cardW - 6).slice(0, 2), x + 3, y + 20);
    });
    y += 34;
    if (incluiOpaNoRelatorio) {
      y = tituloSecao('Atendimentos Opa · seu resultado no mês', y);
      const opaX = 16, opaY = y, opaW = 178, opaH = 38, notaW = 43;
      doc.setFillColor(...pale); doc.setDrawColor(...line); doc.roundedRect(opaX, opaY, opaW, opaH, 2.5, 2.5, 'FD');
      doc.setDrawColor(...line); doc.line(opaX + notaW, opaY + 5, opaX + notaW, opaY + opaH - 5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(5.8); doc.setTextColor(...muted);
      doc.text('NOTA DO ATENDIMENTO', opaX + 5, opaY + 8);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(21); doc.setTextColor(...azul);
      const notaOpa = resumoOpa?.nota == null ? '—' : resumoOpa.nota.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      doc.text(notaOpa, opaX + 5, opaY + 25);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(5.6); doc.setTextColor(...muted);
      doc.text(resumoOpa ? 'Nota média informada pelo Opa' : 'Sem lançamento neste período', opaX + 5, opaY + 32);
      const metricasOpa = [
        ['ATENDIMENTOS', resumoOpa?.total],
        ['INICIADOS', resumoOpa?.iniciados],
        ['ENCERRADOS', resumoOpa?.encerrados],
        ['TRANSFERIDOS', resumoOpa?.transferidos],
      ];
      const metricX = opaX + notaW + 2, metricW = (opaW - notaW - 4) / metricasOpa.length;
      metricasOpa.forEach(([label, value], index) => {
        const x = metricX + index * metricW;
        if (index > 0) { doc.setDrawColor(...line); doc.line(x, opaY + 7, x, opaY + opaH - 7); }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(5.3); doc.setTextColor(...(index === 0 ? ciano : muted));
        doc.text(label, x + 3, opaY + 13);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(index === 0 ? 13 : 11); doc.setTextColor(...tinta);
        doc.text(value == null ? '—' : formatoInteiro(value), x + 3, opaY + 26);
      });
      y += opaH + 7;
      if (!resumoOpa) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(...muted);
        doc.text('Os indicadores de atendimento ainda não foram lançados para este mês.', opaX, y);
        y += 5;
      }
    }
    y = tituloSecao('Origem das vendas e contagem da meta', y);
    const origemRows = [
      ['Da própria regional', contagemOrigem.propria_regional, 'Sim'],
      ['Da própria regional, para outra filial', contagemOrigem.outra_regional_destino, externo ? 'Não' : 'Sim'],
      ['Fora da área atendida pela filial', contagemOrigem.fora_filial, externo ? 'Não' : 'Sim'],
      ['Originada em outra regional', contagemOrigem.outra_regional_origem, externo ? 'Não' : 'Sim'],
      ['Origem ou destino sem identificação', contagemOrigem.origem_indefinida, externo ? 'Não' : 'Sim'],
    ].filter(([, quantidade]) => Number(quantidade) > 0);
    origemRows.push(
      ['Total de vendas registradas', totalVendas, '—'],
      ['Total contabilizado na meta individual', vendasContabilizadasMeta, '—'],
    );
    doc.autoTable({ startY: y, theme: 'grid', head: [['Origem', 'Vendas', 'Conta para a meta?']], body: origemRows,
      margin: { left: 16, right: 16 }, styles: { fontSize: 7, cellPadding: 1.8, textColor: tinta },
      headStyles: { fillColor: azul, textColor: [255, 255, 255] },
      columnStyles: { 0: { cellWidth: 104 }, 1: { cellWidth: 28, halign: 'center' }, 2: { cellWidth: 54, halign: 'center' } },
    });
    y = doc.lastAutoTable.finalY + 3;
    textoQuebrado(externo
      ? 'Para vendedores externos, a meta considera apenas vendas dentro da área atendida e destinadas à própria filial. As demais aparecem no relatório, mas ficam fora da meta individual.'
      : 'Para vendedores internos, todas as vendas atribuídas ao perfil entram na meta, inclusive as destinadas a outra filial e as realizadas fora da área atendida pela filial.',
    16, y + 1, 178, 6.5);
    y += 9;
    if (y > 185) { doc.addPage(); cabecalho('Suas vendas no mês', `${String(nomeMes).toLocaleUpperCase('pt-BR')} ${ano} · resultado individual`); y = 54; }
    y = tituloSecao('Vendas · seu resultado e as etapas da meta', y);
    desenharProgressoMetasVendedor({
      titulo: 'Vendas na meta', realizado: vendasContabilizadasMeta,
      etapas: metasEtapas, unidade: 'vendas', semMeta: 'As metas M3, M2 e M1 deste período não foram configuradas.',
    });
    if (y > 220) { doc.addPage(); cabecalho('Referência regional de vendas', `${String(nomeMes).toLocaleUpperCase('pt-BR')} ${ano} · metas coletivas`); y = 54; }
    y = tituloSecao('Metas globais da regional · referência', y);
    desenharReferenciaMetasRegionais('Meta global de vendas · referência coletiva', metasVendasRegionalEtapas, 'vendas');
    if (y > 195) { doc.addPage(); cabecalho('Renovações do mês', `${String(nomeMes).toLocaleUpperCase('pt-BR')} ${ano} · resultado individual`); y = 54; }
    y = tituloSecao('Renovações · seu resultado e referência regional', y);
    if (externo) {
      doc.setFillColor(...pale); doc.setDrawColor(...line); doc.roundedRect(16, y, 178, 23, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(...muted);
      doc.text('RENOVAÇÕES REGISTRADAS NO PERÍODO', 21, y + 7);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...azul);
      doc.text(formatoInteiro(renovacoes), 21, y + 17);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...muted);
      doc.text('Como vendedor externo, suas renovações não possuem meta individual.', 48, y + 15);
      y += 28;
    } else {
      desenharProgressoMetasVendedor({
        titulo: 'Renovações na meta', realizado: renovacoes,
        etapas: metasRenovacaoEtapas, unidade: 'renovações',
        semMeta: 'As metas individuais M3, M2 e M1 deste período não foram configuradas.',
      });
    }
    if (y > 220) { doc.addPage(); cabecalho('Referência regional de renovação', `${String(nomeMes).toLocaleUpperCase('pt-BR')} ${ano} · metas coletivas`); y = 54; }
    y = tituloSecao('Metas globais da regional · referência', y);
    desenharReferenciaMetasRegionais('Meta global de renovação · referência coletiva', [
      { nivel: 'M3', meta: Number(metasRenovacaoFilial.meta_m3 || 0) },
      { nivel: 'M2', meta: Number(metasRenovacaoFilial.meta_m2 || 0) },
      { nivel: 'M1', meta: Number(metasRenovacaoFilial.meta_m1 || 0) },
    ], 'renovações');
    doc.addPage();
    cabecalho('Como seu mês aconteceu', `Ativações, produtos e indicadores comerciais${periodoFechado ? '' : ' · PRÉVIA'}`);
    y = 54;
    y = tituloSecao('Sua escala e os dias disponíveis para vender', y);
    if (resumoEscala.disponivel) {
      const jornadaCards = [
        ['DIAS PREVISTOS DE TRABALHO', resumoEscala.diasTrabalho],
        ['FOLGAS', resumoEscala.diasFolga],
        ['FERIADOS', resumoEscala.diasFeriado],
        ['FÉRIAS', resumoEscala.diasFerias],
        ['HORAS PREVISTAS · 8H24/DIA', resumoEscala.horasTrabalhoPrevistas],
      ];
      const jornadaGap = 2, jornadaCardW = (178 - jornadaGap * (jornadaCards.length - 1)) / jornadaCards.length;
      jornadaCards.forEach(([label, value], index) => {
        const x = 16 + index * (jornadaCardW + jornadaGap);
        doc.setFillColor(248, 251, 253); doc.setDrawColor(...line); doc.roundedRect(x, y, jornadaCardW, 22, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(5.1); doc.setTextColor(...muted); doc.text(label, x + 2, y + 6, { maxWidth: jornadaCardW - 4 });
        doc.setFontSize(10); doc.setTextColor(...azul); doc.text(typeof value === 'number' ? formatoInteiro(value) : String(value), x + 2, y + 16, { maxWidth: jornadaCardW - 4 });
      });
      y += 27;
      const textoJornada = escalaMesVigente
        ? `Até ${String(diaReferenciaEscala).padStart(2, '0')}/${String(mes).padStart(2, '0')}: ${resumoEscala.diasDecorridos} dia(s) de trabalho previstos já passaram; restam ${resumoEscala.diasRestantes} no mês.`
        : `No mês, houve ${resumoEscala.diasTrabalho} dias previstos de trabalho e venda em ${resumoEscala.diasComVendas} desses dias.`;
      doc.setFillColor(...pale); doc.setDrawColor(...line); doc.roundedRect(16, y, 178, 32, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...tinta); doc.text(doc.splitTextToSize(textoJornada, 170).slice(0, 2), 20, y + 7);
      if (escalaMesVigente && resumoEscala.vendasEsperadasPeloRitmo != null) {
        const diferencaRitmo = Math.round(vendasContabilizadasMeta - resumoEscala.vendasEsperadasPeloRitmo);
        const textoRitmoAtual = `Ritmo linear da meta: ${Math.round(resumoEscala.vendasEsperadasPeloRitmo)} venda(s) esperada(s) até hoje; ${formatoInteiro(vendasContabilizadasMeta)} feita(s) (${diferencaRitmo >= 0 ? '+' : ''}${formatoInteiro(diferencaRitmo)}).`;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2); doc.setTextColor(...muted); doc.text(doc.splitTextToSize(textoRitmoAtual, 170).slice(0, 1), 20, y + 14);
      }
      const rotuloMetaRitmo = externo ? 'meta individual' : 'M1';
      const ritmoJornada = escalaMesVigente
        ? metaVendas <= 0 ? 'Meta individual de vendas não configurada para este período.'
          : vendasContabilizadasMeta >= metaVendas ? `${rotuloMetaRitmo} atingida.`
            : resumoEscala.diasRestantes === 0 ? `Sem dias de trabalho escalados restantes para alcançar ${rotuloMetaRitmo}.`
              : `Para atingir ${rotuloMetaRitmo} (${formatoInteiro(metaVendas)} vendas), o ritmo necessário é de ${resumoEscala.vendasNecessariasPorDiaEscalado.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} venda(s) por dia escalado restante.`
        : `Média do período: ${resumoEscala.vendasPorDiaEscalado == null ? '—' : resumoEscala.vendasPorDiaEscalado.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} venda(s) por dia previsto de trabalho.`;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...azul); doc.text(doc.splitTextToSize(ritmoJornada, 170).slice(0, 1), 20, y + 23);
      y += 37;
      textoQuebrado('Horas previstas calculadas pela escala: 8h24 por dia T/V. A escala não confirma presença efetiva; faltas, extras e ajustes dependem do registro de ponto.', 16, y, 178, 6.2);
      y += 9;
    } else {
      doc.setFillColor(248, 251, 253); doc.setDrawColor(...line); doc.roundedRect(16, y, 178, 20, 2.5, 2.5, 'FD');
      const mensagemEscala = escalaCarregada.error
        ? 'Não foi possível consultar a escala definitiva deste mês. Os indicadores por dia escalado não foram calculados.'
        : 'Ainda não há escala definitiva salva ou não foi possível vincular esta pessoa a um vendedor.';
      textoQuebrado(mensagemEscala, 20, y + 8, 168, 7);
      y += 25;
    }
    y = tituloSecao('Vendas que contam para a meta · por dia', y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...muted);
    doc.text(`Total: ${formatoInteiro(vendasContabilizadasMeta)} vendas elegíveis · barra = data de ativação${resumoEscala.disponivel ? ' · ponto azul = dia previsto de trabalho' : ''}.`, 16, y);
    y += 5;
    const chartX = 19, chartW = 174, chartH = 45, chartY = y + chartH;
    const maxDia = Math.max(1, ...vendasPorDia.map(item => item.qtd));
    const slot = chartW / diasNoMes;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(4.5); doc.setTextColor(...muted);
    const niveisGrade = maxDia <= 3 ? [0, .5, 1] : [0, .25, .5, .75, 1];
    const rotulosGrade = new Set();
    niveisGrade.forEach(nivel => {
      const linhaY = chartY - chartH * nivel;
      doc.setDrawColor(...line); doc.setLineWidth(nivel === 0 ? .35 : .15); doc.line(chartX, linhaY, chartX + chartW, linhaY);
      const rotulo = Math.round(maxDia * nivel);
      if (nivel > 0 && !rotulosGrade.has(rotulo)) {
        doc.text(String(rotulo), 16, linhaY + 1.3, { align: 'right' });
        rotulosGrade.add(rotulo);
      }
    });
    vendasPorDia.forEach(item => {
      const height = item.qtd ? Math.max(1.2, item.qtd / maxDia * chartH) : 0;
      const barW = Math.max(1, slot * .58);
      const centro = chartX + (item.dia - .5) * slot;
      if (height) {
        doc.setFillColor(...ciano); doc.roundedRect(centro - barW / 2, chartY - height, barW, height, .45, .45, 'F');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(4.5); doc.setTextColor(...azul);
        doc.text(String(item.qtd), centro, chartY - height - 1.5, { align: 'center' });
      }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(4.5); doc.setTextColor(...muted);
      doc.text(String(item.dia), centro, chartY + 4, { align: 'center' });
      if (['T', 'V'].includes(resumoEscala.dias[item.dia - 1])) {
        doc.setFillColor(...ciano); doc.circle(centro, chartY + 7.5, .55, 'F');
      }
    });
    y = chartY + 15;
    y = tituloSecao('Planos que contam para a meta', y);
    if (listaPlanos.length) {
      doc.autoTable({ startY: y, theme: 'striped', head: [['Produto cadastrado', 'Quantidade', 'Participação']],
        body: listaPlanos.map(([produto, quantidade]) => [produto, quantidade, vendasContabilizadasMeta ? `${Math.round(quantidade / vendasContabilizadasMeta * 100)}%` : '0%']),
        margin: { left: 16, right: 16 }, styles: { fontSize: 8, cellPadding: 2.2, textColor: tinta },
        headStyles: { fillColor: azul, textColor: [255, 255, 255] }, alternateRowStyles: { fillColor: [246, 250, 252] },
        columnStyles: { 0: { cellWidth: 112 }, 1: { cellWidth: 30, halign: 'center' }, 2: { cellWidth: 36, halign: 'right' } },
      });
      y = doc.lastAutoTable.finalY + 10;
    } else {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...muted); doc.text('Nenhum plano identificado neste período.', 16, y + 4); y += 12;
    }
    if (y > 223) { doc.addPage(); cabecalho('Seus indicadores comerciais', `Leitura individual do período${periodoFechado ? ' fechado' : ' · prévia'}`); y = 54; }
    y = tituloSecao('Atributos comerciais', y);
    doc.autoTable({ startY: y, theme: 'grid', head: [['Indicador', 'Seu resultado', 'Referência']],
      body: indicadores.map(item => [item.nome, `${item.resultado}${item.percentual == null ? '' : ` · ${item.percentual}%`}`, item.referencia]),
      margin: { left: 16, right: 16 }, styles: { fontSize: 7.5, cellPadding: 2.5, textColor: tinta },
      headStyles: { fillColor: azul, textColor: [255, 255, 255] },
      columnStyles: { 0: { cellWidth: 42 }, 1: { cellWidth: 83 }, 2: { cellWidth: 53 } },
    });
    y = doc.lastAutoTable.finalY + 7;
    textoQuebrado('Os indicadores mostram seu próprio período. A variação semanal usa ativações registradas e serve como referência de evolução, não como exigência de fechar vendas todos os dias.', 16, y, 178, 7);

    doc.addPage();
    cabecalho('Resultado da filial', `${String(nomeMes).toLocaleUpperCase('pt-BR')} ${ano} · panorama coletivo do mês`);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...muted);
    doc.text('Realizado da regional comparado às metas e aos limites definidos para o período.', 16, 55);
    const metasVendasFilial = [metasFilial.mensal_m3, metasFilial.mensal_m2, metasFilial.mensal_m1];
    const progressoMetaVendasFilial = calcularProgressoEtapasMeta(vendasFilial, [
      { label: 'M3', meta: metasFilial.mensal_m3 },
      { label: 'M2', meta: metasFilial.mensal_m2 },
      { label: 'M1', meta: metasFilial.mensal_m1 },
    ]);
    const metasRenovacaoFilialValores = [metasRenovacaoFilial.meta_m3, metasRenovacaoFilial.meta_m2, metasRenovacaoFilial.meta_m1];
    const cancelamentoFilialValores = limitesCancelamento;
    // Faixa global de progresso: a porcentagem acompanha a próxima etapa
    // ainda não concluída (M3 → M2 → M1), em vez de ficar presa à M1.
    const progressX = 16, progressY = 64, progressW = 178, progressH = 34;
    doc.setFillColor(239, 248, 253); doc.setDrawColor(...line);
    doc.roundedRect(progressX, progressY, progressW, progressH, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...muted);
    doc.text('PROGRESSO DA META MENSAL', progressX + 5, progressY + 8);
    if (progressoMetaVendasFilial) {
      const etapaFechada = progressoMetaVendasFilial.concluida;
      const statusEtapa = etapaFechada
        ? (progressoMetaVendasFilial.etapa === 'M1' ? 'M1 concluída' : 'Metas configuradas concluídas')
        : `Etapa ${progressoMetaVendasFilial.etapa}`;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...azul);
      doc.text(`${statusEtapa} · ${formatoInteiro(vendasFilial)} de ${formatoInteiro(progressoMetaVendasFilial.meta)} vendas`, progressX + 5, progressY + 17);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...ciano);
      doc.text(`${progressoMetaVendasFilial.percentual}%`, progressX + progressW - 5, progressY + 12, { align: 'right' });
      const barX = progressX + 5, barY = progressY + 26, barW = progressW - 10;
      doc.setDrawColor(215, 228, 238); doc.setLineWidth(2.2); doc.line(barX, barY, barX + barW, barY);
      if (progressoMetaVendasFilial.percentual > 0) {
        doc.setDrawColor(...ciano); doc.line(barX, barY, barX + barW * progressoMetaVendasFilial.percentual / 100, barY);
      }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(5.8); doc.setTextColor(...muted);
      doc.text(etapaFechada ? 'Todas as metas configuradas foram alcançadas.' : `Faltam ${formatoInteiro(progressoMetaVendasFilial.faltam)} vendas para atingir ${progressoMetaVendasFilial.etapa}.`, progressX + 5, progressY + 32);
    } else {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...muted);
      doc.text('Metas M3, M2 e M1 não configuradas para este período.', progressX + 5, progressY + 21);
    }
    const drawFilialMetric = ({ titulo, atual, unidade, metas, modo = 'meta', y: cardY }) => {
      const cardX = 16, cardW = 178, cardH = 45, resumoW = 48;
      const trilha = [222, 230, 238], neutro = [133, 151, 167];
      doc.setFillColor(249, 252, 254); doc.setDrawColor(...line); doc.roundedRect(cardX, cardY, cardW, cardH, 2.5, 2.5, 'FD');
      doc.setDrawColor(...line); doc.line(cardX + resumoW, cardY + 5, cardX + resumoW, cardY + cardH - 5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...muted);
      doc.text(titulo.toLocaleUpperCase('pt-BR'), cardX + 5, cardY + 9);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(...azul);
      doc.text(atual == null ? '—' : formatoInteiro(atual), cardX + 5, cardY + 25);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...muted);
      doc.text(unidade, cardX + 5, cardY + 33);
      if (atual == null) {
        doc.setFontSize(5.8); doc.text('Dado não informado para este mês', cardX + 5, cardY + 39);
      }

      const areaX = cardX + resumoW + 2;
      const areaW = cardW - resumoW - 4;
      const colW = areaW / 3;
      ['M3', 'M2', 'M1'].forEach((stage, index) => {
        const x = areaX + index * colW;
        if (index > 0) {
          doc.setDrawColor(229, 236, 242);
          doc.line(x, cardY + 6, x, cardY + cardH - 6);
        }
        const meta = Number(metas[index]);
        const validMeta = Number.isFinite(meta) && meta > 0;
        const innerX = x + 4;
        const innerW = colW - 8;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...ciano);
        doc.text(stage, innerX, cardY + 10);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.4); doc.setTextColor(...tinta);
        doc.text(validMeta ? `${modo === 'limite' ? 'Limite' : 'Meta'} ${formatoInteiro(meta)}` : 'Sem meta', innerX + 10, cardY + 10);

        if (!validMeta || atual == null) {
          doc.setDrawColor(...trilha); doc.setLineWidth(1.8); doc.line(innerX, cardY + 20, innerX + innerW, cardY + 20);
          doc.setFontSize(5.8); doc.setTextColor(...neutro); doc.text(validMeta ? 'Sem realizado' : 'Não configurada', innerX, cardY + 31);
          return;
        }

        const razao = Number(atual) / meta;
        const progresso = Math.max(0, Math.min(1, razao));
        let corBarra = ciano;
        let status = '';
        if (modo === 'limite') {
          corBarra = razao > 1 ? [211, 75, 91] : razao >= .85 ? [211, 145, 51] : [28, 157, 126];
          status = razao > 1
            ? `Excedido em ${formatoInteiro(Number(atual) - meta)}`
            : Number(atual) === meta ? 'No limite' : `Restam ${formatoInteiro(meta - Number(atual))}`;
        } else {
          status = Number(atual) >= meta
            ? Number(atual) > meta ? 'Meta superada' : 'Meta atingida'
            : `Faltam ${formatoInteiro(meta - Number(atual))}`;
        }
        doc.setDrawColor(...trilha); doc.setLineWidth(1.8); doc.line(innerX, cardY + 20, innerX + innerW, cardY + 20);
        if (progresso > 0) {
          doc.setDrawColor(...corBarra); doc.setLineWidth(1.8); doc.line(innerX, cardY + 20, innerX + innerW * progresso, cardY + 20);
        }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(5.6); doc.setTextColor(...(modo === 'limite' ? corBarra : muted));
        const statusLines = doc.splitTextToSize(status, innerW);
        doc.text(statusLines.slice(0, 2), innerX, cardY + 29);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(5.2); doc.setTextColor(...neutro);
        doc.text(modo === 'limite' ? `${Math.round(razao * 100)}% do limite usado` : `${Math.round(razao * 100)}% da meta`, innerX, cardY + 39);
      });
      doc.setLineWidth(.2);
    };
    drawFilialMetric({ titulo: 'Vendas novas da filial', atual: vendasFilial, unidade: 'vendas realizadas', metas: metasVendasFilial, y: 104 });
    drawFilialMetric({ titulo: 'Renovações da filial', atual: renovacoesFilial, unidade: 'renovações importadas', metas: metasRenovacaoFilialValores, y: 156 });
    drawFilialMetric({ titulo: 'Cancelamentos informados', atual: cancelamentosFilial, unidade: 'limite menor é melhor', metas: cancelamentoFilialValores, modo: 'limite', y: 208 });
    textoQuebrado('Metas de vendas e renovações: barras mostram o avanço do realizado. Cancelamentos: a barra mostra quanto do limite informado no painel ADM foi usado; ultrapassar o limite aparece em vermelho. Vendas e renovações seguem as importações registradas para esta filial no mês.', 16, 262, 178, 7);

    doc.addPage();
    cabecalho('Suas vendas no período', `${formatoInteiro(totalVendas)} registros · ${formatoInteiro(vendasContabilizadasMeta)} contam para a meta${periodoFechado ? '' : ' · prévia sujeita a atualização'}`);
    const semCliente = registros.filter(item => !item.cliente).length;
    if (semCliente) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(164, 91, 30);
      doc.text(`${semCliente} registro(s) sem nome de cliente cadastrado aparecem identificados na tabela.`, 16, 51);
    }
    doc.autoTable({ startY: semCliente ? 57 : 51, theme: 'grid',
      head: [['Data de ativação', 'Cliente', 'Plano', 'Valor', 'Na meta?']],
      body: registros.length ? registros.map(item => [
        item.data ? item.data.split('-').reverse().join('/') : '—',
        item.cliente || 'Cliente não identificado',
        `${item.plano}${item.origemTipo === 'outra_regional_destino' ? ' · para outra filial' : item.origemTipo === 'fora_filial' ? ' · fora da área atendida' : item.origemTipo === 'outra_regional_origem' ? ' · origem em outra regional' : ''}`,
        formatoReais(item.valor),
        item.contaMeta ? 'Sim' : 'Não',
      ]) : [['—', 'Nenhuma venda ativa registrada', '—', formatoReais(0), '—']],
      margin: { left: 16, right: 16, top: 23, bottom: 18 },
      styles: { fontSize: 7, cellPadding: 2.1, overflow: 'linebreak', valign: 'middle', textColor: tinta },
      headStyles: { fillColor: azul, textColor: [255, 255, 255] }, alternateRowStyles: { fillColor: [246, 250, 252] },
      columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 44 }, 2: { cellWidth: 66 }, 3: { cellWidth: 25, halign: 'right' }, 4: { cellWidth: 21, halign: 'center' } },
      rowPageBreak: 'avoid',
      willDrawPage: data => {
        if (data.pageNumber > 1) {
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...azul); doc.text('SUAS VENDAS NO PERÍODO · CONTINUAÇÃO', 16, 12);
          doc.setDrawColor(...line); doc.line(16, 16, 194, 16);
        }
      },
    });
    const totalPaginas = doc.internal.getNumberOfPages();
    for (let pagina = 1; pagina <= totalPaginas; pagina++) {
      doc.setPage(pagina); doc.setDrawColor(...line); doc.line(16, 286, 194, 286);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...muted);
      doc.text(`UNI INTERNET · ${periodoFechado ? 'FECHAMENTO' : 'PRÉVIA'} · VENDAS ATIVADAS · CANCELAMENTOS NÃO COMPÕEM OS TOTAIS`, 16, 291);
      doc.text(`${pagina} / ${totalPaginas}`, 194, 291, { align: 'right' });
    }
    const seguro = String(vendedor.nome || 'colaborador').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    const prefixoArquivo = periodoFechado ? 'Relatorio_Analitico' : 'Previa_Analitica';
    const nomeArquivo = `${prefixoArquivo}_${seguro}_${ano}-${String(mes).padStart(2, '0')}.pdf`;
    if (opcoes.returnBlob) return { blob: doc.output('blob'), nomeArquivo, periodoFechado };
    doc.save(nomeArquivo);
    showToast(periodoFechado ? 'Relatório analítico individual gerado.' : 'Prévia analítica individual gerada. Os dados podem mudar até o fechamento.', 'success');
  } catch (error) {
    console.error('[gerarRelatorioAnaliticoPDF]', error);
    if (opcoes.returnBlob) throw error;
    showToast(error.message || 'Não foi possível gerar o relatório analítico.', 'error');
  } finally {
    if (botao && !opcoes.silent) {
      botao.disabled = false;
      botao.textContent = periodoFechado ? 'Relatório final em PDF' : 'Prévia do mês em PDF';
      botao.title = periodoFechado
        ? 'Baixar o relatório individual deste mês fechado.'
        : 'Baixar prévia individual; os dados podem mudar até o fechamento do mês.';
    }
  }
}

function chaveMesAnteriorAnalitica(chave) {
  const [ano, mes] = String(chave).split('-').map(Number);
  const anterior = new Date(ano, mes - 2, 1);
  return chaveMesPeriodo({ ano: anterior.getFullYear(), mesNum: anterior.getMonth() + 1 });
}

function mapearResultadosGerenciais(contexto, opaRows = [], limiteDia = null) {
  const cache = contexto?.cache || {};
  const ranks = cache.ranksMensais || [];
  const metas = cache.metas || [];
  const metasRenovacao = cache.metasRenovacaoIndividual || [];
  const renovacoes = cache.renovacoesMes || [];
  const opa = new Map((opaRows || []).map(item => [String(item.vendedor_id), item]));
  // O relatório gerencial deve usar o mesmo quadro da Analítica e dos rankings:
  // apenas vendedores ativos e habilitados para participar do ranking.
  const vendedores = (contexto?.vendedores || []).filter(item =>
    item.ativo !== false && item.participa_ranking !== false
  );
  const porId = (lista, id) => lista.find(item => String(item.vendedor_id) === String(id)) || {};
  const antesDoLimite = data => limiteDia == null || Number(dataLocalStr(data).slice(8, 10)) <= limiteDia;

  return vendedores.map(vendedor => {
    const rank = porId(ranks, vendedor.id);
    const metaVenda = porId(metas, vendedor.id);
    const metaRenov = porId(metasRenovacao, vendedor.id);
    const tipo = vendedor.tipo === 'externo' ? 'externo' : 'interno';
    const vendasDiretas = (cache.vendasMes || []).filter(item => String(item.vendedor_id) === String(vendedor.id)
      && antesDoLimite(item.data_venda)
      && !(tipo === 'externo' && (item.fora_filial === true || isVendaRecebidaDeOutraFilial(item))));
    const vendasOrigem = tipo === 'interno'
      ? (cache.vendasOrigemMes || []).filter(item => String(item.vendedor_id) === String(vendedor.id)
        && item.tipo === 'interno' && antesDoLimite(item.dia)) : [];
    const quantidadeBruta = vendasDiretas.length + vendasOrigem.reduce((total, item) => total + Number(item.vendas || 0), 0);
    const valorBruto = vendasDiretas.reduce((total, item) => total + Number(item.valor_total ?? item.valor_plano ?? item.valor ?? 0), 0)
      + vendasOrigem.reduce((total, item) => total + Number(item.valor || 0), 0);
    const vendasOrigemForaFilial = vendasOrigem.reduce((total, item) => total + Number(item.vendas || 0), 0);
    const vendas = limiteDia == null ? Number(rank.vendas ?? quantidadeBruta) : quantidadeBruta;
    const valor = limiteDia == null ? Number(rank.valor_vendas ?? valorBruto) : valorBruto;
    const registrosRenovacao = renovacoes.filter(item => String(item.vendedor_id) === String(vendedor.id));
    const renovacoesVendedor = registrosRenovacao.reduce((total, item) => total + Number(item.quantidade || 0), 0);
    const m3Vendas = tipo === 'externo' ? null : Number(rank.meta_vendas_m3 ?? metaVenda.meta_m3 ?? 0);
    const m2Vendas = tipo === 'externo' ? null : Number(rank.meta_vendas_m2 ?? metaVenda.meta_m2 ?? 0);
    const m1Vendas = Number(rank.meta_vendas ?? (tipo === 'externo' ? metaVenda.meta_vendas : metaVenda.meta_m1) ?? 0);
    const m3Renov = tipo === 'interno' ? Number(rank.meta_renovacoes_m3 ?? metaRenov.meta_m3 ?? 0) : null;
    const m2Renov = tipo === 'interno' ? Number(rank.meta_renovacoes_m2 ?? metaRenov.meta_m2 ?? 0) : null;
    const m1Renov = tipo === 'interno' ? Number(rank.meta_renovacoes_m1 ?? metaRenov.meta_m1 ?? 0) : null;
    const opaRegistro = tipo === 'interno' && vendedor.participa_ranking !== false ? opa.get(String(vendedor.id)) : null;
    return {
      id: String(vendedor.id), nome: `${vendedor.nome || 'Vendedor'}${vendedor.ativo === false ? ' (inativo)' : ''}`, tipo,
      participaOpa: tipo === 'interno' && vendedor.participa_ranking !== false,
      temBase: Boolean(rank.vendedor_id || vendasDiretas.length || vendasOrigem.length || registrosRenovacao.length || opaRegistro || Object.keys(metaVenda).length || Object.keys(metaRenov).length),
      vendas, valor, ticket: vendas > 0 ? valor / vendas : 0, vendasOrigemForaFilial,
      metasVendas: { m3: m3Vendas, m2: m2Vendas, m1: m1Vendas },
      renovacoes: renovacoesVendedor,
      metasRenov: { m3: m3Renov, m2: m2Renov, m1: m1Renov },
      opa: opaRegistro ? {
        iniciados: Number(opaRegistro.iniciados || 0),
        encerrados: Number(opaRegistro.encerrados || 0),
        transferidos: Number(opaRegistro.transferidos || 0),
        total: Number(opaRegistro.encerrados || 0) + Number(opaRegistro.transferidos || 0),
        nota: opaRegistro.nota_atendimento == null ? null : Number(opaRegistro.nota_atendimento),
      } : null,
    };
  }).sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// O total da meta regional usa a mesma origem que o card "Meta do Mês":
// vendas destinadas à filial (fora_filial = false) e registros recebidos
// pela tabela de vendas de outras filiais. Vendas de origem da equipe em
// outra filial continuam no resultado individual, mas não entram nesta meta.
function calcularTotalMetaRegionalGerencial(contexto, limiteDia = null) {
  const cache = contexto?.cache || {};
  const antesDoLimite = data => limiteDia == null || Number(dataLocalStr(data).slice(8, 10)) <= limiteDia;
  const vendasDestino = (cache.vendasMes || []).filter(item => item.fora_filial !== true && antesDoLimite(item.data_venda));
  const vendasRecebidas = (cache.vendasFiliais || []).filter(item => antesDoLimite(item.data_venda));
  const vendas = vendasDestino.length + vendasRecebidas.reduce((total, item) => total + Number(item.quantidade || 1), 0);
  const valorDestino = vendasDestino.reduce((total, item) => total + Number(item.valor_total ?? item.valor_plano ?? item.valor ?? 0), 0);
  const valorRecebido = vendasRecebidas.reduce((total, item) => total
    + Number(item.valor_total ?? Number(item.valor_unitario || 0) * Number(item.quantidade || 1)), 0);
  const renovacoes = (cache.renovacoesMes || []).reduce((total, item) => total + Number(item.quantidade || 0), 0);
  return { vendas, valor: valorDestino + valorRecebido, renovacoes };
}

async function carregarOpaGerencial(mes, ano) {
  const { data, error } = await window._supabase.from('opa_resultados_mensais')
    .select('vendedor_id,iniciados,encerrados,transferidos,nota_atendimento')
    .eq('filial_id', Number(window.FILIAL_ATUAL_ID)).eq('mes', Number(mes)).eq('ano', Number(ano));
  if (error) throw new Error(`Não foi possível carregar os resultados do Opa: ${error.message}`);
  return data || [];
}

async function carregarRenovacoesGerencial(mes, ano) {
  const { data, error } = await window._supabase.from('renovacoes_mensais')
    .select('vendedor_id,quantidade')
    .eq('filial_id', Number(window.FILIAL_ATUAL_ID)).eq('mes', Number(mes)).eq('ano', Number(ano));
  if (error) throw new Error(`Não foi possível carregar as renovações do período: ${error.message}`);
  return data || [];
}

async function consultarFechamentoGerencial(mes, ano) {
  const { data, error } = await window._supabase.from('ranks_carreira_periodos_fechados')
    .select('filial_id').eq('filial_id', Number(window.FILIAL_ATUAL_ID))
    .eq('mes', Number(mes)).eq('ano', Number(ano)).maybeSingle();
  if (error) throw new Error(`Não foi possível confirmar o fechamento do mês: ${error.message}`);
  return Boolean(data);
}

function mapearJornadaGerencial(escalaData, vendedor, diaCorte, diasNoMes) {
  const pessoas = Array.isArray(escalaData?.people) ? escalaData.people : [];
  const porId = pessoas.filter(person => person.vendedor_id != null && String(person.vendedor_id) === String(vendedor.id));
  const porNome = pessoas.filter(person => normalizarNomeParaEscala(person.name) === normalizarNomeParaEscala(vendedor.nome));
  const pessoa = porId.length === 1 ? porId[0] : porId.length === 0 && porNome.length === 1 ? porNome[0] : null;
  const dias = Array.isArray(pessoa?.days) ? pessoa.days : [];
  if (!pessoa || !dias.length) return null;
  const limite = Math.max(0, Math.min(Number(diaCorte) || 0, Number(diasNoMes) || dias.length));
  const contaTrabalho = estado => estado === 'T' || estado === 'V';
  return {
    diasTotais: dias.filter(contaTrabalho).length,
    diasDecorridos: dias.slice(0, limite).filter(contaTrabalho).length,
    diasRestantes: dias.slice(limite, diasNoMes).filter(contaTrabalho).length,
  };
}

async function gerarRelatorioGerencialRegionalPDF(evt) {
  const botao = evt?.currentTarget || document.getElementById('an-gerencial-pdf-btn');
  const seletor = document.getElementById('an-period-select');
  if (!botao || !seletor?.value) { showToast('Selecione o mês do relatório primeiro.', 'warning'); return; }
  const original = botao.textContent;
  botao.disabled = true;
  botao.textContent = 'Preparando relatório…';
  try {
    if (!window.ADMIN_AUTENTICADO || !window.FILIAL_ATUAL_ID) throw new Error('Entre no painel de uma regional para gerar este relatório.');
    if (typeof window.jspdf === 'undefined' || !window.jspdf.jsPDF) await carregarLibsAdmin(['pdf']);
    if (typeof window.jspdf === 'undefined' || !window.jspdf.jsPDF) throw new Error('A biblioteca de PDF não carregou. Tente novamente.');

    const chave = seletor.value;
    const periodo = periodoMesPorChave(chave);
    const chaveAnterior = chaveMesAnteriorAnalitica(chave);
    const [anoAnterior, mesAnterior] = chaveAnterior.split('-').map(Number);
    const chaveAnterior2 = chaveMesAnteriorAnalitica(chaveAnterior);
    const [anoAnterior2, mesAnterior2] = chaveAnterior2.split('-').map(Number);
    const mesMinimo = seletor.min || '2026-10';
    const podeCompararMesAnterior = chaveAnterior >= mesMinimo;
    const podeCompararMesAnterior2 = chaveAnterior2 >= mesMinimo;
    const [contexto, anterior, anterior2, fechado, anteriorFechado, anterior2Fechado] = await Promise.all([
      carregarContextoPeriodoHistorico(chave),
      podeCompararMesAnterior ? carregarContextoPeriodoHistorico(chaveAnterior) : Promise.resolve(null),
      podeCompararMesAnterior2 ? carregarContextoPeriodoHistorico(chaveAnterior2) : Promise.resolve(null),
      consultarFechamentoGerencial(periodo.mesNum, periodo.ano),
      podeCompararMesAnterior
        ? (() => { const [ano, mes] = chaveAnterior.split('-').map(Number); return consultarFechamentoGerencial(mes, ano); })()
        : Promise.resolve(false),
      podeCompararMesAnterior2
        ? (() => { const [ano, mes] = chaveAnterior2.split('-').map(Number); return consultarFechamentoGerencial(mes, ano); })()
        : Promise.resolve(false),
    ]);
    const { data: vendedoresRegionais, error: erroVendedoresRegionais } = await window._supabase.from('vendedores')
      .select('id,nome,tipo,filial_id,ativo,participa_ranking').eq('filial_id', Number(window.FILIAL_ATUAL_ID)).order('nome');
    if (erroVendedoresRegionais) throw new Error(`Não foi possível carregar o quadro de vendedores desta regional: ${erroVendedoresRegionais.message}`);
    const vendedoresDaRegional = vendedoresRegionais || [];
    const idsVendedoresRegionais = vendedoresDaRegional.map(item => item.id);
    const carregarMetasHistoricasGerenciais = async (contextoAlvo, mes, ano) => {
      if (!contextoAlvo) return null;
      const [metasVendedor, metasRenovacaoVendedor] = await Promise.all([
        loadMetas(mes, ano, idsVendedoresRegionais),
        loadMetasRenovacaoIndividual(mes, ano, idsVendedoresRegionais),
      ]);
      return {
        ...contextoAlvo,
        vendedores: vendedoresDaRegional,
        cache: { ...contextoAlvo.cache, metas: metasVendedor || [], metasRenovacaoIndividual: metasRenovacaoVendedor || [] },
      };
    };
    const [contextoComRoster, anteriorComRoster, anterior2ComRoster] = await Promise.all([
      carregarMetasHistoricasGerenciais(contexto, periodo.mesNum, periodo.ano),
      anterior ? carregarMetasHistoricasGerenciais(anterior, mesAnterior, anoAnterior) : Promise.resolve(null),
      anterior2 ? carregarMetasHistoricasGerenciais(anterior2, mesAnterior2, anoAnterior2) : Promise.resolve(null),
    ]);
    const [opaAtual, opaAnterior, renovacoesAtual, renovacoesAnterior] = await Promise.all([
      carregarOpaGerencial(periodo.mesNum, periodo.ano),
      podeCompararMesAnterior ? carregarOpaGerencial(mesAnterior, anoAnterior) : Promise.resolve([]),
      carregarRenovacoesGerencial(periodo.mesNum, periodo.ano),
      podeCompararMesAnterior ? carregarRenovacoesGerencial(mesAnterior, anoAnterior) : Promise.resolve(null),
    ]);
    contextoComRoster.cache.renovacoesMes = renovacoesAtual;
    if (anteriorComRoster && renovacoesAnterior) anteriorComRoster.cache.renovacoesMes = renovacoesAnterior;
    const agoraManaus = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    const parte = nome => Number(agoraManaus.find(item => item.type === nome)?.value || 0);
    const chaveAtualManaus = `${parte('year')}-${String(parte('month')).padStart(2, '0')}`;
    const mesVigente = chave === chaveAtualManaus;
    const diaCorte = parte('day');
    const comparaMesmoTrecho = !fechado && mesVigente && Boolean(anterior);
    const diaCorteAtual = comparaMesmoTrecho ? diaCorte : null;
    const ultimoDiaMesAnterior = new Date(anoAnterior, mesAnterior, 0).getDate();
    const diaCorteComparacao = comparaMesmoTrecho ? Math.min(diaCorte, ultimoDiaMesAnterior) : null;
    const ultimoDiaMesAnterior2 = new Date(anoAnterior2, mesAnterior2, 0).getDate();
    const diaCorteComparacao2 = comparaMesmoTrecho ? Math.min(diaCorte, ultimoDiaMesAnterior2) : null;
    const comparativoFechado = fechado && anteriorFechado && Boolean(anterior);
    const modoComparacao = comparaMesmoTrecho ? 'mesmo trecho do mês anterior' : comparativoFechado ? 'mês fechado anterior' : '';
    const escalaGerencial = mesVigente && !fechado
      ? await carregarEscalaDefinitivaAnalitica(Number(window.FILIAL_ATUAL_ID), periodo.mesNum, periodo.ano)
      : { data: null, error: null };
    const corteAtualLabel = `${String(diaCorte).padStart(2, '0')}/${String(periodo.mesNum).padStart(2, '0')}`;
    const corteAnteriorLabel = `${String(diaCorteComparacao || diaCorte).padStart(2, '0')}/${String(mesAnterior).padStart(2, '0')}`;
    const resumoComparacao = comparaMesmoTrecho
      ? `Dados parciais até ${corteAtualLabel} · comparação até ${corteAnteriorLabel} · renovações e Opa sem comparação até o fechamento`
      : comparativoFechado ? `Comparação com ${nomeMesAnterior}, mês fechado` : 'Sem comparação anterior disponível';
    const vendedoresAtuais = mapearResultadosGerenciais(contextoComRoster, opaAtual, diaCorteAtual);
    const vendedoresAnteriores = anteriorComRoster
      ? mapearResultadosGerenciais(anteriorComRoster, opaAnterior, diaCorteComparacao)
      : [];
    const vendedoresAnteriores2 = anterior2ComRoster
      ? mapearResultadosGerenciais(anterior2ComRoster, [], diaCorteComparacao2)
      : [];
    const mapaAnterior = new Map(vendedoresAnteriores.filter(item => item.temBase).map(item => [item.id, item]));
    const mapaAnterior2 = new Map(vendedoresAnteriores2.filter(item => item.temBase).map(item => [item.id, item]));
    const vendedores = vendedoresAtuais.map(item => ({
      ...item,
      anterior: mapaAnterior.get(item.id) || null,
      anterior2: mapaAnterior2.get(item.id) || null,
      jornada: mesVigente && !fechado
        ? mapearJornadaGerencial(escalaGerencial.data?.dados, item, diaCorte, periodo.diasNoMes)
        : null,
    }));
    const soma = (lista, chaveValor) => lista.reduce((total, item) => total + Number(item[chaveValor] || 0), 0);
    const totaisMetaRegional = calcularTotalMetaRegionalGerencial(contextoComRoster, diaCorteAtual);
    const totaisMetaRegionalAnterior = anteriorComRoster
      ? calcularTotalMetaRegionalGerencial(anteriorComRoster, diaCorteComparacao) : null;
    const totais = {
      vendas: totaisMetaRegional.vendas,
      valor: totaisMetaRegional.valor,
      renovacoes: totaisMetaRegional.renovacoes,
    };
    const idsOpaParticipantes = new Set(vendedoresAtuais.filter(item => item.participaOpa).map(item => String(item.id)));
    const opaAtualParticipantes = opaAtual.filter(item => idsOpaParticipantes.has(String(item.vendedor_id)));
    const vendedoresOpaEsperados = vendedoresAtuais.filter(item => item.participaOpa);
    const idsOpaComLancamento = new Set(opaAtualParticipantes.map(item => String(item.vendedor_id)));
    const vendedoresOpaSemLancamento = Math.max(0, vendedoresOpaEsperados.length - idsOpaComLancamento.size);
    const idsOpaAnterior = new Set(vendedoresAnteriores.filter(item => item.participaOpa).map(item => String(item.id)));
    const opaAnteriorParticipantes = opaAnterior.filter(item => idsOpaAnterior.has(String(item.vendedor_id)));
    const totalOpa = opaAtualParticipantes.reduce((total, item) => total + Number(item.encerrados || 0) + Number(item.transferidos || 0), 0);
    const encerradosOpa = opaAtualParticipantes.reduce((total, item) => total + Number(item.encerrados || 0), 0);
    const transferidosOpa = opaAtualParticipantes.reduce((total, item) => total + Number(item.transferidos || 0), 0);
    const iniciadosOpa = opaAtualParticipantes.reduce((total, item) => total + Number(item.iniciados || 0), 0);
    const notasOpa = opaAtualParticipantes.map(item => item.nota_atendimento).filter(valor => valor != null && Number.isFinite(Number(valor))).map(Number);
    const notaOpaMedia = notasOpa.length ? notasOpa.reduce((total, valor) => total + valor, 0) / notasOpa.length : null;
    const metaGlobalVendas = contexto.cache.metasFilial || {};
    const metaM1VendasRegional = Number(metaGlobalVendas.mensal_m1 || 0);
    const metaGlobalRenov = contexto.cache.metasRenovacaoFilial || {
      meta_m3: contexto.cache.metasRenovCancel?.renovacoes_m3,
      meta_m2: contexto.cache.metasRenovCancel?.renovacoes_m2,
      meta_m1: contexto.cache.metasRenovCancel?.renovacoes_m1,
    };
    const formatoUmaCasa = valor => Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const equipeConsideradaNoRank = vendedores;
    const equipeSemJornada = equipeConsideradaNoRank.filter(item => !item.jornada);
    const jornadasEquipe = equipeConsideradaNoRank.map(item => item.jornada).filter(Boolean);
    const jornadaRegionalCompleta = Boolean(escalaGerencial.data && equipeConsideradaNoRank.length && equipeSemJornada.length === 0);
    const diasEquipeDecorridos = jornadasEquipe.reduce((total, item) => total + item.diasDecorridos, 0);
    const diasEquipeRestantes = jornadasEquipe.reduce((total, item) => total + item.diasRestantes, 0);
    const diasEquipeTotais = jornadasEquipe.reduce((total, item) => total + item.diasTotais, 0);
    const ritmoRegional = mesVigente && !fechado && metaM1VendasRegional > 0 ? {
      disponivel: jornadaRegionalCompleta && diasEquipeTotais > 0,
      esperado: jornadaRegionalCompleta && diasEquipeTotais > 0 ? metaM1VendasRegional * diasEquipeDecorridos / diasEquipeTotais : null,
      restante: jornadaRegionalCompleta && diasEquipeRestantes > 0 && totais.vendas < metaM1VendasRegional
        ? (metaM1VendasRegional - totais.vendas) / diasEquipeRestantes : null,
      diasRestantes: jornadaRegionalCompleta ? diasEquipeRestantes : 0,
    } : null;
    const cancelamentos = contexto.cache.metasRenovCancel?.cancelamentos_atual == null
      ? null : Number(contexto.cache.metasRenovCancel.cancelamentos_atual);
    const metasCancelamento = contexto.cache.metasRenovCancel || {};

    const variacao = (atual, base) => {
      if (base == null) return '—';
      const diferenca = Number(atual || 0) - Number(base || 0);
      const pct = Number(base) > 0 ? `${Math.round(diferenca / Number(base) * 100)}%` : diferenca > 0 ? 'novo' : '0%';
      return `${diferenca > 0 ? '+' : ''}${diferenca} · ${pct}`;
    };
    const fInt = valor => Number(valor || 0).toLocaleString('pt-BR');
    const fMoney = valor => `R$ ${Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const fMeta = valor => Number(valor) > 0 ? fInt(valor) : '—';
    const progressoMeta = (realizado, metas, tipo = 'interno') => {
      const etapas = tipo === 'externo'
        ? [{ nome: 'Meta', valor: Number(metas?.m1 || 0) }]
        : [
          { nome: 'M3', valor: Number(metas?.m3 || 0) },
          { nome: 'M2', valor: Number(metas?.m2 || 0) },
          { nome: 'M1', valor: Number(metas?.m1 || 0) },
        ];
      const configuradas = etapas.filter(etapa => etapa.valor > 0);
      if (!configuradas.length) return 'Meta não cadastrada';
      const atual = Number(realizado || 0);
      const alvo = configuradas.find(etapa => atual < etapa.valor) || configuradas[configuradas.length - 1];
      const percentual = Math.round(atual / alvo.valor * 100);
      if (atual >= alvo.valor) return `${alvo.nome} atingida · ${fInt(atual)}/${fInt(alvo.valor)} (${percentual}%)`;
      return `${alvo.nome} · ${fInt(atual)}/${fInt(alvo.valor)} (${percentual}%) · faltam ${fInt(alvo.valor - atual)}`;
    };
    const progressoMetaRegional = (realizado, etapas) => {
      const configuradas = etapas.filter(etapa => Number(etapa.valor) > 0).map(etapa => ({ ...etapa, valor: Number(etapa.valor) }));
      if (!configuradas.length) return 'Meta não cadastrada';
      const atual = Number(realizado || 0);
      const alvo = configuradas.find(etapa => atual < etapa.valor) || configuradas[configuradas.length - 1];
      const percentual = Math.round(atual / alvo.valor * 100);
      if (atual >= alvo.valor) return `${alvo.nome} atingida · ${fInt(atual)}/${fInt(alvo.valor)} (${percentual}%)`;
      return `${alvo.nome}: ${fInt(atual)}/${fInt(alvo.valor)} (${percentual}%) · faltam ${fInt(alvo.valor - atual)}`;
    };
    const progressoComMetaPrincipal = (realizado, etapas) => {
      const etapasNumericas = etapas.map(etapa => ({ ...etapa, valor: Number(etapa.valor || 0) }));
      const metaM1 = etapasNumericas.find(etapa => etapa.nome === 'M1')?.valor || 0;
      const atual = Number(realizado || 0);
      const distanciaM1 = metaM1 > 0
        ? atual >= metaM1 ? 'M1 atingida' : `M1: faltam ${fInt(metaM1 - atual)}`
        : 'M1 não cadastrada';
      return `${progressoMetaRegional(atual, etapasNumericas)} · ${distanciaM1}`;
    };
    const leituraCancelamentos = () => {
      if (cancelamentos == null) return 'Sem lançamento no período';
      const limites = [
        { nome: 'M3', valor: Number(metasCancelamento.cancelamentos_m3 || 0) },
        { nome: 'M2', valor: Number(metasCancelamento.cancelamentos_m2 || 0) },
        { nome: 'M1', valor: Number(metasCancelamento.cancelamentos_m1 || 0) },
      ].filter(item => item.valor > 0);
      if (!limites.length) return 'Limites de cancelamento não cadastrados';
      const dentro = limites.filter(item => cancelamentos <= item.valor);
      if (!dentro.length) return `Acima do limite M3 em ${fInt(cancelamentos - limites[0].valor)}`;
      const melhorLimite = dentro[dentro.length - 1];
      const excedidos = limites.filter(item => cancelamentos > item.valor)
        .map(item => `${fInt(cancelamentos - item.valor)} acima de ${item.nome}`);
      return [`Dentro do limite ${melhorLimite.nome}`, ...excedidos].join(' · ');
    };
    const mediaTicket = totais.vendas > 0 ? totais.valor / totais.vendas : 0;
    const vendasAnteriorTotal = totaisMetaRegionalAnterior?.vendas ?? null;
    const valorAnteriorTotal = totaisMetaRegionalAnterior?.valor ?? null;
    const renovAnteriorTotal = comparativoFechado ? totaisMetaRegionalAnterior?.renovacoes ?? null : null;
    const totalOpaAnterior = comparativoFechado
      ? opaAnteriorParticipantes.reduce((total, item) => total + Number(item.encerrados || 0) + Number(item.transferidos || 0), 0) : null;
    const nomeMes = periodo.mesNome.charAt(0).toLocaleUpperCase('pt-BR') + periodo.mesNome.slice(1);
    const nomeMesAnterior = anterior?.mes?.mesNome || new Date(anoAnterior, mesAnterior - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
    const filial = window.FILIAL_ATUAL?.nome || 'Regional selecionada';
    const statusPeriodo = fechado ? 'MÊS FECHADO' : mesVigente ? 'PRÉVIA · MÊS EM ANDAMENTO' : 'AGUARDANDO CONSOLIDAÇÃO';

    const deltas = modoComparacao ? vendedores.map(item => ({
      ...item, deltaVendas: item.vendas - Number(item.anterior?.vendas || 0),
      deltaPct: Number(item.anterior?.vendas || 0) > 0 ? (item.vendas - Number(item.anterior.vendas)) / Number(item.anterior.vendas) : null,
    })) : [];
    const quedas = deltas.filter(item => item.anterior && Number(item.anterior.vendas) >= 5 && item.deltaPct <= -.15)
      .sort((a, b) => a.deltaPct - b.deltaPct).slice(0, 4);
    const altas = deltas.filter(item => item.anterior && Number(item.anterior.vendas) >= 5 && item.deltaVendas > 0)
      .sort((a, b) => b.deltaVendas - a.deltaVendas || b.deltaPct - a.deltaPct).slice(0, 4);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    if (typeof doc.autoTable !== 'function') throw new Error('A tabela do PDF não carregou. Tente novamente.');
    const azul = [15, 67, 105], ciano = [18, 174, 210], tinta = [30, 47, 65], muted = [100, 117, 134], linha = [216, 227, 235], fundo = [243, 248, 251], verde = [34, 133, 101], vermelho = [182, 69, 77];
    const desenharCabecalho = (titulo, subtitulo) => {
      doc.setFillColor(...ciano); doc.rect(0, 0, 297, 3, 'F');
      doc.setFillColor(...azul); doc.rect(0, 3, 297, 25, 'F');
      const logo = document.querySelector('.header-logo .logo-dark')?.src;
      if (logo) { try { doc.addImage(logo, 'PNG', 13, 5, 27, 19); } catch (error) { console.warn('[relatorio gerencial] logo indisponível:', error); } }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(220, 238, 248);
      doc.text(`RELATÓRIO GERENCIAL REGIONAL · ${String(filial).toLocaleUpperCase('pt-BR')}`, 47, 11);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(255, 255, 255); doc.text(titulo, 47, 21);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...muted); doc.text(subtitulo, 14, 36);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...(fechado ? verde : [163, 112, 34])); doc.text(statusPeriodo, 283, 36, { align: 'right' });
      doc.setDrawColor(...linha); doc.line(14, 40, 283, 40);
    };
    const fmtMetricDelta = (atual, anteriorValor, dinheiro = false) => {
      if (!modoComparacao || anteriorValor == null) return 'Comparativo indisponível';
      if (!dinheiro) return variacao(atual, anteriorValor);
      const diferenca = Number(atual || 0) - Number(anteriorValor || 0);
      const percentual = Number(anteriorValor) > 0 ? Math.round(diferenca / Number(anteriorValor) * 100) : diferenca > 0 ? 'novo' : '0%';
      const valorComSinal = diferenca > 0 ? `+${fMoney(diferenca)}` : diferenca < 0 ? `-R$ ${Math.abs(diferenca).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : fMoney(0);
      return `${valorComSinal} · ${percentual}${typeof percentual === 'number' ? '%' : ''}`;
    };

    desenharCabecalho('Resumo gerencial da regional', `${nomeMes} de ${periodo.ano} · ${resumoComparacao}`);
    const ticketAnterior = vendasAnteriorTotal > 0 ? valorAnteriorTotal / vendasAnteriorTotal : null;
    const variacaoTicket = ticketAnterior > 0
      ? `${mediaTicket >= ticketAnterior ? '+' : ''}${Math.round((mediaTicket - ticketAnterior) / ticketAnterior * 100)}%` : '';
    const kpis = [
      ['VENDAS PARA A META DA FILIAL', fInt(totais.vendas), fmtMetricDelta(totais.vendas, vendasAnteriorTotal)],
      ['VALOR VENDIDO', fMoney(totais.valor), fmtMetricDelta(totais.valor, valorAnteriorTotal, true)],
      ['TICKET MÉDIO', fMoney(mediaTicket), modoComparacao && ticketAnterior != null ? `Anterior ${fMoney(ticketAnterior)}${variacaoTicket ? ` · ${variacaoTicket}` : ''}` : 'Média da equipe'],
      ['RENOVAÇÕES', fInt(totais.renovacoes), renovAnteriorTotal == null ? 'Comparativo após fechamento' : fmtMetricDelta(totais.renovacoes, renovAnteriorTotal)],
      ['ATENDIMENTOS OPA', fInt(totalOpa), `${idsOpaComLancamento.size}/${vendedoresOpaEsperados.length} participantes com lançamento${vendedoresOpaSemLancamento ? ` · ${vendedoresOpaSemLancamento} sem registro` : ''}${notaOpaMedia == null ? ' · nota sem lançamento' : ` · nota média ${notaOpaMedia.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}`],
    ];
    const kpiY = 45, kpiGap = 4, kpiW = (269 - kpiGap * 4) / 5, kpiH = 27;
    kpis.forEach(([label, valor, nota], index) => {
      const x = 14 + index * (kpiW + kpiGap);
      doc.setFillColor(...fundo); doc.setDrawColor(...linha); doc.roundedRect(x, kpiY, kpiW, kpiH, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(...muted); doc.text(label, x + 4, kpiY + 6);
      doc.setFontSize(11); doc.setTextColor(...azul); doc.text(valor, x + 4, kpiY + 15);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(5.7); doc.setTextColor(...muted);
      doc.text(doc.splitTextToSize(nota, kpiW - 8).slice(0, 2), x + 4, kpiY + 21);
    });

    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...azul); doc.text('Metas da regional', 14, 81);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2); doc.setTextColor(...muted);
    doc.text('Vendas e renovações avançam de M3 para M2 e M1. Em cancelamentos, ficar abaixo do limite é melhor.', 14, 84);
    const metasVendasRegional = metaGlobalVendas;
    const metasRenovacaoRegional = metaGlobalRenov;
    doc.autoTable({ startY: 87, theme: 'grid',
      head: [['Indicador regional', 'Realizado', 'M3', 'M2', 'M1 · meta principal', 'Progresso e limite']],
      body: [
        ['Vendas novas', `${fInt(totais.vendas)} vendas`, fMeta(metasVendasRegional.mensal_m3), fMeta(metasVendasRegional.mensal_m2), fMeta(metasVendasRegional.mensal_m1), progressoComMetaPrincipal(totais.vendas, [
          { nome: 'M3', valor: metasVendasRegional.mensal_m3 }, { nome: 'M2', valor: metasVendasRegional.mensal_m2 }, { nome: 'M1', valor: metasVendasRegional.mensal_m1 },
        ])],
        ['Renovações', `${fInt(totais.renovacoes)} renovações`, fMeta(metasRenovacaoRegional.meta_m3), fMeta(metasRenovacaoRegional.meta_m2), fMeta(metasRenovacaoRegional.meta_m1), progressoComMetaPrincipal(totais.renovacoes, [
          { nome: 'M3', valor: metasRenovacaoRegional.meta_m3 }, { nome: 'M2', valor: metasRenovacaoRegional.meta_m2 }, { nome: 'M1', valor: metasRenovacaoRegional.meta_m1 },
        ])],
        ['Cancelamentos', cancelamentos == null ? 'Sem lançamento' : `${fInt(cancelamentos)} registrados`, fMeta(metasCancelamento.cancelamentos_m3), fMeta(metasCancelamento.cancelamentos_m2), fMeta(metasCancelamento.cancelamentos_m1), leituraCancelamentos()],
      ],
      margin: { left: 14, right: 14 }, styles: { fontSize: 7, cellPadding: 2.2, textColor: tinta, valign: 'middle' },
      headStyles: { fillColor: azul, textColor: [255, 255, 255] }, alternateRowStyles: { fillColor: fundo },
      columnStyles: { 0: { cellWidth: 43 }, 1: { cellWidth: 39 }, 2: { cellWidth: 28 }, 3: { cellWidth: 28 }, 4: { cellWidth: 44 }, 5: { cellWidth: 87 } },
    });
    const vendasIndividuaisExibidas = vendedores.reduce((total, item) => total + Number(item.vendas || 0), 0);
    const valorIndividualExibido = vendedores.reduce((total, item) => total + Number(item.valor || 0), 0);
    const vendasOrigemEquipeExibidas = vendedores.reduce((total, item) => total + Number(item.vendasOrigemForaFilial || 0), 0);
    const diferencaVendasEscopo = vendasIndividuaisExibidas - totais.vendas;
    const diferencaValorEscopo = valorIndividualExibido - totais.valor;
    const origemUmaVenda = vendasOrigemEquipeExibidas === 1;
    const notaOrigem = vendasOrigemEquipeExibidas > 0
      ? `${fInt(vendasOrigemEquipeExibidas)} ${origemUmaVenda ? 'venda originada nesta filial e destinada a outra filial aparece' : 'vendas originadas nesta filial e destinadas a outra filial aparecem'} no resultado individual, mas ${origemUmaVenda ? 'não entra' : 'não entram'} na meta regional.`
      : 'Diferenças podem vir de vendas sem atribuição individual ou de vendas destinadas a outra filial; confira a origem antes de interpretar o total.';
    const direcaoQuantidadeEscopo = diferencaVendasEscopo > 0 ? 'acima' : 'abaixo';
    const direcaoValorEscopo = diferencaValorEscopo > 0 ? 'acima' : 'abaixo';
    const totaisConciliados = diferencaVendasEscopo === 0 && Math.abs(diferencaValorEscopo) < 0.02;
    const textoEscopo = totaisConciliados
      ? `Totais conciliados: regional e soma dos vendedores listados registram ${fInt(totais.vendas)} vendas · ${fMoney(totais.valor)}.`
      : `Conferir diferença: regional ${fInt(totais.vendas)} vendas · ${fMoney(totais.valor)}; soma individual ${fInt(vendasIndividuaisExibidas)} · ${fMoney(valorIndividualExibido)}. Individual ${fInt(Math.abs(diferencaVendasEscopo))} ${Math.abs(diferencaVendasEscopo) === 1 ? 'venda' : 'vendas'} ${direcaoQuantidadeEscopo} e ${fMoney(Math.abs(diferencaValorEscopo))} ${direcaoValorEscopo} do total regional. ${notaOrigem}`;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2); doc.setTextColor(...azul);
    const linhasEscopo = doc.splitTextToSize(textoEscopo, 260);
    const yEscopo = doc.lastAutoTable.finalY + 3;
    const alturaEscopo = Math.max(9, linhasEscopo.length * 3.2 + 4);
    doc.setFillColor(237, 246, 250); doc.setDrawColor(...linha); doc.roundedRect(14, yEscopo, 269, alturaEscopo, 1.5, 1.5, 'FD');
    doc.setFillColor(...ciano); doc.rect(14, yEscopo, 1.4, alturaEscopo, 'F');
    doc.text(linhasEscopo, 18, yEscopo + 4.2);
    let y = yEscopo + alturaEscopo + 5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...azul); doc.text('Pontos de atenção e ações sugeridas', 14, y);
    y += 3;
    const leiturasGerenciais = [];
    if (metaM1VendasRegional > 0 && totais.vendas < metaM1VendasRegional) {
      const faltamM1 = metaM1VendasRegional - totais.vendas;
      const leituraRitmo = ritmoRegional?.disponivel
        ? `${fInt(totais.vendas)} vendas até ${corteAtualLabel}; esperado ~${fInt(Math.round(ritmoRegional.esperado))} neste ponto (${totais.vendas - ritmoRegional.esperado >= 0 ? '+' : ''}${fInt(Math.round(totais.vendas - ritmoRegional.esperado))} vs ritmo). Faltam ${fInt(faltamM1)} para M1${ritmoRegional.restante != null ? ` · ${formatoUmaCasa(ritmoRegional.restante)} por dia escalado restante` : ''}.`
        : `${fInt(totais.vendas)} de ${fInt(metaM1VendasRegional)}; faltam ${fInt(faltamM1)} para M1. Ritmo por jornada indisponível.`;
      const focoRitmo = ritmoRegional?.disponivel
        ? ritmoRegional.restante == null
          ? 'Não há dias escalados restantes no calendário; revisar a escala e planejar a recuperação da diferença.'
          : ritmoRegional.esperado - totais.vendas >= 1
            ? `Priorizar o acompanhamento da equipe: ${formatoUmaCasa(ritmoRegional.restante)} vendas por dia escalado para buscar M1.`
            : 'Manter o ritmo atual e revisar o resultado na próxima atualização.'
        : escalaGerencial.error
          ? 'Não há escala definitiva consultável; salve e vincule a escala para calcular o ritmo por jornada.'
          : equipeSemJornada.length
            ? `Vincule os colaboradores à escala definitiva; faltam: ${equipeSemJornada.slice(0, 3).map(item => item.nome).join(', ')}.`
            : 'A escala definitiva não tem dias de trabalho T/V suficientes para estimar o ritmo; revise as marcações.';
      leiturasGerenciais.push(['Ritmo da meta M1 regional', leituraRitmo, focoRitmo]);
    } else if (metaM1VendasRegional > 0 && totais.vendas >= metaM1VendasRegional) {
      leiturasGerenciais.push(['Meta M1 regional', `${fInt(totais.vendas)} vendas para meta de ${fInt(metaM1VendasRegional)}; M1 atingida.`, fechado ? 'Registrar o resultado consolidado.' : 'Validar o fechamento e preservar a qualidade dos registros.']);
    } else {
      leiturasGerenciais.push(['Meta M1 regional', 'Meta principal não cadastrada para este período.', 'Cadastrar a meta M1 para habilitar o cálculo de ritmo e distância.']);
    }
    const metaM1RenovRegional = Number(metasRenovacaoRegional.meta_m1 || 0);
    if (metaM1RenovRegional > 0 && totais.renovacoes < metaM1RenovRegional) {
      leiturasGerenciais.push(['Meta regional de renovações', `${progressoMetaRegional(totais.renovacoes, [
        { nome: 'M3', valor: metasRenovacaoRegional.meta_m3 }, { nome: 'M2', valor: metasRenovacaoRegional.meta_m2 }, { nome: 'M1', valor: metasRenovacaoRegional.meta_m1 },
      ])}; faltam ${fInt(metaM1RenovRegional - totais.renovacoes)} para M1.`, fechado
        ? 'Identificar quais segmentos da carteira reduziram as renovações e planejar o próximo ciclo.'
        : 'Revisar a carteira elegível e acompanhar as renovações lançadas até o fechamento.']);
    }
    if (cancelamentos != null) {
      const leitura = leituraCancelamentos();
      const limiteM1 = Number(metasCancelamento.cancelamentos_m1 || 0);
      if (limiteM1 > 0 && cancelamentos > limiteM1) {
        leiturasGerenciais.push(['Limite de cancelamentos', `${fInt(cancelamentos)} registrados; ${fInt(cancelamentos - limiteM1)} acima do limite M1.`, fechado
          ? 'Verificar os motivos recorrentes e definir ações preventivas.'
          : 'Conferir lançamentos e investigar os principais motivos antes do fechamento.']);
      } else if (!(Number(metasCancelamento.cancelamentos_m1) > 0)) {
        leiturasGerenciais.push(['Limite de cancelamentos', leitura, 'Cadastrar o limite M1 para identificar desvios com clareza.']);
      }
    }
    if (diferencaVendasEscopo !== 0 || Math.abs(diferencaValorEscopo) >= 0.02) {
      leiturasGerenciais.push(['Conciliação regional e individual', `Diferença de ${fInt(Math.abs(diferencaVendasEscopo))} vendas e ${fMoney(Math.abs(diferencaValorEscopo))}; a tabela acima mostra se a soma individual está acima ou abaixo.`, 'Conferir vendas recebidas, origem/destino da filial e registros sem vendedor antes de avaliar o desempenho.']);
    }
    const vendedoresAbaixoRitmoM1 = mesVigente && !fechado
      ? vendedores.filter(item => item.jornada && Number(item.metasVendas.m1) > 0 && item.jornada.diasTotais > 0
        && Number(item.vendas) < Number(item.metasVendas.m1) * item.jornada.diasDecorridos / item.jornada.diasTotais - 1)
        .map(item => ({ ...item, esperado: Number(item.metasVendas.m1) * item.jornada.diasDecorridos / item.jornada.diasTotais,
          falta: Math.max(0, Number(item.metasVendas.m1) - Number(item.vendas)),
          porDia: item.jornada.diasRestantes > 0 ? Math.max(0, Number(item.metasVendas.m1) - Number(item.vendas)) / item.jornada.diasRestantes : null }))
        .sort((a, b) => (a.vendas - a.esperado) - (b.vendas - b.esperado)).slice(0, 3)
      : [];
    const semMetaIndividual = vendedores.filter(item => !(Number(item.metasVendas.m1) > 0));
    if (vendedoresAbaixoRitmoM1.length || quedas.length || altas.length || semMetaIndividual.length) {
      const evidenciasIndividuais = [
        vendedoresAbaixoRitmoM1.length
          ? `Abaixo do ritmo M1: ${vendedoresAbaixoRitmoM1.map(item => `${item.nome} ${fInt(item.vendas)} vs ~${fInt(Math.round(item.esperado))}; faltam ${fInt(item.falta)}${item.porDia != null ? ` · ${formatoUmaCasa(item.porDia)}/dia escalado` : ''}`).join(' · ')}` : '',
        quedas.length
          ? `Queda vs período anterior: ${quedas.slice(0, 2).map(item => `${item.nome} ${item.vendas} vs ${item.anterior.vendas} (${variacao(item.vendas, item.anterior.vendas)})`).join(' · ')}` : '',
        altas.length
          ? `Alta vs período anterior: ${altas.slice(0, 2).map(item => `${item.nome} ${item.vendas} vs ${item.anterior.vendas} (${variacao(item.vendas, item.anterior.vendas)})`).join(' · ')}` : '',
        semMetaIndividual.length
          ? `Sem meta M1: ${semMetaIndividual.slice(0, 3).map(item => item.nome).join(', ')}${semMetaIndividual.length > 3 ? ' e outros' : ''}` : '',
      ].filter(Boolean).join(' · ');
      const acaoIndividual = semMetaIndividual.length
        ? 'Cadastrar as metas ausentes; validar contexto dos desvios e reconhecer resultados em alta.'
        : vendedoresAbaixoRitmoM1.length || quedas.length
          ? 'Validar contexto, escala e carteira das pessoas sinalizadas; identificar práticas replicáveis nas altas.'
          : 'Reconhecer os resultados em alta e identificar práticas que possam ser replicadas.';
      leiturasGerenciais.push(['Acompanhamento individual', evidenciasIndividuais, acaoIndividual]);
    }
    if (!leiturasGerenciais.length) {
      leiturasGerenciais.push(['Sem desvios relevantes identificados', 'Não há alerta de ritmo, conciliação, cancelamentos acima do limite ou queda relevante pelos critérios do relatório.', 'Manter o acompanhamento e revisar novamente na próxima atualização.']);
    }
    doc.autoTable({ startY: y, theme: 'grid', head: [['Ponto de atenção', 'Evidência nos dados', 'Próxima ação sugerida']],
      body: leiturasGerenciais,
      margin: { left: 14, right: 14 }, styles: { fontSize: 6.5, cellPadding: 2.2, textColor: tinta, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: [37, 54, 71], textColor: [255, 255, 255] },
      columnStyles: { 0: { cellWidth: 43 }, 1: { cellWidth: 112 }, 2: { cellWidth: 114 } },
    });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(...muted);
    const rodapeComparacao = comparaMesmoTrecho
      ? `Vendas até ${corteAtualLabel} comparam-se a ${nomeMesAnterior} até ${corteAnteriorLabel}. Renovações e Opa só são comparados após o fechamento.`
      : comparativoFechado ? `${nomeMes} compara com ${nomeMesAnterior}, ambos fechados.`
      : 'Sem comparação fechada disponível para o período selecionado. As metas registradas permanecem separadas do realizado.';
    doc.text(rodapeComparacao, 14, 201);

    const mesesEvolucao = [
      { contexto: anterior2ComRoster, vendedores: vendedoresAnteriores2, fechado: anterior2Fechado, limiteDia: diaCorteComparacao2 },
      { contexto: anteriorComRoster, vendedores: vendedoresAnteriores, fechado: anteriorFechado, limiteDia: diaCorteComparacao },
      { contexto: contextoComRoster, vendedores: vendedoresAtuais, fechado, limiteDia: diaCorteAtual },
    ].filter(item => item.contexto).map(item => ({
      ...item,
      rotulo: `${String(item.contexto.mes?.mesNome || '').slice(0, 3).toLocaleUpperCase('pt-BR')}/${String(item.contexto.mes?.ano || '').slice(-2)}${item.fechado ? '' : '*'}`,
      porId: new Map(item.vendedores.map(vendedor => [String(vendedor.id), vendedor])),
    }));
    // O gráfico compara o mês selecionado com o imediatamente anterior.
    // A série curta evita sugerir uma tendência contínua com poucos pontos.
    const mesesComparacao = mesesEvolucao.slice(-2);
    const valoresEvolucao = vendedor => mesesComparacao.map(mes => {
      const historico = mes.porId.get(String(vendedor.id));
      if (!historico) return null;
      if (mes === mesesComparacao[mesesComparacao.length - 1]) return Number(historico.vendas || 0);
      return historico.temBase ? Number(historico.vendas || 0) : null;
    });
    const selecionarVendedoresEvolucao = tipo => {
      const grupo = vendedores.filter(item => item.tipo === tipo);
      const porRank = (a, b) => Number(b.vendas || 0) - Number(a.vendas || 0)
        || Number(b.valor || 0) - Number(a.valor || 0)
        || String(a.nome).localeCompare(String(b.nome), 'pt-BR');
      if (grupo.length <= 6) return [...grupo].sort(porRank);
      const comVariacao = grupo.map(item => {
        const valores = valoresEvolucao(item);
        const anteriores = valores.slice(0, -1).filter(valor => valor != null);
        const base = anteriores[anteriores.length - 1];
        const atual = valores[valores.length - 1] || 0;
        return { item, variacao: base == null ? 0 : atual - base };
      });
      const selecionados = new Map();
      comVariacao.filter(item => item.variacao > 0).sort((a, b) => b.variacao - a.variacao).slice(0, 3)
        .forEach(item => selecionados.set(item.item.id, item.item));
      comVariacao.filter(item => item.variacao < 0).sort((a, b) => a.variacao - b.variacao).slice(0, 3)
        .forEach(item => selecionados.set(item.item.id, item.item));
      comVariacao.sort((a, b) => Math.abs(b.variacao) - Math.abs(a.variacao) || porRank(a.item, b.item))
        .forEach(item => { if (selecionados.size < 6) selecionados.set(item.item.id, item.item); });
      return [...selecionados.values()].sort(porRank);
    };
    const desenharPainelEvolucao = (tipo, x, yPainel, largura, altura) => {
      doc.setFillColor(246, 249, 252); doc.setDrawColor(...linha); doc.roundedRect(x, yPainel, largura, altura, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...azul);
      doc.text(tipo === 'interno' ? 'Vendedores internos' : 'Vendedores externos', x + 4, yPainel + 6);
      if (!mesesEvolucao.length) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(...muted);
        doc.text('Sem histórico disponível para comparar.', x + 4, yPainel + 17);
        return;
      }
      const vendedoresDoGrafico = selecionarVendedoresEvolucao(tipo);
      if (!vendedoresDoGrafico.length) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(...muted);
        doc.text('Nenhum participante neste grupo.', x + 4, yPainel + 17);
        return;
      }
      const coresLinhas = [[20, 154, 194], [207, 146, 42], [44, 139, 95], [185, 70, 78], [112, 91, 168], [52, 112, 157]];
      const series = vendedoresDoGrafico.map((vendedor, index) => ({ vendedor, valores: valoresEvolucao(vendedor), cor: coresLinhas[index % coresLinhas.length] }));
      const valoresDoGrupo = series.flatMap(item => item.valores).filter(valor => valor != null);
      const maximoBruto = Math.max(1, ...valoresDoGrupo);
      const intervalo = maximoBruto <= 10 ? 2 : maximoBruto <= 30 ? 5 : 10;
      const maximo = Math.ceil(maximoBruto / intervalo) * intervalo;
      const xPlot = x + 21, larguraPlot = largura - 42;
      const yTopo = yPainel + 21, yBase = yPainel + altura - 53;
      const alturaPlot = yBase - yTopo;
      const ticks = [...new Set([0, Math.round(maximo / 2), maximo])].sort((a, b) => a - b);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(5.5); doc.setTextColor(...muted);
      ticks.forEach(tick => {
        const yTick = yBase - (tick / maximo) * alturaPlot;
        doc.setDrawColor(228, 235, 241); doc.setLineWidth(tick === 0 ? .35 : .18);
        doc.line(xPlot, yTick, xPlot + larguraPlot, yTick);
        if (tick === 0 || tick === maximo) doc.text(fInt(tick), xPlot - 3, yTick + 1.7, { align: 'right' });
      });
      const pontosX = mesesComparacao.length === 1
        ? [xPlot + larguraPlot / 2]
        : [xPlot + 7, xPlot + larguraPlot - 7];
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(...muted);
      mesesComparacao.forEach((mes, index) => doc.text(mes.rotulo, pontosX[index], yBase + 5, { align: 'center' }));
      const serieComPontos = series.map(item => ({ ...item, delta: item.valores[0] == null || item.valores[1] == null ? null : item.valores[1] - item.valores[0] }));
      const rotulosPonto = lado => {
        const itens = serieComPontos.map((item, index) => ({ index, valor: item.valores[lado], y: item.valores[lado] == null ? null : yBase - (Number(item.valores[lado]) / maximo) * alturaPlot }))
          .filter(item => item.y != null).sort((a, b) => a.y - b.y);
        const espacamento = 3.2, topo = yTopo + 1, base = yBase - 1;
        itens.forEach((item, index) => { item.labelY = Math.max(item.y, index ? itens[index - 1].labelY + espacamento : topo); });
        if (itens.length && itens[itens.length - 1].labelY > base) {
          itens[itens.length - 1].labelY = base;
          for (let index = itens.length - 2; index >= 0; index--) {
            itens[index].labelY = Math.min(itens[index].labelY, itens[index + 1].labelY - espacamento);
          }
        }
        return new Map(itens.map(item => [item.index, item]));
      };
      const rotulosInicio = rotulosPonto(0), rotulosFim = rotulosPonto(1);
      serieComPontos.forEach((item, serieIndex) => {
        const coordenadas = item.valores.map((valor, index) => valor == null ? null : ({
          x: pontosX[index], y: yBase - (Number(valor) / maximo) * alturaPlot,
        }));
        doc.setDrawColor(...item.cor); doc.setFillColor(...item.cor); doc.setLineWidth(1.2);
        for (let index = 1; index < coordenadas.length; index++) {
          if (coordenadas[index - 1] && coordenadas[index]) {
            doc.line(coordenadas[index - 1].x, coordenadas[index - 1].y, coordenadas[index].x, coordenadas[index].y);
          }
        }
        coordenadas.forEach((ponto, index) => {
          if (!ponto) return;
          doc.setFillColor(255, 255, 255); doc.setDrawColor(...item.cor); doc.setLineWidth(.7); doc.circle(ponto.x, ponto.y, 1.35, 'FD');
          doc.setFillColor(...item.cor); doc.circle(ponto.x, ponto.y, .55, 'F');
          const posicao = (index === 0 ? rotulosInicio : rotulosFim).get(serieIndex);
          if (posicao) {
            doc.setFont('helvetica', 'bold'); doc.setFontSize(5.4); doc.setTextColor(...item.cor);
            doc.text(fInt(posicao.valor), index === 0 ? ponto.x - 2.2 : ponto.x + 2.2, posicao.labelY + 1.5, { align: index === 0 ? 'right' : 'left' });
          }
        });
      });
      const yLegenda = yPainel + altura - 39;
      series.forEach((item, index) => {
        const yItem = yLegenda + index * 5.2;
        doc.setDrawColor(...item.cor); doc.setLineWidth(1); doc.line(x + 5, yItem - 1.2, x + 10, yItem - 1.2);
        doc.setFillColor(...item.cor); doc.circle(x + 7.5, yItem - 1.2, .65, 'F');
        const valoresLabel = item.valores.map(valor => valor == null ? '—' : fInt(valor));
        const variacaoAtual = serieComPontos[index].delta;
        const delta = item.valores.length < 2 || valoresLabel[0] === '—' || valoresLabel[1] === '—'
          ? 'sem base' : variacaoAtual === 0 ? 'estável' : `${variacaoAtual > 0 ? '+' : ''}${fInt(variacaoAtual)}`;
        const textoLegenda = `${item.vendedor.nome} · ${valoresLabel.join(' para ')} · ${delta}`;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(5.7); doc.setTextColor(...tinta);
        doc.text(doc.splitTextToSize(textoLegenda, largura - 18).slice(0, 1), x + 13, yItem);
      });
    };

    doc.addPage();
    desenharCabecalho('Comparação de vendas por vendedor', `${nomeMes} de ${periodo.ano} · ${resumoComparacao}`);
    const larguraPainelEvolucao = (269 - 5) / 2;
    const alturaPainelEvolucao = 137;
    desenharPainelEvolucao('interno', 14, 47, larguraPainelEvolucao, alturaPainelEvolucao);
    desenharPainelEvolucao('externo', 14 + larguraPainelEvolucao + 5, 47, larguraPainelEvolucao, alturaPainelEvolucao);
    const notaGrafico = [
      mesesComparacao.length < 2
        ? 'Há apenas um mês disponível; a evolução será comparável quando houver histórico anterior.'
        : `Os pontos mostram os valores de cada mês e a legenda resume a variação. Cada grupo tem escala própria. ${comparaMesmoTrecho ? 'Na prévia, os meses usam o mesmo dia de corte. ' : ''}* mês não consolidado; — sem histórico individual.`,
      vendedores.some(item => item.tipo === 'interno' && selecionarVendedoresEvolucao('interno').length < vendedores.filter(v => v.tipo === 'interno').length)
        || vendedores.some(item => item.tipo === 'externo' && selecionarVendedoresEvolucao('externo').length < vendedores.filter(v => v.tipo === 'externo').length)
        ? 'O gráfico destaca até 6 maiores variações por grupo; a equipe completa aparece nas tabelas abaixo.' : '',
    ].filter(Boolean).join(' ');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(5.8); doc.setTextColor(...muted);
    doc.text(doc.splitTextToSize(notaGrafico, 269), 14, 188);
    if (ritmoRegional) {
      doc.setFontSize(5.5);
      doc.text(ritmoRegional.disponivel
        ? 'Ritmo estimado proporcionalmente aos dias T/V da escala definitiva; a escala prevê jornada, mas não confirma presença.'
        : 'Ritmo M1 não calculado: é preciso salvar a escala definitiva e vincular todo o quadro participante do ranking.', 14, 194);
    }

    doc.addPage();
    desenharCabecalho('Resultados por vendedor', `${nomeMes} de ${periodo.ano} · ${resumoComparacao}`);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2); doc.setTextColor(...muted);
    doc.text(`${fechado ? 'Classificação final' : 'Classificação provisória até o corte'} dentro de cada grupo, ordenada por vendas e, em caso de empate, por valor vendido.`, 14, 43);
    const dadosTabela = lista => [...lista]
      .sort((a, b) => Number(b.vendas || 0) - Number(a.vendas || 0)
        || Number(b.valor || 0) - Number(a.valor || 0)
        || String(a.nome).localeCompare(String(b.nome), 'pt-BR'))
      .map((item, index) => {
      const etapasVenda = item.tipo === 'externo'
        ? [{ nome: 'Meta', valor: Number(item.metasVendas.m1 || 0) }]
        : [
          { nome: 'M3', valor: Number(item.metasVendas.m3 || 0) },
          { nome: 'M2', valor: Number(item.metasVendas.m2 || 0) },
          { nome: 'M1', valor: Number(item.metasVendas.m1 || 0) },
        ];
      const etapasConfiguradas = etapasVenda.filter(etapa => etapa.valor > 0);
      const etapaAtual = etapasConfiguradas.find(etapa => item.vendas < etapa.valor) || etapasConfiguradas[etapasConfiguradas.length - 1];
      const m1Individual = Number(item.metasVendas.m1 || 0);
      const ritmoM1 = !fechado && m1Individual > item.vendas && item.jornada?.diasRestantes > 0
        ? `${formatoUmaCasa((m1Individual - item.vendas) / item.jornada.diasRestantes)}/dia escalado` : '';
      const metaV = !etapaAtual
        ? 'Meta não cadastrada'
        : `${etapaAtual.nome} ${fInt(item.vendas)}/${fInt(etapaAtual.valor)} · ${m1Individual > 0 ? `M1 ${fInt(item.vendas)}/${fInt(m1Individual)}${ritmoM1 ? ` · ${ritmoM1}` : ''}` : 'M1 não cadastrada'}`;
      const metaR = item.tipo !== 'interno' ? '—' : progressoMeta(item.renovacoes, item.metasRenov);
      const deltaVenda = modoComparacao && item.anterior ? variacao(item.vendas, item.anterior.vendas) : '—';
      const deltaValor = modoComparacao && item.anterior
        ? fmtMetricDelta(item.valor, item.anterior.valor, true) : '—';
      const deltaRenov = comparativoFechado && item.anterior
        ? `${fInt(item.renovacoes)} · ${variacao(item.renovacoes, item.anterior.renovacoes || 0)}` : fInt(item.renovacoes);
      return [`${index + 1}º`, item.nome, fInt(item.vendas), modoComparacao && item.anterior ? fInt(item.anterior.vendas) : '—', deltaVenda, fMoney(item.valor), deltaValor, metaV, deltaRenov, metaR, fMoney(item.ticket)];
    });
    const addTabelaVendedores = (titulo, lista) => {
      if (!lista.length) return;
      if (y > 150) { doc.addPage(); desenharCabecalho(titulo, `${nomeMes} de ${periodo.ano} · continuação do relatório regional`); y = 47; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...azul); doc.text(titulo, 14, y);
      doc.autoTable({ startY: y + 3, theme: 'striped', head: [['Pos.', 'Vendedor', 'Vendas mês', 'Mês anterior', 'Variação', 'Valor vendido', 'Var. valor', 'Etapa · M1 e ritmo', comparativoFechado ? 'Renovações · var.' : 'Renovações', 'Meta de renovação · etapa', 'Ticket médio']],
      body: dadosTabela(lista), margin: { left: 14, right: 14, top: 43, bottom: 14 },
        styles: { fontSize: 6.8, cellPadding: 2.2, textColor: tinta, overflow: 'linebreak', valign: 'middle' },
        headStyles: { fillColor: azul, textColor: [255, 255, 255], fontSize: 6.4 }, alternateRowStyles: { fillColor: fundo },
        columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { cellWidth: 36 }, 2: { cellWidth: 16, halign: 'right' }, 3: { cellWidth: 17, halign: 'right' }, 4: { cellWidth: 20 }, 5: { cellWidth: 22, halign: 'right' }, 6: { cellWidth: 23 }, 7: { cellWidth: 39 }, 8: { cellWidth: 20 }, 9: { cellWidth: 40 }, 10: { cellWidth: 24, halign: 'right' } },
        willDrawPage: data => { if (data.pageNumber > 1) desenharCabecalho(titulo, `${nomeMes} de ${periodo.ano} · continuação do relatório regional`); },
      });
      y = doc.lastAutoTable.finalY + 8;
    };
    y = 48;
    addTabelaVendedores('Vendedores internos', vendedores.filter(item => item.tipo === 'interno'));
    addTabelaVendedores('Vendedores externos', vendedores.filter(item => item.tipo === 'externo'));

    const participantesOpa = vendedores.filter(item => item.participaOpa);
    if (participantesOpa.length) {
      if (y > 150) { doc.addPage(); desenharCabecalho('Atendimento Opa', `${nomeMes} de ${periodo.ano} · apenas colaboradores internos participantes`); y = 48; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...azul); doc.text('Atendimento Opa por colaborador', 14, y);
      const cabecalhoOpa = ['Colaborador interno', 'Iniciados', 'Encerrados', 'Transferidos', 'Total contabilizado'];
      if (comparativoFechado) cabecalhoOpa.push('Total ant.', 'Variação total');
      cabecalhoOpa.push('Nota Opa');
      const largurasOpa = comparativoFechado
        ? { 0: 56, 1: 26, 2: 27, 3: 27, 4: 31, 5: 31, 6: 33, 7: 31 }
        : { 0: 65, 1: 32, 2: 33, 3: 33, 4: 47, 5: 40 };
      doc.autoTable({ startY: y + 3, theme: 'striped', head: [cabecalhoOpa],
        body: participantesOpa.map(item => {
          const linhaOpa = [item.nome, item.opa ? fInt(item.opa.iniciados) : 'Sem lançamento', item.opa ? fInt(item.opa.encerrados) : '—', item.opa ? fInt(item.opa.transferidos) : '—', item.opa ? fInt(item.opa.total) : '—'];
          if (comparativoFechado) linhaOpa.push(item.anterior?.opa ? fInt(item.anterior.opa.total) : '—', item.opa && item.anterior?.opa ? variacao(item.opa.total, item.anterior.opa.total) : '—');
          linhaOpa.push(item.opa?.nota == null ? '—' : Number(item.opa.nota).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
          return linhaOpa;
        }),
        margin: { left: 14, right: 14, top: 43, bottom: 14 }, styles: { fontSize: 7, cellPadding: 2.2, textColor: tinta },
        headStyles: { fillColor: azul, textColor: [255, 255, 255] }, alternateRowStyles: { fillColor: fundo },
        columnStyles: Object.fromEntries(Object.entries(largurasOpa).map(([coluna, largura]) => [coluna, Number(coluna) === 0 ? { cellWidth: largura } : { cellWidth: largura, halign: 'right' }])),
        willDrawPage: data => { if (data.pageNumber > 1) desenharCabecalho('Atendimento Opa', `${nomeMes} de ${periodo.ano} · continuação dos resultados mensais`); },
      });
      y = doc.lastAutoTable.finalY + 5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2); doc.setTextColor(...muted);
      doc.text('Total contabilizado = encerrados + transferidos. Iniciados são exibidos separadamente; nota Opa é a média informada para cada colaborador.', 14, Math.min(y, 199));
    }

    const totalPaginas = doc.internal.getNumberOfPages();
    for (let pagina = 1; pagina <= totalPaginas; pagina++) {
      doc.setPage(pagina); doc.setDrawColor(...linha); doc.line(14, 203, 283, 203);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(...muted);
      doc.text(`UNI INTERNET · ${statusPeriodo} · ${filial} · ${nomeMes} ${periodo.ano}`, 14, 207);
      doc.text(`${pagina} / ${totalPaginas}`, 283, 207, { align: 'right' });
    }
    const seguro = String(filial).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    const prefixo = fechado ? 'Relatorio_Gerencial_Regional' : 'Previa_Gerencial_Regional';
    doc.save(`${prefixo}_${seguro}_${periodo.ano}-${String(periodo.mesNum).padStart(2, '0')}.pdf`);
    showToast(fechado ? 'Relatório gerencial regional gerado.' : 'Prévia gerencial regional gerada; os dados podem mudar até a consolidação.', 'success');
  } catch (error) {
    console.error('[gerarRelatorioGerencialRegionalPDF]', error);
    showToast(error.message || 'Não foi possível gerar o relatório gerencial regional.', 'error');
  } finally {
    botao.disabled = false;
    botao.textContent = original;
  }
}

async function gerarFichaAnalitica(evt, opcoes = {}) {
  const selecionado = opcoes.selecionado || obterPerfilAnaliticoSelecionado();
  if (!selecionado) {
    if (!opcoes.returnBlob) showToast('Selecione um colaborador antes de gerar a ficha.', 'warning');
    return null;
  }
  const btn = opcoes.botao || evt?.currentTarget || document.getElementById('an-gerar-btn');
  const original = btn?.innerHTML;
  if (btn && !opcoes.silent) { btn.disabled = true; btn.textContent = 'Gerando ficha…'; }
  try {
    if (!opcoes.skipRender) await renderizarPerfilAnalitico(undefined, { quiet: Boolean(opcoes.quiet) });
    if (typeof html2canvas === 'undefined') await carregarLibsAdmin(['imagem']);
    if (typeof html2canvas === 'undefined') throw new Error('A biblioteca de imagem não carregou.');
    if (document.fonts?.ready) await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('#an-card img')].map(img => img.decode?.().catch(() => {}) || Promise.resolve()));
    const canvas = await html2canvas(document.getElementById('an-card'), { backgroundColor:null, scale:2, useCORS:true, allowTaint:false, imageTimeout:10000 });
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Não foi possível converter a ficha em PNG.');
    const seguro = String(selecionado.vendedor.nome || 'colaborador').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    const chavePeriodo = chaveMesPeriodo(contextoAnaliticaSelecionado().mes || _cache.mes);
    const nomeArquivo = `Ficha_Desempenho_${seguro}_${chavePeriodo}.png`;
    if (opcoes.returnBlob) return { blob, nomeArquivo };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = nomeArquivo;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    showToast('Ficha analítica gerada.', 'success');
  } catch (error) {
    console.error('[gerarFichaAnalitica]', error);
    if (opcoes.returnBlob) throw error;
    showToast(error.message || 'Não foi possível gerar a ficha.', 'error');
  } finally { if (btn && !opcoes.silent) { btn.disabled = false; btn.innerHTML = original; } }
}

async function exportarAnaliticaEquipe(tipo, evt) {
  const botoes = [document.getElementById('an-bulk-pdf-btn'), document.getElementById('an-bulk-png-btn')].filter(Boolean);
  const botao = evt?.currentTarget || botoes.find(item => item.id === (tipo === 'pdf' ? 'an-bulk-pdf-btn' : 'an-bulk-png-btn'));
  const status = document.getElementById('an-bulk-status');
  const vendedores = [..._analiticaVendedores];
  if (!vendedores.length) {
    showToast('Não há colaboradores participantes para exportar neste período.', 'warning');
    return;
  }

  const seletor = document.getElementById('an-vendedor-select');
  const idSelecionadoAntes = seletor?.value || '';
  const controlesExportacao = [document.getElementById('an-period-select'), document.getElementById('an-busca')].filter(Boolean);
  const controlesDesativadosAntes = controlesExportacao.map(item => item.disabled);
  const grade = document.getElementById('an-roster-grid');
  const gradeInerteAntes = grade?.inert || false;
  const erros = [];
  botoes.forEach(item => { item.disabled = true; });
  controlesExportacao.forEach(item => { item.disabled = true; });
  if (grade) grade.inert = true;
  if (botao) botao.textContent = 'Preparando arquivos…';

  try {
    if (status) status.textContent = 'Carregando os geradores…';
    await carregarLibsAdmin(tipo === 'pdf' ? ['pdf', 'zip'] : ['imagem', 'zip']);
    if (typeof JSZip === 'undefined') throw new Error('Não foi possível carregar o compactador de arquivos.');
    if (tipo === 'pdf' && !window.jspdf?.jsPDF) throw new Error('Não foi possível carregar o gerador de PDF.');
    if (tipo === 'png' && typeof html2canvas === 'undefined') throw new Error('Não foi possível carregar o gerador de imagens.');
    if (document.fonts?.ready) await document.fonts.ready;

    const zip = new JSZip();
    let periodoFechado = false;
    for (let index = 0; index < vendedores.length; index++) {
      const vendedor = vendedores[index];
      const selecionado = obterPerfilAnaliticoPorId(vendedor.id);
      if (!selecionado) { erros.push(vendedor.nome); continue; }
      if (status) status.textContent = `Gerando ${tipo.toUpperCase()} ${index + 1} de ${vendedores.length}: ${vendedor.nome}…`;
      if (botao) botao.textContent = `Gerando ${index + 1}/${vendedores.length}…`;
      try {
        let arquivo;
        if (tipo === 'pdf') {
          arquivo = await gerarRelatorioAnaliticoPDF(null, {
            selecionado, returnBlob: true, silent: true,
          });
          if (!arquivo?.blob || !arquivo?.nomeArquivo) throw new Error('Não foi possível montar o relatório deste colaborador.');
          periodoFechado = arquivo.periodoFechado;
          zip.file(`${String(index + 1).padStart(2, '0')}_${arquivo.nomeArquivo}`, arquivo.blob);
        } else {
          if (!seletor) throw new Error('O seletor de colaboradores não está disponível.');
          seletor.value = String(vendedor.id);
          await renderizarPerfilAnalitico(undefined, { quiet: true });
          arquivo = await gerarFichaAnalitica(null, { selecionado, returnBlob: true, skipRender: true, silent: true });
          if (!arquivo?.blob || !arquivo?.nomeArquivo) throw new Error('A ficha não foi gerada.');
          zip.file(`${String(index + 1).padStart(2, '0')}_${arquivo.nomeArquivo}`, arquivo.blob);
        }
      } catch (error) {
        console.warn(`[exportarAnaliticaEquipe] falha ao gerar ${tipo} para ${vendedor.nome}:`, error);
        erros.push(vendedor.nome);
      }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    const chavePeriodo = chaveMesPeriodo(contextoAnaliticaSelecionado().mes || _cache.mes);
    if (!Object.keys(zip.files).length) throw new Error(`Nenhum arquivo ${tipo.toUpperCase()} pôde ser gerado.`);
    if (status) status.textContent = 'Compactando os arquivos…';
    const arquivoFinal = await zip.generateAsync({ type: 'blob' }, progresso => {
      if (status) status.textContent = `Compactando os arquivos… ${Math.round(progresso.percent)}%`;
    });
    const nomeFinal = tipo === 'pdf'
      ? `${periodoFechado ? 'Relatorios_Analiticos' : 'Previas_Analiticas'}_Equipe_${chavePeriodo}.zip`
      : `Fichas_Analiticas_Equipe_${chavePeriodo}.zip`;
    const gerados = Object.keys(zip.files).length;
    const url = URL.createObjectURL(arquivoFinal);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeFinal;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);

    if (status) status.textContent = erros.length
      ? `${gerados} ${tipo === 'pdf' ? 'PDFs individuais' : 'fichas'} gerados; ${erros.length} falharam: ${erros.join(', ')}.`
      : `${gerados} ${tipo === 'pdf' ? 'PDFs individuais' : 'fichas PNG'} para ${vendedores.length} colaboradores.`;
    showToast(erros.length
      ? `${gerados} perfis foram exportados; ${erros.length} colaborador(es) falharam. Confira o resumo na tela.`
      : `Exportação concluída: ${gerados} perfis da equipe.`, erros.length ? 'warning' : 'success');
  } catch (error) {
    console.error('[exportarAnaliticaEquipe]', error);
    if (status) status.textContent = error.message || 'Não foi possível exportar os arquivos.';
    showToast(error.message || 'Não foi possível exportar os arquivos da equipe.', 'error');
  } finally {
    if (seletor) {
      seletor.value = idSelecionadoAntes;
      if (idSelecionadoAntes) {
        try { await renderizarPerfilAnalitico(undefined, { quiet: true }); }
        catch (error) { console.warn('[exportarAnaliticaEquipe] não foi possível restaurar o perfil aberto:', error); }
      }
    }
    controlesExportacao.forEach((item, index) => { item.disabled = controlesDesativadosAntes[index]; });
    if (grade) grade.inert = gradeInerteAntes;
    botoes.forEach(item => { item.disabled = false; });
    if (botao) botao.textContent = botao.id === 'an-bulk-pdf-btn' ? 'PDFs individuais · ZIP' : 'Fichas PNG · ZIP';
  }
}

// Este script é carregado antes do HTML da área administrativa. Use delegação
// no document para que a troca do colaborador funcione mesmo quando o select
// ainda não existia no momento em que o arquivo foi executado.
document.addEventListener('change', event => {
  if (event.target?.id === 'an-vendedor-select') renderizarPerfilAnalitico();
});
