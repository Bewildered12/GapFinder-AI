import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Filter,
  Layers3,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import { getTopicMap, rebuildTopicMap, correctMap } from '../api';
import ExamHistory, { Coverage } from '../components/ExamHistory';
import {
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  SectionHeader,
  StatusBadge,
  Toast,
  STATUS_META,
} from '../components/ui';

function statusOf(node) {
  if (node.status) return node.status;
  if (!node.children?.length) return 'unassessed';
  const values = node.children.map(statusOf).filter((s) => s !== 'unassessed');
  if (!values.length) return 'unassessed';
  if (values.includes('weak')) return 'weak';
  if (values.includes('medium')) return 'medium';
  return 'strong';
}

function masteryOf(node) {
  if (typeof node.mastery === 'number' && node.mastery > 0) return node.mastery;
  if (!node.children?.length) return 0;
  const scored = node.children.filter((child) => masteryOf(child) > 0);
  if (!scored.length) return 0;
  return Math.round(scored.reduce((sum, child) => sum + masteryOf(child), 0) / scored.length);
}

function TopicRow({ node, depth = 0, expanded, toggle, statusFilter, query, editor }) {
  const status = statusOf(node);
  const mastery = masteryOf(node);
  const meta = STATUS_META[status];
  const isOpen = !!query || statusFilter !== 'all' || (expanded[node.id] ?? depth < 2);
  const hasChildren = !!node.children?.length;
  const visible = (item) => ((statusFilter === 'all' || statusOf(item) === statusFilter)
    && item.name.toLowerCase().includes(query.toLowerCase())) || item.children?.some(visible);
  if (!visible(node)) return null;

  if (['topic', 'subtopic', 'concept'].includes(node.kind)) {
    return (
      <div className={`relative ${depth > 0 ? 'ml-4 border-l border-slate-200 pl-4 sm:ml-6' : ''}`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-2.5 py-2.5 transition hover:bg-slate-50/80">
          <button onClick={() => hasChildren && toggle(node.id, isOpen)} className="grid h-5 w-5 shrink-0 place-items-center text-slate-400" aria-label={isOpen ? 'Collapse' : 'Expand'}>
            {hasChildren ? (isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />) : <span className={`h-2 w-2 rounded-full ${meta.dot}`} />}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`font-semibold text-ink ${node.kind === 'subtopic' ? 'text-xs' : 'text-[13px]'}`}>{node.name}</span>
              <StatusBadge status={status} />
              {node.importance && <span className={`gf-badge ${node.importance === 'High' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'}`}>{node.importance} importance</span>}
            </div>
            {node.reason && <p className="mt-1 line-clamp-1 text-[11px] text-muted">{node.reason}</p>}
          </div>
          {node.examFrequency > 0 && (
            <div className="hidden items-center gap-1 text-[11px] font-semibold text-amber-600 sm:flex">
              <BarChart3 className="h-3.5 w-3.5" /> {node.examFrequency}×
            </div>
          )}
          <div className="flex w-[112px] shrink-0 items-center gap-2">
            <ProgressBar value={mastery} color={status} className="!h-1.5" />
            <span className="gf-mono w-8 text-right text-[11px] font-bold" style={{ color: meta.color }}>{status === 'unassessed' ? '—' : `${mastery}%`}</span>
          </div>
        </div>
        <Coverage node={node} editor={editor} />
        {isOpen && hasChildren && (
          <div className="animate-fade-in">
            {node.children.map((child) => (
              <TopicRow key={child.id} node={child} depth={depth + 1} expanded={expanded} toggle={toggle} statusFilter={statusFilter} query={query} editor={editor} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Chapter / subject wrapper
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <button
        onClick={() => toggle(node.id, isOpen)}
        className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition hover:bg-slate-50"
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
          {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-bold text-ink">{node.name}</span>
            {node.code && <span className="gf-badge-neutral">{node.code}</span>}
            {node.weightage && <span className="gf-badge-indigo">{node.weightage}% weightage</span>}
            {node.kind === 'chapter' && node.examFrequency > 0 && <span className="text-[10px] font-semibold text-amber-600">{node.examFrequency} exam appearances</span>}
          </div>
        </div>
        <div className="hidden w-[130px] items-center gap-2 sm:flex">
          <ProgressBar value={mastery} color={status} className="!h-1.5" />
          <span className="gf-mono text-[11px] font-bold" style={{ color: meta.color }}>{status === 'unassessed' ? '—' : `${mastery}%`}</span>
        </div>
        <StatusBadge status={status} />
      </button>
      <Coverage node={node} editor={editor} />
      {isOpen && hasChildren && (
        <div className="border-t border-slate-100 bg-slate-50/30 px-2 py-2 animate-fade-in">
          {node.children.map((child) => (
            <TopicRow key={child.id} node={child} depth={depth + 1} expanded={expanded} toggle={toggle} statusFilter={statusFilter} query={query} editor={editor} />
          ))}
        </div>
      )}
    </div>
  );
}

function collectTopics(nodes, out = []) {
  nodes.forEach((node) => {
    if (node.kind === 'topic' || node.kind === 'subtopic') out.push(node);
    if (node.children) collectTopics(node.children, out);
  });
  return out;
}

export default function TopicMapPage() {
  const [data, setData] = useState({});
  const tree = data.topics || [];
  const [papers, setPapers] = useState(window.location.hash === '#papers');
  const [loading, setLoading] = useState(true);
  const [building, setBuilding] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [toast, setToast] = useState(null);

  useEffect(() => {
    getTopicMap()
      .then((res) => setData(res.data))
      .catch(() => setToast({ tone: 'error', message: 'Could not load the topic map.' }))
      .finally(() => setLoading(false));
  }, []);

  const rebuild = async () => {
    setBuilding(true);
    try {
      const res = await rebuildTopicMap();
      setData(res.data);
      setToast({ tone: 'success', message: res.data.message || 'Topic map rebuilt.' });
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || 'Could not rebuild the topic map.' });
    } finally {
      setBuilding(false);
    }
  };

  const toggle = (id, open) => setExpanded((prev) => ({ ...prev, [id]: !open }));
  const save = async (change) => {
    setBuilding(true);
    try {
      const result = await correctMap({ ...change, revision: data.revision });
      setData(result.data);
      setToast({ tone: 'success', message: 'Correction saved.' });
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || 'Could not save correction.' });
    } finally {
      setBuilding(false);
    }
  };
  const editor = data.hierarchy ? { nodes: data.hierarchy, save, busy: building,
    index: Object.fromEntries(data.hierarchy.map((n) => [n.id, n])) } : null;
  const all = useMemo(() => collectTopics(tree), [tree]);
  const topicNodes = all.filter((node) => node.kind === 'topic');
  const counts = useMemo(() => ({
    weak: topicNodes.filter((node) => statusOf(node) === 'weak').length,
    medium: topicNodes.filter((node) => statusOf(node) === 'medium').length,
    strong: topicNodes.filter((node) => statusOf(node) === 'strong').length,
    unassessed: topicNodes.filter((node) => statusOf(node) === 'unassessed').length,
  }), [topicNodes]);

  if (loading) return <div><PageHeader title="Topic map" subtitle="Loading your syllabus structure…" /><LoadingBlock rows={3} /></div>;

  return (
    <div>
      <PageHeader
        kicker="Syllabus explorer"
        title="Topic map"
        subtitle="Explore syllabus coverage, diagnostic evidence and past examination questions."
        actions={
          <button onClick={rebuild} disabled={building} className="gf-btn-secondary">
            {building ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {building ? 'Rebuilding…' : 'Rebuild map'}
          </button>
        }
      />

      {editor && <div className="mb-4 flex gap-2">
        <button className={papers ? 'gf-btn-secondary' : 'gf-btn-indigo'} onClick={() => setPapers(false)}>Syllabus</button>
        <button className={papers ? 'gf-btn-indigo' : 'gf-btn-secondary'} onClick={() => setPapers(true)}>Past papers ({data.questions.length})</button>
      </div>}
      {papers && editor ? <ExamHistory data={data} save={save} busy={building} /> : tree.length === 0 ? (
        <EmptyState icon={Layers3} title="No topic map yet" description="Upload a syllabus and generate a topic map to explore your course structure." action={<Link to="/upload" className="gf-btn-indigo">Upload a syllabus</Link>} />
      ) : (
        <>
          <Card className="mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search topics or subtopics…" className="gf-input !pl-9" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              {[
                { id: 'all', label: 'All' },
                { id: 'weak', label: `Weak (${counts.weak})` },
                { id: 'medium', label: `Medium (${counts.medium})` },
                { id: 'strong', label: `Strong (${counts.strong})` },
                { id: 'unassessed', label: `Not assessed (${counts.unassessed})` },
              ].map((filter) => (
                <button
                  key={filter.id}
                  onClick={() => setStatusFilter(filter.id)}
                  className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${statusFilter === filter.id ? 'bg-navy text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
            <div className="space-y-4">
              {tree.map((subject) => {
                const sections = subject.children || [];
                const sectionLabel = 'sections';
                const subtitle = [
                  subject.code,
                  `${sections.length} ${sectionLabel}`,
                  subject.weightage ? `${subject.weightage}% of exam` : null,
                ].filter(Boolean).join(' · ');

                return (
                  <Card key={`${subject.id}:${data.revision}`} className="overflow-hidden p-0">
                    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50/90 to-white px-5 py-4">
                      <div className="grid h-10 w-10 place-items-center rounded-xl bg-navy text-white"><BookOpen className="h-4 w-4" /></div>
                      <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-bold text-ink">{subject.name}</h2>
                        <p className="text-[11px] text-muted">{subtitle}</p>
                      </div>
                      <StatusBadge status={statusOf(subject)} />
                    </div>
                    <Coverage node={subject} editor={editor} />
                    <div className="space-y-2.5 p-3">
                      {sections.map((chapter) => (
                        <TopicRow key={chapter.id} node={chapter} expanded={expanded} toggle={toggle} statusFilter={statusFilter} query={query} editor={editor} />
                      ))}
                    </div>
                  </Card>
                );
              })}
            </div>

            <div className="space-y-5">
              <Card className="p-5">
                <SectionHeader title="Mastery overview" description="Assessed topics only" />
                <div className="grid grid-cols-3 gap-2">
                  {['weak', 'medium', 'strong'].map((status) => (
                    <div key={status} className={`rounded-xl p-3 text-center ${STATUS_META[status].bg} ring-1 ${STATUS_META[status].ring}`}>
                      <p className="gf-mono text-xl font-bold" style={{ color: STATUS_META[status].color }}>{counts[status]}</p>
                      <p className="mt-0.5 text-[10px] font-semibold text-slate-600">{STATUS_META[status].label}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 space-y-2.5">
                  {['weak', 'medium', 'strong'].map((status) => (
                    <div key={status} className="flex items-center gap-3">
                      <span className="w-16 text-[11px] font-medium text-muted">{STATUS_META[status].label}</span>
                      <ProgressBar value={(counts[status] / (topicNodes.length || 1)) * 100} color={status} className="!h-1.5" />
                      <span className="gf-mono w-8 text-right text-[11px] font-bold text-ink">{Math.round((counts[status] / (topicNodes.length || 1)) * 100)}%</span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5">
                <SectionHeader title="High-priority topics" description="Weak or medium with high exam frequency" />
                <div className="space-y-2">
                  {topicNodes
                    .filter((node) => ['weak', 'medium'].includes(statusOf(node)) && (node.importance === 'High' || node.examFrequency > 0))
                    .sort((a, b) => masteryOf(a) - masteryOf(b))
                    .slice(0, 5)
                    .map((node) => (
                      <div key={node.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_META[statusOf(node)].dot}`} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-ink">{node.name}</p>
                          <p className="text-[10px] text-slate-400">{node.examFrequency}× in past papers</p>
                        </div>
                        <span className="gf-mono text-xs font-bold" style={{ color: STATUS_META[statusOf(node)].color }}>{masteryOf(node)}%</span>
                      </div>
                    ))}
                </div>
                <Link to="/gap-report" className="gf-btn-secondary mt-4 w-full !py-2 text-xs"><Target className="h-3.5 w-3.5" /> See full diagnosis</Link>
              </Card>

              <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5">
                <div className="flex items-start gap-3">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                  <div>
                    <p className="text-xs font-bold text-ink">Why the colours?</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">
                      Status comes from your diagnostic answers: below 40% is weak, 40–74% medium, and 75%+ strong. Grey topics have not been assessed yet.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
