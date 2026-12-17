import { press, initialState } from './input.js';
import { tryEvaluate, formatDisplay } from './engine.js';

const STORAGE_KEYS = {
  theme: 'calc.theme',
  history: 'calc.history.v1',
};
const MAX_HISTORY = 50;

const els = {
  expression: document.getElementById('expression'),
  preview: document.getElementById('preview'),
  keypad: document.getElementById('keypad'),
  clearBtn: document.querySelector('[data-key="C"]'),
  themeBtn: document.getElementById('theme-btn'),
  historyBtn: document.getElementById('history-btn'),
  historyPanel: document.getElementById('history-panel'),
  historyBackdrop: document.getElementById('history-backdrop'),
  historyList: document.getElementById('history-list'),
  clearHistoryBtn: document.getElementById('clear-history'),
  closeHistoryBtn: document.getElementById('close-history'),
  themeColorMeta: document.querySelector('meta[name="theme-color"]'),
};

/** @type {{ expr: string, justEvaluated: boolean }} */
let calc = initialState();
let lastLabel = '';
/** @type {{ expr: string, result: string, raw: string, ts: number }[]} */
let history = [];
let historyOpen = false;
let closeTimer = 0;

/* ------------------------------ Safe storage ----------------------------- */

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode, full quota) — app still works */
  }
}

/* --------------------------------- Render -------------------------------- */

function render() {
  const mainText = calc.justEvaluated ? formatDisplay(calc.expr) : calc.expr || '0';
  els.expression.textContent = mainText;
  els.expression.classList.toggle('compact', mainText.length > 13 && mainText.length <= 24);
  els.expression.classList.toggle('smaller', mainText.length > 24);
  els.expression.scrollLeft = els.expression.scrollWidth;

  let previewText = '';
  let isError = false;

  if (calc.justEvaluated) {
    previewText = lastLabel;
  } else if (calc.expr !== '') {
    const result = tryEvaluate(calc.expr);
    if (result.ok) {
      previewText = `= ${formatDisplay(result.raw)}`;
    } else if (!result.incomplete) {
      previewText = result.error;
      isError = true;
    }
  }

  els.preview.textContent = previewText;
  els.preview.classList.toggle('error', isError);

  els.clearBtn.textContent = calc.expr === '' ? 'AC' : 'C';
  els.clearBtn.setAttribute('aria-label', calc.expr === '' ? 'Clear all' : 'Clear');
}

function feedback() {
  try {
    navigator.vibrate?.(8);
  } catch {
    /* ignore */
  }
}

function handleKey(key) {
  const previous = calc;
  const next = press(calc, key);

  if (key === '=' && !previous.justEvaluated && next.justEvaluated) {
    lastLabel = `${previous.expr} =`;
    addHistory(previous.expr, next.expr);
  } else if (!next.justEvaluated) {
    lastLabel = '';
  }

  calc = next;
  render();

  if (next.expr !== previous.expr || next.justEvaluated !== previous.justEvaluated) {
    feedback();
  }
}

/* -------------------------------- History -------------------------------- */

function loadHistory() {
  try {
    const parsed = JSON.parse(readStorage(STORAGE_KEYS.history) || '[]');
    if (Array.isArray(parsed)) {
      history = parsed
        .filter((item) => item && typeof item.expr === 'string' && typeof item.raw === 'string')
        .slice(0, MAX_HISTORY);
    }
  } catch {
    history = [];
  }
}

function saveHistory() {
  writeStorage(STORAGE_KEYS.history, JSON.stringify(history));
}

function addHistory(expr, raw) {
  if (history[0] && history[0].expr === expr && history[0].raw === raw) return;
  history.unshift({ expr, result: formatDisplay(raw), raw, ts: Date.now() });
  history = history.slice(0, MAX_HISTORY);
  saveHistory();
  renderHistory();
}

function renderHistory() {
  els.historyList.replaceChildren();
  els.clearHistoryBtn.disabled = history.length === 0;

  if (history.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'No calculations yet';
    els.historyList.append(empty);
    return;
  }

  for (const item of history) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'history-item';

    const expr = document.createElement('span');
    expr.className = 'history-item-expr';
    expr.textContent = item.expr;

    const result = document.createElement('span');
    result.className = 'history-item-result';
    result.textContent = `= ${item.result}`;

    btn.append(expr, result);
    btn.addEventListener('click', () => {
      calc = { expr: item.raw, justEvaluated: true };
      lastLabel = `${item.expr} =`;
      render();
      closeHistory();
    });
    els.historyList.append(btn);
  }
}

function openHistory() {
  if (historyOpen) return;
  historyOpen = true;
  window.clearTimeout(closeTimer);
  renderHistory();
  els.historyPanel.hidden = false;
  els.historyBackdrop.hidden = false;
  // Start from the off-screen state, then animate in on the next frame
  requestAnimationFrame(() => {
    els.historyPanel.classList.add('open');
    els.historyBackdrop.classList.add('open');
  });
  els.historyPanel.setAttribute('aria-hidden', 'false');
  els.historyBtn.setAttribute('aria-expanded', 'true');
}

function closeHistory() {
  if (!historyOpen) return;
  historyOpen = false;
  els.historyPanel.classList.remove('open');
  els.historyBackdrop.classList.remove('open');
  els.historyPanel.setAttribute('aria-hidden', 'true');
  els.historyBtn.setAttribute('aria-expanded', 'false');
  closeTimer = window.setTimeout(() => {
    if (!historyOpen) {
      els.historyPanel.hidden = true;
      els.historyBackdrop.hidden = true;
    }
  }, 260);
}

/* --------------------------------- Theme --------------------------------- */

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function storedTheme() {
  const value = readStorage(STORAGE_KEYS.theme);
  return value === 'light' || value === 'dark' ? value : null;
}

function effectiveTheme() {
  return storedTheme() || (darkQuery.matches ? 'dark' : 'light');
}

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
  const isDark = theme === 'dark' || (theme !== 'light' && darkQuery.matches);
  els.themeColorMeta.setAttribute('content', isDark ? '#0b0f19' : '#f5f5f7');
  const nextLabel = isDark ? 'Switch to light theme' : 'Switch to dark theme';
  els.themeBtn.setAttribute('aria-label', nextLabel);
  els.themeBtn.title = nextLabel;
}

function toggleTheme() {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  writeStorage(STORAGE_KEYS.theme, next);
  applyTheme(next);
}

darkQuery.addEventListener?.('change', () => {
  if (!storedTheme()) applyTheme(null);
});

/* -------------------------------- Keyboard ------------------------------- */

const KEYBOARD_MAP = {
  '*': '×',
  x: '×',
  X: '×',
  '/': '÷',
  '-': '−',
  Enter: '=',
  '=': '=',
  Backspace: '⌫',
  Delete: 'C',
  c: 'C',
  C: 'C',
  '%': '%',
  '(': '(',
  ')': ')',
  '+': '+',
  '.': '.',
  ',': '.',
};

function keyToToken(event) {
  const { key } = event;
  if (/^[0-9]$/.test(key)) return key;
  return KEYBOARD_MAP[key] ?? null;
}

function flashKey(token) {
  const selector = token === ')' ? '[data-key="("]' : `[data-key="${CSS.escape(token)}"]`;
  const button = els.keypad.querySelector(selector);
  if (!button) return;
  button.classList.add('active');
  window.setTimeout(() => button.classList.remove('active'), 110);
}

window.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (event.key === 'Escape') {
    if (historyOpen) {
      event.preventDefault();
      closeHistory();
    }
    return;
  }

  const token = keyToToken(event);
  if (token === null) return;

  event.preventDefault();
  flashKey(token);
  handleKey(token);
});

/* ------------------------------- Wire events ----------------------------- */

els.keypad.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-key]');
  if (!button) return;
  handleKey(button.dataset.key);
});

els.themeBtn.addEventListener('click', toggleTheme);
els.historyBtn.addEventListener('click', () => (historyOpen ? closeHistory() : openHistory()));
els.closeHistoryBtn.addEventListener('click', closeHistory);
els.historyBackdrop.addEventListener('click', closeHistory);

els.clearHistoryBtn.addEventListener('click', () => {
  history = [];
  saveHistory();
  renderHistory();
});

/* ---------------------------------- Init --------------------------------- */

applyTheme(storedTheme());
loadHistory();
render();
renderHistory();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  });
}
