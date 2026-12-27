import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Loader2, RotateCcw } from 'lucide-react';
import { useAimbook } from '../context/AimbookContext';
import { uploadProfileAvatar } from '../firebase/authHelper';
import { DEFAULT_AVATAR, getInitials, isValidAvatarUrl, PRESET_AVATARS } from '../utils/profileAvatars';

interface ProfileEditorProps {
  compact?: boolean;
  onSaved?: () => void;
}

export function ProfileEditor({ compact = false, onSaved }: ProfileEditorProps) {
  const { user, firebaseUser, updateUserProfile, pushToast } = useAimbook();
  const [name, setName] = useState(user?.name || '');
  const [photoURL, setPhotoURL] = useState(user?.photoURL || DEFAULT_AVATAR);
  const [imgFailed, setImgFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setPhotoURL(user.photoURL || DEFAULT_AVATAR);
    setImgFailed(false);
  }, [user]);

  if (!user) return null;

  const googlePhoto = firebaseUser?.photoURL || '';
  const trimmedName = name.trim();
  const trimmedPhoto = photoURL.trim();
  const hasChanges =
    trimmedName !== user.name ||
    (trimmedPhoto || DEFAULT_AVATAR) !== (user.photoURL || DEFAULT_AVATAR);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploadedUrl = await uploadProfileAvatar(user.uid, file);
      setPhotoURL(uploadedUrl);
      setImgFailed(false);
      pushToast('Photo uploaded. Tap Save Profile to confirm.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || saving) return;
    if (trimmedName.length < 2) {
      setError('Enter your name (at least 2 characters).');
      return;
    }
    if (!isValidAvatarUrl(trimmedPhoto)) {
      setError('Enter a valid https:// photo link (under 500 characters) or pick a built-in avatar.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const ok = await updateUserProfile({
        name: trimmedName,
        photoURL: trimmedPhoto || DEFAULT_AVATAR,
      });
      if (ok) {
        onSaved?.();
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Current Avatar & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="relative w-16 h-16 rounded-full border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
          {!imgFailed && photoURL ? (
            <img
              src={photoURL}
              alt={name || 'Profile photo'}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-base font-semibold text-slate-700">
              {getInitials(name || user.name)}
            </span>
          )}
          {uploading && (
            <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center">
              <Loader2 className="w-5 h-5 text-white animate-spin" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
            {uploading ? 'Uploading...' : 'Upload Photo'}
          </button>
          {googlePhoto && (
            <button
              type="button"
              onClick={() => {
                setPhotoURL(googlePhoto);
                setImgFailed(false);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Use Google Photo
            </button>
          )}
        </div>
      </div>

      {/* Built-in Offline Avatars */}
      <div>
        <span className="block text-xs font-medium text-slate-700 mb-2">
          Or pick a built-in badge
        </span>
        <div className="flex flex-wrap items-center gap-2.5">
          {PRESET_AVATARS.map((preset) => {
            const active = photoURL === preset.url;
            return (
              <button
                key={preset.id}
                type="button"
                aria-label={`Choose ${preset.label} avatar`}
                title={preset.label}
                onClick={() => {
                  setPhotoURL(preset.url);
                  setImgFailed(false);
                  setError(null);
                }}
                className={`relative w-10 h-10 rounded-full overflow-hidden border-2 transition-transform cursor-pointer ${
                  active
                    ? 'border-[#1D4ED8] scale-105'
                    : 'border-transparent hover:border-slate-300'
                }`}
              >
                <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={compact ? 'setup-profile-name' : 'profile-name'} className="block text-xs font-medium text-slate-700 mb-1.5">
            Display Name
          </label>
          <input
            id={compact ? 'setup-profile-name' : 'profile-name'}
            type="text"
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder="Your full name"
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
          />
        </div>

        <div>
          <label htmlFor={compact ? 'setup-profile-photo' : 'profile-photo'} className="block text-xs font-medium text-slate-700 mb-1.5">
            Photo Link (optional)
          </label>
          <input
            id={compact ? 'setup-profile-photo' : 'profile-photo'}
            type="text"
            maxLength={500}
            value={photoURL}
            onChange={(e) => {
              setPhotoURL(e.target.value);
              setImgFailed(false);
              setError(null);
            }}
            placeholder="https://... or /avatars/avatar-1.svg"
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-3 pt-1">
        <button
          type="submit"
          disabled={saving || uploading || !hasChanges}
          className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors cursor-pointer"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="w-4 h-4" aria-hidden="true" />
          )}
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
}
