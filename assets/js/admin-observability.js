(() => {
  'use strict';

  const OWNER_ID = 'ab664aec-d0a6-4bd5-a1eb-87928ec3342e';
  const SESSION_KEY = 'uni-observability-session-v1';
  const ERROR_DEDUPE_MS = 60_000;
  const recentFingerprints = new Map();
  let heartbeatTimer = null;
  let refreshTimer = null;
  let runtimeWatched = false;

  function makeId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
      const random = Math.random() * 16 | 0;
      return (character === 'x' ? random : (random & 3 | 8)).toString(16);
    });
  }

  function sessionId() {
    try {
      let id = localStorage.getItem(SESSION_KEY);
      if (!id) {
        id = makeId();
        localStorage.setItem(SESSION_KEY, id);
      }
      return id;
    } catch (_) {
      return makeId();
    }
  }

  function pagePath() {
    return String(location.pathname || '/').slice(0, 180);
  }

  function redact(value) {
    return String(value)
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[e-mail ocultado]')
      .replace(/(?:\+?\d[\d\s().-]{8,}\d)/g, '[telefone ocultado]');
  }

  function hash(value) {
    let result = 2166136261;
    for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
    return (result >>> 0).toString(16).padStart(8, '0');
  }

  async function sendError({ category = 'JAVASCRIPT', message, context = '', status = null, page = pagePath() }) {
    const db = window._supabase;
    if (!db || !message) return;
    const shortMessage = redact(message).replace(/\s+/g, ' ').slice(0, 500);
    const shortContext = redact(context).replace(/\s+/g, ' ').slice(0, 1200);
    const fingerprint = hash(`${category}|${status || ''}|${page}|${shortMessage}`);
    const now = Date.now();
    if (now - (recentFingerprints.get(fingerprint) || 0) < ERROR_DEDUPE_MS) return;
    recentFingerprints.set(fingerprint, now);
    try {
      await db.rpc('registrar_erro_monitoramento', {
        p_session_id: sessionId(),
        p_fingerprint: fingerprint,
        p_categoria: String(category).slice(0, 60),
        p_mensagem: shortMessage,
        p_contexto: shortContext,
        p_status_http: Number.isInteger(status) ? status : null,
        p_pagina: String(page).slice(0, 180),
      });
    } catch (_) {
      // O monitor não deve causar erros em cascata quando estiver indisponível.
    }
  }

  function watchRuntimeErrors() {
    if (runtimeWatched) return;
    runtimeWatched = true;
    window.addEventListener('error', event => {
      const source = event.filename ? `${event.filename.split('?')[0]}:${event.lineno || 0}:${event.colno || 0}` : '';
      void sendError({ category: 'JAVASCRIPT', message: event.message || 'Erro de execução', context: source });
    });
    window.addEventListener('unhandledrejection', event => {
      const reason = event.reason;
      const message = reason?.message || (typeof reason === 'string' ? reason : 'Promise rejeitada sem tratamento');
      const context = reason?.stack ? String(reason.stack).split('\n').slice(0, 5).join(' ') : '';
      void sendError({ category: 'PROMISE', message, context });
    });

    if (window.fetch && !window.fetch.__uniObservabilityWrapped) {
      const originalFetch = window.fetch.bind(window);
      const monitoredFetch = async (...args) => {
        const requestUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        const response = await originalFetch(...args);
        if ((response.status === 429 || response.status >= 500) && requestUrl.includes('.supabase.co/')) {
          const parsed = new URL(requestUrl, location.href);
          if (!parsed.pathname.includes('registrar_erro_monitoramento')) {
            void sendError({
              category: 'SUPABASE_HTTP',
              message: `Resposta HTTP ${response.status} do Supabase`,
              context: parsed.pathname,
              status: response.status,
            });
          }
        }
        return response;
      };
      monitoredFetch.__uniObservabilityWrapped = true;
      window.fetch = monitoredFetch;
    }
  }

  async function heartbeat() {
    if (!window._supabase || document.visibilityState === 'hidden') return;
    try {
      const { data: { session } = {} } = await window._supabase.auth.getSession();
      const type = window.ADMIN_AUTENTICADO === true && session ? 'admin' : 'publico';
      await window._supabase.rpc('registrar_sessao_monitoramento', {
        p_session_id: sessionId(), p_tipo: type, p_pagina: pagePath(),
      });
    } catch (_) {
      // Ausência da migração ou indisponibilidade do Supabase não afeta o site.
    }
  }

  async function recordAccess(type) {
    if (!window._supabase) return;
    try {
      await window._supabase.rpc('registrar_acesso_monitoramento', {
        p_session_id: sessionId(), p_tipo: type, p_pagina: pagePath(),
      });
    } catch (_) {
      // O histórico de acesso é complementar e não bloqueia a navegação nem o login.
    }
  }

  function setOwnerAccess(session) {
    const owner = session?.user?.id === OWNER_ID;
    window.OBSERVABILITY_OWNER_ACTIVE = owner;
    const nav = document.getElementById('adm-nav-observabilidade');
    const section = document.getElementById('sec-observabilidade');
    if (nav) nav.style.display = owner ? '' : 'none';
    if (section && !owner) {
      section.classList.remove('active');
      section.hidden = true;
    } else if (section) section.hidden = false;
    if (!owner && document.querySelector('#sec-observabilidade.active')) window.adm_navigateTo?.('dashboard');
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (!value) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
    return `${(value / (1024 ** index)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${units[index]}`;
  }

  function putText(id, text) {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
  }

  function renderErrors(rows) {
    const tbody = document.getElementById('obs-erros-tbody');
    if (!tbody) return;
    tbody.replaceChildren();
    if (!rows?.length) {
      const row = tbody.insertRow();
      const cell = row.insertCell(); cell.colSpan = 5; cell.className = 'adm-empty-state'; cell.textContent = 'Nenhum erro registrado no período.';
      return;
    }
    rows.forEach(error => {
      const row = tbody.insertRow();
      const values = [
        new Date(error.ocorrido_em).toLocaleString('pt-BR'),
        error.categoria || '—',
        error.mensagem || '—',
        error.pagina || '/',
        error.status_http || '—',
      ];
      values.forEach((value, index) => {
        const cell = row.insertCell();
        cell.textContent = String(value);
        if (index === 2) {
          cell.title = error.contexto || '';
          cell.className = 'obs-error-message';
        }
      });
    });
  }

  function renderAccesses(rows) {
    const tbody = document.getElementById('obs-acessos-tbody');
    if (!tbody) return;
    tbody.replaceChildren();
    if (!rows?.length) {
      const row = tbody.insertRow();
      const cell = row.insertCell(); cell.colSpan = 3; cell.className = 'adm-empty-state'; cell.textContent = 'Nenhum acesso registrado nos últimos 90 dias.';
      return;
    }
    rows.forEach(access => {
      const row = tbody.insertRow();
      [
        new Date(access.ocorrido_em).toLocaleString('pt-BR'),
        access.tipo === 'admin_login' ? 'Login administrativo' : 'Visualização do ranking',
        access.pagina || '/',
      ].forEach(value => { row.insertCell().textContent = String(value); });
    });
  }

  function renderClientSupabaseTiming() {
    const entries = (window.performance?.getEntriesByType?.('resource') || [])
      .filter(entry => /\.supabase\.co\/(?:rest|auth|functions)\/v1\//i.test(entry.name));
    const measured = entries.map(entry => Number(entry.duration)).filter(duration => Number.isFinite(duration) && duration > 0);
    putText('obs-supabase-count', entries.length.toLocaleString('pt-BR'));
    putText('obs-supabase-average', measured.length
      ? `${Math.round(measured.reduce((sum, duration) => sum + duration, 0) / measured.length)} ms`
      : 'Indisponível');
    putText('obs-supabase-slow', measured.filter(duration => duration >= 1000).length.toLocaleString('pt-BR'));
  }

  async function loadDashboard() {
    if (!window.OBSERVABILITY_OWNER_ACTIVE || !window._supabase) return;
    renderClientSupabaseTiming();
    const status = document.getElementById('obs-status');
    if (status) { status.textContent = 'Atualizando dados…'; status.classList.remove('is-error'); }
    try {
      const { data, error } = await window._supabase.rpc('obter_metricas_observabilidade');
      if (error) throw error;
      putText('obs-visitantes', Number(data.sessoes_publicas_ativas || 0).toLocaleString('pt-BR'));
      putText('obs-administradores', Number(data.sessoes_admin_ativas || 0).toLocaleString('pt-BR'));
      putText('obs-banco', formatBytes(data.banco_bytes));
      putText('obs-banco-detalhe', `Tabelas públicas: ${formatBytes(data.tabelas_publicas_bytes)}`);
      putText('obs-storage', formatBytes(data.storage_bytes));
      putText('obs-erros-24h', Number(data.erros_24h || 0).toLocaleString('pt-BR'));
      putText('obs-erros-7d', Number(data.erros_7d || 0).toLocaleString('pt-BR'));
      renderErrors(data.erros_recentes || []);
      putText('obs-visitas-ranking', Number(data.visitas_ranking_30d || 0).toLocaleString('pt-BR'));
      putText('obs-visitas-ranking-detalhe', `Últimas 24h: ${Number(data.visitas_ranking_24h || 0).toLocaleString('pt-BR')} · Últimos 7 dias: ${Number(data.visitas_ranking_7d || 0).toLocaleString('pt-BR')}`);
      putText('obs-logins-admin', Number(data.logins_admin_30d || 0).toLocaleString('pt-BR'));
      putText('obs-logins-admin-detalhe', `Últimas 24h: ${Number(data.logins_admin_24h || 0).toLocaleString('pt-BR')} · Últimos 7 dias: ${Number(data.logins_admin_7d || 0).toLocaleString('pt-BR')}`);
      renderAccesses(data.acessos_recentes || []);
      putText('obs-atualizado-em', `Atualizado às ${new Date().toLocaleTimeString('pt-BR')}`);
      if (status) status.textContent = 'Monitoramento ativo. Registros de erro são mantidos por até 90 dias.';
    } catch (error) {
      if (status) { status.textContent = `Não foi possível carregar as métricas: ${error.message || 'erro desconhecido'}. Aplique a migração supabase/observabilidade-admin.sql.`; status.classList.add('is-error'); }
    }
  }

  async function clearErrors() {
    if (!window.OBSERVABILITY_OWNER_ACTIVE || !window._supabase) return;
    if (!confirm('Apagar todos os registros de erro do monitoramento?')) return;
    const { error } = await window._supabase.rpc('limpar_erros_monitoramento');
    if (error) {
      putText('obs-status', `Não foi possível limpar os erros: ${error.message}`);
      document.getElementById('obs-status')?.classList.add('is-error');
      return;
    }
    await loadDashboard();
  }

  function bindPanel() {
    document.getElementById('obs-atualizar')?.addEventListener('click', loadDashboard);
    document.getElementById('obs-limpar-logs')?.addEventListener('click', clearErrors);
    document.addEventListener('adm:sectionchange', event => {
      if (event.detail?.sectionId === 'observabilidade') void loadDashboard();
    });
    refreshTimer = setInterval(() => {
      if (document.querySelector('#sec-observabilidade.active')) void loadDashboard();
    }, 60_000);
  }

  async function initialize() {
    if (!window._supabase && typeof window.initSupabase === 'function') window.initSupabase();
    if (!window._supabase) return;
    const { data: { session } = {} } = await window._supabase.auth.getSession();
    setOwnerAccess(session);
    window._supabase.auth.onAuthStateChange((_event, nextSession) => {
      setOwnerAccess(nextSession);
      setTimeout(() => { void heartbeat(); }, 1_000);
    });
    bindPanel();
    void heartbeat();
    void recordAccess('rank_view');
    heartbeatTimer = setInterval(() => { void heartbeat(); }, 60_000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void heartbeat(); });
    window.addEventListener('pagehide', () => {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (refreshTimer) clearInterval(refreshTimer);
    }, { once: true });
  }

  window.UniObservability = window.UniObservability || {};
  window.UniObservability.registrarLoginAdmin = () => recordAccess('admin_login');

  watchRuntimeErrors();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { void initialize(); }, { once: true });
  else void initialize();
})();
