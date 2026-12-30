import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  BookOpen,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Check,
  Database,
  Inbox,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AdminRequest,
  AdminRequestCategory,
  AdminRequestStatus,
  AdminUserRecord,
  CalendarEvent,
  CalendarEventKind,
  CancellationEvent,
  ClassConfig,
  ClassMemberRole,
  CrAllowlistEntry,
  ExtraClassSession,
  ScheduleSlot,
  SessionType,
  Subject,
  SubjectColorKey,
  UserRole,
  WorkspaceAllowlistEntry,
} from '../types/domain';
import { AdminRequestsPanel } from './AdminRequestsPanel';

type ConsoleTab = 'setup' | 'schedule' | 'access' | 'requests';

const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SESSION_TYPES: SessionType[] = ['Lecture', 'Tutorial', 'Lab'];
const EVENT_KINDS: CalendarEventKind[] = ['exam', 'assignment', 'holiday', 'fest', 'academic'];

const SUBJECT_DOT: Record<SubjectColorKey, string> = {
  teal: '#57c9ba',
  slate: '#94A3B8',
  amber: 'var(--sun)',
  blue: '#60A5FA',
  rose: '#ef6b7e',
  emerald: '#5AD39A',
  violet: '#A892F2',
};

interface AdminViewProps {
  currentRole: UserRole;
  currentUserId: string;
  currentUserEmail: string;
  todayStr: string;
  config: ClassConfig;
  hasCloudData: boolean;
  subjects: Subject[];
  slots: ScheduleSlot[];
  extraClasses: ExtraClassSession[];
  cancellations: CancellationEvent[];
  classEvents: CalendarEvent[];
  members: ClassMemberRole[];
  adminUsers: AdminUserRecord[];
  crAllowlist: CrAllowlistEntry[];
  workspaceAllowlist: WorkspaceAllowlistEntry[];
  adminRequests: AdminRequest[];
  loadingAdminData?: boolean;
  onRefreshAdminData: () => Promise<void> | void;
  onApproveWorkspaceEmail: (email: string, label: string) => Promise<void> | void;
  onRemoveWorkspaceEmail: (allowId: string) => Promise<void> | void;
  onAddCrEmail: (email: string, label: string) => Promise<void> | void;
  onRemoveCrEmail: (allowId: string) => Promise<void> | void;
  onUpdateMemberRole: (member: ClassMemberRole, role: UserRole) => void;
  onUpdateConfig: (next: ClassConfig) => Promise<void> | void;
  onInitializeCloudDefaults: () => Promise<void> | void;
  onAddSubject: () => void;
  onEditSubject: (subject: Subject) => void;
  onDeleteSubject: (subjectId: string) => Promise<void> | void;
  onAddSlot: (slot: Omit<ScheduleSlot, 'id' | 'createdBy'>) => Promise<void> | void;
  onDeleteSlot: (slotId: string) => Promise<void> | void;
  onAddExtraClass: (
    extra: Omit<ExtraClassSession, 'id' | 'createdBy' | 'createdByName' | 'createdAtMs'>
  ) => Promise<void> | void;
  onDeleteExtraClass: (extraId: string) => Promise<void> | void;
  onOpenMassBunk: (date: string) => void;
  onRestoreCancellation: (cancelId: string) => Promise<void> | void;
  onAddClassEvent: (ev: {
    title: string;
    startDate: string;
    endDate: string;
    kind: CalendarEventKind;
    subjectId: string;
    description: string;
    scope: 'class' | 'personal';
  }) => Promise<void> | void;
  onDeleteClassEvent: (ev: CalendarEvent) => Promise<void> | void;
  onCreateAdminRequest: (payload: {
    category: AdminRequestCategory;
    subject: string;
    message: string;
  }) => Promise<void> | void;
  onUpdateAdminRequest: (
    requestId: string,
    status: AdminRequestStatus,
    adminReply: string
  ) => Promise<void> | void;
  onDeleteAdminRequest: (requestId: string) => Promise<void> | void;
}

export function AdminView({
  currentRole,
  currentUserId,
  currentUserEmail,
  todayStr,
  config,
  hasCloudData,
  subjects,
  slots,
  extraClasses,
  cancellations,
  classEvents,
  members,
  adminUsers,
  crAllowlist,
  workspaceAllowlist,
  adminRequests,
  loadingAdminData = false,
  onRefreshAdminData,
  onApproveWorkspaceEmail,
  onRemoveWorkspaceEmail,
  onAddCrEmail,
  onRemoveCrEmail,
  onUpdateMemberRole,
  onUpdateConfig,
  onInitializeCloudDefaults,
  onAddSubject,
  onEditSubject,
  onDeleteSubject,
  onAddSlot,
  onDeleteSlot,
  onAddExtraClass,
  onDeleteExtraClass,
  onOpenMassBunk,
  onRestoreCancellation,
  onAddClassEvent,
  onDeleteClassEvent,
  onCreateAdminRequest,
  onUpdateAdminRequest,
  onDeleteAdminRequest,
}: AdminViewProps) {
  const isAdmin = currentRole === 'admin';
  const [activeTab, setActiveTab] = useState<ConsoleTab>('setup');

  useEffect(() => {
    if (!isAdmin && (activeTab === 'access' || activeTab === 'requests')) {
      setActiveTab('setup');
    }
  }, [isAdmin, activeTab]);

  // Config form state synced with Firestore updates
  const [semesterName, setSemesterName] = useState(config.semesterName);
  const [department, setDepartment] = useState(config.department);
  const [institute, setInstitute] = useState(config.institute);
  const [startDate, setStartDate] = useState(config.startDate);
  const [endDate, setEndDate] = useState(config.endDate);
  const [threshold, setThreshold] = useState(String(config.thresholdPercent));
  const [batchSize, setBatchSize] = useState(String(config.batchSize));
  const [configSaved, setConfigSaved] = useState('');
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setSemesterName(config.semesterName);
    setDepartment(config.department);
    setInstitute(config.institute);
    setStartDate(config.startDate);
    setEndDate(config.endDate);
    setThreshold(String(config.thresholdPercent));
    setBatchSize(String(config.batchSize));
  }, [config]);

  // Weekly timetable quick-add form
  const [slotDay, setSlotDay] = useState(1);
  const [slotSubjectId, setSlotSubjectId] = useState(subjects[0]?.id ?? '');
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');
  const [slotRoom, setSlotRoom] = useState('');
  const [slotType, setSlotType] = useState<SessionType>('Lecture');
  const [slotErr, setSlotErr] = useState('');

  useEffect(() => {
    if (!slotSubjectId && subjects.length > 0) {
      setSlotSubjectId(subjects[0].id);
    } else if (slotSubjectId && !subjects.some((s) => s.id === slotSubjectId)) {
      setSlotSubjectId(subjects[0]?.id ?? '');
    }
  }, [subjects, slotSubjectId]);

  // Extra class quick-add form
  const [extraDate, setExtraDate] = useState(todayStr);
  const [extraSubjectId, setExtraSubjectId] = useState(subjects[0]?.id ?? '');
  const [extraStart, setExtraStart] = useState('16:00');
  const [extraEnd, setExtraEnd] = useState('17:00');
  const [extraRoom, setExtraRoom] = useState('');
  const [extraType, setExtraType] = useState<SessionType>('Lecture');
  const [extraNote, setExtraNote] = useState('');

  useEffect(() => {
    if (!extraSubjectId && subjects.length > 0) {
      setExtraSubjectId(subjects[0].id);
    } else if (extraSubjectId && !subjects.some((s) => s.id === extraSubjectId)) {
      setExtraSubjectId(subjects[0]?.id ?? '');
    }
  }, [subjects, extraSubjectId]);

  // Class-wide event quick-add form
  const [evTitle, setEvTitle] = useState('');
  const [evStart, setEvStart] = useState(todayStr);
  const [evEnd, setEvEnd] = useState(todayStr);
  const [evKind, setEvKind] = useState<CalendarEventKind>('exam');
  const [evSubjectId, setEvSubjectId] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evErr, setEvErr] = useState('');

  // Admin-only Allowlist & CR forms
  const [wsEmail, setWsEmail] = useState('');
  const [wsLabel, setWsLabel] = useState('');
  const [wsError, setWsError] = useState('');
  const [wsBusy, setWsBusy] = useState(false);

  const [crEmail, setCrEmail] = useState('');
  const [crLabel, setCrLabel] = useState('');
  const [crError, setCrError] = useState('');

  const [memberSearch, setMemberSearch] = useState('');

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const sortedSlots = useMemo(
    () =>
      [...slots].sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
      ),
    [slots]
  );

  const workspaceMap = useMemo(() => {
    const map = new Map<string, WorkspaceAllowlistEntry>();
    for (const entry of workspaceAllowlist) {
      map.set(entry.email.trim().toLowerCase(), entry);
    }
    return map;
  }, [workspaceAllowlist]);

  const roleMap = useMemo(() => {
    const map = new Map<string, ClassMemberRole>();
    for (const m of members) map.set(m.uid, m);
    return map;
  }, [members]);

  const combinedDirectory = useMemo(() => {
    const seen = new Set<string>();
    const rows: Array<{
      uid: string;
      displayName: string;
      email: string;
      branch: string;
      year: string;
      rollNo: string;
      role: UserRole;
      memberObj: ClassMemberRole | null;
    }> = [];

    for (const u of adminUsers) {
      seen.add(u.uid);
      const roleObj = roleMap.get(u.uid) ?? null;
      rows.push({
        uid: u.uid,
        displayName: u.displayName || roleObj?.displayName || 'Student',
        email: u.email,
        branch: u.branch,
        year: u.year,
        rollNo: u.rollNo || roleObj?.rollNo || '',
        role: roleObj?.role ?? 'student',
        memberObj: roleObj,
      });
    }

    for (const m of members) {
      if (seen.has(m.uid)) continue;
      rows.push({
        uid: m.uid,
        displayName: m.displayName || 'Student',
        email: '',
        branch: '',
        year: '',
        rollNo: m.rollNo || '',
        role: m.role,
        memberObj: m,
      });
    }

    const q = memberSearch.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (r) =>
            r.displayName.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.branch.toLowerCase().includes(q) ||
            r.rollNo.toLowerCase().includes(q)
        )
      : rows;

    return filtered.sort((a, b) => {
      const rank = { admin: 0, cr: 1, student: 2 };
      if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
      return a.displayName.localeCompare(b.displayName);
    });
  }, [adminUsers, members, roleMap, memberSearch]);

  const openRequestsCount = adminRequests.filter((r) => r.status === 'open').length;

  async function handleConfigSubmit(e: FormEvent) {
    e.preventDefault();
    setConfigSaved('');
    await onUpdateConfig({
      ...config,
      semesterName: semesterName.trim() || config.semesterName,
      department: department.trim() || config.department,
      institute: institute.trim() || config.institute,
      startDate,
      endDate,
      thresholdPercent: Math.max(50, Math.min(95, Number(threshold) || 75)),
      batchSize: Math.max(1, Math.min(500, Number(batchSize) || 80)),
      updatedAtMs: Date.now(),
    });
    setConfigSaved('Class configuration saved.');
  }

  async function handleSeedCloud() {
    setSeeding(true);
    try {
      await onInitializeCloudDefaults();
    } finally {
      setSeeding(false);
    }
  }

  async function handleSlotSubmit(e: FormEvent) {
    e.preventDefault();
    setSlotErr('');
    if (!slotSubjectId) {
      setSlotErr('Add a subject first before adding timetable slots.');
      return;
    }
    if (!slotStart || !slotEnd || slotEnd <= slotStart) {
      setSlotErr('End time must be after start time.');
      return;
    }
    await onAddSlot({
      dayOfWeek: slotDay,
      subjectId: slotSubjectId,
      startTime: slotStart,
      endTime: slotEnd,
      room: slotRoom.trim() || 'TBA',
      sessionType: slotType,
    });
    setSlotRoom('');
  }

  async function handleExtraSubmit(e: FormEvent) {
    e.preventDefault();
    if (!extraSubjectId || !extraDate) return;
    await onAddExtraClass({
      date: extraDate,
      subjectId: extraSubjectId,
      startTime: extraStart,
      endTime: extraEnd,
      room: extraRoom.trim() || 'TBA',
      sessionType: extraType,
      note: extraNote.trim(),
    });
    setExtraRoom('');
    setExtraNote('');
  }

  async function handleClassEventSubmit(e: FormEvent) {
    e.preventDefault();
    setEvErr('');
    if (evTitle.trim().length < 2) {
      setEvErr('Event title must be at least 2 characters.');
      return;
    }
    await onAddClassEvent({
      title: evTitle.trim(),
      startDate: evStart,
      endDate: evEnd >= evStart ? evEnd : evStart,
      kind: evKind,
      subjectId: evSubjectId,
      description: evDesc.trim(),
      scope: 'class',
    });
    setEvTitle('');
    setEvDesc('');
  }

  async function handleApproveSubmit(e: FormEvent) {
    e.preventDefault();
    setWsError('');
    const normalized = wsEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setWsError('Enter a valid email address.');
      return;
    }
    setWsBusy(true);
    try {
      await onApproveWorkspaceEmail(normalized, wsLabel.trim() || 'Approved tester');
      setWsEmail('');
      setWsLabel('');
    } finally {
      setWsBusy(false);
    }
  }

  async function handleAddCrSubmit(e: FormEvent) {
    e.preventDefault();
    setCrError('');
    const normalized = crEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setCrError('Enter a valid email address.');
      return;
    }
    await onAddCrEmail(normalized, crLabel.trim() || 'Class Representative');
    setCrEmail('');
    setCrLabel('');
  }

  const tabs: Array<{ id: ConsoleTab; label: string; icon: typeof Database; badge?: number }> = [
    { id: 'setup', label: 'Class Setup', icon: BookOpen },
    { id: 'schedule', label: 'Calendar & Bunks', icon: CalendarDays },
    ...(isAdmin
      ? [
          { id: 'access' as ConsoleTab, label: 'Access & Users', icon: Users },
          {
            id: 'requests' as ConsoleTab,
            label: 'Requests',
            icon: Inbox,
            badge: openRequestsCount,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0"
            style={{
              background: 'color-mix(in srgb, var(--sun) 14%, transparent)',
              borderColor: 'color-mix(in srgb, var(--sun) 35%, transparent)',
            }}
          >
            {isAdmin ? (
              <Shield className="w-5 h-5" style={{ color: 'var(--sun)' }} aria-hidden="true" />
            ) : (
              <BookOpen className="w-5 h-5" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
            )}
          </div>
          <div>
            <h1
              className="text-2xl font-bold tracking-tight leading-tight"
              style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
            >
              {isAdmin ? 'Admin & Class Console' : 'CR Class Console'}
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
              {isAdmin
                ? 'Initialize and maintain shared class data, access allowlists, and admin requests.'
                : 'Update class subjects, timetable, calendar events, extra classes, and mass bunks.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onRefreshAdminData()}
          disabled={loadingAdminData}
          className="f-btn !min-h-[36px] !px-3.5 text-xs disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loadingAdminData ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="f-card !p-4">
          <p className="text-[11px] font-medium" style={{ color: 'var(--mute)' }}>Class Subjects</p>
          <p className="text-2xl font-bold tabular-nums mt-1" style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}>
            {subjects.length}
          </p>
        </div>
        <div className="f-card !p-4">
          <p className="text-[11px] font-medium" style={{ color: 'var(--mute)' }}>Timetable Slots</p>
          <p className="text-2xl font-bold tabular-nums mt-1" style={{ fontFamily: 'var(--num)', color: 'var(--accent-teal)' }}>
            {slots.length}
          </p>
        </div>
        <div className="f-card !p-4">
          <p className="text-[11px] font-medium" style={{ color: 'var(--mute)' }}>Class Events &amp; Bunks</p>
          <p className="text-2xl font-bold tabular-nums mt-1" style={{ fontFamily: 'var(--num)', color: '#8AB4F8' }}>
            {classEvents.length + cancellations.length}
          </p>
        </div>
        <div className="f-card !p-4">
          <p className="text-[11px] font-medium" style={{ color: 'var(--mute)' }}>
            {isAdmin ? 'Open Requests' : 'Extra Classes'}
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1" style={{ fontFamily: 'var(--num)', color: 'var(--sun)' }}>
            {isAdmin ? openRequestsCount : extraClasses.length}
          </p>
        </div>
      </div>

      {/* Console Sub-Navigation */}
      <div
        role="tablist"
        aria-label="Class console sections"
        className="flex flex-wrap gap-2"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`f-btn !min-h-[38px] !px-4 text-xs ${active ? 'f-btn-hot' : ''}`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {tab.label}
              {tab.badge && tab.badge > 0 ? (
                <span
                  className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold flex items-center justify-center"
                  style={
                    active
                      ? { background: 'var(--bg)', color: 'var(--ink)' }
                      : { background: 'var(--sun)', color: 'var(--on)' }
                  }
                >
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CLASS SETUP */}
      {activeTab === 'setup' && (
        <div className="space-y-4">
          {/* Initialize Shared Class Defaults */}
          <section className="f-card !p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--sun)' }} aria-hidden="true" />
              <div>
                <h2 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                  Class Data Initialization
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                  {hasCloudData
                    ? 'Shared class defaults are initialized. You can edit semester details, subjects, and timetable slots below without affecting any student’s personal records.'
                    : 'Shared class database is empty. Load the starter semester config, subjects, and weekly timetable for everyone.'}
                </p>
              </div>
            </div>
            {!hasCloudData && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedCloud}
                className="f-btn f-btn-hot !min-h-[38px] !px-4 text-xs disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {seeding ? 'Initializing…' : 'Initialize Class Defaults'}
              </button>
            )}
          </section>

          {/* Semester Configuration */}
          <form onSubmit={handleConfigSubmit} className="f-card !p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                Semester &amp; Class Configuration
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                Shared across all students in your class.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                  Semester Title
                </span>
                <input
                  type="text"
                  value={semesterName}
                  onChange={(e) => setSemesterName(e.target.value)}
                  maxLength={100}
                  className="f-input text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                  Department / Class
                </span>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  maxLength={120}
                  className="f-input text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                  Institute
                </span>
                <input
                  type="text"
                  value={institute}
                  onChange={(e) => setInstitute(e.target.value)}
                  maxLength={120}
                  className="f-input text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                  Start Date
                </span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="f-input text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                  End Date
                </span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="f-input text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                  Min Attendance (%)
                </span>
                <input
                  type="number"
                  min={50}
                  max={95}
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="f-input text-sm font-mono tabular-nums"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                  Batch Size
                </span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={batchSize}
                  onChange={(e) => setBatchSize(e.target.value)}
                  className="f-input text-sm font-mono tabular-nums"
                />
              </label>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium" style={{ color: '#4ADE80' }}>{configSaved}</span>
              <button type="submit" className="f-btn f-btn-hot !min-h-[38px] !px-4 text-xs">
                Save Class Settings
              </button>
            </div>
          </form>

          {/* Class Subjects Catalog */}
          <section className="f-card !p-0 overflow-hidden">
            <div
              className="p-5 sm:px-6 flex flex-wrap items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div>
                <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <BookOpen className="w-4 h-4" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
                  Subjects Catalog
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                  Add, edit, or remove shared semester subjects.
                </p>
              </div>
              <button
                type="button"
                onClick={onAddSubject}
                className="f-btn f-btn-hot !min-h-[36px] !px-3.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Subject
              </button>
            </div>

            {subjects.length === 0 ? (
              <p className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                No subjects yet. Add one above or initialize class defaults.
              </p>
            ) : (
              <ul className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {subjects.map((sub) => (
                  <li
                    key={sub.id}
                    className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: SUBJECT_DOT[sub.colorKey] ?? 'var(--accent-teal)' }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold truncate" style={{ color: 'var(--ink)' }}>{sub.name}</p>
                        <p className="mt-0.5 truncate" style={{ color: 'var(--mute)' }}>
                          {[sub.code, sub.faculty, `${sub.credits} cr`]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditSubject(sub)}
                        aria-label={`Edit ${sub.name}`}
                        className="f-ic !w-8 !h-8"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteSubject(sub.id)}
                        aria-label={`Delete ${sub.name}`}
                        className="f-ic !w-8 !h-8"
                        style={{ color: '#ef6b7e' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Weekly Timetable Slots (button/segment selectors — zero dropdowns) */}
          <section className="f-card !p-0 overflow-hidden">
            <div className="p-5 sm:px-6" style={{ borderBottom: '1px solid var(--line)' }}>
              <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <CalendarDays className="w-4 h-4" style={{ color: 'var(--sun)' }} aria-hidden="true" />
                Weekly Timetable Slots
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                Recurring classes shown to the whole class every week.
              </p>
            </div>

            <form
              onSubmit={handleSlotSubmit}
              className="p-5 sm:px-6 space-y-3"
              style={{ borderBottom: '1px solid var(--line)', background: 'var(--well)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Day of week">
                  {[1, 2, 3, 4, 5, 6].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSlotDay(d)}
                      className="f-btn !min-h-[32px] !px-3 text-xs"
                      style={
                        slotDay === d
                          ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                          : { background: 'var(--card)' }
                      }
                    >
                      {DAY_NAMES[d]}
                    </button>
                  ))}
                </div>

                <div className="f-seg" role="group" aria-label="Session type">
                  {SESSION_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={slotType === t}
                      onClick={() => setSlotType(t)}
                      className="px-3 min-h-[30px] text-xs"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium" style={{ color: 'var(--mute)' }}>
                  Subject
                </span>
                {subjects.length === 0 ? (
                  <p className="text-xs" style={{ color: 'var(--mute)' }}>No subjects yet</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {subjects.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSlotSubjectId(s.id)}
                        className="f-btn !min-h-[32px] !px-3 text-xs"
                        style={
                          slotSubjectId === s.id
                            ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                            : { background: 'var(--card)' }
                        }
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <input
                  type="time"
                  aria-label="Start time"
                  value={slotStart}
                  onChange={(e) => setSlotStart(e.target.value)}
                  className="f-input text-xs font-mono"
                  style={{ background: 'var(--card)' }}
                />
                <input
                  type="time"
                  aria-label="End time"
                  value={slotEnd}
                  onChange={(e) => setSlotEnd(e.target.value)}
                  className="f-input text-xs font-mono"
                  style={{ background: 'var(--card)' }}
                />
                <input
                  type="text"
                  value={slotRoom}
                  onChange={(e) => setSlotRoom(e.target.value)}
                  placeholder="Room (e.g. G-102)"
                  maxLength={40}
                  className="f-input text-xs"
                  style={{ background: 'var(--card)' }}
                />
                <button
                  type="submit"
                  disabled={subjects.length === 0}
                  className="f-btn f-btn-hot !min-h-[38px] text-xs disabled:opacity-45 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Slot
                </button>
              </div>
              {slotErr && <p className="text-xs" style={{ color: '#ef6b7e' }}>{slotErr}</p>}
            </form>

            {sortedSlots.length === 0 ? (
              <p className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                No weekly classes configured yet.
              </p>
            ) : (
              <div className="max-h-96 overflow-y-auto divide-y" style={{ borderColor: 'var(--line)' }}>
                {sortedSlots.map((slot) => {
                  const sub = subjectMap.get(slot.subjectId);
                  return (
                    <div
                      key={slot.id}
                      className="px-5 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-10 font-mono font-semibold shrink-0" style={{ color: 'var(--sun)' }}>
                          {DAY_NAMES[slot.dayOfWeek] ?? 'Day'}
                        </span>
                        <span className="font-mono tabular-nums shrink-0" style={{ color: 'var(--mute)' }}>
                          {slot.startTime}–{slot.endTime}
                        </span>
                        <span className="font-semibold truncate" style={{ color: 'var(--ink)' }}>
                          {sub?.name ?? slot.subjectId}
                        </span>
                        <span className="hidden sm:inline truncate" style={{ color: 'var(--mute)' }}>
                          {slot.sessionType}
                          {slot.room ? ` · ${slot.room}` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteSlot(slot.id)}
                        aria-label={`Remove ${sub?.name ?? 'slot'} on ${DAY_NAMES[slot.dayOfWeek]}`}
                        className="f-ic !w-7 !h-7 shrink-0"
                        style={{ color: '#ef6b7e' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: CALENDAR, CANCELLATIONS & EXTRA CLASSES */}
      {activeTab === 'schedule' && (
        <div className="space-y-4">
          {/* Cancellations & Mass Bunks */}
          <section className="f-card !p-0 overflow-hidden">
            <div
              className="p-5 sm:px-6 flex flex-wrap items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div>
                <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Ban className="w-4 h-4" style={{ color: '#ef6b7e' }} aria-hidden="true" />
                  Cancellations &amp; Mass Bunks
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                  Cancelled classes are excluded from everyone’s total conducted count.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenMassBunk(todayStr)}
                className="f-btn f-btn-hot !min-h-[36px] !px-3.5 text-xs"
              >
                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                Log Cancellation
              </button>
            </div>
            {cancellations.length === 0 ? (
              <p className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                No cancelled classes logged yet.
              </p>
            ) : (
              <ul className="divide-y max-h-72 overflow-y-auto" style={{ borderColor: 'var(--line)' }}>
                {cancellations.map((c) => {
                  const subName = c.subjectId
                    ? subjectMap.get(c.subjectId)?.name ?? c.subjectId
                    : 'All classes';
                  return (
                    <li
                      key={c.id}
                      className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate" style={{ color: 'var(--ink)' }}>
                          <span className="font-mono mr-2" style={{ color: 'var(--sun)' }}>{c.date}</span>
                          {c.reason} · {subName}
                        </p>
                        {c.note && <p className="mt-0.5 truncate" style={{ color: 'var(--mute)' }}>{c.note}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => void onRestoreCancellation(c.id)}
                        className="f-btn !min-h-[30px] !px-2.5 text-[11px] shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Restore
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Extra / Makeup Classes (button selectors — zero dropdowns) */}
          <section className="f-card !p-0 overflow-hidden">
            <div className="p-5 sm:px-6" style={{ borderBottom: '1px solid var(--line)' }}>
              <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <CalendarPlus className="w-4 h-4" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
                Extra &amp; Makeup Classes
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                One-off classes added to the class schedule for all students.
              </p>
            </div>
            <form
              onSubmit={handleExtraSubmit}
              className="p-5 sm:px-6 space-y-3"
              style={{ borderBottom: '1px solid var(--line)', background: 'var(--well)' }}
            >
              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium" style={{ color: 'var(--mute)' }}>
                  Subject
                </span>
                {subjects.length === 0 ? (
                  <p className="text-xs" style={{ color: 'var(--mute)' }}>No subjects yet</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {subjects.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setExtraSubjectId(s.id)}
                        className="f-btn !min-h-[32px] !px-3 text-xs"
                        style={
                          extraSubjectId === s.id
                            ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                            : { background: 'var(--card)' }
                        }
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="date"
                  value={extraDate}
                  onChange={(e) => setExtraDate(e.target.value)}
                  className="f-input text-xs font-mono"
                  style={{ background: 'var(--card)' }}
                />
                <input
                  type="time"
                  value={extraStart}
                  onChange={(e) => setExtraStart(e.target.value)}
                  className="f-input text-xs font-mono"
                  style={{ background: 'var(--card)' }}
                />
                <input
                  type="time"
                  value={extraEnd}
                  onChange={(e) => setExtraEnd(e.target.value)}
                  className="f-input text-xs font-mono"
                  style={{ background: 'var(--card)' }}
                />
                <div className="f-seg w-full justify-between" role="group" aria-label="Extra class type">
                  {SESSION_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={extraType === t}
                      onClick={() => setExtraType(t)}
                      className="flex-1 px-2 text-[11.5px] min-h-[32px]"
                    >
                      {t === 'Tutorial' ? 'Tut' : t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={extraRoom}
                  onChange={(e) => setExtraRoom(e.target.value)}
                  placeholder="Room (optional)"
                  maxLength={40}
                  className="f-input sm:w-40 text-xs"
                  style={{ background: 'var(--card)' }}
                />
                <input
                  type="text"
                  value={extraNote}
                  onChange={(e) => setExtraNote(e.target.value)}
                  placeholder="Note (e.g. Makeup lecture)"
                  maxLength={240}
                  className="f-input flex-1 text-xs"
                  style={{ background: 'var(--card)' }}
                />
                <button
                  type="submit"
                  disabled={subjects.length === 0}
                  className="f-btn f-btn-hot !min-h-[38px] !px-4 text-xs disabled:opacity-45 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Class
                </button>
              </div>
            </form>
            {extraClasses.length === 0 ? (
              <p className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                No extra classes scheduled yet.
              </p>
            ) : (
              <ul className="divide-y max-h-64 overflow-y-auto" style={{ borderColor: 'var(--line)' }}>
                {extraClasses.map((ex) => (
                  <li
                    key={ex.id}
                    className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate" style={{ color: 'var(--ink)' }}>
                        <span className="font-mono mr-2" style={{ color: 'var(--accent-teal)' }}>{ex.date}</span>
                        {subjectMap.get(ex.subjectId)?.name ?? ex.subjectId} ({ex.sessionType})
                      </p>
                      <p className="mt-0.5 truncate" style={{ color: 'var(--mute)' }}>
                        {ex.startTime}–{ex.endTime}
                        {ex.room ? ` · ${ex.room}` : ''}
                        {ex.note ? ` · ${ex.note}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteExtraClass(ex.id)}
                      aria-label={`Delete extra class on ${ex.date}`}
                      className="f-ic !w-7 !h-7 shrink-0"
                      style={{ color: '#ef6b7e' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Shared Class Calendar Events (button selectors — zero dropdowns) */}
          <section className="f-card !p-0 overflow-hidden">
            <div className="p-5 sm:px-6" style={{ borderBottom: '1px solid var(--line)' }}>
              <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Calendar className="w-4 h-4" style={{ color: '#A892F2' }} aria-hidden="true" />
                Shared Class Calendar Events
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                Class-wide exams, assignments, holidays, and fests shown on Month and Timeline views.
              </p>
            </div>
            <form
              onSubmit={handleClassEventSubmit}
              className="p-5 sm:px-6 space-y-3"
              style={{ borderBottom: '1px solid var(--line)', background: 'var(--well)' }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Event title (e.g. Lab Viva)"
                  maxLength={140}
                  required
                  className="f-input text-xs"
                  style={{ background: 'var(--card)' }}
                />
                <input
                  type="date"
                  value={evStart}
                  onChange={(e) => {
                    setEvStart(e.target.value);
                    if (evEnd < e.target.value) setEvEnd(e.target.value);
                  }}
                  className="f-input text-xs font-mono"
                  style={{ background: 'var(--card)' }}
                />
                <input
                  type="date"
                  value={evEnd}
                  min={evStart}
                  onChange={(e) => setEvEnd(e.target.value)}
                  className="f-input text-xs font-mono"
                  style={{ background: 'var(--card)' }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Event category">
                {EVENT_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEvKind(k)}
                    className="f-btn !min-h-[30px] !px-3 text-xs capitalize"
                    style={
                      evKind === k
                        ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                        : { background: 'var(--card)' }
                    }
                  >
                    {k}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium" style={{ color: 'var(--mute)' }}>
                  Subject
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => setEvSubjectId('')}
                    className="f-btn !min-h-[30px] !px-3 text-xs"
                    style={
                      evSubjectId === ''
                        ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                        : { background: 'var(--card)' }
                    }
                  >
                    General
                  </button>
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setEvSubjectId(s.id)}
                      className="f-btn !min-h-[30px] !px-3 text-xs"
                      style={
                        evSubjectId === s.id
                          ? { background: 'var(--grad)', color: 'var(--on)', borderColor: 'transparent' }
                          : { background: 'var(--card)' }
                      }
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  placeholder="Optional details or instructions"
                  maxLength={500}
                  className="f-input flex-1 text-xs"
                  style={{ background: 'var(--card)' }}
                />
                <button type="submit" className="f-btn f-btn-hot !min-h-[38px] !px-4 text-xs whitespace-nowrap">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Event
                </button>
              </div>
              {evErr && <p className="text-xs" style={{ color: '#ef6b7e' }}>{evErr}</p>}
            </form>
            {classEvents.length === 0 ? (
              <p className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                No custom class events added yet.
              </p>
            ) : (
              <ul className="divide-y max-h-72 overflow-y-auto" style={{ borderColor: 'var(--line)' }}>
                {classEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate" style={{ color: 'var(--ink)' }}>
                        <span className="font-mono mr-2" style={{ color: '#A892F2' }}>{ev.startDate}</span>
                        {ev.title}
                        <span className="ml-2 text-[10px] uppercase" style={{ color: 'var(--mute)' }}>
                          {ev.kind}
                        </span>
                      </p>
                      {ev.description && (
                        <p className="mt-0.5 truncate" style={{ color: 'var(--mute)' }}>{ev.description}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteClassEvent(ev)}
                      aria-label={`Delete ${ev.title}`}
                      className="f-ic !w-7 !h-7 shrink-0"
                      style={{ color: '#ef6b7e' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: ACCESS & USERS (ADMIN ONLY) */}
      {isAdmin && activeTab === 'access' && (
        <div className="space-y-4">
          <p className="text-xs" style={{ color: 'var(--mute)' }}>
            Signed in as <span className="font-mono" style={{ color: 'var(--ink)' }}>{currentUserEmail}</span> · Admin-only access controls
          </p>

          {/* Google Calendar & Tasks Email Allowlist */}
          <section className="f-card !p-0 overflow-hidden">
            <div className="p-5 sm:px-6" style={{ borderBottom: '1px solid var(--line)' }}>
              <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Calendar className="w-4 h-4" style={{ color: '#8AB4F8' }} aria-hidden="true" />
                Google Calendar &amp; Tasks Access
              </h2>
              <p className="text-xs mt-1" style={{ color: 'var(--mute)' }}>
                Only emails you approve here see the Connect Google button in Schedule &amp; Profile.
              </p>
            </div>
            <form
              onSubmit={handleApproveSubmit}
              className="p-5 sm:px-6 flex flex-col sm:flex-row gap-2.5"
              style={{ borderBottom: '1px solid var(--line)', background: 'var(--well)' }}
            >
              <input
                type="email"
                value={wsEmail}
                onChange={(e) => setWsEmail(e.target.value)}
                placeholder="student@gmail.com"
                required
                aria-label="Email to approve for Google Calendar and Tasks"
                className="f-input flex-1 min-w-0 text-xs font-mono"
                style={{ background: 'var(--card)' }}
              />
              <input
                type="text"
                value={wsLabel}
                onChange={(e) => setWsLabel(e.target.value)}
                placeholder="Note (e.g. Beta tester)"
                maxLength={80}
                aria-label="Approval note"
                className="f-input sm:w-52 text-xs"
                style={{ background: 'var(--card)' }}
              />
              <button
                type="submit"
                disabled={wsBusy}
                className="f-btn f-btn-hot !min-h-[38px] !px-4 text-xs disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Approve Email
              </button>
            </form>
            {wsError && (
              <p className="px-6 pt-3 text-xs font-medium" style={{ color: '#ef6b7e' }} role="alert">
                {wsError}
              </p>
            )}
            {workspaceAllowlist.length === 0 ? (
              <p className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                No extra emails approved yet. Admins always have access.
              </p>
            ) : (
              <ul className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {workspaceAllowlist.map((entry) => (
                  <li
                    key={entry.id}
                    className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <div className="min-w-0">
                      <p className="font-mono truncate" style={{ color: 'var(--ink)' }}>{entry.email}</p>
                      <p className="mt-0.5 truncate" style={{ color: 'var(--mute)' }}>
                        {entry.label || 'Approved'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onRemoveWorkspaceEmail(entry.id)}
                      aria-label={`Revoke Calendar and Tasks access for ${entry.email}`}
                      className="f-btn !min-h-[30px] !px-2.5 text-[11px] shrink-0"
                      style={{ color: '#ef6b7e' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Registered Users & Roles (Segmented Role Switch — zero dropdowns) */}
          <section className="f-card !p-0 overflow-hidden">
            <div
              className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--line)' }}
            >
              <div>
                <h2 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Users className="w-4 h-4" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
                  Registered Users &amp; Roles
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                  Promote students to CR or approve Calendar &amp; Tasks access with one click.
                </p>
              </div>
              <label className="relative sm:w-64">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--mute)' }}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search name, email, branch…"
                  aria-label="Search registered users"
                  className="f-input !pl-8 text-xs"
                />
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className="text-[11px] font-medium"
                    style={{
                      borderBottom: '1px solid var(--line)',
                      background: 'var(--well)',
                      color: 'var(--mute)',
                    }}
                  >
                    <th className="py-3 px-5">User</th>
                    <th className="py-3 px-4">Branch / Year</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-5 text-right">Calendar &amp; Tasks</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-xs" style={{ borderColor: 'var(--line)' }}>
                  {combinedDirectory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center" style={{ color: 'var(--mute)' }}>
                        No matching users found.
                      </td>
                    </tr>
                  ) : (
                    combinedDirectory.map((row) => {
                      const normalizedEmail = row.email.trim().toLowerCase();
                      const allowEntry = normalizedEmail
                        ? workspaceMap.get(normalizedEmail)
                        : undefined;
                      const isRowAdmin = row.role === 'admin';
                      return (
                        <tr key={row.uid} style={{ borderColor: 'var(--line)' }}>
                          <td className="py-3 px-5">
                            <p className="font-semibold" style={{ color: 'var(--ink)' }}>{row.displayName}</p>
                            {row.email ? (
                              <p className="font-mono text-[11px] mt-0.5" style={{ color: 'var(--mute)' }}>
                                {row.email}
                              </p>
                            ) : (
                              <p className="text-[11px] mt-0.5" style={{ color: 'var(--mute)' }}>No email loaded</p>
                            )}
                          </td>
                          <td className="py-3 px-4" style={{ color: 'var(--mute)' }}>
                            {[row.branch, row.year, row.rollNo ? `Roll ${row.rollNo}` : '']
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </td>
                          <td className="py-3 px-4">
                            {!isRowAdmin && row.memberObj ? (
                              <div className="f-seg" role="group" aria-label={`Set role for ${row.displayName}`}>
                                {(['student', 'cr'] as const).map((r) => (
                                  <button
                                    key={r}
                                    type="button"
                                    aria-pressed={row.role === r}
                                    onClick={() =>
                                      onUpdateMemberRole(row.memberObj as ClassMemberRole, r)
                                    }
                                    className="px-2.5 min-h-[28px] text-[11px]"
                                  >
                                    {r === 'cr' ? 'CR' : 'Student'}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <span
                                className="text-[11px] font-semibold uppercase tracking-wide"
                                style={{ color: 'var(--sun)' }}
                              >
                                {row.role}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right">
                            {isRowAdmin ? (
                              <span
                                className="inline-flex items-center gap-1 text-[11px] font-medium"
                                style={{ color: '#4ADE80' }}
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                Admin Access
                              </span>
                            ) : !normalizedEmail ? (
                              <span className="text-[11px]" style={{ color: 'var(--mute)' }}>—</span>
                            ) : allowEntry ? (
                              <button
                                type="button"
                                onClick={() => void onRemoveWorkspaceEmail(allowEntry.id)}
                                className="f-btn !min-h-[30px] !px-2.5 text-[11px]"
                                style={{ color: '#4ADE80' }}
                              >
                                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                Approved · Revoke
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void onApproveWorkspaceEmail(
                                    normalizedEmail,
                                    row.displayName || 'Approved student'
                                  )
                                }
                                className="f-btn !min-h-[30px] !px-3 text-[11px]"
                              >
                                Approve
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Pre-Authorized CR Emails */}
          <section className="f-card !p-0 overflow-hidden">
            <div className="p-5 sm:px-6" style={{ borderBottom: '1px solid var(--line)' }}>
              <h2 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                Pre-Authorized CR Emails
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
                Emails added here automatically get CR privileges when they sign in with Google.
              </p>
            </div>
            <form
              onSubmit={handleAddCrSubmit}
              className="p-5 sm:px-6 flex flex-col sm:flex-row gap-2.5"
              style={{ borderBottom: '1px solid var(--line)', background: 'var(--well)' }}
            >
              <input
                type="email"
                value={crEmail}
                onChange={(e) => setCrEmail(e.target.value)}
                placeholder="cr.email@college.edu"
                required
                aria-label="CR email address"
                className="f-input flex-1 min-w-0 text-xs font-mono"
                style={{ background: 'var(--card)' }}
              />
              <input
                type="text"
                value={crLabel}
                onChange={(e) => setCrLabel(e.target.value)}
                placeholder="Label (e.g. Primary CR)"
                maxLength={80}
                aria-label="CR label"
                className="f-input sm:w-52 text-xs"
                style={{ background: 'var(--card)' }}
              />
              <button
                type="submit"
                className="f-btn f-btn-hot !min-h-[38px] !px-4 text-xs whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Authorize CR
              </button>
            </form>
            {crError && (
              <p className="px-6 pt-3 text-xs font-medium" style={{ color: '#ef6b7e' }} role="alert">
                {crError}
              </p>
            )}
            {crAllowlist.length === 0 ? (
              <p className="p-6 text-center text-xs" style={{ color: 'var(--mute)' }}>
                No CR emails pre-authorized yet.
              </p>
            ) : (
              <ul className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {crAllowlist.map((entry) => (
                  <li
                    key={entry.id}
                    className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <div className="min-w-0">
                      <p className="font-mono truncate" style={{ color: 'var(--ink)' }}>{entry.email}</p>
                      <p className="mt-0.5" style={{ color: 'var(--mute)' }}>{entry.label || 'CR'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onRemoveCrEmail(entry.id)}
                      aria-label={`Remove ${entry.email} from CR list`}
                      className="f-ic !w-7 !h-7 shrink-0"
                      style={{ color: '#ef6b7e' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: REQUESTS INBOX (ADMIN ONLY) */}
      {isAdmin && activeTab === 'requests' && (
        <AdminRequestsPanel
          requests={adminRequests}
          currentRole="admin"
          currentUserId={currentUserId}
          onCreateRequest={onCreateAdminRequest}
          onUpdateRequest={onUpdateAdminRequest}
          onDeleteRequest={onDeleteAdminRequest}
        />
      )}
    </div>
  );
}
