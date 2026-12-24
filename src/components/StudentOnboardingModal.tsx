import { useState, type FormEvent } from 'react';
import { GraduationCap } from 'lucide-react';

interface StudentOnboardingModalProps {
  open: boolean;
  displayName: string;
  userEmail: string;
  initialRollNo: string;
  onComplete: (payload: {
    displayName: string;
    rollNo: string;
    branch: string;
    year: string;
  }) => Promise<void> | void;
}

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

const YEAR_OPTIONS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];

export function StudentOnboardingModal({
  open,
  displayName,
  userEmail,
  initialRollNo,
  onComplete,
}: StudentOnboardingModalProps) {
  const [name, setName] = useState(displayName);
  const [rollNo, setRollNo] = useState(initialRollNo);
  const [branch, setBranch] = useState('Chemical Engineering');
  const [year, setYear] = useState('1st Year');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!branch.trim() || !year.trim()) {
      setError('Please select both your branch and year.');
      return;
    }
    setSaving(true);
    try {
      await onComplete({
        displayName: name.trim() || displayName || 'Student',
        rollNo: rollNo.trim(),
        branch: branch.trim(),
        year: year.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save details.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="glass-panel-strong rounded-3xl w-full max-w-md p-6 sm:p-7 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#38B2A3]/15 text-[#38B2A3] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="onboarding-title" className="text-lg font-semibold text-[#F7F4EF]">
              Complete Student Profile
            </h2>
            <p className="text-xs text-[#9398AC] mt-1">
              Welcome <span className="font-mono text-[#F7F4EF]">{userEmail}</span>. Confirm your branch and academic year once to personalize your workspace.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              Full Name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Branch
              </span>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              >
                {BRANCH_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
                Year
              </span>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
              >
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="block text-xs font-medium text-[#9398AC] mb-1.5">
              Roll Number (optional)
            </span>
            <input
              type="text"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              maxLength={32}
              placeholder="e.g. 25114021"
              className="w-full px-3 py-2 text-sm font-mono border border-white/[0.08] rounded-lg bg-[#0B0D16]/75 text-[#F7F4EF] focus:outline-none focus:border-[#38B2A3]"
            />
          </label>

          {error && (
            <p className="text-xs font-medium text-[#F87171]" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 text-sm font-semibold bg-[#38B2A3] text-[#071312] rounded-xl hover:bg-[#49C2B3] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : 'Enter ChemDesk'}
          </button>
        </form>
      </div>
    </div>
  );
}
