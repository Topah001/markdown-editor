# Draftspace

A writing space that runs in the browser. Drafts, versions and settings stay on the device: there is no server and no account.

## What it does

- **Many drafts**, with search and templates for essays, lab reports, lecture notes, week plans and group meetings.
- **Linked drafts.** `[[Week plan]]` opens that draft, or starts it if it does not exist. Details shows which drafts point back.
- **Write, both, or read.** Headings, nested lists, checklists you can tick in the preview, tables, highlights, quotes, code, links and images.
- **Outline**, checklist progress, word count, reading time and a word goal.
- **Writing notes** for long sentences, repeated words and unfinished notes. These are plain rules. They do not check grammar or facts.
- **Earlier versions**, up to 20 for each draft, and undo after deleting.
- **Take it with you:** copy formatted text, save as Markdown or a web page, print or save as PDF, and back up every draft to one file.
- Focus mode, light and dark, phone layout and keyboard use (Ctrl+B, Ctrl+I, Ctrl+K).

## Run

Open `index.html` in a modern browser, or visit https://topah001.github.io/markdown-editor/.

Drafts are kept in local storage under `draftspace.library.v2`. A draft from the first version (`draftspace.markdown.v1`) is brought in automatically and the old copy is left alone. Clearing browser data removes the drafts, so use **Back up all drafts** now and then.

An image in a draft is loaded from the address you give it, so that site can see the request.

## Safety

Raw HTML in a draft is shown as text and never run. Only `http`, `https`, `mailto` and relative links become links.

## Tests

With Node 22 or newer:

```
node --test
```

`tests/smoke-check.ps1` is a quick check for Windows without Node.
