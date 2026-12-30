import { useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  Eye,
  Lightbulb,
  LogIn,
  LogOut,
  Palette,
  Shield,
  Sparkles,
} from 'lucide-react';
import type {
  AdminRequest,
  AdminRequestCategory,
  AdminRequestStatus,
  UserRole,
} from '../types/domain';
import { STUDY_SCENES, type StudySceneId } from './AmbientBackdrop';
import { AdminRequestsPanel } from './AdminRequestsPanel';

const BRANCH_OPTIONS = [
  'Chemical Engineering',
  'Computer Science & Engineering',
  'Electrical Engineering',
  'Electronics & Communication',
  'Mechanical Engineering',
  'Civil Engineering',
  'Metallurgical & Materials',
  'Mining Engineering',
  'Biomedical Engineering',
  'Biotechnology',
  'Information Technology',
  'Architecture',
];

const YEAR_OPTIONS = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  '5th Year',
];

const VIEW_MODES: Array<{ id: UserRole; label: string }> = [
  { id: 'admin', label: 'Admin' },
  { id: 'cr', label: 'CR' },
  { id: 'student', label: 'Student' },
];

interface SettingsViewProps {
  isAuthenticated: boolean;
  userEmail: string;
  userName: string;
  userRollNo: string;
  userBranch: string;
  userYear: string;
  userPhotoUrl?: string | null;
  currentUserId: string;
  currentRole: UserRole;
  isRealAdmin?: boolean;
  adminViewMode?: UserRole;
  onChangeAdminViewMode?: (mode: UserRole) => void;
  adminRequests: AdminRequest[];
  canManageClassWide: boolean;
  sceneId?: StudySceneId;
  onChangeScene?: (sceneId: StudySceneId) => void;
  showParticles?: boolean;
  onToggleParticles?: () => void;
  browserNotifEnabled?: boolean;
  onToggleBrowserNotif?: () => void;
  googleAllowed?: boolean;
  googleConnected?: boolean;
  onConnectGoogle?: () => void;
  onOpenAdmin?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onUpdateProfile: (
    displayName: string,
    rollNo: string,
    branch: string,
    year: string
  ) => Promise<void> | void;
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
  onOpenFeatureRequest?: () => void;
}

export function SettingsView({
  isAuthenticated,
  userEmail,
  userName,
  userRollNo,
  userBranch,
  userYear,
  userPhotoUrl,
  currentUserId,
  currentRole,
  isRealAdmin = false,
  adminViewMode = 'admin',
  onChangeAdminViewMode,
  adminRequests,
  canManageClassWide,
  sceneId = 'twilight',
  onChangeScene,
  showParticles = true,
  onToggleParticles,
  browserNotifEnabled = false,
  onToggleBrowserNotif,
  googleAllowed = false,
  googleConnected = false,
  onConnectGoogle,
  onOpenAdmin,
  onSignIn,
  onSignOut,
  onUpdateProfile,
  onCreateAdminRequest,
  onUpdateAdminRequest,
  onDeleteAdminRequest,
  onOpenFeatureRequest,
}: SettingsViewProps) {
  const [nameInput, setNameInput] = useState(userName);
  const [rollInput, setRollInput] = useState(userRollNo);
  const [branchInput, setBranchInput] = useState(userBranch || 'Chemical Engineering');
  const [yearInput, setYearInput] = useState(userYear || '1st Year');
  const [profileSaved, setProfileSaved] = useState('');

  useEffect(() => {
    setNameInput(userName);
    setRollInput(userRollNo);
    setBranchInput(userBranch || 'Chemical Engineering');
    setYearInput(userYear || '1st Year');
  }, [userName, userRollNo, userBranch, userYear]);

  const initial = (userName?.trim()?.[0] || 'U').toUpperCase();
  const branchChoices =
    branchInput && !BRANCH_OPTIONS.includes(branchInput)
      ? [branchInput, ...BRANCH_OPTIONS]
      : BRANCH_OPTIONS;
  const yearChoices =
    yearInput && !YEAR_OPTIONS.includes(yearInput)
      ? [yearInput, ...YEAR_OPTIONS]
      : YEAR_OPTIONS;

  async function handleProfileSubmit(e: FormEvent) {
    e.preventDefault();
    setProfileSaved('');
    await onUpdateProfile(
      nameInput.trim() || userName || 'Student',
      rollInput.trim(),
      branchInput.trim(),
      yearInput.trim()
    );
    setProfileSaved('Saved.');
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight leading-none"
            style={{ fontFamily: 'var(--num)', color: 'var(--ink)' }}
          >
            Profile
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--mute)' }}>
            Your account, preferences, and messages.
          </p>
        </div>
        {onOpenFeatureRequest && (
          <button
            type="button"
            onClick={onOpenFeatureRequest}
            className="f-btn text-xs self-start sm:self-auto"
          >
            <Lightbulb className="w-3.5 h-3.5" style={{ color: 'var(--sun)' }} aria-hidden="true" />
            Message Admin
          </button>
        )}
      </div>

      {/* Admin View Mode Switcher (only shown to real Admin) */}
      {isRealAdmin && onChangeAdminViewMode && (
        <section className="f-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--well)', color: 'var(--sun)' }}
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                View mode
              </h2>
              <p className="text-xs" style={{ color: 'var(--mute)' }}>
                Preview the app as Admin, CR, or Student.
              </p>
            </div>
          </div>
          <div className="f-seg self-start sm:self-auto" role="group" aria-label="View mode">
            {VIEW_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={adminViewMode === m.id}
                onClick={() => onChangeAdminViewMode(m.id)}
                className="px-4 min-h-[34px] text-xs"
              >
                {m.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Profile Hero & Sign Out */}
      <section className="f-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="w-16 h-16 rounded-full overflow-hidden text-xl font-bold flex items-center justify-center shrink-0"
              style={{
                background: 'var(--well)',
                color: 'var(--sun)',
                border: '2px solid var(--sun)',
              }}
            >
              {userPhotoUrl ? (
                <img
                  src={userPhotoUrl}
                  alt={userName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                initial
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className="text-xl font-semibold truncate"
                  style={{ color: 'var(--ink)' }}
                >
                  {userName || 'Student'}
                </h2>
                <span
                  className="text-[10.5px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--accent-teal)' }}
                >
                  {currentRole}
                </span>
              </div>
              <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--mute)' }}>
                {isAuthenticated ? userEmail : 'Not signed in'}
              </p>
              {(userBranch || userYear || userRollNo) && (
                <p className="text-xs mt-1" style={{ color: 'var(--ink)' }}>
                  {[userBranch, userYear, userRollNo ? `Roll ${userRollNo}` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAuthenticated && canManageClassWide && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="f-btn f-btn-hot text-xs"
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                {currentRole === 'admin' ? 'Admin Console' : 'CR Console'}
              </button>
            )}
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onSignOut}
                className="f-btn text-xs"
                style={{ color: 'var(--hot)' }}
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Log Out
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="f-btn f-btn-hot text-xs"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Sign In with Google
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Personal Details + Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleProfileSubmit} className="f-card space-y-4">
          <div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--ink)' }}>
              Your details
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
              Name, branch, year, and roll number.
            </p>
          </div>

          <label className="block">
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Full Name
            </span>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              maxLength={100}
              required
              className="f-input text-sm"
            />
          </label>

          <div className="space-y-3.5">
            <div>
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                Branch
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Branch">
                {branchChoices.map((b) => {
                  const active = branchInput === b;
                  return (
                    <button
                      key={b}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setBranchInput(b)}
                      className="px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        background: active ? 'var(--grad)' : 'var(--well)',
                        color: active ? 'var(--on)' : 'var(--mute)',
                        border: active ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
                Year
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Year">
                {yearChoices.map((y) => {
                  const active = yearInput === y;
                  return (
                    <button
                      key={y}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setYearInput(y)}
                      className="px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        background: active ? 'var(--grad)' : 'var(--well)',
                        color: active ? 'var(--on)' : 'var(--mute)',
                        border: active ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      {y}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <label className="block">
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Roll Number (optional)
            </span>
            <input
              type="text"
              value={rollInput}
              onChange={(e) => setRollInput(e.target.value)}
              placeholder="e.g. 25114021"
              maxLength={32}
              className="f-input text-sm font-mono"
            />
          </label>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-medium" style={{ color: 'var(--accent-teal)' }}>
              {profileSaved}
            </span>
            <button type="submit" className="f-btn f-btn-hot text-xs">
              Save
            </button>
          </div>
        </form>

        {/* Preferences */}
        <section className="f-card space-y-5">
          <div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--ink)' }}>
              Preferences
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--mute)' }}>
              Vibe, effects, and notifications.
            </p>
          </div>

          {onChangeScene && (
            <div className="space-y-2">
              <p
                className="text-xs font-medium inline-flex items-center gap-1.5"
                style={{ color: 'var(--mute)' }}
              >
                <Palette className="w-3.5 h-3.5" style={{ color: 'var(--sun)' }} aria-hidden="true" />
                Focus vibe
              </p>
              <div className="flex flex-wrap gap-1.5">
                {STUDY_SCENES.map((scene) => {
                  const selected = scene.id === sceneId;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => onChangeScene(scene.id)}
                      className="px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        background: selected ? 'var(--grad)' : 'var(--well)',
                        color: selected ? 'var(--on)' : 'var(--mute)',
                        border: selected ? '1px solid transparent' : '1px solid var(--line)',
                      }}
                    >
                      {scene.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-3 pt-3" style={{ borderTop: '1px solid var(--line)' }}>
            {onToggleParticles && (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--sun)' }} aria-hidden="true" />
                  <div>
                    <p className="text-xs font-medium" style={{ color: 'var(--ink)' }}>
                      Sparkles in Focus
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--mute)' }}>
                      Gentle drifting particles
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleParticles}
                  className="f-btn !min-h-[32px] !px-3.5 text-xs"
                  style={
                    showParticles
                      ? { background: 'var(--grad)', color: 'var(--on)' }
                      : undefined
                  }
                >
                  {showParticles ? 'On' : 'Off'}
                </button>
              </div>
            )}

            {onToggleBrowserNotif && (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {browserNotifEnabled ? (
                    <Bell className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
                  ) : (
                    <BellOff className="w-4 h-4 shrink-0" style={{ color: 'var(--mute)' }} aria-hidden="true" />
                  )}
                  <div>
                    <p className="text-xs font-medium" style={{ color: 'var(--ink)' }}>
                      Desktop alerts
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--mute)' }}>
                      Notify when new notices arrive
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleBrowserNotif}
                  className="f-btn !min-h-[32px] !px-3.5 text-xs"
                  style={
                    browserNotifEnabled
                      ? { background: 'var(--grad)', color: 'var(--on)' }
                      : undefined
                  }
                >
                  {browserNotifEnabled ? 'On' : 'Enable'}
                </button>
              </div>
            )}

            {googleAllowed && (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-teal)' }} aria-hidden="true" />
                  <div>
                    <p className="text-xs font-medium" style={{ color: 'var(--ink)' }}>
                      Google Calendar
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--mute)' }}>
                      {googleConnected ? 'Connected' : 'Sync events in Schedule'}
                    </p>
                  </div>
                </div>
                {googleConnected ? (
                  <span className="text-xs font-semibold" style={{ color: 'var(--accent-teal)' }}>
                    Synced
                  </span>
                ) : onConnectGoogle ? (
                  <button
                    type="button"
                    onClick={onConnectGoogle}
                    className="f-btn !min-h-[32px] !px-3.5 text-xs"
                  >
                    Connect
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Simple Message Admin Panel for Students & CRs */}
      {currentRole !== 'admin' && (
        <AdminRequestsPanel
          requests={adminRequests}
          currentRole={currentRole}
          currentUserId={currentUserId}
          onCreateRequest={onCreateAdminRequest}
          onUpdateRequest={onUpdateAdminRequest}
          onDeleteRequest={onDeleteAdminRequest}
        />
      )}
    </div>
  );
}
