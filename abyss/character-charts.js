(() => {
  'use strict';
  const sheet = document.getElementById('sheet');
  const pages = sheet.querySelector('.reading');
  const parameters = sheet.querySelector('#parameters-record');
  const tendencies = sheet.querySelector('#tendencies-record');
  const nav = tendencies.querySelector('.trait-nav');
  const holder = tendencies.querySelector('.trait-pages');
  const records = window.ehwaRecord;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let observer;
  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function svgElement(tag, attributes) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    return el;
  }

  function percent(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
  }

  function point(index, radius, count) {
    const angle = index * 2 * Math.PI / count - Math.PI / 2;
    return [130 + radius * Math.cos(angle), 105 + radius * Math.sin(angle)];
  }

  function radar(chart) {
    const card = element('section', 'radar-card');
    card.append(element('h4', '', chart.name));
    const svg = svgElement('svg', {viewBox:'0 0 260 203', 'aria-hidden':'true'});
    const radius = 68;
    const count = chart.axes.length;
    const ringPoints = scale => chart.axes.map((axis, i) => point(i, radius * scale, count).join(',')).join(' ');
    for (let level = 1; level <= 5; level++) {
      svg.append(svgElement('polygon', {class:'radar-ring', points:ringPoints(level / 5)}));
    }
    chart.axes.forEach((axis, i) => {
      const [x, y] = point(i, radius, count);
      svg.append(svgElement('line', {class:'radar-spoke', x1:130, y1:105, x2:x, y2:y}));
    });
    const values = chart.axes.map(([name, value], i) => point(i, radius * percent(value) / 100, count).join(','));
    svg.append(svgElement('polygon', {class:'radar-area', points:values.join(' ')}));

    chart.axes.forEach(([name], i) => {
      const [x, y] = point(i, radius + 11, count);
      const anchor = i === 0 ? 'middle' : x > 130 ? 'start' : 'end';
      const label = svgElement('text', {class:'radar-label', x, y:y + 4, 'text-anchor':anchor});
      label.textContent = name;
      svg.append(label);
    });

    const details = element('details');
    const numbers = element('dl');
    const summary = element('summary', '', '축별 수치');
    summary.setAttribute('aria-label', chart.name + ' 축별 수치');
    for (const [name, value] of chart.axes) {
      numbers.append(element('dt', '', name), element('dd', '', String(percent(value))));
    }
    details.append(summary, numbers);
    card.append(svg, details);
    return card;
  }

  function trait([title, left, right, value]) {
    const position = percent(value);
    const row = element('li', 'trait-row');
    const track = element('div', 'trait-track');
    track.setAttribute('aria-hidden','true');
    track.style.setProperty('--pos', position + '%');
    track.style.setProperty('--start', Math.min(50, position) + '%');
    track.style.setProperty('--span', Math.abs(50 - position) + '%');
    track.style.setProperty('--origin', position < 50 ? 'right' : 'left');
    const ticks = element('span', 'trait-ticks');
    for (let i = 0; i < 5; i++) ticks.append(element('i'));
    track.append(ticks, element('span','trait-band'), element('span','trait-marker'));
    const ends = element('div', 'trait-ends');
    ends.setAttribute('aria-hidden','true');
    ends.append(element('span','',left), element('span','',right));
    const meaning = element('span', 'record-sr', left + '에서 ' + right + '까지, 왼쪽 끝을 기준으로 ' + position + '퍼센트.');
    row.append(element('h4','',title), meaning, track, ends);
    return row;
  }

  function reveal(panel) {
    observer?.disconnect();
    const items = panel.querySelectorAll('.radar-card, .trait-row');
    items.forEach(item => {
      item.classList.remove('is-revealed');
      item.removeAttribute('data-pending');
    });
    if (reduce.matches || !('IntersectionObserver' in window)) return;
    const watcher = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.removeAttribute('data-pending');
        entry.target.classList.add('is-revealed');
        watcher.unobserve(entry.target);
      }
    }, {root:pages, threshold:0.05});
    observer = watcher;
    items.forEach(item => {
      item.setAttribute('data-pending','');
      watcher.observe(item);
    });
  }


  const abilities = records.find(record => record.id === 'abilities');
  parameters.querySelector('.radar-set').append(...abilities.charts.map(radar));
  const groups = records.filter(record => record.rows);
  const buttons = [];
  const panels = [];
  let active = 0;

  function selectGroup(index) {
    active = index;
    buttons.forEach((button, i) => {
      button.setAttribute('aria-selected', String(index === i));
      button.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    pages.scrollTop = 0;
    reveal(panels[index]);
  }

  groups.forEach((group, index) => {
    const button = element('button', '', group.name);
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.id = 'trait-tab-' + group.id;
    button.setAttribute('aria-controls', 'trait-panel-' + group.id);
    button.addEventListener('click', () => selectGroup(index));
    nav.append(button);
    buttons.push(button);

    const panel = element('div', 'trait-panel');
    panel.id = 'trait-panel-' + group.id;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.tabIndex = 0;
    const list = element('ul', 'trait-list');
    list.append(...group.rows.map(trait));
    panel.append(list);
    holder.append(panel);
    panels.push(panel);
  });

  nav.addEventListener('keydown', event => {
    const count = buttons.length;
    const next = {ArrowLeft:(active + count - 1) % count, ArrowRight:(active + 1) % count, Home:0, End:count - 1};
    if (!(event.key in next)) return;
    event.preventDefault();
    selectGroup(next[event.key]);
    buttons[active].focus();
  });

  // The site's existing sheet handler opens the dialog and selects the record.
  document.querySelectorAll('[data-sheet]').forEach(button => {
    button.addEventListener('click', () => {
      observer?.disconnect();
      if (button.dataset.sheet === '3') reveal(parameters);
      if (button.dataset.sheet === '4') selectGroup(0);
    });
  });
  sheet.addEventListener('close', () => observer?.disconnect());
})();
