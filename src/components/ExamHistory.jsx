import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, SectionHeader } from './ui';
import { formatSource } from '../api';

const levels = ['subject', 'module', 'chapter', 'topic', 'subtopic', 'concept'];
const refLabel = (ref) => `${formatSource(ref)}${ref.line ? ` · line ${ref.line}` : ''}`;
const marks = (row) => row.marks == null ? '—' : row.marks;

export function Coverage({ node, editor }) {
  const [open, setOpen] = useState(false);
  if (!editor || !node.sources) return null;
  const { nodes, save, busy, index } = editor;
  const submit = (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    save(fields.merge ? { id: node.id, merge: fields.merge } : {
      id: node.id, name: fields.name, parent: fields.parent || null, kind: fields.kind,
    });
  };
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)} className="mx-3 mb-3 break-words text-[11px] leading-5 text-muted">
      <summary className="cursor-pointer font-medium">
        <span className="capitalize">{node.kind}</span> · <span className={node.material_status !== 'available' ? 'text-amber-700' : ''}>
          {node.material_status === 'missing' ? 'Missing study material' : `${node.passages.length} passages${node.material_status === 'limited' ? ' (limited)' : ''}`}
        </span> · {node.answered} answered in {node.attempts} assessments · {node.count} past questions · <span className="text-indigo-600">Sources & edit</span>
      </summary>
      {open && <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3">
        {node.sources.map((s, i) => <p key={i}>Syllabus: {refLabel(s)}</p>)}
        {node.passages.map((s) => <p key={s.chunk_id}>Study source: {refLabel(s)}</p>)}
        {!!node.prerequisites.length && <p>Requires: {node.prerequisites.map((id) => index[id]?.name).join(', ')}</p>}
        <form onSubmit={submit} className="grid gap-2 sm:grid-cols-2">
          <label>Name<input className="gf-input" name="name" defaultValue={node.name} maxLength={255} required /></label>
          <label>Level<select className="gf-input" name="kind" defaultValue={node.kind}>
            {levels.map((kind) => <option key={kind}>{kind}</option>)}
          </select></label>
          <label>Parent<select className="gf-input" name="parent" defaultValue={node.parent || ''}>
            <option value="">Top level</option>
            {nodes.filter((n) => n.id !== node.id).map((n) => <option key={n.id} value={n.id}>{n.name} · {n.kind}</option>)}
          </select></label>
          <label>Merge instead<select className="gf-input" name="merge">
            <option value="">Keep separate</option>
            {nodes.filter((n) => n.id !== node.id && n.kind === node.kind).map((n) =>
              <option key={n.id} value={n.id}>{index[n.parent]?.name} / {n.name}</option>)}
          </select></label>
          <button disabled={busy} className="gf-btn-secondary">Apply correction</button>
        </form>
      </div>}
    </details>
  );
}

function Question({ q, nodes, save, busy, index }) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(q.mappings.map((m) => m.id));
  return (
    <article className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs">
      <p className="text-muted">{[q.year ?? 'Year unknown', q.subject, q.exam_type, q.section && `Section ${q.section}`,
        q.number && `Q${q.number}`, q.part && `(${q.part})`, q.type, `${marks(q)} marks`].filter(Boolean).join(' · ')}</p>
      <p className="break-words font-medium text-ink">{q.stem} {q.text}</p>
      <p className="text-muted">{refLabel(q.source)}</p>
      {q.copies.map((s, i) => <p className="text-muted" key={i}>Duplicate: {refLabel(s)}</p>)}
      <div className="flex flex-wrap gap-1">
        {!q.mappings.length && <span className="gf-badge-medium">Unmapped</span>}
        {q.mappings.map((m) => <span className="gf-badge-indigo" key={m.id}>
          {index[m.id]?.name} · {q.manual ? 'manual' : `${Math.round(m.confidence * 100)}% match`}
        </span>)}
      </div>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold text-indigo-600">Correct mapping</summary>
        <div className="my-2 grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
          {open && nodes.filter((n) => n.mappable).map((n) => (
            <label key={n.id} className="flex items-center gap-2 py-1">
              <input type="checkbox" checked={chosen.includes(n.id)}
                onChange={(e) => setChosen(e.target.checked ? [...chosen, n.id] : chosen.filter((id) => id !== n.id))} />
              {index[n.parent]?.name} / {n.name}
            </label>
          ))}
        </div>
        <button className="gf-btn-secondary" disabled={busy} onClick={() => save({ id: q.id, topics: chosen })}>
          {chosen.length ? 'Save mapping' : 'Mark unmapped'}
        </button>
      </details>
    </article>
  );
}

export default function ExamHistory({ data, save, busy }) {
  const [query, setQuery] = useState('');
  const [unmapped, setUnmapped] = useState(false);
  const [limit, setLimit] = useState(20);
  const { hierarchy: nodes = [], questions = [], repeats = [], sections = {} } = data;
  const items = Object.fromEntries(questions.map((q) => [q.id, q]));
  const index = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const filtered = questions.filter((q) => (!unmapped || !q.mappings.length)
    && [q.year, q.subject, q.stem, q.text, q.source.filename, ...q.mappings.map((m) => index[m.id]?.name)]
      .join(' ').toLowerCase().includes(query.toLowerCase()));
  const unseen = nodes.filter((n) => n.mappable && !n.count);
  const ranked = nodes.filter((n) => n.kind === 'module' || n.mappable)
    .sort((a, b) => (b.marks ?? 0) - (a.marks ?? 0) || b.count - a.count);
  return (
    <div className="my-5 space-y-4">
      <Card className="p-5">
        <SectionHeader title="Examination history" description="Uploaded papers only. Historical appearances are not predictions." />
        <p className="my-3 text-xs text-muted">{questions.length} distinct questions · {questions.filter((q) => !q.mappings.length).length} unmapped · {repeats.filter((r) => r.across_years).length} cross-year repeat pairs</p>
        {!!data.unparsed_papers?.length && <p className="text-xs text-amber-700">{data.unparsed_papers.length} papers had no recognizable questions. Check OCR and numbering.</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead><tr>{['Module / topic', 'Questions', 'Marks', 'Numerical', 'Theory', 'Year: count'].map((h) => <th key={h} className="py-2 pr-3">{h}</th>)}</tr></thead>
            <tbody>{ranked.map((n) => (
              <tr key={n.id} className="border-t border-slate-100">
                <td className="py-2 pr-3">{n.name} <span className="text-muted">· {n.kind}</span></td>
                <td>{n.count}</td><td>{marks(n)}</td><td>{n.numerical}</td><td>{n.theoretical}</td>
                <td>{Object.entries(n.years).map(([y, c]) => `${y}: ${c}`).join(' · ') || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="my-3 text-[11px] text-muted">Known marks are split across mapped topics. Parent rows include descendants. A dash means no recorded value.</p>
        <div className="flex flex-wrap gap-2">{Object.entries(sections).map(([name, s]) =>
          <span className="gf-badge-neutral" key={name}>Section {name} · {s.count} questions · {marks(s)} marks</span>)}</div>
        {!!unseen.length && <p className="mt-3 text-xs text-amber-700">No mapped questions in these papers: {unseen.map((n) => `${n.name}${n.importance === 'High' ? ' (syllabus priority)' : ''}`).join(', ')}</p>}
        {!save && <Link className="gf-btn-secondary mt-3" to="/topic-map#papers">Review questions and mappings</Link>}
      </Card>
      {save && !!repeats.length && <Card className="p-5">
        <details><summary className="cursor-pointer text-sm font-semibold">Compare repeated questions ({repeats.length})</summary>
          {repeats.map(({ first, second, kind }) => (
            <div key={first + second} className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
              <strong>{kind}</strong>
              {[items[first], items[second]].map((q) => <p key={q.id} className="mt-1 break-words">{q.year ?? 'Unknown year'} · {refLabel(q.source)} — {q.stem} {q.text}</p>)}
            </div>
          ))}
        </details>
      </Card>}
      {save && <Card className="space-y-3 p-5">
        <SectionHeader title="Past questions" description="Search by question, year, source or mapped topic." />
        <input className="gf-input" placeholder="Search past questions" aria-label="Search past questions" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={unmapped} onChange={(e) => setUnmapped(e.target.checked)} /> Unmapped only</label>
        {filtered.slice(0, limit).map((q) => <Question key={`${q.id}:${data.revision}`} q={q} nodes={nodes} index={index} busy={busy} save={save} />)}
        {!filtered.length && <p className="text-xs text-muted">No matching questions.</p>}
        {filtered.length > limit && <button className="gf-btn-secondary" onClick={() => setLimit(limit + 20)}>Show more</button>}
      </Card>}
    </div>
  );
}
