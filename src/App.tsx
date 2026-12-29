import {
  ChangeEvent,
  ClipboardEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowUp,
  Brain,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Gauge,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Menu,
  MessageSquarePlus,
  MonitorOff,
  MonitorUp,
  Paperclip,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Video,
  X,
  Zap,
} from 'lucide-react';
import {
  AppSettings,
  Attachment,
  ChatMessage,
  Conversation,
  ModelInfo,
  ReasoningEffort,
} from './types';
import {
  clearAllConversations,
  deleteConversation,
  exportConversationsJson,
  importConversationsJson,
  loadAllConversations,
  loadSettings,
  saveConversation,
  saveSettings,
} from './lib/storage';
import {
  copyTextToClipboard,
  formatBytes,
  formatDuration,
  generateId,
  processGenericFile,
  processImageFile,
  processVideoFile,
} from './lib/media';
import {
  detectImageIntent,
  detectVideoIntent,
  fetchUnoRouterModelsWithFailover,
  generateImageWithFailover,
  generateVideoWithFailover,
  inferImageGenSupport,
  isBillingErrorMessage,
  isFreeModel,
  pickImageGenCandidates,
  sendChatCompletionWithFailover,
} from './lib/unorouter';
import { Sidebar } from './components/Sidebar';
import { ModelPickerModal } from './components/ModelPickerModal';
import { SettingsModal } from './components/SettingsModal';
import { ApkGuideModal } from './components/ApkGuideModal';
import { MarkdownMessage } from './components/MarkdownMessage';
import { MediaLightbox } from './components/MediaLightbox';
import { ImageGeneratingCard } from './components/ImageGeneratingCard';

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function buildTitle(text: string, attachments: Attachment[]): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned) return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
  const hasVideo = attachments.some((a) => a.kind === 'video');
  const hasImage = attachments.some((a) => a.kind === 'image');
  const hasFile = attachments.some((a) => a.kind === 'file');
  if (hasVideo) return 'تحليل مقطع فيديو';
  if (hasImage) return 'تحليل صورة';
  if (hasFile) return 'تحليل ملف أو مستند';
  return 'محادثة جديدة';
}

const STARTER_PROMPTS = [
  'اشرح لي فكرة معقدة بأسلوب بسيط مع مثال عملي',
  'اكتب لي كوداً نظيفاً ومنظماً لحل مشكلة برمجية',
  'ساعدني في صياغة رسالة احترافية ومختصرة',
  'اقترح خطة يومية عملية لرفع الإنتاجية',
];

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [dbReady, setDbReady] = useState(false);

  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [modelPickerFilter, setModelPickerFilter] = useState<string>('all');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [apkGuideOpen, setApkGuideOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [lightboxAttachment, setLightboxAttachment] = useState<Attachment | null>(null);

  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [mediaBusy, setMediaBusy] = useState<string | null>(null);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [imageModeEnabled, setImageModeEnabled] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);

  const activeKey = useMemo(() => {
    if (!settings.apiKeys.length) return null;
    return settings.apiKeys.find((k) => k.id === settings.activeKeyId) ?? settings.apiKeys[0];
  }, [settings.apiKeys, settings.activeKeyId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  // Sync theme with <html> and meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#111315' : '#FFFFFF');
    }
    saveSettings(settings);
  }, [settings]);

  // Load persisted conversations from IndexedDB on startup
  useEffect(() => {
    let mounted = true;
    loadAllConversations()
      .then((list) => {
        if (!mounted) return;
        setConversations(list);
        if (list.length > 0) {
          setActiveConversationId(list[0].id);
        }
      })
      .finally(() => {
        if (mounted) setDbReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Fetch models from UnoRouter with automatic failover across fixed keys
  const refreshModels = useCallback(async (): Promise<{ count: number; keyLabel: string; switched: boolean }> => {
    if (settings.apiKeys.length === 0) {
      setModels([]);
      setModelsError(null);
      throw new Error('لا توجد مفاتيح API افتراضية مضمّنة في هذه النسخة بعد.');
    }
    setModelsLoading(true);
    setModelsError(null);
    try {
      const { models: fetched, usedKey, switched } = await fetchUnoRouterModelsWithFailover(
        settings.apiKeys,
        settings.activeKeyId
      );
      setModels(fetched);
      setSettings((prev) => {
        const nextActiveKeyId = usedKey.id;
        let nextActiveModel = prev.activeModel;
        const modelExistsInFree = nextActiveModel
          ? fetched.some((m) => m.id === nextActiveModel)
          : false;
        if ((!nextActiveModel || !modelExistsInFree) && fetched.length > 0) {
          const chatCandidates = fetched.filter(
            (m) => !m.isImageGen && !m.isVideoGen && !m.isEmbedding
          );
          const pool = chatCandidates.length > 0 ? chatCandidates : fetched;
          const configuredDefault = usedKey.defaultModel;
          const hasConfigured =
            configuredDefault && pool.some((m) => m.id === configuredDefault);
          nextActiveModel =
            (hasConfigured ? configuredDefault : undefined) ??
            pool.find((m) => /gpt-4o-mini|gemini-2\.5-flash|gemini-3-flash|claude-haiku/i.test(m.id))?.id ??
            pool.find((m) => /gpt-4o|claude|gemini/i.test(m.id))?.id ??
            pool[0].id;
        }
        if (nextActiveKeyId === prev.activeKeyId && nextActiveModel === prev.activeModel) {
          return prev;
        }
        return { ...prev, activeKeyId: nextActiveKeyId, activeModel: nextActiveModel };
      });
      return { count: fetched.length, keyLabel: usedKey.label, switched };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر جلب النماذج';
      setModelsError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setModelsLoading(false);
    }
  }, [settings.apiKeys, settings.activeKeyId]);

  const initialFetchDoneRef = useRef(false);
  useEffect(() => {
    if (settings.apiKeys.length === 0) {
      setModels([]);
      initialFetchDoneRef.current = false;
      return;
    }
    if (initialFetchDoneRef.current) return;
    initialFetchDoneRef.current = true;
    void refreshModels().catch(() => {
      // Error is stored in modelsError state
    });
  }, [settings.apiKeys.length, refreshModels]);

  // Close attach popover on outside click
  useEffect(() => {
    if (!attachMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setAttachMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [attachMenuOpen]);

  // Keep live screen share video element bound and clean up on unmount
  useEffect(() => {
    screenStreamRef.current = screenStream;
    const el = screenVideoRef.current;
    if (el) {
      el.srcObject = screenStream;
      if (screenStream) {
        void el.play().catch(() => {});
      }
    }
  }, [screenStream]);

  useEffect(() => {
    return () => {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Auto-grow textarea height
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  // Smooth scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: isGenerating ? 'auto' : 'smooth' });
  }, [activeConversation?.messages.length, isGenerating, activeConversation?.messages[activeConversation.messages.length - 1]?.content]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleFavorite = (modelId: string) => {
    setSettings((prev) => {
      const exists = prev.favoriteModels.includes(modelId);
      return {
        ...prev,
        favoriteModels: exists
          ? prev.favoriteModels.filter((m) => m !== modelId)
          : [modelId, ...prev.favoriteModels],
      };
    });
  };

  const handleAddCustomModel = (modelId: string) => {
    setSettings((prev) => ({
      ...prev,
      customModels: prev.customModels.includes(modelId)
        ? prev.customModels
        : [modelId, ...prev.customModels],
    }));
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setIsGenerating(false);
    setActiveConversationId(null);
    setInput('');
    setPendingAttachments([]);
    setComposerNotice(null);
  };

  const handleRenameChat = async (id: string, title: string) => {
    let updated: Conversation | null = null;
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        updated = { ...c, title, updatedAt: Date.now() };
        return updated;
      })
    );
    if (updated) await saveConversation(updated);
  };

  const handleDeleteChat = async (id: string) => {
    await deleteConversation(id);
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (activeConversationId === id) {
        setActiveConversationId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleClearAllChats = async () => {
    abortRef.current?.abort();
    setIsGenerating(false);
    await clearAllConversations();
    setConversations([]);
    setActiveConversationId(null);
  };

  const handleImportBackup = async (file: File) => {
    const count = await importConversationsJson(file);
    const list = await loadAllConversations();
    setConversations(list);
    if (list.length > 0 && !activeConversationId) {
      setActiveConversationId(list[0].id);
    }
    return count;
  };

  // Media handling
  const processSelectedFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setComposerNotice(null);

    for (const file of list) {
      try {
        if (file.type.startsWith('image/')) {
          setMediaBusy('جاري تجهيز الصورة...');
          const att = await processImageFile(file);
          setPendingAttachments((prev) => [...prev, att]);
        } else if (file.type.startsWith('video/')) {
          setMediaBusy(
            settings.videoMode === 'frames'
              ? `جاري استخراج ${settings.videoFrameCount} إطارات من الفيديو...`
              : 'جاري تجهيز مقطع الفيديو...'
          );
          const att = await processVideoFile(file, settings.videoFrameCount, settings.videoMode);
          setPendingAttachments((prev) => [...prev, att]);
        } else {
          setMediaBusy(`جاري تجهيز الملف ${file.name || ''}...`);
          const att = await processGenericFile(file);
          setPendingAttachments((prev) => [...prev, att]);
        }
      } catch (err) {
        setComposerNotice(err instanceof Error ? err.message : 'تعذر معالجة الملف المرفق.');
      } finally {
        setMediaBusy(null);
      }
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void processSelectedFiles(e.target.files);
    }
    e.target.value = '';
    setAttachMenuOpen(false);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void processSelectedFiles(files);
    }
  };

  const handleStopScreenShare = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach((track) => track.stop());
    screenStreamRef.current = null;
    setScreenStream(null);
  }, []);

  const handleStartScreenShare = async () => {
    setAttachMenuOpen(false);
    setComposerNotice(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setComposerNotice(
        'مشاركة الشاشة غير مدعومة في هذا المتصفح أو داخل تطبيق WebView على الهاتف. افتح التطبيق في متصفح Chrome على الحاسوب أو التقط لقطة شاشة وأرفقها.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          screenStreamRef.current = null;
          setScreenStream(null);
        });
      }
      setScreenStream(stream);
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
        return;
      }
      setComposerNotice('تعذر بدء مشاركة الشاشة. تحقق من صلاحيات المتصفح ثم أعد المحاولة.');
    }
  };

  const findLastImageInHistory = (messages: ChatMessage[]): string | undefined => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const atts = messages[i].attachments;
      if (!atts) continue;
      for (let j = atts.length - 1; j >= 0; j--) {
        if (atts[j].kind === 'image' && atts[j].dataUrl) {
          return atts[j].dataUrl;
        }
      }
    }
    return undefined;
  };

  const downloadAttachment = (att: Attachment) => {
    if (!att.dataUrl) return;
    const link = document.createElement('a');
    link.href = att.dataUrl;
    const fallbackExt = att.kind === 'video' ? 'mp4' : 'png';
    link.download = att.name || `unochat-${att.kind}-${Date.now()}.${fallbackExt}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const runImageGeneration = async (
    conversationSnapshot: Conversation,
    historyForRequest: ChatMessage[],
    prompt: string,
    sourceImageDataUrl?: string,
    overrideModel?: string
  ) => {
    if (!activeKey) {
      setSettingsModalOpen(true);
      return;
    }

    const baseModel = overrideModel || settings.activeModel || conversationSnapshot.model;
    const candidateModels = overrideModel
      ? [overrideModel, ...pickImageGenCandidates(models, baseModel, Boolean(sourceImageDataUrl)).filter((id) => id !== overrideModel)]
      : pickImageGenCandidates(models, baseModel, Boolean(sourceImageDataUrl));

    const assistantMsgId = generateId();
    const isEdit = Boolean(sourceImageDataUrl);
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      model: candidateModels[0] || baseModel,
      createdAt: Date.now(),
      isGeneratingImage: true,
      isImageEdit: isEdit,
      imagePrompt: prompt,
    };

    const withPlaceholder: Conversation = {
      ...conversationSnapshot,
      messages: [...historyForRequest, assistantPlaceholder],
      updatedAt: Date.now(),
    };

    setConversations((prev) => {
      const exists = prev.some((c) => c.id === withPlaceholder.id);
      if (exists) {
        return [withPlaceholder, ...prev.filter((c) => c.id !== withPlaceholder.id)];
      }
      return [withPlaceholder, ...prev];
    });
    setActiveConversationId(withPlaceholder.id);
    await saveConversation(withPlaceholder);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);

    let latestConv = withPlaceholder;
    try {
      const result = await generateImageWithFailover({
        apiKeys: settings.apiKeys,
        preferredKeyId: settings.activeKeyId,
        candidateModels,
        prompt,
        sourceImageDataUrl,
        signal: controller.signal,
        onKeySwitch: (nextKey) => {
          setSettings((prev) =>
            prev.activeKeyId === nextKey.id ? prev : { ...prev, activeKeyId: nextKey.id }
          );
        },
      });

      if (result.switchedKey && result.usedKey.id !== settings.activeKeyId) {
        setSettings((prev) =>
          prev.activeKeyId === result.usedKey.id ? prev : { ...prev, activeKeyId: result.usedKey.id }
        );
      }

      const generatedAttachment: Attachment = {
        id: generateId(),
        kind: 'image',
        name: `unochat-${Date.now()}.png`,
        mimeType: result.mimeType || 'image/png',
        size: result.size || 0,
        dataUrl: result.imageDataUrl,
      };

      latestConv = {
        ...latestConv,
        updatedAt: Date.now(),
        messages: latestConv.messages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: '',
                model: result.usedModel,
                attachments: [generatedAttachment],
                isGeneratingImage: false,
                error: undefined,
              }
            : m
        ),
      };
      setConversations((prev) =>
        prev.map((c) => (c.id === latestConv.id ? latestConv : c))
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        latestConv = {
          ...latestConv,
          messages: latestConv.messages.filter((m) => m.id !== assistantMsgId),
        };
        setConversations((prev) =>
          prev.map((c) => (c.id === latestConv.id ? latestConv : c))
        );
      } else {
        const msg = err instanceof Error ? err.message : 'تعذر إنشاء الصورة حالياً.';
        latestConv = {
          ...latestConv,
          updatedAt: Date.now(),
          messages: latestConv.messages.map((m) =>
            m.id === assistantMsgId
              ? { ...m, isGeneratingImage: false, error: msg }
              : m
          ),
        };
        setConversations((prev) =>
          prev.map((c) => (c.id === latestConv.id ? latestConv : c))
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      await saveConversation(latestConv);
    }
  };

  const runVideoGeneration = async (
    conversationSnapshot: Conversation,
    historyForRequest: ChatMessage[],
    prompt: string,
    overrideModel?: string
  ) => {
    if (!activeKey) {
      setSettingsModalOpen(true);
      return;
    }

    const freeVideoModels = models.filter((m) => m.isFree && m.isVideoGen).map((m) => m.id);
    const candidateModels = overrideModel && freeVideoModels.includes(overrideModel)
      ? [overrideModel, ...freeVideoModels.filter((id) => id !== overrideModel)]
      : freeVideoModels;

    const assistantMsgId = generateId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      model: candidateModels[0] || settings.activeModel || conversationSnapshot.model,
      createdAt: Date.now(),
      isGeneratingVideo: true,
      imagePrompt: prompt,
    };

    const withPlaceholder: Conversation = {
      ...conversationSnapshot,
      messages: [...historyForRequest, assistantPlaceholder],
      updatedAt: Date.now(),
    };

    setConversations((prev) => {
      const exists = prev.some((c) => c.id === withPlaceholder.id);
      if (exists) {
        return [withPlaceholder, ...prev.filter((c) => c.id !== withPlaceholder.id)];
      }
      return [withPlaceholder, ...prev];
    });
    setActiveConversationId(withPlaceholder.id);
    await saveConversation(withPlaceholder);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);

    let latestConv = withPlaceholder;
    try {
      const result = await generateVideoWithFailover({
        apiKeys: settings.apiKeys,
        preferredKeyId: settings.activeKeyId,
        candidateModels,
        prompt,
        signal: controller.signal,
        onKeySwitch: (nextKey) => {
          setSettings((prev) =>
            prev.activeKeyId === nextKey.id ? prev : { ...prev, activeKeyId: nextKey.id }
          );
        },
      });

      if (result.switchedKey && result.usedKey.id !== settings.activeKeyId) {
        setSettings((prev) =>
          prev.activeKeyId === result.usedKey.id ? prev : { ...prev, activeKeyId: result.usedKey.id }
        );
      }

      const generatedVideo: Attachment = {
        id: generateId(),
        kind: 'video',
        name: `unochat-video-${Date.now()}.mp4`,
        mimeType: result.mimeType || 'video/mp4',
        size: 0,
        dataUrl: result.videoUrl,
      };

      latestConv = {
        ...latestConv,
        updatedAt: Date.now(),
        messages: latestConv.messages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: '',
                model: result.usedModel,
                attachments: [generatedVideo],
                isGeneratingVideo: false,
                error: undefined,
              }
            : m
        ),
      };
      setConversations((prev) =>
        prev.map((c) => (c.id === latestConv.id ? latestConv : c))
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        latestConv = {
          ...latestConv,
          messages: latestConv.messages.filter((m) => m.id !== assistantMsgId),
        };
        setConversations((prev) =>
          prev.map((c) => (c.id === latestConv.id ? latestConv : c))
        );
      } else {
        const msg = err instanceof Error ? err.message : 'تعذر توليد الفيديو حالياً.';
        latestConv = {
          ...latestConv,
          updatedAt: Date.now(),
          messages: latestConv.messages.map((m) =>
            m.id === assistantMsgId
              ? { ...m, isGeneratingVideo: false, error: msg }
              : m
          ),
        };
        setConversations((prev) =>
          prev.map((c) => (c.id === latestConv.id ? latestConv : c))
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      await saveConversation(latestConv);
    }
  };

  const runCompletion = async (
    conversationSnapshot: Conversation,
    historyForRequest: ChatMessage[],
    options?: { forceImage?: boolean; overrideModel?: string }
  ) => {
    if (!activeKey) {
      setSettingsModalOpen(true);
      return;
    }
    const chosenModel = options?.overrideModel || settings.activeModel || conversationSnapshot.model;
    if (!chosenModel) {
      setModelModalOpen(true);
      return;
    }

    // Check whether this turn should generate a video or generate/edit an image
    const lastUserMsg = [...historyForRequest].reverse().find((m) => m.role === 'user');
    const lastPrompt = lastUserMsg?.content.trim() || '';
    const lastUserImage = lastUserMsg?.attachments?.find((a) => a.kind === 'image' && a.dataUrl)?.dataUrl;
    const recentImage = lastUserImage || findLastImageInHistory(historyForRequest);
    const activeModelInfo = models.find((m) => m.id === chosenModel);
    const isVideoModelSelected = Boolean(activeModelInfo?.isVideoGen);
    const isImageModelSelected = Boolean(
      !isVideoModelSelected && (activeModelInfo?.isImageGen || inferImageGenSupport(chosenModel))
    );

    if (
      lastPrompt &&
      !options?.forceImage &&
      (isVideoModelSelected || detectVideoIntent(lastPrompt))
    ) {
      await runVideoGeneration(
        conversationSnapshot,
        historyForRequest,
        lastPrompt,
        options?.overrideModel
      );
      return;
    }

    const detectedIntent = detectImageIntent(lastPrompt, Boolean(recentImage));

    if (
      lastPrompt &&
      (options?.forceImage || isImageModelSelected || detectedIntent !== null)
    ) {
      const wantsEdit = detectedIntent === 'edit' || (Boolean(recentImage) && Boolean(lastUserImage) && (options?.forceImage || isImageModelSelected));
      await runImageGeneration(
        conversationSnapshot,
        historyForRequest,
        lastPrompt,
        wantsEdit ? recentImage : undefined,
        options?.overrideModel
      );
      return;
    }

    const assistantMsgId = generateId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      model: chosenModel,
      createdAt: Date.now(),
    };

    const withPlaceholder: Conversation = {
      ...conversationSnapshot,
      model: chosenModel,
      messages: [...historyForRequest, assistantPlaceholder],
      updatedAt: Date.now(),
    };

    setConversations((prev) => {
      const exists = prev.some((c) => c.id === withPlaceholder.id);
      if (exists) {
        return [withPlaceholder, ...prev.filter((c) => c.id !== withPlaceholder.id)];
      }
      return [withPlaceholder, ...prev];
    });
    setActiveConversationId(withPlaceholder.id);
    await saveConversation(withPlaceholder);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);

    let accumulated = '';
    let accumulatedReasoning = '';
    let latestConv = withPlaceholder;

    try {
      const result = await sendChatCompletionWithFailover({
        apiKeys: settings.apiKeys,
        preferredKeyId: settings.activeKeyId,
        model: chosenModel,
        messages: historyForRequest,
        systemPrompt: settings.systemPrompt,
        temperature: settings.temperature,
        streamEnabled: settings.streamEnabled,
        reasoningEffort: settings.reasoningEffort,
        defaultVideoMode: settings.videoMode,
        signal: controller.signal,
        onKeySwitch: (nextKey) => {
          setSettings((prev) =>
            prev.activeKeyId === nextKey.id ? prev : { ...prev, activeKeyId: nextKey.id }
          );
        },
        onReasoningDelta: (chunk) => {
          accumulatedReasoning += chunk;
          latestConv = {
            ...latestConv,
            updatedAt: Date.now(),
            messages: latestConv.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, reasoningContent: accumulatedReasoning } : m
            ),
          };
          setConversations((prev) =>
            prev.map((c) => (c.id === latestConv.id ? latestConv : c))
          );
        },
        onDelta: (chunk) => {
          accumulated += chunk;
          latestConv = {
            ...latestConv,
            updatedAt: Date.now(),
            messages: latestConv.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, content: accumulated } : m
            ),
          };
          setConversations((prev) =>
            prev.map((c) => (c.id === latestConv.id ? latestConv : c))
          );
        },
      });

      if (result.switched && result.usedKey.id !== settings.activeKeyId) {
        setSettings((prev) =>
          prev.activeKeyId === result.usedKey.id ? prev : { ...prev, activeKeyId: result.usedKey.id }
        );
      }

      if (!accumulated.trim()) {
        latestConv = {
          ...latestConv,
          updatedAt: Date.now(),
          messages: latestConv.messages.map((m) =>
            m.id === assistantMsgId
              ? { ...m, error: 'لم يصل رد نصي من النموذج. جرب نموذجاً آخر أو أعد المحاولة.' }
              : m
          ),
        };
        setConversations((prev) =>
          prev.map((c) => (c.id === latestConv.id ? latestConv : c))
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (!accumulated.trim()) {
          latestConv = {
            ...latestConv,
            messages: latestConv.messages.filter((m) => m.id !== assistantMsgId),
          };
          setConversations((prev) =>
            prev.map((c) => (c.id === latestConv.id ? latestConv : c))
          );
        }
      } else {
        const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالنموذج.';
        latestConv = {
          ...latestConv,
          updatedAt: Date.now(),
          messages: latestConv.messages.map((m) =>
            m.id === assistantMsgId ? { ...m, error: msg } : m
          ),
        };
        setConversations((prev) =>
          prev.map((c) => (c.id === latestConv.id ? latestConv : c))
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      await saveConversation(latestConv);
    }
  };

  const handleSend = async (overrideText?: string, overrideAttachments?: Attachment[]) => {
    if (isGenerating || mediaBusy) return;
    const text = (overrideText ?? input).trim();
    const attachments = overrideAttachments ?? (overrideText ? [] : pendingAttachments);

    if (!text && attachments.length === 0) return;

    if (!activeKey) {
      setComposerNotice('لا توجد مفاتيح افتراضية مضمّنة في هذه النسخة بعد.');
      setSettingsModalOpen(true);
      return;
    }

    if (!settings.activeModel) {
      setComposerNotice('اختر نموذجاً أولاً ثم أرسل رسالتك.');
      setModelModalOpen(true);
      return;
    }

    const userMessage: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: text,
      attachments: attachments.length > 0 ? attachments : undefined,
      createdAt: Date.now(),
    };

    const existing = activeConversation;
    const conversationSnapshot: Conversation = existing
      ? {
          ...existing,
          model: settings.activeModel,
          messages: [...existing.messages, userMessage],
          updatedAt: Date.now(),
        }
      : {
          id: generateId(),
          title: buildTitle(text, attachments),
          model: settings.activeModel,
          messages: [userMessage],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

    const wasImageMode = imageModeEnabled;
    setInput('');
    setPendingAttachments([]);
    setComposerNotice(null);
    if (wasImageMode) setImageModeEnabled(false);

    await runCompletion(conversationSnapshot, conversationSnapshot.messages, {
      forceImage: wasImageMode,
    });
  };

  const handleCaptureAndReadScreen = async () => {
    const video = screenVideoRef.current;
    if (!screenStream || !video || video.videoWidth === 0 || video.videoHeight === 0) {
      setComposerNotice('انتظر لحظة حتى تبدأ معاينة الشاشة ثم اضغط "قراءة الشاشة".');
      return;
    }
    if (isGenerating || mediaBusy) return;

    const maxDim = 1440;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setComposerNotice('تعذر التقاط إطار من الشاشة الحالية.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const approxBytes = Math.round((dataUrl.length * 3) / 4);

    const frameAttachment: Attachment = {
      id: generateId(),
      kind: 'image',
      name: `screen-share-${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      size: approxBytes,
      dataUrl,
    };

    const prompt = input.trim() || 'اقرأ محتوى هذه الشاشة واشرحه لي بوضوح.';
    const combinedAttachments = [...pendingAttachments, frameAttachment];
    await handleSend(prompt, combinedAttachments);
  };

  const handleStartEditMessage = (msg: ChatMessage) => {
    if (isGenerating) return;
    setEditingMsgId(msg.id);
    setEditDraft(msg.content);
  };

  const handleCancelEditMessage = () => {
    setEditingMsgId(null);
    setEditDraft('');
  };

  const handleSaveEditMessage = async (msgId: string) => {
    if (!activeConversation || isGenerating) return;
    const trimmed = editDraft.trim();
    const idx = activeConversation.messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const target = activeConversation.messages[idx];
    if (!trimmed && (!target.attachments || target.attachments.length === 0)) return;

    const updatedUserMsg: ChatMessage = {
      ...target,
      content: trimmed,
    };
    const truncatedHistory = [
      ...activeConversation.messages.slice(0, idx),
      updatedUserMsg,
    ];
    const updatedConv: Conversation = {
      ...activeConversation,
      messages: truncatedHistory,
      updatedAt: Date.now(),
    };

    setEditingMsgId(null);
    setEditDraft('');
    await runCompletion(updatedConv, truncatedHistory);
  };

  const handleRetryUserMessage = async (msgId: string) => {
    if (!activeConversation || isGenerating) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const truncatedHistory = activeConversation.messages.slice(0, idx + 1);
    const updatedConv: Conversation = {
      ...activeConversation,
      messages: truncatedHistory,
      updatedAt: Date.now(),
    };
    await runCompletion(updatedConv, truncatedHistory);
  };

  const handleRegenerate = async (overrideModel?: string, assistantMsgId?: string) => {
    if (!activeConversation || isGenerating) return;
    let msgs = [...activeConversation.messages];
    if (msgs.length === 0) return;

    if (assistantMsgId) {
      const targetIdx = msgs.findIndex((m) => m.id === assistantMsgId);
      if (targetIdx === -1) return;
      const targetMsg = msgs[targetIdx];
      msgs = msgs.slice(0, targetIdx);
      if (msgs.length === 0) return;
      if (overrideModel) {
        updateSettings({ activeModel: overrideModel });
      }
      await runCompletion(
        overrideModel ? { ...activeConversation, model: overrideModel } : activeConversation,
        msgs,
        {
          forceImage: Boolean(targetMsg.imagePrompt),
          overrideModel,
        }
      );
      return;
    }

    if (msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    if (msgs.length === 0) return;
    if (overrideModel) {
      updateSettings({ activeModel: overrideModel });
    }
    await runCompletion(
      overrideModel ? { ...activeConversation, model: overrideModel } : activeConversation,
      msgs,
      { overrideModel }
    );
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      const isTouch = window.matchMedia('(pointer: coarse)').matches;
      if (!isTouch) {
        e.preventDefault();
        void handleSend();
      }
    }
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId(null), 1600);
    }
  };

  const displayModelLabel = settings.activeModel
    ? settings.activeModel.split('/').pop() || settings.activeModel
    : activeKey
    ? 'اختر نموذجاً'
    : 'حالة الاتصال';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-[#111827] dark:bg-[#111315] dark:text-[#ECEEF2]">
      {/* RTL Sidebar (Right side on desktop & mobile slide-over) */}
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        activeId={activeConversationId}
        theme={settings.theme}
        hasApiKey={Boolean(activeKey)}
        onNewChat={handleNewChat}
        onSelectChat={(id) => setActiveConversationId(id)}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onToggleTheme={() =>
          updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenApkGuide={() => setApkGuideOpen(true)}
      />

      {/* Main chat area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact single-row top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-2.5 pt-safe backdrop-blur-md dark:border-white/8 dark:bg-[#111315]/95 sm:px-4">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white"
              aria-label="القائمة الجانبية"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!activeKey) setSettingsModalOpen(true);
              else setModelModalOpen(true);
            }}
            className="flex min-h-[42px] max-w-[70%] items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 dark:text-white dark:hover:bg-white/8"
          >
            <span dir="ltr" className="truncate font-mono text-[13px] sm:text-sm">
              {displayModelLabel}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleNewChat}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white"
              aria-label="محادثة جديدة"
              title="محادثة جديدة"
            >
              <MessageSquarePlus className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Message stream */}
        <main className="flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto flex w-full max-w-3xl flex-col">
            {!dbReady ? (
              <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">
                جاري تحميل المحادثات...
              </div>
            ) : !activeConversation || activeConversation.messages.length === 0 ? (
              <div className="flex min-h-[58vh] flex-col items-center justify-center text-center">
                {/* Clean geometric brand mark */}
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10A37F]/12 text-[#0D8A6B] dark:text-[#10A37F]">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M12 3a9 9 0 0 1 9 9c0 4.97-4.03 9-9 9a8.96 8.96 0 0 1-4.5-1.2L3 21l1.2-4.5A8.96 8.96 0 0 1 3 12a9 9 0 0 1 9-9Z" strokeLinejoin="round" />
                    <circle cx="9.2" cy="12" r="1.1" fill="currentColor" stroke="none" />
                    <circle cx="14.8" cy="12" r="1.1" fill="currentColor" stroke="none" />
                  </svg>
                </div>

                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                  كيف أساعدك اليوم؟
                </h1>

                {!activeKey ? (
                  <div className="mt-4 max-w-md space-y-4">
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      مفاتيح النماذج ثابتة وتُدار تلقائياً مع التحويل الاحتياطي عند توقف أحدها. لم يتم تضمين مفاتيح افتراضية في هذه النسخة بعد.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setSettingsModalOpen(true)}
                        className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0D8A6B] px-5 text-sm font-medium text-white transition-colors hover:bg-[#0B775C] dark:bg-[#10A37F] dark:hover:bg-[#0E9271] whitespace-nowrap"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span>حالة الاتصال</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-7 grid w-full max-w-xl gap-2.5 sm:grid-cols-2">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 text-right text-sm text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 dark:border-white/8 dark:bg-[#181A1F] dark:text-slate-200 dark:hover:border-white/15 dark:hover:bg-[#1E2128]"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-7 pb-4">
                {activeConversation.messages.map((msg, idx) => {
                  const isLast = idx === activeConversation.messages.length - 1;
                  if (msg.role === 'user') {
                    const isEditing = editingMsgId === msg.id;
                    return (
                      <div key={msg.id} className="group flex flex-col items-start">
                        {isEditing ? (
                          <div className="w-full max-w-[92%] rounded-2xl border border-[#10A37F]/50 bg-[#F4F5F7] p-3 dark:bg-[#1E2128] sm:max-w-[85%]">
                            <textarea
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              rows={3}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleSaveEditMessage(msg.id);
                                }
                                if (e.key === 'Escape') handleCancelEditMessage();
                              }}
                              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-slate-900 focus:outline-none dark:text-white"
                            />
                            <div className="mt-2 flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={handleCancelEditMessage}
                                className="min-h-[34px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-transparent dark:text-slate-300 dark:hover:bg-white/5"
                              >
                                إلغاء
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEditMessage(msg.id)}
                                disabled={!editDraft.trim() && (!msg.attachments || msg.attachments.length === 0)}
                                className="min-h-[34px] rounded-xl bg-[#0D8A6B] px-3.5 text-xs font-medium text-white hover:bg-[#0B775C] disabled:opacity-40 dark:bg-[#10A37F] dark:hover:bg-[#0E9271]"
                              >
                                حفظ وإرسال
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="max-w-[90%] rounded-3xl bg-[#F0F2F5] px-4 py-3 text-[#111827] dark:bg-[#21242B] dark:text-[#ECEEF2] sm:max-w-[82%]">
                              {msg.attachments && msg.attachments.length > 0 && (
                                <div className="mb-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                                  {msg.attachments.map((att) => (
                                    <button
                                      key={att.id}
                                      type="button"
                                      onClick={() => setLightboxAttachment(att)}
                                      className="group/media relative overflow-hidden rounded-xl bg-black/10 text-right focus:outline-none"
                                    >
                                      {att.kind === 'image' ? (
                                        att.dataUrl ? (
                                          <img
                                            src={att.dataUrl}
                                            alt={att.name}
                                            className="h-28 w-full object-cover transition-transform duration-200 group-hover/media:scale-[1.03]"
                                          />
                                        ) : (
                                          <div className="flex h-24 items-center justify-center text-xs text-slate-500">
                                            صورة
                                          </div>
                                        )
                                        ) : att.kind === 'file' ? (
                                          <div className="flex h-28 w-full flex-col items-center justify-center gap-1.5 bg-white/80 p-2.5 text-center dark:bg-[#181A1F]">
                                            <FileText className="h-6 w-6 shrink-0 text-[#10A37F]" />
                                            <span
                                              dir="ltr"
                                              className="w-full truncate font-mono text-[11px] font-medium text-slate-800 dark:text-slate-100"
                                            >
                                              {att.name}
                                            </span>
                                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                              {formatBytes(att.size)}
                                            </span>
                                          </div>
                                        ) : (
                                          <div className="relative h-28 w-full bg-slate-900">
                                            {att.thumbnailUrl ? (
                                              <img
                                                src={att.thumbnailUrl}
                                                alt={att.name}
                                                className="h-full w-full object-cover opacity-85"
                                              />
                                            ) : (
                                              <div className="flex h-full items-center justify-center text-white/60">
                                                <Video className="h-6 w-6" />
                                              </div>
                                            )}
                                            <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                                              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white">
                                                <Play className="h-4 w-4 fill-current" />
                                              </div>
                                            </div>
                                            <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums">
                                              {formatDuration(att.durationSec)}
                                            </span>
                                          </div>
                                        )}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {msg.content && (
                                <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                                  {msg.content}
                                </p>
                              )}
                            </div>

                            {/* ChatGPT-style user message actions */}
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1 text-[11px] text-slate-400">
                              <span className="tabular-nums">{formatTime(msg.createdAt)}</span>
                              {msg.content && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyMessage(msg.id, msg.content)}
                                  className="inline-flex min-h-[28px] items-center gap-1 rounded-lg px-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-white"
                                  title="نسخ الرسالة"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <Check className="h-3 w-3 text-[#10A37F]" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                  <span>{copiedMsgId === msg.id ? 'تم النسخ' : 'نسخ'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={() => handleStartEditMessage(msg)}
                                className="inline-flex min-h-[28px] items-center gap-1 rounded-lg px-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-white"
                                title="تعديل الرسالة"
                              >
                                <Pencil className="h-3 w-3" />
                                <span>تعديل</span>
                              </button>
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={() => void handleRetryUserMessage(msg.id)}
                                className="inline-flex min-h-[28px] items-center gap-1 rounded-lg px-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-white"
                                title="إعادة إرسال الرسالة"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>إعادة</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  }

                  // Assistant message
                  const generatedImages = (msg.attachments ?? []).filter((a) => a.kind === 'image' && a.dataUrl);
                  const generatedVideos = (msg.attachments ?? []).filter((a) => a.kind === 'video' && a.dataUrl);
                  return (
                    <div key={msg.id} className="group flex flex-col">
                      <div className="min-w-0">
                        {msg.isGeneratingImage && (
                          <ImageGeneratingCard kind="image" isEdit={msg.isImageEdit} prompt={msg.imagePrompt} />
                        )}
                        {msg.isGeneratingVideo && (
                          <ImageGeneratingCard kind="video" prompt={msg.imagePrompt} />
                        )}

                        {generatedImages.length > 0 && (
                          <div className="my-1 space-y-2.5">
                            {generatedImages.map((img) => (
                              <div
                                key={img.id}
                                className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-[#191C22]"
                              >
                                <button
                                  type="button"
                                  onClick={() => setLightboxAttachment(img)}
                                  className="block w-full focus:outline-none"
                                  title="عرض بالحجم الكامل"
                                >
                                  <img
                                    src={img.dataUrl}
                                    alt={msg.imagePrompt || img.name}
                                    className="w-full object-cover transition-transform duration-200 hover:scale-[1.015]"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => downloadAttachment(img)}
                                  className="absolute bottom-2.5 left-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-black/65 px-3 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/80"
                                  aria-label="تحميل الصورة"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  <span>تحميل</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {generatedVideos.length > 0 && (
                          <div className="my-1 space-y-2.5">
                            {generatedVideos.map((vid) => (
                              <div
                                key={vid.id}
                                className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-black dark:border-white/10"
                              >
                                <video
                                  src={vid.dataUrl}
                                  controls
                                  playsInline
                                  className="max-h-80 w-full"
                                />
                                <div className="flex items-center justify-between bg-slate-900 px-3 py-2">
                                  <span dir="ltr" className="truncate font-mono text-[11px] text-slate-300">
                                    {vid.name}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => downloadAttachment(vid)}
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                    <span>تحميل</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {msg.reasoningContent && (
                          <details className="mb-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs dark:border-white/10 dark:bg-[#181A1F]">
                            <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 select-none">
                              <Brain className="h-3.5 w-3.5 text-[#10A37F]" />
                              <span>مسار التفكير</span>
                            </summary>
                            <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-500 dark:text-slate-400">
                              {msg.reasoningContent}
                            </p>
                          </details>
                        )}
                        {msg.content ? (
                          <MarkdownMessage content={msg.content} />
                        ) : !msg.isGeneratingImage &&
                          !msg.isGeneratingVideo &&
                          generatedImages.length === 0 &&
                          generatedVideos.length === 0 &&
                          isGenerating &&
                          isLast ? (
                          <div className="flex items-center gap-2 py-1 text-sm text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin text-[#10A37F]" />
                            <span>
                              {settings.reasoningEffort === 'thinking' ? 'جاري التفكير...' : 'جاري الكتابة...'}
                            </span>
                          </div>
                        ) : null}

                        {msg.error && (
                          <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                            {msg.model && (
                              <p className="mb-1.5 text-[11px] opacity-85">
                                النموذج المُرسل:{' '}
                                <code dir="ltr" className="font-mono font-semibold break-all">
                                  {msg.model}
                                </code>
                                {isFreeModel(msg.model)
                                  ? ' (ينتهي بـ :free — قد يكون الخادم حوّله لمدفوع أو يتطلب تفعيل من لوحة UnoRouter)'
                                  : ''}
                              </p>
                            )}
                            <p className="whitespace-pre-line">{msg.error}</p>
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              {isBillingErrorMessage(msg.error) ? (
                                <>
                                  {msg.model && !msg.model.toLowerCase().endsWith(':free') && (() => {
                                    const freeCandidate = `${msg.model}:free`;
                                    const hasCandidate = models.some((m) => m.id === freeCandidate);
                                    if (!hasCandidate) return null;
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => void handleRegenerate(freeCandidate, msg.id)}
                                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0D8A6B] px-3.5 text-xs font-medium text-white hover:bg-[#0B775C] dark:bg-[#10A37F] dark:hover:bg-[#0E9271]"
                                      >
                                        <span>جرب النسخة المجانية ({freeCandidate})</span>
                                      </button>
                                    );
                                  })()}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModelPickerFilter('all');
                                      setModelModalOpen(true);
                                    }}
                                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                                  >
                                    <span>اختيار نموذج مجاني آخر</span>
                                  </button>
                                  <a
                                    href="https://unorouter.com/en/dashboard"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-300 px-3 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:text-red-200 dark:hover:bg-red-500/15"
                                  >
                                    <span>لوحة UnoRouter</span>
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleRegenerate(undefined, msg.id)}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    <span>إعادة المحاولة</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSettingsModalOpen(true)}
                                    className="inline-flex min-h-[34px] items-center rounded-lg border border-red-300 px-3 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:text-red-200 dark:hover:bg-red-500/15"
                                  >
                                    حالة الاتصال
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Quiet metadata & actions */}
                      {!msg.isGeneratingImage &&
                        !msg.isGeneratingVideo &&
                        (msg.content || msg.error || generatedImages.length > 0 || generatedVideos.length > 0) && (
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          {msg.content && (
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/8 dark:hover:text-white"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="h-3.5 w-3.5 text-[#10A37F]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>{copiedMsgId === msg.id ? 'تم النسخ' : 'نسخ'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => void handleRegenerate(undefined, msg.id)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:hover:bg-white/8 dark:hover:text-white"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>
                              {generatedImages.length > 0 || generatedVideos.length > 0
                                ? 'إعادة الإنشاء'
                                : 'إعادة المحاولة'}
                            </span>
                          </button>

                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {msg.model ? (
                              <>
                                <span dir="ltr" className="font-mono">
                                  {msg.model.split('/').pop()}
                                </span>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                              </>
                            ) : null}
                            {formatTime(msg.createdAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </main>

        {/* Bottom sticky composer */}
        <footer className="shrink-0 bg-gradient-to-t from-white via-white to-white/90 px-3 pt-2 pb-3 pb-safe dark:from-[#111315] dark:via-[#111315] dark:to-[#111315]/90 sm:px-4 sm:pb-4">
          <div className="mx-auto w-full max-w-3xl">
            {composerNotice && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                <span>{composerNotice}</span>
                <button
                  type="button"
                  onClick={() => setComposerNotice(null)}
                  className="text-amber-600 hover:text-amber-900 dark:text-amber-300"
                  aria-label="إغلاق التنبيه"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="rounded-3xl border border-slate-200 bg-[#F4F5F7] p-2 shadow-xs transition-colors focus-within:border-slate-300 dark:border-white/10 dark:bg-[#1B1E24] dark:focus-within:border-white/20">
              {/* Live screen share preview strip (Gemini Live style) */}
              {screenStream && (
                <div className="mx-1.5 mt-1 mb-2 flex items-center gap-3 rounded-2xl border border-[#10A37F]/35 bg-white/90 p-2 dark:bg-[#111315]/90">
                  <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-xl bg-black">
                    <video
                      ref={screenVideoRef}
                      muted
                      playsInline
                      autoPlay
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      مشاركة الشاشة نشطة
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      اكتب سؤالك أو اضغط «قراءة الشاشة» لتحليل ما يُعرض الآن
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isGenerating || Boolean(mediaBusy)}
                      onClick={() => void handleCaptureAndReadScreen()}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#0D8A6B] px-3 text-xs font-medium text-white transition-colors hover:bg-[#0B775C] disabled:opacity-45 dark:bg-[#10A37F] dark:hover:bg-[#0E9271] whitespace-nowrap"
                    >
                      <MonitorUp className="h-3.5 w-3.5" />
                      <span>قراءة الشاشة</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStopScreenShare}
                      className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 dark:border-white/10 dark:text-slate-300 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                      aria-label="إيقاف مشاركة الشاشة"
                      title="إيقاف مشاركة الشاشة"
                    >
                      <MonitorOff className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Pending attachments strip */}
              {(pendingAttachments.length > 0 || mediaBusy) && (
                <div className="flex items-center gap-2 overflow-x-auto px-2 pt-1 pb-2">
                  {pendingAttachments.map((att) =>
                    att.kind === 'file' ? (
                      <div
                        key={att.id}
                        className="relative flex h-16 max-w-[190px] shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 pl-7 dark:border-white/10 dark:bg-[#14171C]"
                      >
                        <FileText className="h-5 w-5 shrink-0 text-[#10A37F]" />
                        <div className="min-w-0">
                          <p dir="ltr" className="truncate font-mono text-[11px] font-medium text-slate-800 dark:text-slate-100">
                            {att.name}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            {formatBytes(att.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id))
                          }
                          className="absolute top-1 left-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-white/15 dark:text-white"
                          aria-label="إزالة المرفق"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        key={att.id}
                        className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-white/10"
                      >
                        <img
                          src={att.kind === 'video' ? att.thumbnailUrl || '' : att.dataUrl}
                          alt={att.name}
                          className="h-full w-full object-cover"
                        />
                        {att.kind === 'video' && (
                          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 font-mono text-[9px] text-white tabular-nums">
                            {formatDuration(att.durationSec)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id))
                          }
                          className="absolute top-0.5 left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black"
                          aria-label="إزالة المرفق"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )
                  )}
                  {mediaBusy && (
                    <div className="flex h-16 items-center gap-2 rounded-xl bg-white/80 px-3 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300 whitespace-nowrap shrink-0">
                      <Loader2 className="h-4 w-4 animate-spin text-[#10A37F]" />
                      <span>{mediaBusy}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-end gap-1.5">
                {/* Attachment trigger + menu */}
                <div ref={attachMenuRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setAttachMenuOpen((v) => !v)}
                    disabled={Boolean(mediaBusy)}
                    className="flex h-11 w-11 items-center justify-center rounded-2xl text-slate-600 transition-colors hover:bg-slate-200/80 hover:text-slate-900 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                    aria-label="إرفاق ملف أو صورة أو فيديو أو مشاركة الشاشة"
                    title="إرفاق ملف أو صورة أو فيديو أو مشاركة الشاشة"
                  >
                    <Paperclip className="h-5 w-5" />
                  </button>

                  {attachMenuOpen && (
                    <div className="absolute right-0 bottom-13 z-30 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#1E2128]">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
                      >
                        <FileText className="h-4 w-4 text-[#10A37F] shrink-0" />
                        <span>إرفاق ملف أو مستند</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
                      >
                        <ImageIcon className="h-4 w-4 text-[#10A37F] shrink-0" />
                        <span>إرسال صورة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
                      >
                        <Camera className="h-4 w-4 text-[#10A37F] shrink-0" />
                        <span>التقاط بالكاميرا</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => videoInputRef.current?.click()}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
                      >
                        <Video className="h-4 w-4 text-[#10A37F] shrink-0" />
                        <span>إرسال مقطع فيديو</span>
                      </button>
                      <div className="my-1 border-t border-slate-100 dark:border-white/8" />
                      {screenStream ? (
                        <button
                          type="button"
                          onClick={() => {
                            handleStopScreenShare();
                            setAttachMenuOpen(false);
                          }}
                          className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                        >
                          <MonitorOff className="h-4 w-4 shrink-0" />
                          <span>إيقاف مشاركة الشاشة</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleStartScreenShare()}
                          className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
                        >
                          <MonitorUp className="h-4 w-4 text-[#10A37F] shrink-0" />
                          <span>مشاركة الشاشة وقراءتها</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Hidden file inputs */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                </div>

                {/* Textarea */}
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  placeholder="اكتب رسالتك هنا..."
                  className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
                />

                {/* Send / Stop button */}
                {isGenerating ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                    aria-label="إيقاف التوليد"
                  >
                    <Square className="h-4 w-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={(!input.trim() && pendingAttachments.length === 0) || Boolean(mediaBusy)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0D8A6B] text-white transition-colors hover:bg-[#0B775C] disabled:bg-slate-300 disabled:text-slate-500 dark:bg-[#10A37F] dark:hover:bg-[#0E9271] dark:disabled:bg-white/10 dark:disabled:text-slate-500"
                    aria-label="إرسال"
                  >
                    <ArrowUp className="h-5 w-5" />
                  </button>
                )}
              </div>

              {/* Quick intelligence / reasoning effort selector */}
              <div className="mt-1.5 flex items-center justify-between border-t border-slate-200/70 px-1 pt-1.5 dark:border-white/6">
                <div
                  className="inline-flex items-center gap-0.5 rounded-xl bg-slate-200/60 p-0.5 dark:bg-black/25"
                  role="radiogroup"
                  aria-label="مستوى الذكاء"
                >
                  {(
                    [
                      { id: 'fast', label: 'سريع', Icon: Zap },
                      { id: 'medium', label: 'متوسط', Icon: Gauge },
                      { id: 'thinking', label: 'التفكير', Icon: Brain },
                    ] as Array<{ id: ReasoningEffort; label: string; Icon: typeof Zap }>
                  ).map(({ id, label, Icon }) => {
                    const active = settings.reasoningEffort === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => updateSettings({ reasoningEffort: id })}
                        className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-white text-[#0D8A6B] shadow-2xs dark:bg-[#2A2E37] dark:text-[#6EE7C7]'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setImageModeEnabled((v) => !v)}
                  aria-pressed={imageModeEnabled}
                  className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    imageModeEnabled
                      ? 'bg-[#0D8A6B] text-white dark:bg-[#10A37F]'
                      : 'bg-slate-200/60 text-slate-600 hover:text-slate-900 dark:bg-black/25 dark:text-slate-400 dark:hover:text-white'
                  }`}
                  title="وضع إنشاء وتعديل الصور"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>{imageModeEnabled ? 'وضع الصور مفعّل' : 'توليد صورة'}</span>
                </button>
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* Modals */}
      <ModelPickerModal
        open={modelModalOpen}
        onClose={() => {
          setModelModalOpen(false);
          setModelPickerFilter('all');
        }}
        models={models}
        loading={modelsLoading}
        error={modelsError}
        activeModel={settings.activeModel}
        favoriteModels={settings.favoriteModels}
        customModels={settings.customModels}
        hasApiKey={Boolean(activeKey)}
        initialFilter={modelPickerFilter}
        onSelectModel={(modelId) => updateSettings({ activeModel: modelId })}
        onToggleFavorite={handleToggleFavorite}
        onAddCustomModel={handleAddCustomModel}
        onRefresh={() => void refreshModels().catch(() => {})}
        onOpenSettings={() => setSettingsModalOpen(true)}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        onTestConnection={refreshModels}
        onExportBackup={() => exportConversationsJson(conversations)}
        onImportBackup={handleImportBackup}
        onClearAllConversations={handleClearAllChats}
        conversationCount={conversations.length}
      />

      <ApkGuideModal open={apkGuideOpen} onClose={() => setApkGuideOpen(false)} />

      <MediaLightbox
        attachment={lightboxAttachment}
        onClose={() => setLightboxAttachment(null)}
      />
    </div>
  );
}
