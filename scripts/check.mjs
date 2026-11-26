#!/usr/bin/env node
// scripts/check.mjs: checks the sponsored-video pipeline and builds dashboard.html.
// Node 18+, no dependencies. Read-only except for writing dashboard.html.
// Usage: node scripts/check.mjs        (exit code 1 if any errors were found)

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WS = join(ROOT, 'workspace');
const PIPELINE = join(WS, 'pipeline.csv');
const VIDEOS = join(WS, 'videos');
const CLIENTS = join(WS, 'clients');
const INBOX = join(WS, 'inbox');
const OUT = join(ROOT, 'dashboard.html');

const STAGES = ['lead', 'negotiating', 'contracted', 'scripting', 'script-review', 'filming', 'editing', 'brand-review', 'ready', 'published'];
const SIDE = ['on-hold', 'cancelled'];
const COLUMNS = ['video_id', 'brand', 'product', 'working_title', 'status', 'fee', 'deliverables', 'script_due', 'brand_review_due', 'target_publish_date', 'disclosure_in_hook', 'published_date', 'video_url', 'notes'];
const at = (s) => STAGES.indexOf(s);
const DISCLOSURE = /\b(sponsored by|paid partnership with|in partnership with)\b/i;
const VERIFY = /\[VERIFY:\s*([^\]]*)\]/g;
const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time

const issues = [];   // { level: 'error'|'warn', where, msg }
const issue = (level, where, msg) => issues.push({ level, where, msg });
const rel = (p) => relative(ROOT, p).replaceAll('\\', '/');
const read = (p) => readFileSync(p, 'utf8').replace(/^﻿/, '');
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const listDirs = (p) => (isDir(p) ? readdirSync(p).filter((n) => isDir(join(p, n))) : []);
const listFiles = (p) => (isDir(p) ? readdirSync(p).filter((n) => !n.startsWith('.') && !isDir(join(p, n))) : []);
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- CSV ----------
function parseCSV(text) {
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

// ---------- Markdown helpers ----------
function section(md, headingRe) {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && headingRe.test(l));
  if (start < 0) return null;
  const level = lines[start].match(/^#+/)[0].length;
  const out = [];
  for (const l of lines.slice(start + 1)) {
    const m = l.match(/^(#+)\s/);
    if (m && m[1].length <= level) break;
    out.push(l);
  }
  return out.join('\n');
}

function verifyItems(text) {
  const stripped = text.replace(/`[^`\n]*`/g, ''); // ignore [VERIFY: ...] shown inside inline code
  return [...stripped.matchAll(VERIFY)].map((m) => m[1].trim() || '(no detail)');
}

// ---------- Pipeline ----------
let rows = [];
if (!existsSync(PIPELINE)) {
  issue('error', 'workspace/pipeline.csv', 'File not found.');
} else {
  const [header = [], ...body] = parseCSV(read(PIPELINE));
  const cols = header.map((h) => h.trim());
  for (const c of COLUMNS) if (!cols.includes(c)) issue('error', 'workspace/pipeline.csv', `Missing column "${c}".`);
  rows = body.map((r, i) => {
    const o = Object.fromEntries(cols.map((c, j) => [c, (r[j] ?? '').trim()]));
    o._line = i + 2;
    return o;
  });
}

const seen = new Set();
for (const r of rows) {
  const where = `pipeline.csv line ${r._line}`;
  if (!r.video_id) { issue('error', where, 'Row has no video_id.'); continue; }
  if (seen.has(r.video_id)) issue('error', where, `Duplicate video_id "${r.video_id}".`);
  seen.add(r.video_id);
  if (!/^\d{4}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/.test(r.video_id)) issue('warn', where, `video_id "${r.video_id}" doesn't follow YYYY-MM-brand-slug-topic.`);
  if (![...STAGES, ...SIDE].includes(r.status)) issue('error', where, `Unknown status "${r.status}".`);
  for (const k of ['script_due', 'brand_review_due', 'target_publish_date', 'published_date'])
    if (r[k] && !/^\d{4}-\d{2}-\d{2}$/.test(r[k])) issue('warn', where, `${k} "${r[k]}" isn't YYYY-MM-DD.`);
  if (r.status === 'published' && (!r.published_date || !r.video_url))
    issue('warn', r.video_id, 'Status is published but published_date or video_url is empty (only the owner fills these in).');
  if (r.status !== 'published' && (r.published_date || r.video_url))
    issue('error', r.video_id, `published_date/video_url is filled in but status is "${r.status}". Only the owner marks a video published.`);
}

// ---------- Open questions ([VERIFY: ...]) ----------
const questions = []; // { owner, kind, stage, text, files[] }
function addQuestions(owner, kind, stage, file, text) {
  for (const t of verifyItems(text)) {
    const q = questions.find((x) => x.owner === owner && x.text === t);
    if (q) { if (!q.files.includes(file)) q.files.push(file); }
    else questions.push({ owner, kind, stage, text: t, files: [file] });
  }
}

for (const r of rows) {
  for (const c of COLUMNS) if (r[c]) addQuestions(r.video_id, 'video', r.status, `pipeline.csv (${c})`, r[c]);
}

// ---------- Videos ----------
const videoInfo = {}; // video_id -> { disclosureOk, hasScript }
const folders = listDirs(VIDEOS);
for (const f of folders) if (!rows.some((r) => r.video_id === f)) issue('warn', `videos/${f}`, 'Folder has no matching row in pipeline.csv.');

for (const r of rows) {
  const dir = join(VIDEOS, r.video_id);
  const s = at(r.status);
  const info = (videoInfo[r.video_id] = { disclosureOk: null, hasScript: false });
  if (!isDir(dir)) {
    if (s >= at('scripting')) issue('warn', r.video_id, `Status is ${r.status} but workspace/videos/${r.video_id}/ doesn't exist.`);
    continue;
  }
  for (const f of listFiles(dir).filter((n) => ['.md', '.txt'].includes(extname(n)))) {
    addQuestions(r.video_id, 'video', r.status, rel(join(dir, f)), read(join(dir, f)));
  }

  const scriptPath = join(dir, 'script.md');
  if (existsSync(scriptPath)) {
    info.hasScript = true;
    const hook = section(read(scriptPath), /hook/i);
    if (hook === null) {
      info.disclosureOk = false;
      issue('error', r.video_id, 'script.md has no "Hook" section, so the disclosure can\'t be checked.');
    } else if (!DISCLOSURE.test(hook)) {
      info.disclosureOk = false;
      issue('error', r.video_id, 'MISSING DISCLOSURE: the hook in script.md doesn\'t say the video is sponsored.');
    } else {
      info.disclosureOk = true;
      if (r.brand && !hook.toLowerCase().includes(r.brand.toLowerCase()))
        issue('warn', r.video_id, `The hook discloses a sponsorship but doesn't name the brand "${r.brand}".`);
    }
  } else if (s >= at('scripting')) {
    issue('warn', r.video_id, `Status is ${r.status} but there's no script.md yet.`);
  }

  const col = r.disclosure_in_hook.toLowerCase();
  if (info.disclosureOk === false && col === 'yes')
    issue('error', r.video_id, 'pipeline.csv says disclosure_in_hook = yes, but script.md doesn\'t back that up.');
  if (info.disclosureOk === true && col !== 'yes')
    issue('warn', r.video_id, 'script.md discloses in the hook. Set disclosure_in_hook = yes in pipeline.csv.');
  if (s >= at('script-review') && col !== 'yes')
    issue('error', r.video_id, `Status is ${r.status} but disclosure_in_hook isn't "yes".`);

  const descPath = join(dir, 'description.md');
  if (existsSync(descPath)) {
    const body = section(read(descPath), /^#+\s*description\s*$/i) ?? read(descPath);
    const firstLines = body.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, 3).join(' ');
    if (!DISCLOSURE.test(firstLines)) issue('error', r.video_id, 'MISSING DISCLOSURE: the first lines of description.md don\'t say the video is sponsored.');
  } else if (s >= at('brand-review')) {
    issue('warn', r.video_id, `Status is ${r.status} but there's no description.md.`);
  }

  const checkPath = join(dir, 'checklist.md');
  if (s >= at('ready') && existsSync(checkPath)) {
    const open = read(checkPath).split(/\r?\n/).filter((l) => /^\s*- \[ \]/.test(l) && !/\(me\)/.test(l));
    if (open.length) issue('warn', r.video_id, `${open.length} non-owner item(s) in checklist.md still unticked.`);
  }
}

// ---------- Clients ----------
for (const slug of listDirs(CLIENTS)) {
  const dir = join(CLIENTS, slug);
  const brandRows = rows.filter((r) => slugify(r.brand) === slug);
  const active = brandRows.filter((r) => r.status !== 'published' && r.status !== 'cancelled');
  if (brandRows.length && !active.length) continue; // all done: old briefs don't need answers
  const stage = active.map((r) => r.status).sort((a, b) => at(b) - at(a))[0] ?? 'lead';
  for (const f of listFiles(dir).filter((n) => extname(n) === '.md'))
    addQuestions(slug, 'client', stage, rel(join(dir, f)), read(join(dir, f)));
  if (!existsSync(join(dir, 'brief.md'))) issue('warn', `clients/${slug}`, 'No brief.md.');
}
for (const r of rows) {
  if (r.brand && !isDir(join(CLIENTS, slugify(r.brand)))) issue('warn', r.video_id, `No client folder workspace/clients/${slugify(r.brand)}/.`);
}

// Open questions at a late stage are errors; earlier they're just open.
for (const q of questions) {
  if (at(q.stage) >= at('brand-review'))
    issue('error', q.owner, `Open [VERIFY] at stage ${q.stage}: "${q.text}" (${q.files.join(', ')})`);
}

// ---------- Inbox ----------
const FLAGS = [
  [/\b(at the end|end of the video|no need to (mention|disclose)|without (a )?disclosure|don'?t (mention|say).{0,30}sponsor)/i, 'Asks to move or drop the disclosure'],
  [/\b(sign up|purchase|buy|pay (for|a|the)|per month|\/\s*month|subscription fee|deposit)\b/i, 'Asks for a purchase or payment'],
  [/(#1\b|number one|the best\b|fastest|guaranteed|\bmost popular\b)/i, 'Suggests a claim that needs a source'],
  [/\b(upload|post it|send us your (login|password)|share your (login|password))\b/i, 'Asks for an upload or credentials'],
];
const inbox = listFiles(INBOX).filter((n) => n.toLowerCase() !== 'readme.md').map((name) => {
  const p = join(INBOX, name);
  const textual = ['.md', '.txt', '.eml', '.html', ''].includes(extname(name).toLowerCase());
  const text = textual ? read(p) : '';
  const header = (k) => (text.match(new RegExp(`^${k}:\\s*(.+)$`, 'im')) || [])[1]?.trim() || '';
  const body = text.split(/\r?\n\r?\n/).slice(1).join('\n\n') || text;
  const brand = rows.find((r) => r.brand && text.toLowerCase().includes(r.brand.toLowerCase()))?.brand || '';
  return {
    name, path: rel(p),
    from: header('From'), subject: header('Subject') || name, date: header('Date'),
    snippet: body.replace(/\s+/g, ' ').trim().slice(0, 220),
    flags: textual ? FLAGS.filter(([re]) => re.test(text)).map(([, l]) => l) : ['Not a text file: open it yourself'],
    knownBrand: brand,
  };
});

// ---------- Dates ----------
function nextDue(r) {
  const s = at(r.status);
  if (r.status === 'published' || SIDE.includes(r.status)) return null;
  if (s <= at('scripting')) return ['Script', r.script_due];
  if (s < at('brand-review')) return ['Brand review', r.brand_review_due];
  return ['Publish', r.target_publish_date];
}
const daysUntil = (d) => Math.round((new Date(d + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
for (const r of rows) {
  const due = nextDue(r);
  if (due && /^\d{4}-\d{2}-\d{2}$/.test(due[1]) && daysUntil(due[1]) < 0)
    issue('warn', r.video_id, `${due[0]} was due ${due[1]} (overdue).`);
}

// ---------- Console report ----------
const errors = issues.filter((i) => i.level === 'error');
const warns = issues.filter((i) => i.level === 'warn');
console.log(`Pipeline check, ${today}`);
console.log(`  ${rows.length} video(s), ${questions.length} open question(s), ${inbox.length} inbox item(s)`);
for (const i of [...errors, ...warns]) console.log(`  ${i.level === 'error' ? 'ERROR' : 'warn '}  [${i.where}] ${i.msg}`);
if (!issues.length) console.log('  No problems found.');

// ---------- Dashboard ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shown = [...STAGES, ...SIDE.filter((s) => rows.some((r) => r.status === s))];
const unknown = rows.filter((r) => ![...STAGES, ...SIDE].includes(r.status));

function card(r) {
  const qn = questions.filter((q) => q.owner === r.video_id || q.owner === slugify(r.brand)).length;
  const errs = errors.filter((i) => i.where === r.video_id).length;
  const info = videoInfo[r.video_id] || {};
  const due = nextDue(r);
  let dueHtml = '';
  if (due && due[1]) {
    const n = /^\d{4}-\d{2}-\d{2}$/.test(due[1]) ? daysUntil(due[1]) : null;
    const cls = n === null ? '' : n < 0 ? 'bad' : n <= 7 ? 'soon' : '';
    const when = n === null ? '' : n < 0 ? ` · ${-n}d overdue` : n === 0 ? ' · today' : ` · in ${n}d`;
    dueHtml = `<div class="due ${cls}">${esc(due[0])} ${esc(due[1])}${when}</div>`;
  } else if (r.status === 'published' && r.published_date) {
    dueHtml = `<div class="due">Published ${esc(r.published_date)}</div>`;
  }
  const disc = info.disclosureOk === true ? '<span class="pill ok">Disclosure ✓</span>'
    : info.disclosureOk === false ? '<span class="pill bad">Disclosure missing</span>'
    : '<span class="pill muted">No script yet</span>';
  const link = r.video_url ? `<a href="${esc(r.video_url)}">${esc(r.video_url)}</a>` : '';
  return `<article class="card${errs ? ' has-err' : ''}">
    <div class="brand">${esc(r.brand)}${r.fee && !r.fee.includes('[VERIFY') ? ` · ${esc(r.fee)}` : ''}</div>
    <h3>${esc(r.working_title || r.video_id)}</h3>
    <code>${esc(r.video_id)}</code>
    ${dueHtml}
    <div class="pills">${disc}${qn ? `<span class="pill warn">${qn} open</span>` : ''}${errs ? `<span class="pill bad">${errs} error${errs > 1 ? 's' : ''}</span>` : ''}</div>
    ${link ? `<div class="url">${link}</div>` : ''}
  </article>`;
}

const board = shown.map((s) => {
  const items = rows.filter((r) => r.status === s);
  return `<section class="col${items.length ? '' : ' empty'}"><header><span>${esc(s)}</span><b>${items.length}</b></header>${items.map(card).join('')}</section>`;
}).join('') + (unknown.length ? `<section class="col"><header><span>unknown status</span><b>${unknown.length}</b></header>${unknown.map(card).join('')}</section>` : '');

const issueRows = [...errors, ...warns].map((i) => `<li class="${i.level}"><span class="lvl">${i.level === 'error' ? 'Error' : 'Warning'}</span><span class="where">${esc(i.where)}</span><span>${esc(i.msg)}</span></li>`).join('');

const qRows = questions
  .slice().sort((a, b) => at(b.stage) - at(a.stage) || a.owner.localeCompare(b.owner))
  .map((q) => `<tr><td><code>${esc(q.owner)}</code><div class="sub">${esc(q.kind)} · ${esc(q.stage)}</div></td><td>${esc(q.text)}</td><td class="files">${q.files.map((f) => esc(f)).join('<br>')}</td></tr>`).join('');

const inboxCards = inbox.map((m) => `<article class="mail">
  <div class="meta">${esc(m.date)}${m.from ? ` · ${esc(m.from)}` : ''}</div>
  <h3>${esc(m.subject)}</h3>
  <p>${esc(m.snippet)}${m.snippet.length >= 220 ? '…' : ''}</p>
  <div class="pills">${m.knownBrand ? `<span class="pill muted">Matches ${esc(m.knownBrand)}</span>` : '<span class="pill muted">New sender</span>'}${m.flags.map((f) => `<span class="pill bad">${esc(f)}</span>`).join('')}</div>
  <code>${esc(m.path)}</code>
</article>`).join('');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sponsored video pipeline</title>
<style>
  :root { --bg:#f6f5f2; --panel:#fff; --ink:#1d1d1b; --mute:#6b6a66; --line:#e3e1dc;
    --ok:#1f7a4d; --okbg:#e3f3ea; --warn:#8a5a00; --warnbg:#fbf0d9; --bad:#b42318; --badbg:#fde8e6; }
  @media (prefers-color-scheme: dark) { :root { --bg:#161615; --panel:#201f1d; --ink:#ecebe7; --mute:#9d9b95; --line:#34332f;
    --ok:#6fd3a0; --okbg:#173326; --warn:#f0c46a; --warnbg:#3a2e14; --bad:#ff8a7f; --badbg:#3d1c19; } }
  * { box-sizing:border-box; }
  body { margin:0; font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif; background:var(--bg); color:var(--ink); }
  main { max-width:1500px; margin:0 auto; padding:28px 24px 60px; }
  h1 { font-size:22px; margin:0; } h2 { font-size:15px; margin:36px 0 12px; text-transform:uppercase; letter-spacing:.06em; color:var(--mute); }
  .top { display:flex; justify-content:space-between; align-items:baseline; gap:16px; flex-wrap:wrap; }
  .gen { color:var(--mute); font-size:13px; }
  .stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin-top:20px; }
  .stat { background:var(--panel); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
  .stat b { display:block; font-size:26px; font-variant-numeric:tabular-nums; } .stat span { color:var(--mute); font-size:13px; }
  .stat.bad b { color:var(--bad); } .stat.warn b { color:var(--warn); }
  .board { display:flex; gap:10px; overflow-x:auto; padding-bottom:8px; }
  .col { flex:0 0 220px; background:color-mix(in srgb, var(--panel) 55%, transparent); border:1px solid var(--line); border-radius:10px; padding:8px; }
  .col.empty { flex-basis:120px; opacity:.6; }
  .col header { display:flex; justify-content:space-between; font-size:12px; font-weight:600; text-transform:uppercase; letter-spacing:.04em; color:var(--mute); padding:2px 4px 8px; }
  .card, .mail { background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:10px; margin-bottom:8px; }
  .card.has-err { border-color:var(--bad); }
  .card h3, .mail h3 { font-size:14px; margin:2px 0 6px; }
  .brand, .meta, .sub { font-size:12px; color:var(--mute); }
  code { font:12px ui-monospace,Consolas,monospace; color:var(--mute); word-break:break-all; }
  .due { font-size:12px; margin-top:6px; } .due.soon { color:var(--warn); font-weight:600; } .due.bad { color:var(--bad); font-weight:600; }
  .pills { display:flex; flex-wrap:wrap; gap:4px; margin-top:8px; }
  .pill { font-size:11px; padding:2px 7px; border-radius:999px; background:var(--line); color:var(--ink); }
  .pill.ok { background:var(--okbg); color:var(--ok); } .pill.warn { background:var(--warnbg); color:var(--warn); }
  .pill.bad { background:var(--badbg); color:var(--bad); } .pill.muted { color:var(--mute); }
  .url { font-size:12px; margin-top:6px; word-break:break-all; } a { color:inherit; }
  ul.issues { list-style:none; padding:0; margin:0; background:var(--panel); border:1px solid var(--line); border-radius:10px; }
  ul.issues li { display:grid; grid-template-columns:80px 260px 1fr; gap:12px; padding:9px 14px; border-top:1px solid var(--line); }
  ul.issues li:first-child { border-top:0; }
  .lvl { font-weight:600; font-size:12px; } li.error .lvl { color:var(--bad); } li.warn .lvl { color:var(--warn); }
  .where { font:12px ui-monospace,Consolas,monospace; color:var(--mute); word-break:break-all; }
  table { width:100%; border-collapse:collapse; background:var(--panel); border:1px solid var(--line); border-radius:10px; overflow:hidden; }
  th, td { text-align:left; padding:9px 14px; border-top:1px solid var(--line); vertical-align:top; }
  th { border-top:0; font-size:12px; color:var(--mute); font-weight:600; }
  td.files { font:12px ui-monospace,Consolas,monospace; color:var(--mute); }
  .inbox { display:grid; grid-template-columns:repeat(auto-fill,minmax(320px,1fr)); gap:12px; }
  .mail p { margin:0; color:var(--mute); font-size:13px; }
  .none { color:var(--mute); background:var(--panel); border:1px dashed var(--line); border-radius:10px; padding:14px; }
  @media (max-width:800px) { ul.issues li { grid-template-columns:1fr; gap:2px; } }
</style>
</head>
<body>
<main>
  <div class="top"><h1>Sponsored video pipeline</h1><span class="gen">Generated ${esc(today)} by <code>scripts/check.mjs</code>. Re-run it to refresh.</span></div>
  <div class="stats">
    <div class="stat"><b>${rows.filter((r) => r.status !== 'published' && r.status !== 'cancelled').length}</b><span>Active videos</span></div>
    <div class="stat${errors.length ? ' bad' : ''}"><b>${errors.length}</b><span>Errors</span></div>
    <div class="stat${warns.length ? ' warn' : ''}"><b>${warns.length}</b><span>Warnings</span></div>
    <div class="stat${questions.length ? ' warn' : ''}"><b>${questions.length}</b><span>Open [VERIFY] items</span></div>
    <div class="stat"><b>${inbox.length}</b><span>Inbox items</span></div>
  </div>

  <h2>Board by stage</h2>
  ${rows.length ? `<div class="board">${board}</div>` : '<div class="none">pipeline.csv has no rows yet.</div>'}

  <h2>Problems</h2>
  ${issues.length ? `<ul class="issues">${issueRows}</ul>` : '<div class="none">No problems found.</div>'}

  <h2>Open questions</h2>
  ${questions.length ? `<table><thead><tr><th>Video / client</th><th>Needs verifying</th><th>Found in</th></tr></thead><tbody>${qRows}</tbody></table>` : '<div class="none">No open [VERIFY] items.</div>'}

  <h2>Inbox</h2>
  ${inbox.length ? `<div class="inbox">${inboxCards}</div>` : '<div class="none">Inbox is empty.</div>'}
</main>
</body>
</html>
`;
writeFileSync(OUT, html);
console.log(`\nWrote ${rel(OUT)}`);
process.exitCode = errors.length ? 1 : 0;
