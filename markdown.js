// Turns Markdown into HTML. Raw HTML in a draft is always shown as text and never run.
(function (root) {
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  // Finished pieces of HTML are set aside as \0number\0, so later rules cannot change them.
  function renderInline(text) {
    const kept = [];
    const keep = (html) => `\0${kept.push(html) - 1}\0`;
    const plain = (value) => value.replace(/\0\d+\0/g, '');
    let safe = String(text).replace(/\0/g, '');
    safe = safe.replace(/(`+)([^`]|[^`][^`]{0,1500}[^`])\1(?!`)/g, (match, ticks, code) => keep(`<code>${escapeHtml(code)}</code>`));
    safe = safe.replace(/\\([\\`*_{}[\]()#+\-.!|~=>])/g, (match, character) => keep(escapeHtml(character)));
    safe = escapeHtml(safe);
    safe = safe.replace(/!\[([^[\]]{0,500})\]\(([^\s)]+)\)/g, (match, alt, src) => (
      /^https?:\/\//i.test(src) && !src.includes('\0')
        ? keep(`<img src="${src}" alt="${plain(alt)}" loading="lazy" referrerpolicy="no-referrer">`)
        : alt));
    safe = safe.replace(/\[\[([^[\]|]{1,200})(?:\|([^[\]]{1,200}))?\]\]/g, (match, title, label) => (
      title.includes('\0') ? match : keep(`<a href="#" class="draft-link" data-draft="${title.trim()}">`) + (label || title).trim() + keep('</a>')));
    safe = safe.replace(/\[([^[\]]{1,500})\]\(([^\s)]+)\)/g, (match, label, href) => {
      const allowed = /^(https?:\/\/|mailto:|#|\.\.?\/|\/)/i.test(href) && !/^\/\//.test(href) && !href.includes('\0');
      return allowed ? keep(`<a href="${href}" rel="noopener noreferrer"${/^http/i.test(href) ? ' target="_blank"' : ''}>`) + label + keep('</a>') : label;
    });
    safe = safe.replace(/(^|[\s(])(https?:\/\/[^\s<\0]*[^\s<\0.,;:!?)])/g, (match, before, href) => (
      `${before}${keep(`<a href="${href}" rel="noopener noreferrer" target="_blank">${href}</a>`)}`));
    safe = safe.replace(/\*\*(?=[^\s*])([\s\S]{0,1500}?[^\s])\*\*(?!\*)/g, '<strong>$1</strong>');
    safe = safe.replace(/\*(?=[^\s*])([^*]{0,1500}[^\s*])\*/g, '<em>$1</em>');
    safe = safe.replace(/(^|[^\w])_(?=[^\s_])([^_]{0,1500}[^\s_])_(?!\w)/g, '$1<em>$2</em>');
    safe = safe.replace(/~~(?=[^\s~])([^~]{0,1500}[^\s~]|[^\s~])~~/g, '<del>$1</del>');
    safe = safe.replace(/==(?=[^\s=])([^=]{0,1500}[^\s=]|[^\s=])==/g, '<mark>$1</mark>');
    return safe.replace(/\0(\d+)\0/g, (match, index) => kept[index]);
  }

  const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/;
  const HEADING = /^\s{0,3}(#{1,6})\s+(\S.*)$/;
  const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const isRule = (line) => /^(-{3,}|\*{3,}|_{3,})$/.test(line.replace(/\s/g, ''));
  const isDivider = (line) => /^[\s|:-]+$/.test(line) && line.includes('-') && cellsOf(line).every((cell) => /^:?-+:?$/.test(cell));
  const headingText = (match) => match[2].trimEnd().replace(/\s#+$/, '');
  const indentOf = (line) => line.replace(/\t/g, '    ').match(/^ */)[0].length;
  const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1').split(/(?<!\\)\|/).map((cell) => cell.trim());

  function startsTable(rows, i) {
    return rows[i].text.includes('|') && rows[i + 1] && rows[i + 1].text.includes('|') && isDivider(rows[i + 1].text)
      && cellsOf(rows[i].text).length === cellsOf(rows[i + 1].text).length;
  }

  function renderBlocks(rows, context) {
    // Text nested absurdly deep is shown as written instead of being unpacked further.
    if (context.depth > 30) return `<p>${escapeHtml(rows.map((row) => row.text).join(' '))}</p>`;
    context.depth += 1;
    const out = [];
    let paragraph = [];
    const endParagraph = () => {
      if (paragraph.length) out.push(`<p>${renderInline(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`);
      paragraph = [];
    };
    let i = 0;
    while (i < rows.length) {
      const line = rows[i].text;
      const fence = line.match(FENCE);
      if (fence) {
        endParagraph();
        const code = [];
        const closing = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
        i += 1;
        while (i < rows.length && !closing.test(rows[i].text)) { code.push(rows[i].text); i += 1; }
        i += 1;
        out.push(`<pre${fence[2] ? ` data-language="${escapeHtml(fence[2])}"` : ''}><code>${escapeHtml(code.join('\n'))}</code></pre>`);
        continue;
      }
      if (!line.trim()) { endParagraph(); i += 1; continue; }
      const heading = line.match(HEADING);
      if (heading) {
        endParagraph();
        const level = heading[1].length;
        const id = `section-${context.headings.length + 1}`;
        const html = renderInline(headingText(heading));
        context.headings.push({ level, id, line: rows[i].line, text: headingText(heading).replace(/[*_`~=]|\[\[|\]\]/g, '') });
        out.push(`<h${level} id="${id}">${html}</h${level}>`);
        i += 1;
        continue;
      }
      if (isRule(line)) { endParagraph(); out.push('<hr>'); i += 1; continue; }
      if (/^\s*>/.test(line)) {
        endParagraph();
        const inner = [];
        while (i < rows.length && /^\s*>/.test(rows[i].text)) { inner.push({ text: rows[i].text.replace(/^\s*>\s?/, ''), line: rows[i].line }); i += 1; }
        out.push(`<blockquote>${renderBlocks(inner, context)}</blockquote>`);
        continue;
      }
      if (startsTable(rows, i)) {
        endParagraph();
        const align = cellsOf(rows[i + 1].text).map((cell) => (/^:.*:$/.test(cell) ? 'center' : /:$/.test(cell) ? 'right' : ''));
        const row = (text, tag) => {
          const cells = cellsOf(text);
          return `<tr>${align.map((side, n) => `<${tag}${side ? ` class="${side}"` : ''}>${renderInline(cells[n] || '')}</${tag}>`).join('')}</tr>`;
        };
        const head = row(line, 'th');
        const body = [];
        i += 2;
        while (i < rows.length && rows[i].text.includes('|') && rows[i].text.trim()) { body.push(row(rows[i].text, 'td')); i += 1; }
        out.push(`<div class="table-scroll"><table><thead>${head}</thead><tbody>${body.join('')}</tbody></table></div>`);
        continue;
      }
      if (ITEM.test(line)) {
        endParagraph();
        i = renderList(rows, i, out, context);
        continue;
      }
      paragraph.push(line);
      i += 1;
    }
    endParagraph();
    context.depth -= 1;
    return out.join('\n');
  }

  function renderList(rows, start, out, context) {
    const first = rows[start].text.match(ITEM);
    const base = indentOf(rows[start].text);
    const ordered = /\d/.test(first[2]);
    const items = [];
    let i = start;
    while (i < rows.length) {
      const { text, line } = rows[i];
      if (!text.trim()) {
        const next = rows.slice(i).find((row) => row.text.trim());
        const more = next && (indentOf(next.text) >= base + 2 || (ITEM.test(next.text) && !isRule(next.text) && /\d/.test(next.text.match(ITEM)[2]) === ordered && indentOf(next.text) >= base));
        if (!more) break;
        items[items.length - 1].children.push({ text: '', line });
        i += 1;
        continue;
      }
      const indent = indentOf(text);
      const item = text.match(ITEM);
      if (indent >= base + 2 && items.length) {
        items[items.length - 1].children.push({ text: text.replace(/\t/g, '    ').slice(Math.min(indent, base + (ordered ? 3 : 2))), line });
      } else if (item && !isRule(text) && indent >= base && /\d/.test(item[2]) === ordered) {
        items.push({ text: item[3], line, children: [] });
      } else break;
      i += 1;
    }
    const html = items.map((item) => {
      const children = renderBlocks(item.children, context);
      const task = item.text.match(/^\[([ xX])\]\s+(.*)$/);
      if (!task) return `<li>${renderInline(item.text)}${children}</li>`;
      const done = task[1] !== ' ';
      context.tasks.push({ line: item.line, done });
      return `<li class="task"><label><input type="checkbox" data-line="${item.line}"${done ? ' checked' : ''}><span>${renderInline(task[2])}</span></label>${children}</li>`;
    }).join('');
    const number = ordered ? parseInt(first[2], 10) : 1;
    out.push(ordered ? `<ol${number !== 1 ? ` start="${number}"` : ''}>${html}</ol>` : `<ul>${html}</ul>`);
    return i;
  }

  function parse(markdown) {
    const context = { headings: [], tasks: [], depth: 0 };
    const rows = String(markdown).replace(/\r\n?/g, '\n').split('\n').map((text, line) => ({ text, line }));
    return { html: renderBlocks(rows, context), headings: context.headings, tasks: context.tasks };
  }

  // Lines outside code blocks.
  function proseLines(markdown) {
    let open = null;
    return String(markdown).replace(/\r\n?/g, '\n').split('\n').filter((line) => {
      const fence = line.match(FENCE);
      if (open) {
        if (fence && fence[1][0] === open[0] && fence[1].length >= open.length && !fence[2]) open = null;
        return false;
      }
      if (fence) { open = fence[1]; return false; }
      return true;
    });
  }

  // The words a reader sees: no code blocks, web addresses or Markdown signs.
  function plainText(markdown) {
    return proseLines(markdown).filter((line) => !isRule(line) && !(line.includes('|') && isDivider(line))).map((line) => line
      .replace(/^[\s>]*(?:#{1,6}\s+|[-*+]\s+|\d{1,9}[.)]\s+)?(?:\[[ xX]\]\s+)?/, '')
      .replace(/\[\[(?:[^[\]|]+\|)?([^[\]]+)\]\]/g, '$1')
      .replace(/!?\[([^[\]]*)\]\([^()\s]*\)/g, '$1')
      .replace(/\|/g, ' | ').replace(/[*`~]|==/g, ' ')).join('\n');
  }

  const wordsIn = (text) => (text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []);

  function measure(markdown) {
    const text = plainText(markdown);
    const words = wordsIn(text).length;
    return { words, characters: text.replace(/\s+/g, ' ').trim().length, minutes: words ? Math.max(1, Math.round(words / 200)) : 0 };
  }

  // Plain rules, not a grammar checker: long sentences, doubled words and unfinished notes.
  function review(markdown) {
    const notes = [];
    const text = plainText(markdown);
    for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
      const count = wordsIn(sentence).length;
      if (count > 30) notes.push({ kind: `Long sentence, ${count} words`, find: sentence.trim().slice(0, 60) });
    }
    for (const match of text.matchAll(/(?<![\p{L}\p{N}])(\p{L}+)\s+\1(?![\p{L}\p{N}])/giu)) {
      if (!/^(that|had)$/i.test(match[1])) notes.push({ kind: 'Same word twice', find: match[0] });
    }
    for (const match of text.matchAll(/\b(TODO|TBC|TBD|FIXME)\b[^\n]{0,40}/g)) notes.push({ kind: 'Still to finish', find: match[0] });
    return notes.slice(0, 20);
  }

  function linksIn(markdown) {
    const text = proseLines(markdown).join('\n').replace(/`[^`\n]*`/g, '');
    return [...new Set([...text.matchAll(/\[\[([^[\]|]+)(?:\|[^[\]]+)?\]\]/g)].map((match) => match[1].trim()))];
  }

  function titleOf(markdown) {
    const line = String(markdown).split('\n').find((text) => text.trim()) || '';
    const heading = line.match(HEADING);
    return plainText(heading ? headingText(heading) : line).replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';
  }

  function toggleTask(markdown, line) {
    const lines = String(markdown).split('\n');
    if (lines[line] === undefined) return markdown;
    lines[line] = lines[line].replace(/^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/, (match, before, mark) => `${before}[${mark === ' ' ? 'x' : ' '}]`);
    return lines.join('\n');
  }

  const api = { escapeHtml, renderInline, parse, measure, review, linksIn, titleOf, toggleTask, plainText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DraftMarkdown = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
