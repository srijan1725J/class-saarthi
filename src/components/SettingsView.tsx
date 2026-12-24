import { useState, type FormEvent } from 'react';
import { Cloud, LogIn, LogOut, Plus, RotateCcw, Shield, Trash2 } from 'lucide-react';
import type {
  AdminRequest,
  AdminRequestCategory,
  AdminRequestStatus,
  ClassConfig,
  ClassMemberRole,
  CrAllowlistEntry,
  UserRole,
} from '../types/domain';
import { AdminRequestsPanel } from './AdminRequestsPanel';

interface SettingsViewProps {
  isAuthenticated: boolean;
  userEmail: string;
  userName: string;
  userRollNo: string;
  userBranch: string;
  userYear: string;
  currentUserId: string;
  currentRole: UserRole;
  config: ClassConfig;
  members: ClassMemberRole[];
  crAllowlist: CrAllowlistEntry[];
  adminRequests: AdminRequest[];
  canManageClassWide: boolean;
  hasCloudData: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onUpdateProfile: (displayName: string, rollNo: string) => Promise<void> | void;
  onUpdateConfig: (next: ClassConfig) => Promise<void> | void;
  onUpdateMemberRole: (member: ClassMemberRole, role: UserRole) => void;
  onAddCrEmail: (email: string, label: string) => Promise<void> | void;
  onRemoveCrEmail: (allowId: string) => Promise<void> | void;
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
  onInitializeCloudDefaults: () => Promise<void> | void;
  onResetLocalDemo: () => void;
  previewRole: UserRole;
  onChangePreviewRole: (role: UserRole) => void;
}

export function SettingsView({
  isAuthenticated,
  userEmail,
  userName,
  userRollNo,
  userBranch,
  userYear,
  currentUserId,
  currentRole,
  config,
  members,
  crAllowlist,
  adminRequests,
  canManageClassWide,
  hasCloudData,
  onSignIn,
  onSignOut,
  onUpdateProfile,
  onUpdateConfig,
  onUpdateMemberRole,
  onAddCrEmail,
  onRemoveCrEmail,
  onCreateAdminRequest,
  onUpdateAdminRequest,
  onDeleteAdminRequest,
  onInitializeCloudDefaults,
  onResetLocalDemo,
  previewRole,
  onChangePreviewRole,
}: SettingsViewProps) {
  const [nameInput, setNameInput] = useState(userName);
  const [rollInput, setRollInput] = useState(userRollNo);
  const [profileSaved, setProfileSaved] = useState('');

  const [semesterName, setSemesterName] = useState(config.semesterName);
  const [startDate, setStartDate] = useState(config.startDate);
  const [endDate, setEndDate] = useState(config.endDate);
  const [threshold, setThreshold] = useState(String(config.thresholdPercent));
  const [batchSize, setBatchSize] = useState(String(config.batchSize));
  const [configSaved, setConfigSaved] = useState('');
  const [seeding, setSeeding] = useState(false);

  const [crEmail, setCrEmail] = useState('');
  const [crLabel, setCrLabel] = useState('');
  const [crError, setCrError] = useState('');

  async function handleProfileSubmit(e: FormEvent) {
    e.preventDefault();
    setProfileSaved('');
    await onUpdateProfile(nameInput.trim() || userName, rollInput.trim());
    setProfileSaved('Profile updated.');
  }

  async function handleConfigSubmit(e: FormEvent) {
    e.preventDefault();
    setConfigSaved('');
    await onUpdateConfig({
      ...config,
      semesterName: semesterName.trim() || config.semesterName,
      startDate,
      endDate,
      thresholdPercent: Math.max(50, Math.min(95, Number(threshold) || 75)),
      batchSize: Math.max(1, Math.min(500, Number(batchSize) || 80)),
      updatedAtMs: Date.now(),
    });
    setConfigSaved('Semester settings saved.');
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

  async function handleSeedCloud() {
    setSeeding(true);
    try {
      await onInitializeCloudDefaults();
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#F7F4EF] tracking-tight">
          Settings
        </h1>
        <p className="text-sm text-[#9398AC] mt-1">
          Your profile, class helpers, requests, and semester dates — kept simple.
        </p>
      </div>

      {/* Account & Cloud Sync */}
      <section className="glass-panel rounded-3xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Cloud className="w-5 h-5 text-[#38B2A3] mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-[#F7F4EF]">
                {isAuthenticated ? 'Cloud Sync Active' : 'Local Preview Mode'}
              </h2>
              <p className="text-xs text-[#9398AC] mt-1">
                {isAuthenticated
                  ? `Signed in as ${userEmail} · Role: ${currentRole.toUpperCase()}${
                      currentRole === 'student' && userBranch
                        ? ` · ${userBranch} (${userYear})`
                        : ''
                    }`
                  : 'Changes stay on this browser until you sign in with Google for live class sync across all 80 students.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#F7F4EF] bg-[#0B0D16]/75 border border-white/[0.08] rounded-lg hover:bg-white/[0.07] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#071312] bg-[#38B2A3] rounded-lg hover:bg-[#49C2B3] cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Sign In with Google
              </button>
            )}
          </div>
        </div>

        {/* Preview Role Switcher for testing Admin / CR / Student workflows */}
        {!isAuthenticated && (
          <div className="mt-5 pt-5 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#F7F4EF]">Preview Role</p>
              <p className="text-xs text-[#8B90A3]">
                Preview Admin inbox & CR allowlist, CR announcements & uploads, or normal Student view.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#0B0D16]/75 border border-white/[0.08] rounded-lg">
              {(['admin', 'cr', 'student'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChangePreviewRole(r)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    previewRole === r
                      ? 'bg-[#1C2327] text-[#F7F4EF]'
                      : 'text-[#8B90A3] hover:text-[#F7F4EF]'
                  }`}
                >
                  {r === 'admin' ? 'Admin' : r === 'cr' ? 'CR View' : 'Student'}
                </button>
              ))}
            </div>
          </div>
        )}

        {isAuthenticated && canManageClassWide && !hasCloudData && (
          <div className="mt-5 pt-5 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#9398AC]">
              Your shared Firestore class database is empty. Load the 5 starter Chemical Engineering subjects and sample weekly schedule to get started.
            </p>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedCloud}
              className="px-4 py-2 text-xs font-semibold text-[#071312] bg-[#E5A952] rounded-lg hover:bg-[#EDB769] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {seeding ? 'Loading...' : 'Initialize Class Defaults'}
            </button>
          </div>
        )}
      </section>

      {/* Request to Admin Inbox / Composer */}
      <AdminRequestsPanel
        requests={adminRequests}
        currentRole={currentRole}
        currentUserId={currentUserId}
        onCreateRequest={onCreateAdminRequest}
        onUpdateRequest={onUpdateAdminRequest}
        onDeleteRequest={onDeleteAdminRequest}
      />

      {/* Pre-authorized CR Emails (Admin Only) */}
      {currentRole === 'admin' && (
        <section className="glass-panel rounded-3xl overflow-hidden">
          <div className="p-5 sm:px-6 border-b border-white/[0.08]">
            <h2 className="text-base font-semibold text-[#F7F4EF]">
              Pre-Authorized CR Emails
            </h2>
            <p className="text-xs text-[#9398AC] mt-0.5">
              Add your 1–2 CR email IDs anytime. When they sign in with Google, they are automatically granted CR access (announcements & document uploads) and skip the branch/year prompt.
            </p>
          </div>
          <form
            onSubmit={handleAddCrSubmit}
            className="p-5 sm:px-6 border-b border-white/[0.08] flex flex-col sm:flex-row gap-2.5 bg-[#0B0D16]/75/40"
          >
            <input
              type="email"
              value={crEmail}
              onChange={(e) => setCrEmail(e.target.value)}
              placeholder="cr.email@nitrr.ac.in"
              required
              aria-label="CR email address"
              className="flex-1 min-w-0 px-3 py-2 text-xs font-mono border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
            />
            <input
              type="text"
              value={crLabel}
              onChange={(e) => setCrLabel(e.target.value)}
              placeholder="Label (e.g. Primary CR)"
              maxLength={80}
              aria-label="CR label"
              className="sm:w-52 px-3 py-2 text-xs border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#38B2A3] text-[#071312] rounded-lg hover:bg-[#49C2B3] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Authorize CR
            </button>
          </form>
          {crError && (
            <p className="px-6 pt-3 text-xs font-medium text-[#F87171]" role="alert">
              {crError}
            </p>
          )}
          {crAllowlist.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#8B90A3]">
              No CR emails pre-authorized yet. Add one above whenever you are ready.
            </p>
          ) : (
            <ul className="divide-y divide-white/[0.06]/70">
              {crAllowlist.map((entry) => (
                <li
                  key={entry.id}
                  className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[#F7F4EF] truncate">{entry.email}</p>
                    <p className="text-[#8B90A3] mt-0.5">{entry.label || 'CR'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveCrEmail(entry.id)}
                    aria-label={`Remove ${entry.email} from CR list`}
                    className="p-1.5 text-[#8B90A3] hover:text-[#F87171] hover:bg-[#F87171]/10 rounded-lg cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile */}
        <form
          onSubmit={handleProfileSubmit}
          className="glass-panel rounded-3xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#F7F4EF]">Profile</h2>
          <label className="block">
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              Display Name
            </span>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              maxLength={100}
              className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              NIT Raipur Roll Number
            </span>
            <input
              type="text"
              value={rollInput}
              onChange={(e) => setRollInput(e.target.value)}
              placeholder="e.g. 25114021"
              maxLength={32}
              className="w-full px-3 py-2 text-sm font-mono border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
            />
          </label>
          {currentRole === 'student' && (userBranch || userYear) && (
            <p className="text-xs text-[#8B90A3]">
              Registered as <span className="text-[#9398AC]">{userBranch}</span> ·{' '}
              <span className="text-[#9398AC]">{userYear}</span>
            </p>
          )}
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs font-medium text-[#4ADE80]">{profileSaved}</span>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-[#071312] bg-[#38B2A3] rounded-lg hover:bg-[#49C2B3] cursor-pointer"
            >
              Save Profile
            </button>
          </div>
        </form>

        {/* Semester Rules */}
        <form
          onSubmit={handleConfigSubmit}
          className="glass-panel rounded-3xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#F7F4EF]">
            Semester Configuration
          </h2>
          <label className="block">
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              Semester Title
            </span>
            <input
              type="text"
              disabled={!canManageClassWide}
              value={semesterName}
              onChange={(e) => setSemesterName(e.target.value)}
              maxLength={100}
              className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] disabled:opacity-50"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Start Date
              </span>
              <input
                type="date"
                disabled={!canManageClassWide}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] disabled:opacity-50"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                End Date
              </span>
              <input
                type="date"
                disabled={!canManageClassWide}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] disabled:opacity-50"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Min Attendance (%)
              </span>
              <input
                type="number"
                min={50}
                max={95}
                disabled={!canManageClassWide}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] disabled:opacity-50"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Batch Size
              </span>
              <input
                type="number"
                min={1}
                max={500}
                disabled={!canManageClassWide}
                value={batchSize}
                onChange={(e) => setBatchSize(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] disabled:opacity-50"
              />
            </label>
          </div>
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs font-medium text-[#4ADE80]">{configSaved}</span>
            {canManageClassWide && (
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-[#071312] bg-[#38B2A3] rounded-lg hover:bg-[#49C2B3] cursor-pointer"
              >
                Save Semester Rules
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Role Directory */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="p-5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F7F4EF] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#38B2A3]" aria-hidden="true" />
              Class Role Directory (Admin, CR & Students)
            </h2>
            <p className="text-xs text-[#8B90A3] mt-0.5">
              Promote registered members to CR to grant announcement, mass-bunk, and document upload access.
            </p>
          </div>
          {!isAuthenticated && (
            <button
              type="button"
              onClick={onResetLocalDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#9398AC] border border-white/[0.08] rounded-lg hover:bg-white/[0.07] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Preview
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#0B0D16]/75/60 text-xs font-medium text-[#9398AC]">
                <th className="py-3 px-5">Member</th>
                <th className="py-3 px-4">Roll No.</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4 text-right">Permission</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]/70 text-sm">
              {members.map((m) => (
                <tr key={m.uid}>
                  <td className="py-3 px-5 font-medium text-[#F7F4EF]">{m.displayName}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#9398AC]">
                    {m.rollNo || '—'}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold text-[#38B2A3] uppercase">
                    {m.role}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {currentRole === 'admin' && m.role !== 'admin' ? (
                      <select
                        aria-label={`Set role for ${m.displayName}`}
                        value={m.role}
                        onChange={(e) => onUpdateMemberRole(m, e.target.value as UserRole)}
                        className="px-2.5 py-1 text-xs border border-white/[0.08] rounded-md bg-[#0B0D16]/75 text-[#F7F4EF]"
                      >
                        <option value="student">Student</option>
                        <option value="cr">CR</option>
                      </select>
                    ) : (
                      <span className="text-xs text-[#8B90A3]">
                        {m.role === 'admin' ? 'Owner' : 'Admin manages'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
