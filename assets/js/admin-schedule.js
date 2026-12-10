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
  if (!input || !area || !preview || !people || !status || !exportButton || !generalExportButton) return;

  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const WEEKDAYS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
  const STATE_LABELS = { T: 'Trabalho a validar', V: 'Trabalho validado', F: 'Folga', R: 'Rever horário', S: 'Sugestão', P: 'A planejar', '-': 'Fora da vigência', '': 'Sem marcação' };
  const STATE_SHORT = { T: 'A validar', V: 'Validado', F: 'Folga', R: 'Rever', S: 'Sugestão', P: 'Planejar', '-': 'Fora', '': '-' };
  const STATE_CYCLE = ['T', 'V', 'F', 'R', 'S', 'P', '-', ''];
  const MONTH_RE = new RegExp(`\\b(${MONTHS.join('|')})\\s+de\\s+(20\\d{2})\\b`, 'i');
  let schedule = null;
  let pdfJsPromise = null;

  const normalize = value => String(value || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const normalizeForMatch = value => normalize(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const setStatus = (message, kind = '') => {
    status.textContent = message;
    status.classList.toggle('is-error', kind === 'error');
    status.classList.toggle('is-success', kind === 'success');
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
    if (text === 'T!' || text === 'T⚠') return 'R';
    if (text === 'F') return 'F';
    if (text === '·' || text === '•' || text === '.') return 'P';
    if (text === '-') return '-';
    if (text === 'T') {
      if (color === 'green') return 'V';
      if (color === 'red') return 'R';
      if (color === 'purple') return 'S';
      return 'T';
    }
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

  function renderPreview() {
    if (!schedule) return;
    const monthName = MONTHS[schedule.period.month];
    $('adm-schedule-period').textContent = `Escala de ${monthName} de ${schedule.period.year}`;
    $('adm-schedule-count').textContent = `${schedule.people.length} ${schedule.people.length === 1 ? 'colaborador reconhecido' : 'colaboradores reconhecidos'}`;
    people.replaceChildren();
    schedule.people.forEach((person, personIndex) => {
      const card = document.createElement('article');
      card.className = 'adm-schedule-person';
      const heading = document.createElement('div');
      heading.className = 'adm-schedule-person-head';
      const nameField = createField('Nome do colaborador', 'text', person.name);
      nameField.input.dataset.person = String(personIndex);
      nameField.input.dataset.field = 'name';
      const hoursField = createField('Horas no mês', 'text', person.hours);
      hoursField.input.dataset.person = String(personIndex);
      hoursField.input.dataset.field = 'hours';
      const situationField = createField('Situação', 'text', person.situation);
      situationField.input.dataset.person = String(personIndex);
      situationField.input.dataset.field = 'situation';
      heading.append(nameField.wrap, hoursField.wrap, situationField.wrap);
      card.appendChild(heading);
      const days = document.createElement('div');
      days.className = 'adm-schedule-days';
      person.days.forEach((state, dayIndex) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'adm-schedule-day';
        button.dataset.person = String(personIndex);
        button.dataset.day = String(dayIndex);
        button.dataset.state = state;
        button.setAttribute('aria-label', `Dia ${dayIndex + 1}: ${STATE_LABELS[state] || STATE_LABELS['']}. Clique para alterar.`);
        const date = document.createElement('span');
        date.className = 'adm-schedule-day-date';
        date.textContent = String(dayIndex + 1).padStart(2, '0');
        const label = document.createElement('span');
        label.className = 'adm-schedule-day-state';
        label.textContent = STATE_SHORT[state] || STATE_SHORT[''];
        button.append(date, label);
        days.appendChild(button);
      });
      card.appendChild(days);
      people.appendChild(card);
    });
    preview.hidden = false;
    exportButton.disabled = !schedule.people.length;
    generalExportButton.disabled = !schedule.people.length;
  }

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
    return person.days.reduce((sum, state) => {
      if (['T', 'V', 'R'].includes(state)) sum.work++;
      if (state === 'F') sum.off++;
      if (state === 'R') sum.review++;
      return sum;
    }, { work: 0, off: 0, review: 0 });
  }

  function drawPdf(doc, person, index, total, period) {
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
    doc.text('ESCALA MENSAL - ' + monthName.toLocaleUpperCase('pt-BR') + ' ' + period.year, margin, 18);
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(19);
    const nameMaxW = pageW - margin * 2 - 18;
    while (doc.getTextWidth(person.name || 'Colaborador') > nameMaxW && doc.getFontSize() > 12) doc.setFontSize(doc.getFontSize() - 1);
    doc.text(person.name || 'Colaborador', margin, 32);
    doc.setTextColor(107, 118, 133); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    if (person.situation) doc.text('Situação da escala: ' + person.situation, margin, 38);
    doc.text(`${index + 1} de ${total} colaboradores`, pageW - margin, 12, { align: 'right' });

    const metricY = 46, metricH = 20, gap = 4, metricW = (pageW - margin * 2 - gap * 2) / 3;
    const metrics = [
      ['HORAS PREVISTAS', person.hours || 'Não informado'],
      ['DIAS DE TRABALHO', String(summary.work)],
      ['FOLGAS', String(summary.off)],
    ];
    metrics.forEach((metric, i) => {
      const x = margin + i * (metricW + gap);
      doc.setFillColor(245, 248, 251); doc.setDrawColor(219, 227, 236); doc.roundedRect(x, metricY, metricW, metricH, 2, 2, 'FD');
      doc.setTextColor(102, 117, 136); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.text(metric[0], x + 3, metricY + 6);
      doc.setTextColor(18, 39, 61); doc.setFontSize(10); doc.text(metric[1], x + 3, metricY + 15);
    });
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('Calendário de trabalho', margin, 77);
    doc.setTextColor(105, 119, 138); doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.text('Marcações organizadas por dia. Revise qualquer item sinalizado antes de publicar a escala.', margin, 82);

    const gridY = 89, gridW = pageW - margin * 2, dayW = gridW / 7, weekdayH = 7;
    const monthStart = new Date(period.year, period.month, 1).getDay();
    const mondayOffset = (monthStart + 6) % 7;
    const weekCount = Math.ceil((mondayOffset + period.daysInMonth) / 7);
    const rowH = Math.min(23, 139 / weekCount);
    WEEKDAYS.forEach((day, i) => {
      const x = margin + i * dayW;
      doc.setFillColor(234, 241, 248); doc.setDrawColor(218, 226, 236); doc.rect(x, gridY, dayW, weekdayH, 'FD');
      doc.setTextColor(76, 94, 116); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.text(day, x + dayW / 2, gridY + 4.7, { align: 'center' });
    });
    const monthDays = Array.from({ length: period.daysInMonth }, (_, i) => i + 1);
    const statusColors = {
      T: { text: [37, 120, 184], fill: [233, 244, 255], edge: [177, 211, 244] },
      V: { text: [28, 127, 91], fill: [230, 248, 240], edge: [176, 226, 204] },
      F: { text: [150, 103, 13], fill: [255, 247, 224], edge: [241, 215, 151] },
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
      doc.setTextColor(24, 43, 63); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text(String(day).padStart(2, '0'), x + 3, y + 5.5);
      const label = STATE_SHORT[state] || STATE_SHORT[''];
      const chipW = dayW - 5, chipH = 8, chipY = y + 8;
      doc.setFillColor(...colors.fill); doc.setDrawColor(...colors.edge); doc.roundedRect(x + 2.5, chipY, chipW, chipH, 1.3, 1.3, 'FD');
      doc.setTextColor(...colors.text); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.6);
      doc.text(label, x + dayW / 2, chipY + 5.2, { align: 'center', maxWidth: chipW - 1 });
      if (state === 'R') {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(5); doc.setTextColor(105, 119, 138);
        doc.text('Conferir', x + dayW / 2, y + rowH - 2.5, { align: 'center' });
      }
    });

    const legendY = gridY + weekdayH + weekCount * rowH + 7;
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.text('Legenda', margin, legendY);
    const legendItems = [
      ['T', 'Trabalho a validar', statusColors.T], ['V', 'Trabalho validado', statusColors.V],
      ['F', 'Folga', statusColors.F], ['R', 'Rever horário ou regra', statusColors.R],
      ['S', 'Sugestão', statusColors.S], ['P', 'A planejar', statusColors.P], ['-', 'Fora da vigência', statusColors['-']],
      ['', 'Fim de semana', { text: [90, 103, 119], fill: [247, 249, 252], edge: [218, 226, 236] }],
    ];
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
    doc.text('Escala reorganizada a partir do arquivo enviado.', margin, pageH - 8);
    doc.text(`Página ${index + 1} de ${total}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  function drawMonthlyOverviewPage(doc, monthSchedule, pagePeople, pageIndex, pageCount) {
    const { period } = monthSchedule;
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 8;
    const monthName = MONTHS[period.month];
    const tableX = margin, headerY = 39, headerH = 13, rowH = 16.5;
    const tableW = pageW - margin * 2;
    const nameW = 61, workDaysW = 17, hoursW = 21;
    const dayW = (tableW - nameW - workDaysW - hoursW) / period.daysInMonth;
    const dayStartX = tableX + nameW;
    const workDaysX = dayStartX + dayW * period.daysInMonth;
    const hoursX = workDaysX + workDaysW;
    const colors = {
      T: { text: [37, 120, 184], fill: [233, 244, 255], edge: [177, 211, 244] },
      V: { text: [28, 127, 91], fill: [230, 248, 240], edge: [176, 226, 204] },
      F: { text: [150, 103, 13], fill: [255, 247, 224], edge: [241, 215, 151] },
      R: { text: [171, 68, 53], fill: [255, 239, 235], edge: [244, 192, 183] },
      S: { text: [103, 78, 174], fill: [244, 239, 255], edge: [209, 195, 242] },
      P: { text: [91, 108, 124], fill: [242, 245, 248], edge: [214, 222, 230] },
      '-': { text: [117, 128, 140], fill: [247, 248, 250], edge: [225, 229, 234] },
      '': { text: [117, 128, 140], fill: [255, 255, 255], edge: [225, 229, 234] },
    };

    doc.setFillColor(25, 193, 211); doc.rect(0, 0, pageW * .46, 2.2, 'F');
    doc.setFillColor(76, 105, 255); doc.rect(pageW * .46, 0, pageW * .54, 2.2, 'F');
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
    doc.text('UNI INTERNET  /  DEPARTAMENTO PESSOAL', margin, 10);
    doc.setFontSize(15); doc.text('Escala geral do mês', margin, 20);
    doc.setTextColor(91, 107, 124); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text(`${monthName.toLocaleUpperCase('pt-BR')} ${period.year}  ·  ${monthSchedule.people.length} colaboradores  ·  ${period.daysInMonth} dias`, margin, 26);
    doc.setFontSize(6.5);
    doc.text(pageCount > 1 ? `Equipe — continuação ${pageIndex + 1} de ${pageCount}` : 'Visão mensal de toda a equipe', pageW - margin, 11, { align: 'right' });
    doc.text('Marcações conferidas na prévia antes da geração', pageW - margin, 17, { align: 'right' });

    doc.setFillColor(233, 240, 247); doc.setDrawColor(211, 221, 232);
    doc.rect(tableX, headerY, nameW, headerH, 'FD');
    doc.setTextColor(63, 81, 101); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.7);
    doc.text('COLABORADOR', tableX + 3, headerY + 8);
    const weekdayShort = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
    for (let day = 1; day <= period.daysInMonth; day++) {
      const columnX = dayStartX + (day - 1) * dayW;
      const weekday = new Date(period.year, period.month, day).getDay();
      const weekend = weekday === 0 || weekday === 6;
      doc.setFillColor(...(weekend ? [224, 232, 241] : [233, 240, 247]));
      doc.setDrawColor(211, 221, 232); doc.rect(columnX, headerY, dayW, headerH, 'FD');
      doc.setTextColor(63, 81, 101); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.6);
      doc.text(String(day).padStart(2, '0'), columnX + dayW / 2, headerY + 5.5, { align: 'center' });
      doc.setTextColor(105, 119, 136); doc.setFontSize(3.5);
      doc.text(weekdayShort[weekday], columnX + dayW / 2, headerY + 10.3, { align: 'center' });
    }
    doc.setFillColor(233, 240, 247); doc.setDrawColor(211, 221, 232);
    doc.rect(workDaysX, headerY, workDaysW, headerH, 'FD');
    doc.rect(hoursX, headerY, hoursW, headerH, 'FD');
    doc.setTextColor(63, 81, 101); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.2);
    doc.text('DIAS TRAB.', workDaysX + workDaysW / 2, headerY + 8, { align: 'center' });
    doc.text('HORAS', hoursX + hoursW / 2, headerY + 8, { align: 'center' });

    pagePeople.forEach((person, index) => {
      const y = headerY + headerH + index * rowH;
      const summary = daysSummary(person);
      const rowFill = index % 2 ? [249, 251, 253] : [255, 255, 255];
      doc.setFillColor(...rowFill); doc.setDrawColor(222, 229, 236); doc.rect(tableX, y, nameW, rowH, 'FD');
      const name = person.name || 'Colaborador';
      doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
      while (doc.getTextWidth(name) > nameW - 6 && doc.getFontSize() > 5.6) doc.setFontSize(doc.getFontSize() - .2);
      doc.text(name, tableX + 3, y + 7.2, { maxWidth: nameW - 6 });
      doc.setTextColor(105, 119, 136); doc.setFont('helvetica', 'normal'); doc.setFontSize(5.5);
      const subline = person.situation ? `Situação: ${person.situation}` : 'Escala mensal';
      doc.text(subline, tableX + 3, y + 12.7, { maxWidth: nameW - 6 });

      person.days.forEach((state, dayIndex) => {
        const day = dayIndex + 1;
        const x = dayStartX + dayIndex * dayW;
        const weekday = new Date(period.year, period.month, day).getDay();
        const weekend = weekday === 0 || weekday === 6;
        const statusColor = colors[state] || colors[''];
        doc.setFillColor(...(weekend ? [247, 249, 252] : rowFill));
        doc.setDrawColor(229, 234, 240); doc.rect(x, y, dayW, rowH, 'FD');
        if (state) {
          doc.setFillColor(...statusColor.fill); doc.setDrawColor(...statusColor.edge);
          doc.roundedRect(x + .65, y + 5, dayW - 1.3, 6.5, 1, 1, 'FD');
          doc.setTextColor(...statusColor.text); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.6);
          doc.text(state === '-' ? '–' : state, x + dayW / 2, y + 9.4, { align: 'center' });
        }
      });
      doc.setFillColor(...rowFill); doc.setDrawColor(222, 229, 236); doc.rect(workDaysX, y, workDaysW, rowH, 'FD');
      doc.rect(hoursX, y, hoursW, rowH, 'FD');
      doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
      doc.text(String(summary.work), workDaysX + workDaysW / 2, y + 9.5, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.4);
      doc.text(person.hours || '—', hoursX + hoursW / 2, y + 9.5, { align: 'center', maxWidth: hoursW - 2 });
    });

    const tableBottom = headerY + headerH + pagePeople.length * rowH;
    // Realça a separação de cada semana para facilitar a leitura horizontal.
    for (let day = 7; day < period.daysInMonth; day += 7) {
      const x = dayStartX + day * dayW;
      doc.setDrawColor(166, 181, 198); doc.setLineWidth(.35); doc.line(x, headerY, x, tableBottom);
    }
    const legendTop = Math.max(tableBottom + 8, 164);
    doc.setTextColor(18, 39, 61); doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
    doc.text('LEGENDA', margin, legendTop);
    const legendRows = [
      [['T', 'Trabalho a validar'], ['V', 'Trabalho validado'], ['F', 'Folga'], ['R', 'Rever horário']],
      [['S', 'Sugestão'], ['P', 'A planejar'], ['-', 'Fora da vigência'], ['', 'Fim de semana']],
    ];
    legendRows.forEach((row, rowIndex) => {
      let x = margin;
      const y = legendTop + 8 + rowIndex * 8;
      row.forEach(([code, label]) => {
        const statusColor = code ? colors[code] : { text: [90, 103, 119], fill: [247, 249, 252], edge: [218, 226, 236] };
        doc.setFillColor(...statusColor.fill); doc.setDrawColor(...statusColor.edge);
        doc.roundedRect(x, y - 3.8, 6, 5.5, 1, 1, 'FD');
        if (code) {
          doc.setTextColor(...statusColor.text); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.8);
          doc.text(code, x + 3, y, { align: 'center' });
        }
        doc.setTextColor(94, 108, 124); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.3);
        doc.text(label, x + 8, y);
        x += doc.getTextWidth(label) + 21;
      });
    });
    doc.setDrawColor(224, 230, 237); doc.setLineWidth(.2); doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setTextColor(117, 128, 140); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2);
    doc.text('Escala geral reorganizada a partir do arquivo enviado.', margin, pageH - 5);
    doc.text(`Página ${pageIndex + 1} de ${pageCount}`, pageW - margin, pageH - 5, { align: 'right' });
  }

  async function exportPdf(kind = 'individual') {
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
    setStatus(kind === 'general' ? 'Montando a visão geral da equipe…' : 'Montando as páginas individuais…');
    try {
      if (!window.jspdf?.jsPDF && typeof carregarLibsAdmin === 'function') await carregarLibsAdmin();
      const JsPDF = window.jspdf?.jsPDF;
      if (!JsPDF) throw new Error('O gerador de PDF ainda não está disponível. Tente novamente em instantes.');
      const monthSlug = MONTHS[schedule.period.month].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (kind === 'general') {
        const rowsPerPage = 7;
        const pageCount = Math.ceil(schedule.people.length / rowsPerPage);
        const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
        for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
          if (pageIndex) doc.addPage('a4', 'landscape');
          const start = pageIndex * rowsPerPage;
          drawMonthlyOverviewPage(doc, schedule, schedule.people.slice(start, start + rowsPerPage), pageIndex, pageCount);
        }
        doc.save(`Escala_geral_${monthSlug}_${schedule.period.year}.pdf`);
        setStatus(`PDF geral gerado com todos os ${schedule.period.daysInMonth} dias e ${schedule.people.length} colaboradores.`, 'success');
      } else {
        const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
        schedule.people.forEach((person, index) => {
          if (index) doc.addPage('a4', 'portrait');
          drawPdf(doc, person, index, schedule.people.length, schedule.period);
        });
        doc.save(`Escala_individual_${monthSlug}_${schedule.period.year}.pdf`);
        setStatus(`PDF individual gerado com ${schedule.people.length} ${schedule.people.length === 1 ? 'página' : 'páginas'}, uma para cada colaborador.`, 'success');
      }
    } catch (error) {
      console.error('[exportarEscalaImpressao]', error);
      setStatus(error.message || 'Não foi possível gerar o PDF. Tente novamente.', 'error');
    } finally {
      exportButton.disabled = !schedule?.people?.length;
      generalExportButton.disabled = !schedule?.people?.length;
      activeButton.textContent = originalText;
    }
  }

  function clearSchedule() {
    schedule = null;
    input.value = '';
    $('adm-schedule-file-name').textContent = 'A leitura acontece neste navegador; o arquivo não é enviado ao sistema.';
    preview.hidden = true;
    people.replaceChildren();
    exportButton.disabled = true;
    generalExportButton.disabled = true;
    setStatus('Selecione um PDF para começar.');
  }

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!file.name.toLocaleLowerCase('pt-BR').endsWith('.pdf') || file.size > 35 * 1024 * 1024) {
      clearSchedule();
      setStatus('Escolha um arquivo PDF com até 35 MB.', 'error');
      return;
    }
    schedule = null;
    preview.hidden = true;
    exportButton.disabled = true;
    $('adm-schedule-file-name').textContent = file.name;
    setStatus('Lendo o calendário e identificando colaboradores…');
    try {
      schedule = await readSchedule(file);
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

  people.addEventListener('click', event => {
    const button = event.target.closest('.adm-schedule-day');
    if (!button || !schedule) return;
    const personIndex = Number(button.dataset.person), dayIndex = Number(button.dataset.day);
    const person = schedule.people[personIndex];
    if (!person || !Number.isInteger(dayIndex)) return;
    const current = person.days[dayIndex] || '';
    const next = STATE_CYCLE[(STATE_CYCLE.indexOf(current) + 1) % STATE_CYCLE.length];
    person.days[dayIndex] = next;
    button.dataset.state = next;
    button.querySelector('.adm-schedule-day-state').textContent = STATE_SHORT[next] || STATE_SHORT[''];
    button.setAttribute('aria-label', `Dia ${dayIndex + 1}: ${STATE_LABELS[next] || STATE_LABELS['']}. Clique para alterar.`);
  });

  people.addEventListener('input', event => {
    const field = event.target.closest('[data-person][data-field]');
    if (!field || !schedule) return;
    const person = schedule.people[Number(field.dataset.person)];
    if (person) person[field.dataset.field] = field.value;
  });
  exportButton.addEventListener('click', () => exportPdf('individual'));
  generalExportButton.addEventListener('click', () => exportPdf('general'));
  $('adm-schedule-clear')?.addEventListener('click', clearSchedule);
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
