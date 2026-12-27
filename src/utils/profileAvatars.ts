export const DEFAULT_AVATAR = '/avatars/avatar-1.svg';
export const DB_AVATAR_PREFIX = 'db-avatar:';

export const PRESET_AVATARS: Array<{ id: string; label: string; url: string }> = [
  { id: 'wing', label: 'Navy Wing', url: '/avatars/avatar-1.svg' },
  { id: 'candidate', label: 'Slate Badge', url: '/avatars/avatar-2.svg' },
  { id: 'star', label: 'Olive Star', url: '/avatars/avatar-3.svg' },
  { id: 'shield', label: 'Air Shield', url: '/avatars/avatar-4.svg' },
  { id: 'crosshair', label: 'Brass Target', url: '/avatars/avatar-5.svg' },
  { id: 'chevrons', label: 'Chevrons', url: '/avatars/avatar-6.svg' },
];

export function parseDbAvatarRef(raw: string | null | undefined): { uid: string; version: string } | null {
  if (!raw || !raw.startsWith(DB_AVATAR_PREFIX)) return null;
  const rest = raw.slice(DB_AVATAR_PREFIX.length);
  const [uid, query = ''] = rest.split('?');
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  const params = new URLSearchParams(query);
  return { uid, version: params.get('v') || '0' };
}

export function isValidAvatarUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  if (parseDbAvatarRef(trimmed)) return true;
  if (trimmed.startsWith('/avatars/') && /^\/avatars\/[a-z0-9_-]+\.svg$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
