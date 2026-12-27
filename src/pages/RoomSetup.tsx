import { useState } from 'react';
import { ArrowRight, KeyRound, Pencil, Plus, X } from 'lucide-react';
import { AvatarImage } from '../components/AvatarImage';
import { ProfileEditor } from '../components/ProfileEditor';
import { useAimbook } from '../context/AimbookContext';

export function RoomSetup() {
  const { user, createRoom, joinRoomByCode, signOut } = useAimbook();
  const [roomName, setRoomName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [mode, setMode] = useState<'choose' | 'create' | 'join'>('choose');
  const [editingProfile, setEditingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!roomName.trim()) {
      setError('Enter a name for your Squad.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const err = await createRoom(roomName);
      if (err) setError(err);
    } catch {
      setError('Could not create the room right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const err = await joinRoomByCode(inviteCode);
      if (err) setError(err);
    } catch {
      setError('Could not join the room right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInviteChange = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setInviteCode(clean.length > 3 ? `${clean.slice(0, 3)}-${clean.slice(3)}` : clean);
    if (error) setError(null);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="w-full max-w-[960px] mx-auto px-6 h-16 flex items-center justify-between border-b border-slate-200">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900">Aimbook</span>
        <button
          type="button"
          onClick={() => void signOut()}
          className="text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          Sign out
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <AvatarImage
                src={user?.photoURL}
                name={user?.name || 'AB'}
                className="w-12 h-12 border border-slate-200"
                textClassName="text-sm"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#1D4ED8] truncate">Hi {user?.name}</p>
                <p className="text-xs text-slate-500 truncate">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingProfile((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
            >
              {editingProfile ? (
                <>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Close
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit Name &amp; Photo
                </>
              )}
            </button>
          </div>

          {editingProfile && (
            <div className="mt-5 bg-white border border-slate-200 rounded-xl p-5">
              <ProfileEditor
                compact
                onSaved={() => setEditingProfile(false)}
              />
            </div>
          )}

          <h1 className="mt-6 text-3xl font-bold tracking-tight text-slate-900">
            Open your Study Room
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Create a room for your Squad or join a friend’s room with their invite code.
          </p>

          {mode === 'choose' && (
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('create');
                }}
                className="text-left p-6 bg-white border border-slate-200 rounded-xl hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                <Plus className="w-5 h-5 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="mt-4 text-base font-semibold text-slate-900">Create Room</h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Start a new room and share the code with your friends.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('join');
                }}
                className="text-left p-6 bg-white border border-slate-200 rounded-xl hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                <KeyRound className="w-5 h-5 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="mt-4 text-base font-semibold text-slate-900">Join Room</h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Enter a code like <span className="font-mono">AF7-K92</span> to join your Squad.
                </p>
              </button>
            </div>
          )}

          {mode === 'create' && (
            <form onSubmit={handleCreate} className="mt-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <label htmlFor="room-name" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Squad Name
                </label>
                <input
                  id="room-name"
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="e.g., Morning Squad"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
                />
              </div>
              {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setMode('choose')}
                  className="text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  {submitting ? 'Creating...' : 'Create Room'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </form>
          )}

          {mode === 'join' && (
            <form onSubmit={handleJoin} className="mt-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <label htmlFor="invite-code" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Invite Code
                </label>
                <input
                  id="invite-code"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  value={inviteCode}
                  onChange={(e) => handleInviteChange(e.target.value)}
                  placeholder="AF7-K92"
                  maxLength={7}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tracking-wider uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Dash is added automatically — paste or type the 6 characters.
                </p>
              </div>
              {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setMode('choose')}
                  className="text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  {submitting ? 'Joining...' : 'Join Room'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
