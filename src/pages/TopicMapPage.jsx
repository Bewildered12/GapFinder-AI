import { useState, useEffect } from 'react';
import { getTopicMap, rebuildTopicMap } from '../api';
import { Map, RefreshCw, Loader2, ChevronRight, BookOpen, BarChart3 } from 'lucide-react';

export default function TopicMapPage() {
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [expanded, setExpanded] = useState({});

  const fetchTopics = () => {
    setLoading(true);
    getTopicMap()
      .then((res) => setTopics(res.data.topics))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTopics();
  }, []);

  const handleRebuild = async () => {
    setRebuilding(true);
    try {
      const res = await rebuildTopicMap();
      setTopics(res.data.topics);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to rebuild topic map');
    } finally {
      setRebuilding(false);
    }
  };

  const toggleExpand = (topicName) => {
    setExpanded((prev) => ({ ...prev, [topicName]: !prev[topicName] }));
  };

  const parentTopics = topics.filter((t) => !t.parent_topic);
  const childTopicsMap = {};
  topics.forEach((t) => {
    if (t.parent_topic) {
      if (!childTopicsMap[t.parent_topic]) childTopicsMap[t.parent_topic] = [];
      childTopicsMap[t.parent_topic].push(t);
    }
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 animate-slide-up">
        <div>
          <h1 className="page-title">Topic Map</h1>
          <p className="page-subtitle">
            Topics extracted from your syllabus, with exam frequency from past papers.
          </p>
        </div>
        <button onClick={handleRebuild} className="btn-secondary self-start" disabled={rebuilding}>
          {rebuilding ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Rebuild
        </button>
      </div>

      {parentTopics.length === 0 ? (
        <div className="card text-center py-16 text-slate-400">
          <Map className="w-14 h-14 mx-auto mb-4 text-slate-300" />
          <p className="text-lg font-semibold text-slate-600">No topic map yet</p>
          <p className="text-sm mt-1">Upload a syllabus first, then the AI will generate your topic map.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {parentTopics.map((topic, i) => {
            const children = childTopicsMap[topic.topic_name] || [];
            const isExpanded = expanded[topic.topic_name];

            return (
              <div
                key={topic.id}
                className="card animate-slide-up"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <button
                  onClick={() => toggleExpand(topic.topic_name)}
                  className="w-full flex items-center gap-3 text-left"
                >
                  <ChevronRight
                    className={`w-5 h-5 text-slate-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-lg text-slate-900">{topic.topic_name}</h3>
                    {topic.description && (
                      <p className="text-sm text-slate-500 mt-0.5">{topic.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    {topic.exam_frequency > 0 && (
                      <div className="flex items-center gap-1 text-sm font-medium text-orange-600 bg-orange-50 px-2.5 py-1 rounded-full ring-1 ring-orange-100">
                        <BarChart3 className="w-4 h-4" />
                        <span>{topic.exam_frequency}× in exams</span>
                      </div>
                    )}
                    {children.length > 0 && (
                      <span className="text-xs font-medium bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full">
                        {children.length} subtopics
                      </span>
                    )}
                  </div>
                </button>

                {isExpanded && children.length > 0 && (
                  <div className="mt-3 ml-8 pl-4 border-l-2 border-indigo-100 space-y-1.5 animate-fade-in">
                    {children.map((child) => (
                      <div key={child.id} className="flex items-center gap-2 py-1.5">
                        <BookOpen className="w-4 h-4 text-indigo-400" />
                        <span className="text-sm text-slate-700">{child.topic_name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}