import { useEffect, useState } from 'react';
import { Sparkles, Video } from 'lucide-react';

interface ImageGeneratingCardProps {
  kind?: 'image' | 'video';
  isEdit?: boolean;
  prompt?: string;
}

const IMAGE_GENERATE_STEPS = [
  'جاري إنشاء الصورة...',
  'جاري رسم التكوين والألوان...',
  'جاري تحسين التفاصيل...',
  'لحظات وتكتمل الصورة...',
];

const IMAGE_EDIT_STEPS = [
  'جاري تعديل الصورة...',
  'جاري تطبيق التعديلات المطلوبة...',
  'جاري تحسين الجودة النهائية...',
  'لحظات وتكتمل الصورة...',
];

const VIDEO_GENERATE_STEPS = [
  'جاري تجهيز المشهد...',
  'جاري توليد إطارات الفيديو...',
  'جاري دمج الحركة والتفاصيل...',
  'لحظات ويكتمل المقطع...',
];

export function ImageGeneratingCard({ kind = 'image', isEdit, prompt }: ImageGeneratingCardProps) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const steps =
    kind === 'video'
      ? VIDEO_GENERATE_STEPS
      : isEdit
      ? IMAGE_EDIT_STEPS
      : IMAGE_GENERATE_STEPS;
  const stepIndex = Math.min(Math.floor(elapsedSec / 6), steps.length - 1);
  const Icon = kind === 'video' ? Video : Sparkles;

  return (
    <div className="my-1 w-full max-w-sm space-y-2.5">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
        <Icon className="h-3.5 w-3.5 animate-pulse text-[#0D8A6B] dark:text-[#10A37F]" />
        <span>{steps[stepIndex]}</span>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {elapsedSec}ث
        </span>
      </div>

      <div
        className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-[#191C22] ${
          kind === 'video' ? 'aspect-video' : 'aspect-square'
        }`}
      >
        {/* Soft ChatGPT-like breathing blurred color clouds */}
        <div
          className="image-glow-breathe absolute -top-10 -right-10 h-52 w-52 rounded-full bg-[#10A37F]/25 blur-3xl dark:bg-[#10A37F]/20"
          aria-hidden="true"
        />
        <div
          className="image-glow-breathe absolute -bottom-12 -left-10 h-56 w-56 rounded-full bg-sky-400/20 blur-3xl dark:bg-sky-500/18"
          style={{ animationDelay: '1.1s' }}
          aria-hidden="true"
        />
        <div
          className="image-glow-breathe absolute top-1/3 left-1/3 h-40 w-40 rounded-full bg-emerald-300/20 blur-2xl dark:bg-teal-400/15"
          style={{ animationDelay: '0.5s' }}
          aria-hidden="true"
        />

        {/* Sweeping shimmer overlay */}
        <div
          className="image-shimmer-sweep absolute inset-0 bg-gradient-to-r from-transparent via-white/35 to-transparent dark:via-white/10"
          aria-hidden="true"
        />

        {/* Subtle centered mark */}
        <div className="relative z-10 flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/70 text-[#0D8A6B] shadow-xs backdrop-blur-md dark:bg-white/10 dark:text-[#6EE7C7]">
            <Icon className="h-5 w-5 animate-pulse" />
          </div>
          {prompt && (
            <p className="line-clamp-2 max-w-[220px] text-xs text-slate-600/90 dark:text-slate-300/80">
              {prompt}
            </p>
          )}
          {kind === 'image' && elapsedSec >= 10 && (
            <p className="max-w-[230px] text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              نماذج الصور المجانية تعمل عبر خوادم AI Horde وقد تتأخر عند الازدحام — ينتقل التطبيق تلقائياً لأسرع نموذج متاح.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
