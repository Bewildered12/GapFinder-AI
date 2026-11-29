import { useState, useEffect } from 'react';
import { uploadMaterial, getMaterials, deleteMaterial } from '../api';
import { Upload, FileText, Trash2, BookOpen, FileQuestion, ScrollText, Loader2, CheckCircle2, FileUp } from 'lucide-react';

const TYPE_OPTIONS = [
  { value: 'syllabus', label: 'Syllabus', icon: ScrollText, color: 'bg-purple-50 text-purple-600 ring-purple-100' },
  { value: 'notes', label: 'Notes / Textbook', icon: BookOpen, color: 'bg-blue-50 text-blue-600 ring-blue-100' },
  { value: 'past_paper', label: 'Past Paper', icon: FileQuestion, color: 'bg-orange-50 text-orange-600 ring-orange-100' },
];

export default function UploadPage() {
  const [materials, setMaterials] = useState([]);
  const [file, setFile] = useState(null);
  const [materialType, setMaterialType] = useState('notes');
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dragOver, setDragOver] = useState(false);

  const fetchMaterials = () => {
    getMaterials()
      .then((res) => setMaterials(res.data.materials))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchMaterials();
  }, []);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    setMessage(null);
    try {
      const res = await uploadMaterial(file, materialType);
      setMessage({ type: 'success', text: res.data.message });
      setFile(null);
      const input = document.getElementById('file-input');
      if (input) input.value = '';
      fetchMaterials();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Upload failed' });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteMaterial(id);
      fetchMaterials();
    } catch (err) {
      setMessage({ type: 'error', text: 'Could not delete material' });
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  return (
    <div>
      <div className="mb-6 animate-slide-up">
        <h1 className="page-title">Upload Study Materials</h1>
        <p className="page-subtitle">
          Upload your syllabus, textbook chapters, notes, and past exam papers. The AI will index them
          for quiz generation and topic analysis.
        </p>
      </div>

      {/* Upload Form */}
      <div className="card mb-8">
        <form onSubmit={handleUpload}>
          {/* Material Type */}
          <div className="mb-5">
            <label className="block text-sm font-medium text-slate-700 mb-2">Material Type</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMaterialType(opt.value)}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                    materialType === opt.value
                      ? 'border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className={`w-9 h-9 rounded-lg ring-1 ${opt.color} flex items-center justify-center mb-2`}>
                    <opt.icon className="w-4 h-4" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">{opt.label}</p>
                </button>
              ))}
            </div>
          </div>

          {/* File Input */}
          <div className="mb-5">
            <label className="block text-sm font-medium text-slate-700 mb-2">File (PDF, TXT, or MD)</label>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
                dragOver ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-300 hover:border-indigo-400'
              }`}
            >
              <input
                id="file-input"
                type="file"
                accept=".pdf,.txt,.md"
                onChange={(e) => setFile(e.target.files[0])}
                className="hidden"
              />
              {file ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 flex items-center justify-center">
                    <FileUp className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <FileText className="w-4 h-4" />
                    {file.name} ({(file.size / 1024).toFixed(1)} KB)
                  </p>
                  <label htmlFor="file-input" className="cursor-pointer text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                    Choose a different file
                  </label>
                </div>
              ) : (
                <>
                  <Upload className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                  <label htmlFor="file-input" className="cursor-pointer">
                    <span className="text-indigo-600 font-semibold hover:text-indigo-800">Choose a file</span>
                    <span className="text-slate-500"> or drag and drop here</span>
                  </label>
                </>
              )}
            </div>
          </div>

          {/* Submit */}
          <button type="submit" className="btn-primary" disabled={!file || uploading}>
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Uploading &amp; Indexing...
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                Upload &amp; Index
              </>
            )}
          </button>
        </form>

        {/* Message */}
        {message && (
          <div
            className={`mt-4 p-3 rounded-lg text-sm flex items-center gap-2 animate-fade-in ${
              message.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}
          >
            {message.type === 'success' && <CheckCircle2 className="w-4 h-4" />}
            {message.text}
          </div>
        )}
      </div>

      {/* Materials List */}
      <h2 className="section-title mb-3">Uploaded Materials ({materials.length})</h2>
      {loading ? (
        <div className="flex items-center justify-center h-32">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
        </div>
      ) : materials.length === 0 ? (
        <div className="card text-center py-14 text-slate-400">
          <FileText className="w-12 h-12 mx-auto mb-3" />
          <p className="font-medium text-slate-500">No materials uploaded yet</p>
          <p className="text-sm mt-1">Upload your first file above!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {materials.map((mat) => {
            const typeOpt = TYPE_OPTIONS.find((t) => t.value === mat.material_type) || TYPE_OPTIONS[1];
            return (
              <div key={mat.id} className="card card-hover flex items-center gap-4">
                <div className={`w-10 h-10 rounded-lg ring-1 ${typeOpt.color} flex items-center justify-center shrink-0`}>
                  <typeOpt.icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 truncate">{mat.filename}</p>
                  <p className="text-xs text-slate-500">
                    {typeOpt.label} · {mat.chunk_count} chunks indexed ·{' '}
                    {new Date(mat.uploaded_at).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={() => handleDelete(mat.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}