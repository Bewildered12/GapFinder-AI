import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Check,
  CheckCircle2,
  CloudUpload,
  FileQuestion,
  FileText,
  FileUp,
  Info,
  Loader2,
  Map,
  MoreHorizontal,
  RefreshCw,
  ScrollText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { deleteMaterial, getMaterials, rebuildTopicMap, uploadMaterial, reindexMaterial, isDemoMode } from '../api';
import {
  Card,
  EmptyState,
  LoadingBlock,
  Modal,
  PageHeader,
  ProgressBar,
  SectionHeader,
  Toast,
  formatDate,
  formatFileSize,
} from '../components/ui';

const TYPES = [
  { value: 'syllabus', label: 'Syllabus', description: 'Units, topics & weightage', icon: ScrollText, tint: 'bg-violet-50 text-violet-600 ring-violet-200' },
  { value: 'textbook', label: 'Textbook chapter', description: 'Detailed theory & examples', icon: BookOpen, tint: 'bg-indigo-50 text-indigo-600 ring-indigo-200' },
  { value: 'notes', label: 'Personal notes', description: 'Your summaries & formulas', icon: FileText, tint: 'bg-cyan-50 text-cyan-600 ring-cyan-200' },
  { value: 'past_paper', label: 'Past paper', description: 'Previous exam questions', icon: FileQuestion, tint: 'bg-amber-50 text-amber-600 ring-amber-200' },
];

const typeMeta = Object.fromEntries(TYPES.map((type) => [type.value, type]));

const ACCEPTED_EXTENSIONS = ['pdf', 'docx', 'txt', 'md', 'png', 'jpg', 'jpeg', 'pptx'];
const UPLOAD_ACCEPT = ACCEPTED_EXTENSIONS.map((ext) => `.${ext}`).join(',');
const UPLOAD_FORMAT_LABEL = 'PDF, DOCX, TXT, MD, PNG, JPG/JPEG, PPTX';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const getUploadError = (candidate) => {
  if (!candidate) return 'Choose a file to upload.';
  const extension = candidate.name?.split('.').pop()?.toLowerCase();
  if (!extension || !ACCEPTED_EXTENSIONS.includes(extension)) {
    return `Unsupported file type. Use ${UPLOAD_FORMAT_LABEL}.`;
  }
  if (candidate.size > MAX_UPLOAD_BYTES) return 'File is larger than 10 MB.';
  return null;
};

const toAnalysisResult = (item) => ({
  filename: item.filename,
  fileSize: item.fileSize ?? item.size ?? 0,
  pages: item.pages ?? 0,
  pagesIndexed: item.pagesIndexed ?? item.pages ?? 0,
  topicsFound: item.topicsFound ?? item.topicsDetected ?? 0,
  chunksCreated: item.chunksCreated ?? item.chunkCount ?? 0,
  status: item.status ?? 'indexed',
});

function IndexDetails({ analysis }) {
  if (!analysis?.ocrStatus) return null;
  return (
    <div className="mt-2 text-[11px] text-muted">
      OCR: {analysis.ocrStatus.replaceAll('_', ' ')} · {analysis.embeddedChunks}/{analysis.chunksCreated} semantic chunks
      {analysis.warnings?.map((warning) => <p key={warning} className="mt-1 text-amber-700">{warning}</p>)}
    </div>
  );
}

export default function UploadPage() {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState('syllabus');
  const [files, setFiles] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [transfer, setTransfer] = useState(null);
  const [errors, setErrors] = useState([]);
  const [building, setBuilding] = useState(false);
  const [indexing, setIndexing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState(null);
  const [analysisResults, setAnalysisResults] = useState([]);
  const [pendingMaterialIds, setPendingMaterialIds] = useState([]);

  const load = () => {
    getMaterials()
      .then((res) => setMaterials(res.data.materials || []))
      .catch(() => setToast({ tone: 'error', message: 'Could not load your materials.' }))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!materials.some((item) => item.status === 'processing')) return undefined;
    const timer = setTimeout(load, 1400);
    return () => clearTimeout(timer);
  }, [materials]);

  useEffect(() => {
    if (pendingMaterialIds.length === 0) return;
    const processed = materials.filter(
      (item) => pendingMaterialIds.includes(item.id) && item.status === 'indexed',
    );
    if (processed.length > 0) {
      setAnalysisResults((prev) => {
        const seen = new Set(prev.map((item) => item.materialId || item.filename));
        const next = processed
          .filter((item) => !seen.has(item.id) && !seen.has(item.filename))
          .map((item) => ({ ...toAnalysisResult(item), materialId: item.id }));
        return next.length > 0 ? [...next, ...prev] : prev;
      });
      const processedIds = new Set(processed.map((item) => item.id));
      setPendingMaterialIds((prev) => prev.filter((id) => !processedIds.has(id)));
      if (processed.length === pendingMaterialIds.length) {
        setToast({ tone: 'success', message: processed.length === 1 ? 'Document successfully analyzed.' : `${processed.length} documents successfully analyzed.` });
      }
    }
  }, [materials, pendingMaterialIds]);

  const selectFiles = (candidates) => {
    const picked = Array.from(candidates || []);
    if (picked.length === 0) return;
    const errors = [];
    setFiles((prev) => {
      const next = [...prev];
      picked.forEach((candidate) => {
        const error = getUploadError(candidate);
        if (error) {
          errors.push(`${candidate.name}: ${error}`);
          return;
        }
        const duplicate = next.some((item) => item.name === candidate.name && item.size === candidate.size && item.lastModified === candidate.lastModified);
        if (!duplicate) next.push(candidate);
      });
      return next;
    });
    if (errors.length > 0) {
      setToast({ tone: 'error', message: errors[0] + (errors.length > 1 ? ` (+${errors.length - 1} more)` : '') });
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const removeSelectedFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async (event) => {
    event?.preventDefault();
    if (files.length === 0 || uploading) return;
    const invalid = files.map((candidate) => ({ candidate, error: getUploadError(candidate) })).find((item) => item.error);
    if (invalid) {
      setToast({ tone: 'error', message: invalid.error });
      return;
    }

    setUploading(true);
    setErrors([]);
    const retry = [];
    const pendingIds = [];
    const immediateResults = [];
    let successCount = 0;
    const failures = [];

    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        try {
          setTransfer({ index, percent: null });
          const res = await uploadMaterial(file, type, ({ loaded, total }) => {
            if (total) setTransfer({ index, percent: Math.floor(100 * loaded / total) });
          });
          successCount += 1;
          const material = res.data.material;
          const analysis = res.data.analysis
            || (material?.status === 'indexed' ? toAnalysisResult(material) : null);
          if (analysis) {
            immediateResults.push({ ...analysis, materialId: material?.id });
          } else if (material?.id) {
            pendingIds.push(material.id);
          }
        } catch (err) {
          if (err.response?.status !== 409) retry.push(file);
          failures.push(`${file.name}: ${err?.response?.data?.error || err?.message || 'Upload failed.'}`);
        }
      }

      if (immediateResults.length > 0) {
        setAnalysisResults((prev) => [...immediateResults, ...prev]);
      }
      if (pendingIds.length > 0) {
        setPendingMaterialIds((prev) => [...pendingIds, ...prev]);
      }
      setFiles(retry);
      setErrors(failures);
      if (successCount > 0) {
        if (inputRef.current) inputRef.current.value = '';
      }

      if (failures.length > 0 && successCount > 0) {
        setToast({ tone: 'error', message: `Uploaded ${successCount} file(s), but ${failures.length} failed. ${failures[0]}` });
      } else if (failures.length > 0) {
        setToast({ tone: 'error', message: failures[0] });
      } else if (pendingIds.length > 0) {
        setToast({ tone: 'success', message: successCount === 1 ? 'Processing started. The analysis will appear shortly.' : `${successCount} files uploaded. Analysis will appear shortly.` });
      } else {
        setToast({ tone: 'success', message: successCount === 1 ? 'Document successfully analyzed.' : `${successCount} documents successfully analyzed.` });
      }

      if (successCount > 0) load();
    } finally {
      setUploading(false);
    }
  };

  const retryIndex = async (item) => {
    setIndexing(item.id);
    try {
      const { data: { material } } = await reindexMaterial(item.id);
      setMaterials((rows) => rows.map((row) => row.id === item.id ? material : row));
      setAnalysisResults((rows) => rows.map((row) => row.materialId === item.id
        ? { ...material.analysis, materialId: item.id } : row));
      const complete = material.analysis.embeddedChunks === material.chunkCount;
      setToast(complete ? { tone: 'success', message: 'Semantic index ready.' }
        : { tone: 'info', message: 'Keyword search ready. Semantic indexing is still unavailable.' });
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || 'Could not retry indexing.' });
    } finally {
      setIndexing(null);
    }
  };

  const handleDelete = async () => {
    if (!confirm) return;
    try {
      await deleteMaterial(confirm.id);
      setAnalysisResults((rows) => rows.filter((row) => row.materialId !== confirm.id));
      setToast({ tone: 'success', message: `${confirm.filename} removed from your sources.` });
      setConfirm(null);
      load();
    } catch {
      setToast({ tone: 'error', message: 'Could not remove that document.' });
    }
  };

  const handleBuild = async () => {
    setBuilding(true);
    try {
      await rebuildTopicMap();
      setToast({ tone: 'success', message: 'Topic map generated from your uploaded sources.' });
      setTimeout(() => navigate('/topic-map'), 500);
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || 'Could not generate the topic map.' });
    } finally {
      setBuilding(false);
    }
  };

  const indexed = materials.filter((m) => m.status === 'indexed').length;
  const totalChunks = materials.reduce((sum, m) => sum + (m.chunkCount || 0), 0);
  const totalTopics = materials.reduce((sum, m) => sum + (m.topicsDetected || 0), 0);

  return (
    <div>
      <PageHeader
        kicker="Knowledge sources"
        title="My study materials"
        subtitle="Upload one or more syllabi, textbook chapters, notes and previous papers at once. Everything the AI says is cited back to these sources."
        actions={
          <button onClick={handleBuild} disabled={building} className="gf-btn-indigo">
            {building ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {building ? 'Building map…' : 'Generate topic map'}
          </button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Source documents', value: materials.length, icon: FileText, tone: 'bg-indigo-50 text-indigo-600' },
          { label: 'Indexed sources', value: indexed, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-600' },
          { label: 'Text chunks', value: totalChunks, icon: BookOpen, tone: 'bg-violet-50 text-violet-600' },
          { label: 'Detected topics', value: totalTopics, icon: Map, tone: 'bg-amber-50 text-amber-600' },
        ].map((stat) => (
          <Card key={stat.label} className="flex items-center gap-3 p-4">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${stat.tone}`}><stat.icon className="h-[18px] w-[18px]" /></div>
            <div>
              <p className="gf-mono text-xl font-bold leading-none text-ink">{stat.value}</p>
              <p className="mt-1 text-[11px] text-muted">{stat.label}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_1fr]">
        <Card className="p-6">
          <SectionHeader title="Add a new source" description={`${UPLOAD_FORMAT_LABEL} · up to 10 MB`} />
          <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TYPES.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setType(option.value)}
                className={`rounded-xl border p-3 text-left transition ${type === option.value ? 'border-indigo-400 bg-indigo-50/60 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'}`}
              >
                <div className={`mb-2 grid h-8 w-8 place-items-center rounded-lg ring-1 ${option.tint}`}><option.icon className="h-4 w-4" /></div>
                <p className="text-[11px] font-bold leading-tight text-ink">{option.label}</p>
                <p className="mt-0.5 hidden text-[10px] leading-tight text-muted sm:block">{option.description}</p>
              </button>
            ))}
          </div>

          <form onSubmit={handleUpload}>
            <div
              onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                if (event.dataTransfer.files?.length) selectFiles(event.dataTransfer.files);
              }}
              className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-10 text-center transition ${dragOver ? 'border-indigo-400 bg-indigo-50/60' : files.length > 0 ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-300 bg-slate-50/40 hover:border-indigo-300'}`}
            >
              <input
                ref={inputRef}
                id="material-file"
                type="file"
                multiple
                accept={UPLOAD_ACCEPT}
                onChange={(event) => selectFiles(event.target.files || [])}
                className="hidden"
              />
              {files.length > 0 ? (
                <>
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-white text-emerald-600 shadow-sm ring-1 ring-emerald-200"><FileUp className="h-5 w-5" /></div>
                  <p className="text-sm font-semibold text-ink">{files.length} file{files.length === 1 ? '' : 's'} selected</p>
                  <p className="mt-1 text-xs text-muted">They will be uploaded as {typeMeta[type].label.toLowerCase()} sources.</p>
                  <div className="mt-4 w-full max-w-xl space-y-2 text-left">
                    {files.map((selectedFile, index) => (
                      <div key={`${selectedFile.name}-${selectedFile.lastModified}-${index}`} className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-white px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-ink">{selectedFile.name}</p>
                          <p className="text-[11px] text-muted">{formatFileSize(selectedFile.size)}</p>
                        </div>
                        <button type="button" onClick={() => removeSelectedFile(index)} className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-red-600">
                          <X className="h-3 w-3" /> Remove
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <label htmlFor="material-file" className="cursor-pointer text-[11px] font-semibold text-indigo-600 hover:text-indigo-800">Add more files</label>
                    <button type="button" onClick={() => { setFiles([]); if (inputRef.current) inputRef.current.value = ''; }} className="text-[11px] font-semibold text-slate-500 hover:text-red-600">
                      Clear all
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200"><CloudUpload className="h-5 w-5" /></div>
                  <p className="text-sm font-semibold text-ink">Drop your files here</p>
                  <p className="mt-1 text-xs text-muted">or <label htmlFor="material-file" className="cursor-pointer font-semibold text-indigo-600 hover:text-indigo-800">browse your computer</label></p>
                  <p className="mt-4 flex items-center gap-1.5 text-[10px] text-slate-400"><Info className="h-3 w-3" /> Select multiple files at once; images are transcribed with Gemini</p>
                </>
              )}
            </div>
            {uploading && transfer && (
              <div role="status" className="mt-3 text-xs text-muted">
                File {transfer.index + 1} of {files.length} · {transfer.percent === 100
                  ? 'Extracting text and indexing…' : `Uploading ${transfer.percent == null ? '…' : `${transfer.percent}%`}`}
                {transfer.percent === 100
                  ? <progress aria-label="Processing document" className="mt-2 h-1.5 w-full accent-indigo-600" />
                  : <ProgressBar value={transfer.percent ?? 0} />}
              </div>
            )}
            {errors.map((message, i) => <p key={i} role="alert" className="mt-2 text-xs text-red-700">{message}</p>)}
            <button type="submit" disabled={files.length === 0 || uploading} className="gf-btn-primary mt-4 w-full !py-3">
              {uploading ? <><Loader2 className="h-4 w-4 animate-spin" /> Uploading & indexing…</> : <><FileUp className="h-4 w-4" /> {errors.length && files.length ? 'Retry upload' : `Upload & index ${files.length > 1 ? `${files.length} sources` : 'source'}`}</>}
            </button>
          </form>

          {analysisResults.length > 0 && (
            <div className="mt-4 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold text-emerald-900">
                  {analysisResults.length === 1 ? 'Document successfully analyzed' : `${analysisResults.length} documents successfully analyzed`}
                </p>
                <button type="button" onClick={() => setAnalysisResults([])} className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-700">
                  <X className="h-3 w-3" /> Dismiss all
                </button>
              </div>
              {analysisResults.map((analysisResult, index) => (
                <div key={analysisResult.materialId || `${analysisResult.filename}-${index}`} className="rounded-xl border border-emerald-100 bg-white p-3">
                  <div className="flex items-start gap-3">
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200"><CheckCircle2 className="h-4 w-4" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-ink">{analysisResult.filename}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{formatFileSize(analysisResult.fileSize)} · {analysisResult.pages} pages</p>
                    </div>
                    <span className="gf-badge gf-badge-strong"><Check className="h-3 w-3" /> Processed</span>
                  </div>
                  <IndexDetails analysis={analysisResult} />
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {[
                      { label: 'Topics found', value: analysisResult.topicsFound },
                      { label: 'Pages indexed', value: analysisResult.pagesIndexed },
                      { label: 'Chunks created', value: analysisResult.chunksCreated },
                    ].map((metric) => (
                      <div key={metric.label} className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-2 text-center">
                        <p className="gf-mono text-base font-bold text-ink">{metric.value}</p>
                        <p className="mt-0.5 text-[10px] font-medium text-slate-500">{metric.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-6">
          <SectionHeader title="How sources become knowledge" description="A transparent, grounded pipeline" />
          <div className="space-y-3">
            {[
              { number: '01', title: 'Extract text', body: 'Pages and section headings are parsed from each document.', icon: FileText },
              { number: '02', title: 'Chunk with overlap', body: 'Text is split into overlapping chunks with page metadata retained.', icon: BookOpen },
              { number: '03', title: 'Index for retrieval', body: 'TF-IDF ranking finds the exact passages behind every answer.', icon: Sparkles },
              { number: '04', title: 'Build topic map', body: 'Syllabus topics and past-paper frequency become your study map.', icon: Map },
            ].map((step, index) => (
              <div key={step.number} className="relative flex gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200"><step.icon className="h-4 w-4" /></div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-ink"><span className="mr-1.5 text-indigo-400">{step.number}</span>{step.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{step.body}</p>
                </div>
                {index < 3 && <div className="absolute left-[26px] top-full z-10 h-3 w-px bg-slate-200" />}
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-800"><Check className="h-3.5 w-3.5" /> Source-only answers</p>
            <p className="mt-1 text-[11px] leading-relaxed text-indigo-700/80">If a topic is not in your uploaded material, the assistant says so instead of inventing an answer.</p>
          </div>
        </Card>
      </div>

      <div className="mt-7">
        <SectionHeader title="Source documents" description={`${materials.length} files in your workspace`} />
        {loading ? <LoadingBlock rows={2} /> : materials.length === 0 ? (
          <EmptyState icon={FileText} title="No materials yet" description="Upload a syllabus to start building your topic map." action={<label htmlFor="material-file" className="gf-btn-indigo cursor-pointer">Choose files</label>} />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {materials.map((item) => {
              const meta = typeMeta[item.materialType] || typeMeta.notes;
              const processing = item.status !== 'indexed';
              return (
                <Card key={item.id} className="group p-4 transition hover:border-indigo-200">
                  <div className="flex items-start gap-3">
                    <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ring-1 ${meta.tint}`}><meta.icon className="h-5 w-5" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-ink">{item.filename}</p>
                          <p className="mt-0.5 text-[11px] text-muted">{item.typeLabel} · {formatFileSize(item.size)} · {item.pages} pages</p>
                        </div>
                        <button onClick={() => setConfirm(item)} className="gf-icon-btn !h-8 !w-8 opacity-60 group-hover:opacity-100" title="Remove source" aria-label={`Remove ${item.filename}`}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </button>
                      </div>
                      <IndexDetails analysis={item.analysis} />
                      {!isDemoMode() && !processing && (item.analysis?.embeddedChunks ?? 0) < item.chunkCount && (
                        <button className="mt-2 text-xs font-semibold text-indigo-600" disabled={indexing !== null}
                          onClick={() => retryIndex(item)}>
                          {indexing === item.id ? 'Indexing…' : 'Retry semantic indexing'}
                        </button>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className={`gf-badge ${processing ? 'gf-badge-medium' : 'gf-badge-strong'}`}>
                          {processing ? <><Loader2 className="h-3 w-3 animate-spin" /> Processing</> : <><Check className="h-3 w-3" /> Processed</>}
                        </span>
                        <span className="gf-badge-neutral">{item.chunkCount} chunks</span>
                        <span className="gf-badge-neutral">{item.topicsDetected} topics</span>
                      </div>
                      <div className="mt-3">
                        <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium text-slate-500">
                          <span>{processing ? 'Extracting content…' : 'Content extracted'}</span>
                          <span className="gf-mono">{item.extracted}%</span>
                        </div>
                        <ProgressBar value={item.extracted} color={processing ? 'medium' : 'strong'} className="!h-1.5" />
                      </div>
                      <p className="mt-2.5 truncate text-[10px] text-slate-400">Added {formatDate(item.uploadedAt)} · {item.description}</p>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Remove this source?"
        description="The document will no longer be used for retrieval, quizzes or explanations."
        footer={<><button className="gf-btn-secondary" onClick={() => setConfirm(null)}>Cancel</button><button className="gf-btn-danger" onClick={handleDelete}><Trash2 className="h-4 w-4" /> Remove source</button></>}
      >
        {confirm && (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <FileText className="h-5 w-5 text-slate-400" />
            <div><p className="text-sm font-semibold text-ink">{confirm.filename}</p><p className="text-[11px] text-muted">{formatFileSize(confirm.size)} · {confirm.chunkCount} chunks indexed</p></div>
          </div>
        )}
      </Modal>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
