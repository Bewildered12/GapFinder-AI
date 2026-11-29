import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, Copy, KeyRound, Plus, Users } from 'lucide-react';
import { createClass, getClasses } from '../api';
import {
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  SectionHeader,
} from '../components/ui';

export default function TeacherClassesPage() {
  const [classes, setClasses] = useState([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getClasses()
      .then((res) => { if (active) setClasses(res.data.classes || []); })
      .catch(() => { if (active) setError('Could not load your classes.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleCreate = async (event) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter a class name with at least 2 characters.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await createClass(name.trim());
      setClasses((current) => [res.data.classroom, ...current]);
      setName('');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not create the class.');
    } finally {
      setSaving(false);
    }
  };

  const copyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div>
      <PageHeader
        kicker="Teacher workspace"
        title="My classes"
        subtitle="Create a class, share its code with students, then see the topics your class struggles with most."
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_1.6fr]">
        <Card className="h-fit p-5 sm:p-6">
          <SectionHeader title="Create a class" description="Each class gets a code for students to join." />
          <form onSubmit={handleCreate} className="mt-4 space-y-3">
            <div>
              <label className="gf-label" htmlFor="class-name">Class name</label>
              <input
                id="class-name"
                className="gf-input"
                placeholder="e.g. ECE Semester VI · Section A"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                required
              />
            </div>
            <button type="submit" className="gf-btn-indigo w-full !py-2.5 text-xs" disabled={saving}>
              <Plus className="h-3.5 w-3.5" /> {saving ? 'Creating…' : 'Create class'}
            </button>
            {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
          </form>
          <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5">
            <p className="flex items-center gap-2 text-xs font-bold text-indigo-800">
              <KeyRound className="h-3.5 w-3.5" /> How students join
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
              Share the class code. Students enter it in <strong>Settings → Join a class</strong>. You only see topics aggregated across the whole class.
            </p>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <SectionHeader title="Your classes" description={`${classes.length} class${classes.length === 1 ? '' : 'es'}`} />
          {loading ? (
            <div className="mt-4"><LoadingBlock rows={3} /></div>
          ) : classes.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={ClipboardList}
                title="No classes yet"
                description="Create your first class to share a code with your students."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {classes.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
                    <ClipboardList className="h-[18px] w-[18px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{item.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {item.studentCount ?? item.student_count ?? 0} students</span>
                      <button
                        type="button"
                        onClick={() => copyCode(item.code)}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                        title="Copy class code"
                      >
                        {item.code} {copied === item.code ? <span className="text-emerald-600">copied</span> : <Copy className="h-3 w-3" />}
                      </button>
                    </p>
                  </div>
                  <Link to={`/teacher/classes/${item.id}`} className="gf-btn-secondary !py-2 text-xs">
                    Class gap report <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
