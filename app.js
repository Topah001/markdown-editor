(() => {
  const { parse, measure, review, linksIn, titleOf, toggleTask, escapeHtml } = window.DraftMarkdown;
  const Library = window.DraftLibrary;
  const $ = (selector) => document.querySelector(selector);
  const input = $('#markdown-input');
  const preview = $('#preview');
  const saveState = $('#save-state');
  const body = document.body;
  const narrow = matchMedia('(max-width: 860px)');
  const memory = new Map();
  let storage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  let canStore = false;
  try { localStorage.setItem('draftspace.test', '1'); localStorage.removeItem('draftspace.test'); storage = localStorage; canStore = true; } catch { /* Private or blocked storage. */ }

  let library = Library.load(storage);
  let draft = library.drafts.find((one) => one.id === library.last) || library.drafts[0];
  let saveTimer = 0;
  let detailTimer = 0;
  let toastTimer = 0;
  let conflict = false;

  const when = (time) => {
    const minutes = Math.round((Date.now() - time) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    const date = new Date(time);
    const clock = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString() ? `today, ${clock}` : `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${clock}`;
  };
  const plural = (count, one, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

  function toast(message, undo) {
    const box = $('#toast');
    const button = box.querySelector('button');
    clearTimeout(toastTimer);
    box.querySelector('span').textContent = message;
    button.hidden = !undo;
    button.onclick = () => { box.hidden = true; undo(); };
    box.hidden = false;
    toastTimer = setTimeout(() => { box.hidden = true; }, undo ? 9000 : 4500);
  }

  function ask(title, fill, okText) {
    const dialog = $('#ask-dialog');
    $('#ask-title').textContent = title;
    fill($('#ask-body'));
    $('#ask-ok').textContent = okText;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true }));
  }

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (conflict) return false;
    library.last = draft.id;
    try {
      Library.save(storage, library);
      saveState.textContent = canStore ? 'Saved' : 'Not saved. Storage is blocked';
      saveState.classList.toggle('bad', !canStore);
      return canStore;
    } catch {
      saveState.textContent = 'Not saved. Storage is full';
      saveState.classList.add('bad');
      return false;
    }
  }
  function saveSoon() {
    saveState.textContent = 'Saving';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 350);
  }

  const findDraft = (title) => library.drafts.find((one) => titleOf(one.text).toLowerCase() === title.trim().toLowerCase());

  function renderList() {
    const query = $('#search').value.trim().toLowerCase();
    const found = library.drafts.filter((one) => one.text.toLowerCase().includes(query)).sort((a, b) => b.updated - a.updated);
    $('#draft-list').innerHTML = found.map((one) => {
      const tasks = parse(one.text).tasks;
      const extra = tasks.length ? `, ${tasks.filter((task) => task.done).length} of ${tasks.length} done` : '';
      return `<li><button type="button" data-open="${one.id}"${one === draft ? ' aria-current="true"' : ''}><strong>${escapeHtml(titleOf(one.text))}</strong><span>${plural(measure(one.text).words, 'word')}${extra}</span></button></li>`;
    }).join('');
    $('#no-match').hidden = found.length > 0;
  }

  function renderText() {
    const page = parse(draft.text);
    preview.innerHTML = page.html || '<p class="quiet">Nothing here yet.</p>';
    for (const link of preview.querySelectorAll('.draft-link')) if (!findDraft(link.dataset.draft)) link.classList.add('missing');
    const size = measure(draft.text);
    $('#count').textContent = `${plural(size.words, 'word')}${size.minutes ? `, about ${plural(size.minutes, 'minute')} to read` : ''}`;
    $('#goal-text').textContent = draft.goal ? `${Math.min(100, Math.floor((size.words / draft.goal) * 100))}% of ${draft.goal.toLocaleString()}` : '';
    $('#goal-meter').hidden = !draft.goal;
    if (draft.goal) $('#goal-meter i').style.width = `${Math.min(100, (size.words / draft.goal) * 100)}%`;
    document.title = `${titleOf(draft.text)} | Draftspace`;
    clearTimeout(detailTimer);
    detailTimer = setTimeout(() => { renderDetails(page); renderList(); }, 250);
  }

  function renderDetails(page = parse(draft.text)) {
    const top = Math.min(...page.headings.map((heading) => heading.level));
    $('#outline').innerHTML = page.headings.map((heading) => `<li class="depth-${Math.min(3, heading.level - top)}"><button type="button" data-line="${heading.line}" data-section="${heading.id}">${escapeHtml(heading.text)}</button></li>`).join('') || '<li class="quiet">Headings you add appear here.</li>';
    const done = page.tasks.filter((task) => task.done).length;
    $('#task-summary').innerHTML = page.tasks.length ? `<p>${done} of ${page.tasks.length} done</p><span class="meter"><i style="width:${(done / page.tasks.length) * 100}%"></i></span>` : '<p class="quiet">No checklist in this draft.</p>';
    const title = titleOf(draft.text).toLowerCase();
    const outgoing = linksIn(draft.text);
    const incoming = library.drafts.filter((one) => one !== draft && linksIn(one.text).some((name) => name.toLowerCase() === title));
    const go = (name, missing) => `<li><button type="button" data-go="${escapeHtml(name)}">${escapeHtml(name)}${missing ? ' <em>not written yet</em>' : ''}</button></li>`;
    $('#connections').innerHTML = (outgoing.length ? `<h3>This draft points to</h3><ul>${outgoing.map((name) => go(name, !findDraft(name))).join('')}</ul>` : '')
      + (incoming.length ? `<h3>Points to this draft</h3><ul>${incoming.map((one) => `<li><button type="button" data-open="${one.id}">${escapeHtml(titleOf(one.text))}</button></li>`).join('')}</ul>` : '')
      || '<p class="quiet">Write [[Another title]] to connect two drafts.</p>';
    const notes = review(draft.text);
    $('#notes').innerHTML = notes.length ? `<ul>${notes.map((note) => `<li><button type="button" data-find="${escapeHtml(note.find)}"><strong>${escapeHtml(note.kind)}</strong> ${escapeHtml(note.find)}</button></li>`).join('')}</ul>` : '<p>Nothing to point out.</p>';
    if (document.activeElement !== $('#goal')) $('#goal').value = draft.goal || '';
    $('#versions').innerHTML = draft.versions.length ? `<ul>${draft.versions.map((version, index) => `<li><button type="button" data-version="${index}">${when(version.at)}, ${plural(measure(version.text).words, 'word')}</button></li>`).reverse().join('')}</ul>` : '<p class="quiet">Older versions are kept as you write, up to 20 for each draft.</p>';
  }

  function show(next, focus = true) {
    if (saveTimer) saveNow();
    draft = next;
    input.value = draft.text;
    input.scrollTop = 0;
    $('#read-pane').scrollTop = 0;
    renderText();
    renderDetails();
    renderList();
    saveNow();
    if (narrow.matches) panel('drafts', false), panel('details', false);
    if (focus) (body.dataset.view === 'read' ? $('#read-pane') : input).focus({ preventScroll: true });
  }

  function add(text, goal = 0) {
    const next = Library.makeDraft(text, Date.now(), goal);
    library.drafts.push(next);
    show(next);
    const at = text.indexOf('\n') < 0 ? text.length : text.indexOf('\n');
    input.setSelectionRange(Math.min(2, at), at);
  }

  // Changes the text through the browser's own editing, so Ctrl+Z still works.
  function replaceRange(from, to, text, selectFrom, selectTo) {
    input.focus();
    input.setSelectionRange(from, to);
    let worked = false;
    try { worked = document.execCommand(text ? 'insertText' : 'delete', false, text); } catch { /* Fall through. */ }
    if (!worked || input.value.slice(from, from + text.length) !== text) {
      input.setRangeText(text, from, input.selectionEnd > from ? input.selectionEnd : to, 'end');
      changed();
    }
    if (selectFrom !== undefined) input.setSelectionRange(selectFrom, selectTo ?? selectFrom);
  }

  function changed() {
    Library.edit(draft, input.value);
    renderText();
    saveSoon();
  }

  function setText(text) {
    Library.edit(draft, text);
    const place = [input.selectionStart, input.selectionEnd, input.scrollTop];
    input.value = text;
    input.setSelectionRange(place[0], place[1]);
    input.scrollTop = place[2];
    renderText();
    saveSoon();
  }

  function wrap(sign, sample) {
    const { selectionStart: from, selectionEnd: to, value } = input;
    const chosen = value.slice(from, to);
    if (chosen && value.slice(from - sign.length, from) === sign && value.slice(to, to + sign.length) === sign) {
      replaceRange(from - sign.length, to + sign.length, chosen, from - sign.length, to - sign.length);
      return;
    }
    const text = chosen || sample;
    replaceRange(from, to, sign + text + sign, from + sign.length, from + sign.length + text.length);
  }

  function prefix(mark, pattern) {
    const { value } = input;
    const from = value.lastIndexOf('\n', input.selectionStart - 1) + 1;
    const next = value.indexOf('\n', input.selectionEnd);
    const to = next < 0 ? value.length : next;
    const lines = value.slice(from, to).split('\n');
    const on = lines.every((line) => pattern.test(line));
    const text = lines.map((line) => (on ? line.replace(pattern, '') : mark + line.replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|>\s?)/, ''))).join('\n');
    replaceRange(from, to, text, from + text.length);
  }

  function block(text, selectFrom, length) {
    const { selectionEnd: at, value } = input;
    const before = value.slice(0, at);
    const gap = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const start = at + gap.length + selectFrom;
    replaceRange(at, at, `${gap}${text}`, start, start + length);
  }

  const formats = {
    bold: () => wrap('**', 'bold'), italic: () => wrap('*', 'italic'), mark: () => wrap('==', 'highlight'),
    heading: () => prefix('## ', /^#{1,6}\s+/), list: () => prefix('- ', /^\s*[-*+]\s+(?!\[[ xX]\])/), task: () => prefix('- [ ] ', /^\s*[-*+]\s+\[[ xX]\]\s+/), quote: () => prefix('> ', /^>\s?/),
    table: () => block('| Column | Column |\n| --- | --- |\n|  |  |\n', 2, 6),
    link: () => {
      const chosen = input.value.slice(input.selectionStart, input.selectionEnd) || 'link text';
      const from = input.selectionStart;
      replaceRange(from, input.selectionEnd, `[${chosen}](https://)`, from + chosen.length + 3, from + chosen.length + 11);
    },
    draft: async () => {
      const place = [input.selectionStart, input.selectionEnd];
      const others = library.drafts.filter((one) => one !== draft);
      let field;
      const ok = await ask('Link a draft', (box) => {
        box.innerHTML = `<label class="field">Title <input list="draft-titles" autocomplete="off" maxlength="80"></label><datalist id="draft-titles">${others.map((one) => `<option value="${escapeHtml(titleOf(one.text))}">`).join('')}</datalist><p class="quiet">Pick a draft, or type a new title and write it later.</p>`;
        field = box.querySelector('input');
        field.value = input.value.slice(...place).split('\n')[0].slice(0, 80);
      }, 'Add link');
      const name = field.value.replace(/[[\]|]/g, '').trim();
      if (ok && name) replaceRange(place[0], place[1], `[[${name}]]`, place[0] + name.length + 4);
    },
  };

  function panel(name, open) {
    const element = $(`#${name}-panel`);
    const button = $(`#${name}-toggle`);
    if (open && narrow.matches) panel(name === 'drafts' ? 'details' : 'drafts', false);
    if (!open && element.contains(document.activeElement)) button.focus();
    element.hidden = !open;
    button.setAttribute('aria-expanded', open);
  }

  function setView(view, remember = true) {
    body.dataset.view = view;
    for (const button of document.querySelectorAll('[data-set-view]')) button.setAttribute('aria-pressed', button.dataset.setView === view);
    if (remember) try { storage.setItem('draftspace.view', view); } catch { /* Not important. */ }
  }

  function selectLine(line, section) {
    if (narrow.matches) panel('details', false);
    if (body.dataset.view !== 'read') {
      const lines = input.value.split('\n');
      const from = lines.slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
      reveal(from, from + (lines[line] || '').length);
    }
    if (body.dataset.view !== 'write') document.getElementById(section)?.scrollIntoView({ block: 'start' });
  }

  // Scrolls the text box so that the chosen words can be seen.
  function reveal(from, to) {
    const text = input.value;
    input.focus({ preventScroll: true });
    input.value = text.slice(0, to);
    input.scrollTop = input.scrollHeight;
    const bottom = input.scrollTop;
    input.value = text;
    input.scrollTop = bottom + (input.scrollHeight - bottom > input.clientHeight * 1.5 ? input.clientHeight * 0.5 : 0);
    input.setSelectionRange(from, to);
  }

  function follow(name) {
    const found = findDraft(name);
    if (found) show(found);
    else { add(`# ${name}\n\n`); input.setSelectionRange(input.value.length, input.value.length); toast(`Started a new draft called ${name}.`); }
  }

  function download(name, text, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }
  const fileName = () => titleOf(draft.text).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'draft';
  const cleanHtml = () => {
    const copy = document.createElement('div');
    copy.innerHTML = parse(draft.text).html;
    copy.querySelectorAll('.draft-link').forEach((link) => link.replaceWith(...link.childNodes));
    copy.querySelectorAll('input').forEach((box) => { box.disabled = true; box.toggleAttribute('checked', box.checked); });
    return copy.innerHTML;
  };
  const exports = {
    md: () => download(`${fileName()}.md`, draft.text, 'text/markdown'),
    html: () => download(`${fileName()}.html`, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(titleOf(draft.text))}</title><style>body{max-width:44rem;margin:3rem auto;padding:0 1.2rem;font:18px/1.65 Georgia,serif;color:#1d2620}h1,h2,h3{line-height:1.25}table{border-collapse:collapse}th,td{border:1px solid #bbb;padding:.4rem .7rem;text-align:left}pre{background:#f2f2ee;padding:1rem;overflow:auto}blockquote{margin-left:0;padding-left:1rem;border-left:4px solid #e8b23a}img{max-width:100%}.task{list-style:none}</style></head><body>${cleanHtml()}</body></html>`, 'text/html'),
    print: () => window.print(),
    copy: async () => {
      try {
        const html = cleanHtml();
        const box = document.createElement('div');
        box.innerHTML = html;
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([box.textContent], { type: 'text/plain' }) })]);
        toast('Copied. Paste it into Word, Google Docs or an email.');
      } catch { toast('This browser did not allow copying. Use Save as Markdown instead.'); }
    },
  };

  async function readFiles(files) {
    let added = 0;
    let latest = null;
    for (const file of files) {
      if (file.size > 5e6) { toast(`${file.name} is larger than 5 MB, so it was not opened.`); return; }
      const text = (await file.text()).replace(/^\uFEFF/, '');
      if (/\.json$/i.test(file.name)) {
        let incoming = null;
        try { incoming = JSON.parse(text); } catch { /* Reported below. */ }
        if (!incoming || !Array.isArray(incoming.drafts)) { toast(`${file.name} is not a Draftspace backup.`); return; }
        const fresh = Library.merge(library, incoming);
        added += fresh.length;
        latest = fresh[0] || latest;
      } else {
        latest = Library.makeDraft(text);
        library.drafts.push(latest);
        added += 1;
      }
    }
    if (latest) show(latest); else renderList();
    toast(added ? `Added ${plural(added, 'draft')}. Nothing was replaced.` : 'Those drafts are already here.');
  }

  // Events
  input.addEventListener('input', changed);
  input.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      const format = { b: 'bold', i: 'italic', k: 'link' }[event.key.toLowerCase()];
      if (format) { event.preventDefault(); formats[format](); }
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || input.selectionStart !== input.selectionEnd) return;
    // Continue a list on the next line, or end it when the item is empty.
    const at = input.selectionStart;
    const from = input.value.lastIndexOf('\n', at - 1) + 1;
    const line = input.value.slice(from, at);
    const item = line.match(/^(\s*)([-*+]|(\d+)([.)])|>)\s(\[[ xX]\]\s)?/);
    if (!item) return;
    event.preventDefault();
    if (line.length === item[0].length) { replaceRange(from, at, '', from); return; }
    const mark = item[3] ? `${Number(item[3]) + 1}${item[4]}` : item[2];
    const text = `\n${item[1]}${mark} ${item[5] ? '[ ] ' : ''}`;
    replaceRange(at, at, text, at + text.length);
  });
  $('#format-bar').addEventListener('mousedown', (event) => event.preventDefault());
  $('#format-bar').addEventListener('click', (event) => { const name = event.target.closest('[data-format]')?.dataset.format; if (name) formats[name](); });
  $('#search').addEventListener('input', renderList);
  $('#new-button').addEventListener('click', () => { $('#template-dialog').returnValue = ''; $('#template-dialog').showModal(); });
  $('#template-list').innerHTML = Library.TEMPLATES.map((one) => `<button value="${one.id}"><strong>${one.name}</strong><span>${one.hint}</span></button>`).join('');
  $('#template-dialog').addEventListener('close', (event) => {
    const template = Library.TEMPLATES.find((one) => one.id === event.target.returnValue);
    if (template) { if (body.dataset.view === 'read') setView(narrow.matches ? 'write' : 'split'); add(template.text, template.goal); }
  });
  preview.addEventListener('change', (event) => {
    const line = event.target.dataset.line;
    if (line === undefined) return;
    setText(toggleTask(input.value, Number(line)));
    preview.querySelector(`input[data-line="${line}"]`)?.focus({ preventScroll: true });
  });
  document.addEventListener('click', async (event) => {
    const link = event.target.closest('a');
    if (link?.classList.contains('draft-link')) { event.preventDefault(); follow(link.dataset.draft); return; }
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (data.open) show(library.drafts.find((one) => one.id === data.open));
    else if (data.go) follow(data.go);
    else if (data.setView) setView(data.setView);
    else if (data.export) exports[data.export]();
    else if (data.section) selectLine(Number(data.line), data.section);
    else if (data.find) {
      if (body.dataset.view === 'read') setView(narrow.matches ? 'write' : 'split');
      if (narrow.matches) panel('details', false);
      const at = input.value.indexOf(data.find);
      if (at >= 0) reveal(at, at + data.find.length); else toast('Those words sit across formatting, so they could not be selected.');
    } else if (data.version) {
      const version = draft.versions[Number(data.version)];
      const target = draft;
      if (await ask(`Version from ${when(version.at)}`, (box) => { box.innerHTML = `<div class="prose old">${parse(version.text).html}</div>`; }, 'Use this version')) {
        Library.restore(target, version);
        show(target);
        toast('Older version is back. The one you had is kept in the list too.');
      }
    }
  });
  $('#goal').addEventListener('change', (event) => { draft.goal = Math.min(100000, Math.max(0, Math.round(Number(event.target.value) || 0))); renderText(); saveSoon(); });
  $('#keep-version').addEventListener('click', () => { toast(Library.keepVersion(draft) ? 'This version is kept.' : 'This version is already kept.'); renderDetails(); saveSoon(); });
  $('#delete-button').addEventListener('click', async () => {
    const gone = draft;
    if (!await ask('Delete this draft?', (box) => { box.innerHTML = `<p>${escapeHtml(titleOf(gone.text))} and its earlier versions will be removed from this browser.</p>`; }, 'Delete')) return;
    const at = library.drafts.indexOf(gone);
    library.drafts.splice(at, 1);
    if (!library.drafts.length) library.drafts.push(Library.makeDraft('# '));
    show([...library.drafts].sort((a, b) => b.updated - a.updated)[0]);
    toast('Draft deleted.', () => { library.drafts.splice(at, 0, gone); show(gone); });
  });
  $('#backup-button').addEventListener('click', () => { if (saveTimer) saveNow(); download(`draftspace-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(library, null, 1), 'application/json'); });
  $('#restore-button').addEventListener('click', () => $('#file-input').click());
  $('#file-input').addEventListener('change', async (event) => { const files = [...event.target.files]; event.target.value = ''; try { await readFiles(files); } catch { toast('That file could not be read.'); } });
  for (const name of ['drafts', 'details']) $(`#${name}-toggle`).addEventListener('click', () => panel(name, $(`#${name}-panel`).hidden));
  const setFocus = (on) => { body.classList.toggle('focus', on); $('#focus-button').setAttribute('aria-pressed', on); $('#focus-button').setAttribute('aria-label', on ? 'Leave focus mode' : 'Focus mode'); $('#focus-button').title = $('#focus-button').getAttribute('aria-label'); if (on) input.focus(); };
  $('#focus-button').addEventListener('click', () => setFocus(!body.classList.contains('focus')));
  $('#theme-button').addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { storage.setItem('draftspace.theme', root.dataset.theme); } catch { /* Not important. */ }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (body.classList.contains('focus')) setFocus(false);
    else if (narrow.matches) { panel('drafts', false); panel('details', false); }
  });
  // Another tab changed the drafts: take its copy unless this tab holds unsaved words.
  window.addEventListener('storage', (event) => {
    if (event.key !== Library.KEY || event.newValue === null) return;
    if (saveTimer) { conflict = true; clearTimeout(saveTimer); saveTimer = 0; saveState.textContent = 'Open in another tab. Copy your last words, then reload'; saveState.classList.add('bad'); return; }
    const id = draft.id;
    library = Library.load(storage);
    draft = library.drafts.find((one) => one.id === id) || library.drafts[0];
    if (input.value !== draft.text) input.value = draft.text;
    renderText();
  });
  window.addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) saveNow(); });
  narrow.addEventListener('change', () => { panel('details', false); panel('drafts', !narrow.matches); if (narrow.matches && body.dataset.view === 'split') setView('write', false); });

  let view = null;
  try { view = storage.getItem('draftspace.view'); } catch { /* Use the default. */ }
  setView(narrow.matches ? (view === 'read' ? 'read' : 'write') : (['write', 'split', 'read'].includes(view) ? view : 'split'), false);
  panel('drafts', !narrow.matches);
  show(draft, false);
})();
