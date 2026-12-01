const STORAGE_KEY = 'proctor-analysis-events-v1';
const DEFAULT_EVENTS = [
  { id: 1, type: 'Looking away', time: '2025-10-18T10:05:00', note: 'Gaze moved away from the screen for 4 seconds.' },
  { id: 2, type: 'Tab switching', time: '2025-10-18T10:07:00', note: 'Switched away from the examination tab.' },
  { id: 3, type: 'Looking away', time: '2025-10-18T10:08:00', note: 'Gaze moved away from the screen for 6 seconds.' },
  { id: 4, type: 'Phone detected', time: '2025-10-18T10:09:00', note: 'Possible phone-shaped object detected.' },
  { id: 5, type: 'Looking away', time: '2025-10-18T10:11:00', note: 'Gaze moved away from the screen for 3 seconds.' },
  { id: 6, type: 'Multiple faces', time: '2025-10-18T10:30:00', note: 'More than one face appeared in frame.' },
  { id: 7, type: 'Tab switching', time: '2025-10-18T10:32:00', note: 'Switched away from the examination tab.' },
];
const SEVERITY = { 'Looking away': 1, 'Tab switching': 2, 'Face missing': 2, 'Multiple faces': 3, 'Phone detected': 4 };
const COLORS = { 'Looking away': '#6f73e8', 'Tab switching': '#5b91e8', 'Phone detected': '#edaa4a', 'Multiple faces': '#42bda6', 'Face missing': '#97a4b9' };
let events = loadEvents();
let filterType = 'All events';
let showAll = false;
let toastTimer;

function loadEvents() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return structuredClone(DEFAULT_EVENTS);
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : structuredClone(DEFAULT_EVENTS);
  } catch { return structuredClone(DEFAULT_EVENTS); }
}
function saveEvents() { localStorage.setItem(STORAGE_KEY, JSON.stringify(events)); }
function escapeHTML(value = '') { return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function mergeSort(list) {
  if (list.length < 2) return list.slice();
  const middle = Math.floor(list.length / 2);
  const left = mergeSort(list.slice(0, middle));
  const right = mergeSort(list.slice(middle));
  const result = []; let i = 0; let j = 0;
  while (i < left.length && j < right.length) result.push(new Date(left[i].time) <= new Date(right[j].time) ? left[i++] : right[j++]);
  return result.concat(left.slice(i), right.slice(j));
}
function frequencies(sorted) {
  const counts = new Map();
  for (const event of sorted) counts.set(event.type, (counts.get(event.type) || 0) + 1);
  return counts;
}
function detectPatterns(sorted, windowMinutes = 5, threshold = 3) {
  const byType = new Map();
  for (const event of sorted) {
    if (!byType.has(event.type)) byType.set(event.type, []);
    byType.get(event.type).push(event);
  }
  const patterns = [];
  for (const [type, list] of byType) {
    let start = 0;
    for (let end = 0; end < list.length; end++) {
      while (new Date(list[end].time) - new Date(list[start].time) > windowMinutes * 60_000) start++;
      if (end - start + 1 >= threshold && (end === list.length - 1 || new Date(list[end + 1].time) - new Date(list[start].time) > windowMinutes * 60_000)) {
        patterns.push({ type, count: end - start + 1, start: list[start].time, end: list[end].time, severity: SEVERITY[type] || 1 });
      }
    }
  }
  return patterns;
}
class MaxHeap {
  constructor(compare) { this.items = []; this.compare = compare; }
  push(value) { this.items.push(value); let i = this.items.length - 1; while (i > 0) { const p = Math.floor((i - 1) / 2); if (this.compare(this.items[p], this.items[i]) >= 0) break; [this.items[p], this.items[i]] = [this.items[i], this.items[p]]; i = p; } }
  pop() { if (!this.items.length) return undefined; const top = this.items[0]; const last = this.items.pop(); if (this.items.length) { this.items[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let best = i; if (l < this.items.length && this.compare(this.items[l], this.items[best]) > 0) best = l; if (r < this.items.length && this.compare(this.items[r], this.items[best]) > 0) best = r; if (best === i) break; [this.items[i], this.items[best]] = [this.items[best], this.items[i]]; i = best; } } return top; }
  get size() { return this.items.length; }
}
function priorityQueue(sorted, patterns) {
  const heap = new MaxHeap((a, b) => a.score - b.score || new Date(b.time) - new Date(a.time));
  for (const event of sorted) {
    const score = (SEVERITY[event.type] || 1) * 10;
    if (score >= 20) heap.push({ ...event, score, isPattern: false });
  }
  for (const pattern of patterns) heap.push({ ...pattern, time: pattern.start, score: pattern.severity * 10 + pattern.count * 5, isPattern: true });
  const out = []; while (heap.size) out.push(heap.pop()); return out;
}
function formatTime(iso, withDate = false) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'â€”';
  return withDate ? date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}
function getAnalytics() {
  const sorted = mergeSort(events);
  const counts = frequencies(sorted);
  const patterns = detectPatterns(sorted);
  const queue = priorityQueue(sorted, patterns);
  const severityTotal = sorted.reduce((sum, event) => sum + (SEVERITY[event.type] || 1), 0);
  const risk = sorted.length ? Math.min(100, Math.round((severityTotal / Math.max(1, sorted.length * 4)) * 100 * (1 - Math.exp(-sorted.length / 10)))) : 0;
  return { sorted, counts, patterns, queue, risk };
}
function render() {
  const { sorted, counts, patterns, queue, risk } = getAnalytics();
  document.getElementById('total-events').textContent = sorted.length;
  document.getElementById('event-types').textContent = counts.size;
  document.getElementById('pattern-count').textContent = patterns.length;
  document.getElementById('pattern-foot').textContent = patterns.length ? `${patterns.length} cluster${patterns.length === 1 ? '' : 's'} to review` : 'No clusters detected';
  document.getElementById('risk-score').innerHTML = `${risk}<span class="score-suffix">/100</span>`;
  document.getElementById('timeline-count').textContent = sorted.length;
  document.getElementById('chart-total').textContent = sorted.length;
  document.getElementById('queue-count').textContent = queue.length;
  document.getElementById('priority-total').textContent = `${queue.length} item${queue.length === 1 ? '' : 's'}`;
  document.querySelector('.gauge-value').style.strokeDashoffset = String(72.3 - Math.max(0, Math.min(100, risk)) * 0.723);
  const status = document.getElementById('risk-status');
  const level = risk >= 65 ? 'HIGH' : risk >= 32 ? 'MODERATE' : 'LOW';
  status.className = `risk-status ${level.toLowerCase()}`; status.innerHTML = `<span class="status-dot"></span> ${level}`;
  const visible = filterType === 'All events' ? sorted : sorted.filter(e => e.type === filterType);
  const displayed = showAll ? visible : visible.slice(0, 5);
  document.getElementById('timeline-start').textContent = sorted.length ? formatTime(sorted[0].time) : 'â€”';
  document.getElementById('timeline-end').textContent = sorted.length ? formatTime(sorted.at(-1).time) : 'â€”';
  document.getElementById('timeline-span-label').textContent = sorted.length > 1 ? `${Math.round((new Date(sorted.at(-1).time) - new Date(sorted[0].time)) / 60000)} MIN EVENT SEQUENCE` : 'EVENT SEQUENCE';
  document.getElementById('event-list').innerHTML = displayed.map((event, i) => `<div class="event-row"><div class="event-time">${formatTime(event.time)}</div><div class="event-rail"><span class="timeline-line ${i === displayed.length - 1 ? 'last' : ''}"></span><span class="event-dot" style="--event-color:${COLORS[event.type] || '#9aa8bc'}"></span></div><div class="event-content"><div class="event-title">${escapeHTML(event.type)}</div><div class="event-note">${escapeHTML(event.note || 'No additional notes')}</div></div><span class="severity-tag ${severityClass(event.type)}">${severityLabel(event.type)}</span><button class="row-menu" data-delete="${escapeHTML(event.id)}" aria-label="Remove event">Â·Â·Â·</button></div>`).join('');
  document.getElementById('timeline-empty').hidden = visible.length !== 0;
  document.getElementById('show-all-events').hidden = visible.length <= 5;
  document.getElementById('show-all-events').innerHTML = showAll ? 'Show fewer <span>â†‘</span>' : 'View all events <span>â†’</span>';
  renderFrequency(counts, sorted.length);
  renderPatterns(patterns);
  renderPriority(queue);
}
function severityClass(type) { const n = SEVERITY[type] || 1; return n >= 4 ? 'severity-high' : n >= 3 ? 'severity-medium' : n >= 2 ? 'severity-low' : 'severity-info'; }
function severityLabel(type) { const n = SEVERITY[type] || 1; return n >= 4 ? 'HIGH' : n >= 3 ? 'ELEVATED' : n >= 2 ? 'MEDIUM' : 'INFO'; }
function renderFrequency(counts, total) {
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(4, ...entries.map(x => x[1]));
  document.getElementById('axis-mid').textContent = Math.ceil(max / 2);
  document.getElementById('axis-max').textContent = max;
  document.getElementById('frequency-chart').innerHTML = entries.length ? entries.map(([name, count]) => `<div class="chart-row"><div class="chart-label">${escapeHTML(name)}</div><div class="chart-track"><span style="width:${(count / max) * 100}%;background:${COLORS[name] || '#8b93a8'}"></span></div><strong>${count}</strong></div>`).join('') : '<div class="chart-no-data">Add events to see their distribution.</div>';
  document.getElementById('frequency-list').innerHTML = entries.slice(0, 4).map(([name, count]) => `<div class="frequency-item"><span><i class="legend-dot" style="background:${COLORS[name] || '#8b93a8'}"></i>${escapeHTML(name)}</span><strong>${total ? Math.round(count / total * 100) : 0}%</strong></div>`).join('');
}
function renderPatterns(patterns) {
  document.getElementById('patterns-empty').hidden = patterns.length !== 0;
  document.getElementById('pattern-list').innerHTML = patterns.map(p => `<div class="pattern-item"><span class="pattern-icon">âŒ</span><div class="pattern-copy"><strong>${escapeHTML(p.count)} Ã— ${escapeHTML(p.type)}</strong><span>${formatTime(p.start)} â€“ ${formatTime(p.end)} Â· within 5 minutes</span></div><span class="pattern-badge">REPEATED</span></div>`).join('');
}
function renderPriority(queue) {
  document.getElementById('priority-empty').hidden = queue.length !== 0;
  document.getElementById('priority-list').innerHTML = queue.slice(0, 4).map((item, index) => `<div class="priority-item"><span class="priority-rank">${String(index + 1).padStart(2, '0')}</span><span class="priority-icon ${severityClass(item.type)}">${item.isPattern ? 'âŒ' : '!'}</span><div class="priority-copy"><strong>${item.isPattern ? `${item.count} Ã— ${escapeHTML(item.type)}` : escapeHTML(item.type)}</strong><span>${formatTime(item.time, true)} Â· ${item.isPattern ? 'Pattern cluster' : 'Event flagged'}</span></div><span class="priority-score">${item.score}<small> pts</small></span></div>`).join('');
}
function showToast(message) { const el = document.getElementById('toast'); el.textContent = message; el.classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('visible'), 2700); }
function parseCSV(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === '"' && text[i + 1] === '"' && quoted) { cell += '"'; i++; } else if (c === '"') quoted = !quoted; else if (c === ',' && !quoted) { row.push(cell); cell = ''; } else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some(x => x.trim())) rows.push(row); row = []; cell = ''; } else cell += c; }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  if (!rows.length) return [];
  const normal = value => value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const header = rows[0].map(normal);
  const typeIndex = header.findIndex(x => ['eventtype', 'type', 'event'].includes(x));
  const timeIndex = header.findIndex(x => ['timestamp', 'time', 'datetime', 'date'].includes(x));
  const noteIndex = header.findIndex(x => ['notes', 'note', 'description'].includes(x));
  const start = typeIndex >= 0 && timeIndex >= 0 ? 1 : 0;
  const ti = typeIndex >= 0 ? typeIndex : 0, di = timeIndex >= 0 ? timeIndex : 1;
  return rows.slice(start).map((r, i) => ({ id: Date.now() + i, type: (r[ti] || '').trim(), time: normalizeDate(r[di] || ''), note: noteIndex >= 0 ? (r[noteIndex] || '').trim() : '' })).filter(x => x.type && x.time);
}
function normalizeDate(value) { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
function exportReport() {
  const { sorted, counts, patterns, queue, risk } = getAnalytics();
  const rows = [['Online Examination Proctoring Event Analysis'], ['Session', 'Midterm Assessment (EXM-2025-084)'], ['Student', 'Jordan Lee'], ['Events', sorted.length], ['Risk indicator', `${risk}/100`], ['Assessment note', 'For human review only; not proof of misconduct.'], [], ['FREQUENCY SUMMARY'], ['Event type', 'Count', 'Share']];
  for (const [type, count] of counts) rows.push([type, count, `${Math.round(count / Math.max(1, sorted.length) * 100)}%`]);
  rows.push([], ['REPEATED PATTERNS'], ['Event type', 'Occurrences', 'Window', 'From', 'To']);
  for (const p of patterns) rows.push([p.type, p.count, '5 minutes', formatTime(p.start, true), formatTime(p.end, true)]);
  rows.push([], ['CHRONOLOGICAL EVENTS'], ['Timestamp', 'Event type', 'Severity', 'Notes']);
  for (const e of sorted) rows.push([formatTime(e.time, true), e.type, severityLabel(e.type), e.note || '']);
  rows.push([], ['PRIORITY QUEUE'], ['Priority', 'Item', 'Score']);
  queue.forEach((item, i) => rows.push([i + 1, item.isPattern ? `${item.count} Ã— ${item.type}` : item.type, item.score]));
  const csv = rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); link.download = 'examination-session-analysis.csv'; link.click(); URL.revokeObjectURL(link.href); showToast('Session report exported.');
}

document.getElementById('import-button').addEventListener('click', () => document.getElementById('csv-file').click());
document.getElementById('csv-file').addEventListener('change', async e => { const file = e.target.files[0]; if (!file) return; try { const imported = parseCSV(await file.text()); if (!imported.length) throw new Error('No valid rows'); events.push(...imported); saveEvents(); render(); showToast(`${imported.length} event${imported.length === 1 ? '' : 's'} imported.`); } catch { showToast('Could not read CSV. Use columns: timestamp, event_type, notes.'); } e.target.value = ''; });
const dialog = document.getElementById('event-dialog');
function openDialog() { document.getElementById('new-time').value = normalizeDate(new Date().toISOString()); dialog.showModal(); }
document.getElementById('add-event-button').addEventListener('click', openDialog);
document.getElementById('close-dialog').addEventListener('click', () => dialog.close());
document.getElementById('cancel-dialog').addEventListener('click', () => dialog.close());
document.getElementById('new-type').addEventListener('change', e => { document.getElementById('custom-type-wrap').hidden = e.target.value !== 'Custom'; document.getElementById('custom-type').required = e.target.value === 'Custom'; });
document.getElementById('event-form').addEventListener('submit', e => { e.preventDefault(); const select = document.getElementById('new-type'); const type = select.value === 'Custom' ? document.getElementById('custom-type').value.trim() : select.value; if (!type) return; events.push({ id: Date.now(), type, time: document.getElementById('new-time').value, note: document.getElementById('new-note').value.trim() }); saveEvents(); render(); dialog.close(); e.target.reset(); document.getElementById('custom-type-wrap').hidden = true; showToast('Event added to the session.'); });
document.getElementById('event-list').addEventListener('click', e => { const button = e.target.closest('[data-delete]'); if (!button) return; events = events.filter(event => String(event.id) !== button.dataset.delete); saveEvents(); render(); showToast('Event removed.'); });
document.getElementById('event-filter').addEventListener('click', () => { const choices = ['All events', ...new Set(mergeSort(events).map(event => event.type))]; const index = choices.indexOf(filterType); filterType = choices[(index + 1) % choices.length]; document.getElementById('event-filter').innerHTML = `${escapeHTML(filterType)} <span>âŒ„</span>`; render(); });
document.getElementById('show-all-events').addEventListener('click', () => { showAll = !showAll; render(); });
document.getElementById('report-button').addEventListener('click', exportReport);
render();

