import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Bookmark,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FlaskConical,
  FolderOpen,
  Link2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Announcement,
  AttendanceStats,
  NavTab,
  ResourceCategory,
  Subject,
  SubjectResource,
} from '../types/domain';
import {
  getResourceDownloadInfo,
  getResourcePreviewInfo,
  isSafeResourceUrl,
  type ResourcePreviewInfo,
} from '../utils/studentTools';
import { OFFICIAL_CALENDAR_PDF_PATH } from '../data/academicCalendar2027';
import { DocAnalyzerModal } from './DocAnalyzerModal';

interface DocumentsViewProps {
  subjects: Subject[];
  resources: SubjectResource[];
  canUploadResources: boolean;
  bookmarkedIds: string[];
  onToggleBookmark: (resourceId: string) => void;
  onAddResource: (res: {
    subjectId: string;
    category: ResourceCategory;
    title: string;
    url: string;
    notes: string;
  }) => Promise<void> | void;
  onDeleteResource: (resourceId: string) => Promise<void> | void;
  attendanceStats?: AttendanceStats;
  announcements?: Announcement[];
  onNavigate?: (tab: NavTab) => void;
}

const CATEGORIES: ResourceCategory[] = [
  'Class Notes',
  'PYQ',
  'Extra Materials',
  'Links',
  'Images & Videos',
];

const CATEGORY_ICON: Record<ResourceCategory, typeof FileText> = {
  'Class Notes': BookOpen,
  PYQ: FileText,
  'Extra Materials': FolderOpen,
  Links: Link2,
  'Images & Videos': Film,
};

const GENERAL_FOLDER_ID = '__general__';
const LATEST_FOLDER_ID = '__latest__';
const SAVED_FOLDER_ID = '__saved__';
const LAB_FILTER = '__lab__';

type CategoryFilter = 'All' | typeof LAB_FILTER | ResourceCategory;

function isLabSubjectEntry(sub: Subject): boolean {
  return (
    sub.id.endsWith('-lab') ||
    /\blab\b/i.test(sub.name) ||
    /\bworkshop\b/i.test(sub.name) ||
    /P$/i.test(sub.code.trim())
  );
}

function formatAddedAgo(createdAtMs: number): string {
  if (!createdAtMs) return '';
  const diffMs = Date.now() - createdAtMs;
  if (diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
      new Date(createdAtMs)
    );
  } catch {
    return '';
  }
}

export function DocumentsView({
  subjects,
  resources,
  canUploadResources,
  bookmarkedIds,
  onToggleBookmark,
  onAddResource,
  onDeleteResource,
  attendanceStats,
  announcements = [],
  onNavigate,
}: DocumentsViewProps) {
  // Always open General by default with big switcher boxes across the top
  const [openBoxId, setOpenBoxId] = useState<string>(GENERAL_FOLDER_ID);
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('All');
  const [search, setSearch] = useState('');
  const [analyzerOpen, setAnalyzerOpen] = useState(false);
  const [smartMode, setSmartMode] = useState(false);
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartError, setSmartError] = useState('');
  const [smartScores, setSmartScores] = useState<Record<string, number> | null>(null);
  const [previewItem, setPreviewItem] = useState<{
    item: SubjectResource;
    info: ResourcePreviewInfo;
  } | null>(null);

  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewItem]);

  // Add resource form (CR / Admin only)
  const [showAdd, setShowAdd] = useState(false);
  const [newSubjectId, setNewSubjectId] = useState(GENERAL_FOLDER_ID);
  const [newIsLab, setNewIsLab] = useState(false);
  const [newCategory, setNewCategory] = useState<ResourceCategory>('Class Notes');
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [formError, setFormError] = useState('');

  const bookmarkSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  // Pair lab subjects under their parent theory subject (no extra lab buttons in top bar)
  const { theorySubjects, labForTheoryMap, parentTheoryForLabMap, standaloneLabIds } =
    useMemo(() => {
      const theory = subjects.filter((s) => !isLabSubjectEntry(s));
      const labs = subjects.filter((s) => isLabSubjectEntry(s));
      const usedLabIds = new Set<string>();
      const labMap = new Map<string, Subject>();
      const parentMap = new Map<string, Subject>();

      for (const th of theory) {
        const baseCode = th.code.replace(/P$/i, '').toLowerCase();
        const baseId = th.id.replace(/-lab$/i, '').toLowerCase();
        const baseName = th.name.toLowerCase().trim();
        const matched = labs.find((lr) => {
          if (usedLabIds.has(lr.id)) return false;
          const lCode = lr.code.replace(/P$/i, '').toLowerCase();
          const lId = lr.id.replace(/-lab$/i, '').toLowerCase();
          const lName = lr.name.toLowerCase().replace(/\blab\b/gi, '').trim();
          return (
            (baseCode && lCode === baseCode) ||
            (baseId && lId === baseId) ||
            (baseName && lName === baseName)
          );
        });
        if (matched) {
          usedLabIds.add(matched.id);
          labMap.set(th.id, matched);
          parentMap.set(matched.id, th);
        }
      }

      const standalone = new Set(labs.filter((l) => !usedLabIds.has(l.id)).map((l) => l.id));
      return {
        theorySubjects: theory,
        labForTheoryMap: labMap,
        parentTheoryForLabMap: parentMap,
        standaloneLabIds: standalone,
      };
    }, [subjects]);

  const countByFolder = useMemo(() => {
    const map = new Map<string, number>();
    let generalCount = 0;
    for (const r of resources) {
      if (!r.subjectId || !subjectMap.has(r.subjectId) || standaloneLabIds.has(r.subjectId)) {
        generalCount += 1;
        continue;
      }
      const parent = parentTheoryForLabMap.get(r.subjectId);
      const targetId = parent ? parent.id : r.subjectId;
      map.set(targetId, (map.get(targetId) ?? 0) + 1);
    }
    map.set(GENERAL_FOLDER_ID, generalCount);
    map.set(LATEST_FOLDER_ID, resources.length);
    return map;
  }, [resources, subjectMap, parentTheoryForLabMap, standaloneLabIds]);

  const savedCount = useMemo(
    () => resources.filter((r) => bookmarkSet.has(r.id)).length,
    [resources, bookmarkSet]
  );

  const recentNotices = useMemo(
    () =>
      [...announcements]
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAtMs - a.createdAtMs)
        .slice(0, 3),
    [announcements]
  );

  const isOpenTheorySubject =
    openBoxId !== GENERAL_FOLDER_ID &&
    openBoxId !== LATEST_FOLDER_ID &&
    openBoxId !== SAVED_FOLDER_ID;
  const activeTheorySubject = isOpenTheorySubject ? subjectMap.get(openBoxId) ?? null : null;
  const activePairedLab = activeTheorySubject ? labForTheoryMap.get(activeTheorySubject.id) ?? null : null;

  const openBoxMeta = useMemo(() => {
    if (openBoxId === LATEST_FOLDER_ID) {
      return {
        title: 'Latest Uploads',
        subtitle: 'Every newly added document across all classes, labs, and General — newest first.',
      };
    }
    if (openBoxId === GENERAL_FOLDER_ID) {
      return {
        title: 'General',
        subtitle: 'Academic calendar, attendance summary, class notices & shared files.',
      };
    }
    if (openBoxId === SAVED_FOLDER_ID) {
      return {
        title: 'Saved Notes',
        subtitle: 'Your bookmarked PDFs, lab manuals, videos, and study links.',
      };
    }
    const sub = subjectMap.get(openBoxId);
    const pairedLab = sub ? labForTheoryMap.get(sub.id) : null;
    return {
      title: sub?.name ?? 'Subject Notes',
      subtitle: pairedLab
        ? `${sub?.faculty ? `Faculty: ${sub.faculty} · ` : ''}Includes ${pairedLab.name} section below.`
        : sub?.faculty
        ? `Faculty: ${sub.faculty}`
        : 'Class notes, PYQs, lab materials, and study links.',
    };
  }, [openBoxId, subjectMap, labForTheoryMap]);

  const isResourceLab = (r: SubjectResource) => {
    if (activePairedLab && r.subjectId === activePairedLab.id) return true;
    const sub = r.subjectId ? subjectMap.get(r.subjectId) : null;
    return Boolean(sub && isLabSubjectEntry(sub));
  };

  const folderDocs = useMemo(() => {
    return resources
      .filter((r) => {
        if (openBoxId === LATEST_FOLDER_ID) {
          // Include all resources across all classes, labs, and General
        } else if (openBoxId === SAVED_FOLDER_ID) {
          if (!bookmarkSet.has(r.id)) return false;
        } else if (openBoxId === GENERAL_FOLDER_ID) {
          const isGeneral =
            !r.subjectId || !subjectMap.has(r.subjectId) || standaloneLabIds.has(r.subjectId);
          if (!isGeneral) return false;
        } else {
          const pairedLabId = labForTheoryMap.get(openBoxId)?.id;
          const matchesTheory = r.subjectId === openBoxId;
          const matchesLab = Boolean(pairedLabId && r.subjectId === pairedLabId);
          if (!matchesTheory && !matchesLab) return false;
        }

        if (selectedCategory === LAB_FILTER) {
          return Boolean(
            (r.subjectId && subjectMap.get(r.subjectId) && isLabSubjectEntry(subjectMap.get(r.subjectId)!)) ||
              (activePairedLab && r.subjectId === activePairedLab.id)
          );
        }
        if (selectedCategory !== 'All' && r.category !== selectedCategory) return false;
        return true;
      })
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  }, [
    resources,
    openBoxId,
    selectedCategory,
    subjectMap,
    bookmarkSet,
    standaloneLabIds,
    labForTheoryMap,
    activePairedLab,
  ]);

  const filteredDocs = useMemo(() => {
    if (smartMode && smartScores) {
      return [...folderDocs]
        .filter((r) => typeof smartScores[r.id] === 'number')
        .sort((a, b) => (smartScores[b.id] ?? 0) - (smartScores[a.id] ?? 0));
    }
    const q = search.trim().toLowerCase();
    if (!q) return folderDocs;
    return folderDocs.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
    );
  }, [folderDocs, search, smartMode, smartScores]);

  // Inside a theory subject when viewing "All", separate class docs and lab docs cleanly
  const shouldSplitLabSection =
    isOpenTheorySubject && selectedCategory === 'All' && !smartMode;
  const classDocs = useMemo(
    () =>
      shouldSplitLabSection
        ? filteredDocs.filter((r) => !(activePairedLab && r.subjectId === activePairedLab.id))
        : filteredDocs,
    [shouldSplitLabSection, filteredDocs, activePairedLab]
  );
  const labDocs = useMemo(
    () =>
      shouldSplitLabSection && activePairedLab
        ? filteredDocs.filter((r) => r.subjectId === activePairedLab.id)
        : [],
    [shouldSplitLabSection, filteredDocs, activePairedLab]
  );

  const selectBox = (id: string) => {
    setOpenBoxId(id);
    setSelectedCategory('All');
    setSearch('');
    setSmartScores(null);
    setSmartError('');
  };

  async function runSmartSearch() {
    const q = search.trim();
    if (!q) {
      setSmartError('Type a topic or phrase to run Smart Search.');
      return;
    }
    if (folderDocs.length === 0) {
      setSmartScores({});
      return;
    }
    setSmartLoading(true);
    setSmartError('');
    try {
      const resp = await fetch('/api/gemini/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          items: folderDocs.slice(0, 60).map((r) => ({
            id: r.id,
            text: `${r.title} ${r.category} ${r.notes}`.trim(),
          })),
        }),
      });
      const data = (await resp.json()) as {
        results?: Array<{ id: string; score: number }>;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || `Smart search failed (${resp.status})`);
      }
      const nextScores: Record<string, number> = {};
      for (const item of data.results ?? []) {
        nextScores[item.id] = item.score;
      }
      setSmartScores(nextScores);
    } catch (err) {
      setSmartScores(null);
      setSmartError(err instanceof Error ? err.message : 'Unable to run Smart Search.');
    } finally {
      setSmartLoading(false);
    }
  }

  function openAddModal(targetSubjectId: string, asLab = false) {
    setNewSubjectId(targetSubjectId);
    setNewIsLab(asLab);
    setFormError('');
    setShowAdd(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    if (newTitle.trim().length < 2) {
      setFormError('Title must be at least 2 characters.');
      return;
    }
    if (!isSafeResourceUrl(newUrl)) {
      setFormError('Enter a valid https:// or http:// link.');
      return;
    }
    const pairedLab =
      newSubjectId !== GENERAL_FOLDER_ID ? labForTheoryMap.get(newSubjectId) : undefined;
    const resolvedSubjectId =
      newSubjectId === GENERAL_FOLDER_ID
        ? ''
        : newIsLab && pairedLab
        ? pairedLab.id
        : newSubjectId;

    await onAddResource({
      subjectId: resolvedSubjectId,
      category: newCategory,
      title: newTitle.trim(),
      url: newUrl.trim(),
      notes: newNotes.trim(),
    });
    setNewTitle('');
    setNewUrl('');
    setNewNotes('');
    setNewIsLab(false);
    setShowAdd(false);
  }

  const getDisplaySubjectLabel = (r: SubjectResource) => {
    if (!r.subjectId) return 'General';
    const sub = subjectMap.get(r.subjectId);
    if (!sub) return 'General';
    const parent = parentTheoryForLabMap.get(sub.id);
    if (parent) return `${parent.name} · Lab`;
    return sub.name;
  };

  const renderResourceRow = (item: SubjectResource, idx: number) => {
    const Icon = CATEGORY_ICON[item.category] ?? FileText;
    const safeHref = isSafeResourceUrl(item.url) ? item.url : '#';
    const preview = getResourcePreviewInfo(item.url);
    const canPreview = preview.kind !== 'none';
    const isSaved = bookmarkSet.has(item.id);
    const displaySubName = getDisplaySubjectLabel(item);
    const addedAgo = formatAddedAgo(item.createdAtMs);
    const showSubjectChip =
      openBoxId === SAVED_FOLDER_ID || openBoxId === LATEST_FOLDER_ID || standaloneLabIds.has(item.subjectId);
    const itemIsLab = isResourceLab(item);

    return (
      <li
        key={item.id}
        className="p-4 sm:px-5 sm:py-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-colors hover:bg-white/[0.02]"
        style={{ borderTop: idx > 0 ? '1px solid var(--line)' : 'none' }}
      >
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          {preview.thumbnailUrl ? (
            <button
              type="button"
              onClick={() => setPreviewItem({ item, info: preview })}
              aria-label={`Preview ${item.title}`}
              className="relative w-28 h-16 rounded-2xl overflow-hidden shrink-0 group cursor-pointer"
              style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
            >
              <img
                src={preview.thumbnailUrl}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-90 group-hover:opacity-100"
              />
              {preview.kind === 'youtube' && (
                <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center"
                    style={{ background: 'var(--grad)', color: 'var(--on)' }}
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (canPreview) setPreviewItem({ item, info: preview });
              }}
              className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 cursor-pointer"
              style={{ background: 'var(--well)', border: '1px solid var(--line)' }}
            >
              {itemIsLab ? (
                <FlaskConical className="w-5 h-5" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
              ) : (
                <Icon className="w-5 h-5" style={{ color: 'var(--sun)' }} aria-hidden="true" />
              )}
            </button>
          )}

          <div className="min-w-0 flex-1">
            <div
              className="flex flex-wrap items-center gap-1.5 text-[11.5px]"
              style={{ color: 'var(--mute)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--accent-teal)' }}>
                {item.category}
              </span>
              {showSubjectChip && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium" style={{ color: 'var(--ink)' }}>
                    {displaySubName}
                  </span>
                </>
              )}
              {itemIsLab && !showSubjectChip && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold" style={{ color: 'var(--sun)' }}>
                    Lab
                  </span>
                </>
              )}
              {canPreview && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase" style={{ color: 'var(--sun)' }}>
                    {preview.kind}
                  </span>
                </>
              )}
              {addedAgo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{addedAgo}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{item.addedByName}</span>
              {smartMode && smartScores && typeof smartScores[item.id] === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold" style={{ color: 'var(--sun)' }}>
                    {Math.max(0, Math.min(100, Math.round(smartScores[item.id] * 100)))}% match
                  </span>
                </>
              )}
            </div>
            {canPreview ? (
              <button
                type="button"
                onClick={() => setPreviewItem({ item, info: preview })}
                className="text-[15px] font-semibold mt-1 text-left leading-snug max-w-full block cursor-pointer hover:underline"
                style={{ color: 'var(--ink)' }}
              >
                {item.title}
              </button>
            ) : (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[15px] font-semibold mt-1 leading-snug inline-flex items-center gap-1.5 max-w-full hover:underline"
                style={{ color: 'var(--ink)' }}
              >
                <span>{item.title}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-60" />
              </a>
            )}
            {item.notes && (
              <p className="text-[12.5px] mt-0.5 leading-snug line-clamp-2" style={{ color: 'var(--mute)' }}>
                {item.notes}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
          {canPreview && (
            <button
              type="button"
              onClick={() => setPreviewItem({ item, info: preview })}
              className="f-btn !min-h-[38px] !px-3.5 text-xs"
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              {preview.kind === 'pdf' ? 'View PDF' : 'Preview'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleBookmark(item.id)}
            aria-label={isSaved ? `Remove bookmark for ${item.title}` : `Bookmark ${item.title}`}
            aria-pressed={isSaved}
            className="p-2.5 rounded-xl cursor-pointer"
            style={{
              background: 'var(--well)',
              color: isSaved ? 'var(--sun)' : 'var(--mute)',
              border: `1px solid ${isSaved ? 'var(--sun)' : 'var(--line)'}`,
            }}
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>
          {canUploadResources && (
            <button
              type="button"
              onClick={() => onDeleteResource(item.id)}
              aria-label={`Remove ${item.title}`}
              className="p-2.5 rounded-xl cursor-pointer"
              style={{ background: 'var(--well)', color: 'var(--mute)' }}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </li>
    );
  };

  const activePreviewSaved = previewItem ? bookmarkSet.has(previewItem.item.id) : false;
  const activeDownload = previewItem
    ? getResourceDownloadInfo(previewItem.item.url, previewItem.item.title)
    : null;
  const modalSelectedPairedLab =
    newSubjectId !== GENERAL_FOLDER_ID ? labForTheoryMap.get(newSubjectId) : undefined;

  return (
    <div className="space-y-3 lg:space-y-0 lg:h-full lg:min-h-0 lg:flex lg:flex-col lg:gap-3">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3 min-w-0">
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight leading-none whitespace-nowrap"
            style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
          >
            Notes
          </h1>
          <p className="text-xs sm:text-[13px] truncate" style={{ color: 'var(--mute)' }}>
            General stays open, Latest shows new uploads first, and labs live inside their subject.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAnalyzerOpen(true)}
            className="f-btn !min-h-[40px] !px-4 text-[13px]"
          >
            <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
            Analyze File
          </button>
          {canUploadResources && (
            <button
              type="button"
              onClick={() => {
                if (
                  openBoxId !== SAVED_FOLDER_ID &&
                  openBoxId !== LATEST_FOLDER_ID
                ) {
                  openAddModal(openBoxId, selectedCategory === LAB_FILTER);
                } else {
                  openAddModal(GENERAL_FOLDER_ID, false);
                }
              }}
              className="f-btn f-btn-hot !min-h-[40px] !px-4 text-[13px]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Resource
            </button>
          )}
        </div>
      </div>

      {/* Bigger Top Horizontal Toggle Boxes (No separate duplicate Lab subject buttons) */}
      <div
        role="tablist"
        aria-label="Note folders"
        className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto pb-1 shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={openBoxId === GENERAL_FOLDER_ID}
          onClick={() => selectBox(GENERAL_FOLDER_ID)}
          className="min-h-[46px] px-4 sm:px-5 py-2.5 rounded-2xl text-[13.5px] sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-2"
          style={{
            background: openBoxId === GENERAL_FOLDER_ID ? 'var(--grad)' : 'var(--card)',
            color: openBoxId === GENERAL_FOLDER_ID ? 'var(--on)' : 'var(--ink)',
            border:
              openBoxId === GENERAL_FOLDER_ID
                ? '1px solid transparent'
                : '1px solid var(--line)',
          }}
        >
          General
          <span className="opacity-75 font-mono text-xs tabular-nums">
            {countByFolder.get(GENERAL_FOLDER_ID) ?? 0}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={openBoxId === LATEST_FOLDER_ID}
          onClick={() => selectBox(LATEST_FOLDER_ID)}
          className="min-h-[46px] px-4 sm:px-5 py-2.5 rounded-2xl text-[13.5px] sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-2"
          style={{
            background: openBoxId === LATEST_FOLDER_ID ? 'var(--grad)' : 'var(--card)',
            color: openBoxId === LATEST_FOLDER_ID ? 'var(--on)' : 'var(--accent-teal)',
            border:
              openBoxId === LATEST_FOLDER_ID
                ? '1px solid transparent'
                : '1px solid var(--line)',
          }}
        >
          <Clock className="w-4 h-4" aria-hidden="true" />
          Latest
          <span className="opacity-75 font-mono text-xs tabular-nums">
            {countByFolder.get(LATEST_FOLDER_ID) ?? 0}
          </span>
        </button>

        {theorySubjects.map((sub) => {
          const active = openBoxId === sub.id;
          const count = countByFolder.get(sub.id) ?? 0;
          const hasLab = labForTheoryMap.has(sub.id);
          return (
            <button
              key={sub.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectBox(sub.id)}
              className="min-h-[46px] px-4 sm:px-5 py-2.5 rounded-2xl text-[13.5px] sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-2"
              style={{
                background: active ? 'var(--grad)' : 'var(--card)',
                color: active ? 'var(--on)' : 'var(--mute)',
                border: active ? '1px solid transparent' : '1px solid var(--line)',
              }}
            >
              {sub.name}
              {hasLab && (
                <FlaskConical
                  className="w-3.5 h-3.5 opacity-65 shrink-0"
                  aria-label="Includes lab section"
                />
              )}
              {count > 0 && (
                <span className="opacity-75 font-mono text-xs tabular-nums">{count}</span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          role="tab"
          aria-selected={openBoxId === SAVED_FOLDER_ID}
          onClick={() => selectBox(SAVED_FOLDER_ID)}
          className="min-h-[46px] px-4 sm:px-5 py-2.5 rounded-2xl text-[13.5px] sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-2 ml-auto"
          style={{
            background: openBoxId === SAVED_FOLDER_ID ? 'var(--grad)' : 'var(--card)',
            color: openBoxId === SAVED_FOLDER_ID ? 'var(--on)' : 'var(--sun)',
            border:
              openBoxId === SAVED_FOLDER_ID
                ? '1px solid transparent'
                : '1px solid var(--line)',
          }}
        >
          <Bookmark className="w-4 h-4 fill-current" aria-hidden="true" />
          Saved ({savedCount})
        </button>
      </div>

      {/* Add Resource Modal Overlay */}
      <AnimatePresence>
        {showAdd && canUploadResources && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAdd(false)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmit}
              className="f-card w-full max-w-xl space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold" style={{ color: 'var(--ink)' }}>
                  Add Study Material
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  aria-label="Close form"
                  className="p-2 rounded-xl cursor-pointer"
                  style={{ color: 'var(--mute)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium" style={{ color: 'var(--mute)' }}>
                  Subject
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewSubjectId(GENERAL_FOLDER_ID);
                      setNewIsLab(false);
                    }}
                    className="px-4 py-2 text-xs rounded-xl font-semibold cursor-pointer"
                    style={{
                      background:
                        newSubjectId === GENERAL_FOLDER_ID ? 'var(--grad)' : 'var(--well)',
                      color:
                        newSubjectId === GENERAL_FOLDER_ID ? 'var(--on)' : 'var(--mute)',
                    }}
                  >
                    General
                  </button>
                  {theorySubjects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setNewSubjectId(s.id);
                        if (!labForTheoryMap.has(s.id)) setNewIsLab(false);
                      }}
                      className="px-4 py-2 text-xs rounded-xl font-semibold cursor-pointer"
                      style={{
                        background: newSubjectId === s.id ? 'var(--grad)' : 'var(--well)',
                        color: newSubjectId === s.id ? 'var(--on)' : 'var(--mute)',
                      }}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>

              {modalSelectedPairedLab && (
                <div className="space-y-2">
                  <span className="block text-xs font-medium" style={{ color: 'var(--mute)' }}>
                    Section
                  </span>
                  <div className="f-seg w-full max-w-xs">
                    <button
                      type="button"
                      aria-pressed={!newIsLab}
                      onClick={() => setNewIsLab(false)}
                      className="flex-1"
                    >
                      Class
                    </button>
                    <button
                      type="button"
                      aria-pressed={newIsLab}
                      onClick={() => setNewIsLab(true)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5"
                    >
                      <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                      Lab
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <span className="block text-xs font-medium" style={{ color: 'var(--mute)' }}>
                  Type
                </span>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCategory(c)}
                      className="px-3.5 py-2 text-xs rounded-xl font-semibold cursor-pointer"
                      style={{
                        background: newCategory === c ? 'var(--well)' : 'transparent',
                        color: newCategory === c ? 'var(--ink)' : 'var(--mute)',
                        border: `1px solid ${newCategory === c ? 'var(--sun)' : 'var(--line)'}`,
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  maxLength={140}
                  required
                  placeholder={newIsLab ? 'Title (e.g. Lab Manual 1)' : 'Title (e.g. Unit 3 Notes)'}
                  className="f-input text-sm"
                />
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  maxLength={1000}
                  required
                  placeholder="https://drive.google.com/... or YouTube"
                  className="f-input text-sm font-mono"
                />
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  maxLength={500}
                  placeholder="Short description (optional)"
                  className="f-input md:col-span-2 text-sm"
                />
              </div>

              {formError && (
                <p className="text-xs font-medium" style={{ color: 'var(--hot)' }} role="alert">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowAdd(false)} className="f-btn text-sm">
                  Cancel
                </button>
                <button type="submit" className="f-btn f-btn-hot text-sm">
                  Save Resource
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Open Folder View */}
      <section
        className="f-card p-0 overflow-hidden lg:flex-1 lg:min-h-0 lg:flex lg:flex-col"
        aria-label={`${openBoxMeta.title} documents`}
      >
        <div
          className="p-4 sm:px-5 sm:py-4 space-y-3 shrink-0"
          style={{ borderBottom: '1px solid var(--line)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-bold truncate" style={{ color: 'var(--ink)' }}>
                {openBoxMeta.title}
              </h2>
              <p className="text-[13px] truncate" style={{ color: 'var(--mute)' }}>
                {openBoxMeta.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (smartScores) setSmartScores(null);
                  if (smartError) setSmartError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && smartMode) {
                    e.preventDefault();
                    void runSmartSearch();
                  }
                }}
                placeholder={smartMode ? 'Ask by meaning...' : 'Search in this section...'}
                aria-label="Search folder documents"
                className="f-input !min-h-[40px] !py-2 !text-[13px] flex-1 sm:w-60"
              />
              <button
                type="button"
                onClick={() => {
                  const next = !smartMode;
                  setSmartMode(next);
                  setSmartError('');
                  if (!next) {
                    setSmartScores(null);
                  } else if (search.trim()) {
                    void runSmartSearch();
                  }
                }}
                aria-pressed={smartMode}
                title="Rank results by meaning using Smart Search"
                className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                style={{
                  background: smartMode ? 'var(--grad)' : 'var(--well)',
                  color: smartMode ? 'var(--on)' : 'var(--mute)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Smart
              </button>
              {smartMode && (
                <button
                  type="button"
                  disabled={smartLoading || !search.trim()}
                  onClick={() => void runSmartSearch()}
                  className="f-btn f-btn-hot !min-h-[40px] !px-3.5 text-xs shrink-0"
                >
                  {smartLoading ? '...' : 'Rank'}
                </button>
              )}
            </div>
          </div>

          {smartError && (
            <p className="text-xs" style={{ color: 'var(--hot)' }} role="alert">
              {smartError}
            </p>
          )}

          {/* Bigger Category Toggle Boxes */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {(
              [
                'All',
                ...(activePairedLab || openBoxId === LATEST_FOLDER_ID || openBoxId === GENERAL_FOLDER_ID
                  ? [LAB_FILTER]
                  : []),
                ...CATEGORIES,
              ] as CategoryFilter[]
            ).map((cat) => {
              const active = selectedCategory === cat;
              const isLabChip = cat === LAB_FILTER;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSmartScores(null);
                  }}
                  className="min-h-[38px] px-4 py-1.5 text-[13px] font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5"
                  style={{
                    background: active ? 'var(--well)' : 'transparent',
                    color: active
                      ? isLabChip
                        ? 'var(--accent-teal)'
                        : 'var(--ink)'
                      : 'var(--mute)',
                    border: `1px solid ${
                      active
                        ? isLabChip
                          ? 'var(--accent-teal)'
                          : 'var(--sun)'
                        : 'var(--line)'
                    }`,
                  }}
                >
                  {isLabChip && <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />}
                  {isLabChip ? 'Lab' : cat}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
          {/* General Section Built-in Info Hub (Calendar, Attendance, Notices) */}
          {openBoxId === GENERAL_FOLDER_ID && (
            <div
              className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-3.5"
              style={{
                borderBottom: '1px solid var(--line)',
                background: 'color-mix(in srgb, var(--well) 45%, transparent)',
              }}
            >
              {/* Academic Calendar */}
              <div
                className="rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
                style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
              >
                <div className="flex items-start gap-3">
                  <span
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: 'var(--well)', color: 'var(--sun)' }}
                  >
                    <Calendar className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                      Academic Calendar
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                      Official Spring 2027 PDF
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={OFFICIAL_CALENDAR_PDF_PATH}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="f-btn f-btn-hot !min-h-[36px] !px-3.5 text-xs flex-1"
                  >
                    Open PDF
                  </a>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('schedule')}
                      className="f-btn !min-h-[36px] !px-3.5 text-xs"
                    >
                      Schedule
                    </button>
                  )}
                </div>
              </div>

              {/* Attendance Summary */}
              <div
                className="rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
                style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ background: 'var(--well)', color: 'var(--accent-teal)' }}
                    >
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                        Attendance
                      </p>
                      <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--mute)' }}>
                        {attendanceStats
                          ? `${attendanceStats.present}/${attendanceStats.totalConducted} attended`
                          : 'Track your classes'}
                      </p>
                    </div>
                  </div>
                  {attendanceStats && attendanceStats.totalConducted > 0 && (
                    <span
                      className="text-2xl font-bold tabular-nums leading-none"
                      style={{
                        fontFamily: 'var(--num)',
                        color:
                          attendanceStats.percentage >= 75
                            ? 'var(--accent-teal)'
                            : 'var(--hot)',
                      }}
                    >
                      {attendanceStats.percentage.toFixed(0)}%
                    </span>
                  )}
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('attendance')}
                    className="f-btn !min-h-[36px] !px-3.5 text-xs w-full"
                  >
                    Open Attendance
                  </button>
                )}
              </div>

              {/* Latest Notices / Announcements */}
              <div
                className="rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5"
                style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-sm font-semibold inline-flex items-center gap-1.5"
                    style={{ color: 'var(--ink)' }}
                  >
                    <Bell className="w-4 h-4" style={{ color: 'var(--sun)' }} aria-hidden="true" />
                    Notices
                  </span>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('announcements')}
                      className="text-xs font-semibold cursor-pointer"
                      style={{ color: 'var(--sun)' }}
                    >
                      View all
                    </button>
                  )}
                </div>
                {recentNotices.length === 0 ? (
                  <p className="text-xs" style={{ color: 'var(--mute)' }}>
                    No class notices posted yet.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {recentNotices.map((n) => (
                      <li
                        key={n.id}
                        className="text-xs truncate"
                        style={{ color: 'var(--ink)' }}
                        title={n.title}
                      >
                        <span
                          className="font-semibold mr-1.5"
                          style={{ color: n.priority === 'urgent' ? 'var(--hot)' : 'var(--mute)' }}
                        >
                          ·
                        </span>
                        {n.title}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Documents Content */}
          {shouldSplitLabSection ? (
            <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
              {/* Theory Class Materials */}
              <div>
                {classDocs.length === 0 ? (
                  <div className="p-8 text-center space-y-1.5">
                    <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                      No class notes in {openBoxMeta.title} yet
                    </p>
                    <p className="text-xs" style={{ color: 'var(--mute)' }}>
                      Your CR or Admin can upload PDFs, PYQs, slides, and links above.
                    </p>
                  </div>
                ) : (
                  <ul>{classDocs.map(renderResourceRow)}</ul>
                )}
              </div>

              {/* Dedicated Lab Section inside parent Subject */}
              {activePairedLab && (
                <div style={{ background: 'color-mix(in srgb, var(--well) 32%, transparent)' }}>
                  <div
                    className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2"
                    style={{ borderBottom: '1px solid var(--line)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                        style={{ background: 'var(--well)', color: 'var(--accent-teal)' }}
                      >
                        <FlaskConical className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold leading-tight" style={{ color: 'var(--ink)' }}>
                          {activePairedLab.name}
                        </h3>
                        <p className="text-[11.5px]" style={{ color: 'var(--mute)' }}>
                          {labDocs.length === 0
                            ? 'Lab manuals, records & practical files'
                            : `${labDocs.length} lab file${labDocs.length === 1 ? '' : 's'} · newest first`}
                        </p>
                      </div>
                    </div>
                    {canUploadResources && activeTheorySubject && (
                      <button
                        type="button"
                        onClick={() => openAddModal(activeTheorySubject.id, true)}
                        className="f-btn !min-h-[34px] !px-3 text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add Lab File
                      </button>
                    )}
                  </div>
                  {labDocs.length === 0 ? (
                    <div className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                      No lab manuals or files added for {activePairedLab.name} yet.
                    </div>
                  ) : (
                    <ul>{labDocs.map(renderResourceRow)}</ul>
                  )}
                </div>
              )}
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                {openBoxId === SAVED_FOLDER_ID
                  ? 'No saved notes yet'
                  : openBoxId === LATEST_FOLDER_ID
                  ? 'No uploaded documents yet'
                  : 'No files in this section yet'}
              </p>
              <p className="text-xs" style={{ color: 'var(--mute)' }}>
                {openBoxId === SAVED_FOLDER_ID
                  ? 'Tap the bookmark icon on any document to keep it here.'
                  : 'Your CR or Admin can add PDFs, slides, and links above.'}
              </p>
            </div>
          ) : (
            <ul>{filteredDocs.map(renderResourceRow)}</ul>
          )}
        </div>
      </section>

      {/* In-App Preview Modal */}
      {previewItem && previewItem.info.embedUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Previewing ${previewItem.item.title}`}
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="f-card p-0 w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>
                  {previewItem.item.title}
                </p>
                <p className="text-[11px]" style={{ color: 'var(--mute)' }}>
                  <span style={{ color: 'var(--accent-teal)' }}>
                    {getDisplaySubjectLabel(previewItem.item)}
                  </span>
                  {' · '}
                  <span>{previewItem.item.category}</span>
                  {' · '}
                  <span className="uppercase" style={{ color: 'var(--sun)' }}>
                    {previewItem.info.kind}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleBookmark(previewItem.item.id)}
                  aria-pressed={activePreviewSaved}
                  className="f-btn !min-h-[34px] !px-3 text-xs"
                  style={{ color: activePreviewSaved ? 'var(--sun)' : 'var(--ink)' }}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${activePreviewSaved ? 'fill-current' : ''}`} />
                  {activePreviewSaved ? 'Saved' : 'Save'}
                </button>
                {activeDownload &&
                  (previewItem.info.kind === 'pdf' || previewItem.info.kind === 'image') && (
                    <a
                      href={activeDownload.url}
                      download={activeDownload.canUseDownloadAttr ? activeDownload.filename : undefined}
                      target={activeDownload.canUseDownloadAttr ? undefined : '_blank'}
                      rel="noopener noreferrer"
                      className="f-btn f-btn-hot !min-h-[34px] !px-3 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  )}
                <a
                  href={isSafeResourceUrl(previewItem.item.url) ? previewItem.item.url : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="f-btn !min-h-[34px] !px-3 text-xs"
                >
                  Open tab
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Close preview"
                  className="p-1.5 rounded-xl cursor-pointer"
                  style={{ color: 'var(--mute)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div
              className="flex-1 flex items-center justify-center min-h-[420px]"
              style={{ background: 'var(--bg)' }}
            >
              {previewItem.info.kind === 'image' ? (
                <img
                  src={previewItem.info.embedUrl}
                  alt={previewItem.item.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[75vh] max-w-full object-contain"
                />
              ) : previewItem.info.kind === 'youtube' ? (
                <div className="w-full aspect-video max-h-[72vh]">
                  <iframe
                    src={previewItem.info.embedUrl}
                    title={previewItem.item.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                <iframe
                  src={previewItem.info.embedUrl}
                  title={previewItem.item.title}
                  className="w-full h-[74vh] border-0 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <DocAnalyzerModal open={analyzerOpen} onClose={() => setAnalyzerOpen(false)} />
    </div>
  );
}
