import { useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import {
  getSafeExternalUrl,
  getVideoHostLabel,
  getYouTubeThumbnailUrl,
} from '../utils/examEngine';

interface TaskVideoPreviewProps {
  videoUrl?: string | null;
  videoCaption?: string | null;
  compact?: boolean;
}

export function TaskVideoPreview({
  videoUrl,
  videoCaption,
  compact = false,
}: TaskVideoPreviewProps) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const safeUrl = getSafeExternalUrl(videoUrl);
  if (!safeUrl) return null;

  const thumbnailUrl = !thumbFailed ? getYouTubeThumbnailUrl(safeUrl) : null;
  const hostLabel = getVideoHostLabel(safeUrl);
  const caption = videoCaption?.trim();

  return (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label={caption ? `Watch video: ${caption} on ${hostLabel}` : `Watch video on ${hostLabel}`}
      className={`group flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-blue-50/50 hover:border-blue-300 transition-colors no-underline cursor-pointer ${
        compact ? 'p-2' : 'p-2.5'
      }`}
    >
      {thumbnailUrl ? (
        <div
          className={`relative shrink-0 overflow-hidden rounded-lg bg-slate-900 ${
            compact ? 'w-24 aspect-video' : 'w-28 sm:w-36 aspect-video'
          }`}
        >
          <img
            src={thumbnailUrl}
            alt={caption || 'Video thumbnail'}
            loading="lazy"
            onError={() => setThumbFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-slate-900/25 group-hover:bg-slate-900/15 flex items-center justify-center transition-colors"
          >
            <span className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-sm">
              <Play className="w-4 h-4 fill-white ml-0.5" aria-hidden="true" />
            </span>
          </span>
        </div>
      ) : (
        <div
          className={`shrink-0 rounded-lg bg-slate-900 text-white flex items-center justify-center ${
            compact ? 'w-12 h-12' : 'w-14 h-12'
          }`}
        >
          <Play className="w-5 h-5 fill-white ml-0.5" aria-hidden="true" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        {caption ? (
          <p className="text-xs sm:text-sm font-medium text-slate-900 line-clamp-2 group-hover:text-[#1D4ED8] transition-colors">
            {caption}
          </p>
        ) : (
          <p className="text-xs sm:text-sm font-medium text-slate-900 group-hover:text-[#1D4ED8] transition-colors">
            Watch linked video
          </p>
        )}
        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8]">
          Click here to watch on {hostLabel}
          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
        </p>
      </div>
    </a>
  );
}
