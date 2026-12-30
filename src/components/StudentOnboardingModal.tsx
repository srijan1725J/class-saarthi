import { useEffect, useState, type FormEvent } from 'react';

interface StudentOnboardingModalProps {
  open: boolean;
  displayName: string;
  userEmail: string;
  initialRollNo: string;
  initialBranch?: string;
  initialYear?: string;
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

const YEAR_OPTIONS = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  '5th Year',
];

export function StudentOnboardingModal({
  open,
  displayName,
  userEmail,
  initialRollNo,
  initialBranch,
  initialYear,
  onComplete,
}: StudentOnboardingModalProps) {
  const [name, setName] = useState(displayName);
  const [rollNo, setRollNo] = useState(initialRollNo);
  const [branch, setBranch] = useState(initialBranch || 'Chemical Engineering');
  const [year, setYear] = useState(
    initialYear && YEAR_OPTIONS.includes(initialYear) ? initialYear : '1st Year'
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(displayName);
    setRollNo(initialRollNo);
    setBranch(
      initialBranch && BRANCH_OPTIONS.includes(initialBranch)
        ? initialBranch
        : 'Chemical Engineering'
    );
    setYear(
      initialYear && YEAR_OPTIONS.includes(initialYear) ? initialYear : '1st Year'
    );
    setError('');
  }, [open, displayName, initialRollNo, initialBranch, initialYear]);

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
      className="fixed inset-0 z-50 bg-black/72 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div
        className="f-card w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl"
        style={{ background: 'var(--card)' }}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 flex items-center justify-center shrink-0">
            <img
              src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
              alt="Class Sarthi"
              className="w-10 h-10 object-contain"
            />
          </div>
          <div>
            <h2
              id="onboarding-title"
              className="text-lg font-semibold"
              style={{ color: 'var(--ink)' }}
            >
              Complete Student Profile
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--mute)' }}>
              Welcome{' '}
              <span className="font-mono" style={{ color: 'var(--ink)' }}>
                {userEmail}
              </span>
              . Add your name, branch, and year to personalize your planner.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Full Name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="f-input text-sm"
            />
          </label>

          <div>
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Branch
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Branch">
              {BRANCH_OPTIONS.map((b) => {
                const active = branch === b;
                return (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBranch(b)}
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
              {YEAR_OPTIONS.map((y) => {
                const active = year === y;
                return (
                  <button
                    key={y}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setYear(y)}
                    className="px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer"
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

          <label className="block">
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--mute)' }}>
              Roll Number (optional)
            </span>
            <input
              type="text"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              maxLength={32}
              placeholder="e.g. 25114021"
              className="f-input text-sm font-mono"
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
            className="f-btn f-btn-hot w-full text-sm disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Enter Class Sarthi'}
          </button>
        </form>
      </div>
    </div>
  );
}
