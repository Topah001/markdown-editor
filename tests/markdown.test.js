// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const md = require('../markdown.js');
const html = (text) => md.parse(text).html;

test('raw HTML is shown as text', () => {
  for (const bad of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '> <b onclick=x>', '- <i>', '| <u> | b |\n| - | - |', '# <svg onload=x>', '```"><img src=x>\n<b>\n```']) {
    assert.doesNotMatch(html(bad), /<(script|img|b|i|u|svg)[\s>]/, bad);
  }
});
test('unsafe links are dropped', () => {
  for (const bad of ['[x](javascript:alert(1))', '[x](data:text/html,1)', '[x](//evil.example)', '![x](javascript:1)', '[x](vbscript:1)']) assert.doesNotMatch(html(bad), /href=|src=/, bad);
});
test('nothing can break out of an attribute', () => {
  const bad = ['[x](https://a![i](https://onmouseover=alert(1)))', '![a](https://b"onerror=x)', '[[a" onclick="x]]', '[x](https://a`"onclick=x`)', '![`"onerror=x`](https://a)', '[x](https://a\\"onclick=x)', 'https://a"onclick=x', '[a](https://b[[c]])', '\u00000\u0000 `a`'];
  for (const text of bad) {
    const tags = html(text).match(/<[^>]*>/g) || [];
    for (const tag of tags) assert.match(tag, /^<\/?[a-z0-9]+( [a-z-]+="[^"<>]*")*>$/, `${text} -> ${tag}`);
  }
});
test('inline styles', () => {
  assert.equal(html('**a** *b* _c_ ~~d~~ ==e== `*f*`'), '<p><strong>a</strong> <em>b</em> <em>c</em> <del>d</del> <mark>e</mark> <code>*f*</code></p>');
  assert.equal(html('**bold with *both* inside**'), '<p><strong>bold with <em>both</em> inside</strong></p>');
  assert.equal(html('snake_case_name 2 * 3 * 4 \\*no\\*'), '<p>snake_case_name 2 * 3 * 4 *no*</p>');
  assert.match(html('see https://a.example/b.'), /href="https:\/\/a\.example\/b"/);
  assert.match(html('[**x**](https://a.example)'), /<a [^>]+><strong>x<\/strong><\/a>/);
});
test('lists nest, number and hold tasks', () => {
  assert.equal(html('- a\n  - b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
  assert.equal(html('3. a\n4. b'), '<ol start="3"><li>a</li><li>b</li></ol>');
  const text = 'x\n\n- [ ] one\n- [x] two\n  - [ ] three';
  assert.deepEqual(md.parse(text).tasks.map((t) => t.line).sort(), [2, 3, 4]);
  assert.equal(md.toggleTask(text, 4).split('\n')[4], '  - [x] three');
  assert.equal(md.toggleTask(text, 3).split('\n')[3], '- [ ] two');
  assert.equal(html('- a\ntext'), '<ul><li>a</li></ul>\n<p>text</p>');
  assert.equal(html('- a\n\n---'), '<ul><li>a</li></ul>\n<hr>');
});
test('tables, quotes and code', () => {
  assert.match(html('| a | b |\n| :- | -: |\n| 1 | x\\|y |'), /<th>a<\/th><th class="right">b<\/th>.*<td>1<\/td><td class="right">x\|y<\/td>/);
  assert.equal(html('> a\n> b'), '<blockquote><p>a<br>b</p></blockquote>');
  assert.equal(html('```js\n# x\n```'), '<pre data-language="js"><code># x</code></pre>');
  assert.equal(html('```\nopen'), '<pre><code>open</code></pre>');
  assert.equal(html('a | b'), '<p>a | b</p>');
});
test('links between drafts', () => {
  assert.match(html('[[Week plan|my plan]]'), /data-draft="Week plan">my plan<\/a>/);
  assert.deepEqual(md.linksIn('[[A]] [[B|b]] [[A]] `[[C]]`\n```\n[[D]]\n```'), ['A', 'B']);
});
test('titles, counts and writing notes', () => {
  assert.equal(md.titleOf('\n# My **big** idea\ntext'), 'My big idea');
  assert.equal(md.titleOf('  '), 'Untitled');
  assert.equal(md.measure("# One two\n\n- [ ] it's three\n\n```\nnot counted\n```").words, 4);
  assert.equal(md.measure('').minutes, 0);
  const kinds = md.review(`${'word '.repeat(5)}the the end. TODO add source\n${Array.from({ length: 31 }, (_, i) => `w${i}`).join(' ')}.`).map((n) => n.kind);
  assert.ok(kinds.includes('Same word twice') && kinds.includes('Still to finish') && kinds.includes('Long sentence, 31 words'));
});
test('writing notes ignore table cells', () => {
  assert.deepEqual(md.review('| Sign | Gives |\n| --- | --- |\n| `**bold**` | **bold** |'), []);
});
test('large and awkward text finishes quickly', () => {
  const start = Date.now();
  for (const text of ['*'.repeat(20000), '['.repeat(20000), '`'.repeat(20000), '- '.repeat(10000), '> '.repeat(20000), 'a **b '.repeat(5000), 'word '.repeat(60000), '_a '.repeat(8000), '```\n'.repeat(3001)]) { md.parse(text); md.measure(text); md.review(text); }
  assert.ok(Date.now() - start < 4000, `${Date.now() - start} ms`);
});
