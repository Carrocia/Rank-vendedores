// Importa uma escala mensal em PDF e gera uma versão limpa para impressão.
// Todo o processamento do arquivo acontece localmente no navegador.
(() => {
  const $ = id => document.getElementById(id);
  const input = $('adm-schedule-file');
  const area = $('adm-schedule-drop');
  const preview = $('adm-schedule-preview');
  const people = $('adm-schedule-people');
  const status = $('adm-schedule-status');
  const exportButton = $('adm-schedule-export');
  const generalExportButton = $('adm-schedule-export-general');
  const saveButton = $('adm-schedule-save');
  const finalizeButton = $('adm-schedule-finalize');
  const monthInput = $('adm-schedule-month');
  const archiveSelect = $('adm-schedule-archive');
  const operationalTeamSelect = $('adm-schedule-team-select');
  const operationalTeamName = $('adm-schedule-team-name');
  const operationalTeamMembers = $('adm-schedule-team-members');
  const operationalTeamSave = $('adm-schedule-team-save');
  const operationalTeamDelete = $('adm-schedule-team-delete');
  const operationalTeamAdd = $('adm-schedule-team-add');
  const operationalTeamStatus = $('adm-schedule-team-status');
  const operationalTeamLibrary = document.querySelector('.adm-schedule-team-library');
  const printButton = $('adm-schedule-preview-print');
  const generateButton = $('adm-schedule-generate');
  const generateStartButton = $('adm-schedule-generate-start');
  const generationNote = $('adm-schedule-generation-note');
  if (!input || !area || !preview || !people || !status || !exportButton || !generalExportButton) return;

  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const WEEKDAYS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
  const STATE_LABELS = { T: 'Trabalho', V: 'Trabalho validado', F: 'Folga', FO: 'Feriado', FA: 'Férias', R: 'Rever horário', S: 'Sugestão', P: 'A planejar', '-': 'Fora da vigência', '': 'Sem marcação' };
  const STATE_SHORT = { T: 'T', V: 'T', F: 'F', FO: 'FO', FA: 'FA', R: 'Rever', S: 'Sugestão', P: 'Planejar', '-': '', '': '' };
  const MONTH_RE = new RegExp(`\\b(${MONTHS.join('|')})\\s+de\\s+(20\\d{2})\\b`, 'i');
  let schedule = null;
  let scheduleVendedores = [];
  let operationalTeams = [];
  let operationalTeamsFilialId = '';
  let pdfJsPromise = null;
  let brush = 'T', painting = false, undoStack = [], redoStack = [], previewUrl = '';
  let copiedWeek = null;
  if (monthInput) { const now = new Date(); monthInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; }

  const normalize = value => String(value || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const normalizeForMatch = value => normalize(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const setStatus = (message, kind = '') => {
    status.textContent = message;
    status.classList.toggle('is-error', kind === 'error');
    status.classList.toggle('is-success', kind === 'success');
    status.classList.toggle('is-warning', kind === 'warning');
  };

  function titleCasePortuguese(name) {
    const lower = new Set(['da', 'das', 'de', 'do', 'dos', 'e']);
    return normalize(name).toLocaleLowerCase('pt-BR').split(' ').map((word, index) => {
      if (index > 0 && lower.has(word)) return word;
      return word.replace(/^([\p{L}])/u, first => first.toLocaleUpperCase('pt-BR'));
    }).join(' ');
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = import('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs').then(pdfjsLib => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs';
      window.pdfjsLib = pdfjsLib;
      return pdfjsLib;
    }).catch(error => {
      pdfJsPromise = null;
      throw new Error('Não foi possível carregar o leitor de PDF. Confira a conexão e tente novamente.');
    });
    return pdfJsPromise;
  }

  function groupLines(items) {
    const lines = [];
    [...items].sort((a, b) => a.y - b.y || a.x - b.x).forEach(item => {
      let line = lines.find(candidate => Math.abs(candidate.y - item.y) <= 2.5);
      if (!line) { line = { y: item.y, items: [] }; lines.push(line); }
      line.items.push(item);
      line.y = line.items.reduce((sum, value) => sum + value.y, 0) / line.items.length;
    });
    lines.forEach(line => {
      line.items.sort((a, b) => a.x - b.x);
      line.text = normalize(line.items.map(item => item.str).join(' '));
    });
    return lines.sort((a, b) => a.y - b.y);
  }

  function markerForText(item, color) {
    const text = normalize(item.str).replace(/\s/g, '').toLocaleUpperCase('pt-BR');
    if (['FO', 'FERIADO'].includes(text)) return 'FO';
    if (['F.A', 'F.A.', 'FA', 'FÉRIAS', 'FERIAS'].includes(text)) return 'FA';
    if (text === 'T!' || text === 'T⚠') return 'R';
    if (text === 'F') return 'F';
    if (text === '·' || text === '•' || text === '.') return 'P';
    if (text === '-') return '-';
    if (text === 'T') return 'T';
    return null;
  }

  function dominantTextColor(item, viewport, canvasContext) {
    if (!canvasContext || !item.str || !item.width || !item.height) return '';
    const [baseX, baselineY] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    const scale = viewport.scale || 1;
    const left = Math.max(0, Math.floor(baseX - 1));
    const right = Math.min(canvasContext.canvas.width, Math.ceil(baseX + item.width + 1));
    const top = Math.max(0, Math.floor(baselineY - item.height - 2));
    const bottom = Math.min(canvasContext.canvas.height, Math.ceil(baselineY + 1));
    if (right <= left || bottom <= top) return '';
    try {
      const pixels = canvasContext.getImageData(left, top, right - left, bottom - top).data;
      const hues = { green: 0, blue: 0, red: 0, purple: 0 };
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
        if (pixels[i + 3] < 100 || max < 55 || delta < 38) continue;
        let hue = 0;
        if (max === r) hue = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
        else if (max === g) hue = ((b - r) / delta + 2) * 60;
        else hue = ((r - g) / delta + 4) * 60;
        if (hue >= 85 && hue <= 165) hues.green++;
        else if (hue >= 185 && hue <= 260) hues.blue++;
        else if (hue >= 345 || hue <= 18) hues.red++;
        else if (hue >= 260 && hue <= 325) hues.purple++;
      }
      const [color, amount] = Object.entries(hues).sort((a, b) => b[1] - a[1])[0];
      return amount >= 2 ? color : '';
    } catch (_) { return ''; }
  }

  function findMonth(text) {
    const match = normalize(text).toLocaleLowerCase('pt-BR').match(MONTH_RE);
    if (!match) return null;
    return { month: MONTHS.indexOf(match[1]), year: Number(match[2]), monthName: match[1] };
  }

  function findDateHeader(lines, month) {
    const daysInMonth = new Date(month.year, month.month + 1, 0).getDate();
    const candidates = lines.map(line => {
      const dates = line.items.map(item => ({ item, day: /^\d{1,2}$/.test(normalize(item.str)) ? Number(item.str) : 0 }))
        .filter(entry => entry.day >= 1 && entry.day <= daysInMonth);
      const unique = new Set(dates.map(entry => entry.day));
      return { line, dates, uniqueCount: unique.size };
    }).filter(candidate => candidate.uniqueCount >= Math.min(daysInMonth - 1, 27))
      .sort((a, b) => b.uniqueCount - a.uniqueCount);
    const header = candidates[0];
    if (!header) return null;
    const centers = new Map();
    header.dates.forEach(({ item, day }) => centers.set(day, item.x + item.width / 2));
    if (centers.size < daysInMonth - 1) return null;
    const ordered = [...centers.entries()].sort((a, b) => a[0] - b[0]);
    const firstX = ordered[0]?.[1] ?? 0;
    const lastX = ordered[ordered.length - 1]?.[1] ?? 0;
    if (lastX - firstX < daysInMonth * 5) return null;
    return { line: header.line, centers, firstX, lastX, daysInMonth };
  }

  function extractPageItems(page, pdfjsLib) {
    const viewport = page.getViewport({ scale: 1.25 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    return page.render({ canvasContext: context, viewport }).promise.then(async () => {
      const content = await page.getTextContent();
      const items = content.items.filter(item => typeof item.str === 'string' && item.str.trim()).map(item => {
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        return { str: item.str, x, y, width: item.width * viewport.scale, height: item.height * viewport.scale, transform: item.transform, color: '' };
      });
      items.forEach(item => { item.color = dominantTextColor(item, viewport, context); });
      return { items, lines: groupLines(items), viewport, pdfjsLib };
    }).finally(() => { canvas.width = 0; canvas.height = 0; });
  }

  function isNameLine(line, firstDayX, dateY) {
    const leftText = normalize(line.items.filter(item => item.x < firstDayX - 5).map(item => item.str).join(' '));
    const upper = leftText.toLocaleUpperCase('pt-BR');
    const words = leftText.match(/[\p{L}]+/gu) || [];
    return line.y > dateY + 5 && line.items.some(item => item.x < firstDayX - 5)
      && words.length >= 2 && leftText === upper && leftText.length >= 5
      && !/^(COLABORADOR|ESCALADOS POR DIA|JORNADA DE TRABALHO)$/i.test(leftText)
      ? leftText : '';
  }

  function parseMarkers(lines, header) {
    const markerLines = [];
    lines.forEach(line => {
      const cells = [];
      line.items.forEach(item => {
        const marker = markerForText(item, item.color);
        if (!marker) return;
        let nearestDay = null, nearestDistance = Infinity;
        header.centers.forEach((center, day) => {
          const distance = Math.abs((item.x + item.width / 2) - center);
          if (distance < nearestDistance) { nearestDistance = distance; nearestDay = day; }
        });
        if (nearestDay && nearestDistance <= 4.2) cells.push({ day: nearestDay, marker, item });
      });
      if (cells.length >= 2) markerLines.push({ y: line.y, line, cells });
    });
    return markerLines;
  }

  function parseEmployeePage(pageData, month) {
    const { items, lines } = pageData;
    const header = findDateHeader(lines, month);
    if (!header) return [];
    const markerLines = parseMarkers(lines, header);
    if (!markerLines.length) return [];
    const nameCandidates = lines.map(line => ({ line, name: isNameLine(line, header.firstX, header.line.y) }))
      .filter(item => item.name && markerLines.some(row => row.y > item.line.y && row.y - item.line.y < 105));
    nameCandidates.forEach(candidate => {
      const lastNameLine = lines.filter(line => {
        const delta = line.y - candidate.line.y;
        if (delta <= 0 || delta > 24) return false;
        const text = normalize(line.items.filter(item => item.x < header.firstX - 5).map(item => item.str).join(' '));
        const words = text.match(/[\p{L}]+/gu) || [];
        return words.length === 1 && text === text.toLocaleUpperCase('pt-BR');
      }).sort((a, b) => a.y - b.y)[0];
      if (lastNameLine) {
        const fragment = normalize(lastNameLine.items.filter(item => item.x < header.firstX - 5).map(item => item.str).join(' '));
        candidate.name = `${candidate.name} ${fragment}`;
        candidate.personY = lastNameLine.y;
      } else candidate.personY = candidate.line.y;
    });
    const names = [];
    nameCandidates.forEach(candidate => {
      const previous = names[names.length - 1];
      const yDistance = previous ? candidate.personY - previous.y : Infinity;
      if (previous && yDistance > 0 && yDistance < 23) {
        previous.name = `${previous.name} ${candidate.name}`;
        previous.y = candidate.personY;
        previous.lines.push(candidate.line);
      } else names.push({ name: candidate.name, y: candidate.personY, lines: [candidate.line] });
    });
    const employees = new Map();
    markerLines.forEach(row => {
      const owner = names.filter(person => row.y > person.y && row.y - person.y < 105)
        .sort((a, b) => (row.y - a.y) - (row.y - b.y))[0];
      if (!owner) return;
      let person = employees.get(owner);
      if (!person) {
        person = { name: titleCasePortuguese(owner.name), hours: '', situation: '', days: Array(month.daysInMonth).fill(''), _rowY: row.y, _nameY: owner.y };
        employees.set(owner, person);
      }
      person._rowY = row.y;
      row.cells.forEach(cell => { person.days[cell.day - 1] = cell.marker; });
    });
    const result = [...employees.values()];
    result.forEach(person => {
      const nearby = lines.filter(line => Math.abs(line.y - person._rowY) <= 8);
      const rightSideText = nearby.flatMap(line => line.items.filter(item => item.x > header.lastX + 8).map(item => normalize(item.str)));
      person.hours = rightSideText.find(text => /\d+\s*h(?:\s*\d+\s*m)?/i.test(text)) || '';
      const situationText = lines.filter(line => Math.abs(line.y - person._nameY) <= 12)
        .flatMap(line => line.items.filter(item => item.x > header.lastX + 8).map(item => normalize(item.str)));
      person.situation = situationText.find(text => /^(rascunho|validada|validado|pendente|aprovada|aprovado)$/i.test(text)) || '';
    });
    return result;
  }

  async function readSchedule(file) {
    const pdfjsLib = await loadPdfJs();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const loading = pdfjsLib.getDocument({
      data: bytes,
      isEvalSupported: false,
      cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/standard_fonts/',
    });
    const pdf = await loading.promise;
    if (pdf.numPages > 12) throw new Error('Este arquivo tem muitas páginas para uma escala mensal. Envie o PDF de um único mês.');
    const pageData = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      pageData.push(await extractPageItems(page, pdfjsLib));
    }
    const fullText = pageData.flatMap(page => page.items.map(item => item.str)).join(' ');
    const period = findMonth(fullText);
    if (!period) throw new Error('Não encontrei o mês e o ano no PDF. Envie a escala mensal original, sem converter para imagem.');
    period.daysInMonth = new Date(period.year, period.month + 1, 0).getDate();
    const employees = pageData.flatMap(page => parseEmployeePage(page, period));
    const unique = new Map();
    employees.forEach(person => {
      const key = normalizeForMatch(person.name);
      const existing = unique.get(key);
      if (!existing) unique.set(key, person);
      else {
        person.days.forEach((value, index) => { if (value) existing.days[index] = value; });
        if (!existing.hours) existing.hours = person.hours;
        if (!existing.situation) existing.situation = person.situation;
      }
    });
    const peopleList = [...unique.values()];
    if (!peopleList.length) throw new Error('O PDF abriu, mas não consegui reconhecer os nomes e a grade de dias. Confira se é o relatório original exportado pelo RH.');
    if (!peopleList.some(person => person.days.some(Boolean))) throw new Error('Encontrei os colaboradores, mas não consegui ler as marcações da escala.');
    return { period, people: peopleList, filename: file.name };
  }

  function updateDraftLabel() {
    if (!schedule) return;
    const tipo = schedule.situacao === 'conferida' ? 'escala definitiva' : 'rascunho';
    const label = schedule.id && !schedule.isDirty ? 'salva' : 'com alterações não salvas';
    const operacionais = schedule.people.filter(person => person.tipo_colaborador === 'operacional').length;
    const vinculados = schedule.people.filter(person => person.tipo_colaborador !== 'operacional' && person.vendedor_id != null).length;
    $('adm-schedule-count').textContent = `${schedule.people.length} ${schedule.people.length === 1 ? 'colaborador' : 'colaboradores'} · ${vinculados} vinculados a vendas · ${operacionais} operacionais · ${tipo} ${label}`;
    if (saveButton) saveButton.textContent = schedule.situacao === 'conferida' ? 'Salvar alterações' : 'Salvar rascunho';
    if (finalizeButton) {
      finalizeButton.textContent = schedule.situacao === 'conferida' ? 'Confirmar alterações' : 'Tornar escala definitiva';
      finalizeButton.disabled = !schedule.people.length || (schedule.situacao === 'conferida' && !schedule.isDirty);
    }
  }

  function prepararVinculosDeVendedores(vendedores = []) {
    scheduleVendedores = Array.isArray(vendedores) ? vendedores : [];
    const porNome = new Map();
    scheduleVendedores.forEach(vendedor => {
      const chave = normalizeForMatch(vendedor.nome || '');
      if (!chave) return;
      const lista = porNome.get(chave) || [];
      lista.push(vendedor);
      porNome.set(chave, lista);
    });
    schedule?.people?.forEach(person => {
      if (person.tipo_colaborador === 'operacional') { person.vendedor_id = null; return; }
      const idExiste = person.vendedor_id != null && scheduleVendedores.some(v => String(v.id) === String(person.vendedor_id));
      if (idExiste) return;
      const matches = porNome.get(normalizeForMatch(person.name || '')) || [];
      if (matches.length === 1) person.vendedor_id = Number(matches[0].id);
    });
  }

  async function carregarVendedoresParaVinculo() {
    if (typeof loadVendedores !== 'function') { scheduleVendedores = []; return; }
    try { prepararVinculosDeVendedores(await loadVendedores()); }
    catch (error) { console.warn('[escala] não foi possível carregar vendedores para vínculo:', error); scheduleVendedores = []; }
  }

  function erroCadastroEquipe(error) {
    const message = String(error?.message || error || '');
    return /escalas_equipes_operacionais|relation .* does not exist|could not find the table/i.test(message)
      ? 'O cadastro de equipes operacionais ainda não está disponível no Supabase. Aplique supabase/escalas-equipes-operacionais.sql.'
      : `Não foi possível acessar as equipes operacionais: ${message}`;
  }

  function setOperationalTeamStatus(message, kind = '') {
    if (!operationalTeamStatus) return;
    operationalTeamStatus.textContent = message;
    operationalTeamStatus.classList.toggle('is-error', kind === 'error');
    operationalTeamStatus.classList.toggle('is-success', kind === 'success');
  }

  function renderOperationalTeams(selectedId = operationalTeamSelect?.value || '') {
    if (!operationalTeamSelect) return;
    const placeholder = document.createElement('option');
    placeholder.value = ''; placeholder.textContent = 'Nova equipe';
    operationalTeamSelect.replaceChildren(placeholder);
    operationalTeams.forEach(team => {
      const option = document.createElement('option');
      option.value = String(team.id); option.textContent = team.nome;
      operationalTeamSelect.appendChild(option);
    });
    operationalTeamSelect.value = operationalTeams.some(team => String(team.id) === String(selectedId)) ? String(selectedId) : '';
    const selected = operationalTeams.find(team => String(team.id) === operationalTeamSelect.value);
    if (selected) {
      operationalTeamName.value = selected.nome || '';
      operationalTeamMembers.value = (Array.isArray(selected.colaboradores) ? selected.colaboradores : []).join('\n');
    } else if (!selectedId) {
      operationalTeamName.value = '';
      operationalTeamMembers.value = '';
    }
    if (operationalTeamSave) operationalTeamSave.textContent = selected ? 'Atualizar equipe salva' : 'Salvar equipe';
    if (operationalTeamDelete) operationalTeamDelete.disabled = !selected;
  }

  async function carregarEquipesOperacionais(selectedId = operationalTeamSelect?.value || '') {
    const filialId = Number(window.FILIAL_ATUAL_ID);
    if (!window._supabase || !Number.isInteger(filialId) || filialId <= 0) throw new Error('Filial indisponível para carregar as equipes.');
    const { data, error } = await window._supabase.from('escalas_equipes_operacionais')
      .select('id,nome,colaboradores').eq('filial_id', filialId).order('nome');
    if (error) throw new Error(erroCadastroEquipe(error));
    if (Number(window.FILIAL_ATUAL_ID) !== filialId) return [];
    operationalTeams = data || [];
    operationalTeamsFilialId = String(filialId);
    renderOperationalTeams(selectedId);
    setOperationalTeamStatus(`${operationalTeams.length} equipe(s) operacional(is) salvas para esta filial. Nomes usados aqui ficam fora do ranking.`);
    return operationalTeams;
  }

  function nomesEquipeOperacional() {
    const unicos = new Map();
    String(operationalTeamMembers?.value || '').split(/\r?\n/).map(titleCasePortuguese).filter(Boolean)
      .forEach(nome => { const chave = normalizeForMatch(nome); if (chave && !unicos.has(chave)) unicos.set(chave, nome); });
    return [...unicos.values()];
  }

  async function salvarEquipeOperacional() {
    const filialId = Number(window.FILIAL_ATUAL_ID);
    const nome = titleCasePortuguese(operationalTeamName?.value || '');
    const colaboradores = nomesEquipeOperacional();
    if (normalize(nome).length < 2) throw new Error('Informe um nome para a equipe operacional.');
    if (!colaboradores.length) throw new Error('Informe pelo menos um colaborador, com um nome por linha.');
    const selectedId = operationalTeamSelect?.value || '';
    const duplicate = operationalTeams.find(team => normalizeForMatch(team.nome) === normalizeForMatch(nome)
      && String(team.id) !== String(selectedId));
    if (duplicate) throw new Error('Já existe uma equipe com esse nome. Selecione a equipe salva para editá-la.');
    const payload = { nome, colaboradores, atualizado_por: (await window._supabase.auth.getUser()).data?.user?.id || null, atualizado_em: new Date().toISOString() };
    let response;
    if (selectedId) {
      response = await window._supabase.from('escalas_equipes_operacionais').update(payload)
        .eq('filial_id', filialId).eq('id', Number(selectedId)).select('id,nome,colaboradores').single();
    } else {
      response = await window._supabase.from('escalas_equipes_operacionais').insert({ ...payload, filial_id: filialId })
        .select('id,nome,colaboradores').single();
    }
    if (response.error) throw new Error(erroCadastroEquipe(response.error));
    await carregarEquipesOperacionais(response.data.id);
    setOperationalTeamStatus(`Equipe ${response.data.nome} salva. Os nomes poderão ser reutilizados em outras escalas.`, 'success');
    return response.data;
  }

  async function excluirEquipeOperacional() {
    const selectedId = operationalTeamSelect?.value || '';
    const team = operationalTeams.find(item => String(item.id) === String(selectedId));
    if (!team) return;
    if (!confirm(`Excluir o cadastro reutilizável da equipe “${team.nome}”? As escalas mensais já salvas continuam arquivadas.`)) return;
    const { error } = await window._supabase.from('escalas_equipes_operacionais')
      .delete().eq('filial_id', Number(window.FILIAL_ATUAL_ID)).eq('id', Number(selectedId));
    if (error) throw new Error(erroCadastroEquipe(error));
    operationalTeams = operationalTeams.filter(item => String(item.id) !== String(selectedId));
    renderOperationalTeams();
    setStatus(`Cadastro da equipe ${team.nome} excluído. Escalas mensais anteriores foram preservadas.`, 'success');
  }

  async function adicionarEquipeOperacionalNaEscala() {
    const team = operationalTeams.find(item => String(item.id) === String(operationalTeamSelect?.value || ''));
    if (!team) throw new Error('Salve ou selecione uma equipe operacional antes de adicioná-la à escala.');
    const colaboradores = Array.isArray(team.colaboradores) ? team.colaboradores.map(titleCasePortuguese).filter(Boolean) : [];
    if (!colaboradores.length) throw new Error('A equipe salva não tem colaboradores cadastrados. Edite a equipe primeiro.');
    if (!schedule) {
      const [year, monthNumber] = (monthInput?.value || '').split('-').map(Number);
      if (!year || !monthNumber) throw new Error('Selecione o mês da escala.');
      await carregarVendedoresParaVinculo();
      schedule = { situacao: 'rascunho', filename: 'Criada do zero', period: { year, month: monthNumber - 1, daysInMonth: new Date(year, monthNumber, 0).getDate() }, people: [] };
      undoStack = []; redoStack = [];
    }
    const days = schedule.period.daysInMonth;
    const existentes = new Set(schedule.people.filter(person => person.tipo_colaborador === 'operacional'
      && String(person.equipe_operacional_id) === String(team.id)).map(person => normalizeForMatch(person.name)));
    const novos = colaboradores.filter(nome => !existentes.has(normalizeForMatch(nome)));
    if (!novos.length) throw new Error(`${team.nome} já está adicionada à escala deste mês.`);
    snapshot();
    novos.forEach(nome => schedule.people.push({
      name: nome, tipo_colaborador: 'operacional', vendedor_id: null,
      equipe_operacional_id: Number(team.id), equipe_operacional_nome: team.nome,
      hours: '', situation: '', days: Array(days).fill(''),
    }));
    schedule.isDirty = true;
    renderPreview();
    setStatus(`${novos.length} colaborador(es) de ${team.nome} adicionados à escala de ${MONTHS[schedule.period.month]}. Eles não entram no ranking.`, 'success');
  }

  function renderPreview() {
    if (!schedule) return;
    const monthName = MONTHS[schedule.period.month];
    $('adm-schedule-period').textContent = `Escala de ${monthName} de ${schedule.period.year}`;
    updateDraftLabel();
    if (generationNote && schedule.geracao) {
      generationNote.textContent = `Esta escala usa uma sugestão automática baseada no modelo ${schedule.geracao.modelo || '5x2'} e no histórico disponível. Revise os dias antes de confirmar.`;
      generationNote.hidden = false;
      generationNote.classList.toggle('is-warning', Boolean(schedule.geracao.alertaEquipe));
    } else if (generationNote) { generationNote.hidden = true; generationNote.classList.remove('is-warning'); }
    people.replaceChildren();
    const weekSelect = $('adm-schedule-week'), oldWeek = Number(weekSelect.value || 0);
    const mondayOffset = (new Date(schedule.period.year, schedule.period.month, 1).getDay() + 6) % 7;
    const weekCount = Math.ceil((schedule.period.daysInMonth + mondayOffset) / 7);
    weekSelect.replaceChildren(...Array.from({ length: weekCount }, (_, index) => {
      const option = document.createElement('option'), start = Math.max(1, index * 7 - mondayOffset + 1), end = Math.min(schedule.period.daysInMonth, (index + 1) * 7 - mondayOffset);
      option.value = String(index); option.textContent = `${index + 1} · ${String(start).padStart(2, '0')}–${String(end).padStart(2, '0')}`; return option;
    }));
    weekSelect.value = String(Math.min(oldWeek, weekCount - 1));
    $('adm-schedule-paste-week').disabled = !copiedWeek;
    const wrap = document.createElement('div'); wrap.className = 'adm-schedule-board-wrap';
    const table = document.createElement('table'); table.className = 'adm-schedule-board';
    const head = document.createElement('thead'), headerRow = document.createElement('tr');
    const nameHead = document.createElement('th'); nameHead.className = 'adm-schedule-name-cell'; nameHead.textContent = 'COLABORADOR'; headerRow.appendChild(nameHead);
    const weekdayShort = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
    for (let day = 1; day <= schedule.period.daysInMonth; day++) {
      const th = document.createElement('th'); th.innerHTML = `<span>${weekdayShort[new Date(schedule.period.year, schedule.period.month, day).getDay()]}</span><strong>${String(day).padStart(2, '0')}</strong>`;
      if ([0, 6].includes(new Date(schedule.period.year, schedule.period.month, day).getDay())) th.classList.add('is-weekend');
      headerRow.appendChild(th);
    }
    head.appendChild(headerRow); table.appendChild(head);
    const body = document.createElement('tbody');
    schedule.people.forEach((person, personIndex) => {
      const row = document.createElement('tr'), nameCell = document.createElement('th');
      row.dataset.personRow = String(personIndex);
      nameCell.className = 'adm-schedule-name-cell';
      const line = document.createElement('div'); line.className = 'adm-schedule-name-line';
      const dragHandle = document.createElement('button'); dragHandle.type = 'button'; dragHandle.className = 'adm-schedule-drag-handle';
      dragHandle.draggable = true; dragHandle.dataset.dragPerson = String(personIndex);
      dragHandle.setAttribute('aria-label', `Arrastar ${person.name || `colaborador ${personIndex + 1}`} para mudar a ordem`);
      dragHandle.title = 'Segure e arraste para mudar a ordem'; dragHandle.textContent = '⠿';
      const nameField = document.createElement('input'); nameField.value = person.name || ''; nameField.dataset.person = String(personIndex); nameField.dataset.field = 'name'; nameField.setAttribute('aria-label', `Nome do colaborador ${personIndex + 1}`); nameField.autocomplete = 'off';
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'adm-schedule-remove-person'; remove.dataset.removePerson = String(personIndex); remove.setAttribute('aria-label', `Remover ${person.name || 'colaborador'}`); remove.textContent = '×';
      line.append(dragHandle, nameField, remove); nameCell.appendChild(line);
      const linkLabel = document.createElement('label'); linkLabel.className = 'adm-schedule-vendor-link';
      const linkCaption = document.createElement('span');
      if (person.tipo_colaborador === 'operacional') {
        linkCaption.textContent = 'Equipe operacional';
        const teamName = document.createElement('strong'); teamName.className = 'adm-schedule-operational-badge';
        teamName.textContent = person.equipe_operacional_nome || 'Sem equipe';
        linkLabel.append(linkCaption, teamName);
      } else {
        linkCaption.textContent = 'Vincular ao vendedor';
        const linkSelect = document.createElement('select'); linkSelect.dataset.person = String(personIndex); linkSelect.dataset.field = 'vendedor_id';
        linkSelect.setAttribute('aria-label', `Vendedor correspondente a ${person.name || `colaborador ${personIndex + 1}`}`);
        const emptyOption = document.createElement('option'); emptyOption.value = ''; emptyOption.textContent = 'Sem vínculo'; linkSelect.appendChild(emptyOption);
        scheduleVendedores.forEach(vendedor => {
          const option = document.createElement('option'); option.value = String(vendedor.id);
          option.textContent = `${vendedor.nome || 'Vendedor'}${vendedor.tipo ? ` · ${vendedor.tipo}` : ''}`;
          linkSelect.appendChild(option);
        });
        if (person.vendedor_id != null && !scheduleVendedores.some(vendedor => String(vendedor.id) === String(person.vendedor_id))) {
          const option = document.createElement('option'); option.value = String(person.vendedor_id); option.textContent = 'Vínculo anterior'; linkSelect.appendChild(option);
        }
        linkSelect.value = person.vendedor_id == null ? '' : String(person.vendedor_id);
        linkLabel.append(linkCaption, linkSelect);
      }
      nameCell.appendChild(linkLabel);
      const daySummary = daysSummary(person);
      const details = document.createElement('small');
      details.dataset.personSummary = String(personIndex);
      details.title = 'Carga prevista calculada com 8h24 por dia marcado como trabalho.';
      details.textContent = [`${daySummary.work} dias · ${daySummary.hours} previstas`, person.situation].filter(Boolean).join(' · ');
      nameCell.appendChild(details);
      row.appendChild(nameCell);
      for (let dayIndex = 0; dayIndex < schedule.period.daysInMonth; dayIndex++) {
        const td = document.createElement('td'); td.className = 'adm-schedule-cell';
        const state = person.days[dayIndex] || '', date = new Date(schedule.period.year, schedule.period.month, dayIndex + 1);
        const button = document.createElement('button'); button.type = 'button'; button.className = 'adm-schedule-day'; button.dataset.person = String(personIndex); button.dataset.day = String(dayIndex); button.dataset.state = state;
        button.setAttribute('aria-label', `${person.name}, ${dayIndex + 1} de ${monthName}: ${STATE_LABELS[state] || 'sem marcação'}`); button.title = button.getAttribute('aria-label');
        button.textContent = STATE_SHORT[state] || '';
        if ([0, 6].includes(date.getDay())) td.classList.add('is-weekend');
        td.appendChild(button); row.appendChild(td);
      }
      body.appendChild(row);
    });
    table.appendChild(body); wrap.appendChild(table); people.appendChild(wrap);
    preview.hidden = false;
    exportButton.disabled = !schedule.people.length;
    generalExportButton.disabled = !schedule.people.length;
    if (printButton) printButton.disabled = !schedule.people.length;
    if (saveButton) saveButton.disabled = !schedule.people.length;
    if (finalizeButton) finalizeButton.disabled = !schedule.people.length || (schedule.situacao === 'conferida' && !schedule.isDirty);
    if (generateButton) generateButton.disabled = !schedule.people.length;
    $('adm-schedule-undo').disabled = !undoStack.length; $('adm-schedule-redo').disabled = !redoStack.length;
  }

  function snapshot() { if (!schedule) return; undoStack.push(JSON.stringify(schedule)); if (undoStack.length > 30) undoStack.shift(); redoStack = []; }
  function restoreSnapshot(stack, other) { if (!stack.length || !schedule) return; other.push(JSON.stringify(schedule)); schedule = JSON.parse(stack.pop()); schedule.isDirty = true; renderPreview(); }

  function createField(labelText, type, value) {
    const wrap = document.createElement('label');
    wrap.className = 'adm-schedule-person-field';
    const label = document.createElement('span');
    label.textContent = labelText;
    const input = document.createElement('input');
    input.type = type;
    input.value = value || '';
    input.autocomplete = 'off';
    wrap.append(label, input);
    return { wrap, input };
  }

  function daysSummary(person) {
    const summary = person.days.reduce((sum, state) => {
      if (['T', 'V'].includes(state)) sum.work++;
      if (state === 'F') sum.off++;
      if (state === 'FO') sum.holiday++;
      if (state === 'FA') sum.vacation++;
      if (state === 'R') sum.review++;
      return sum;
    }, { work: 0, off: 0, holiday: 0, vacation: 0, review: 0 });
    summary.minutes = summary.work * 504;
    summary.hours = `${Math.floor(summary.minutes / 60)}h${String(summary.minutes % 60).padStart(2, '0')}`;
    return summary;
  }

  function drawPdf(doc, person, period) {
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 14;
    const monthName = MONTHS[period.month];
    const summary = daysSummary(person);
    doc.setFillColor(25, 193, 211); doc.rect(0, 0, pageW * .46, 2.5, 'F');
    doc.setFillColor(76, 105, 255); doc.rect(pageW * .46, 0, pageW * .54, 2.5, 'F');
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
    doc.text('UNI INTERNET  /  DEPARTAMENTO PESSOAL', margin, 12);
    doc.setTextColor(105, 119, 138); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text('ESCALA INDIVIDUAL · ' + monthName.toLocaleUpperCase('pt-BR') + ' ' + period.year, margin, 18);
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(19);
    const nameMaxW = pageW - margin * 2 - 18;
    while (doc.getTextWidth(person.name || 'Colaborador') > nameMaxW && doc.getFontSize() > 12) doc.setFontSize(doc.getFontSize() - 1);
    doc.text(person.name || 'Colaborador', margin, 32);
    doc.setTextColor(107, 118, 133); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text(`Situação da escala: ${person.situation || 'Não informada'}`, margin, 38);
    doc.text('ESCALA DO COLABORADOR', pageW - margin, 12, { align: 'right' });

    const metricY = 46, metricH = 20, gap = 4;
    const metrics = [
      ['HORAS PREVISTAS', summary.hours],
      ['DIAS DE TRABALHO', String(summary.work)],
      ['FOLGAS', String(summary.off)],
      ['FÉRIAS', String(summary.vacation)],
    ];
    const metricW = (pageW - margin * 2 - gap * (metrics.length - 1)) / metrics.length;
    metrics.forEach((metric, i) => {
      const x = margin + i * (metricW + gap);
      doc.setFillColor(245, 248, 251); doc.setDrawColor(219, 227, 236); doc.roundedRect(x, metricY, metricW, metricH, 2, 2, 'FD');
      doc.setTextColor(102, 117, 136); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.text(metric[0], x + 3, metricY + 6);
      doc.setTextColor(18, 39, 61); doc.setFontSize(10); doc.text(metric[1], x + 3, metricY + 15);
    });
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('Calendário de trabalho', margin, 77);
    doc.setTextColor(105, 119, 138); doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.text('Confira seus dias de trabalho, folgas, feriados e férias.', margin, 82);

    const gridY = 89, gridW = pageW - margin * 2, dayW = gridW / 7, weekdayH = 7;
    const monthStart = new Date(period.year, period.month, 1).getDay();
    const mondayOffset = (monthStart + 6) % 7;
    const weekCount = Math.ceil((mondayOffset + period.daysInMonth) / 7);
    const rowH = Math.min(26, 150 / weekCount);
    WEEKDAYS.forEach((day, i) => {
      const x = margin + i * dayW;
      doc.setFillColor(234, 241, 248); doc.setDrawColor(218, 226, 236); doc.rect(x, gridY, dayW, weekdayH, 'FD');
      doc.setTextColor(76, 94, 116); doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.text(day, x + dayW / 2, gridY + 4.7, { align: 'center' });
    });
    const monthDays = Array.from({ length: period.daysInMonth }, (_, i) => i + 1);
    const statusColors = {
      T: { text: [37, 120, 184], fill: [233, 244, 255], edge: [177, 211, 244] },
      V: { text: [28, 127, 91], fill: [230, 248, 240], edge: [176, 226, 204] },
      F: { text: [150, 103, 13], fill: [255, 247, 224], edge: [241, 215, 151] },
      FO: { text: [13, 126, 119], fill: [224, 247, 244], edge: [147, 220, 212] },
      FA: { text: [103, 78, 174], fill: [244, 239, 255], edge: [209, 195, 242] },
      R: { text: [171, 68, 53], fill: [255, 239, 235], edge: [244, 192, 183] },
      S: { text: [103, 78, 174], fill: [244, 239, 255], edge: [209, 195, 242] },
      P: { text: [91, 108, 124], fill: [242, 245, 248], edge: [214, 222, 230] },
      '-': { text: [117, 128, 140], fill: [247, 248, 250], edge: [225, 229, 234] },
      '': { text: [117, 128, 140], fill: [255, 255, 255], edge: [225, 229, 234] },
    };
    monthDays.forEach(day => {
      const cellIndex = mondayOffset + day - 1;
      const row = Math.floor(cellIndex / 7), column = cellIndex % 7;
      const x = margin + column * dayW, y = gridY + weekdayH + row * rowH;
      const state = person.days[day - 1] || '';
      const colors = statusColors[state] || statusColors[''];
      doc.setFillColor(...(column >= 5 ? [247, 249, 252] : [255, 255, 255])); doc.setDrawColor(218, 226, 236); doc.rect(x, y, dayW, rowH, 'FD');
      doc.setTextColor(24, 43, 63); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(String(day).padStart(2, '0'), x + 3, y + 6);
      const label = STATE_SHORT[state] || STATE_SHORT[''];
      const chipW = dayW - 5, chipH = 9, chipY = y + 9;
      doc.setFillColor(...colors.fill); doc.setDrawColor(...colors.edge); doc.roundedRect(x + 2.5, chipY, chipW, chipH, 1.3, 1.3, 'FD');
      doc.setTextColor(...colors.text); doc.setFont('helvetica', 'bold'); doc.setFontSize(state === 'FA' ? 5.2 : 6.2);
      doc.text(label, x + dayW / 2, chipY + 5.9, { align: 'center', maxWidth: chipW - 1 });
      if (state === 'R') {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(5); doc.setTextColor(105, 119, 138);
        doc.text('Conferir', x + dayW / 2, y + rowH - 2.5, { align: 'center' });
      }
    });

    const legendY = gridY + weekdayH + weekCount * rowH + 7;
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.text('Legenda', margin, legendY);
    const stateLabels = { T: 'Trabalho', V: 'Trabalho', F: 'Folga', FO: 'Feriado', FA: 'Férias', R: 'Rever horário', S: 'Sugestão', P: 'A planejar', '-': 'Fora da vigência', '': 'Sem marcação' };
    const stateOrder = ['T', 'V', 'F', 'FO', 'FA', 'R', 'S', 'P', '-', ''];
    const presentStates = new Set(person.days);
    const seenLegendCodes = new Set();
    const legendItems = stateOrder
      .filter(state => presentStates.has(state))
      .map(state => {
        const code = state === 'V' ? 'T' : state;
        if (seenLegendCodes.has(code)) return null;
        seenLegendCodes.add(code);
        return [code, stateLabels[state], statusColors[state] || statusColors['']];
      })
      .filter(Boolean);
    if (Array.from({ length: period.daysInMonth }, (_, i) => new Date(period.year, period.month, i + 1).getDay()).some(day => day === 0 || day === 6)) {
      legendItems.push(['', 'Fim de semana', { text: [90, 103, 119], fill: [247, 249, 252], edge: [218, 226, 236] }]);
    }
    let legendX = margin, legendLineY = legendY + 6;
    legendItems.forEach(([code, label, colors]) => {
      const itemW = doc.getTextWidth(label) + 15;
      if (legendX + itemW > pageW - margin) { legendX = margin; legendLineY += 8; }
      doc.setFillColor(...colors.fill); doc.setDrawColor(...colors.edge); doc.roundedRect(legendX, legendLineY - 3.7, 6, 5.5, 1, 1, 'FD');
      if (code) { doc.setTextColor(...colors.text); doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.text(code, legendX + 3, legendLineY, { align: 'center' }); }
      doc.setTextColor(94, 108, 124); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.4); doc.text(label, legendX + 8, legendLineY);
      legendX += itemW;
    });
    doc.setDrawColor(224, 230, 237); doc.line(margin, pageH - 13, pageW - margin, pageH - 13);
    doc.setTextColor(117, 128, 140); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5);
    const emitidaEm = new Date().toLocaleString('pt-BR', { timeZone: 'America/Manaus', dateStyle: 'short', timeStyle: 'short' });
    doc.text(`Escala organizada pela equipe da filial · Emitida em ${emitidaEm}`, margin, pageH - 8, { maxWidth: pageW - margin * 2 });
  }

  function drawMonthlyOverviewPage(doc, monthSchedule, pagePeople, pageIndex, pageCount) {
    const { period } = monthSchedule;
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 8;
    const monthName = MONTHS[period.month];
    const tableX = margin, headerY = 39, headerH = 15;
    const tableW = pageW - margin * 2;
    const nameW = 72;
    const dayW = (tableW - nameW) / period.daysInMonth;
    const dayStartX = tableX + nameW;
    const rowH = Math.min(22, 108 / Math.max(pagePeople.length, 1));
    const colors = {
      T: { text: [37, 120, 184], fill: [233, 244, 255], edge: [177, 211, 244] },
      V: { text: [28, 127, 91], fill: [230, 248, 240], edge: [176, 226, 204] },
      F: { text: [132, 87, 10], fill: [255, 237, 186], edge: [232, 190, 96] },
      FO: { text: [13, 126, 119], fill: [224, 247, 244], edge: [147, 220, 212] },
      FA: { text: [103, 78, 174], fill: [244, 239, 255], edge: [209, 195, 242] },
      R: { text: [171, 68, 53], fill: [255, 239, 235], edge: [244, 192, 183] },
      S: { text: [103, 78, 174], fill: [244, 239, 255], edge: [209, 195, 242] },
      P: { text: [91, 108, 124], fill: [242, 245, 248], edge: [214, 222, 230] },
      '-': { text: [117, 128, 140], fill: [247, 248, 250], edge: [225, 229, 234] },
      '': { text: [117, 128, 140], fill: [255, 255, 255], edge: [225, 229, 234] },
    };

    doc.setFillColor(25, 193, 211); doc.rect(0, 0, pageW * .46, 2.2, 'F');
    doc.setFillColor(76, 105, 255); doc.rect(pageW * .46, 0, pageW * .54, 2.2, 'F');
    const logoColorida = document.querySelector('.header-logo .logo-light')?.src;
    if (logoColorida) {
      try { doc.addImage(logoColorida, 'PNG', margin, 4, 25, 16.7); }
      catch (error) { console.warn('[escala mensal] não foi possível inserir a logo colorida:', error); }
    }
    const filialNome = window.FILIAL_ATUAL?.nome || document.getElementById('filial-atual-nome')?.textContent?.trim() || 'UNI Internet';
    const titleX = margin + 30;
    doc.setTextColor(71, 91, 112); doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
    doc.text('ESCALA DA EQUIPE', titleX, 8);
    doc.setTextColor(18, 39, 61); doc.setFontSize(10);
    doc.text(filialNome, titleX, 14, { maxWidth: 170 });
    doc.setFontSize(16); doc.text(`${monthName.toLocaleUpperCase('pt-BR')} ${period.year}`, titleX, 23);
    doc.setTextColor(91, 107, 124); doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    const totalOperacionais = monthSchedule.people.filter(person => person.tipo_colaborador === 'operacional').length;
    doc.text(`${monthSchedule.people.length} colaboradores${totalOperacionais ? ` · ${totalOperacionais} operacionais` : ''} · dias 01 a ${String(period.daysInMonth).padStart(2, '0')}`, titleX, 30, { maxWidth: 170 });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5);
    doc.text(pageCount > 1 ? `EQUIPE  ·  PÁGINA ${pageIndex + 1} DE ${pageCount}` : 'VISÃO MENSAL DA EQUIPE', pageW - margin, 12, { align: 'right' });

    doc.setFillColor(233, 240, 247); doc.setDrawColor(211, 221, 232);
    doc.rect(tableX, headerY, nameW, headerH, 'FD');
    doc.setTextColor(63, 81, 101); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.7);
    doc.text('COLABORADOR  /  EQUIPE', tableX + 3, headerY + 8);
    const weekdayShort = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
    for (let day = 1; day <= period.daysInMonth; day++) {
      const columnX = dayStartX + (day - 1) * dayW;
      const weekday = new Date(period.year, period.month, day).getDay();
      const weekend = weekday === 0 || weekday === 6;
      doc.setFillColor(...(weekend ? [209, 223, 236] : [233, 240, 247]));
      doc.setDrawColor(211, 221, 232); doc.rect(columnX, headerY, dayW, headerH, 'FD');
      doc.setTextColor(48, 66, 86); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.1);
      doc.text(String(day).padStart(2, '0'), columnX + dayW / 2, headerY + 6, { align: 'center' });
      doc.setTextColor(78, 96, 116); doc.setFontSize(4.9);
      doc.text(weekdayShort[weekday], columnX + dayW / 2, headerY + 11.8, { align: 'center' });
    }
    pagePeople.forEach((person, index) => {
      const y = headerY + headerH + index * rowH;
      const rowFill = index % 2 ? [249, 251, 253] : [255, 255, 255];
      doc.setFillColor(...rowFill); doc.setDrawColor(222, 229, 236); doc.rect(tableX, y, nameW, rowH, 'FD');
      const operacional = person.tipo_colaborador === 'operacional';
      doc.setFillColor(...(operacional ? [113, 96, 181] : [25, 193, 211])); doc.rect(tableX, y, 1.2, rowH, 'F');
      const name = person.name || 'Colaborador';
      doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(operacional ? 8.2 : 9.2);
      while (doc.getTextWidth(name) > nameW - 9 && doc.getFontSize() > 6) doc.setFontSize(doc.getFontSize() - .2);
      const nameFontSize = doc.getFontSize();
      if (operacional) {
        doc.setFontSize(5.2); doc.setTextColor(105, 91, 164);
        doc.text(String(person.equipe_operacional_nome || 'EQUIPE OPERACIONAL').toLocaleUpperCase('pt-BR'), tableX + 4, y + 4.1, { maxWidth: nameW - 8 });
        doc.setFontSize(nameFontSize); doc.setTextColor(18, 39, 61);
        doc.text(name, tableX + 4, y + rowH / 2 + 3.3, { maxWidth: nameW - 9 });
      } else {
        doc.text(name, tableX + 4, y + rowH / 2 + 2.8, { maxWidth: nameW - 9 });
      }

      person.days.forEach((state, dayIndex) => {
        const day = dayIndex + 1;
        const x = dayStartX + dayIndex * dayW;
        const weekday = new Date(period.year, period.month, day).getDay();
        const weekend = weekday === 0 || weekday === 6;
        const statusColor = colors[state] || colors[''];
        doc.setFillColor(...(weekend ? [232, 240, 247] : rowFill));
        doc.setDrawColor(229, 234, 240); doc.rect(x, y, dayW, rowH, 'FD');
        if (state === '-') {
          // Hífen explícito no arquivo do RH indica fora da vigência; célula vazia é ausência de marcação.
          doc.setFillColor(225, 233, 241); doc.setDrawColor(215, 224, 233);
          doc.rect(x + .3, y + .3, dayW - .6, rowH - .6, 'FD');
          doc.setTextColor(125, 140, 156); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.4);
          doc.text('—', x + dayW / 2, y + rowH / 2 + 2, { align: 'center' });
        } else if (state) {
          doc.setFillColor(...statusColor.fill); doc.setDrawColor(...statusColor.edge);
          const pillH = Math.min(7.5, rowH - 4);
          const pillY = y + (rowH - pillH) / 2;
          doc.roundedRect(x + .7, pillY, dayW - 1.4, pillH, 1.2, 1.2, 'FD');
          doc.setTextColor(...statusColor.text); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.6);
          doc.setFontSize(state === 'FA' ? 4.7 : 5.6);
          doc.text(state, x + dayW / 2, pillY + pillH / 2 + 1.8, { align: 'center' });
        }
      });
    });

    const tableBottom = headerY + headerH + pagePeople.length * rowH;
    // Realça a separação de cada semana para facilitar a leitura horizontal.
    for (let day = 1; day < period.daysInMonth; day++) {
      if (new Date(period.year, period.month, day).getDay() !== 0) continue;
      const x = dayStartX + day * dayW;
      doc.setDrawColor(137, 156, 175); doc.setLineWidth(.5); doc.line(x, headerY, x, tableBottom);
    }
    doc.setLineWidth(.2);
    const legendTop = tableBottom + 8;
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
    doc.text('LEGENDA', margin, legendTop);
    const presentStates = new Set(pagePeople.flatMap(person => person.days));
    const legendItems = [
      ['T', 'Trabalho'], ['F', 'Folga'], ['FO', 'Feriado'], ['FA', 'Férias'],
      ...[['R', 'Rever horário'], ['S', 'Sugestão'], ['P', 'A planejar'], ['-', 'Fora da vigência'], ['', 'Sem marcação']]
        .filter(([code]) => code ? presentStates.has(code) : presentStates.has('')),
    ];
    if (Array.from({ length: period.daysInMonth }, (_, i) => new Date(period.year, period.month, i + 1).getDay()).some(day => day === 0 || day === 6)) {
      legendItems.push(['weekend', 'Fim de semana']);
    }
    let legendX = margin, legendY = legendTop + 8;
    legendItems.forEach(([code, label]) => {
      const swatch = code === 'weekend'
        ? { text: [78, 96, 116], fill: [232, 240, 247], edge: [211, 221, 232] }
        : code ? colors[code] : { text: [90, 103, 119], fill: [255, 255, 255], edge: [218, 226, 236] };
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.3);
      const itemW = doc.getTextWidth(label) + 17;
      if (legendX + itemW > pageW - margin) { legendX = margin; legendY += 8; }
      doc.setFillColor(...swatch.fill); doc.setDrawColor(...swatch.edge); doc.roundedRect(legendX, legendY - 3.7, 6, 5.5, 1, 1, 'FD');
      if (code && code !== 'weekend') {
        doc.setTextColor(...swatch.text); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.8);
        doc.text(code, legendX + 3, legendY, { align: 'center' });
      }
      doc.setTextColor(74, 91, 109); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.3); doc.text(label, legendX + 8, legendY);
      legendX += itemW;
    });
    doc.setDrawColor(224, 230, 237); doc.setLineWidth(.2); doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setTextColor(117, 128, 140); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2);
    const origem = monthSchedule.filename === 'Criada do zero' ? 'Montada no painel' : 'Organizada a partir do arquivo do RH';
    const emitidaEm = new Date().toLocaleString('pt-BR', {
      timeZone: 'America/Manaus', dateStyle: 'short', timeStyle: 'short',
    });
    doc.text(`${origem} · ${window.FILIAL_ATUAL?.nome || 'UNI Internet'} · Emitida em ${emitidaEm}`, margin, pageH - 5, {
      maxWidth: pageW - margin * 2 - 30,
    });
    doc.text(`Página ${pageIndex + 1} de ${pageCount}`, pageW - margin, pageH - 5, { align: 'right' });
  }

  async function buildPdf(kind = 'individual') {
    if (!schedule || !schedule.people.length) return null;
    if (!window.jspdf?.jsPDF && typeof carregarLibsAdmin === 'function') await carregarLibsAdmin(['pdf']);
    const JsPDF = window.jspdf?.jsPDF;
    if (!JsPDF) throw new Error('O gerador de PDF ainda não está disponível. Tente novamente em instantes.');
    const rowsPerPage = 7;
    const overviewPages = Math.ceil(schedule.people.length / rowsPerPage);
    const doc = new JsPDF({ orientation: kind === 'individual' ? 'portrait' : 'landscape', unit: 'mm', format: 'a4', compress: true });
    if (kind !== 'individual') {
      for (let pageIndex = 0; pageIndex < overviewPages; pageIndex++) {
        if (pageIndex) doc.addPage('a4', 'landscape');
        const start = pageIndex * rowsPerPage;
        drawMonthlyOverviewPage(doc, schedule, schedule.people.slice(start, start + rowsPerPage), pageIndex, overviewPages);
      }
    }
    if (kind !== 'general') {
      schedule.people.forEach((person, index) => {
        if (kind === 'complete' || index) doc.addPage('a4', 'portrait');
        drawPdf(doc, person, schedule.period);
      });
    }
    return doc;
  }

  async function buildIndividualZip(monthSlug) {
    if ((!window.jspdf?.jsPDF || typeof JSZip === 'undefined') && typeof carregarLibsAdmin === 'function') await carregarLibsAdmin(['pdf', 'zip']);
    if (!window.jspdf?.jsPDF) throw new Error('O gerador de PDF ainda não está disponível. Tente novamente.');
    if (typeof JSZip === 'undefined') throw new Error('O compactador de arquivos ainda não está disponível. Tente novamente.');
    const zip = new JSZip();
    schedule.people.forEach((person, index) => {
      const individualDoc = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      drawPdf(individualDoc, person, schedule.period);
      const safeName = normalize(person.name || 'Colaborador')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Colaborador';
      const prefix = String(index + 1).padStart(2, '0');
      const fileName = `${prefix}_${safeName}_Escala_${monthSlug}_${schedule.period.year}.pdf`;
      zip.file(fileName, individualDoc.output('blob'));
    });
    return zip.generateAsync({ type: 'blob' });
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = fileName; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportPdf(kind = 'individual', previewOnly = false) {
    if (!schedule || !schedule.people.length) return;
    if (schedule.people.some(person => !normalize(person.name))) {
      setStatus('Preencha o nome de todos os colaboradores antes de gerar o PDF.', 'error');
      return;
    }
    exportButton.disabled = true;
    generalExportButton.disabled = true;
    const activeButton = kind === 'general' ? generalExportButton : exportButton;
    const originalText = activeButton.textContent;
    activeButton.textContent = 'Preparando PDF…';
    setStatus(kind === 'general' ? 'Montando a visão geral da equipe…' : kind === 'individual' && !previewOnly ? 'Separando um PDF para cada colaborador…' : 'Montando as páginas individuais…');
    try {
      const monthSlug = MONTHS[schedule.period.month].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (kind === 'individual' && !previewOnly) {
        const zipBlob = await buildIndividualZip(monthSlug);
        downloadBlob(zipBlob, `Escalas_Individuais_${monthSlug}_${schedule.period.year}.zip`);
        setStatus(`ZIP gerado com ${schedule.people.length} PDFs, um arquivo por colaborador.`, 'success');
        return;
      }
      const doc = await buildPdf(kind);
      if (previewOnly) {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(doc.output('blob'));
        $('adm-schedule-print-frame').src = previewUrl;
        $('adm-schedule-print-dialog').showModal();
        setStatus('Prévia pronta. Revise a escala antes de imprimir ou compartilhar.', 'success');
      } else if (kind === 'general' || kind === 'complete') {
        doc.save(`Escala_${kind === 'complete' ? 'completa' : 'geral'}_${monthSlug}_${schedule.period.year}.pdf`);
        setStatus(`PDF geral gerado com todos os ${schedule.period.daysInMonth} dias e ${schedule.people.length} colaboradores.`, 'success');
      }
    } catch (error) {
      console.error('[exportarEscalaImpressao]', error);
      setStatus(error.message || 'Não foi possível gerar o PDF. Tente novamente.', 'error');
    } finally {
      exportButton.disabled = !schedule?.people?.length;
      generalExportButton.disabled = !schedule?.people?.length;
      if (printButton) printButton.disabled = !schedule?.people?.length;
      activeButton.textContent = originalText;
    }
  }

  async function persistDraft(situacao = schedule?.situacao || 'rascunho', { skipOverwriteConfirm = false } = {}) {
    if (!schedule) return;
    const db = window._supabase, filialId = Number(window.FILIAL_ATUAL_ID);
    if (!db || !Number.isInteger(filialId) || filialId <= 0) throw new Error('Não consegui identificar a filial ativa para salvar a escala.');
    const { data: auth } = await db.auth.getUser();
    const userId = auth?.user?.id;
    if (!userId) throw new Error('Sua sessão expirou. Entre novamente para salvar o rascunho.');
    if (!schedule.id) {
      const { data: existing, error: lookupError } = await db.from('escalas_mensais').select('id').eq('filial_id', filialId).eq('ano', schedule.period.year).eq('mes', schedule.period.month + 1).maybeSingle();
      if (lookupError) throw new Error(lookupError.message?.includes('escalas_mensais') ? 'A tabela de escalas ainda não foi criada no Supabase. Aplique supabase/escalas-mensais.sql.' : `Não foi possível conferir se já existe um rascunho: ${lookupError.message}`);
      if (existing && !skipOverwriteConfirm && !confirm('Já existe uma escala salva para este mês. Deseja atualizar a versão existente?')) return false;
      if (existing) schedule.id = existing.id;
    }
    const row = { filial_id: filialId, ano: schedule.period.year, mes: schedule.period.month + 1, dados: { versao: 1, arquivo_origem: schedule.filename || '', period: schedule.period, people: schedule.people, geracao: schedule.geracao || null }, situacao, atualizado_por: userId, atualizado_em: new Date().toISOString() };
    const { data, error } = await db.from('escalas_mensais').upsert(row, { onConflict: 'filial_id,ano,mes' }).select('id').single();
    if (error) throw new Error(error.message?.includes('escalas_mensais') ? 'A tabela de escalas ainda não foi criada no Supabase. Aplique supabase/escalas-mensais.sql.' : `Falha ao salvar a escala: ${error.message}`);
    schedule.id = data.id; schedule.situacao = situacao; schedule.isDirty = false; renderPreview();
    window.invalidarCacheEscalaDefinitivaAnalitica?.();
    return true;
  }

  async function atualizarHistoricoEscalas() {
    const db = window._supabase, filialId = Number(window.FILIAL_ATUAL_ID);
    if (!db || !Number.isInteger(filialId) || filialId <= 0) throw new Error('Não consegui identificar a filial ativa para carregar o histórico.');
    const { data, error } = await db.from('escalas_mensais').select('ano,mes,situacao,atualizado_em').eq('filial_id', filialId).order('ano', { ascending: false }).order('mes', { ascending: false });
    if (error) throw new Error(error.message?.includes('escalas_mensais') ? 'A tabela de escalas ainda não foi criada no Supabase. Aplique supabase/escalas-mensais.sql.' : `Não foi possível carregar o histórico: ${error.message}`);
    const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = data?.length ? 'Selecione uma escala salva' : 'Nenhuma escala salva';
    archiveSelect.replaceChildren(placeholder);
    (data || []).forEach(item => {
      const option = document.createElement('option'); option.value = `${item.ano}-${String(item.mes).padStart(2, '0')}`;
      option.textContent = `${MONTHS[item.mes - 1]} de ${item.ano} · ${item.situacao === 'conferida' ? 'definitiva' : 'rascunho'}`;
      archiveSelect.appendChild(option);
    });
    return data || [];
  }

  async function loadDraft() {
    const month = archiveSelect?.value || monthInput?.value;
    if (!month) throw new Error('Selecione um mês ou escolha uma escala no histórico.');
    const [year, monthNumber] = month.split('-').map(Number), filialId = Number(window.FILIAL_ATUAL_ID);
    const { data, error } = await window._supabase.from('escalas_mensais').select('id,dados,situacao,atualizado_em').eq('filial_id', filialId).eq('ano', year).eq('mes', monthNumber).maybeSingle();
    if (error) throw new Error(error.message?.includes('escalas_mensais') ? 'A tabela de escalas ainda não foi criada no Supabase. Aplique supabase/escalas-mensais.sql.' : `Não foi possível carregar a escala salva: ${error.message}`);
    if (!data) throw new Error('Ainda não há escala salva para esse mês nesta filial.');
    const payload = data.dados || {};
    schedule = { id: data.id, situacao: data.situacao || 'rascunho', isDirty: false, filename: payload.arquivo_origem || 'Escala salva', period: payload.period || { year, month: monthNumber - 1, daysInMonth: new Date(year, monthNumber, 0).getDate() }, people: (payload.people || []).map(person => ({ ...person, days: Array.from({ length: new Date(year, monthNumber, 0).getDate() }, (_, i) => person.days?.[i] || '') })), geracao: payload.geracao || null };
    monthInput.value = `${year}-${String(monthNumber).padStart(2, '0')}`;
    await carregarVendedoresParaVinculo();
    $('adm-schedule-file-name').textContent = `Escala ${data.situacao === 'conferida' ? 'definitiva' : 'em rascunho'} · ${MONTHS[monthNumber - 1]} de ${year}`;
    undoStack = []; redoStack = []; renderPreview(); setStatus(`Escala ${data.situacao === 'conferida' ? 'definitiva' : 'em rascunho'} carregada do histórico.`, 'success');
  }

  function validarRegrasObrigatorias() {
    if (!schedule) return [];
    const { year, month, daysInMonth } = schedule.period;
    const issues = [];
    for (let day = 1; day <= daysInMonth; day++) {
      if (new Date(year, month, day).getDay() !== 0) continue;
      const workingSunday = schedule.people.filter(person => !['F', 'FO', 'FA'].includes(person.days?.[day - 1] || '')).map(person => person.name);
      if (workingSunday.length) issues.push(`Domingo ${day}: ${workingSunday.slice(0, 2).join(', ')} precisa(m) ficar de folga.`);
    }
    const opaPeople = schedule.people.filter(person => {
      if (person.tipo_colaborador === 'operacional') return false;
      const seller = vendedorDaPessoa(person);
      return String(seller?.tipo || '').toLocaleLowerCase('pt-BR') === 'interno' && seller?.participa_ranking !== false;
    });
    const comerciaisNaEscala = schedule.people.some(person => person.tipo_colaborador !== 'operacional');
    if (comerciaisNaEscala && !scheduleVendedores.length) {
      issues.push('Não foi possível carregar os vendedores para validar a cobertura interna do OPA. Recarregue os dados da filial.');
    } else if (comerciaisNaEscala) {
      const internosAtivos = scheduleVendedores.filter(seller => String(seller.tipo || '').toLocaleLowerCase('pt-BR') === 'interno');
      const ausentes = internosAtivos.filter(seller => !schedule.people.some(person => person.tipo_colaborador !== 'operacional'
        && (String(person.vendedor_id || '') === String(seller.id) || normalizeForMatch(person.name || '') === normalizeForMatch(seller.nome || ''))));
      if (ausentes.length) issues.push(`Inclua e vincule os vendedores internos ausentes da escala: ${ausentes.slice(0, 2).map(seller => seller.nome).join(', ')}.`);
    }
    if (opaPeople.length) {
      for (let day = 1; day <= daysInMonth; day++) {
        if (new Date(year, month, day).getDay() === 0) continue;
        if (!opaPeople.some(person => ['T', 'V'].includes(person.days?.[day - 1]))) issues.push(`Dia ${day}: falta pelo menos um interno escalado para o OPA.`);
      }
    }
    for (let monday = 1; monday + 6 <= daysInMonth; monday++) {
      if (new Date(year, month, monday).getDay() !== 1) continue;
      const weekDays = Array.from({ length: 7 }, (_, index) => monday + index);
      schedule.people.forEach(person => {
        const states = weekDays.map(day => person.days?.[day - 1] || '');
        if (states.some(state => ['FO', 'FA'].includes(state))) return;
        const workDays = states.filter(state => ['T', 'V'].includes(state)).length;
        const restDays = states.filter(state => state === 'F').length;
        if (workDays !== 5 || restDays !== 2) issues.push(`${person.name}: semana de ${monday} a ${monday + 6} não está em 5x2.`);
      });
    }
    return issues;
  }

  async function tornarEscalaDefinitiva() {
    if (!schedule) return;
    const semNome = schedule.people.filter(person => !normalize(person.name)).length;
    if (semNome) {
      setStatus(`Preencha o nome de ${semNome} colaborador(es) antes de confirmar a escala definitiva.`, 'error');
      return;
    }
    const pendencias = schedule.people.reduce((total, person) => total + person.days.filter(state => state === 'R').length, 0);
    if (pendencias) {
      setStatus(`Resolva as ${pendencias} marcações de revisão (R) antes de confirmar a escala.`, 'error');
      return;
    }
    const regrasPendentes = validarRegrasObrigatorias();
    if (regrasPendentes.length) {
      setStatus(`A escala ainda não atende às regras obrigatórias: ${regrasPendentes.slice(0, 3).join(' · ')}${regrasPendentes.length > 3 ? ` · e mais ${regrasPendentes.length - 3} ajuste(s)` : ''}`, 'error');
      return;
    }
    const semMarcacao = schedule.people.reduce((total, person) => total + person.days.filter(state => !state).length, 0);
    const semVinculo = schedule.people.filter(person => person.tipo_colaborador !== 'operacional' && person.vendedor_id == null).length;
    const operacionais = schedule.people.filter(person => person.tipo_colaborador === 'operacional').length;
    const alertas = [
      semMarcacao ? `${semMarcacao} dia(s) sem marcação permanecerão sem escala.` : '',
      semVinculo ? `${semVinculo} colaborador(es) sem vínculo com o cadastro de vendedor não terão os dias associados no relatório analítico.` : '',
      operacionais ? `${operacionais} pessoa(s) de equipe(s) operacional(is) serão incluídas somente na escala impressa e ficarão fora dos indicadores comerciais e do ranking.` : '',
    ].filter(Boolean).join('\n');
    const mensagem = `Confirmar a escala de ${MONTHS[schedule.period.month]} de ${schedule.period.year} como definitiva? Ela ficará arquivada para esta filial e poderá ser consultada depois. Se já existir uma escala deste mês, esta confirmação atualizará o registro salvo.${alertas ? `\n\n${alertas}` : ''}`;
    if (!confirm(mensagem)) return;
    if (finalizeButton) finalizeButton.disabled = true;
    setStatus('Salvando e arquivando a escala definitiva…');
    try {
      if (await persistDraft('conferida', { skipOverwriteConfirm: true })) {
        setStatus('Escala definitiva salva e arquivada para esta filial e este mês.', 'success');
        try { await atualizarHistoricoEscalas(); } catch (error) { console.warn('[escala] histórico não atualizado após salvar:', error); }
      } else setStatus('A escala existente foi mantida.');
    } catch (error) { setStatus(error.message || 'Não foi possível arquivar a escala definitiva.', 'error'); }
    finally { if (finalizeButton) finalizeButton.disabled = !schedule?.people?.length || (schedule.situacao === 'conferida' && !schedule.isDirty); }
  }

  function vendedorDaPessoa(person) {
    if (person.vendedor_id != null) return scheduleVendedores.find(item => String(item.id) === String(person.vendedor_id)) || null;
    const matches = scheduleVendedores.filter(item => normalizeForMatch(item.nome || '') === normalizeForMatch(person.name || ''));
    return matches.length === 1 ? matches[0] : null;
  }

  function identidadeDaPessoa(person) {
    const vendedor = vendedorDaPessoa(person);
    return vendedor ? `v:${vendedor.id}` : `n:${normalizeForMatch(person.name || '')}`;
  }

  function periodoChave(ano, mes) { return Number(ano) * 12 + Number(mes); }

  async function carregarBaseGerador(ano, mes, filialId) {
    const db = window._supabase;
    const [escalaResponse, opaResponse] = await Promise.all([
      db.from('escalas_mensais').select('ano,mes,dados').eq('filial_id', filialId)
        .eq('situacao', 'conferida').order('ano', { ascending: false }).order('mes', { ascending: false }).limit(18),
      db.from('opa_resultados_mensais').select('vendedor_id,ano,mes,encerrados,transferidos')
        .eq('filial_id', filialId).order('ano', { ascending: false }).order('mes', { ascending: false }).limit(3000),
    ]);
    if (escalaResponse.error) throw new Error(`Não foi possível ler o histórico de escalas: ${escalaResponse.error.message}`);
    if (opaResponse.error) throw new Error(`Não foi possível consultar o histórico do OPA: ${opaResponse.error.message}`);
    const targetKey = periodoChave(ano, mes);
    const priorScales = (escalaResponse.data || []).filter(row => periodoChave(row.ano, row.mes) < targetKey).slice(0, 6);
    const opaByMonth = new Map();
    (opaResponse.data || []).forEach(row => {
      const key = periodoChave(row.ano, row.mes);
      if (key >= targetKey) return;
      opaByMonth.set(key, (opaByMonth.get(key) || 0) + Number(row.encerrados || 0) + Number(row.transferidos || 0));
    });
    const recentOpa = [...opaByMonth.entries()].filter(([, total]) => total > 0)
      .sort((a, b) => b[0] - a[0]).slice(0, 6);
    return { priorScales, recentOpa };
  }

  function gerarEscalaInteligente(history) {
    if (!schedule?.people?.length) throw new Error('Crie ou abra uma escala antes de gerar a sugestão.');
    const { year, month, daysInMonth } = schedule.period;
    const internal = schedule.people.map((person, index) => ({ person, index, seller: vendedorDaPessoa(person) }))
      .filter(item => item.person.tipo_colaborador !== 'operacional' && String(item.seller?.tipo || '').toLocaleLowerCase('pt-BR') === 'interno');
    const opaTeam = internal;
    if (schedule.people.some(person => person.tipo_colaborador !== 'operacional')) {
      if (!scheduleVendedores.length) throw new Error('Não consegui carregar os vendedores ativos da filial para identificar internos e externos. Recarregue o painel e tente novamente.');
      const presentIds = new Set(schedule.people.map(person => String(vendedorDaPessoa(person)?.id || person.vendedor_id || '')));
      const missingInternals = scheduleVendedores.filter(seller => String(seller.tipo || '').toLocaleLowerCase('pt-BR') === 'interno'
        && !presentIds.has(String(seller.id)));
      if (missingInternals.length) throw new Error(`Inclua os vendedores internos antes de gerar a escala: ${missingInternals.slice(0, 3).map(seller => seller.nome).join(', ')}.`);
    }

    const weekdayCoverage = Array.from({ length: 7 }, () => []);
    const saturdayOffCounts = new Map(schedule.people.map(person => [identidadeDaPessoa(person), 0]));
    history.priorScales.forEach(row => {
      const period = row.dados?.period || { year: row.ano, month: row.mes - 1 };
      const peoplePast = Array.isArray(row.dados?.people) ? row.dados.people : [];
      const opaIds = new Set(opaTeam.map(item => String(item.seller?.id || '')));
      const pastInternals = peoplePast.filter(person => person.tipo_colaborador !== 'operacional'
        && person.vendedor_id != null && opaIds.has(String(person.vendedor_id)));
      peoplePast.forEach(person => {
        const key = identidadeDaPessoa(person);
        if (!saturdayOffCounts.has(key)) return;
        (person.days || []).forEach((state, index) => {
          if (state === 'F' && new Date(period.year, period.month, index + 1).getDay() === 6) saturdayOffCounts.set(key, saturdayOffCounts.get(key) + 1);
        });
      });
      (period && Number.isInteger(period.year) && Number.isInteger(period.month) ? Array.from({ length: Number(period.daysInMonth) || new Date(period.year, period.month + 1, 0).getDate() }, (_, i) => i + 1) : []).forEach(day => {
        const dow = new Date(period.year, period.month, day).getDay();
        if (dow === 0) return;
        const working = pastInternals.filter(person => ['T', 'V'].includes(person.days?.[day - 1])).length;
        weekdayCoverage[dow].push(working);
      });
    });

    const latestOpa = history.recentOpa;
    let demandTrend = 1;
    if (latestOpa.length >= 2) {
      const priorMean = latestOpa.slice(1, 4).reduce((sum, [, total]) => sum + total, 0) / Math.min(latestOpa.length - 1, 3);
      if (priorMean > 0) demandTrend = Math.max(.75, Math.min(1.3, latestOpa[0][1] / priorMean));
    }
    const targetByWeekday = Array(7).fill(0);
    const targetSummary = [];
    const reducedCoverageWarnings = [];
    for (let dow = 1; dow <= 6; dow++) {
      const observed = weekdayCoverage[dow];
      if (!opaTeam.length) {
        targetByWeekday[dow] = 0;
        targetSummary.push(`${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][dow]}: sem equipe OPA`);
        continue;
      }
      const base = observed.length
        ? Math.round(observed.reduce((sum, value) => sum + value, 0) / observed.length)
        : Math.max(1, Math.floor(opaTeam.length * 5 / 6));
      const requestedTarget = Math.max(1, Math.min(opaTeam.length, Math.round(base * demandTrend)));
      // 5x2 requires each internal collaborator to take a weekday off in addition to Sunday.
      // Keep generating with the largest feasible target and explain any staffing shortfall.
      // Reserve at least one weekly rest day for each internal. With a single
      // internal, zero OPA coverage on that rest day is unavoidable, but the
      // schedule should still be generated and clearly flagged for review.
      const target = Math.min(requestedTarget, Math.max(0, opaTeam.length - 1));
      if (target < requestedTarget) reducedCoverageWarnings.push(`${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][dow]}: histórico sugere ${requestedTarget}, equipe permite ${target}`);
      targetByWeekday[dow] = target;
      targetSummary.push(`${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][dow]}: ${target} no OPA · até ${opaTeam.length - target} folga(s)`);
    }

    const originalDays = schedule.people.map(person => [...(person.days || [])]);
    schedule.people.forEach(person => {
      const previous = originalDays[schedule.people.indexOf(person)];
      person.days = Array.from({ length: daysInMonth }, (_, index) => ['FA', 'FO'].includes(previous[index]) ? previous[index] : '');
      for (let day = 1; day <= daysInMonth; day++) {
        if (new Date(year, month, day).getDay() !== 0) continue;
        if (!['FA', 'FO'].includes(person.days[day - 1])) person.days[day - 1] = 'F';
      }
    });

    const weeks = new Map();
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day), dow = date.getDay();
      if (dow === 0) continue;
      const monday = new Date(year, month, day - ((dow + 6) % 7));
      const key = `${monday.getFullYear()}-${monday.getMonth()}-${monday.getDate()}`;
      if (!weeks.has(key)) weeks.set(key, []);
      weeks.get(key).push(day);
    }

    const internalIndices = new Set(opaTeam.map(item => item.index));
    const historicalOffWeekday = new Map();
    history.priorScales.forEach(row => {
      const period = row.dados?.period || { year: row.ano, month: row.mes - 1 };
      (row.dados?.people || []).forEach(person => {
        const key = identidadeDaPessoa(person);
        if (!saturdayOffCounts.has(key)) return;
        (person.days || []).forEach((state, index) => {
          if (state !== 'F') return;
          const dow = new Date(period.year, period.month, index + 1).getDay();
          if (dow === 0) return;
          const counts = historicalOffWeekday.get(key) || Array(7).fill(0);
          counts[dow]++;
          historicalOffWeekday.set(key, counts);
        });
      });
    });

    weeks.forEach(days => {
      const weekdayLoad = new Map(days.map(day => [day, 0]));
      const remaining = new Map(days.map(day => [day, Math.max(0, opaTeam.length - targetByWeekday[new Date(year, month, day).getDay()])]));
      const saturday = days.find(day => new Date(year, month, day).getDay() === 6);
      let saturdaySeats = saturday ? Math.max(1, Math.ceil(schedule.people.length / 6)) : 0;
      const chooseDay = (index, capacityRequired = false, ignoreSaturdayLimit = false) => {
        const identity = identidadeDaPessoa(schedule.people[index]);
        const options = days.filter(day => {
          if (schedule.people[index].days[day - 1] === 'FO' || schedule.people[index].days[day - 1] === 'FA') return false;
          if (!ignoreSaturdayLimit && day === saturday && saturdaySeats <= 0) return false;
          return !capacityRequired || (remaining.get(day) || 0) > 0;
        });
        if (!options.length) return null;
        const saturdayCount = saturdayOffCounts.get(identity) || 0;
        return options.sort((a, b) => {
          const aSat = a === saturday, bSat = b === saturday;
          const aHistory = historicalOffWeekday.get(identity)?.[new Date(year, month, a).getDay()] || 0;
          const bHistory = historicalOffWeekday.get(identity)?.[new Date(year, month, b).getDay()] || 0;
          const aScore = (weekdayLoad.get(a) || 0) * 10 + aHistory - (aSat ? Math.max(0, 4 - saturdayCount) * 1.5 : 0);
          const bScore = (weekdayLoad.get(b) || 0) * 10 + bHistory - (bSat ? Math.max(0, 4 - saturdayCount) * 1.5 : 0);
          return aScore - bScore || a - b;
        })[0];
      };

      const peopleOrder = [...schedule.people.keys()].sort((a, b) =>
        (saturdayOffCounts.get(identidadeDaPessoa(schedule.people[a])) || 0)
          - (saturdayOffCounts.get(identidadeDaPessoa(schedule.people[b])) || 0));
      for (const index of peopleOrder) {
        const constrained = internalIndices.has(index);
        let offDay = chooseDay(index, constrained);
        // If the desired OPA coverage or Saturday rotation cannot be satisfied,
        // relax those preferences and produce the best valid draft possible.
        if (!offDay) offDay = chooseDay(index, false, true);
        if (!offDay) {
          const weekCoveredByLeave = days.every(day => ['FA', 'FO'].includes(schedule.people[index].days[day - 1]));
          if (weekCoveredByLeave) continue;
          reducedCoverageWarnings.push(`${schedule.people[index].name}: não foi possível encaixar a folga nesta semana sem mexer em férias/feriados`);
          continue;
        }
        schedule.people[index].days[offDay - 1] = 'F';
        weekdayLoad.set(offDay, (weekdayLoad.get(offDay) || 0) + 1);
        if (constrained) remaining.set(offDay, Math.max(0, (remaining.get(offDay) || 0) - 1));
        if (offDay === saturday) {
          saturdaySeats = Math.max(0, saturdaySeats - 1);
          const identity = identidadeDaPessoa(schedule.people[index]);
          saturdayOffCounts.set(identity, (saturdayOffCounts.get(identity) || 0) + 1);
        }
      }
    });

    const coverageIssues = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dow = new Date(year, month, day).getDay();
      if (dow === 0) continue;
      const working = opaTeam.filter(item => ['T', 'V'].includes(schedule.people[item.index].days[day - 1])).length;
      if (working < targetByWeekday[dow]) coverageIssues.push(`${String(day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}: ${working}/${targetByWeekday[dow]}`);
    }
    schedule.geracao = {
      versao: 1, modelo: '5x2', domingosFolga: true, coberturaDomingoOPA: false,
      minimoInternosPorDia: targetByWeekday, tendenciaOpa: demandTrend,
      mesesOpaAnalisados: latestOpa.length, escalasAnterioresAnalisadas: history.priorScales.length,
      alertaEquipe: Boolean(coverageIssues.length || reducedCoverageWarnings.length),
    };
    schedule.isDirty = true;
    renderPreview();
    const sourceText = history.priorScales.length
      ? `usou ${history.priorScales.length} escala(s) definitiva(s)` : 'sem histórico definitivo; distribuiu as folgas em rodízio';
    const opaText = latestOpa.length
      ? `ajustou a cobertura pela tendência de volume do OPA (${Math.round(demandTrend * 100)}%)` : 'sem lançamentos mensais do OPA para estimar tendência';
    const saturdaySummary = [...saturdayOffCounts.entries()].map(([identity, count]) => {
      const person = schedule.people.find(item => identidadeDaPessoa(item) === identity);
      return person ? `${person.name}: ${count}` : '';
    }).filter(Boolean).join(' · ');
    const shortTeamText = reducedCoverageWarnings.length
      ? `Equipe abaixo da cobertura indicada pelo histórico: ${reducedCoverageWarnings.join(' · ')}.` : '';
    const uncoveredText = coverageIssues.length
      ? `Alerta: sem interno no OPA em ${coverageIssues.slice(0, 5).join(' · ')}${coverageIssues.length > 5 ? ` · e mais ${coverageIssues.length - 5} dia(s)` : ''}. Inclua mais internos ou ajuste a escala antes de torná-la definitiva.` : '';
    const note = `Sugestão 5x2 pronta: domingo de folga, cobertura interna estimada por dia (${targetSummary.join(' · ')}). ${shortTeamText} ${uncoveredText} ${sourceText}; ${opaText}. Os lançamentos do OPA são mensais, então não mostram picos por dia da semana. Rodízio de sábados considera folgas anteriores. Total considerado por pessoa: ${saturdaySummary || '—'} sábados de folga.`;
    if (generationNote) { generationNote.textContent = note; generationNote.hidden = false; generationNote.classList.toggle('is-warning', Boolean(coverageIssues.length || reducedCoverageWarnings.length)); }
    setStatus(coverageIssues.length || reducedCoverageWarnings.length
      ? 'Sugestão gerada com alerta de equipe enxuta. Revise a cobertura antes de confirmar.'
      : 'Sugestão montada. Confira a cobertura e revise antes de salvar como definitiva.',
    coverageIssues.length || reducedCoverageWarnings.length ? 'warning' : 'success');
  }

  async function gerarSugestaoEscala() {
    if (!schedule) {
      await createFromTeam();
      if (!schedule) return;
    } else if ((schedule.isDirty || schedule.id || schedule.situacao === 'conferida')
      && !confirm('Gerar uma nova sugestão vai substituir as marcações atuais, preservando férias e feriados cadastrados. Deseja continuar?')) return;
    const filialId = Number(window.FILIAL_ATUAL_ID);
    if (!window._supabase || !Number.isInteger(filialId) || filialId <= 0) throw new Error('Entre no painel de uma filial para usar os dados salvos do OPA e das escalas anteriores.');
    const before = JSON.stringify(schedule);
    [generateButton, generateStartButton].filter(Boolean).forEach(button => { button.disabled = true; button.dataset.originalText = button.textContent; button.textContent = 'Analisando histórico…'; });
    setStatus('Analisando escalas definitivas e resultados mensais do OPA…');
    try {
      await carregarVendedoresParaVinculo();
      const history = await carregarBaseGerador(schedule.period.year, schedule.period.month + 1, filialId);
      snapshot();
      try { gerarEscalaInteligente(history); }
      catch (error) { schedule = JSON.parse(before); renderPreview(); throw error; }
    } finally {
      [generateButton, generateStartButton].filter(Boolean).forEach(button => {
        button.disabled = button === generateButton ? !schedule?.people?.length : false;
        button.textContent = button.dataset.originalText || (button === generateButton ? 'Gerar sugestão inteligente' : 'Gerar escala automática');
        delete button.dataset.originalText;
      });
    }
  }

  async function createFromTeam() {
    const [year, monthNumber] = (monthInput?.value || '').split('-').map(Number);
    if (!year || !monthNumber) throw new Error('Selecione o mês da escala.');
    if (schedule?.people?.length && !confirm('Criar uma nova escala comercial vai substituir a escala que está aberta neste editor. Deseja continuar?')) return;
    if (typeof loadVendedores !== 'function') throw new Error('Não foi possível carregar a equipe ativa da filial.');
    const vendors = await loadVendedores();
    if (!vendors.length) throw new Error('Não há vendedores ativos nesta filial para montar a escala.');
    const daysInMonth = new Date(year, monthNumber, 0).getDate();
    scheduleVendedores = vendors;
    schedule = { situacao: 'rascunho', filename: 'Criada do zero', period: { year, month: monthNumber - 1, daysInMonth }, people: vendors.map(person => ({ name: person.nome || '', vendedor_id: Number(person.id), hours: '', situation: '', days: Array(daysInMonth).fill('') })) };
    undoStack = []; redoStack = []; renderPreview(); setStatus('Escala comercial criada com os vendedores ativos. Você pode adicionar equipes operacionais salvas antes de imprimir.', 'success');
  }

  function clearSchedule() {
    schedule = null;
    scheduleVendedores = [];
    copiedWeek = null;
    undoStack = []; redoStack = [];
    input.value = '';
    $('adm-schedule-file-name').textContent = 'A leitura acontece neste navegador; o arquivo não é enviado ao sistema.';
    preview.hidden = true;
    if (generationNote) { generationNote.hidden = true; generationNote.classList.remove('is-warning'); }
    people.replaceChildren();
    exportButton.disabled = true;
    generalExportButton.disabled = true;
    if (printButton) printButton.disabled = true;
    if (saveButton) saveButton.disabled = true;
    setStatus('Selecione um PDF, crie uma escala do zero ou abra uma escala salva no histórico da filial.');
  }

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!file.name.toLocaleLowerCase('pt-BR').endsWith('.pdf') || file.size > 35 * 1024 * 1024) {
      clearSchedule();
      setStatus('Escolha um arquivo PDF com até 35 MB.', 'error');
      return;
    }
    if (archiveSelect) archiveSelect.value = '';
    schedule = null;
    preview.hidden = true;
    exportButton.disabled = true;
    generalExportButton.disabled = true;
    if (printButton) printButton.disabled = true;
    if (saveButton) saveButton.disabled = true;
    $('adm-schedule-file-name').textContent = file.name;
    setStatus('Lendo o calendário e identificando colaboradores…');
    try {
      schedule = await readSchedule(file);
      await carregarVendedoresParaVinculo();
      monthInput.value = `${schedule.period.year}-${String(schedule.period.month + 1).padStart(2, '0')}`;
      undoStack = []; redoStack = [];
      renderPreview();
      const reviewCount = schedule.people.reduce((sum, person) => sum + person.days.filter(day => day === 'R').length, 0);
      setStatus(reviewCount
        ? `Escala reconhecida. Há ${reviewCount} marcação(ões) para revisar antes de imprimir.`
        : 'Escala reconhecida. Confira a prévia e gere o PDF quando estiver pronta.', 'success');
    } catch (error) {
      console.error('[lerEscalaMensal]', error);
      input.value = '';
      setStatus(error.message || 'Não foi possível ler este PDF. Confira o arquivo e tente novamente.', 'error');
    }
  });

  function applyMark(button, remember = false) {
    if (!schedule) return;
    const personIndex = Number(button.dataset.person), dayIndex = Number(button.dataset.day), person = schedule.people[personIndex];
    if (!person || !Number.isInteger(dayIndex) || person.days[dayIndex] === brush) return;
    if (remember) snapshot();
    person.days[dayIndex] = brush; schedule.isDirty = true; button.dataset.state = brush; button.textContent = STATE_SHORT[brush] || '';
    const summary = daysSummary(person);
    const summaryElement = people.querySelector(`[data-person-summary="${personIndex}"]`);
    if (summaryElement) summaryElement.textContent = [`${summary.work} dias · ${summary.hours} previstas`, person.situation].filter(Boolean).join(' · ');
    updateDraftLabel();
    button.setAttribute('aria-label', `${person.name}, ${dayIndex + 1} de ${MONTHS[schedule.period.month]}: ${STATE_LABELS[brush] || 'sem marcação'}`);
    button.title = button.getAttribute('aria-label');
  }
  people.addEventListener('dragstart', event => {
    const handle = event.target.closest('[data-drag-person]');
    if (!handle || !schedule) return;
    const row = handle.closest('[data-person-row]');
    if (!row) return;
    const sourceIndex = Number(handle.dataset.dragPerson);
    people.dataset.draggingPerson = String(sourceIndex);
    row.classList.add('is-dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(sourceIndex));
      // Use the complete schedule row as the native drag preview, so the
      // collaborator's days travel with their name instead of a tiny icon.
      const ghost = document.createElement('table');
      const ghostBody = document.createElement('tbody');
      const ghostRow = row.cloneNode(true);
      const bounds = row.getBoundingClientRect();
      ghostRow.classList.remove('is-dragging', 'is-drop-before', 'is-drop-after');
      ghost.className = 'adm-schedule-drag-ghost';
      ghost.style.width = `${bounds.width}px`;
      ghost.style.height = `${bounds.height}px`;
      ghostRow.querySelectorAll('[data-drag-person]').forEach(item => { item.draggable = false; });
      ghostBody.appendChild(ghostRow);
      ghost.appendChild(ghostBody);
      document.body.appendChild(ghost);
      event.dataTransfer.setDragImage(ghost, Math.min(event.clientX - bounds.left, bounds.width), Math.min(event.clientY - bounds.top, bounds.height));
      requestAnimationFrame(() => ghost.remove());
    }
  });
  people.addEventListener('dragover', event => {
    const row = event.target.closest('[data-person-row]');
    const sourceIndex = Number(people.dataset.draggingPerson);
    if (!row || !Number.isInteger(sourceIndex) || !schedule || Number(row.dataset.personRow) === sourceIndex) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    people.querySelectorAll('.is-drop-before,.is-drop-after').forEach(item => item.classList.remove('is-drop-before', 'is-drop-after'));
    const bounds = row.getBoundingClientRect();
    row.classList.add(event.clientY < bounds.top + bounds.height / 2 ? 'is-drop-before' : 'is-drop-after');
  });
  people.addEventListener('drop', event => {
    const row = event.target.closest('[data-person-row]');
    const sourceIndex = Number(people.dataset.draggingPerson);
    if (!row || !Number.isInteger(sourceIndex) || !schedule) return;
    event.preventDefault();
    const targetIndex = Number(row.dataset.personRow);
    const bounds = row.getBoundingClientRect();
    const insertAfter = event.clientY >= bounds.top + bounds.height / 2;
    let destinationIndex = targetIndex + (insertAfter ? 1 : 0);
    if (sourceIndex < destinationIndex) destinationIndex--;
    destinationIndex = Math.max(0, Math.min(destinationIndex, schedule.people.length - 1));
    if (destinationIndex !== sourceIndex) {
      snapshot();
      const [person] = schedule.people.splice(sourceIndex, 1);
      schedule.people.splice(destinationIndex, 0, person);
      schedule.isDirty = true;
      renderPreview();
      setStatus(`${person.name || 'Colaborador'} movido para a posição ${destinationIndex + 1}. Salve a escala para manter a nova ordem.`, 'success');
    }
    delete people.dataset.draggingPerson;
    people.querySelectorAll('.is-dragging,.is-drop-before,.is-drop-after').forEach(item => item.classList.remove('is-dragging', 'is-drop-before', 'is-drop-after'));
  });
  people.addEventListener('dragend', event => {
    if (!event.target.closest('[data-drag-person]')) return;
    delete people.dataset.draggingPerson;
    people.querySelectorAll('.is-dragging,.is-drop-before,.is-drop-after').forEach(item => item.classList.remove('is-dragging', 'is-drop-before', 'is-drop-after'));
  });
  people.addEventListener('pointerdown', event => {
    const button = event.target.closest('.adm-schedule-day'); if (!button || !schedule) return;
    event.preventDefault(); snapshot(); painting = true; applyMark(button);
  });
  people.addEventListener('pointerover', event => { const button = event.target.closest('.adm-schedule-day'); if (painting && button) applyMark(button); });
  window.addEventListener('pointerup', () => { painting = false; });
  people.addEventListener('click', event => { const button = event.target.closest('.adm-schedule-day'); if (button && schedule && button.dataset.state !== brush) { snapshot(); applyMark(button); } });
  people.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-person]'); if (!remove || !schedule) return;
    snapshot(); schedule.isDirty = true; schedule.people.splice(Number(remove.dataset.removePerson), 1); renderPreview();
  });
  document.querySelectorAll('[data-brush]').forEach(button => button.addEventListener('click', () => {
    brush = button.dataset.brush; document.querySelectorAll('[data-brush]').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
  }));

  people.addEventListener('input', event => {
    const field = event.target.closest('[data-person][data-field]');
    if (!field || !schedule) return;
    const personIndex = Number(field.dataset.person), person = schedule.people[personIndex];
    if (!person) return;
    person[field.dataset.field] = field.value;
    if (field.dataset.field === 'name') {
      const matches = scheduleVendedores.filter(vendedor => normalizeForMatch(vendedor.nome || '') === normalizeForMatch(field.value));
      person.vendedor_id = matches.length === 1 ? Number(matches[0].id) : null;
      const linkSelect = people.querySelector(`select[data-person="${personIndex}"][data-field="vendedor_id"]`);
      if (linkSelect) linkSelect.value = person.vendedor_id == null ? '' : String(person.vendedor_id);
    }
    schedule.isDirty = true; updateDraftLabel();
  });
  people.addEventListener('change', event => {
    const field = event.target.closest('select[data-person][data-field="vendedor_id"]');
    if (!field || !schedule) return;
    const person = schedule.people[Number(field.dataset.person)];
    if (!person) return;
    person.vendedor_id = field.value ? Number(field.value) : null;
    schedule.isDirty = true; updateDraftLabel();
  });
  people.addEventListener('focusin', event => { if (event.target.matches('[data-field="name"]')) snapshot(); });
  $('adm-schedule-undo').addEventListener('click', () => restoreSnapshot(undoStack, redoStack));
  $('adm-schedule-redo').addEventListener('click', () => restoreSnapshot(redoStack, undoStack));
  $('adm-schedule-add-person').addEventListener('click', () => {
    if (!schedule) return; const name = prompt('Nome do colaborador:'); if (!normalize(name)) return;
    snapshot(); schedule.isDirty = true; schedule.people.push({ name: titleCasePortuguese(name), hours: '', situation: '', days: Array(schedule.period.daysInMonth).fill('') }); renderPreview();
  });
  $('adm-schedule-copy-week').addEventListener('click', () => {
    if (!schedule) return;
    const mondayOffset = (new Date(schedule.period.year, schedule.period.month, 1).getDay() + 6) % 7, start = Number($('adm-schedule-week').value) * 7 - mondayOffset;
    copiedWeek = schedule.people.map(person => Array.from({ length: 7 }, (_, offset) => person.days[start + offset] || ''));
    $('adm-schedule-paste-week').disabled = false; setStatus('Semana copiada. Escolha outra semana e aplique para replicar as marcações.', 'success');
  });
  $('adm-schedule-paste-week').addEventListener('click', () => {
    if (!schedule || !copiedWeek) return; snapshot();
    const mondayOffset = (new Date(schedule.period.year, schedule.period.month, 1).getDay() + 6) % 7, start = Number($('adm-schedule-week').value) * 7 - mondayOffset;
    schedule.people.forEach((person, personIndex) => copiedWeek[personIndex]?.forEach((state, offset) => { if (start + offset >= 0 && start + offset < person.days.length) person.days[start + offset] = state; }));
    schedule.isDirty = true;
    renderPreview(); setStatus('Marcações copiadas para a semana selecionada.', 'success');
  });
  $('adm-schedule-create').addEventListener('click', async () => { archiveSelect.value = ''; try { await createFromTeam(); } catch (error) { setStatus(error.message, 'error'); } });
  [generateButton, generateStartButton].filter(Boolean).forEach(button => button.addEventListener('click', async () => {
    [generateButton, generateStartButton].filter(Boolean).forEach(item => { item.disabled = true; });
    try { await gerarSugestaoEscala(); }
    catch (error) { setStatus(error.message || 'Não foi possível gerar a sugestão automática.', 'error'); }
    finally {
      if (generateButton) generateButton.disabled = !schedule?.people?.length;
      if (generateStartButton) generateStartButton.disabled = false;
    }
  }));
  $('adm-schedule-refresh')?.addEventListener('click', async () => { try { setStatus('Buscando escalas arquivadas…'); const items = await atualizarHistoricoEscalas(); setStatus(`${items.length} escala(s) encontrada(s) no histórico da filial.`, 'success'); } catch (error) { setStatus(error.message, 'error'); } });
  $('adm-schedule-load').addEventListener('click', async () => { try { setStatus('Carregando a escala salva…'); await loadDraft(); } catch (error) { setStatus(error.message, 'error'); } });
  monthInput?.addEventListener('change', () => { if (archiveSelect) archiveSelect.value = ''; });
  operationalTeamSelect?.addEventListener('change', () => renderOperationalTeams(operationalTeamSelect.value));
  operationalTeamSave?.addEventListener('click', async () => {
    operationalTeamSave.disabled = true;
    try { await salvarEquipeOperacional(); }
    catch (error) { setOperationalTeamStatus(error.message || 'Não foi possível salvar a equipe.', 'error'); }
    finally { operationalTeamSave.disabled = false; }
  });
  operationalTeamDelete?.addEventListener('click', async () => {
    operationalTeamDelete.disabled = true;
    try { await excluirEquipeOperacional(); }
    catch (error) { setOperationalTeamStatus(error.message || 'Não foi possível excluir a equipe.', 'error'); }
    finally { operationalTeamDelete.disabled = !operationalTeamSelect?.value; }
  });
  operationalTeamAdd?.addEventListener('click', async () => {
    operationalTeamAdd.disabled = true;
    try { await adicionarEquipeOperacionalNaEscala(); }
    catch (error) { setOperationalTeamStatus(error.message || 'Não foi possível adicionar a equipe à escala.', 'error'); }
    finally { operationalTeamAdd.disabled = false; }
  });
  saveButton?.addEventListener('click', async () => {
    if (!schedule) return;
    saveButton.disabled = true; setStatus(schedule.situacao === 'conferida' ? 'Salvando alterações da escala definitiva…' : 'Salvando rascunho da filial…');
    try {
      const statusFinal = schedule.situacao === 'conferida' ? 'conferida' : 'rascunho';
      if (await persistDraft(statusFinal)) {
        setStatus(statusFinal === 'conferida' ? 'Alterações salvas na escala definitiva.' : 'Rascunho salvo para esta filial e este mês.', 'success');
        try { await atualizarHistoricoEscalas(); } catch (error) { console.warn('[escala] histórico não atualizado após salvar:', error); }
      } else setStatus('A escala existente foi mantida.');
    } catch (error) { setStatus(error.message, 'error'); }
    finally { saveButton.disabled = !schedule?.people?.length; }
  });
  finalizeButton?.addEventListener('click', tornarEscalaDefinitiva);
  exportButton.addEventListener('click', () => exportPdf('individual'));
  generalExportButton.addEventListener('click', () => exportPdf('general'));
  printButton?.addEventListener('click', () => exportPdf('general', true));
  $('adm-schedule-print-close')?.addEventListener('click', () => $('adm-schedule-print-dialog').close());
  $('adm-schedule-print-dialog')?.addEventListener('close', () => { if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = ''; });
  $('adm-schedule-clear')?.addEventListener('click', clearSchedule);
  operationalTeamLibrary?.addEventListener('toggle', () => {
    if (!operationalTeamLibrary.open) return;
    const filialId = String(Number(window.FILIAL_ATUAL_ID) || '');
    if (!filialId) { setOperationalTeamStatus('Selecione uma filial no painel para carregar os cadastros.'); return; }
    if (filialId === operationalTeamsFilialId) return;
    setOperationalTeamStatus('Carregando equipes salvas…');
    carregarEquipesOperacionais().catch(error => setOperationalTeamStatus(error.message || erroCadastroEquipe(error), 'error'));
  });
  if (Number(window.FILIAL_ATUAL_ID) > 0) {
    carregarEquipesOperacionais().catch(error => setOperationalTeamStatus(error.message || erroCadastroEquipe(error), 'error'));
  }
  area.addEventListener('dragover', event => { event.preventDefault(); area.classList.add('is-dragging'); });
  area.addEventListener('dragleave', () => area.classList.remove('is-dragging'));
  area.addEventListener('drop', event => {
    event.preventDefault(); area.classList.remove('is-dragging');
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
})();
