function escapeHtmlText(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

// Calcula os selos mensais conquistados. O podium mantém um selo de maior
// nível; a classificação completa pode mostrar cada marco já alcançado.
function calcularTiersIndividuais(vendedorId, tipo, metasIndividuais, vendasMesPorId) {
  const vazio = { badgeTier: null, achievedTiers: [] };
  const linha = (metasIndividuais || []).find(m => String(m.vendedor_id) === String(vendedorId));
  const vendasMes = Number(vendasMesPorId[vendedorId] || 0);

  if (tipo === 'externo') {
    const achievedTiers = [];
    if (vendasMes >= META_M2_EXTERNO_VENDAS) achievedTiers.push({ tier: 'm2', label: 'M2' });
    if (vendasMes > META_M2_EXTERNO_VENDAS) achievedTiers.push({ tier: 'm1', label: 'M1' });
    return {
      badgeTier: achievedTiers[achievedTiers.length - 1] || null,
      achievedTiers,
    };
  }
  if (!linha) return vazio;

  if (tipo === 'interno') {
    const tiers = [
      { tier: 'm3', label: 'M3', meta: linha.meta_m3 },
      { tier: 'm2', label: 'M2', meta: linha.meta_m2 },
      { tier: 'm1', label: 'M1', meta: linha.meta_m1 },
    ].map(t => ({ ...t, meta: Number(t.meta) }))
      .filter(t => Number.isFinite(t.meta) && t.meta > 0);
    if (!tiers.length) return vazio;

    const achievedTiers = tiers.filter(t => vendasMes >= t.meta);
    let badgeTier = null;
    [...tiers].sort((a, b) => a.meta - b.meta).forEach(t => {
      if (vendasMes >= t.meta) badgeTier = t;             // meta batida de verdade (100%)
    });

    return { badgeTier, achievedTiers };
  }

  return vazio;
}

const PODIUM_FRAME_ASSETS = {
  1: 'assets/images/ranking/moldura-1-lugar.webp',
  2: 'assets/images/ranking/moldura-2-lugar.webp',
  3: 'assets/images/ranking/moldura-3-lugar.webp',
};
const PODIUM_TIER_ASSETS = {
  m1: 'assets/images/ranking/meta-m1.webp',
  m2: 'assets/images/ranking/meta-m2.webp',
  m3: 'assets/images/ranking/meta-m3.webp',
};
const LIST_TIER_ASSETS = {
  ...PODIUM_TIER_ASSETS,
  naoAtingida: 'assets/images/ranking/meta-nao-atingida.webp',
};
const META_M2_EXTERNO_VENDAS = 14;

// O pódio público mostra posições e identidade, sem expor volume individual.
function renderPodium(containerId, entries, options = {}) {
  const mode = options.mode || 'semanal';
  const metasIndividuais = options.metasIndividuais;
  const vendasMesPorId = options.vendasMesPorId || {};
  // Critério de desempate: quando duas pessoas têm o MESMO número de
  // vendas, quem tem maior valor total de vendas fica na frente.
  const sorted = [...entries].sort((a, b) => (b.vendas - a.vendas) || ((b.valor || 0) - (a.valor || 0))).slice(0, 3);
  const container = document.getElementById(containerId);
  container.innerHTML = sorted.map((e, idx) => {
    const rank = idx + 1;
    const style = RANK_STYLE[rank] || RANK_STYLE[3];
    const pessoa = PESSOAS[e.slug] || PESSOAS[e.id] || {};
    const photo = e.foto_url || pessoa.foto || '';
    const nome = e.nome || pessoa.nome || e.id;
    const nomeSeguro = escapeHtmlText(nome);
    const avatarHTML = photo
      ? `<img class="podium-photo" src="${photo}" alt="${nomeSeguro}">`
      : `<div class="podium-photo podium-photo-fallback" aria-label="${nomeSeguro}">${escapeHtmlText(String(nome || '?').trim().charAt(0).toUpperCase())}</div>`;
    const tiers = metasIndividuais ? calcularTiersIndividuais(e.id, e.tipo, metasIndividuais, vendasMesPorId) : { badgeTier: null };
    const linhaMetas = e.tipo === 'interno'
      ? (metasIndividuais || []).find(m => String(m.vendedor_id) === String(e.id))
      : null;
    const progressoMetaPessoa = mode === 'mensal' && linhaMetas
      ? calcularProgressoEtapasMeta(vendasMesPorId[e.id], [
        { label: 'M3', meta: linhaMetas.meta_m3 },
        { label: 'M2', meta: linhaMetas.meta_m2 },
        { label: 'M1', meta: linhaMetas.meta_m1 },
      ])
      : null;
    // Só UM selo — a maior meta já batida (M3 sozinha conta, assim como M2 e M1).
    const badgesHTML = tiers.badgeTier && PODIUM_TIER_ASSETS[tiers.badgeTier.tier]
      ? `<div class="podium-tier-badges">
          <img class="podium-tier-badge-image" src="${PODIUM_TIER_ASSETS[tiers.badgeTier.tier]}" alt="Meta ${tiers.badgeTier.label} atingida" loading="lazy">
        </div>`
      : '';

    const subHTML = mode === 'semanal'
      ? `<span class="podium-value">${Number(e.vendas || 0).toLocaleString('pt-BR')} ${Number(e.vendas || 0) === 1 ? 'venda' : 'vendas'} na semana</span>`
      : progressoMetaPessoa
        ? `<span class="podium-value">${progressoMetaPessoa.concluida ? 'Metas concluídas · 100%' : `${progressoMetaPessoa.percentual}% da meta ${escapeHtmlText(progressoMetaPessoa.etapa)}`}</span>`
        : mode === 'mensal' && tiers.badgeTier
          ? `<span class="podium-value">Meta ${escapeHtmlText(tiers.badgeTier.label)} alcançada</span>`
          : '<span class="podium-value">Em destaque</span>';

    const shimmerDelay = rank === 1 ? '0s' : rank === 2 ? '0.4s' : '0.8s';
    const tooltipContent = `<strong>${nomeSeguro}</strong><span>${rank}º lugar</span>`;
    return `<div class="podium-stand" data-rank="${rank}" style="--rank-color:${style.color};--rank-color-dark:${style.dark};--rank-glow:${style.glow};--gold-c:#ffc94d;">
      <div class="podium-tooltip">${tooltipContent}</div>
      <div class="podium-photo-wrap">
        ${avatarHTML}
        <img class="podium-rank-frame" src="${PODIUM_FRAME_ASSETS[rank]}" alt="" aria-hidden="true" loading="lazy">
        ${badgesHTML}
      </div>
      <span class="podium-name" style="margin-bottom:6px;">${nomeSeguro}</span>
      ${subHTML}
      <div class="podium-base" data-final-height="${style.height}" style="--shimmer-delay:${shimmerDelay}">
        <span class="rank-number">${rank}º</span>
      </div>
    </div>`;
  }).join('');

  const delayByRank = { 1: 260, 2: 0, 3: 520 }; // 2º sobe primeiro, depois 1º (com fanfarra), depois 3º
  container.querySelectorAll('.podium-stand').forEach(stand => {
    const rank = Number(stand.dataset.rank);
    const base = stand.querySelector('.podium-base');
    setTimeout(() => {
      base.style.height = base.dataset.finalHeight + 'px';
      base.style.transform = 'scaleY(1)';
    }, reduceMotion ? 0 : delayByRank[rank] || 0);
  });
}

let _rankingPerformanceCardsBound = false;

function renderListaClassificacao(containerId, entries, mode, options = {}) {
  const lista = document.getElementById(containerId);
  if (!lista) return;
  const ordenados = [...(entries || [])].sort((a, b) =>
    (Number(b.vendas || 0) - Number(a.vendas || 0)) || (Number(b.valor || 0) - Number(a.valor || 0))
  );
  lista.replaceChildren();
  ordenados.forEach((vendedor, index) => {
    const item = document.createElement('li');
    item.className = 'ranking-full-row';
    const posicao = document.createElement('span');
    posicao.className = 'ranking-full-position';
    posicao.textContent = `${index + 1}º`;
    const identidade = document.createElement('div');
    identidade.className = 'ranking-full-person';
    const nome = document.createElement(mode === 'mensal' ? 'button' : 'span');
    nome.className = 'ranking-full-name';
    nome.textContent = vendedor.nome || 'Vendedor';
    if (mode === 'mensal') {
      nome.type = 'button';
      nome.setAttribute('aria-expanded', 'false');
      nome.setAttribute('aria-label', `Ver desempenho mensal de ${vendedor.nome || 'Vendedor'}`);
      nome.setAttribute('aria-controls', `${containerId}-desempenho-${index}`);
    }
    identidade.appendChild(nome);

    // Os selos mostram conquistas sem expor quantidades individuais; a lista semanal mantém contexto só da semana.
    if (mode === 'mensal' && (vendedor.tipo === 'interno' || vendedor.tipo === 'externo')) {
      const metas = options.metasIndividuais || [];
      const metaVendedor = metas.find(m => String(m.vendedor_id) === String(vendedor.id));
      const vendasMes = Number(options.vendasMesPorId?.[vendedor.id] ?? vendedor.vendas ?? 0);
      const tiers = calcularTiersIndividuais(
        vendedor.id,
        vendedor.tipo,
        metas,
        options.vendasMesPorId || {}
      );
      const metaBaseConfigurada = vendedor.tipo === 'externo'
        ? true
        : [metaVendedor?.meta_m3, metaVendedor?.meta_m2, metaVendedor?.meta_m1]
            .some(meta => Number.isFinite(Number(meta)) && Number(meta) > 0);
      const selos = tiers.achievedTiers.length
        ? tiers.achievedTiers
        : (metaBaseConfigurada ? [{ tier: 'naoAtingida', label: vendedor.tipo === 'externo' ? 'M2' : 'M3' }] : []);
      if (selos.length) {
        const grupoSelos = document.createElement('span');
        grupoSelos.className = 'ranking-full-badges';
        grupoSelos.setAttribute('aria-label', 'Selos das metas individuais');
        selos.forEach(seloTier => {
          const selo = document.createElement('img');
          selo.className = `ranking-full-tier-badge${seloTier.tier === 'm1' ? ' is-m1' : seloTier.tier === 'm2' ? ' is-m2' : seloTier.tier === 'm3' ? ' is-m3' : ''}`;
          selo.src = LIST_TIER_ASSETS[seloTier.tier];
          selo.alt = seloTier.tier === 'naoAtingida'
            ? `Meta ${seloTier.label} ainda não atingida`
            : `Meta ${seloTier.label} atingida`;
          selo.title = selo.alt;
          selo.loading = 'lazy';
          grupoSelos.appendChild(selo);
        });
        identidade.appendChild(grupoSelos);
      }

      const metasVendedor = vendedor.tipo === 'interno'
        ? [
            { tier: 'm3', label: 'M3', meta: Number(metaVendedor?.meta_m3) },
            { tier: 'm2', label: 'M2', meta: Number(metaVendedor?.meta_m2) },
            { tier: 'm1', label: 'M1', meta: Number(metaVendedor?.meta_m1) },
          ].filter(etapa => Number.isFinite(etapa.meta) && etapa.meta > 0).sort((a, b) => a.meta - b.meta)
        : [{ tier: 'm2', label: 'M2', meta: META_M2_EXTERNO_VENDAS }, { tier: 'm1', label: 'M1', meta: META_M2_EXTERNO_VENDAS + 1 }];
      const proximaMeta = metasVendedor.find(etapa => vendasMes < etapa.meta);
      const metaEmExibicao = proximaMeta || metasVendedor[metasVendedor.length - 1];
      const proximaConquista = document.createElement('span');
      proximaConquista.className = 'ranking-full-next';
      const barraProgresso = document.createElement('span');
      barraProgresso.className = 'ranking-full-progress';
      barraProgresso.setAttribute('role', 'progressbar');
      barraProgresso.setAttribute('aria-valuemin', '0');
      barraProgresso.setAttribute('aria-valuemax', '100');
      const preenchimentoProgresso = document.createElement('span');
      preenchimentoProgresso.className = 'ranking-full-progress-fill';
      barraProgresso.appendChild(preenchimentoProgresso);
      if (!metaBaseConfigurada && vendedor.tipo === 'interno') {
        proximaConquista.textContent = 'Metas individuais não configuradas';
        barraProgresso.hidden = true;
      } else if (!metaEmExibicao) {
        proximaConquista.textContent = 'Metas individuais não configuradas';
        barraProgresso.hidden = true;
      } else if (!proximaMeta) {
        proximaConquista.textContent = `100% da meta ${metaEmExibicao.label} · todas as metas atingidas`;
        proximaConquista.classList.add('is-complete');
        preenchimentoProgresso.style.width = '100%';
        barraProgresso.setAttribute('aria-valuenow', '100');
        barraProgresso.setAttribute('aria-label', 'Todas as metas individuais atingidas');
      } else {
        const percentual = Math.min(100, Math.round((vendasMes / metaEmExibicao.meta) * 100));
        proximaConquista.textContent = `Próxima conquista: ${metaEmExibicao.label} · ${percentual}% da meta`;
        preenchimentoProgresso.style.width = `${percentual}%`;
        barraProgresso.setAttribute('aria-valuenow', String(percentual));
        barraProgresso.setAttribute('aria-label', `${percentual}% da meta ${metaEmExibicao.label}`);
      }
      identidade.appendChild(proximaConquista);
      identidade.appendChild(barraProgresso);

      const cartaoDesempenho = document.createElement('div');
      cartaoDesempenho.className = 'ranking-performance-card';
      cartaoDesempenho.id = `${containerId}-desempenho-${index}`;
      cartaoDesempenho.setAttribute('role', 'group');
      cartaoDesempenho.setAttribute('aria-label', `Desempenho mensal de ${vendedor.nome || 'Vendedor'}`);
      cartaoDesempenho.hidden = true;
      const tituloCartao = document.createElement('strong');
      tituloCartao.className = 'ranking-performance-title';
      tituloCartao.textContent = 'Desempenho no mês';
      cartaoDesempenho.appendChild(tituloCartao);

      const resumoCartao = document.createElement('span');
      resumoCartao.className = 'ranking-performance-summary';
      resumoCartao.textContent = !metaBaseConfigurada && vendedor.tipo === 'interno'
        ? 'As metas individuais ainda não estão configuradas.'
        : proximaMeta
          ? `Próxima conquista: ${metaEmExibicao.label} · ${Math.min(100, Math.round((vendasMes / metaEmExibicao.meta) * 100))}% do caminho.`
          : 'Todas as metas individuais foram conquistadas.';
      cartaoDesempenho.appendChild(resumoCartao);

      if (tiers.achievedTiers.length) {
        const conquistas = document.createElement('span');
        conquistas.className = 'ranking-performance-achievements';
        conquistas.textContent = `Selos conquistados: ${tiers.achievedTiers.map(tier => tier.label).join(' · ')}`;
        cartaoDesempenho.appendChild(conquistas);
      } else if (metaBaseConfigurada) {
        const primeiraConquista = document.createElement('span');
        primeiraConquista.className = 'ranking-performance-achievements';
        primeiraConquista.textContent = 'O primeiro selo está em progresso.';
        cartaoDesempenho.appendChild(primeiraConquista);
      }

      const wrapperCartao = document.createElement('div');
      wrapperCartao.className = 'ranking-person-card-wrap';
      wrapperCartao.appendChild(nome);
      wrapperCartao.appendChild(cartaoDesempenho);
      identidade.insertBefore(wrapperCartao, proximaConquista);

      const alternarCartao = aberto => {
        wrapperCartao.classList.toggle('is-open', aberto);
        item.classList.toggle('has-performance-open', aberto);
        nome.setAttribute('aria-expanded', String(aberto));
        cartaoDesempenho.hidden = !aberto;
      };
      nome.addEventListener('click', event => {
        event.stopPropagation();
        const abrir = !wrapperCartao.classList.contains('is-pinned');
        document.querySelectorAll('.ranking-person-card-wrap.is-pinned').forEach(outro => {
          outro.classList.remove('is-pinned', 'is-open');
          outro.closest('.ranking-full-row')?.classList.remove('has-performance-open');
          const outroBotao = outro.querySelector('.ranking-full-name');
          const outroCartao = outro.querySelector('.ranking-performance-card');
          outroBotao?.setAttribute('aria-expanded', 'false');
          if (outroCartao) outroCartao.hidden = true;
        });
        if (abrir) {
          wrapperCartao.classList.add('is-pinned');
          alternarCartao(true);
        } else {
          wrapperCartao.classList.remove('is-pinned');
          alternarCartao(false);
        }
      });
      wrapperCartao.addEventListener('mouseenter', () => alternarCartao(true));
      wrapperCartao.addEventListener('mouseleave', () => {
        if (!wrapperCartao.classList.contains('is-pinned') && !wrapperCartao.contains(document.activeElement)) alternarCartao(false);
      });
      wrapperCartao.addEventListener('focusin', () => alternarCartao(true));
      wrapperCartao.addEventListener('focusout', event => {
        if (!wrapperCartao.classList.contains('is-pinned') && !wrapperCartao.contains(event.relatedTarget)) alternarCartao(false);
      });
      if (!_rankingPerformanceCardsBound) {
        _rankingPerformanceCardsBound = true;
        document.addEventListener('click', event => {
          if (event.target.closest('.ranking-person-card-wrap')) return;
          document.querySelectorAll('.ranking-person-card-wrap.is-pinned').forEach(aberto => {
            aberto.classList.remove('is-pinned', 'is-open');
            aberto.closest('.ranking-full-row')?.classList.remove('has-performance-open');
            aberto.querySelector('.ranking-full-name')?.setAttribute('aria-expanded', 'false');
            const cartao = aberto.querySelector('.ranking-performance-card');
            if (cartao) cartao.hidden = true;
          });
        });
        document.addEventListener('keydown', event => {
          if (event.key !== 'Escape') return;
          document.querySelectorAll('.ranking-person-card-wrap.is-open').forEach(aberto => {
            aberto.classList.remove('is-pinned', 'is-open');
            aberto.closest('.ranking-full-row')?.classList.remove('has-performance-open');
            aberto.querySelector('.ranking-full-name')?.setAttribute('aria-expanded', 'false');
            const cartao = aberto.querySelector('.ranking-performance-card');
            if (cartao) cartao.hidden = true;
          });
        });
      }
    }

    item.append(posicao, identidade);
    lista.appendChild(item);
  });
}

function atualizarListaClassificacaoCompleta(periodo, grupos, modo, options = {}) {
  const painel = document.getElementById(`ranking-lista-${periodo}`);
  const botao = document.querySelector(`[data-ranking-toggle="${periodo}"]`);
  if (!painel || !botao) return;
  const total = grupos.reduce((soma, grupo) => soma + (grupo || []).length, 0);
  botao.hidden = total <= 3;
  if (total <= 3) {
    painel.hidden = true;
    botao.setAttribute('aria-expanded', 'false');
    botao.textContent = 'Ver classificação completa';
  }
  grupos.forEach((grupo, index) => renderListaClassificacao(
    `ranking-lista-${periodo}-${index === 0 ? 'externos' : 'internos'}`,
    grupo,
    modo,
    options
  ));
}

function renderGoal(containerId, goal) {
  const pct = Math.min(100, Math.round((goal.atual / goal.meta) * 100));
  const el = document.getElementById(containerId);
  const liquid = el.querySelector('.goal-liquid');
  const ringPct = el.querySelector('.goal-ring-pct');
  const currentEl = el.querySelector('.goal-current');
  const targetEl = el.querySelector('.goal-target');

  targetEl.textContent = goal.meta;
  animateNumber(currentEl, goal.atual, { duration: 1300 });

  if (reduceMotion) {
    liquid.style.height = pct + '%';
    ringPct.textContent = pct + '%';
    return;
  }
  const start = performance.now();
  const duration = 1300;
  function tick(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = Math.round(pct * eased);
    liquid.style.height = val + '%';
    ringPct.textContent = val + '%';
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function renderMuralPerson(person, role, formatador = null) {
  if (!person) {
    return `
      <div class="mural-winner mural-winner-pending">
        <span class="mural-role">${escapeHtmlText(role)}</span>
        <span class="mural-name">A definir</span>
      </div>`;
  }
  const pessoa = PESSOAS[person.id] || (_cache.vendedores || []).find(v => String(v.id) === String(person.id)) || {};
  const nome = person.nome || pessoa.nome || person.id || '';
  const nomeSeguro = escapeHtmlText(nome);
  const foto = person.foto_url || pessoa.foto || '';
  return `
    <div class="mural-winner">
      <div class="mural-photo-wrap">
        ${foto
          ? `<img class="mural-photo" src="${foto}" alt="${nomeSeguro}">`
          : `<div class="mural-photo mural-photo-fallback" aria-label="${nomeSeguro}">${escapeHtmlText(String(nome || '?').trim().charAt(0).toUpperCase())}</div>`}
      </div>
      <div class="mural-person-info">
        <span class="mural-role">${escapeHtmlText(role)}</span>
        <span class="mural-name">${nomeSeguro}</span>
        ${formatador ? `<span class="mural-value">${formatador(person.vendas)}</span>` : ''}
      </div>
    </div>`;
}

// ── Destaque do mês fechado, calculado sozinho a partir das vendas ──
function calcularPeriodoMesAnterior(n = 1) {
  const hoje = new Date();
  const ini = new Date(hoje.getFullYear(), hoje.getMonth() - n, 1);
  const fim = new Date(ini.getFullYear(), ini.getMonth() + 1, 0);
  const fmt = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const nome = ini.toLocaleDateString('pt-BR', { month: 'long' });
  return {
    de: fmt(ini), ate: fmt(fim),
    mesNome: nome.charAt(0).toUpperCase() + nome.slice(1),
    mesNum: ini.getMonth() + 1, ano: ini.getFullYear(),
  };
}

// Mesma regra de contagem do painel: externo "fora da filial" não conta.
function calcularDestaqueMes(periodo, vendas, vendedores, vendasOrigemInternos = []) {
  const vencedor = tipo => {
    const mapa = {};
    (vendedores || []).filter(v => v.participa_ranking !== false && v.tipo === tipo).forEach(v => {
      mapa[v.id] = { id: v.slug || v.id, nome: v.nome, foto_url: v.foto_url || null, vendas: 0, valor: 0 };
    });
    (vendas || []).forEach(v => {
      const e = mapa[v.vendedor_id];
      if (!e) return;
      if (tipo === 'externo' && (v.fora_filial === true || isVendaRecebidaDeOutraFilial(v))) return;
      e.vendas += 1;
      e.valor += Number(v.valor || 0);
    });
    if (tipo === 'interno') (vendasOrigemInternos || []).forEach(v => {
      const e = mapa[v.vendedor_id];
      if (!e) return;
      e.vendas += Number(v.vendas || 0);
      e.valor += Number(v.valor || 0);
    });
    const lista = Object.values(mapa).filter(e => e.vendas > 0)
      .sort((a, b) => (b.vendas - a.vendas) || (b.valor - a.valor));
    return lista.length ? { id: lista[0].id, nome: lista[0].nome, foto_url: lista[0].foto_url, vendas: lista[0].vendas } : null;
  };
  return { mes: periodo.mesNome, mesNum: periodo.mesNum, ano: periodo.ano, interno: vencedor('interno'), externo: vencedor('externo') };
}

const muralMeses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function chavePeriodoMural(item) {
  const atual = calcularPeriodoMes();
  const chaveNome = String(item.mes || '').trim().toLocaleLowerCase('pt-BR');
  const mesNum = Number(item.mesNum) || muralMeses.indexOf(chaveNome) + 1;
  if (!mesNum) return null;
  let ano = Number(item.ano) || atual.ano;
  if (!item.ano && mesNum > atual.mesNum) ano -= 1;
  return { mesNum, ano, ordem: ano * 12 + mesNum };
}

// Mostra o mês em andamento e o último mês fechado; guarda o restante no histórico compacto.
function historicoCompleto() {
  const chave = h => {
    const periodo = chavePeriodoMural(h);
    return periodo ? `${periodo.ano}-${String(periodo.mesNum).padStart(2, '0')}` : String(h.mes).toLowerCase();
  };
  const manuais = window.FILIAL_ATUAL_ID === 10
    ? HISTORICO_DESTAQUES.filter(h => h.interno || h.externo)
    : [];
  const autos = (_cache && _cache.destaquesAuto) || [];
  const lista = [];
  autos.forEach(a => {
    if (!(a.interno || a.externo || a.renovacao)) return;
    const manual = manuais.find(m => chave(m) === chave(a));
    lista.push(manual ? { ...a, ...manual, renovacao: a.renovacao || manual.renovacao } : a);
  });
  manuais.forEach(m => { if (!lista.some(x => chave(x) === chave(m))) lista.push(m); });

  // card do mês em andamento, sempre no topo, "A definir"
  const periodoAtual = calcularPeriodoMes();
  const periodoAnterior = calcularPeriodoMesAnterior(1);
  const nomeAtual = periodoAtual.mesNome.charAt(0).toUpperCase() + periodoAtual.mesNome.slice(1);
  const itemAtual = lista.find(x => chave(x) === `${periodoAtual.ano}-${String(periodoAtual.mesNum).padStart(2, '0')}`);
  if (!itemAtual) {
    lista.push({ mes: nomeAtual, mesNum: periodoAtual.mesNum, ano: periodoAtual.ano, interno: null, externo: null, renovacao: null, emAndamento: true });
  } else {
    itemAtual.emAndamento = true;
  }
  const chaveAnterior = `${periodoAnterior.ano}-${String(periodoAnterior.mesNum).padStart(2, '0')}`;
  if (!lista.some(x => chave(x) === chaveAnterior)) {
    lista.push({ mes: periodoAnterior.mesNome, mesNum: periodoAnterior.mesNum, ano: periodoAnterior.ano, semDados: true, interno: null, externo: null, renovacao: null });
  }
  return lista.sort((a, b) => (chavePeriodoMural(b)?.ordem || 0) - (chavePeriodoMural(a)?.ordem || 0));
}

function renderMuralCard(h, compacto = false) {
  const tituloMes = `${String(h.mes || '').charAt(0).toUpperCase()}${String(h.mes || '').slice(1)}`;
  return `
    <div class="mural-card${compacto ? ' mural-card-archive' : ''}">
      <div class="mural-month">
        <strong>${escapeHtmlText(tituloMes)}${h.ano ? ` ${h.ano}` : ''}</strong>
        ${h.emAndamento ? '<span class="mural-month-status">Em andamento</span>' : ''}
      </div>
      ${h.semDados
        ? '<div class="mural-no-result">Nenhum destaque registrado para este mês.</div>'
        : `<div class="mural-winners${h.renovacao || h.emAndamento ? '' : ' mural-winners-two'}">
            ${renderMuralPerson(h.interno, 'Destaque em vendas · interno')}
            ${renderMuralPerson(h.externo, 'Destaque em vendas · externo')}
            ${h.renovacao || h.emAndamento
              ? renderMuralPerson(h.renovacao, 'Destaque em renovações', quantidade => `${quantidade} ${Number(quantidade) === 1 ? 'renovação' : 'renovações'}`)
              : ''}
          </div>`}
    </div>`;
}

function renderHistorico() {
  const container = document.getElementById('muralGrid');
  const historico = historicoCompleto();
  if (!historico.length) {
    container.innerHTML = '<p class="mural-empty">Nenhum destaque registrado ainda.</p>';
    return;
  }
  const atual = historico.find(h => h.emAndamento);
  const anterior = historico.filter(h => !h.emAndamento)[0];
  const arquivo = historico.filter(h => !h.emAndamento).slice(1);
  const visiveis = [atual, anterior].filter(Boolean);
  container.innerHTML = `<div class="mural-visible-months">${visiveis.map(h => renderMuralCard(h)).join('')}</div>
    ${arquivo.length ? `<details class="mural-archive"><summary>Ver destaques dos meses anteriores <span>${arquivo.length}</span></summary><div class="mural-archive-list">${arquivo.map(h => renderMuralCard(h, true)).join('')}</div></details>` : ''}`;
}

// Cor atual de uma variável de tema (gráficos/confete acompanham o tema sazonal)
function corTema(nome, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  return v || fallback;
}

// ---------- Tema do site (escolha do ADM, salva no Supabase) ----------
async function loadConfigSite() {
  // Se a tabela site_config ainda não existe, o site segue o tema automático por data.
  const { data, error } = await window._supabase.from('site_config').select('chave, valor');
  if (error) { console.warn('[loadConfigSite] a tabela site_config existe?', error.message); return {}; }
  const cfg = {};
  (data || []).forEach(r => { cfg[r.chave] = r.valor; });
  return cfg;
}

function aplicarConfigSite(cfg) {
  if (window.__uniTemaFixo) return; // ?tema= na URL tem prioridade
  const escolha = (cfg && cfg.tema_sazonal) || 'auto';
  const fx = !(cfg && cfg.tema_particulas === '0');
  try {
    localStorage.setItem('uni-tema-sazonal', escolha);
    localStorage.setItem('uni-tema-particulas', fx ? '1' : '0');
  } catch (_) {}
  let id = escolha === 'auto' ? window.uniTemaAutomatico(new Date()) : escolha;
  if (id !== 'padrao' && !window.UNI_TEMAS[id]) id = window.uniTemaAutomatico(new Date());
  window.uniAplicarTema(id, fx);
}

let _temaAdm = 'auto';
let _temaPreview = false; // true = há uma prévia não salva; carregarDados() não pode desfazê-la
function popularAdmTema() {
  const grid = document.getElementById('tema-grid');
  if (!grid) return;
  const cfg = _cache.configSite || {};
  _temaAdm = cfg.tema_sazonal || 'auto';
  const fxEl = document.getElementById('tema-fx');
  if (fxEl) fxEl.checked = cfg.tema_particulas !== '0';
  const hojeId = window.uniTemaAutomatico(new Date());
  const itens = [
    { id: 'auto', nome: 'Automático', sub: 'Pela data (hoje: ' + (window.UNI_TEMAS[hojeId] ? window.UNI_TEMAS[hojeId].nome : 'Padrão') + ')', icone: '🗓️', grad: 'linear-gradient(135deg,#21d9ff,#7c5cff)' },
    { id: 'padrao', nome: 'Padrão', sub: 'Visual limpo, sem decoração', icone: '🏢', grad: 'linear-gradient(135deg,#21d9ff,#7c5cff)' },
  ].concat(Object.keys(window.UNI_TEMAS).map(id => {
    const t = window.UNI_TEMAS[id];
    return { id, nome: t.nome, sub: t.periodo, icone: t.icone, grad: `linear-gradient(135deg,${t.d.accent},${t.d.accent2})` };
  }));
  grid.innerHTML = itens.map(it => `
    <button type="button" class="tema-opt${it.id === _temaAdm ? ' selected' : ''}" data-tema="${it.id}" onclick="escolherTemaAdm('${it.id}')">
      <span class="tema-chip" style="background:${it.grad}">${it.icone}</span>
      <span><strong>${it.nome}</strong><small>${it.sub}</small></span>
    </button>`).join('');
}

function previaFxAdm() {
  _temaPreview = true;
  const fx = document.getElementById('tema-fx').checked;
  window.uniAplicarTema(_temaAdm === 'auto' ? window.uniTemaAutomatico(new Date()) : _temaAdm, fx);
}

function escolherTemaAdm(id) {
  _temaPreview = true;
  _temaAdm = id;
  document.querySelectorAll('#tema-grid .tema-opt').forEach(b => b.classList.toggle('selected', b.dataset.tema === id));
  const fx = document.getElementById('tema-fx').checked;
  window.uniAplicarTema(id === 'auto' ? window.uniTemaAutomatico(new Date()) : id, fx); // pré-visualização local
}

async function salvarTemaSite() {
  const fx = document.getElementById('tema-fx').checked;
  try {
    for (const [chave, valor] of [['tema_sazonal', _temaAdm], ['tema_particulas', fx ? '1' : '0']]) {
      const { data: ex, error: e1 } = await window._supabase.from('site_config').select('chave').eq('chave', chave).limit(1);
      if (e1) throw e1;
      const { error } = (ex && ex.length)
        ? await window._supabase.from('site_config').update({ valor }).eq('chave', chave)
        : await window._supabase.from('site_config').insert([{ chave, valor }]);
      if (error) throw error;
    }
    _cache.configSite = { tema_sazonal: _temaAdm, tema_particulas: fx ? '1' : '0' };
    _temaPreview = false;
    aplicarConfigSite(_cache.configSite);
    showToast('Tema salvo! O site já está com o novo visual para todos.', 'success');
  } catch (err) {
    console.error('[salvarTemaSite]', err);
    const msg = String((err && err.message) || err);
    if (err && (err.code === 'PGRST205' || /site_config/.test(msg)) && /schema cache|does not exist|permission denied/i.test(msg)) {
      showToast('A tabela site_config não está disponível no Supabase. Rode o SQL de criação (e o "notify pgrst") no SQL Editor e tente de novo.', 'error', 9000);
    } else {
      showToast('Não foi possível salvar o tema: ' + msg, 'error');
    }
  }
}

// ---------- Card "Meta da Semana" ----------
function animateCard(pct, atual, barFillEl, ringEl, barPctEl, duration = 1300) {
  const ringWrap = document.getElementById('metaRingWrap');
  if (reduceMotion) {
    ringEl.textContent = pct + '%';
    if (ringWrap) ringWrap.style.setProperty('--ring-pct', pct + '%');
    barFillEl.style.width = pct + '%';
    barPctEl.textContent = pct + '% concluído';
    return;
  }
  const start = performance.now();
  function tick(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = Math.round(pct * eased);
    ringEl.textContent = val + '%';
    if (ringWrap) ringWrap.style.setProperty('--ring-pct', val + '%');
    barFillEl.style.width = val + '%';
    barPctEl.textContent = val + '% concluído';
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// Mantém a progressão mensal na ordem das metas configuradas: M3, depois M2,
// depois M1. Ao concluir uma etapa, a porcentagem passa a medir a próxima.
function calcularProgressoEtapasMeta(realizado, etapas) {
  const validas = (etapas || []).map(etapa => ({
    label: etapa.label,
    meta: Number(etapa.meta),
  })).filter(etapa => Number.isFinite(etapa.meta) && etapa.meta > 0);
  if (!validas.length) return null;

  const atual = Math.max(0, Number(realizado) || 0);
  const indice = validas.findIndex(etapa => atual < etapa.meta);
  const etapaAtual = validas[indice < 0 ? validas.length - 1 : indice];
  return {
    etapa: etapaAtual.label,
    meta: etapaAtual.meta,
    realizado: atual,
    faltam: Math.max(0, etapaAtual.meta - atual),
    percentual: Math.min(100, Math.round((atual / etapaAtual.meta) * 100)),
    concluida: indice < 0,
  };
}

function obterProgressoMetaMensalFilial(realizado, metasFilial) {
  return calcularProgressoEtapasMeta(realizado, [
    { label: 'M3', meta: metasFilial?.mensal_m3 },
    { label: 'M2', meta: metasFilial?.mensal_m2 },
    { label: 'M1', meta: metasFilial?.mensal_m1 },
  ]);
}

// renderWeekProgress SEMPRE recebe d real (processado a partir do
// Supabase). Se a meta semanal não estiver cadastrada em metas_filial,
// mostra "—" em vez de simular um número.
function renderWeekProgress(d) {
  const semana = d.semana;
  const metaSemanal = (d.metasFilial && d.metasFilial.semanal_m1) || null;
  const vendas = d.totalSemana;
  const diasCorridos = Math.max(1, diasCalendario(semana.inicio, new Date()));
  const pct = metaSemanal ? Math.min(100, Math.round((vendas / metaSemanal) * 100)) : 0;
  const faltam = metaSemanal ? Math.max(0, metaSemanal - vendas) : '—';
  const media = (vendas / diasCorridos).toFixed(1).replace('.', ',');

  document.getElementById('metaCardTitle').textContent = 'Meta da Semana';
  const metaPace = document.getElementById('metaPace');
  if (metaPace) metaPace.hidden = true;
  const resumoEtapas = document.getElementById('metaTierSummary');
  if (resumoEtapas) resumoEtapas.hidden = true;
  const ajudaEtapas = document.getElementById('metaTierHelp');
  if (ajudaEtapas) ajudaEtapas.hidden = true;
  document.getElementById('metaColTitle').textContent = 'Progresso da semana';
  document.getElementById('metaSubLabel').textContent = 'vendas realizadas / meta da semana';
  document.getElementById('metaPctLabel').textContent = 'Seu desempenho semanal';
  document.getElementById('metaFaltamSuffix').textContent = 'vendas para a meta';
  document.getElementById('metaSideBlock3').style.display = '';
  document.getElementById('weekDataLabel').textContent = semana.label;
  document.getElementById('weekMeta').textContent = metaSemanal || '—';
  document.getElementById('weekFaltam').textContent = faltam;
  document.getElementById('weekMedia').textContent = media;
  document.getElementById('weekBarMetaCaption').textContent = metaSemanal ? ('Meta: ' + metaSemanal + ' vendas') : 'Meta não configurada';
  animateNumber(document.getElementById('weekAtual'), vendas, { duration: 1000 });
  animateCard(pct, vendas,
    document.getElementById('weekBarFill'),
    document.getElementById('weekRingPct'),
    document.getElementById('weekBarPct')
  );
}

// renderMensalProgress SEMPRE recebe d real. Se a meta mensal não
// estiver cadastrada em metas_filial, mostra "—" em vez de simular.
function renderMensalProgress(d) {
  const mes = d.mes;
  const vendas = d.totalMes;
  const progressoMeta = obterProgressoMetaMensalFilial(vendas, d.metasFilial);
  const metaMensal = progressoMeta?.meta || null;
  const faltam = progressoMeta ? progressoMeta.faltam : '—';
  const pct = progressoMeta?.percentual || 0;
  const metaM1 = Number(d.metasFilial?.mensal_m1) || 0;
  const mesNome = mes.mesNome ? (mes.mesNome.charAt(0).toUpperCase() + mes.mesNome.slice(1)) : '—';
  const metaPace = document.getElementById('metaPace');
  const paceStatus = document.getElementById('metaPaceStatus');
  const paceCopy = document.getElementById('metaPaceCopy');

  if (metaPace && paceStatus && paceCopy && progressoMeta && metaM1 > 0) {
    const dia = Math.max(1, Number(mes.diaAtual) || new Date().getDate());
    const diasNoMes = Math.max(dia, Number(mes.diasNoMes) || new Date().getDate());
    const diasDecorridos = Math.min(dia, diasNoMes);
    const esperado = Math.ceil(metaM1 * diasDecorridos / diasNoMes);
    const diferenca = vendas - esperado;
    const diasRestantesIncluindoHoje = Math.max(0, diasNoMes - diasDecorridos + 1);
    const vendasRestantesM1 = Math.max(0, metaM1 - vendas);
    const ritmoNecessario = diasRestantesIncluindoHoje > 0
      ? (vendasRestantesM1 / diasRestantesIncluindoHoje).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
      : null;
    const situacao = vendas >= metaM1 ? 'acima' : diferenca >= 0 ? 'acima' : 'atencao';
    metaPace.dataset.status = situacao;
    paceStatus.textContent = vendas >= metaM1
      ? 'Meta M1 alcançada'
      : diferenca >= 0 ? 'No ritmo da M1' : 'Abaixo do ritmo da M1';
    const ritmoNecessarioTexto = ritmoNecessario == null
      ? 'O mês terminou antes de atingir a M1.'
      : `Para chegar à M1, precisa de cerca de ${ritmoNecessario} vendas por dia até o fim do mês.`;
    paceCopy.textContent = vendas >= metaM1
      ? `Meta regional M1 (${metaM1}) concluída. ${vendas} vendas no mês.`
      : `${Math.abs(diferenca)} ${Math.abs(diferenca) === 1 ? 'venda' : 'vendas'} ${diferenca >= 0 ? 'acima' : 'abaixo'} do esperado para hoje (${esperado}). ${ritmoNecessarioTexto}`;
    metaPace.hidden = false;
  } else if (metaPace) {
    metaPace.hidden = true;
  }

  document.getElementById('metaCardTitle').textContent = 'Meta do Mês de ' + mesNome;
  document.getElementById('metaColTitle').textContent = 'Progresso do mês';
  document.getElementById('metaSubLabel').textContent = progressoMeta
    ? `vendas válidas da filial / meta ${progressoMeta.etapa}`
    : 'vendas válidas da filial / meta do mês';
  document.getElementById('metaPctLabel').textContent = progressoMeta
    ? `Progresso da meta ${progressoMeta.etapa}`
    : 'Meta mensal não configurada';
  const etapas = [
    ['M3', d.metasFilial?.mensal_m3],
    ['M2', d.metasFilial?.mensal_m2],
    ['M1', d.metasFilial?.mensal_m1],
  ].filter(([, valor]) => Number(valor) > 0);
  const resumoEtapas = document.getElementById('metaTierSummary');
  if (resumoEtapas) {
    resumoEtapas.textContent = etapas.map(([nome, valor]) => `${nome} ${Number(valor).toLocaleString('pt-BR')}`).join(' · ');
    resumoEtapas.hidden = etapas.length === 0;
  }
  const ajudaEtapas = document.getElementById('metaTierHelp');
  if (ajudaEtapas) ajudaEtapas.hidden = etapas.length === 0;
  document.getElementById('metaFaltamSuffix').textContent = progressoMeta
    ? (progressoMeta.concluida ? 'metas do mês concluídas' : `vendas para atingir ${progressoMeta.etapa}`)
    : 'vendas para fechar o mês';
  document.getElementById('metaSideBlock3').style.display = 'none';
  document.getElementById('weekDataLabel').textContent = mesNome + ' de ' + mes.ano;
  document.getElementById('weekBarMetaCaption').textContent = progressoMeta
    ? `Meta ${progressoMeta.etapa}: ${metaMensal} vendas`
    : 'Metas mensais não configuradas';
  document.getElementById('weekMeta').textContent = metaMensal || '—';
  document.getElementById('weekFaltam').textContent = faltam;
  animateNumber(document.getElementById('weekAtual'), vendas, { duration: 1000 });
  animateCard(pct, vendas,
    document.getElementById('weekBarFill'),
    document.getElementById('weekRingPct'),
    document.getElementById('weekBarPct')
  );
}
function renderContextoCabecalho(d, periodoAtivo) {
  const mensal = periodoAtivo === 'mensal';
  const total = mensal ? d.totalMes : d.totalSemana;
  const progressoMensal = mensal ? obterProgressoMetaMensalFilial(total, d.metasFilial) : null;
  const meta = mensal ? Number(progressoMensal?.meta || 0)
    : (d.metasFilial ? Number(d.metasFilial.semanal_m1) : 0);
  const nomes = {
    periodo: document.getElementById('kpiPeriodoLabel'),
    meta: document.getElementById('kpiMetaLabel'),
    lider: document.getElementById('kpiLiderLabel'),
    intro: document.getElementById('rankingIntro'),
  };
  if (nomes.periodo) nomes.periodo.textContent = mensal ? 'Vendas no mês' : 'Vendas na semana';
  if (nomes.meta) nomes.meta.textContent = mensal ? 'Progresso da meta' : 'Meta da semana';
  if (nomes.lider) nomes.lider.textContent = mensal ? 'Líder do mês' : 'Líder da semana';
  const ranking = mensal ? [...(d.intMes || []), ...(d.extMes || [])] : [...(d.intSem || []), ...(d.extSem || [])];
  const lider = ranking.sort((a, b) => (Number(b.vendas || 0) - Number(a.vendas || 0)) || (Number(b.valor || 0) - Number(a.valor || 0)))[0];
  const nomeLider = lider && Number(lider.vendas || 0) > 0 ? lider.nome : '';
  const kpiPeriodo = document.getElementById('kpiSemana');
  const kpiMeta = document.getElementById('kpiMensal');
  const kpiLider = document.getElementById('kpiLider');
  if (kpiPeriodo) kpiPeriodo.textContent = `${Number(total || 0).toLocaleString('pt-BR')} ${Number(total || 0) === 1 ? 'venda' : 'vendas'}`;
  if (kpiMeta) kpiMeta.textContent = meta > 0 ? `${Math.round((total / meta) * 100)}% atingido` : 'Sem meta';
  if (kpiLider) kpiLider.textContent = nomeLider || 'A definir';
  let resumo;
  if (meta > 0) {
    const faltam = Math.max(0, meta - total);
    const etapa = mensal && progressoMensal ? ` ${progressoMensal.etapa}` : '';
    resumo = faltam > 0
      ? `${mensal ? 'Neste mês' : 'Nesta semana'}, a filial está a ${faltam.toLocaleString('pt-BR')} ${faltam === 1 ? 'venda' : 'vendas'} da meta${etapa}. `
      : `${mensal ? `Meta mensal${etapa}` : 'Meta da semana'} concluída: ${total.toLocaleString('pt-BR')} vendas registradas. `;
  } else {
    resumo = `${mensal ? 'Acompanhe o resultado do mês' : 'Acompanhe o ritmo desta semana'}: ${total.toLocaleString('pt-BR')} ${total === 1 ? 'venda registrada' : 'vendas registradas'}. `;
  }
  if (nomeLider) resumo += `${nomeLider} está na liderança geral.`;
  else resumo += 'As lideranças aparecem assim que houver vendas no período.';
  if (nomes.intro) nomes.intro.textContent = resumo;
}

// ---------- Renovações e Risco de Churn do Mês (sempre mensal) ----------
// Diferente das metas de vendas, aqui nada vem calculado a partir das
// vendas lançadas: tanto as metas M1/M2/M3 quanto o "atual" são
// digitados manualmente pelo admin (ver handleSalvarMetas) e só lidos
// aqui de _cache.metasRenovCancel.
function renderRenovacaoCancelamento(d) {
  const gridRenov = document.getElementById('renovacoesGrid');
  const gridCancel = document.getElementById('cancelamentosGrid');
  if (!gridRenov || !gridCancel) return;
  const rc = (d && d.metasRenovCancel) || {};

  const renovAtual = _cache.renovacoesTotal != null && Number.isFinite(Number(_cache.renovacoesTotal)) ? Number(_cache.renovacoesTotal) : null;
  const fmt = valor => Number(valor || 0).toLocaleString('pt-BR');
  const lideresRenovacao = Array.isArray(_cache.destaquesRenovacoes) ? _cache.destaquesRenovacoes : null;
  const listaLideresRenovacao = lideresRenovacao?.length
    ? `<ol class="renewal-leaders-list">${lideresRenovacao.map((item, indice) => `<li><span class="renewal-leader-rank">${indice + 1}</span><span class="renewal-leader-name">${item.vendedor_nome || 'Vendedor'}</span><span class="renewal-leader-type">${item.tipo === 'externo' ? 'Externo' : 'Interno'}</span><strong>${fmt(item.quantidade)} <small>${Number(item.quantidade) === 1 ? 'renovação' : 'renovações'}</small></strong></li>`).join('')}</ol>`
    : lideresRenovacao ? '<p class="renewal-leaders-empty">Nenhuma renovação registrada neste mês.</p>' : '<p class="renewal-leaders-empty">Quadro de destaques indisponível.</p>';
  gridRenov.innerHTML = `<article class="churn-card churn-card-renov renewal-summary-card">
    <div class="renewal-total"><span class="milestone-eyebrow">TOTAL DE RENOVAÇÕES NO MÊS</span><strong class="churn-card-atual">${renovAtual === null ? '—' : fmt(renovAtual)}</strong><span class="milestone-unit">${renovAtual === null ? 'sem dados disponíveis' : 'na filial selecionada'}</span></div>
    <section class="renewal-leaders" aria-labelledby="renewal-leaders-title"><h3 id="renewal-leaders-title">Quem mais renovou no mês</h3>${listaLideresRenovacao}</section>
  </article>`;
  if (!d?.metasRenovCancel) {
    gridCancel.className = 'churn-grid is-churn';
    gridCancel.innerHTML = '<div class="sem-dados-msg">Sem dados de cancelamento configurados ainda.</div>';
    return;
  }
  // Risco de Churn (cancelamentos): é o contrário das outras metas —
  // são TETOS que não podem ser ultrapassados, por isso a ordem visual
  // é M1, M2, M3 (M1 é o teto mais apertado/rígido; M3 o mais
  // largo/tolerante). O percentual usado do limite decide o estado
  // visual do card: >=90% = crítico (vermelho + badge "Ação Imediata
  // Necessária"); 75–89% = alerta (âmbar + badge "Ação Pendente").
  const cancelAtual = rc.cancelamentos_atual || 0;
  const cancelMetas = [
    { label: 'M1', meta: rc.cancelamentos_m1 },
    { label: 'M2', meta: rc.cancelamentos_m2 },
    { label: 'M3', meta: rc.cancelamentos_m3 },
  ];
  const cancelMetasOrdenadas = cancelMetas.filter(m => Number(m.meta) > 0).sort((a, b) => Number(a.meta) - Number(b.meta));
  const limitesUltrapassados = cancelMetasOrdenadas.filter(m => cancelAtual > Number(m.meta));
  const limiteAtual = cancelMetasOrdenadas.find(m => cancelAtual <= Number(m.meta));
  const limiteMaximo = cancelMetasOrdenadas[cancelMetasOrdenadas.length - 1];
  const cancelPct = limiteAtual ? Math.min(100, Math.round((cancelAtual / Number(limiteAtual.meta)) * 100)) : (limiteMaximo ? 100 : 0);
  const cancelCritico = !!limiteAtual && cancelPct >= 90;
  const cancelAlerta = !!limiteAtual && !cancelCritico && cancelPct >= 75;
  const todosLimitesUltrapassados = !!limiteMaximo && !limiteAtual;
  const cancelStatus = cancelCritico ? ' is-critico' : (cancelAlerta ? ' is-alerta' : (todosLimitesUltrapassados ? ' is-ultrapassado' : ''));
  const limiteTexto = limiteAtual
    ? `${limiteAtual.label} em andamento · ${cancelPct}% do limite usado`
    : (limiteMaximo ? `Todos os limites ultrapassados · ${fmt(cancelAtual - Number(limiteMaximo.meta))} acima de ${limiteMaximo.label}` : 'Cadastre os limites M1, M2 ou M3.');
  const cancelEtapas = cancelMetasOrdenadas.map(m => {
    const passou = cancelAtual > Number(m.meta);
    const emAndamento = m === limiteAtual;
    const estado = passou ? 'is-exceeded' : (emAndamento ? (cancelCritico ? 'is-current is-critico' : (cancelAlerta ? 'is-current is-alerta' : 'is-current')) : '');
    const texto = passou ? 'ultrapassado' : (emAndamento ? 'em andamento' : 'próximo');
    return `<span class="milestone-chip ${estado}">${passou ? '!' : (emAndamento ? '●' : '○')} <b>${m.label}</b><small>${texto}</small></span>`;
  }).join('');
  const textoAcima = limiteAtual
    ? `${limitesUltrapassados.length ? `${limitesUltrapassados.map(m => `${m.label} ultrapassado`).join(' · ')} · ` : ''}Restam ${fmt(Number(limiteAtual.meta) - cancelAtual)} cancelamentos até o limite ${limiteAtual.label}.`
    : (limiteMaximo ? `O limite máximo ${limiteMaximo.label} foi ultrapassado em ${fmt(cancelAtual - Number(limiteMaximo.meta))} cancelamentos.` : 'Cadastre os limites para acompanhar o risco.');
  gridCancel.className = `churn-grid is-churn${cancelStatus}`;
  gridCancel.innerHTML = `<article class="churn-card churn-card-cancel milestone-card${cancelStatus}">
    <div class="milestone-main">
      <div class="milestone-current"><span class="milestone-eyebrow">CANCELAMENTOS NO MÊS</span><strong class="churn-card-atual">${fmt(cancelAtual)}</strong><span class="milestone-unit">registrados</span></div>
      <div class="milestone-next"><span class="milestone-eyebrow">LIMITE ACOMPANHADO</span><strong>${limiteAtual?.label || limiteMaximo?.label || 'Sem metas'}</strong><span>${limiteAtual ? `${fmt(limiteAtual.meta)} cancelamentos` : limiteMaximo ? `${fmt(limiteMaximo.meta)} de limite máximo` : 'Configure um limite'}</span></div>
    </div>
    <div class="milestone-track-wrap"><div class="churn-bar-track milestone-track"><div class="churn-bar-fill" style="width:0%" data-width="${cancelPct}"></div></div><span class="milestone-progress-label">${cancelPct}%</span></div>
    <div class="milestone-message${todosLimitesUltrapassados ? ' is-exceeded' : ''}">${limiteTexto}</div>
    <div class="milestone-submessage">${textoAcima}</div>
    <div class="milestone-steps" aria-label="Etapas dos limites de cancelamento">${cancelEtapas || '<span class="milestone-empty">Nenhum limite configurado</span>'}</div>
  </article>`;
  setTimeout(() => { const fill = gridCancel.querySelector('.churn-bar-fill'); if (fill) fill.style.width = `${fill.dataset.width}%`; }, 50);
}

// ---------- Evolução da Semana (barras) ----------
function renderEvolucaoChart(vendasPorDia) {
  const diasLabels = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
  const diasData = vendasPorDia || diasLabels.map(dia => ({ dia, vendas: 0 }));
  const hojeIndex = (new Date().getDay() + 6) % 7;
  const diasAteHoje = diasData.slice(0, hojeIndex + 1);
  const max = Math.max(1, ...diasAteHoje.map(d => Number(d.vendas) || 0));
  const W = 100, H = 100;
  const padTop = 14, padBottom = 4;
  const plotH = H - padTop - padBottom;
  const stepX = W / (diasData.length - 1);
  const points = diasAteHoje.map((d, i) => ({
    xPct: i * stepX,
    yPct: padTop + plotH - ((Number(d.vendas) || 0) / max) * plotH,
    d
  }));
  const ultimoIndiceAnimacao = Math.max(1, points.length - 1);
  const linePath = points.map((p, i) => (i === 0 ? 'M' : 'L') + p.xPct.toFixed(2) + ',' + p.yPct.toFixed(2)).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1].xPct.toFixed(2)},${H} L${points[0].xPct.toFixed(2)},${H} Z`;
  const chart = document.getElementById('evolucaoChart');
  const chartCard = chart.closest('.evo-chart-card');
  const progressoInicial = document.documentElement.classList.contains('scroll-motion-ready') && !chartCard?.classList.contains('is-chart-visible') ? 0 : 1;
  const ultimoXPct = points[points.length - 1]?.xPct || 0;
  const pointsHTML = points.map((p, index) => `
    <button type="button" class="evo-point" tabindex="${progressoInicial ? 0 : -1}" style="left:${p.xPct}%; top:${p.yPct}%; --evo-point-delay:${Math.round(index / ultimoIndiceAnimacao * 1120)}ms" aria-label="${p.d.dia}: ${p.d.vendas} ${Number(p.d.vendas) === 1 ? 'venda' : 'vendas'}" title="${p.d.dia}: ${p.d.vendas} ${Number(p.d.vendas) === 1 ? 'venda' : 'vendas'}">
      <span class="evo-point-dot" aria-hidden="true"></span>
      <span class="evo-point-value" aria-hidden="true">${p.d.vendas}</span>
      <span class="evo-point-tooltip" aria-hidden="true"><b>${p.d.dia}</b><span>${p.d.vendas} ${Number(p.d.vendas) === 1 ? 'venda' : 'vendas'}</span></span>
    </button>
  `).join('');
  const labelsHTML = diasData.map((d, index) => {
    const isFuture = index > hojeIndex;
    const isToday = index === hojeIndex;
    return `<div class="evo-point-label${isFuture ? ' is-future' : ''}${isToday ? ' is-today' : ''}" style="left:${index * stepX}%">${d.dia}${isToday ? '<span>HOJE</span>' : ''}</div>`;
  }).join('');
  chart.setAttribute('aria-label', `Vendas por dia nesta semana até ${diasAteHoje[diasAteHoje.length - 1]?.dia || 'hoje'}`);
  chart.innerHTML = `
    <div class="evo-plot">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="evoAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style="stop-color:var(--accent);stop-opacity:0.35"/>
            <stop offset="100%" style="stop-color:var(--accent);stop-opacity:0"/>
          </linearGradient>
          <mask id="evoScrollMask" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
            <rect class="evo-scroll-mask-rect" x="0" y="0" width="${progressoInicial * ultimoXPct}" height="${H}" style="--evo-mask-end:${ultimoXPct}px" fill="white"/>
          </mask>
        </defs>
        <path d="${areaPath}" fill="url(#evoAreaGrad)" mask="url(#evoScrollMask)" stroke="none"></path>
        <path class="evo-line-path" d="${linePath}" fill="none" mask="url(#evoScrollMask)" vector-effect="non-scaling-stroke" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path>
      </svg>
      ${pointsHTML}
    </div>
    ${labelsHTML}`;
}

// ---------- Vendas por Tipo de Plano (donut com dados reais) ----------
function renderDonutChart(vendasPorPlano, vendasForaFilial = 0, periodo = null) {
  const CORES = [corTema('--accent', '#21d9ff'), corTema('--accent2', '#7c5cff'), '#ffc94d','#ff5f6e','#34d399','#f97316','#a78bfa','#fb7185'];
  const planos = [...(vendasPorPlano || [])].sort((a, b) => Number(b.vendas || 0) - Number(a.vendas || 0));
  const total = planos.reduce((s, p) => s + p.vendas, 0);
  const divisor = total || 1; // evita divisão por zero no cálculo de %, nunca é exibido
  let acc = 0;
  const stops = planos.length
    ? planos.map((p, i) => {
        const cor = p.cor || CORES[i % CORES.length];
        const pct = (p.vendas / divisor) * 100;
        const from = acc; acc += pct;
        return `${cor} ${from.toFixed(1)}% ${acc.toFixed(1)}%`;
      }).join(', ')
    : 'var(--surface-hover) 0% 100%';
  document.getElementById('donutChart').style.background = `conic-gradient(${stops})`;
  document.getElementById('donutTotal').textContent = total;
  document.getElementById('donutPeriod')?.replaceChildren(document.createTextNode(periodo?.mesNome && periodo?.ano
    ? `${periodo.mesNome} ${periodo.ano}` : 'Período atual'));
  const criarItemLegenda = (p, i) => {
    const cor = p.cor || CORES[i % CORES.length];
    const pct = Math.round((p.vendas / divisor) * 100);
    return `
    <div class="donut-legend-item" style="--plan-color:${cor};--plan-share:${pct}%;--plan-delay:${Math.min(i, 7) * 55}ms" aria-label="${escapeHtmlText(p.nome)}: ${formatVendas(p.vendas)} vendas, ${pct}% do total">
      <div class="donut-legend-meta">
        <span class="donut-legend-dot" aria-hidden="true"></span>
        <span class="donut-legend-nome">${escapeHtmlText(p.nome)}</span>
        <span class="donut-legend-valor">${formatVendas(p.vendas)} · ${pct}%</span>
      </div>
      <span class="donut-legend-track" aria-hidden="true"><span></span></span>
    </div>`;
  };
  const limiteVisivel = 8;
  const itensPrincipais = planos.slice(0, limiteVisivel).map(criarItemLegenda).join('');
  const restantes = planos.slice(limiteVisivel);
  const detalhesRestantes = restantes.length
    ? `<details class="donut-legend-more"><summary>Ver outros ${restantes.length} planos</summary><div class="donut-legend-extra">${restantes.map((plano, indice) => criarItemLegenda(plano, indice + limiteVisivel)).join('')}</div></details>`
    : '';
  const avisoForaFilial = Number(vendasForaFilial) > 0
    ? `<span class="donut-excluded-note">${formatVendas(vendasForaFilial)} ${Number(vendasForaFilial) === 1 ? 'venda fora da área de atendimento' : 'vendas fora da área de atendimento'} · não contam na meta</span>`
    : '';
  const legendaVazia = planos.length
    ? itensPrincipais + detalhesRestantes
    : '<div class="donut-empty">Nenhuma venda válida para a meta neste período.</div>';
  document.getElementById('donutLegend').innerHTML = `
    <div class="donut-legend-header"><strong>Planos vendidos</strong>${avisoForaFilial}</div>
    ${legendaVazia}`;
}

// ---------- Conquistas do mês de todas as filiais ----------
let _conquistasTimer = null;
let _conquistasIndice = 0;
let _conquistasPausado = false;
let _conquistasEventosBound = false;

async function carregarConquistasGlobais() {
  if (!window._supabase) return { lista: [], erro: true };
  const { data, error } = await window._supabase.rpc('conquistas_mensais_globais');
  if (error) {
    console.warn('[carregarConquistasGlobais] aplique supabase/conquistas-mensais-globais.sql:', error.message);
    return { lista: [], erro: true };
  }
  return { lista: data || [], erro: false };
}

function atualizarCarrosselConquistas(direcao) {
  const trilho = document.querySelector('#conquistasGrid .conquistas-track');
  const total = Number(trilho?.dataset.total || 0);
  if (!trilho || total < 2) return;
  _conquistasIndice = (_conquistasIndice + direcao + total) % total;
  trilho.style.transform = `translateX(-${_conquistasIndice * 100}%)`;
  const contador = document.querySelector('#conquistasGrid [data-conquista-contador]');
  if (contador) contador.textContent = `${_conquistasIndice + 1} de ${total}`;
}

function renderConquistas() {
  const container = document.getElementById('conquistasGrid');
  if (!container) return;
  if (_conquistasTimer) { clearInterval(_conquistasTimer); _conquistasTimer = null; }
  _conquistasIndice = 0;
  const { lista: conquistas = [], erro = false } = _cache.conquistasGlobais || {};
  const prioridade = { M1: 3, M2: 2, M3: 1 };
  const lista = [...conquistas].sort((a, b) =>
    (prioridade[b.conquista] || 0) - (prioridade[a.conquista] || 0)
    || String(a.filial_nome || '').localeCompare(String(b.filial_nome || ''), 'pt-BR')
    || String(a.vendedor_nome || '').localeCompare(String(b.vendedor_nome || ''), 'pt-BR')
  );
  const mesAtual = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'America/Manaus' });
  const tituloMes = mesAtual.charAt(0).toUpperCase() + mesAtual.slice(1);
  const lead = document.getElementById('conquistasLead');
  if (lead) lead.textContent = `Reconhecimentos de ${tituloMes} · conquistas atuais de todas as filiais.`;
  if (!lista.length) {
    container.innerHTML = `<div class="conquistas-vazio">${erro
      ? 'Conquistas de todas as filiais indisponíveis. Aplique a atualização do Supabase para carregar este painel.'
      : 'Nenhuma meta individual foi atingida neste mês.'}</div>`;
    return;
  }

  const esc = escapeHtmlText;
  const currentSeller = vendedorId => (_cache.vendedores || []).find(v => String(v.id) === String(vendedorId));
  const initials = nome => String(nome || '?').trim().split(/\s+/).slice(0, 2).map(parte => parte[0] || '').join('').toUpperCase();
  const temNavegacao = lista.length > 1;
  container.innerHTML = `
    <div class="conquistas-carousel" role="region" aria-label="Conquistas deste mês de todas as filiais">
      ${temNavegacao ? '<button type="button" class="conquista-nav" data-conquista-anterior aria-label="Conquista anterior">‹</button>' : ''}
      <div class="conquistas-viewport" aria-live="polite">
        <div class="conquistas-track" data-total="${lista.length}">${lista.map(c => {
          const vendedor = currentSeller(c.vendedor_id) || {};
          const nome = c.vendedor_nome || vendedor.nome || 'Vendedor';
          const foto = c.foto_url || vendedor.foto_url || PESSOAS[vendedor.slug]?.foto || '';
          const etapa = c.conquista || 'Meta atingida';
          return `
          <article class="conquista-card">
            <div class="conquista-identidade">
              <span class="conquista-avatar">${foto ? `<img src="${esc(foto)}" alt="Foto de ${esc(nome)}" loading="lazy" onerror="this.remove()">${esc(initials(nome))}` : esc(initials(nome))}</span>
              <span class="conquista-identidade-texto">
                <span class="conquista-filial">${esc(c.filial_nome || 'Filial')} · ${esc(c.tipo === 'externo' ? 'Vendedor externo' : 'Vendedor interno')}</span>
                <strong class="conquista-vendedor">${esc(nome)}</strong>
                <span class="conquista-categoria">Conquista de ${esc(tituloMes)}</span>
              </span>
            </div>
            <div class="conquista-premio">
              <span class="conquista-premio-icon"><svg class="adm-icon" aria-hidden="true"><use href="#adm-icon-trophy"/></svg></span>
              <span class="conquista-premio-texto"><span class="conquista-premio-label">Meta atingida</span><strong class="conquista-premio-valor">${esc(etapa)}</strong></span>
            </div>
          </article>`;
        }).join('')}
        </div>
      </div>
      ${temNavegacao ? '<button type="button" class="conquista-nav" data-conquista-proxima aria-label="Próxima conquista">›</button>' : ''}
    </div>
    ${temNavegacao ? `<div class="conquistas-contador" data-conquista-contador aria-live="polite">1 de ${lista.length}</div>` : ''}`;

  container.querySelector('[data-conquista-anterior]')?.addEventListener('click', () => atualizarCarrosselConquistas(-1));
  container.querySelector('[data-conquista-proxima]')?.addEventListener('click', () => atualizarCarrosselConquistas(1));
  if (lista.length > 1 && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    if (!_conquistasEventosBound) {
      container.addEventListener('mouseenter', () => { _conquistasPausado = true; });
      container.addEventListener('mouseleave', () => { _conquistasPausado = false; });
      container.addEventListener('focusin', () => { _conquistasPausado = true; });
      container.addEventListener('focusout', event => {
        if (!container.contains(event.relatedTarget)) _conquistasPausado = false;
      });
      _conquistasEventosBound = true;
    }
    _conquistasTimer = setInterval(() => {
      if (!_conquistasPausado && !document.hidden) atualizarCarrosselConquistas(1);
    }, 6500);
  }
}

// ================================================================
// TOAST — substitui alert() do navegador por uma notificação com a
// mesma identidade visual do resto do sistema. Só apresentação;
// nenhuma função de negócio muda de comportamento por causa disso.
// ================================================================
function showToast(message, type = 'success', duration = 4500) {
  const container = document.getElementById('toast-container');
  if (!container) { alert(message); return; } // fallback de segurança, nunca deve ser usado
  const icons = { success: '✅', error: '⛔', warning: '⚠️', celebration: '🏆' };
  const toast = document.createElement('div');
  toast.className = 'toast ' + type;
  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.success}</span>
    <span class="toast-msg"></span>
    <button type="button" class="toast-close" aria-label="Fechar">✕</button>
  `;
  toast.querySelector('.toast-msg').textContent = message; // texto via textContent, nunca HTML solto
  container.appendChild(toast);
  const remove = () => {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 200);
  };
  toast.querySelector('.toast-close').addEventListener('click', remove);
  if (duration > 0) setTimeout(remove, duration);
}

// ================================================================
// DADOS EM MEMÓRIA (cache da sessão, populados por carregarDados)
// ================================================================
const _maisVendidosCache = new Map();
let _cache = {
  vendedores: [], planos: [], categoriasPlanos: [], adicionais: [], filiais: [],
  metasFilial: null, metas: [], metasRenovCancel: null, metasRenovacaoFilial: null, renovacoesMes: null, renovacoesTotal: null, destaquesRenovacoes: null,
  ranksMensais: [],
  vendasSemana: [], vendasMes: [], vendasFiliais: [], vendasSemanaAnterior: [],
  vendasOrigemSemana: [], vendasOrigemSemanaAnterior: [], vendasOrigemMes: [],
  vendaMaisRecente: null,
  semana: null, mes: null,
  conquistasGlobais: { lista: [], erro: false },
};
// Último resultado de processarDadosParaRender(), guardado por renderAll()
// para o card "Status do Caçador" reaproveitar (sem recalcular tudo de
// novo) quando o admin clica em "Gerar Status".
let _ultimoProcessado = null;
// true somente após um carregamento bem-sucedido de dados reais do Supabase
let _dadosCarregados = false;
let _carregarDadosVersao = 0;
let _dashSemanaOffset = 0;
let _dashSemanaSelecionada = null;
let _dashSemanaRequestId = 0;
let _dashSemanaFilialId = null;

// ================================================================
// FUNÇÃO CENTRAL: carregarDados()
// Chamada ao iniciar e após cada venda registrada
// ================================================================
function showErrorBanner(msg) {
  const banner = document.getElementById('dadosErrorBanner');
  const msgEl = document.getElementById('dadosErrorMsg');
  if (msgEl) msgEl.textContent = msg;
  if (banner) banner.classList.remove('hidden');
}

function hideErrorBanner() {
  const banner = document.getElementById('dadosErrorBanner');
  if (banner) banner.classList.add('hidden');
}

// Estado exibido quando não há dados reais disponíveis (Supabase não
// configurado ou erro de comunicação). NUNCA usa DATA/CONFIG como
// fonte de números atuais — apenas mostra "—" e um aviso claro.
function renderEstadoSemDados() {
  document.getElementById('celebrateBtn').style.display = 'none'; // nunca celebrar com dados que não existem
  renderHistorico();

  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setText('kpiSemana', '—');
  setText('kpiMensal', '—');
  setText('kpiLider', '—');
  const resumoEquipe = document.getElementById('monthlyTeamPulse');
  if (resumoEquipe) resumoEquipe.hidden = true;

  // Card de meta (semanal/mensal) em estado vazio
  document.getElementById('metaCardTitle').textContent = 'Meta do mês';
  setText('metaColTitle', 'Progresso do mês');
  setText('metaSubLabel', 'vendas realizadas / meta do mês');
  setText('metaPctLabel', 'Meta mensal não configurada');
  const metaPace = document.getElementById('metaPace');
  if (metaPace) metaPace.hidden = true;
  const resumoEtapas = document.getElementById('metaTierSummary');
  if (resumoEtapas) resumoEtapas.hidden = true;
  const ajudaEtapas = document.getElementById('metaTierHelp');
  if (ajudaEtapas) ajudaEtapas.hidden = true;
  const mediaSemanal = document.getElementById('metaSideBlock3');
  if (mediaSemanal) mediaSemanal.style.display = 'none';
  setText('weekDataLabel', '—');
  setText('weekAtual', '—');
  setText('weekMeta', '—');
  setText('weekFaltam', '—');
  setText('weekBarMetaCaption', 'Metas mensais não configuradas');
  const ringEl = document.getElementById('weekRingPct');
  if (ringEl) ringEl.textContent = '—';
  const barFillEl = document.getElementById('weekBarFill');
  if (barFillEl) barFillEl.style.width = '0%';
  const barPctEl = document.getElementById('weekBarPct');
  if (barPctEl) barPctEl.textContent = '—';
  const ringWrap = document.getElementById('metaRingWrap');
  if (ringWrap) ringWrap.style.setProperty('--ring-pct', '0%');

  // Gráficos
  renderEvolucaoChart(null);
  renderDonutChart(null);
  renderConquistas();
  renderResumoAtendimentoOpa(null);

  // Pódios
  ['podium-semanal-externo', 'podium-semanal-interno', 'podium-mensal-externo', 'podium-mensal-interno'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '<div class="sem-dados-msg">Sem dados disponíveis no momento.</div>';
  });

  // Totalizador global
  atualizarTotalizadorComDados({ equipe: '—', filiais: '—', total: '—', pct: 0, metaGlobal: '—' });

  // Ranking ADM
  const rankingList = document.getElementById('adm-ranking-list');
  if (rankingList) rankingList.innerHTML = '<div class="adm-form-card" style="opacity:0.65;text-align:center;padding:40px;"><div>Não foi possível carregar o ranking. Verifique sua conexão e tente novamente.</div></div>';
}

async function carregarDados() {
  const versaoCarregamento = ++_carregarDadosVersao;
  const configurado = initSupabase();
  hideErrorBanner();

  if (!configurado) {
    document.documentElement.classList.remove('theme-bootstrap-pending');
    console.error('[carregarDados] Supabase não configurado — preencha SUPABASE_URL e SUPABASE_ANON_KEY.');
    showErrorBanner('O Supabase ainda não foi configurado. Preencha SUPABASE_URL e SUPABASE_ANON_KEY no código.');
    _dadosCarregados = false;
    renderEstadoSemDados();
    return;
  }

  // Busca a preferência visual assim que o Supabase é iniciado, em paralelo
  // com os demais dados. Sem cache local, a tela de carregamento permanece até
  // este resultado definir o tema real salvo no banco.
  const promessaConfigSite = loadConfigSite().then(config => {
    if (!_temaPreview) aplicarConfigSite(config);
    document.documentElement.classList.remove('theme-bootstrap-pending');
    return config;
  }).catch(err => {
    console.warn('[carregarDados] Não foi possível carregar o tema salvo.', err);
    document.documentElement.classList.remove('theme-bootstrap-pending');
    return {};
  });

  try {
    _maisVendidosCache.clear();
    // Calcular períodos
    _cache.semana = calcularPeriodoSemana();
    _cache.mes = calcularPeriodoMes();
    const semanaAnterior = calcularPeriodoSemanaAnterior();
    // últimos 3 meses fechados — usados no mural de destaques (automático)
    const mesesFechados = [1, 2, 3].map(n => calcularPeriodoMesAnterior(n));
    // Primeiro resolve a filial do link; as demais consultas dependem dela.
    const filiais = await loadFiliais();
    if (versaoCarregamento !== _carregarDadosVersao) return;
    configurarFilialAtual(filiais);
    if (_dashSemanaFilialId !== window.FILIAL_ATUAL_ID) {
      _dashSemanaOffset = 0;
      _dashSemanaSelecionada = null;
      _dashSemanaFilialId = window.FILIAL_ATUAL_ID;
    }
    _cache.filiais = filiais;
    // Restaura a sessão só depois de resolver a filial da URL para validar
    // o escopo do administrador antes de consultar os dados regionais.
    if (typeof checkAdminSession === 'function') await checkAdminSession();
    const pVendedores = loadVendedores();
    if (typeof atualizarSeletorRegionalADM === 'function') atualizarSeletorRegionalADM(filiais);
    const pFechados = Promise.all(mesesFechados.map(m => loadVendas(m.de, m.ate)));
    const pFechadosOrigem = Promise.all(mesesFechados.map(m => loadVendasOrigem(m.de, m.ate)));
    const pRenovacoesFechadas = Promise.all(mesesFechados.map(m =>
      loadDestaquesRenovacoesPublico(m.mesNum, m.ano).catch(err => {
        console.warn('[destaquesRenovacoesMural]', err);
        return null;
      })
    ));

    // Dispara as consultas independentes enquanto a equipe é carregada.
    // Assim, a busca de vendedores deixa de atrasar o início das demais.
    const pCargaBase = Promise.all([
      loadPlanos(),
      loadCategoriasPlanos(),
      loadAdicionais(),
      loadMetasFilial(_cache.mes.mesNum, _cache.mes.ano),
      loadMetasRenovCancel(_cache.mes.mesNum, _cache.mes.ano),
      loadVendas(_cache.semana.de, _cache.semana.ate),
      loadVendas(_cache.mes.de, _cache.mes.ate),
      loadVendasOutrasFiliais(_cache.mes.de, _cache.mes.ate),
      loadVendaMaisRecente(),
      loadVendas(semanaAnterior.de, semanaAnterior.ate),
      loadVendasOrigem(_cache.semana.de, _cache.semana.ate),
      loadVendasOrigem(semanaAnterior.de, semanaAnterior.ate),
      loadVendasOrigem(_cache.mes.de, _cache.mes.ate),
      promessaConfigSite,
      carregarConquistasGlobais().catch(err => {
        console.warn('[carregarConquistasGlobais]', err);
        return { lista: [], erro: true };
      }),
      pFechados,
      pFechadosOrigem,
      pRenovacoesFechadas,
    ]);
    const vendedores = await pVendedores;
    const vendedorIds = vendedores.map(v => v.id);
    const pMetas = loadMetas(_cache.mes.mesNum, _cache.mes.ano, vendedorIds);
    const [[planos, categoriasPlanos, adicionais, metasFilial, metasRenovCancel,
           vendasSemana, vendasMes, vendasFiliais, vendaMaisRecente, vendasSemanaAnterior,
           vendasOrigemSemana, vendasOrigemSemanaAnterior, vendasOrigemMes, configSite,
           conquistasGlobais, vendasFechados, vendasFechadosOrigem, renovacoesFechadas], metas] = await Promise.all([pCargaBase, pMetas]);
    if (versaoCarregamento !== _carregarDadosVersao) return;

    const [metasRenovacaoFilial, metasRenovacaoIndividual, renovacoesMes, renovacoesTotal, destaquesRenovacoes, ranksMensais] = await Promise.all([
      loadMetasRenovacaoFilial(_cache.mes.mesNum, _cache.mes.ano),
      loadMetasRenovacaoIndividual(_cache.mes.mesNum, _cache.mes.ano, vendedorIds),
      loadRenovacoesMensais(_cache.mes.mesNum, _cache.mes.ano),
      loadTotalRenovacoesPublico(_cache.mes.mesNum, _cache.mes.ano),
      loadDestaquesRenovacoesPublico(_cache.mes.mesNum, _cache.mes.ano),
      loadRankMensalFilial(_cache.mes.mesNum, _cache.mes.ano),
    ]);
    if (versaoCarregamento !== _carregarDadosVersao) return;

    _cache.vendedores = vendedores;
    _cache.planos = planos;
    _cache.categoriasPlanos = categoriasPlanos;
    _cache.adicionais = adicionais;
    _cache.metasFilial = metasFilial;
    _cache.metas = metas;
    _cache.metasRenovCancel = metasRenovCancel;
    _cache.metasRenovacaoFilial = metasRenovacaoFilial;
    _cache.metasRenovacaoIndividual = metasRenovacaoIndividual;
    _cache.renovacoesMes = renovacoesMes;
    _cache.renovacoesTotal = renovacoesTotal;
    _cache.destaquesRenovacoes = destaquesRenovacoes;
    _cache.ranksMensais = ranksMensais || [];
    _cache.vendasSemana = vendasSemana;
    _cache.vendasMes = vendasMes;
    _cache.vendasFiliais = vendasFiliais;
    _cache.vendaMaisRecente = vendaMaisRecente;
    _cache.vendasSemanaAnterior = vendasSemanaAnterior;
    _cache.vendasOrigemSemana = vendasOrigemSemana;
    _cache.vendasOrigemSemanaAnterior = vendasOrigemSemanaAnterior;
    _cache.vendasOrigemMes = vendasOrigemMes;
    _cache.conquistasGlobais = conquistasGlobais;
    _cache.destaquesAuto = mesesFechados.map((m, i) => {
      const destaqueMes = calcularDestaqueMes(
        m, vendasFechados[i], vendedores,
        vendasFechadosOrigem[i].filter(v => v.tipo === 'interno')
      );
      const renovacao = (renovacoesFechadas[i] || []).find(item => Number(item.posicao) === 1);
      if (renovacao) {
        const vendedor = vendedores.find(v => String(v.id) === String(renovacao.vendedor_id));
        destaqueMes.renovacao = {
          id: vendedor?.slug || renovacao.vendedor_id,
          nome: renovacao.vendedor_nome,
          foto_url: vendedor?.foto_url || null,
          vendas: Number(renovacao.quantidade || 0),
        };
      } else {
        destaqueMes.renovacao = null;
      }
      return destaqueMes;
    });
    _cache.configSite = configSite;
    if (!_temaPreview) popularAdmTema();

    // Atualizar formulários ADM com dados reais
    popularSelectVendedores(vendedores);
    popularSelectFiliais(filiais);
    popularSelectPlanos(planos, categoriasPlanos);
    renderTabelaPlanos(planos, categoriasPlanos);
    renderTabelaCategoriasPlanos(categoriasPlanos, planos);
    popularAdicionaisFormulario(adicionais);

    renderAll(_cache);
    if (typeof atualizarAcaoFechamentoRank === 'function') atualizarAcaoFechamentoRank();
    _dadosCarregados = true;
  } catch (err) {
    if (versaoCarregamento !== _carregarDadosVersao) return;
    console.error('[carregarDados] Erro ao carregar dados do Supabase:', err);
    showErrorBanner('Não foi possível carregar os dados. Verifique sua conexão e tente novamente.');
    _dadosCarregados = false;
    renderEstadoSemDados();
  }
}

// ── Popular selects do formulário ADM com dados do banco ─────────
function popularSelectVendedores(vendedores) {
  // Os formulários de vendas normais e de adicionais só oferecem a equipe
  // da filial atual. O formulário de vendas recebidas é preenchido à parte,
  // já dentro do ADM, com vendedores agrupados por regional. Celebrações e
  // Destaque do Mês também usam apenas a equipe da filial atual.
  const selects = [
    { id: 'venda-vendedor', tipo: 'id', placeholder: 'Selecione o vendedor' },
    { id: 'adic-vendedor', tipo: 'id', placeholder: 'Selecione o vendedor' },
    { id: 'cel-vendedor', tipo: 'slug', placeholder: 'Selecione o vendedor' },
    { id: 'dm-vendedor', tipo: 'slug', placeholder: 'Selecione o vendedor' },
  ];
  selects.forEach(({ id, tipo, placeholder }) => {
    const el = document.getElementById(id);
    if (!el) return;
    const val = el.value;
    el.replaceChildren(new Option(placeholder, ''));
    (vendedores || []).forEach(v => {
      if (tipo === 'slug' && v.participa_ranking === false) return;
      const option = new Option(
        `${v.nome} (${v.tipo === 'interno' ? 'Interno' : 'Externo'})`,
        tipo === 'slug' ? (v.slug || v.id) : v.id
      );
      if (v.slug) option.dataset.slug = v.slug;
      el.appendChild(option);
    });
    if (val) el.value = val;
  });
}

function contarPlanosVendidos(vendas = []) {
  const contagem = new Map();
  (vendas || []).forEach(venda => {
    const planoId = String(venda.plano_id ?? venda.planos?.id ?? '');
    const quantidade = venda.quantidade == null ? 1 : Number(venda.quantidade);
    if (planoId && Number.isFinite(quantidade) && quantidade > 0) {
      contagem.set(planoId, (contagem.get(planoId) || 0) + quantidade);
    }
  });
  return contagem;
}

function montarGruposSelectPlanos(planos, categorias, contagem) {
  const categoriasPorId = new Map((categorias || []).map(c => [String(c.id), c.nome]));
  const ativos = (planos || []).filter(p => p.ativo !== false);
  const gruposNormais = {};
  ativos.forEach(plano => {
    const grupo = categoriasPorId.get(String(plano.categoria_id)) || 'Sem categoria';
    if (!gruposNormais[grupo]) gruposNormais[grupo] = [];
    const vendasNoMes = contagem.get(String(plano.id)) || 0;
    gruposNormais[grupo].push({ ...plano, ...(vendasNoMes ? { vendasNoMes } : {}) });
  });

  const ordenarVelocidade = lista => lista.sort((a, b) => {
    const velocidadeA = Number(a.velocidade_mb) || Number(String(a.nome).match(/(\d+)\s*mb/i)?.[1]) || Infinity;
    const velocidadeB = Number(b.velocidade_mb) || Number(String(b.nome).match(/(\d+)\s*mb/i)?.[1]) || Infinity;
    return velocidadeA - velocidadeB || String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  });
  Object.values(gruposNormais).forEach(ordenarVelocidade);

  const grupos = {};
  Object.entries(gruposNormais).sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
    .forEach(([nome, lista]) => { grupos[nome] = lista; });
  return grupos;
}

function renderSelectPlanos(selectId, grupos) {
  const select = document.getElementById(selectId);
  if (!select) return;
  select.innerHTML = '<option value="">Selecione o plano</option>' +
    Object.entries(grupos).map(([grupo, planos]) =>
      `<optgroup label="${escapeHtmlText(grupo)}">${planos.map(plano =>
        `<option value="${escapeHtmlText(plano.id)}|${escapeHtmlText(plano.valor)}">${escapeHtmlText(rotuloPlanoComVelocidade(plano))}${plano.vendasNoMes ? ` — ${plano.vendasNoMes} venda${plano.vendasNoMes === 1 ? '' : 's'} no mês` : ''} — R$ ${Number(plano.valor).toFixed(2).replace('.', ',')}</option>`
      ).join('')}</optgroup>`
    ).join('');
  buildCustomSelectPanel(selectId, grupos);
}

function rotuloPlanoComVelocidade(plano) {
  const velocidade = plano?.eh_servico ? '' : (plano?.velocidade_mb ? ` ${plano.velocidade_mb} Mbps` : '');
  return `${plano?.nome || 'Plano'}${velocidade}`;
}

function popularSelectPlanos(planos, categorias = _cache.categoriasPlanos || []) {
  const filialIdAtual = Number(window.FILIAL_ATUAL_ID);
  const vendasDaFilial = [...(_cache.vendasMes || []), ...(_cache.vendasFiliais || [])];
  const contagemAtual = contarPlanosVendidos(vendasDaFilial);
  const gruposAtuais = montarGruposSelectPlanos(planos, categorias, contagemAtual);

  // Nova Venda segue a filial de destino escolhida (quando houver).
  const destinoSelecionado = Number(document.getElementById('venda-destino')?.value || filialIdAtual);
  const gruposNovaVenda = destinoSelecionado === filialIdAtual
    ? gruposAtuais
    : montarGruposSelectPlanos(planos, categorias, _maisVendidosCache.get(String(destinoSelecionado)) || new Map());

  renderSelectPlanos('venda-plano', gruposNovaVenda);
  // A venda recebida de outra filial sempre é contabilizada para a filial aberta.
  renderSelectPlanos('filial-plano', gruposAtuais);
}

async function atualizarMaisVendidosDaFilial(filialId) {
  const id = Number(filialId || window.FILIAL_ATUAL_ID);
  const seletor = document.getElementById('venda-plano');
  if (!seletor) return;
  const filialAtualId = Number(window.FILIAL_ATUAL_ID);
  const planos = _cache.planos || [];
  const categorias = _cache.categoriasPlanos || [];
  if (id === filialAtualId) {
    const contagem = contarPlanosVendidos([...(_cache.vendasMes || []), ...(_cache.vendasFiliais || [])]);
    renderSelectPlanos('venda-plano', montarGruposSelectPlanos(planos, categorias, contagem));
    return;
  }

  let contagem = _maisVendidosCache.get(String(id));
  if (!contagem) {
    if (!window.ADMIN_AUTENTICADO || !window._supabase || !_cache.mes) return;
    const de = _cache.mes.de;
    const ateExclusivo = fimDoDiaExclusivo(_cache.mes.ate);
    try {
      const [vendas, recebidas] = await Promise.all([
        carregarTodasPaginas(() => window._supabase.from('vendas_admin').select('id, plano_id')
          .eq('filial_destino_id', id).gte('data_venda', de).lt('data_venda', ateExclusivo)
          .order('data_venda', { ascending: false }).order('id', { ascending: false }), 'vendas da filial selecionada'),
        carregarTodasPaginas(() => window._supabase.from('vendas_outras_filiais_admin').select('id, plano_id, quantidade')
          .eq('filial_destino_id', id).gte('data_venda', de).lt('data_venda', ateExclusivo)
          .order('data_venda', { ascending: false }).order('id', { ascending: false }), 'vendas recebidas pela filial selecionada'),
      ]);
      contagem = contarPlanosVendidos([...vendas, ...recebidas]);
    } catch (error) {
      console.warn('[atualizarMaisVendidosDaFilial] Não foi possível obter o ranking da filial escolhida.', error);
      showToast('Não foi possível calcular os planos mais vendidos dessa filial. Tente novamente.', 'warning');
      return;
    }
    _maisVendidosCache.set(String(id), contagem);
  }

  // Evita uma consulta lenta trocar a lista depois que o usuário já escolheu outra filial.
  if (Number(document.getElementById('venda-destino')?.value || filialAtualId) !== id) return;
  renderSelectPlanos('venda-plano', montarGruposSelectPlanos(planos, categorias, contagem));
}

function renderTabelaPlanos(planos, categorias = _cache.categoriasPlanos || []) {
  const tbody = document.getElementById('planos-tbody');
  if (!tbody) return;

  const lista = Array.isArray(planos) ? planos : [];
  if (!lista.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">Nenhum plano encontrado no Supabase.</td></tr>';
    return;
  }

  const categoriasPorId = new Map((categorias || []).map(c => [String(c.id), c.nome]));
  const moeda = valor => {
    const numero = Number(valor);
    return Number.isFinite(numero)
      ? numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : '—';
  };

  tbody.replaceChildren();
  lista.forEach(plano => {
    const tr = document.createElement('tr');
    const ativo = plano.ativo !== false;
    const valores = [
      plano.nome || '—',
      plano.eh_servico ? 'Serviço' : (plano.velocidade_mb != null ? `${plano.velocidade_mb} Mbps` : '—'),
      moeda(plano.valor),
      categoriasPorId.get(String(plano.categoria_id)) || 'Sem categoria',
    ];
    valores.forEach(valor => {
      const td = document.createElement('td');
      td.textContent = String(valor);
      tr.appendChild(td);
    });

    const statusCell = document.createElement('td');
    const statusBadge = document.createElement('span');
    statusBadge.className = `adm-plano-status ${ativo ? 'is-ativo' : 'is-inativo'}`;
    statusBadge.textContent = ativo ? 'Ativo' : 'Inativo';
    statusCell.appendChild(statusBadge);
    tr.appendChild(statusCell);

    const actionsCell = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'adm-plano-actions';
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'adm-btn adm-btn-secondary adm-btn-inline adm-btn-small';
    editButton.textContent = 'Editar';
    editButton.addEventListener('click', () => editarPlanoCatalogo(plano.id));
    const statusButton = document.createElement('button');
    statusButton.type = 'button';
    statusButton.className = ativo
      ? 'adm-btn adm-btn-danger adm-btn-inline adm-btn-small'
      : 'adm-btn adm-btn-secondary adm-btn-inline adm-btn-small';
    statusButton.textContent = ativo ? 'Inativar' : 'Reativar';
    statusButton.addEventListener('click', () => alternarAtivoPlano(plano.id));
    actions.append(editButton, statusButton);
    actionsCell.appendChild(actions);
    tr.appendChild(actionsCell);
    tbody.appendChild(tr);
  });
}

function popularSelectCategoriasPlanos(categorias = _cache.categoriasPlanos || [], categoriaSelecionada = '') {
  const select = document.getElementById('adm-plano-categoria');
  if (!select) return;
  select.replaceChildren(new Option('Selecione a categoria', ''));
  if (window._erroLoadCategoriasPlanos && !categorias.length) {
    select.replaceChildren(new Option('Erro ao carregar categorias — verifique o Supabase', ''));
    return;
  }
  (categorias || []).filter(c => c.ativo !== false || String(c.id) === String(categoriaSelecionada)).forEach(c => {
    const option = new Option(`${c.nome}${c.ativo === false ? ' (inativa)' : ''}`, String(c.id));
    select.appendChild(option);
  });
  if (categoriaSelecionada) select.value = String(categoriaSelecionada);
}

function renderTabelaCategoriasPlanos(categorias = [], planos = _cache.planos || []) {
  const tbody = document.getElementById('categorias-planos-tbody');
  if (!tbody) return;
  if (!categorias.length) {
    const erro = String(window._erroLoadCategoriasPlanos || '').trim();
    const mensagem = erro
      ? `Falha ao carregar categorias do Supabase: ${escapeHtmlText(erro)}`
      : 'Nenhuma categoria cadastrada.';
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:${erro ? '#f87171' : 'var(--text-muted)'};">${mensagem}</td></tr>`;
    popularSelectCategoriasPlanos(categorias);
    return;
  }

  tbody.replaceChildren();
  categorias.forEach(categoria => {
    const vinculados = (planos || []).filter(p => String(p.categoria_id) === String(categoria.id));
    const tr = document.createElement('tr');
    [categoria.nome, String(vinculados.length)].forEach(valor => {
      const td = document.createElement('td');
      td.textContent = valor;
      tr.appendChild(td);
    });
    const statusCell = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `adm-plano-status ${categoria.ativo === false ? 'is-inativo' : 'is-ativo'}`;
    badge.textContent = categoria.ativo === false ? 'Inativa' : 'Ativa';
    statusCell.appendChild(badge);
    tr.appendChild(statusCell);

    const actionsCell = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'adm-plano-actions';
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'adm-btn adm-btn-secondary adm-btn-inline adm-btn-small';
    editButton.textContent = 'Renomear';
    editButton.addEventListener('click', () => editarCategoriaPlano(categoria.id));
    const statusButton = document.createElement('button');
    statusButton.type = 'button';
    statusButton.className = categoria.ativo === false
      ? 'adm-btn adm-btn-secondary adm-btn-inline adm-btn-small'
      : 'adm-btn adm-btn-danger adm-btn-inline adm-btn-small';
    statusButton.textContent = categoria.ativo === false ? 'Reativar' : 'Desativar';
    statusButton.addEventListener('click', () => alternarAtivoCategoriaPlano(categoria.id));
    actions.append(editButton, statusButton);
    actionsCell.appendChild(actions);
    tr.appendChild(actionsCell);
    tbody.appendChild(tr);
  });
  popularSelectCategoriasPlanos(categorias, document.getElementById('adm-plano-categoria')?.value);
}

function cancelarEdicaoCategoria() {
  const form = document.getElementById('adm-categoria-form');
  if (!form) return;
  form.reset();
  document.getElementById('adm-categoria-id').value = '';
  document.getElementById('adm-categoria-ativo').checked = true;
  document.getElementById('adm-categoria-submit').textContent = 'Criar categoria';
  document.getElementById('adm-categoria-cancelar').hidden = true;
}

function editarCategoriaPlano(id) {
  if (!ehSuperAdminAtual()) return showToast('Somente o superadministrador pode gerenciar categorias.', 'error');
  const categoria = (_cache.categoriasPlanos || []).find(c => String(c.id) === String(id));
  if (!categoria) return showToast('Não encontrei essa categoria no catálogo.', 'warning');
  document.getElementById('adm-categoria-id').value = String(categoria.id);
  document.getElementById('adm-categoria-nome').value = categoria.nome;
  document.getElementById('adm-categoria-ativo').checked = categoria.ativo !== false;
  document.getElementById('adm-categoria-submit').textContent = 'Salvar categoria';
  document.getElementById('adm-categoria-cancelar').hidden = false;
  document.getElementById('adm-categoria-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function salvarCategoriaPlano(event) {
  event?.preventDefault();
  if (!ehSuperAdminAtual() || !window._supabase) return showToast('Somente o superadministrador pode gerenciar categorias.', 'error');
  const id = document.getElementById('adm-categoria-id').value.trim();
  const nome = document.getElementById('adm-categoria-nome').value.trim().replace(/\s+/g, ' ');
  const ativo = document.getElementById('adm-categoria-ativo').checked;
  const duplicada = (_cache.categoriasPlanos || []).find(c => String(c.id) !== id && normalizarNomePlano(c.nome) === normalizarNomePlano(nome));
  if (!nome) return showToast('Informe o nome da categoria.', 'warning');
  if (duplicada) return showToast('Já existe uma categoria com esse nome.', 'warning');
  if (id && !ativo && (_cache.planos || []).some(p => String(p.categoria_id) === id && p.ativo !== false)) {
    return showToast('Antes de desativar esta categoria, mova ou inative todos os planos ativos vinculados a ela.', 'warning');
  }
  const submit = document.getElementById('adm-categoria-submit');
  const textoOriginal = submit.textContent;
  submit.disabled = true;
  submit.textContent = 'Salvando…';
  try {
    const requisicao = id
      ? window._supabase.from('categorias_planos').update({ nome, ativo }).eq('id', id)
      : window._supabase.from('categorias_planos').insert([{ nome, ativo }]);
    const { error } = await requisicao;
    if (error) throw error;
    cancelarEdicaoCategoria();
    await carregarDados();
    showToast(id ? 'Categoria atualizada.' : 'Categoria criada.', 'success');
  } catch (error) {
    console.error('[salvarCategoriaPlano]', error);
    showToast(error.message || 'Não foi possível salvar a categoria.', 'error');
  } finally {
    submit.disabled = false;
    if (!document.getElementById('adm-categoria-id').value) submit.textContent = textoOriginal === 'Salvar categoria' ? 'Criar categoria' : textoOriginal;
  }
}

async function alternarAtivoCategoriaPlano(id) {
  if (!ehSuperAdminAtual() || !window._supabase) return showToast('Somente o superadministrador pode gerenciar categorias.', 'error');
  const categoria = (_cache.categoriasPlanos || []).find(c => String(c.id) === String(id));
  if (!categoria) return showToast('Não encontrei essa categoria no catálogo.', 'warning');
  const novoAtivo = categoria.ativo === false;
  const planosAtivosVinculados = (_cache.planos || []).filter(p => String(p.categoria_id) === String(id) && p.ativo !== false);
  if (!novoAtivo && planosAtivosVinculados.length) {
    return showToast(`Esta categoria ainda possui ${planosAtivosVinculados.length} plano(s) ativo(s). Realoque ou inative esses planos antes de desativá-la.`, 'warning');
  }
  const acao = novoAtivo ? 'reativar' : 'desativar';
  if (!window.confirm(`Deseja ${acao} a categoria “${categoria.nome}”?`)) return;
  try {
    const { error } = await window._supabase.from('categorias_planos').update({ ativo: novoAtivo }).eq('id', id);
    if (error) throw error;
    await carregarDados();
    showToast(novoAtivo ? 'Categoria reativada.' : 'Categoria desativada.', 'success');
  } catch (error) {
    console.error('[alternarAtivoCategoriaPlano]', error);
    showToast(error.message || 'Não foi possível alterar a situação da categoria.', 'error');
  }
}

function normalizarNomePlano(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('pt-BR');
}

function cancelarEdicaoPlano() {
  const form = document.getElementById('adm-plano-form');
  if (!form) return;
  form.reset();
  document.getElementById('adm-plano-id').value = '';
  document.getElementById('adm-plano-ativo').checked = true;
  document.getElementById('adm-plano-servico').checked = false;
  atualizarCampoVelocidadePlano();
  popularSelectCategoriasPlanos(_cache.categoriasPlanos || []);
  document.getElementById('adm-plano-form-title').textContent = 'Cadastrar plano';
  document.getElementById('adm-plano-submit').textContent = 'Cadastrar plano';
  document.getElementById('adm-plano-cancelar').hidden = true;
}

function atualizarCampoVelocidadePlano() {
  const servico = document.getElementById('adm-plano-servico');
  const velocidade = document.getElementById('adm-plano-velocidade');
  if (!servico || !velocidade) return;
  velocidade.disabled = servico.checked;
  velocidade.required = !servico.checked;
  velocidade.placeholder = servico.checked ? 'Dispensada para plano de serviço' : 'Ex.: 500';
  if (servico.checked) velocidade.value = '';
}

function editarPlanoCatalogo(id) {
  if (!ehSuperAdminAtual()) {
    showToast('Somente o superadministrador pode editar planos.', 'error');
    return;
  }
  const plano = (_cache.planos || []).find(item => String(item.id) === String(id));
  if (!plano) {
    showToast('Não encontrei esse plano no catálogo atualizado.', 'warning');
    return;
  }

  document.getElementById('adm-plano-id').value = String(plano.id);
  document.getElementById('adm-plano-nome').value = plano.nome || '';
  document.getElementById('adm-plano-velocidade').value = plano.velocidade_mb ?? '';
  document.getElementById('adm-plano-servico').checked = plano.eh_servico === true;
  atualizarCampoVelocidadePlano();
  document.getElementById('adm-plano-valor').value = plano.valor ?? '';
  document.getElementById('adm-plano-ativo').checked = plano.ativo !== false;
  popularSelectCategoriasPlanos(_cache.categoriasPlanos || [], plano.categoria_id);
  document.getElementById('adm-plano-form-title').textContent = 'Editar plano';
  document.getElementById('adm-plano-submit').textContent = 'Salvar alterações';
  document.getElementById('adm-plano-cancelar').hidden = false;
  document.getElementById('adm-plano-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function salvarPlanoCatalogo(event) {
  event?.preventDefault();
  if (!ehSuperAdminAtual() || !window._supabase) {
    showToast('Somente o superadministrador pode cadastrar ou editar planos.', 'error');
    return;
  }

  const id = document.getElementById('adm-plano-id').value.trim();
  const nome = document.getElementById('adm-plano-nome').value.trim();
  const ehServico = document.getElementById('adm-plano-servico').checked;
  const velocidadeRaw = document.getElementById('adm-plano-velocidade').value;
  const velocidade = ehServico ? null : Number(velocidadeRaw);
  const valor = Number(document.getElementById('adm-plano-valor').value);
  const categoriaId = document.getElementById('adm-plano-categoria').value;
  const ativo = document.getElementById('adm-plano-ativo').checked;
  const submit = document.getElementById('adm-plano-submit');

  const categoria = (_cache.categoriasPlanos || []).find(c => String(c.id) === String(categoriaId));
  if (!nome || (!ehServico && (!Number.isInteger(velocidade) || velocidade < 1)) || !Number.isFinite(valor) || valor < 0 || !categoria) {
    showToast(`Informe nome, ${ehServico ? '' : 'velocidade, '}um valor mensal igual ou maior que zero e uma categoria válida.`, 'warning');
    return;
  }
  if (categoria.ativo === false && String((_cache.planos || []).find(p => String(p.id) === id)?.categoria_id) !== String(categoria.id)) {
    showToast('Selecione uma categoria ativa para cadastrar ou mover este plano.', 'warning');
    return;
  }

  const nomeNormalizado = normalizarNomePlano(nome);
  const duplicado = (_cache.planos || []).find(plano =>
    String(plano.id) !== id &&
    normalizarNomePlano(plano.nome) === nomeNormalizado &&
    Boolean(plano.eh_servico) === ehServico && (ehServico || Number(plano.velocidade_mb) === velocidade)
  );
  if (duplicado) {
    showToast(
      duplicado.ativo === false
        ? 'Já existe um plano inativo com esse nome e tipo. Edite-o e reative-o para evitar duplicidade.'
        : 'Já existe um plano com esse nome e tipo no catálogo.',
      'warning'
    );
    return;
  }

  const payload = { nome, velocidade_mb: velocidade, eh_servico: ehServico, valor, ativo, categoria_id: Number(categoriaId) };
  const textoOriginal = submit.textContent;
  submit.disabled = true;
  submit.textContent = id ? 'Salvando…' : 'Cadastrando…';
  try {
    const requisicao = id
      ? window._supabase.from('planos').update(payload).eq('id', id)
      : window._supabase.from('planos').insert([payload]);
    const { error } = await requisicao;
    if (error) throw error;

    cancelarEdicaoPlano();
    await carregarDados();
    showToast(id ? 'Plano atualizado no catálogo.' : 'Plano cadastrado no catálogo.', 'success');
  } catch (error) {
    console.error('[salvarPlanoCatalogo]', error);
    showToast(error.message || 'Não foi possível salvar o plano.', 'error');
  } finally {
    submit.disabled = false;
    if (document.getElementById('adm-plano-id').value) {
      submit.textContent = 'Salvar alterações';
    } else {
      submit.textContent = textoOriginal === 'Salvar alterações' ? 'Cadastrar plano' : textoOriginal;
    }
  }
}

async function alternarAtivoPlano(id) {
  if (!ehSuperAdminAtual() || !window._supabase) {
    showToast('Somente o superadministrador pode alterar a situação dos planos.', 'error');
    return;
  }
  const plano = (_cache.planos || []).find(item => String(item.id) === String(id));
  if (!plano) {
    showToast('Não encontrei esse plano no catálogo atualizado.', 'warning');
    return;
  }
  const novoAtivo = plano.ativo === false;
  const acao = novoAtivo ? 'reativar' : 'inativar';
  if (!window.confirm(`Deseja ${acao} “${rotuloPlanoComVelocidade(plano)}”? ${novoAtivo ? 'Ele voltará a aparecer nas novas vendas.' : 'Ele deixará de aparecer nas novas vendas, e as vendas antigas serão preservadas.'}`)) return;

  try {
    const { error } = await window._supabase
      .from('planos')
      .update({ ativo: novoAtivo })
      .eq('id', id);
    if (error) throw error;
    await carregarDados();
    showToast(novoAtivo ? 'Plano reativado para novas vendas.' : 'Plano inativado; vendas antigas preservadas.', 'success');
  } catch (error) {
    console.error('[alternarAtivoPlano]', error);
    showToast(error.message || 'Não foi possível alterar a situação do plano.', 'error');
  }
}

function popularAdicionaisFormulario(adicionais) {
  // Formulário Nova Venda e Formulário Outras Filiais — cada checkbox
  // precisa do "name" exato que os handlers leem via querySelectorAll.
  const grids = [
    { gridId: 'adicionais-check-venda', prefix: 'ad-', nameAttr: 'adicionais', onchange: 'calcularTotal()' },
    { gridId: 'adicionais-check-filial', prefix: 'fad-', nameAttr: 'filial-adicionais', onchange: 'calcularTotalFilial()' },
  ];
  grids.forEach(({ gridId, prefix, nameAttr, onchange }) => {
    const el = document.getElementById(gridId);
    if (!el) return;
    if (!adicionais || adicionais.length === 0) {
      el.innerHTML = '<div style="color:var(--text-muted);font-size:0.8rem;">Nenhum adicional cadastrado.</div>';
      return;
    }
    el.innerHTML = adicionais.map(a => `
      <div class="adm-adicional-item">
        <input type="checkbox" id="${prefix}${a.id}" name="${nameAttr}" value="${a.id}|${a.valor}" onchange="${onchange}">
        <div>
          <label for="${prefix}${a.id}">${a.nome}</label>
          <div class="adm-adicional-price">R$ ${Number(a.valor).toFixed(2).replace('.',',')} /mês</div>
        </div>
      </div>`).join('');
  });

  // Tabela de catálogo em "Adicionais" (dados reais, não hard-coded)
  const tbody = document.getElementById('adm-adicionais-tbody');
  if (tbody) {
    tbody.innerHTML = (adicionais && adicionais.length)
      ? adicionais.map(a => `<tr>
          <td>${a.nome}</td>
          <td>R$ ${Number(a.valor).toFixed(2).replace('.',',')}</td>
          <td>❌ Não</td>
          <td>Entra no valor financeiro</td>
        </tr>`).join('')
      : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">Nenhum adicional cadastrado no banco.</td></tr>';
  }

  // Select "Produto adicional" do formulário de Adicional Avulso
  const selProduto = document.getElementById('adic-produto');
  if (selProduto) {
    selProduto.innerHTML = '<option value="">Selecione o produto</option>' +
      (adicionais || []).map(a => `<option value="${a.id}" data-valor="${a.valor}">${a.nome} — R$ ${Number(a.valor).toFixed(2).replace('.',',')}</option>`).join('');
  }
}

// Ao escolher o produto no formulário de Adicional Avulso, preenche
// automaticamente o valor unitário com o preço atual do catálogo
// (o vendedor ainda pode ajustar manualmente antes de salvar).
function preencherValorAdicional() {
  const sel = document.getElementById('adic-produto');
  const valorEl = document.getElementById('adic-valor');
  if (!sel || !valorEl) return;
  const opt = sel.selectedOptions[0];
  if (opt && opt.dataset.valor) valorEl.value = opt.dataset.valor;
}

// ================================================================
// DROPDOWN CUSTOMIZADO DO CAMPO "PLANO" — só camada visual.
// O <select> real por trás (escondido) continua sendo a única fonte
// de verdade do valor: quem lê/valida/envia o formulário nunca muda,
// só a forma como o usuário escolhe a opção fica mais bonita.
// ================================================================

// Monta o painel visual a partir do MESMO agrupamento (grupos) que já
// é usado para montar o <select> real — nenhum dado novo é calculado.
function buildCustomSelectPanel(selectId, grupos) {
  const panel = document.getElementById(selectId + '-panel');
  if (!panel) return;
  const planos = Object.values(grupos).flat();
  panel.innerHTML = `
    <div class="custom-select-search-wrap">
      <input type="search" class="custom-select-search" placeholder="Buscar plano, velocidade ou preço…" aria-label="Buscar plano por nome, velocidade ou preço" autocomplete="off">
      <span class="custom-select-result-count" aria-live="polite">${planos.length} planos</span>
    </div>
    <div class="custom-select-no-results" hidden>Nenhum plano encontrado. Tente outro termo.</div>
    ${Object.entries(grupos).map(([g, ps]) => `
      <div class="custom-select-group">
        <div class="custom-select-group-label">${escapeHtmlText(g)}</div>
        ${ps.map(p => {
      const value = `${p.id}|${p.valor}`;
      const label = `${rotuloPlanoComVelocidade(p)}${p.vendasNoMes ? ` — ${p.vendasNoMes} venda${p.vendasNoMes === 1 ? '' : 's'} no mês` : ''}`;
      const priceLabel = 'R$ ' + Number(p.valor).toFixed(2).replace('.', ',');
      const busca = `${g} ${rotuloPlanoComVelocidade(p)} ${p.valor} ${priceLabel}`;
      return `<div class="custom-select-option" data-value="${escapeHtmlText(value)}" data-label="${escapeHtmlText(`${label} — ${priceLabel}`)}" data-search="${escapeHtmlText(busca)}">
        <span>${escapeHtmlText(label)}</span><span class="csopt-price">${escapeHtmlText(priceLabel)}</span>
      </div>`;
        }).join('')}
      </div>
    `).join('')}`;
  // garante que o botão volte a mostrar o placeholder quando os
  // planos são recarregados (ex.: depois de registrar uma venda)
  const trigger = document.getElementById(selectId + '-trigger');
  if (trigger) {
    const valueEl = trigger.querySelector('.custom-select-value');
    valueEl.textContent = 'Selecione o plano';
    valueEl.classList.add('placeholder');
  }
}

// Aplica a escolha feita no dropdown visual de volta no <select> real
// (dispara 'change' pra continuar acionando calcularTotal()/
// calcularTotalFilial(), exatamente como já acontecia antes).
function customSelectPick(selectId, value, label) {
  const sel = document.getElementById(selectId);
  const wrap = document.getElementById(selectId + '-custom');
  if (!sel || !wrap) return;
  sel.value = value;
  sel.dispatchEvent(new Event('change'));
  const valueEl = wrap.querySelector('.custom-select-value');
  valueEl.textContent = label;
  valueEl.classList.remove('placeholder');
  wrap.querySelectorAll('.custom-select-option').forEach(o => {
    o.classList.toggle('selected', o.dataset.value === value);
  });
  wrap.classList.remove('open');
}

// Um único listener cuida de abrir/fechar/escolher em qualquer
// dropdown customizado da página (hoje só os de plano, mas serve
// para qualquer outro que venha a usar essa mesma estrutura).
document.addEventListener('click', (e) => {
  const opt = e.target.closest('.custom-select-option');
  if (opt) {
    const wrap = opt.closest('.custom-select');
    customSelectPick(wrap.dataset.for, opt.dataset.value, opt.dataset.label);
    return;
  }
  const trigger = e.target.closest('.custom-select-trigger');
  if (trigger) {
    const wrap = trigger.closest('.custom-select');
    const isOpen = wrap.classList.contains('open');
    document.querySelectorAll('.custom-select.open').forEach(w => w.classList.remove('open'));
    if (!isOpen) wrap.classList.add('open');
    if (!isOpen) {
      const rect = trigger.getBoundingClientRect();
      const espacoAbaixo = window.innerHeight - rect.bottom - 20;
      const espacoAcima = rect.top - 20;
      const abrirAcima = espacoAbaixo < 260 && espacoAcima > espacoAbaixo;
      wrap.classList.toggle('opens-up', abrirAcima);
      wrap.style.setProperty('--custom-select-max-height', `${Math.max(120, Math.min(300, abrirAcima ? espacoAcima : espacoAbaixo) - 12)}px`);
      const busca = wrap.querySelector('.custom-select-search');
      if (busca) {
        busca.value = '';
        busca.dispatchEvent(new Event('input', { bubbles: true }));
        setTimeout(() => busca.focus(), 0);
      }
    }
    return;
  }
  document.querySelectorAll('.custom-select.open').forEach(wrap => {
    if (!wrap.contains(e.target)) wrap.classList.remove('open');
  });
});

document.addEventListener('input', event => {
  const busca = event.target.closest('.custom-select-search');
  if (!busca) return;
  const panel = busca.closest('.custom-select-panel');
  const termo = busca.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  let encontrados = 0;
  panel.querySelectorAll('.custom-select-group').forEach(grupo => {
    let visiveisNoGrupo = 0;
    grupo.querySelectorAll('.custom-select-option').forEach(opcao => {
      const texto = String(opcao.dataset.search || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
      const visivel = !termo || texto.includes(termo);
      opcao.hidden = !visivel;
      if (visivel) visiveisNoGrupo++;
    });
    grupo.hidden = visiveisNoGrupo === 0;
    encontrados += visiveisNoGrupo;
  });
  const contador = panel.querySelector('.custom-select-result-count');
  const vazio = panel.querySelector('.custom-select-no-results');
  if (contador) contador.textContent = `${encontrados} plano${encontrados === 1 ? '' : 's'}`;
  if (vazio) vazio.hidden = encontrados > 0;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('.custom-select.open').forEach(w => w.classList.remove('open'));
});

function isVendaRecebidaDeOutraFilial(venda) {
  return venda?.filial_origem_id != null && venda?.filial_destino_id != null &&
    Number(venda.filial_origem_id) !== Number(venda.filial_destino_id);
}

function popularSelectFiliais(filiais) {
  const el = document.getElementById('filial-origem');
  if (el) {
    el.innerHTML = '<option value="">Selecione a filial</option>' +
      filiais.filter(f => Number(f.id) !== Number(window.FILIAL_ATUAL_ID) && f.ativo !== false)
        .map(f => `<option value="${f.id}">${f.nome}</option>`).join('');
  }

  const destinoEl = document.getElementById('venda-destino');
  const destinoCampo = document.getElementById('venda-destino-field');
  if (destinoEl && destinoCampo) {
    const adminAutenticado = window.ADMIN_AUTENTICADO === true;
    destinoCampo.hidden = !adminAutenticado;
    destinoEl.replaceChildren(new Option('Selecione a filial de destino', ''));
    (filiais || []).filter(f => f.ativo !== false).forEach(f => {
      destinoEl.add(new Option(f.nome, String(f.id)));
    });
    // Todos os administradores autenticados podem escolher uma filial ativa;
    // a filial aberta permanece como padrão para não mudar o fluxo atual.
    destinoEl.value = String(window.FILIAL_ATUAL_ID || '');
    destinoEl.required = adminAutenticado;
    destinoEl.onchange = () => atualizarMaisVendidosDaFilial(destinoEl.value);
  }

  const data = document.getElementById('filial-data');
  if (data && !data.value) {
    const hoje = new Date();
    data.value = [hoje.getFullYear(), String(hoje.getMonth() + 1).padStart(2, '0'), String(hoje.getDate()).padStart(2, '0')].join('-');
  }
}

function calcularEvolucaoSemana(vendasSemana, vendasOrigemSemana, vendasFiliais, semana) {
  const diasLabels = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
  const diasContagem = new Array(7).fill(0);
  const indiceDoDia = data => {
    const dataStr = String(data || '').slice(0, 10);
    const date = new Date(dataStr + 'T12:00:00');
    if (Number.isNaN(date.getTime())) return -1;
    return date.getDay() === 0 ? 6 : date.getDay() - 1;
  };

  (vendasSemana || []).forEach(v => {
    if (isVendaRecebidaDeOutraFilial(v) && v.vendedor_id != null) return;
    const idx = indiceDoDia(v.data_venda);
    if (idx >= 0) diasContagem[idx]++;
  });
  (vendasOrigemSemana || []).forEach(v => {
    const idx = indiceDoDia(v.dia);
    if (idx >= 0) diasContagem[idx] += Number(v.vendas || 0);
  });
  (vendasFiliais || []).forEach(v => {
    const dataStr = dataLocalStr(v.data_venda);
    if (!dataNoPeriodo(v.data_venda, semana.de, semana.ate)) return;
    const idx = indiceDoDia(dataStr);
    if (idx >= 0) diasContagem[idx] += Number(v.quantidade || 1);
  });
  return diasLabels.map((dia, i) => ({ dia, vendas: diasContagem[i] }));
}

function calcularSemanaDashboard(offset) {
  const semanaAtual = _cache.semana || calcularPeriodoSemana();
  const inicio = new Date(semanaAtual.inicio);
  inicio.setDate(inicio.getDate() + (Number(offset) || 0) * 7);
  inicio.setHours(0, 0, 0, 0);
  const fim = new Date(inicio);
  fim.setDate(fim.getDate() + 6);
  fim.setHours(23, 59, 59, 999);
  const fmt = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const labelDia = d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return {
    de: fmt(inicio), ate: fmt(fim), inicio, fim,
    label: `${labelDia(inicio)} a ${labelDia(fim)}`,
    diasLabels: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'],
  };
}

function renderAdmSemana(dias, semana) {
  const range = document.getElementById('dash-week-range');
  if (range) range.textContent = semana?.label ? `De ${semana.label}` : 'Semana atual';
  const next = document.getElementById('dash-week-next');
  if (next) next.disabled = _dashSemanaOffset >= 0;

  const barrasSemana = document.getElementById('dash-week-bars');
  if (!barrasSemana) return;
  barrasSemana.setAttribute('aria-label', semana?.label ? `Vendas por dia na semana de ${semana.label}` : 'Vendas por dia nesta semana');
  const dados = dias || [];
  const maiorDia = Math.max(1, ...dados.map(item => Number(item.vendas) || 0));
  const fragmento = document.createDocumentFragment();
  dados.forEach(item => {
    const quantidade = Math.max(0, Number(item.vendas) || 0);
    const coluna = document.createElement('div');
    coluna.className = 'adm-dashboard-day';
    coluna.setAttribute('role', 'group');
    coluna.setAttribute('aria-label', `${item.dia}: ${quantidade} ${quantidade === 1 ? 'venda' : 'vendas'}`);

    const valor = document.createElement('span');
    valor.className = 'adm-dashboard-day-value';
    valor.textContent = String(quantidade);
    const trilho = document.createElement('div');
    trilho.className = 'adm-dashboard-day-track';
    trilho.setAttribute('aria-hidden', 'true');
    const preenchimento = document.createElement('span');
    preenchimento.style.height = `${quantidade ? Math.max(8, (quantidade / maiorDia) * 100) : 3}%`;
    trilho.appendChild(preenchimento);
    const nomeDia = document.createElement('span');
    nomeDia.className = 'adm-dashboard-day-label';
    nomeDia.textContent = item.dia;
    coluna.append(valor, trilho, nomeDia);
    fragmento.appendChild(coluna);
  });
  barrasSemana.replaceChildren(fragmento);
}

async function navegarSemanaAdm(direcao) {
  const offset = Math.min(0, _dashSemanaOffset + (Number(direcao) || 0));
  if (offset === _dashSemanaOffset || !_ultimoProcessado) return;
  _dashSemanaOffset = offset;
  const requestId = ++_dashSemanaRequestId;
  const anterior = document.querySelector('.adm-dashboard-week-arrow[aria-label="Semana anterior"]');
  const proxima = document.getElementById('dash-week-next');
  const barras = document.getElementById('dash-week-bars');
  if (anterior) anterior.disabled = true;
  if (proxima) proxima.disabled = true;
  if (barras) barras.setAttribute('aria-busy', 'true');

  try {
    if (offset === 0) {
      _dashSemanaSelecionada = { periodo: _ultimoProcessado.semana, dias: _ultimoProcessado.evolucaoSemana || [] };
    } else {
      const periodo = calcularSemanaDashboard(offset);
      const [vendas, origem, outrasFiliais] = await Promise.all([
        loadVendas(periodo.de, periodo.ate),
        loadVendasOrigem(periodo.de, periodo.ate),
        loadVendasOutrasFiliais(periodo.de, periodo.ate),
      ]);
      if (requestId !== _dashSemanaRequestId) return;
      _dashSemanaSelecionada = {
        periodo,
        dias: calcularEvolucaoSemana(vendas, origem, outrasFiliais, periodo),
      };
    }
    if (requestId === _dashSemanaRequestId) renderAdmSemana(_dashSemanaSelecionada.dias, _dashSemanaSelecionada.periodo);
  } catch (error) {
    console.error('[navegarSemanaAdm]', error);
    _dashSemanaOffset = Math.min(0, _dashSemanaOffset - (Number(direcao) || 0));
    if (requestId === _dashSemanaRequestId) showToast('Não foi possível carregar as vendas dessa semana.', 'error');
  } finally {
    if (requestId === _dashSemanaRequestId) {
      if (anterior) anterior.disabled = false;
      if (proxima) proxima.disabled = _dashSemanaOffset >= 0;
      if (barras) barras.removeAttribute('aria-busy');
    }
  }
}

// ── Processar dados para renderização ────────────────────────────
function processarDadosParaRender(cache) {
  if (!cache) return null;
  const { vendasSemana, vendasMes, vendasFiliais, vendaMaisRecente,
          semana, mes, metasFilial, metas, metasRenovCancel, vendedores, planos, vendasSemanaAnterior,
          vendasOrigemSemana = [], vendasOrigemSemanaAnterior = [], vendasOrigemMes = [] } = cache;

  // Meta individual de cada vendedor, buscada da tabela metas (mes/ano/vendedor_id).
  // Internos usam a faixa M3 (base) para o cálculo de % e ritmo;
  // externos usam meta_vendas. Nunca inventa um número — se a linha
  // não existir no banco, fica sem meta (null) e a UI mostra "—".
  const metaPorVendedor = (vendedorId, tipo) => {
    const linha = (metas || []).find(m => m.vendedor_id === vendedorId);
    if (!linha) return null;
    return tipo === 'interno' ? (linha.meta_m3 || null) : (linha.meta_vendas || null);
  };

  // Contagem de vendas da semana anterior por vendedor — usada só
  // para calcular a evolução real (sem inventar nenhum número).
  // Aplica a mesma regra de fora_filial usada na contagem da semana
  // atual, para a comparação (evolução) ficar consistente.
  const tipoPorVendedor = {};
  (vendedores || []).forEach(v => { tipoPorVendedor[v.id] = v.tipo; });
  const vendedoresExternosIds = new Set((vendedores || [])
    .filter(v => v.tipo === 'externo')
    .map(v => String(v.id)));
  const isVendaInterregionalComVendedor = v => isVendaRecebidaDeOutraFilial(v)
    && v.vendedor_id != null;
  const isVendaExternaRecebidaDeOutraFilial = v => isVendaRecebidaDeOutraFilial(v)
    && vendedoresExternosIds.has(String(v.vendedor_id));
  const contarVendasPorVendedor = (vendas) => {
    const mapa = {};
    (vendas || []).forEach(v => {
      if (tipoPorVendedor[v.vendedor_id] === 'externo' && (v.fora_filial === true || isVendaRecebidaDeOutraFilial(v))) return;
      mapa[v.vendedor_id] = (mapa[v.vendedor_id] || 0) + 1;
    });
    return mapa;
  };
  const contagemSemanaAnterior = contarVendasPorVendedor(vendasSemanaAnterior);

  // Agrupar vendas por vendedor para os pódios
  const agruparPorVendedor = (vendas, vendedoresFiltro) => {
    const mapa = {};
    vendedoresFiltro.forEach(v => {
      mapa[v.id] = {
        id: v.id, slug: v.slug || v.id, nome: v.nome, tipo: v.tipo,
        foto_url: v.foto_url || null,
        vendas: 0, valor: 0, meta: metaPorVendedor(v.id, v.tipo),
        evolucao: 0, // preenchido abaixo, após contar as vendas da semana atual
      };
    });
    vendas.forEach(v => {
      if (mapa[v.vendedor_id]) {
        // Venda externa "fora da filial" não conta para a meta
        // individual/semanal do vendedor externo (mas continua
        // existindo no banco normalmente — só não entra nesta contagem).
        if (mapa[v.vendedor_id].tipo === 'externo' && (v.fora_filial === true || isVendaRecebidaDeOutraFilial(v))) return;
        mapa[v.vendedor_id].vendas += 1;
        mapa[v.vendedor_id].valor += Number(v.valor || 0);
      }
    });
    // evolução real = vendas desta semana - vendas da semana anterior
    Object.values(mapa).forEach(e => {
      e.evolucao = e.vendas - (contagemSemanaAnterior[e.id] || 0);
    });
    return Object.values(mapa);
  };

  const vendedoresDoRanking = vendedores.filter(v => v.participa_ranking !== false);
  const internos = vendedoresDoRanking.filter(v => v.tipo === 'interno');
  const externos = vendedoresDoRanking.filter(v => v.tipo === 'externo');

  const extSem = agruparPorVendedor(vendasSemana, externos);
  const intSem = agruparPorVendedor(vendasSemana, internos);
  const extMes = agruparPorVendedor(vendasMes, externos);
  const intMes = agruparPorVendedor(vendasMes, internos);

  // Vendas interregionais entram no semanal da filial de origem para ambos
  // os tipos. Na meta individual mensal, o crédito adicional é só do interno.
  const agregarVendasOrigemPorVendedor = vendas => {
    const mapa = new Map();
    vendas.forEach(v => {
      const id = Number(v.vendedor_id);
      const atual = mapa.get(id) || { vendas: 0, valor: 0 };
      atual.vendas += Number(v.vendas || 0);
      atual.valor += Number(v.valor || 0);
      mapa.set(id, atual);
    });
    return mapa;
  };
  const agregarOrigemDoTipo = (vendas, tipo) => agregarVendasOrigemPorVendedor(
    (vendas || []).filter(v => v.tipo === tipo)
  );
  const atualizarRankingSemanalDaOrigem = (ranking, tipo) => {
    const atualPorId = agregarOrigemDoTipo(vendasOrigemSemana, tipo);
    const anteriorPorId = agregarOrigemDoTipo(vendasOrigemSemanaAnterior, tipo);
    ranking.forEach(v => {
      const atual = atualPorId.get(Number(v.id));
      const anterior = anteriorPorId.get(Number(v.id));
      if (atual) {
        v.vendas += atual.vendas;
        v.valor += atual.valor;
      }
      v.evolucao += Number(atual?.vendas || 0) - Number(anterior?.vendas || 0);
    });
  };
  atualizarRankingSemanalDaOrigem(extSem, 'externo');
  atualizarRankingSemanalDaOrigem(intSem, 'interno');
  const vendasOrigemInternosPorId = agregarOrigemDoTipo(vendasOrigemMes, 'interno');
  intMes.forEach(v => {
    const adicionais = vendasOrigemInternosPorId.get(Number(v.id));
    if (!adicionais) return;
    v.vendas += adicionais.vendas;
    v.valor += adicionais.valor;
  });

  // Evolução semanal (vendas por dia da semana) — usa exclusivamente
  // as vendas reais da semana atual (vendasSemana), sem depender de metas.
  const evolucaoSemana = calcularEvolucaoSemana(vendasSemana, vendasOrigemSemana, vendasFiliais, semana);

  // Vendas por plano seguem o mesmo escopo do total usado na meta mensal:
  // vendas fora da filial ficam separadas; vendas recebidas são incluídas.
  const CORES_PLANOS = [corTema('--accent', '#21d9ff'), corTema('--accent2', '#7c5cff'), '#ffc94d','#ff5f6e','#34d399','#f97316','#a78bfa','#fb7185'];
  const planosMapa = new Map();
  const registrarPlano = (v, quantidade = 1) => {
    const planoId = v.plano_id;
    const planoInfo = (planos || []).find(p => String(p.id) === String(planoId));
    const nomeBase = v.planos?.nome || v.plano_nome || (planoId != null ? `Plano ${planoId}` : 'Plano não identificado');
    const velocidade = planoInfo?.velocidade_mb || v.velocidade_mb || null;
    const planoNome = velocidade ? `${nomeBase} ${velocidade} Mbps` : nomeBase;
    const chave = planoId != null ? String(planoId) : `sem-plano:${String(planoNome).trim().toLocaleLowerCase('pt-BR')}`;
    const item = planosMapa.get(chave) || { nome: planoNome, vendas: 0 };
    item.vendas += Number(quantidade || 0);
    planosMapa.set(chave, item);
  };
  (vendasMes || []).filter(v => v.fora_filial !== true).forEach(v => registrarPlano(v));
  // Vendas recebidas de outras filiais contam para a meta e para a
  // distribuição por plano, usando a quantidade do registro recebido.
  (vendasFiliais || []).forEach(v => registrarPlano(v, Number(v.quantidade || 1)));
  const vendasPorPlano = [...planosMapa.values()]
    .sort((a, b) => b.vendas - a.vendas || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((p, i) => ({ ...p, cor: CORES_PLANOS[i % CORES_PLANOS.length] }));
  const vendasForaFilialMes = (vendasMes || []).filter(v => v.fora_filial === true).length;

  // Totais mensais — meta GLOBAL da filial: vendas fora da filial
  // (de qualquer tipo de vendedor) NÃO contam aqui (diferente da
  // semana, onde contam — ver totalSemana abaixo). Vendas de OUTRAS
  // filiais registradas PARA a nossa (vendasFiliais) somam aqui pela
  // quantidade de cada registro — mas nunca entram em ranking, líder,
  // meta individual ou evolução individual (permanecem à parte).
  const vendasOutrasFiliaisMes = (vendasFiliais || [])
    .reduce((s, v) => s + Number(v.quantidade || 1), 0);
  const totalMes = vendasMes.filter(v => v.fora_filial !== true).length + vendasOutrasFiliaisMes;

  const vendasOutrasFiliaisSemana = (vendasFiliais || [])
    .filter(v => {
      const dataStr = dataLocalStr(v.data_venda);
      return dataNoPeriodo(v.data_venda, semana.de, semana.ate);
    })
    .reduce((s, v) => s + Number(v.quantidade || 1), 0);
  // Vendas entre regionais com vendedor contam no mês do destino, mas na
  // semana ficam na filial de origem do vendedor. Vendas de outras filiais
  // sem vendedor seguem na contagem da filial destino.
  const vendasRecebidasSemana = vendasSemana.filter(isVendaInterregionalComVendedor).length;
  const vendasOrigemSemanaTotal = (vendasOrigemSemana || [])
    .reduce((s, v) => s + Number(v.vendas || 0), 0);
  const totalSemana = vendasSemana.length - vendasRecebidasSemana
    + vendasOutrasFiliaisSemana + vendasOrigemSemanaTotal;
  const progressoMetaMensal = obterProgressoMetaMensalFilial(totalMes, metasFilial);
  const metaGlobal = progressoMetaMensal?.meta || null; // sem fallback fictício
  const pctMensal = progressoMetaMensal?.percentual || 0;
  // O ranking mensal também credita aos vendedores internos as vendas
  // interregionais feitas por eles (somadas em intMes acima). Use os mesmos
  // totais exibidos na classificação para que o ranking do ADM e o card
  // "Líder do mês" não divergirem do ranking mensal principal.
  const rankingMes = [...extMes, ...intMes]
    .map(v => ({ vendedor_id: v.id, nome: v.nome, slug: v.slug, vendas: v.vendas, valor: v.valor }))
    .sort((a, b) => b.vendas - a.vendas || b.valor - a.valor);
  const lider = rankingMes[0]?.nome || '—';

  // Venda mais recente
  let vendaRecenteLabel = '—';
  if (vendaMaisRecente) {
    const d = new Date(vendaMaisRecente.data_venda);
    vendaRecenteLabel = `${vendaMaisRecente.vendedores?.nome || '—'} — ${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit'})}`;
  }

  // Calcular destaques da semana automaticamente
  const todasSemana = [...extSem, ...intSem];
  const liderExternoSem = extSem.sort((a,b) => (b.vendas - a.vendas) || ((b.valor||0) - (a.valor||0)))[0];
  const liderInternoSem = intSem.sort((a,b) => (b.vendas - a.vendas) || ((b.valor||0) - (a.valor||0)))[0];
  const maiorEvolucao = todasSemana.reduce((a, b) => (b.vendas || 0) > (a.vendas || 0) ? b : a, todasSemana[0] || {});
  const todasMensal = [...extMes, ...intMes];
  const calcularProgressoMetaIndividual = vendedor => {
    if (vendedor.tipo === 'interno') {
      const linha = (metas || []).find(m => String(m.vendedor_id) === String(vendedor.id));
      const niveis = [
        { label: 'M3', meta: Number(linha?.meta_m3) },
        { label: 'M2', meta: Number(linha?.meta_m2) },
        { label: 'M1', meta: Number(linha?.meta_m1) },
      ].filter(n => Number.isFinite(n.meta) && n.meta > 0).sort((a, b) => a.meta - b.meta);
      if (!niveis.length) return null;
      const proxima = niveis.find(n => Number(vendedor.vendas || 0) < n.meta) || niveis[niveis.length - 1];
      return { pctMetaAtual: (Number(vendedor.vendas || 0) / proxima.meta) * 100, metaAlvoLabel: proxima.label };
    }
    const meta = Number(vendedor.meta);
    if (!Number.isFinite(meta) || meta <= 0) return null;
    return { pctMetaAtual: (Number(vendedor.vendas || 0) / meta) * 100, metaAlvoLabel: 'meta' };
  };
  const mensalComProgressoMeta = todasMensal
    .map(v => {
      const progresso = calcularProgressoMetaIndividual(v);
      return progresso ? { ...v, ...progresso } : null;
    })
    .filter(v => v && Number.isFinite(v.pctMetaAtual));
  const maiorPct = mensalComProgressoMeta.sort((a, b) =>
    (b.pctMetaAtual - a.pctMetaAtual) || (Number(b.vendas || 0) - Number(a.vendas || 0)) || (Number(b.valor || 0) - Number(a.valor || 0))
  )[0] || {};

  return {
    extSem, intSem, extMes, intMes,
    totalSemana, totalMes, pctMensal, progressoMetaMensal, metaGlobal, lider,
    evolucaoSemana, vendasPorPlano, vendasForaFilialMes,
    metasFilial, metasRenovCancel, semana, mes,
    liderExternoSem, liderInternoSem, maiorEvolucao, maiorPct,
    vendaRecenteLabel,
    rankingMes,
    // meta global da filial: vendas fora da filial não entram na
    // contagem "nossa equipe" do totalizador (calcularTotais em si
    // não foi alterada — só o array de entrada é filtrado aqui).
    totalGlobal: calcularTotais(
      vendasMes.filter(v => v.fora_filial !== true && !isVendaRecebidaDeOutraFilial(v)),
      vendasFiliais,
      metaGlobal,
      vendasMes.filter(v => v.fora_filial !== true && isVendaRecebidaDeOutraFilial(v))
    ),
  };
}

// renderAll SEMPRE recebe um cache real e populado pelo carregarDados().
// Nunca é chamada com null — o estado "sem dados" é tratado à parte
// por renderEstadoSemDados(), que NUNCA usa DATA/CONFIG como números atuais.
// Atualiza os 5 cards da seção "Visão Geral" do Painel Administrativo
// (dash-semana, dash-mes, dash-valor, dash-meta-pct, dash-lider).
// Reaproveita 100% os dados já calculados por processarDadosParaRender()
// (d) — nenhuma consulta nova ao Supabase é feita aqui.
function renderAdmDashboard(d) {
  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  setText('dash-semana', d.totalSemana + ' vendas');
  setText('dash-mes', d.totalMes + ' vendas');

  // Valor mensal real (plano + adicionais), somando o ranking do mês
  // já calculado por calcularRanking() — mesmo valor usado no ranking.
  const valorMes = (d.rankingMes || []).reduce((s, r) => s + Number(r.valor || 0), 0);
  setText('dash-valor', 'R$ ' + valorMes.toFixed(2).replace('.', ','));

  // Exibe a etapa mensal atual na ordem M3 → M2 → M1.
  const etapaMeta = d.progressoMetaMensal;
  setText('dash-meta-pct', etapaMeta ? (d.pctMensal + '%') : '—');
  const progresso = etapaMeta ? Math.max(0, Math.min(100, Number(d.pctMensal) || 0)) : 0;
  const barraMeta = document.getElementById('dash-meta-progress');
  const progressoWrap = barraMeta?.parentElement;
  if (barraMeta) barraMeta.style.width = `${progresso}%`;
  if (progressoWrap) progressoWrap.setAttribute('aria-valuenow', String(Math.round(progresso)));
  setText('dash-meta-summary', etapaMeta
    ? `${Number(d.totalMes || 0).toLocaleString('pt-BR')} de ${Number(etapaMeta.meta).toLocaleString('pt-BR')} vendas · ${etapaMeta.concluida ? 'metas concluídas' : `${etapaMeta.etapa} atual`}`
    : 'Metas M3, M2 e M1 ainda não configuradas');

  if (_dashSemanaOffset === 0) _dashSemanaSelecionada = { periodo: d.semana, dias: d.evolucaoSemana || [] };
  const semanaVisivel = _dashSemanaSelecionada || { periodo: d.semana, dias: d.evolucaoSemana || [] };
  renderAdmSemana(semanaVisivel.dias, semanaVisivel.periodo);

  // Líder do mês real (nome, já resolvido pelo mesmo critério de
  // desempate do ranking: vendas e, em empate, valor vendido).
  setText('dash-lider', d.lider || '—');
}

// Detecta automaticamente quando um vendedor ou a própria filial cruza
// uma meta pela primeira vez, e avisa com um toast comemorativo — sem
// precisar do botão manual "Anunciar Destaque". Usa localStorage só
// pra lembrar "já avisei isso neste mês", nunca pra guardar os dados
// em si (que continuam vindo 100% do Supabase a cada carregamento).
function verificarConquistasDeMetas(d) {
  if (!d || !d.mes) return;
  const chave = 'uni_metas_avisadas_' + d.mes.ano + '-' + d.mes.mesNum;
  let avisadas = {};
  try { avisadas = JSON.parse(localStorage.getItem(chave) || '{}'); } catch (e) { avisadas = {}; }

  const todos = [...(d.extMes || []), ...(d.intMes || [])];
  const vendasMesPorId = Object.fromEntries(todos.map(v => [v.id, v.vendas]));
  todos.forEach(v => {
    const marco = calcularTiersIndividuais(v.id, v.tipo, _cache.metas || [], vendasMesPorId).badgeTier;
    if (!marco) return;
    const chaveMarco = `${v.id}_${marco.tier}`;
    // Exibe só a conquista mais alta pendente, evitando uma sequência de toasts
    // quando a página abre com mais de um marco já alcançado.
    if (avisadas[chaveMarco] || avisadas[v.id]) return;
    showToast(`${v.nome} conquistou a meta ${marco.label} do mês!`, 'celebration', 6500);
    avisadas[chaveMarco] = true;
  });

  const metasFilial = d.metasFilial || {};
  const marcoFilial = [
    { tier: 'm1', label: 'M1', meta: Number(metasFilial.mensal_m1) },
    { tier: 'm2', label: 'M2', meta: Number(metasFilial.mensal_m2) },
    { tier: 'm3', label: 'M3', meta: Number(metasFilial.mensal_m3) },
  ].find(marco => Number.isFinite(marco.meta) && marco.meta > 0 && d.totalMes >= marco.meta);
  if (marcoFilial && !avisadas[`__filial_${marcoFilial.tier}`]) {
    showToast(`A filial conquistou a Meta ${marcoFilial.label} do mês!`, 'celebration', 6500);
    avisadas[`__filial_${marcoFilial.tier}`] = true;
  }

  try { localStorage.setItem(chave, JSON.stringify(avisadas)); } catch (e) { /* localStorage indisponível — só não avisa de novo nesta sessão */ }
}

function renderResumoMetasEquipe(d) {
  const card = document.getElementById('monthlyTeamPulse');
  if (!card || !d) return;
  const metas = _cache.metas || [];
  const vendedores = [...(d.intMes || []), ...(d.extMes || [])];
  const acompanhados = vendedores.filter(v => v.tipo === 'externo' || metas.some(m =>
    String(m.vendedor_id) === String(v.id)
      && [m.meta_m3, m.meta_m2, m.meta_m1].some(meta => Number.isFinite(Number(meta)) && Number(meta) > 0)
  ));
  if (!acompanhados.length) {
    card.hidden = true;
    return;
  }

  const vendasMesPorId = Object.fromEntries(vendedores.map(v => [v.id, v.vendas]));
  const conquistaram = acompanhados.filter(v => calcularTiersIndividuais(
    v.id, v.tipo, metas, vendasMesPorId
  ).achievedTiers.length > 0).length;
  const percentual = Math.round((conquistaram / acompanhados.length) * 100);
  const titulo = document.getElementById('monthlyTeamPulseTitle');
  const texto = document.getElementById('monthlyTeamPulseText');
  const barra = document.getElementById('monthlyTeamPulseBar');
  const trilho = card.querySelector('[role="progressbar"]');
  if (titulo) titulo.textContent = `${conquistaram} de ${acompanhados.length} vendedores já conquistaram uma meta`;
  if (texto) texto.textContent = 'Cada pessoa conta para o resultado coletivo da filial.';
  if (barra) barra.style.width = `${percentual}%`;
  if (trilho) trilho.setAttribute('aria-valuenow', String(percentual));
  card.hidden = false;
}

// Resumo público do Opa: o total considera encerrados + transferidos.
let _opaResumoRequest = 0;
function opaAvatarMarkup(person = {}) {
  const name = String(person.nome || '').trim();
  const initial = escapeHtmlText(name.charAt(0).toLocaleUpperCase('pt-BR') || '?');
  const localPhoto = (typeof PHOTOS !== 'undefined' && (PHOTOS[person.slug] || PHOTOS[person.id]))
    || (typeof PESSOAS !== 'undefined' && (PESSOAS[person.slug] || PESSOAS[person.id])?.foto)
    || '';
  const photo = person.foto_url || localPhoto;
  return `<span class="opa-summary-avatar" data-fallback="${initial}">${photo ? `<img src="${escapeHtmlText(photo)}" alt="" loading="lazy">` : initial}</span>`;
}

function bindOpaAvatarFallbacks(root) {
  root?.querySelectorAll('.opa-summary-avatar img').forEach(img => img.addEventListener('error', () => {
    const avatar = img.parentElement;
    if (avatar) avatar.textContent = avatar.dataset.fallback || '?';
  }, { once: true }));
}

async function renderResumoAtendimentoOpa(dados) {
  const lista = document.getElementById('opaSummaryLeaderboard');
  if (!lista) return;
  const note = document.getElementById('opaSummaryNote');
  if (note) note.hidden = true;
  const idsMetricasOpa = ['opaSummaryTotal', 'opaSummaryStarted', 'opaSummaryClosed', 'opaSummaryTransferred'];
  idsMetricasOpa.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = '—';
  });
  const highlightCard = document.getElementById('opaMonthlyHighlight');
  if (highlightCard) highlightCard.hidden = true;
  const requestId = ++_opaResumoRequest;
  const periodo = dados?.mes || _cache.mes;
  const participantes = dados?.intMes || [];
  const nomes = new Map((_cache.vendedores || []).map(p => [String(p.id), p]));
  participantes.forEach(p => nomes.set(String(p.id), { ...nomes.get(String(p.id)), ...p }));
  const vendedoresInternos = (_cache.vendedores || []).filter(p =>
    String(p.tipo || '').trim().toLocaleLowerCase('pt-BR') === 'interno' && p.participa_ranking !== false
  );
  const periodoEl = document.getElementById('opaSummaryPeriod');
  const titulo = document.getElementById('opaSummaryTitle');
  if (!periodo) {
    lista.innerHTML = '<p class="opa-summary-empty">Não foi possível identificar o período. Atualize a página e tente novamente.</p>';
    return;
  }
  if (!window._supabase || !window.FILIAL_ATUAL_ID) {
    lista.innerHTML = '<p class="opa-summary-empty">Não foi possível carregar os resultados do Opa. Atualize a página ou informe a equipe responsável.</p>';
    return;
  }
  const nomeMes = periodo.mesNome ? periodo.mesNome.charAt(0).toLocaleUpperCase('pt-BR') + periodo.mesNome.slice(1) : `${periodo.mesNum}/${periodo.ano}`;
  if (periodoEl) periodoEl.textContent = nomeMes;
  if (titulo) titulo.textContent = `Atendimentos de ${nomeMes}`;
  lista.innerHTML = '<p class="opa-summary-empty">Carregando resultados…</p>';
  if (!vendedoresInternos.length) {
    ['opaSummaryTotal', 'opaSummaryStarted', 'opaSummaryClosed', 'opaSummaryTransferred'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '0';
    });
    lista.innerHTML = '<p class="opa-summary-empty">Não há vendedores internos ativos nesta filial.</p>';
    return;
  }
  const idsInternos = vendedoresInternos.map(p => Number(p.id));
  const { data, error } = await window._supabase.from('opa_resultados_mensais')
    .select('vendedor_id, iniciados, encerrados, transferidos, nota_atendimento')
    .eq('filial_id', Number(window.FILIAL_ATUAL_ID)).eq('mes', Number(periodo.mesNum)).eq('ano', Number(periodo.ano))
    .in('vendedor_id', idsInternos);
  if (requestId !== _opaResumoRequest) return;
  if (error) {
    console.warn('[renderResumoAtendimentoOpa]', error);
    lista.innerHTML = '<p class="opa-summary-empty">Não foi possível carregar os resultados deste mês.</p>';
    if (note) { note.hidden = false; note.textContent = 'Não foi possível carregar os resultados do Opa. Atualize a página ou informe a equipe responsável.'; }
    return;
  }
  if (note) note.hidden = true;
  const rows = (data || []).filter(r => nomes.get(String(r.vendedor_id))
    && String(nomes.get(String(r.vendedor_id)).tipo || '').trim().toLocaleLowerCase('pt-BR') === 'interno'
    && nomes.get(String(r.vendedor_id)).participa_ranking !== false);
  const highlight = document.getElementById('opaMonthlyHighlight');
  const highlightPeriod = document.getElementById('opaMonthlyHighlightPeriod');
  const highlightWinners = document.getElementById('opaMonthlyHighlightWinners');
  if (highlight && highlightWinners) {
    highlight.hidden = true;
    highlightWinners.innerHTML = '';
    const now = new Date();
    const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const closedMonth = previousMonth.getMonth() + 1;
    const closedYear = previousMonth.getFullYear();
    const { data: closedData, error: closedError } = await window._supabase.from('opa_resultados_mensais')
      .select('vendedor_id, encerrados, transferidos')
      .eq('filial_id', Number(window.FILIAL_ATUAL_ID)).eq('mes', closedMonth).eq('ano', closedYear)
      .in('vendedor_id', vendedoresInternos.map(p => Number(p.id)));
    if (requestId !== _opaResumoRequest) return;
    if (!closedError && (closedData || []).length) {
      const closedRows = closedData.filter(r => {
        const person = nomes.get(String(r.vendedor_id));
        return person && String(person.tipo || '').trim().toLocaleLowerCase('pt-BR') === 'interno' && person.participa_ranking !== false;
      }).map(r => ({
        person: nomes.get(String(r.vendedor_id)),
        atendimentos: Number(r.encerrados || 0) + Number(r.transferidos || 0),
      })).filter(r => r.atendimentos > 0);
      const topTotal = Math.max(0, ...closedRows.map(r => r.atendimentos));
      const winners = closedRows.filter(r => r.atendimentos === topTotal);
      if (winners.length) {
        if (highlightPeriod) highlightPeriod.textContent = previousMonth.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        highlightWinners.innerHTML = winners.map(({ person, atendimentos }) => {
          const name = escapeHtmlText(person.nome || 'Colaborador');
          return `<article class="opa-monthly-highlight-winner">${opaAvatarMarkup(person)}<span><strong>${name}</strong><small>Interno · maior total no período</small></span><b>${atendimentos} ${atendimentos === 1 ? 'atendimento' : 'atendimentos'}</b></article>`;
        }).join('');
        bindOpaAvatarFallbacks(highlightWinners);
        highlight.hidden = false;
      }
    } else if (closedError) {
      console.warn('[renderResumoAtendimentoOpa] falha ao consultar destaque do mês fechado', closedError);
    }
  }
  const totalIniciados = rows.reduce((s, r) => s + Number(r.iniciados || 0), 0);
  const totalEncerrados = rows.reduce((s, r) => s + Number(r.encerrados || 0), 0);
  const totalTransferidos = rows.reduce((s, r) => s + Number(r.transferidos || 0), 0);
  const put = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = Number(value).toLocaleString('pt-BR'); };
  put('opaSummaryTotal', totalEncerrados + totalTransferidos);
  put('opaSummaryStarted', totalIniciados);
  put('opaSummaryClosed', totalEncerrados);
  put('opaSummaryTransferred', totalTransferidos);
  if (!rows.length) {
    idsMetricasOpa.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '—';
    });
    lista.innerHTML = '<p class="opa-summary-empty">Os resultados do Opa ainda não foram lançados para este mês.</p>';
    return;
  }
  const ranked = rows.map(r => ({ ...r, atendimentos: Number(r.encerrados || 0) + Number(r.transferidos || 0), person: nomes.get(String(r.vendedor_id)) }))
    .sort((a, b) => b.atendimentos - a.atendimentos || String(a.person?.nome || '').localeCompare(String(b.person?.nome || ''), 'pt-BR'));
  lista.innerHTML = ranked.map((r, index) => {
    const person = r.person || {};
    const name = escapeHtmlText(person.nome || 'Colaborador');
    const rating = r.nota_atendimento == null ? '' : ` · Nota Opa ${Number(r.nota_atendimento).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`;
    return `<article class="opa-summary-row"><span class="opa-summary-rank">${index + 1}</span>${opaAvatarMarkup(person)}<span class="opa-summary-person"><strong>${name}</strong><small>${Number(r.encerrados || 0)} encerrados · ${Number(r.transferidos || 0)} transferidos · ${Number(r.iniciados || 0)} iniciados${rating}</small></span><strong class="opa-summary-count">${r.atendimentos} ${r.atendimentos === 1 ? 'atendimento' : 'atendimentos'}</strong></article>`;
  }).join('');
  bindOpaAvatarFallbacks(lista);
}

function renderAll(cache) {
  document.getElementById('celebrateBtn').style.display = CONFIG.mostrarBotaoDestaque ? 'inline-flex' : 'none';

  renderHistorico();

  const d = processarDadosParaRender(cache);
  _ultimoProcessado = d;
  renderResumoAtendimentoOpa(d);
  verificarConquistasDeMetas(d);
  renderResumoMetasEquipe(d);

  const periodoDestaques = document.documentElement.getAttribute('data-active-tab') || 'semanal';
  const isMensal = periodoDestaques === 'mensal';
  renderContextoCabecalho(d, periodoDestaques);
  if (isMensal) renderMensalProgress(d);
  else renderWeekProgress(d);
  renderRenovacaoCancelamento(d);
  renderEvolucaoChart(d.evolucaoSemana);
  renderDonutChart(d.vendasPorPlano, d.vendasForaFilialMes, d.mes);
  renderConquistas();

  // Pódios: sempre dados reais do Supabase
  // Mapa vendedor_id -> vendas do MÊS (independe de qual pódio está
  // sendo desenhado — a meta individual M1/M2/M3 é sempre mensal).
  const vendasMesPorId = {};
  [...d.intMes, ...d.extMes].forEach(v => { vendasMesPorId[v.id] = v.vendas; });
  const opcoesTier = { metasIndividuais: cache.metas, vendasMesPorId };

  renderPodium('podium-semanal-externo', d.extSem, { mode: 'semanal', ...opcoesTier });
  renderPodium('podium-semanal-interno', d.intSem, { mode: 'semanal', ...opcoesTier });
  renderPodium('podium-mensal-externo',  d.extMes,  { mode: 'mensal', ...opcoesTier });
  renderPodium('podium-mensal-interno',  d.intMes,  { mode: 'mensal', ...opcoesTier });

  const opcoesSelosClassificacao = { metasIndividuais: cache.metas, vendasMesPorId };
  atualizarListaClassificacaoCompleta('semanal', [d.extSem, d.intSem], 'semanal', opcoesSelosClassificacao);
  atualizarListaClassificacaoCompleta('mensal', [d.extMes, d.intMes], 'mensal', opcoesSelosClassificacao);

  // Totalizador global — sempre dados reais
  atualizarTotalizadorComDados(d.totalGlobal);

  // Ranking ADM
  renderAdmRanking(d.rankingMes, cache.vendedores);
  renderAdmVendedoresTable(d);
  renderAdmMetasConfig(cache);
  renderConfigMetas(cache);
  renderAdmDashboard(d);
  document.dispatchEvent(new CustomEvent('adm:dashboarddataready'));
}

// toggleTheme continua sendo a ÚNICA função responsável pela troca de
// tema. Só passou a aceitar um lado explícito (force = 'light'|'dark')
// pra funcionar com a pill segmentada (clicar em "Modo Claro" sempre
// vai pra claro, clicar em "Modo Escuro" sempre vai pra escuro).
// Chamada sem argumento, continua alternando como antes.
function toggleTheme(force) {
  const html = document.documentElement;
  const atual = html.getAttribute('data-theme');
  const novo = (force === 'light' || force === 'dark') ? force : (atual === 'dark' ? 'light' : 'dark');
  const aplicar = () => html.setAttribute('data-theme', novo);
  if (window.uniTrocarTemaInstantaneo) window.uniTrocarTemaInstantaneo(aplicar);
  else aplicar();
  try { localStorage.setItem('uni-theme', novo); } catch (e) {}

  const wrap = document.getElementById('themeToggle');
  if (wrap) {
    wrap.setAttribute('data-active', novo);
    wrap.querySelectorAll('.theme-toggle-option').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.dataset.themeChoice === novo ? 'true' : 'false');
    });
  }
}

// alinha o seletor Claro/Escuro com o tema aplicado no <head>
(function () {
  const wrap = document.getElementById('themeToggle');
  const atual = document.documentElement.getAttribute('data-theme');
  if (!wrap || !atual) return;
  wrap.setAttribute('data-active', atual);
  wrap.querySelectorAll('.theme-toggle-option').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.themeChoice === atual ? 'true' : 'false');
  });
})();

document.querySelectorAll('.tab-button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-button').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected','false'); });
    btn.classList.add('active');
    btn.setAttribute('aria-selected','true');
    const tab = btn.dataset.tab;
    const isMensal = tab === 'mensal';
    const isOpa = tab === 'opa';
    const tituloPublico = document.querySelector('.header-title-main');
    const introducaoPublica = document.getElementById('rankingIntro');
    if (tituloPublico) tituloPublico.textContent = isOpa ? 'Atendimento Opa' : 'Ranking de Vendas';
    if (introducaoPublica) introducaoPublica.textContent = isOpa
      ? 'Veja os atendimentos iniciados, encerrados e transferidos pela equipe nesta filial.'
      : 'Acompanhe o resultado do mês, o avanço da meta da filial e as lideranças da equipe.';
    const periodoLabel = document.getElementById('kpiPeriodoLabel');
    const metaLabel = document.getElementById('kpiMetaLabel');
    const liderLabel = document.getElementById('kpiLiderLabel');
    if (!isOpa) {
      if (periodoLabel) periodoLabel.textContent = isMensal ? 'Vendas no mês' : 'Vendas na semana';
      if (metaLabel) metaLabel.textContent = isMensal ? 'Progresso da meta' : 'Meta da semana';
      if (liderLabel) liderLabel.textContent = isMensal ? 'Líder do mês' : 'Líder da semana';
    }
    document.querySelectorAll('[data-tab-panel]').forEach(panel => {
      panel.classList.toggle('hidden', panel.dataset.tabPanel !== tab);
    });

    // troca o card de meta e as metas da filial conforme a aba ativa
    document.documentElement.setAttribute('data-active-tab', tab);
    if (_dadosCarregados && !isOpa) {
      // reprocessa o cache já carregado (sem nova chamada de rede)
      const d = processarDadosParaRender(_cache);
      renderContextoCabecalho(d, tab);
      if (isMensal) {
        renderMensalProgress(d);
      } else {
        renderWeekProgress(d);
      }
    }
    // se não há dados carregados, o estado "sem dados" já está
    // visível (renderEstadoSemDados) e não precisa ser recalculado
  });
});

// ============================================================
// ============================================================
document.querySelectorAll('.ranking-full-toggle').forEach(btn => {
  btn.addEventListener('click', () => {
    const painel = document.getElementById(btn.getAttribute('aria-controls'));
    if (!painel) return;
    const abrir = painel.hidden;
    painel.hidden = !abrir;
    btn.setAttribute('aria-expanded', String(abrir));
    btn.textContent = abrir ? 'Ocultar classificação completa' : 'Ver classificação completa';
  });
});

// TELA DE CELEBRAÇÃO — clique no botão "🎉 Anunciar Destaque"
// para mostrar o vendedor externo e interno em 1º lugar
// no ranking mensal real (calculado a partir do Supabase)
// ============================================================
function buildConfetti() {
  const field = document.getElementById('confettiField');
  const colors = [corTema('--accent', '#21d9ff'), corTema('--accent2', '#7c5cff'), '#ffc94d', '#ff5fae', '#34d399'];
  let html = '';
  for (let i = 0; i < 70; i++) {
    const left = (Math.random() * 100).toFixed(1);
    const color = colors[Math.floor(Math.random() * colors.length)];
    const duration = (3.5 + Math.random() * 3).toFixed(2);
    const delay = (Math.random() * 3).toFixed(2);
    const size = (6 + Math.random() * 6).toFixed(1);
    const round = Math.random() > 0.5 ? '50%' : '2px';
    html += `<span class="confetti-piece" style="left:${left}%;background:${color};width:${size}px;height:${size * 1.5}px;border-radius:${round};animation-duration:${duration}s;animation-delay:-${delay}s;"></span>`;
  }
  field.innerHTML = html;
}

// showCelebration usa SEMPRE o ranking mensal real (extMes/intMes,
// já calculados a partir das vendas do Supabase). Se os dados ainda
// não foram carregados, avisa em vez de simular um vencedor.
function showCelebration() {
  if (!_dadosCarregados) {
    showToast('Os dados ainda não foram carregados do Supabase. Tente novamente em instantes.', 'warning');
    return;
  }
  const d = processarDadosParaRender(_cache);
  const topExterno = d.extMes.length ? [...d.extMes].sort((a,b) => (b.vendas - a.vendas) || ((b.valor||0) - (a.valor||0)))[0] : null;
  const topInterno = d.intMes.length ? [...d.intMes].sort((a,b) => (b.vendas - a.vendas) || ((b.valor||0) - (a.valor||0)))[0] : null;

  const mesNome = d.mes && d.mes.mesNome ? (d.mes.mesNome.charAt(0).toUpperCase() + d.mes.mesNome.slice(1)) : CONFIG.mesReferencia;
  document.getElementById('celebrationSubtitle').innerHTML =
    '<span class="signal-bars"><span></span><span></span><span></span><span></span></span> Destaque do mês de ' + mesNome;

  const winners = [
    { entry: topInterno, role: 'Vendedor Interno' },
    { entry: topExterno, role: 'Vendedor Externo' },
  ].filter(w => w.entry);

  if (winners.length === 0) {
    document.getElementById('celebrationWinners').innerHTML = '<div class="sem-dados-msg">Sem vendas registradas neste mês ainda.</div>';
  } else {
    document.getElementById('celebrationWinners').innerHTML = winners.map(w => {
      const pessoa = PESSOAS[w.entry.slug] || {};
      return `
      <div class="celebration-card">
        <div class="celebration-photo-wrap">
          <span class="celebration-crown" aria-hidden="true">👑</span>
          <img class="celebration-photo" src="${pessoa.foto || ''}" alt="${pessoa.nome || w.entry.nome || ''}">
        </div>
        <span class="celebration-role">${w.role}</span>
        <span class="celebration-name">${pessoa.nome || w.entry.nome || ''}</span>
        <span class="celebration-value">Destaque do mês</span>
      </div>`;
    }).join('');
  }

  buildConfetti();
  document.body.style.overflow = 'hidden';
  document.getElementById('celebrationOverlay').classList.add('active');

}

function hideCelebration() {
  document.getElementById('celebrationOverlay').classList.remove('active');
  document.body.style.overflow = '';
  document.getElementById('confettiField').innerHTML = '';
}

document.getElementById('celebrateBtn').addEventListener('click', showCelebration);
document.getElementById('celebrationClose').addEventListener('click', hideCelebration);
document.getElementById('celebrationOverlay').addEventListener('click', (e) => {
  if (e.target.id === 'celebrationOverlay') hideCelebration();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hideCelebration();
});

document.documentElement.setAttribute('data-active-tab', 'mensal');

// ================================================================
// ÁREA ADMINISTRATIVA — JavaScript
// Tudo prefixado com adm_ para não conflitar com o ranking público
// ================================================================
