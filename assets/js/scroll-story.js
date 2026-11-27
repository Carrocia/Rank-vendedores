(() => {
  const root = document.documentElement;
  window.addEventListener('pageshow', event => {
    if (event.persisted || window.location.hash) return;
    requestAnimationFrame(() => {
      if (!window.location.hash) window.scrollTo(0, 0);
    });
  }, { once: true });
  const pageProgress = document.getElementById('pageScrollProgress');
  const nav = document.querySelector('.public-section-nav');
  const links = [...(nav?.querySelectorAll('a[href^="#"]') || [])];
  const sections = links
    .map(link => document.getElementById(decodeURIComponent(link.hash.slice(1))))
    .filter(Boolean)
    .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  const staggerTargets = [
    ...document.querySelectorAll('.podium-cols > .podium-section'),
    ...document.querySelectorAll('#publicRenovacoes > .churn-panel'),
  ];
  staggerTargets.forEach((target, index) => {
    target.style.setProperty('--scroll-reveal-delay', `${(index % 2) * 90}ms`);
  });
  const revealTargets = [...new Set([
    ...sections,
    ...document.querySelectorAll('.ranking-panel'),
    ...staggerTargets,
  ])];
  const revealProgressTargets = new Set();
  const clamp01 = value => Math.min(1, Math.max(0, value));
  const centeredTopFor = (targetHeight, viewportHeight) => {
    const safeTop = Math.min(84, viewportHeight * 0.12);
    const safeBottom = Math.min(72, viewportHeight * 0.1);
    const usableHeight = Math.max(1, viewportHeight - safeTop - safeBottom);
    return safeTop + (usableHeight - Math.min(targetHeight, usableHeight * 0.82)) / 2;
  };
  const updateRevealTargetProgress = target => {
    if (!target.getClientRects().length) return;
    const height = Math.max(1, window.innerHeight);
    const rect = target.getBoundingClientRect();
    const isTopicSection = sections.includes(target);
    const startsAt = height * (isTopicSection ? 0.92 : 0.88);
    const completesAt = isTopicSection ? centeredTopFor(rect.height, height) : height * 0.58;
    const enter = clamp01((startsAt - rect.top) / Math.max(1, startsAt - completesAt));
    const leave = clamp01((rect.bottom + height * 0.08) / (height * 0.2));
    const progress = Math.min(enter, leave);
    target.style.setProperty('--scroll-story-opacity', progress.toFixed(3));
    target.style.setProperty('--scroll-story-y', `${((1 - progress) * 20).toFixed(1)}px`);
  };
  const updateRevealProgress = () => revealProgressTargets.forEach(updateRevealTargetProgress);
  const updateEvolutionDrawProgress = () => {
    const section = document.getElementById('publicEvolution');
    const plot = section?.querySelector('.evo-plot');
    if (!plot) return;
    let progress = 1;
    if (!reduceMotion && root.classList.contains('scroll-motion-ready')) {
      const card = section.querySelector('.evo-chart-card');
      const height = Math.max(1, window.innerHeight);
      const cardRect = card?.getBoundingClientRect() || section.getBoundingClientRect();
      const startsAt = height * 0.92;
      const completesAt = centeredTopFor(cardRect.height, height);
      progress = clamp01((startsAt - cardRect.top) / Math.max(1, startsAt - completesAt));
    }
    plot.dataset.evoProgress = progress.toFixed(3);
    const endX = Number(plot.dataset.evoEndX) || 0;
    plot.querySelector('#evoScrollMaskRect')?.setAttribute('width', (endX * progress).toFixed(2));
    plot.querySelectorAll('.evo-point').forEach(point => {
      const visible = progress >= (Number.parseFloat(point.style.getPropertyValue('--evo-day-position')) || 0);
      point.classList.toggle('is-evo-revealed', visible);
      point.tabIndex = visible ? 0 : -1;
    });
  };

  const activateChart = sectionId => {
    const section = document.getElementById(sectionId);
    if (!section?.classList.contains('is-visible')) return;
    if (sectionId === 'publicEvolution') {
      const card = section.querySelector('.evo-chart-card');
      if (card?.querySelector('.evo-line-path')) card.classList.add('is-chart-visible');
    }
    if (sectionId === 'publicPlanSales') {
      const chart = section.querySelector('.donut-chart');
      if (chart?.style.background) chart.classList.add('is-chart-visible');
    }
  };

  if (!reduceMotion && 'IntersectionObserver' in window) {
    root.classList.add('scroll-motion-ready');
    const revealObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        entry.target.classList.toggle('is-visible', entry.isIntersecting);
        updateRevealTargetProgress(entry.target);
        if (entry.target.id === 'publicEvolution' || entry.target.id === 'publicPlanSales') {
          if (entry.isIntersecting) activateChart(entry.target.id);
          else entry.target.querySelector('.evo-chart-card, .donut-chart')?.classList.remove('is-chart-visible');
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -7% 0px' });

    const observeRevealTarget = target => {
      if (target.classList.contains('scroll-reveal')) return;
      target.classList.add('scroll-reveal');
      revealProgressTargets.add(target);
      updateRevealTargetProgress(target);
      revealObserver.observe(target);
    };
    revealTargets.forEach(observeRevealTarget);

    document.querySelectorAll('.ranking-full-list').forEach(list => {
      const observeRankingRows = () => {
        [...list.querySelectorAll('.ranking-full-row:not(.scroll-reveal)')].forEach(row => {
          const index = [...list.children].indexOf(row);
          row.style.setProperty('--scroll-reveal-delay', `${Math.min(index, 5) * 45}ms`);
          observeRevealTarget(row);
        });
      };
      observeRankingRows();
      new MutationObserver(observeRankingRows).observe(list, { childList: true });
    });

    const muralGrid = document.getElementById('muralGrid');
    if (muralGrid) {
      const observeMuralCards = () => {
        [...muralGrid.querySelectorAll('.mural-card:not(.scroll-reveal)')].forEach(card => {
          const group = card.parentElement;
          const index = [...(group?.children || [])].filter(item => item.classList.contains('mural-card')).indexOf(card);
          card.style.setProperty('--scroll-reveal-delay', `${Math.min(Math.max(index, 0), 5) * 45}ms`);
          observeRevealTarget(card);
        });
      };
      observeMuralCards();
      new MutationObserver(observeMuralCards).observe(muralGrid, { childList: true, subtree: true });
    }

    const evolutionMarkup = document.getElementById('evolucaoChart');
    const donut = document.getElementById('donutChart');
    const chartObserver = new MutationObserver(records => {
      const ids = new Set(records.map(record => record.target.id === 'donutChart' ? 'publicPlanSales' : 'publicEvolution'));
      requestAnimationFrame(() => {
        ids.forEach(activateChart);
        updateEvolutionDrawProgress();
      });
    });
    if (evolutionMarkup) chartObserver.observe(evolutionMarkup, { childList: true, subtree: true });
    if (donut) chartObserver.observe(donut, { attributes: true, attributeFilter: ['style'] });
    activateChart('publicEvolution');
    activateChart('publicPlanSales');
  }
  updateEvolutionDrawProgress();

  if (!nav || !sections.length) return;

  let updatePending = false;
  let lastCurrentId = null;
  const updateCurrentSection = () => {
    updatePending = false;
    if (!reduceMotion) {
      const drift = Math.min(92, Math.max(0, window.scrollY * 0.018));
      root.style.setProperty('--story-grid-shift', `${-drift}px`);
      root.style.setProperty('--story-orb-shift', `${drift * 0.46}px`);
      updateRevealProgress();
    }
    updateEvolutionDrawProgress();
    if (pageProgress) {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      pageProgress.style.transform = `scaleX(${progress})`;
    }
    const probe = Math.min(Math.max(110, window.innerHeight * 0.3), window.innerHeight - 40);
    const visibleSections = sections.filter(section => section.getClientRects().length);
    let current = null;

    for (const section of visibleSections) {
      if (section.getBoundingClientRect().top <= probe) current = section;
      else break;
    }

    const rankingSection = document.getElementById('publicRanking');
    const metaSection = document.getElementById('metaCardSection');
    const renewalSection = document.getElementById('publicRenovacoes');
    const rankingTop = rankingSection?.getBoundingClientRect().top ?? Infinity;
    const metaRect = metaSection?.getBoundingClientRect();
    const renewalTop = renewalSection?.getBoundingClientRect().top ?? Infinity;
    const insideMeta = Boolean(metaRect && metaRect.top <= probe && metaRect.bottom > probe);
    const insideRankingArea = rankingTop <= probe && renewalTop > probe;

    // O ranking continua sendo a seção ativa após o card de meta até começar
    // a área de renovações; o card de meta mantém destaque enquanto ocupa a faixa visível.
    if (insideRankingArea) current = insideMeta ? metaSection : rankingSection;
    if (window.scrollY < 80) current = metaSection || visibleSections[0] || null;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      current = visibleSections[visibleSections.length - 1] || current;
    }

    sections.forEach(section => section.classList.toggle('scroll-story-current', section === current));

    let activeLink = null;
    links.forEach(link => {
      if (current && link.hash === `#${current.id}`) {
        link.setAttribute('aria-current', 'location');
        activeLink = link;
      } else link.removeAttribute('aria-current');
    });

    // Em telas médias, mantenha o atalho da seção ativa à vista sem alterar
    // a rolagem vertical da página.
    if (activeLink && current.id !== lastCurrentId && nav.getClientRects().length) {
      const navRect = nav.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      const isOutside = linkRect.left < navRect.left || linkRect.right > navRect.right;
      if (isOutside && nav.scrollWidth > nav.clientWidth) {
        const left = nav.scrollLeft + linkRect.left - navRect.left - (nav.clientWidth - linkRect.width) / 2;
        nav.scrollTo({ left: Math.max(0, left), behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    }
    lastCurrentId = current?.id || null;

    const mobileNav = document.getElementById('mobilePublicNav');
    if (mobileNav) {
      const mobileDestination = root.dataset.activeTab === 'opa'
        ? 'ranking'
        : window.scrollY < 80
        ? 'inicio'
        : insideRankingArea && insideMeta
            ? 'meta'
            : insideRankingArea
              ? 'ranking'
              : 'mais';
      mobileNav.querySelectorAll('[data-mobile-public]').forEach(button => {
        if (button.dataset.mobilePublic === mobileDestination) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    }
  };
  const scheduleCurrentSectionUpdate = () => {
    if (updatePending) return;
    updatePending = true;
    window.requestAnimationFrame(updateCurrentSection);
  };

  window.addEventListener('scroll', scheduleCurrentSectionUpdate, { passive: true });
  window.addEventListener('resize', scheduleCurrentSectionUpdate, { passive: true });
  window.addEventListener('hashchange', scheduleCurrentSectionUpdate);
  updateCurrentSection();
})();
