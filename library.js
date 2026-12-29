// Keeps the drafts. No page code here, so it can be tested on its own.
(function (root) {
  const KEY = 'draftspace.library.v2';
  const OLD_KEY = 'draftspace.markdown.v1';
  const MAX_VERSIONS = 20;
  const VERSION_GAP = 10 * 60 * 1000;
  const fence = '```';

  const GUIDE = [
    '# Start here', '',
    'This is a draft like any other. Change it, or press **New draft** and pick a template.', '',
    '## Try these', '',
    '- [x] Open Draftspace', '- [ ] Tick this box in the preview', '- [ ] Write a line of your own', '',
    '## Connect your ideas', '',
    'Put a title in double brackets to link to another draft: [[Week plan]]. If it does not exist yet, the link creates it. Open **Details** to see which drafts point back to this one.', '',
    '## Put facts in a table', '',
    '| Sign | Gives you |', '| --- | --- |', '| `**bold**` | **bold** |', '| `==marked==` | ==marked== |', '| `~~old~~` | ~~old~~ |', '',
    '> A first version only has to exist. You can make it good later.', '',
    `${fence}js`, "const idea = 'code stays exactly as typed';", fence,
  ].join('\n');

  const TEMPLATES = [
    { id: 'blank', name: 'Blank page', hint: 'Start with nothing', text: '# ' },
    { id: 'essay', name: 'Essay', hint: 'Question, argument, evidence', goal: 1500, text: '# Essay title\n\n**Question:** \n\n**My answer in one sentence:** \n\n## Introduction\n\n\n\n## First point\n\n- Claim: \n- Evidence: \n- Why it matters: \n\n## Second point\n\n- Claim: \n- Evidence: \n- Why it matters: \n\n## The other side\n\n\n\n## Conclusion\n\n\n\n## Sources\n\n1. ' },
    { id: 'lab', name: 'Lab report', hint: 'Aim, method, results', goal: 1000, text: '# Lab report title\n\n## Aim\n\n\n\n## Method\n\n1. \n\n## Results\n\n| Trial | Measured | Notes |\n| --- | --- | --- |\n| 1 |  |  |\n| 2 |  |  |\n\n## What the results show\n\n\n\n## What could have gone wrong\n\n- ' },
    { id: 'lecture', name: 'Lecture notes', hint: 'Notes, questions, summary', text: '# Lecture topic\n\n**Course:** \n\n## Notes\n\n- \n\n## Questions to follow up\n\n- [ ] \n\n## Summary in my own words\n\n' },
    { id: 'week', name: 'Week plan', hint: 'What matters, day by day', text: '# Week plan\n\n## Three things that matter\n\n- [ ] \n- [ ] \n- [ ] \n\n| Day | Main task | Done by |\n| --- | --- | --- |\n| Monday |  |  |\n| Tuesday |  |  |\n| Wednesday |  |  |\n| Thursday |  |  |\n| Friday |  |  |\n\n## For next week\n\n- ' },
    { id: 'meeting', name: 'Group meeting', hint: 'Decisions and who does what', text: '# Meeting notes\n\n**Present:** \n\n## Decisions\n\n- \n\n## Who does what\n\n| Person | Task | By when |\n| --- | --- | --- |\n|  |  |  |\n\n## Next meeting\n\n' },
  ];

  const newId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const number = (value, fallback) => (Number.isFinite(value) ? value : fallback);

  function makeDraft(text, now = Date.now(), goal = 0) {
    return { id: newId(), text, created: now, updated: now, goal, versions: [] };
  }

  // Accepts only well-formed drafts, so a damaged or edited file cannot break the page.
  function clean(value) {
    const seen = new Set();
    const drafts = (Array.isArray(value && value.drafts) ? value.drafts : []).filter((draft) => draft && typeof draft.text === 'string').map((draft) => {
      let id = typeof draft.id === 'string' && /^[\w-]{1,40}$/.test(draft.id) ? draft.id : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      const updated = number(draft.updated, Date.now());
      return {
        id, text: draft.text, updated, created: number(draft.created, updated),
        goal: Math.min(100000, Math.max(0, Math.round(number(draft.goal, 0)))),
        versions: (Array.isArray(draft.versions) ? draft.versions : []).filter((v) => v && typeof v.text === 'string' && Number.isFinite(v.at)).slice(-MAX_VERSIONS).map((v) => ({ at: v.at, text: v.text })),
      };
    });
    return { drafts, last: typeof (value && value.last) === 'string' ? value.last : null };
  }

  function load(storage) {
    let library = { drafts: [], last: null };
    let damaged = false;
    const saved = storage.getItem(KEY);
    if (saved !== null) {
      try { library = clean(JSON.parse(saved)); } catch { damaged = true; }
      // Keep unreadable data under another name instead of writing over it.
      if (damaged) try { storage.setItem(`${KEY}.damaged`, saved); } catch { /* Nothing more can be done. */ }
    }
    if (saved === null || damaged) {
      const old = storage.getItem(OLD_KEY);
      if (old && old.trim()) library.drafts.push(makeDraft(old));
      library.drafts.push(makeDraft(GUIDE, Date.now() - 1));
    }
    if (!library.drafts.length) library.drafts.push(makeDraft('# '));
    return library;
  }

  function save(storage, library) {
    storage.setItem(KEY, JSON.stringify(library));
  }

  // Keeps the text as it was before a new round of editing starts.
  function edit(draft, text, now = Date.now()) {
    if (text === draft.text) return;
    const latest = draft.versions[draft.versions.length - 1];
    if (draft.text.trim() && now - Math.max(latest ? latest.at : 0, 0) > VERSION_GAP) keepVersion(draft, now);
    draft.text = text;
    draft.updated = now;
  }

  function keepVersion(draft, now = Date.now()) {
    const latest = draft.versions[draft.versions.length - 1];
    if (latest && latest.text === draft.text) return false;
    draft.versions = [...draft.versions, { at: now, text: draft.text }].slice(-MAX_VERSIONS);
    return true;
  }

  function restore(draft, version, now = Date.now()) {
    keepVersion(draft, now);
    draft.text = version.text;
    draft.updated = now;
  }

  // Adds drafts from a backup. A draft that is already here is kept, and only a different text is added beside it.
  function merge(library, incoming) {
    const added = [];
    for (const draft of clean(incoming).drafts) {
      const same = library.drafts.find((one) => one.id === draft.id);
      if (same && same.text === draft.text) continue;
      if (same) draft.id = newId();
      library.drafts.push(draft);
      added.push(draft);
    }
    return added;
  }

  const api = { KEY, OLD_KEY, MAX_VERSIONS, VERSION_GAP, GUIDE, TEMPLATES, makeDraft, clean, load, save, edit, keepVersion, restore, merge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DraftLibrary = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
