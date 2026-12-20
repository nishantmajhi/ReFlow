/* ============================================================
   UI WIRING
   ============================================================ */

const SAMPLE_DDL = "-- ==================================================== -- Schema: simple e-commerce orders -- ====================================================  create table CUSTOMERS (     customer_id   int           not null auto_increment,     full_name     varchar(120)  not null,     email         varchar(150)  not null,     constraint pk_customers primary key (customer_id) );  create table ORDERS (     order_id      int           not null auto_increment,     customer_id   int           not null,     order_date    date          not null,     status        varchar(20)   not null default 'pending',     constraint pk_orders primary key (order_id),     constraint fk_orders_customer foreign key (customer_id) references CUSTOMERS (customer_id) );  -- seed a few rows so the table isn't empty on first run insert into CUSTOMERS (full_name, email) values ('Jordan Reyes', 'jordan@example.com'), ('Priya Nair', 'priya@example.com'), ('Sam O''Connor', 'sam@example.com');  select o.order_id, c.full_name, o.status from ORDERS o inner join CUSTOMERS c on o.customer_id = c.customer_id where o.status = 'pending' order by o.order_date desc;";

const state = {
  upper: true,
  indentChar: " ",
  indentSize: 4,
  blankLines: 1,
  formatted: false,
  fileName: ""
};

const input = document.getElementById('input');
const output = document.getElementById('output');
const beforeMeta = document.getElementById('beforeMeta');
const afterMeta = document.getElementById('afterMeta');
const formattedPane = document.getElementById('formattedPane');
const fileInput = document.getElementById('fileInput');
const clearBtn = document.getElementById('clearBtn');
const formatBridge = document.getElementById('formatBridge');
const formatBtn = document.getElementById('formatBtn');

function escapeHtml(s){
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlight(code){
  // Display-only highlighting on top of already-formatted SQL.
  // Must use tokenizeRaw() so whitespace and line breaks stay intact.
  const tokens = tokenizeRaw(code);
  let html = '';
  for (const t of tokens){
    const esc = escapeHtml(t.value);
    if (t.type === 'ws') html += esc;
    else if (t.type === 'comment') html += '<span class="com">' + esc + '</span>';
    else if (t.type === 'string') html += '<span class="str">' + esc + '</span>';
    else if (t.type === 'number') html += '<span class="num">' + esc + '</span>';
    else if (t.type === 'word' && KEYWORDS.has(t.value.toLowerCase())) html += '<span class="kw">' + esc + '</span>';
    else html += esc;
  }
  return html;
}

function countLines(s){
  if (!s.trim()) return 0;
  return s.split('\n').length;
}

function lineLabel(n){
  return n + (n === 1 ? ' line' : ' lines');
}

function syncInputMeta(){
  const raw = input.value;
  const hasCode = raw.trim().length > 0;
  const inLines = countLines(raw);
  beforeMeta.textContent = inLines > 0 ? lineLabel(inLines) : '';
  beforeMeta.classList.toggle('empty', inLines === 0);
  clearBtn.textContent = hasCode ? 'Clear' : 'Use Sample';
  clearBtn.title = hasCode ? 'Clear input' : 'Load sample SQL';
  clearBtn.classList.toggle('is-sample', !hasCode);
  clearBtn.classList.toggle('is-clear', hasCode);
  formatBridge.classList.toggle('is-hidden', !hasCode);
  formatBtn.disabled = !hasCode;
}

function hideFormatted(){
  state.formatted = false;
  formattedPane.classList.remove('visible');
}

let scrollRafId = 0;
function cancelSmoothScroll(){
  if (scrollRafId && typeof cancelAnimationFrame === 'function'){
    cancelAnimationFrame(scrollRafId);
  }
  scrollRafId = 0;
}

function easeInOutCubic(t){
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function scrollToFormatted(){
  if (typeof window === 'undefined' || typeof formattedPane.getBoundingClientRect !== 'function') return;
  cancelSmoothScroll();
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const startScroll = () => {
    const startY = window.scrollY;
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const targetY = Math.min(formattedPane.offsetTop, maxY);
    const distance = targetY - startY;
    if (Math.abs(distance) < 1) return;

    if (reduceMotion || typeof requestAnimationFrame !== 'function'){
      window.scrollTo(0, targetY);
      return;
    }

    const duration = 850;
    let startTime = null;

    const stopOnUserInput = () => {
      cancelSmoothScroll();
      window.removeEventListener('wheel', stopOnUserInput);
      window.removeEventListener('touchstart', stopOnUserInput);
    };
    window.addEventListener('wheel', stopOnUserInput, { passive: true, once: true });
    window.addEventListener('touchstart', stopOnUserInput, { passive: true, once: true });

    const step = (now) => {
      if (startTime === null) startTime = now;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      window.scrollTo(0, startY + distance * easeInOutCubic(progress));
      if (progress < 1){
        scrollRafId = requestAnimationFrame(step);
      } else {
        scrollRafId = 0;
        window.removeEventListener('wheel', stopOnUserInput);
        window.removeEventListener('touchstart', stopOnUserInput);
      }
    };
    scrollRafId = requestAnimationFrame(step);
  };

  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(startScroll);
  else startScroll();
}

function runFormat(){
  const raw = input.value;
  syncInputMeta();

  if (!raw.trim()){
    output.innerHTML = '';
    afterMeta.textContent = '0 lines';
    afterMeta.classList.add('empty');
    hideFormatted();
    return;
  }

  let formatted;
  try {
    formatted = formatSQL(raw, {
      indentSize: state.indentSize,
      indentChar: state.indentChar,
      upper: state.upper,
      blankLinesBetween: state.blankLines
    });
  } catch (e){
    output.textContent = 'Could not format this input: ' + e.message;
    afterMeta.textContent = 'error';
    afterMeta.classList.remove('empty');
    formattedPane.classList.toggle('visible', state.formatted);
    return;
  }

  output.innerHTML = highlight(formatted);
  const lineCount = countLines(formatted);
  afterMeta.innerHTML = '<b>' + lineCount + '</b>' + (lineCount === 1 ? ' line' : ' lines');
  afterMeta.classList.toggle('empty', lineCount === 0);
  formattedPane.classList.toggle('visible', state.formatted);
}

let pulseTimer;
function triggerFormat(){
  if (!input.value.trim()){
    runFormat();
    return;
  }
  state.formatted = true;
  runFormat();
  formatBtn.classList.add('pulse');
  clearTimeout(pulseTimer);
  pulseTimer = setTimeout(() => { formatBtn.classList.remove('pulse'); }, 260);
  scrollToFormatted();
}

// case toggle
document.getElementById('caseToggle').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  state.upper = btn.dataset.case === 'upper';
  document.querySelectorAll('#caseToggle button').forEach(b => b.classList.toggle('active', b === btn));
  if (state.formatted) runFormat();
});

// indent char toggle
document.getElementById('indentCharSeg').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  state.indentChar = btn.dataset.char === 'tab' ? '\t' : ' ';
  document.querySelectorAll('#indentCharSeg button').forEach(b => b.classList.toggle('active', b === btn));
  if (state.formatted) runFormat();
});

// indent size stepper
const indentSizeValue = document.getElementById('indentSizeValue');
document.getElementById('indentSizeStepper').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const dir = parseInt(btn.dataset.dir, 10);
  state.indentSize = Math.max(0, Math.min(8, state.indentSize + dir));
  indentSizeValue.textContent = state.indentSize;
  if (state.formatted) runFormat();
});

// blank lines stepper
const blankLinesValue = document.getElementById('blankLinesValue');
document.getElementById('blankLinesStepper').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const dir = parseInt(btn.dataset.dir, 10);
  state.blankLines = Math.max(0, Math.min(5, state.blankLines + dir));
  blankLinesValue.textContent = state.blankLines;
  if (state.formatted) runFormat();
});

formatBtn.addEventListener('click', triggerFormat);

// upload .sql file into Raw SQL input
document.getElementById('uploadBtn').addEventListener('click', () => {
  if (typeof fileInput.click === 'function') fileInput.click();
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  const loadText = (text) => {
    input.value = text;
    state.fileName = file.name || '';
    syncInputMeta();
    hideFormatted();
    if (typeof input.focus === 'function') input.focus();
  };
  if (typeof file.text === 'function'){
    file.text().then(loadText);
  } else if (typeof FileReader !== 'undefined'){
    const reader = new FileReader();
    reader.onload = () => loadText(String(reader.result || ''));
    reader.readAsText(file);
  }
  fileInput.value = '';
});

// adaptive Sample / Clear button
clearBtn.addEventListener('click', () => {
  if (!input.value.trim()){
    input.value = SAMPLE_DDL;
    state.fileName = '';
    syncInputMeta();
    hideFormatted();
  } else {
    input.value = '';
    state.fileName = '';
    hideFormatted();
    runFormat();
  }
  if (typeof input.focus === 'function') input.focus();
});

// copy formatted SQL
let copyTimer;
const copyBtn = document.getElementById('copyBtn');
const copyDefaultLabel = copyBtn.textContent || 'Copy SQL';
copyBtn.addEventListener('click', () => {
  const text = output.textContent;
  if (!text) return;
  navigator.clipboard.writeText(text).then(() => {
    copyBtn.textContent = 'Copied';
    copyBtn.classList.add('copied');
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyBtn.textContent = copyDefaultLabel;
      copyBtn.classList.remove('copied');
    }, 1400);
  });
});

// download formatted SQL
document.getElementById('downloadBtn').addEventListener('click', () => {
  const text = output.textContent;
  if (!text || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
  const base = state.fileName ? state.fileName.replace(/\.[^.]+$/, '') + '_formatted.sql' : 'reflowed.sql';
  const blob = new Blob([text], { type: 'application/sql;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = base;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
});

// keyboard shortcut: Ctrl+Enter / Cmd+Enter to format
if (typeof document.addEventListener === 'function'){
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter'){
      e.preventDefault();
      triggerFormat();
    }
  });
}

// update counts on input and wait for Format button before showing formatted pane
input.addEventListener('input', () => {
  state.fileName = '';
  syncInputMeta();
  hideFormatted();
});

// start empty with Raw SQL focused and ready for input
input.value = '';
runFormat();
if (typeof input.focus === 'function') input.focus();
