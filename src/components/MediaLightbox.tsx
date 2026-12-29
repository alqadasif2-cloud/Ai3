import { Download, FileText, X } from 'lucide-react';
import { Attachment } from '../types';
import { formatBytes, formatDuration } from '../lib/media';

interface MediaLightboxProps {
  attachment: Attachment | null;
  onClose: () => void;
}

export function MediaLightbox({ attachment, onClose }: MediaLightboxProps) {
  if (!attachment) return null;

  const handleDownload = () => {
    if (!attachment.dataUrl) return;
    const link = document.createElement('a');
    link.href = attachment.dataUrl;
    link.download = attachment.name || (attachment.kind === 'video' ? `unochat-video-${Date.now()}.mp4` : `unochat-file-${Date.now()}`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/92 p-4 pt-safe pb-safe"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div className="flex items-center justify-between gap-4 pb-3 text-white">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{attachment.name}</p>
          <p className="text-xs text-white/65 tabular-nums">
            {attachment.kind === 'video'
              ? `فيديو · ${formatDuration(attachment.durationSec)} · `
              : attachment.kind === 'file'
              ? 'ملف · '
              : 'صورة · '}
            {formatBytes(attachment.size)}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {attachment.dataUrl && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleDownload();
              }}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/20"
              aria-label="تحميل الملف"
              title="تحميل"
            >
              <Download className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/20"
            aria-label="إغلاق المعاينة"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className="flex flex-1 items-center justify-center overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {attachment.kind === 'image' ? (
          <img
            src={attachment.dataUrl}
            alt={attachment.name}
            className="max-h-full max-w-full rounded-xl object-contain"
          />
        ) : attachment.kind === 'file' ? (
          <div className="flex max-h-[80vh] w-full max-w-2xl flex-col gap-3 rounded-2xl border border-white/10 bg-[#181A1F] p-5 text-white">
            <div className="flex items-center gap-3">
              <FileText className="h-6 w-6 text-[#10A37F] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{attachment.name}</p>
                <p className="text-xs text-white/60">
                  {attachment.mimeType || 'ملف'} · {formatBytes(attachment.size)}
                </p>
              </div>
            </div>
            {attachment.textContent ? (
              <pre
                dir="auto"
                className="max-h-[55vh] overflow-auto rounded-xl bg-black/40 p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-200"
              >
                {attachment.textContent}
              </pre>
            ) : (
              <p className="text-xs text-white/65">
                هذا الملف ثنائي ولا يمكن معاينة نصه مباشرة. يمكنك تحميله من الزر بالأعلى.
              </p>
            )}
          </div>
        ) : (
          <div className="flex w-full max-w-3xl flex-col gap-4">
            {attachment.dataUrl ? (
              <video
                src={attachment.dataUrl}
                controls
                autoPlay
                playsInline
                className="max-h-[70vh] w-full rounded-xl bg-black"
              />
            ) : (
              <p className="text-center text-sm text-white/70">المقطع الأصلي غير مخزن محلياً.</p>
            )}
            {attachment.frames && attachment.frames.length > 0 && (
              <div>
                <p className="mb-2 text-xs text-white/70">
                  الإطارات المستخرجة المرسلة للنموذج ({attachment.frames.length})
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {attachment.frames.map((frame, i) => (
                    <div key={i} className="overflow-hidden rounded-lg bg-white/5">
                      <img
                        src={frame.dataUrl}
                        alt={`إطار ${i + 1}`}
                        className="aspect-video w-full object-cover"
                      />
                      <p className="px-1.5 py-0.5 text-center font-mono text-[10px] text-white/70 tabular-nums">
                        {formatDuration(frame.timestampSec)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
