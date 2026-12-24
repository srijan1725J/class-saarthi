import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Link2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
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

const FOLDER_WASH: Record<string, { border: string; bg: string; icon: string; count: string }> = {
  teal: { border: 'border-[#4CC9B8]/30 hover:border-[#4CC9B8]/65', bg: 'from-[#4CC9B8]/[0.16] via-[#131826]/85 to-[#0D111C]/92', icon: 'bg-[#4CC9B8]/22 text-[#89EFE0]', count: 'text-[#89EFE0]' },
  amber: { border: 'border-[#F2A65A]/30 hover:border-[#F2A65A]/65', bg: 'from-[#F2A65A]/[0.16] via-[#131826]/85 to-[#0D111C]/92', icon: 'bg-[#F2A65A]/22 text-[#FFD09B]', count: 'text-[#FFD09B]' },
  violet: { border: 'border-[#A892F2]/30 hover:border-[#A892F2]/65', bg: 'from-[#A892F2]/[0.17] via-[#131826]/85 to-[#0D111C]/92', icon: 'bg-[#A892F2]/22 text-[#D6CCFF]', count: 'text-[#D6CCFF]' },
  blue: { border: 'border-[#76A9FA]/30 hover:border-[#76A9FA]/65', bg: 'from-[#76A9FA]/[0.17] via-[#131826]/85 to-[#0D111C]/92', icon: 'bg-[#76A9FA]/22 text-[#BDD7FF]', count: 'text-[#BDD7FF]' },
  rose: { border: 'border-[#F28298]/30 hover:border-[#F28298]/65', bg: 'from-[#F28298]/[0.16] via-[#131826]/85 to-[#0D111C]/92', icon: 'bg-[#F28298]/22 text-[#FFBAC8]', count: 'text-[#FFBAC8]' },
  emerald: { border: 'border-[#5AD39A]/30 hover:border-[#5AD39A]/65', bg: 'from-[#5AD39A]/[0.16] via-[#131826]/85 to-[#0D111C]/92', icon: 'bg-[#5AD39A]/22 text-[#A2F0C8]', count: 'text-[#A2F0C8]' },
  slate: { border: 'border-white/[0.14] hover:border-white/[0.32]', bg: 'from-white/[0.1] via-[#131826]/85 to-[#0D111C]/92', icon: 'bg-white/[0.12] text-[#E5E7F0]', count: 'text-[#CFD2DF]' },
};

const MISC_FOLDER_ID = '__misc__';
const SAVED_FOLDER_ID = '__saved__';

export function DocumentsView({
  subjects,
  resources,
  canUploadResources,
  bookmarkedIds,
  onToggleBookmark,
  onAddResource,
  onDeleteResource,
}: DocumentsViewProps) {
  // null = show subject folder boxes; string = open that box's documents
  const [openBoxId, setOpenBoxId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<'All' | ResourceCategory>('All');
  const [search, setSearch] = useState('');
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
  const [newSubjectId, setNewSubjectId] = useState(subjects[0]?.id || MISC_FOLDER_ID);
  const [newCategory, setNewCategory] = useState<ResourceCategory>('Class Notes');
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [formError, setFormError] = useState('');

  const bookmarkSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const countBySubject = useMemo(() => {
    const map = new Map<string, number>();
    let miscCount = 0;
    for (const r of resources) {
      if (r.subjectId && subjectMap.has(r.subjectId)) {
        map.set(r.subjectId, (map.get(r.subjectId) ?? 0) + 1);
      } else {
        miscCount += 1;
      }
    }
    map.set(MISC_FOLDER_ID, miscCount);
    return map;
  }, [resources, subjectMap]);

  const savedCount = useMemo(
    () => resources.filter((r) => bookmarkSet.has(r.id)).length,
    [resources, bookmarkSet]
  );

  const openBoxMeta = useMemo(() => {
    if (!openBoxId) return null;
    if (openBoxId === MISC_FOLDER_ID) {
      return { title: 'Miscellaneous', subtitle: 'General guides, calendars, and shared class links.' };
    }
    if (openBoxId === SAVED_FOLDER_ID) {
      return { title: 'Saved Notes', subtitle: 'Your bookmarked PDFs, videos, and links.' };
    }
    const sub = subjectMap.get(openBoxId);
    return {
      title: sub?.name ?? 'Subject Folder',
      subtitle: sub?.faculty ? `Faculty: ${sub.faculty}` : 'Class notes, PYQs, and study links.',
    };
  }, [openBoxId, subjectMap]);

  const filteredDocs = useMemo(() => {
    if (!openBoxId) return [];
    const q = search.trim().toLowerCase();
    return resources.filter((r) => {
      if (openBoxId === SAVED_FOLDER_ID) {
        if (!bookmarkSet.has(r.id)) return false;
      } else if (openBoxId === MISC_FOLDER_ID) {
        if (r.subjectId && subjectMap.has(r.subjectId)) return false;
      } else {
        if (r.subjectId !== openBoxId) return false;
      }
      if (selectedCategory !== 'All' && r.category !== selectedCategory) return false;
      if (q) {
        return (
          r.title.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [resources, openBoxId, selectedCategory, search, subjectMap, bookmarkSet]);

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
    await onAddResource({
      subjectId: newSubjectId === MISC_FOLDER_ID ? '' : newSubjectId,
      category: newCategory,
      title: newTitle.trim(),
      url: newUrl.trim(),
      notes: newNotes.trim(),
    });
    setNewTitle('');
    setNewUrl('');
    setNewNotes('');
    setShowAdd(false);
  }

  const activePreviewSaved = previewItem ? bookmarkSet.has(previewItem.item.id) : false;
  const activeDownload = previewItem
    ? getResourceDownloadInfo(previewItem.item.url, previewItem.item.title)
    : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            className="text-3xl sm:text-4xl font-normal italic text-[#F7F4EF] tracking-tight leading-tight"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Notes Library.
          </h1>
          <p className="text-xs sm:text-sm text-[#9398AC] mt-1">
            {openBoxId
              ? 'Open any PDF, video, or image right here, save favorites, or download.'
              : 'Pick a subject box below to open its notes, PYQs, and study links.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {openBoxId !== SAVED_FOLDER_ID && (
            <button
              type="button"
              onClick={() => {
                setOpenBoxId(SAVED_FOLDER_ID);
                setSelectedCategory('All');
                setSearch('');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#F2A65A]/15 border border-[#F2A65A]/35 text-[#F2A65A] rounded-xl hover:bg-[#F2A65A]/25 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              Saved ({savedCount})
            </button>
          )}
          {canUploadResources && (
            <button
              type="button"
              onClick={() => {
                if (openBoxId && openBoxId !== SAVED_FOLDER_ID) setNewSubjectId(openBoxId);
                setShowAdd((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#4CC9B8] text-[#071312] rounded-xl hover:bg-[#5FD6C6] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Resource
            </button>
          )}
        </div>
      </div>

      {/* Add Resource Panel (Button Pickers, No Dropdowns, No Subject Codes) */}
      <AnimatePresence initial={false}>
        {showAdd && canUploadResources && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleSubmit}
            className="overflow-hidden"
          >
            <div className="glass-panel rounded-3xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F7F4EF]">
                  Publish Study Material
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  aria-label="Close form"
                  className="p-1 text-[#9398AC] hover:text-[#F7F4EF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#CFD2DF]">Folder</span>
                <div className="flex flex-wrap gap-1.5">
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setNewSubjectId(s.id)}
                      className={`px-3 py-1.5 text-xs rounded-xl border transition-colors cursor-pointer ${
                        newSubjectId === s.id
                          ? 'bg-[#4CC9B8]/20 border-[#4CC9B8]/60 text-[#F7F4EF] font-medium'
                          : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF]'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setNewSubjectId(MISC_FOLDER_ID)}
                    className={`px-3 py-1.5 text-xs rounded-xl border transition-colors cursor-pointer ${
                      newSubjectId === MISC_FOLDER_ID
                        ? 'bg-[#F2A65A]/20 border-[#F2A65A]/60 text-[#F2A65A] font-medium'
                        : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF]'
                    }`}
                  >
                    Miscellaneous
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#CFD2DF]">Type</span>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCategory(c)}
                      className={`px-3 py-1.5 text-xs rounded-xl border transition-colors cursor-pointer ${
                        newCategory === c
                          ? 'bg-[#A892F2]/20 border-[#A892F2]/60 text-[#F7F4EF] font-medium'
                          : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#9398AC] hover:text-[#F7F4EF]'
                      }`}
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
                  placeholder="Title (e.g. Unit 3 Heat Balance Notes)"
                  className="px-3.5 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                />
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  maxLength={1000}
                  required
                  placeholder="https://drive.google.com/... or YouTube link"
                  className="px-3.5 py-2 text-xs font-mono border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                />
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  maxLength={500}
                  placeholder="Short description (optional)"
                  className="md:col-span-2 px-3.5 py-2 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/80 text-[#F7F4EF]"
                />
              </div>

              {formError && (
                <p className="text-xs font-medium text-[#F87171]" role="alert">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-3.5 py-1.5 text-xs text-[#9398AC] hover:text-[#F7F4EF] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold bg-[#4CC9B8] text-[#071312] rounded-xl hover:bg-[#5FD6C6] cursor-pointer"
                >
                  Save to Folder
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Main View: Subject Boxes Grid OR Opened Folder Documents */}
      <AnimatePresence mode="wait">
        {!openBoxId ? (
          <motion.section
            key="folders-grid"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            aria-label="Subject note boxes"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {subjects.map((sub) => {
              const wash = FOLDER_WASH[sub.colorKey] ?? FOLDER_WASH.teal;
              const docCount = countBySubject.get(sub.id) ?? 0;
              return (
                <motion.button
                  key={sub.id}
                  type="button"
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => {
                    setOpenBoxId(sub.id);
                    setSelectedCategory('All');
                    setSearch('');
                  }}
                  className={`text-left rounded-[26px] p-6 border bg-gradient-to-br flex flex-col justify-between min-h-[168px] transition-colors cursor-pointer ${wash.border} ${wash.bg}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${wash.icon}`}>
                      <FolderOpen className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className={`text-2xl font-normal tabular-nums ${wash.count}`} style={{ fontFamily: 'var(--font-editorial)' }}>
                      {docCount}
                    </span>
                  </div>
                  <div className="mt-5">
                    <h2 className="text-lg font-semibold text-[#F7F4EF] leading-snug">
                      {sub.name}
                    </h2>
                    <p className="text-xs text-[#9398AC] mt-1">
                      {docCount === 0
                        ? 'No files added yet'
                        : `${docCount} document${docCount === 1 ? '' : 's'} · Tap to open`}
                    </p>
                  </div>
                </motion.button>
              );
            })}

            {/* Miscellaneous Box */}
            <motion.button
              type="button"
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.985 }}
              onClick={() => {
                setOpenBoxId(MISC_FOLDER_ID);
                setSelectedCategory('All');
                setSearch('');
              }}
              className="text-left rounded-[26px] p-6 border border-white/[0.15] hover:border-[#F2A65A]/55 bg-gradient-to-br from-[#F2A65A]/[0.12] via-[#131826]/88 to-[#0D111C]/92 flex flex-col justify-between min-h-[168px] transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="w-11 h-11 rounded-2xl bg-[#F2A65A]/20 text-[#FFD09B] flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="text-2xl font-normal tabular-nums text-[#FFD09B]" style={{ fontFamily: 'var(--font-editorial)' }}>
                  {countBySubject.get(MISC_FOLDER_ID) ?? 0}
                </span>
              </div>
              <div className="mt-5">
                <h2 className="text-lg font-semibold text-[#F7F4EF] leading-snug">
                  Miscellaneous
                </h2>
                <p className="text-xs text-[#9398AC] mt-1">
                  Academic calendars, general guides &amp; extra links
                </p>
              </div>
            </motion.button>
          </motion.section>
        ) : (
          <motion.section
            key={`folder-${openBoxId}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="glass-panel rounded-3xl overflow-hidden"
          >
            <div className="p-4 sm:p-5 border-b border-white/[0.08] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setOpenBoxId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs font-medium text-[#F7F4EF] hover:bg-white/[0.12] transition-colors shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    All Boxes
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-[#F7F4EF] truncate">
                      {openBoxMeta?.title}
                    </h2>
                    <p className="text-[11px] text-[#9398AC] truncate">
                      {openBoxMeta?.subtitle}
                    </p>
                  </div>
                </div>

                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search inside this folder..."
                  aria-label="Search folder documents"
                  className="w-full sm:w-56 px-3 py-1.5 text-xs border border-white/[0.1] rounded-xl bg-[#0B0D16]/75 text-[#F7F4EF] placeholder:text-[#8B90A3]"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(['All', ...CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-[#4CC9B8]/18 border-[#4CC9B8]/45 text-[#4CC9B8]'
                        : 'border-white/[0.06] text-[#9398AC] hover:text-[#F7F4EF]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {filteredDocs.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#F7F4EF]">Nothing inside this folder yet</p>
                <p className="text-xs text-[#9398AC]">
                  {openBoxId === SAVED_FOLDER_ID
                    ? 'Tap the bookmark icon on any document to save it here.'
                    : 'Your CR or Admin can add PDFs, slides, and links to this box.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {filteredDocs.map((item) => {
                  const Icon = CATEGORY_ICON[item.category] ?? FileText;
                  const safeHref = isSafeResourceUrl(item.url) ? item.url : '#';
                  const preview = getResourcePreviewInfo(item.url);
                  const canPreview = preview.kind !== 'none';
                  const isSaved = bookmarkSet.has(item.id);
                  const subName =
                    item.subjectId && subjectMap.get(item.subjectId)?.name
                      ? subjectMap.get(item.subjectId)!.name
                      : 'Miscellaneous';

                  return (
                    <li
                      key={item.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {preview.thumbnailUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewItem({ item, info: preview })}
                            aria-label={`Preview ${item.title}`}
                            className="relative w-24 h-14 rounded-xl overflow-hidden border border-white/[0.1] shrink-0 bg-[#0B0D16] group cursor-pointer"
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
                                <span className="w-7 h-7 rounded-full bg-[#F2A65A] text-[#141008] flex items-center justify-center">
                                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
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
                            className="w-10 h-10 rounded-xl bg-[#0B0D16]/80 border border-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Icon className="w-4 h-4 text-[#F2A65A]" aria-hidden="true" />
                          </button>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8B90A3]">
                            <span className="text-[#4CC9B8] font-medium">{item.category}</span>
                            {openBoxId === SAVED_FOLDER_ID && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{subName}</span>
                              </>
                            )}
                            {canPreview && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="uppercase text-[#F2A65A]">{preview.kind}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{item.addedByName}</span>
                          </div>
                          {canPreview ? (
                            <button
                              type="button"
                              onClick={() => setPreviewItem({ item, info: preview })}
                              className="text-sm font-semibold text-[#F7F4EF] hover:text-[#4CC9B8] transition-colors mt-0.5 text-left truncate max-w-full block cursor-pointer"
                            >
                              {item.title}
                            </button>
                          ) : (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-semibold text-[#F7F4EF] hover:text-[#4CC9B8] transition-colors mt-0.5 inline-flex items-center gap-1.5 max-w-full"
                            >
                              <span className="truncate">{item.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                            </a>
                          )}
                          {item.notes && (
                            <p className="text-xs text-[#9398AC] mt-0.5 line-clamp-1">{item.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                        {canPreview && (
                          <button
                            type="button"
                            onClick={() => setPreviewItem({ item, info: preview })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-[#0B0D16]/75 border border-white/[0.08] text-[#F7F4EF] rounded-xl hover:border-[#4CC9B8]/60 hover:text-[#4CC9B8] whitespace-nowrap cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            {preview.kind === 'pdf' ? 'View PDF' : 'Preview'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(item.id)}
                          aria-label={isSaved ? `Remove bookmark for ${item.title}` : `Bookmark ${item.title}`}
                          aria-pressed={isSaved}
                          className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
                            isSaved
                              ? 'bg-[#F2A65A]/15 border-[#F2A65A]/45 text-[#F2A65A]'
                              : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#8B90A3] hover:text-[#F2A65A]'
                          }`}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                        </button>
                        {canUploadResources && (
                          <button
                            type="button"
                            onClick={() => onDeleteResource(item.id)}
                            aria-label={`Remove ${item.title}`}
                            className="p-1.5 text-[#8B90A3] hover:text-[#F87171] hover:bg-[#F87171]/10 rounded-xl cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </motion.section>
        )}
      </AnimatePresence>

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
            className="w-full max-w-4xl glass-panel-strong rounded-3xl overflow-hidden flex flex-col max-h-[90vh] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#F7F4EF] truncate">
                  {previewItem.item.title}
                </p>
                <p className="text-[11px] text-[#8B90A3]">
                  <span className="text-[#4CC9B8]">
                    {subjectMap.get(previewItem.item.subjectId)?.name ?? 'Miscellaneous'}
                  </span>
                  {' · '}
                  <span>{previewItem.item.category}</span>
                  {' · '}
                  <span className="uppercase text-[#F2A65A]">{previewItem.info.kind}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleBookmark(previewItem.item.id)}
                  aria-pressed={activePreviewSaved}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl border whitespace-nowrap cursor-pointer ${
                    activePreviewSaved
                      ? 'bg-[#F2A65A]/15 border-[#F2A65A]/45 text-[#F2A65A]'
                      : 'bg-[#0B0D16]/75 border-white/[0.08] text-[#C8D0D5] hover:border-[#F2A65A]/50'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${activePreviewSaved ? 'fill-current' : ''}`} />
                  {activePreviewSaved ? 'Saved' : 'Bookmark'}
                </button>
                {activeDownload && (previewItem.info.kind === 'pdf' || previewItem.info.kind === 'image') && (
                  <a
                    href={activeDownload.url}
                    download={activeDownload.canUseDownloadAttr ? activeDownload.filename : undefined}
                    target={activeDownload.canUseDownloadAttr ? undefined : '_blank'}
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#4CC9B8] text-[#071312] rounded-xl hover:bg-[#5FD6C6] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                )}
                <a
                  href={isSafeResourceUrl(previewItem.item.url) ? previewItem.item.url : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#9398AC] border border-white/[0.08] rounded-xl hover:text-[#F7F4EF] whitespace-nowrap"
                >
                  Open tab
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Close preview"
                  className="p-1.5 rounded-xl text-[#9398AC] hover:text-[#F7F4EF] hover:bg-white/[0.07] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[#0B0D16]/75 flex items-center justify-center min-h-[420px]">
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
    </div>
  );
}
