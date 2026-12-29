import {
  ApiKeyEntry,
  Attachment,
  ChatMessage,
  DEFAULT_BASE_URL,
  ModelInfo,
  ReasoningEffort,
  VideoMode,
} from '../types';
import { formatDuration } from './media';

export function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_BASE_URL;
  return trimmed;
}

export function inferProvider(modelId: string, ownedBy?: string): string {
  if (modelId.includes('/')) {
    return modelId.split('/')[0];
  }
  const lower = modelId.toLowerCase();
  if (lower.startsWith('gpt') || lower.startsWith('o1') || lower.startsWith('o3') || lower.startsWith('o4') || lower.includes('openai')) return 'openai';
  if (lower.includes('claude')) return 'anthropic';
  if (lower.includes('gemini') || lower.includes('gemma')) return 'google';
  if (lower.includes('deepseek')) return 'deepseek';
  if (lower.includes('llama')) return 'meta';
  if (lower.includes('qwen')) return 'qwen';
  if (lower.includes('mistral') || lower.includes('mixtral') || lower.includes('pixtral')) return 'mistral';
  if (lower.includes('grok')) return 'xai';
  if (lower.includes('kimi') || lower.includes('moonshot')) return 'moonshot';
  if (lower.includes('glm')) return 'zhipu';
  return ownedBy || 'other';
}

export function inferEmbeddingSupport(modelId: string, endpointTypes?: string[]): boolean {
  if (endpointTypes?.some((t) => t.toLowerCase().includes('embedding'))) {
    return true;
  }
  const lower = modelId.toLowerCase();
  return lower.includes('embedding') || lower.includes('embed-') || lower.startsWith('bge-');
}

export function inferImageGenSupport(
  modelId: string,
  ownedBy?: string,
  endpointTypes?: string[]
): boolean {
  const types = (endpointTypes ?? []).map((t) => t.toLowerCase());
  if (types.some((t) => t.includes('image-generation') || t.includes('aihorde') || t === 'image')) {
    return true;
  }
  const owner = (ownedBy ?? '').toLowerCase();
  if (owner.includes('ai horde') || owner.includes('aihorde')) {
    return true;
  }
  const lower = modelId.toLowerCase();
  return (
    lower.includes('gpt-image') ||
    lower.includes('nano-banana') ||
    lower.includes('imagen') ||
    lower.includes('dall-e') ||
    lower.includes('dalle') ||
    lower.includes('flux') ||
    lower.includes('sdxl') ||
    lower.includes('stable-diffusion') ||
    lower.includes('seedream') ||
    lower.includes('ideogram') ||
    lower.includes('recraft') ||
    lower.includes('midjourney') ||
    lower.includes('cogview') ||
    lower.includes('kolors') ||
    lower.includes('hidream') ||
    lower.includes('aura-flow') ||
    lower.includes('dreamshaper') ||
    lower.includes('deliberate') ||
    lower.includes('juggernaut') ||
    lower.includes('absolutereality') ||
    lower.includes('rev-animated') ||
    lower.includes('animerge') ||
    lower.includes('ponyxl') ||
    lower.includes('illustrious') ||
    lower.includes('text-to-image') ||
    lower.includes('image-gen')
  );
}

export function inferVisionSupport(
  modelId: string,
  options?: { isImageGen?: boolean; isEmbedding?: boolean }
): boolean {
  if (options?.isEmbedding) return false;
  if (options?.isImageGen) return false;
  const lower = modelId.toLowerCase();
  return (
    lower.includes('vision') ||
    lower.includes('-vl') ||
    lower.includes('gpt-4o') ||
    lower.includes('gpt-4.1') ||
    lower.includes('gpt-5') ||
    lower.includes('o3') ||
    lower.includes('o4') ||
    lower.includes('gemini') ||
    lower.includes('claude-3') ||
    lower.includes('claude-4') ||
    lower.includes('claude-5') ||
    lower.includes('claude-fable') ||
    lower.includes('claude-sonnet') ||
    lower.includes('claude-opus') ||
    lower.includes('claude-haiku') ||
    lower.includes('pixtral') ||
    lower.includes('grok-2-vision') ||
    lower.includes('grok-4') ||
    lower.includes('multimodal') ||
    lower.includes('kimi-vl')
  );
}

export function isFreeModel(
  modelId: string,
  meta?: { pricing?: { prompt?: string | number; completion?: string | number }; is_free?: boolean; free?: boolean }
): boolean {
  const lower = modelId.toLowerCase();
  if (lower.endsWith(':free') || lower.includes(':free-') || lower.includes('/free') || lower.includes('(free)')) {
    return true;
  }
  if (meta?.is_free === true || meta?.free === true) return true;
  if (meta?.pricing) {
    const p = Number(meta.pricing.prompt);
    const c = Number(meta.pricing.completion);
    if (Number.isFinite(p) && Number.isFinite(c) && p === 0 && c === 0) return true;
  }
  return false;
}

export function isBillingErrorMessage(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('balance is empty') ||
    lower.includes('billing') ||
    lower.includes('رصيدك') ||
    lower.includes('الرصيد غير كاف') ||
    lower.includes('add credit') ||
    lower.includes('paid model')
  );
}

function mapHttpError(status: number, bodyText: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === 'string') detail = parsed.error;
    else if (parsed.error?.message) detail = parsed.error.message;
    else if (parsed.message) detail = parsed.message;
  } catch {
    detail = bodyText.slice(0, 260);
  }

  const suffix = detail ? `\n(${detail})` : '';

  // UnoRouter returns HTTP 403 when balance is $0 on a paid model
  if (isBillingErrorMessage(detail || bodyText)) {
    return `رصيدك في حساب UnoRouter غير كافٍ لتشغيل هذا النموذج المدفوع. يمكنك التبديل إلى نموذج مجاني (ينتهي بـ :free) من قائمة النماذج، أو شحن رصيدك في UnoRouter.${suffix}`;
  }

  switch (status) {
    case 401:
      return `مفتاح API غير صالح أو منتهي الصلاحية. تحقق من المفتاح من لوحة تحكم UnoRouter.${suffix}`;
    case 402:
      return `الرصيد غير كافٍ في حساب UnoRouter أو المفتاح وصل إلى حده الأقصى.${suffix}`;
    case 403:
      return `غير مصرح بهذا المفتاح أو بهذا النموذج.${suffix}`;
    case 404:
      return `النموذج المختار أو الرابط غير موجود. جرب اختيار نموذج آخر أو تحقق من رابط API.${suffix}`;
    case 413:
      return `حجم المرفقات أكبر من المسموح به لدى النموذج. جرب تقليل عدد الصور أو مدة/عدد إطارات الفيديو.${suffix}`;
    case 429: {
      const retryMatch = /retry in\s+(\d+)\s*s/i.exec(detail || bodyText);
      if (retryMatch) {
        const mins = Math.max(1, Math.ceil(Number(retryMatch[1]) / 60));
        return `تم الوصول للحد المجاني لهذا النموذج (طلب واحد كل 60 دقيقة على الحساب). يمكنك المحاولة بعد حوالي ${mins} دقيقة أو التبديل لنموذج آخر.${suffix}`;
      }
      return `تم تجاوز عدد الطلبات المسموح به مؤقتاً. انتظر قليلاً ثم أعد المحاولة.${suffix}`;
    }
    case 400:
      return `الطلب غير مقبول من النموذج (قد لا يدعم هذا النموذج الصور أو الفيديو).${suffix}`;
    case 503:
      if (/busy|rate limit|providers/i.test(detail || bodyText)) {
        return `جميع مزودي هذا النموذج المجاني مشغولون حالياً (طابور AI Horde مزدحم). أعد المحاولة بعد قليل أو اختر نموذجاً مجانياً آخر.${suffix}`;
      }
      return `الخدمة مشغولة مؤقتاً (503). أعد المحاولة بعد قليل.${suffix}`;
    default:
      if (status >= 500) {
        return `خطأ مؤقت من خادم UnoRouter (${status}). أعد المحاولة بعد قليل.${suffix}`;
      }
      return `فشل الاتصال (${status}).${suffix}`;
  }
}

export async function fetchUnoRouterModels(baseUrl: string, apiKey: string): Promise<ModelInfo[]> {
  const url = `${normalizeBaseUrl(baseUrl)}/models`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
      },
    });
  } catch {
    throw new Error('تعذر الوصول إلى خادم UnoRouter. تحقق من الاتصال بالإنترنت أو من رابط API.');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(mapHttpError(res.status, errText));
  }

  const data = (await res.json()) as {
    data?: Array<{
      id: string;
      owned_by?: string;
      supported_endpoint_types?: string[];
      pricing?: { prompt?: string | number; completion?: string | number };
      is_free?: boolean;
      free?: boolean;
    }>;
  };
  const rawList = Array.isArray(data.data) ? data.data : [];

  const uniqueMap = new Map<string, ModelInfo>();
  for (const item of rawList) {
    if (!item?.id || uniqueMap.has(item.id)) continue;
    const isFree = isFreeModel(item.id, item);
    // Strictly show ONLY free models — hide all paid models.
    if (!isFree) continue;
    const endpointTypes = Array.isArray(item.supported_endpoint_types)
      ? item.supported_endpoint_types
      : [];
    const isEmbedding = inferEmbeddingSupport(item.id, endpointTypes);
    const isVideoGen =
      !isEmbedding &&
      (endpointTypes.some((t) => /video-gen|video_gen|videos/i.test(t)) ||
        /(\b|-)(veo|sora|kling|runway|luma|pika|wan2|hailuo|hunyuan-video|video-gen)(\b|-|$)/i.test(
          item.id
        ));
    const isImageGen =
      !isEmbedding && !isVideoGen && inferImageGenSupport(item.id, item.owned_by, endpointTypes);
    const supportsVisionHint = inferVisionSupport(item.id, { isImageGen, isEmbedding });
    uniqueMap.set(item.id, {
      id: item.id,
      ownedBy: item.owned_by || 'unorouter',
      provider: inferProvider(item.id, item.owned_by),
      supportsVisionHint,
      isFree: true,
      isImageGen,
      isVideoGen,
      isEmbedding,
      endpointTypes,
    });
  }

  return Array.from(uniqueMap.values()).sort((a, b) => a.id.localeCompare(b.id));
}

type OpenAIContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'video_url'; video_url: { url: string } };

function buildMessageContent(
  text: string,
  attachments: Attachment[] | undefined,
  defaultVideoMode: VideoMode
): string | OpenAIContentPart[] {
  if (!attachments || attachments.length === 0) {
    return text;
  }

  const parts: OpenAIContentPart[] = [];
  if (text.trim()) {
    parts.push({ type: 'text', text });
  }

  for (const att of attachments) {
    if (att.kind === 'image' && att.dataUrl) {
      parts.push({
        type: 'image_url',
        image_url: { url: att.dataUrl },
      });
    } else if (att.kind === 'video') {
      const mode = att.videoMode ?? defaultVideoMode;
      if (mode === 'direct' && att.dataUrl) {
        parts.push({
          type: 'text',
          text: `[مقطع فيديو مرفق: ${att.name} - المدة ${formatDuration(att.durationSec)}]`,
        });
        parts.push({
          type: 'video_url',
          video_url: { url: att.dataUrl },
        });
      } else if (att.frames && att.frames.length > 0) {
        parts.push({
          type: 'text',
          text: `[مقطع فيديو مرفق: ${att.name}، المدة الإجمالية ${formatDuration(att.durationSec)}، هذه ${att.frames.length} إطارات رئيسية مستخرجة بالترتيب الزمني لتحليل المقطع]`,
        });
        for (const frame of att.frames) {
          parts.push({
            type: 'text',
            text: `إطار عند الثانية ${formatDuration(frame.timestampSec)}:`,
          });
          parts.push({
            type: 'image_url',
            image_url: { url: frame.dataUrl },
          });
        }
      } else if (att.thumbnailUrl) {
        parts.push({
          type: 'image_url',
          image_url: { url: att.thumbnailUrl },
        });
      }
    } else if (att.kind === 'file') {
      if (att.textContent && att.textContent.trim()) {
        const ext = att.name.includes('.') ? att.name.split('.').pop()?.toLowerCase() || '' : '';
        parts.push({
          type: 'text',
          text: `[محتوى الملف المرفق: ${att.name}]\n\`\`\`${ext}\n${att.textContent}\n\`\`\``,
        });
      } else {
        parts.push({
          type: 'text',
          text: `[تم إرفاق ملف: ${att.name} (${att.mimeType || 'binary'}، الحجم ${att.size} بايت). لا يمكن استخراج النص المباشر من هذه الصيغة في المتصفح.]`,
        });
      }
    }
  }

  if (parts.length === 0) return text || '';
  return parts;
}

export interface StreamChatOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  systemPrompt?: string;
  temperature?: number;
  streamEnabled?: boolean;
  reasoningEffort?: ReasoningEffort;
  defaultVideoMode: VideoMode;
  signal?: AbortSignal;
  onDelta: (chunk: string) => void;
  onReasoningDelta?: (chunk: string) => void;
}

function modelLikelySupportsReasoningParam(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return (
    /(^|\/)(o1|o3|o4)([-_:]|$)/.test(lower) ||
    lower.includes('gpt-5') ||
    lower.includes('deepseek-r1') ||
    lower.includes('deepseek-reasoner') ||
    lower.includes('reasoning') ||
    lower.includes('thinking') ||
    lower.includes('grok-4') ||
    lower.includes('gemini-2.5') ||
    lower.includes('gemini-3') ||
    lower.includes('gemini-4') ||
    lower.includes('claude-3.7') ||
    lower.includes('claude-4') ||
    lower.includes('claude-5') ||
    lower.includes('qwq')
  );
}

function buildEffectiveSystemPrompt(
  basePrompt: string | undefined,
  effort: ReasoningEffort
): string {
  const codeHint =
    'عند كتابة أي كود برمجي أو أمر طرفية، ضعه دائماً داخل كتلة كود Markdown نظيفة مع تحديد اسم اللغة (مثل ```html أو ```python) لتكون قابلة للنسخ مباشرة.';
  const trimmed = basePrompt?.trim() ?? '';
  const base = trimmed ? `${trimmed}\n\n${codeHint}` : codeHint;
  if (effort === 'fast') {
    return `${base}\n\nأجب بسرعة واختصار مباشر وواضح دون إطالة أو حشو.`;
  }
  if (effort === 'thinking') {
    return `${base}\n\nفكّر بعمق وخطوة بخطوة قبل تقديم الإجابة النهائية. حلّل التفاصيل وتحقق من دقة استنتاجاتك، ثم قدّم إجابة منظمة وشاملة.`;
  }
  return base;
}

function mapReasoningEffortParam(effort: ReasoningEffort): 'low' | 'medium' | 'high' {
  if (effort === 'fast') return 'low';
  if (effort === 'thinking') return 'high';
  return 'medium';
}

export async function sendChatCompletion(opts: StreamChatOptions): Promise<string> {
  const url = `${normalizeBaseUrl(opts.baseUrl)}/chat/completions`;
  const effort: ReasoningEffort = opts.reasoningEffort ?? 'medium';
  const payloadMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string | OpenAIContentPart[] }> = [];

  const effectiveSystem = buildEffectiveSystemPrompt(opts.systemPrompt, effort);
  if (effectiveSystem) {
    payloadMessages.push({
      role: 'system',
      content: effectiveSystem,
    });
  }

  for (const msg of opts.messages) {
    if (msg.role === 'system') continue;
    if (msg.role === 'assistant' && msg.error && !msg.content.trim()) continue;
    payloadMessages.push({
      role: msg.role,
      content: buildMessageContent(msg.content, msg.attachments, opts.defaultVideoMode),
    });
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${opts.apiKey.trim()}`,
  };

  const baseTemp = typeof opts.temperature === 'number' ? opts.temperature : 0.7;
  const effectiveTemp = effort === 'fast' ? Math.min(baseTemp, 0.4) : baseTemp;
  const includeReasoningParam = modelLikelySupportsReasoningParam(opts.model);

  const makeRequest = (stream: boolean, withReasoningParam: boolean) => {
    const body: Record<string, unknown> = {
      model: opts.model,
      messages: payloadMessages,
      temperature: effectiveTemp,
      stream,
    };
    if (withReasoningParam) {
      body.reasoning_effort = mapReasoningEffortParam(effort);
    }
    return fetch(url, {
      method: 'POST',
      headers,
      signal: opts.signal,
      body: JSON.stringify(body),
    });
  };

  let res: Response;
  const wantStream = opts.streamEnabled !== false;

  try {
    res = await makeRequest(wantStream, includeReasoningParam);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error('تعذر الاتصال بخادم UnoRouter. تأكد من الإنترنت أو من إعدادات رابط API.');
  }

  // Fallback seamlessly if a model rejects the optional reasoning_effort parameter
  if (!res.ok && res.status === 400 && includeReasoningParam) {
    const errText = await res.text().catch(() => '');
    if (/reasoning|effort|unknown.*param|unsupported|extra.*field/i.test(errText)) {
      res = await makeRequest(wantStream, false);
    } else {
      throw new Error(mapHttpError(res.status, errText));
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(mapHttpError(res.status, errText));
  }

  const contentType = res.headers.get('content-type') || '';

  // Non-streaming JSON response (either requested or server returned JSON anyway)
  if (!wantStream || !res.body || contentType.includes('application/json')) {
    const json = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string | Array<{ text?: string }>; reasoning_content?: string };
        delta?: { content?: string; reasoning_content?: string };
      }>;
    };
    const reasoningText =
      json.choices?.[0]?.message?.reasoning_content ??
      json.choices?.[0]?.delta?.reasoning_content ??
      '';
    if (reasoningText && opts.onReasoningDelta) {
      opts.onReasoningDelta(reasoningText);
    }
    const rawContent = json.choices?.[0]?.message?.content ?? json.choices?.[0]?.delta?.content ?? '';
    const text = Array.isArray(rawContent)
      ? rawContent.map((p) => p.text ?? '').join('')
      : String(rawContent ?? '');
    if (text) opts.onDelta(text);
    return text;
  }

  // SSE streaming parser
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) continue;
        if (!trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr === '[DONE]') {
          return fullText;
        }
        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{
              delta?: { content?: string; reasoning_content?: string };
              message?: { content?: string; reasoning_content?: string };
            }>;
            error?: { message?: string };
          };
          if (parsed.error?.message) {
            throw new Error(parsed.error.message);
          }
          const reasoningDelta =
            parsed.choices?.[0]?.delta?.reasoning_content ??
            parsed.choices?.[0]?.message?.reasoning_content ??
            '';
          if (reasoningDelta && opts.onReasoningDelta) {
            opts.onReasoningDelta(reasoningDelta);
          }
          const delta =
            parsed.choices?.[0]?.delta?.content ??
            parsed.choices?.[0]?.message?.content ??
            '';
          if (delta) {
            fullText += delta;
            opts.onDelta(delta);
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
            throw parseErr;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return fullText;
}

export function orderKeysForFailover(
  keys: ApiKeyEntry[],
  preferredKeyId?: string | null
): ApiKeyEntry[] {
  if (keys.length <= 1 || !preferredKeyId) return [...keys];
  const startIdx = keys.findIndex((k) => k.id === preferredKeyId);
  if (startIdx <= 0) return [...keys];
  return [...keys.slice(startIdx), ...keys.slice(0, startIdx)];
}

export interface FailoverModelsResult {
  models: ModelInfo[];
  usedKey: ApiKeyEntry;
  switched: boolean;
}

export async function fetchUnoRouterModelsWithFailover(
  keys: ApiKeyEntry[],
  preferredKeyId?: string | null
): Promise<FailoverModelsResult> {
  const ordered = orderKeysForFailover(keys, preferredKeyId);
  if (ordered.length === 0) {
    throw new Error('لا توجد مفاتيح API افتراضية مضمّنة في هذه النسخة بعد.');
  }

  let lastError: Error | null = null;
  for (let i = 0; i < ordered.length; i++) {
    const candidate = ordered[i];
    try {
      const models = await fetchUnoRouterModels(candidate.baseUrl, candidate.key);
      return { models, usedKey: candidate, switched: i > 0 };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('تعذر جلب النماذج');
    }
  }

  const suffix = ordered.length > 1 ? ` (تمت تجربة جميع المفاتيح الـ ${ordered.length})` : '';
  throw new Error(`${lastError?.message ?? 'تعذر الاتصال بخادم النماذج.'}${suffix}`);
}

export interface FailoverChatOptions extends Omit<StreamChatOptions, 'baseUrl' | 'apiKey'> {
  apiKeys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  onKeySwitch?: (newKey: ApiKeyEntry, previousKey: ApiKeyEntry) => void;
}

export interface FailoverChatResult {
  text: string;
  usedKey: ApiKeyEntry;
  switched: boolean;
}

export async function sendChatCompletionWithFailover(
  opts: FailoverChatOptions
): Promise<FailoverChatResult> {
  const ordered = orderKeysForFailover(opts.apiKeys, opts.preferredKeyId);
  if (ordered.length === 0) {
    throw new Error('لا توجد مفاتيح API افتراضية مضمّنة في هذه النسخة بعد.');
  }

  let lastError: Error | null = null;
  for (let i = 0; i < ordered.length; i++) {
    const candidate = ordered[i];
    let emittedAny = false;

    if (i > 0) {
      opts.onKeySwitch?.(candidate, ordered[i - 1]);
    }

    try {
      const text = await sendChatCompletion({
        baseUrl: candidate.baseUrl,
        apiKey: candidate.key,
        model: opts.model,
        messages: opts.messages,
        systemPrompt: opts.systemPrompt,
        temperature: opts.temperature,
        streamEnabled: opts.streamEnabled,
        reasoningEffort: opts.reasoningEffort,
        defaultVideoMode: opts.defaultVideoMode,
        signal: opts.signal,
        onDelta: (chunk) => {
          if (chunk) emittedAny = true;
          opts.onDelta(chunk);
        },
        onReasoningDelta: (chunk) => {
          if (chunk) emittedAny = true;
          opts.onReasoningDelta?.(chunk);
        },
      });
      return { text, usedKey: candidate, switched: i > 0 };
    } catch (err) {
      // Never failover if the user cancelled the request or partial text already streamed.
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (opts.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (emittedAny) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error('حدث خطأ أثناء الاتصال بالنموذج.');
    }
  }

  const suffix = ordered.length > 1 ? `\n(تمت تجربة جميع المفاتيح الافتراضية البالغ عددها ${ordered.length})` : '';
  throw new Error(`${lastError?.message ?? 'تعذر الاتصال بجميع المفاتيح الافتراضية.'}${suffix}`);
}

export function detectImageIntent(
  text: string,
  hasImageContext: boolean
): 'generate' | 'edit' | null {
  const clean = text.trim().toLowerCase();
  if (!clean) return null;

  // Exclude clear vision/analysis questions
  const analysisPattern =
    /(ما هذا|ما هذه|ما الموجود|اشرح لي? الصور|صف لي? الصور|ماذا ترى|اقرأ النص|استخرج النص|لخص الصور|حلل الصور|describe this|what is in|explain this image|read text)/i;
  if (hasImageContext && analysisPattern.test(clean)) {
    return null;
  }

  // Image edit intents
  const editPattern =
    /(عدل|عدّل|تعديل|غيّر|غير|بدّل|بدل|أزل|ازل|احذف|أضف|اضف|حول|حوّل|لوّن|لون|اجعل الصور|اجعل الخلفي|حسّن الصور|وضّح الصور|edit (this |the )?(image|photo|picture)|remove (the )?background|change (the )?(background|color|style)|replace (the )?|add .* to (this |the )?image)/i;
  if (hasImageContext && editPattern.test(clean)) {
    return 'edit';
  }

  // Explicit image generation intents (Arabic & English)
  const generatePattern =
    /(^|\s)(ارسم|ارسملي|ولّد|ولد|ولّدلي|توليد|انشئ|أنشئ|انشاء|إنشاء|اصنع|صمم|صمّم|اعمل|سوي|سوّي|ابغى|أبغى|أريد|اريد|هات|اعطني|أعطني)\s+(لي\s+|لنا\s+)?(صوره|صورة|صور|رسمه|رسمة|تصميم|شعار|لوجو|بوستر|خلفية|أيقونة|ايقونة|افاتار|أفاتار)/i;
  const directDraw = /^(ارسم|ارسملي|صورة ل|صوره ل|draw |sketch |paint |generate (an? )?(image|picture|photo|illustration|logo|icon|poster|art)|create (an? )?(image|picture|photo|illustration|logo|icon|poster|art)|make (an? )?(image|picture|photo|logo|illustration))/i;

  if (generatePattern.test(clean) || directDraw.test(clean)) {
    return hasImageContext ? 'edit' : 'generate';
  }

  return null;
}

export function pickImageGenCandidates(
  models: ModelInfo[],
  activeModel: string,
  _isEdit: boolean
): string[] {
  const candidates: string[] = [];
  const pushUnique = (id?: string) => {
    if (id && !candidates.includes(id)) candidates.push(id);
  };

  // Strictly choose ONLY free image generation models
  const activeInfo = models.find((m) => m.id === activeModel);
  if (activeInfo?.isFree && (activeInfo.isImageGen || inferImageGenSupport(activeModel))) {
    pushUnique(activeModel);
  }

  const freeImageModels = models.filter((m) => m.isFree && m.isImageGen);
  const preferredFreeOrder = [
    'albedobase-xl-sdxl:free',
    'juggernaut-xl:free',
    'dreamshaper:free',
    'absolutereality:free',
    'deliberate:free',
    'albedobase-xl-31:free',
    'icbinp-i-cant-believe-its-not-photography:free',
    'rev-animated:free',
    'flat-2d-animerge:free',
    'anything-v5:free',
  ];
  for (const p of preferredFreeOrder) {
    if (freeImageModels.some((m) => m.id === p)) pushUnique(p);
  }
  for (const m of freeImageModels) {
    if (/nsfw|furry|ntr/i.test(m.id)) continue;
    pushUnique(m.id);
  }

  // Fallback built-in free defaults if model list hasn't loaded yet
  if (candidates.length === 0) {
    pushUnique('albedobase-xl-sdxl:free');
    pushUnique('juggernaut-xl:free');
    pushUnique('dreamshaper:free');
    pushUnique('absolutereality:free');
    pushUnique('deliberate:free');
  }

  return candidates.slice(0, 10);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64Data] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);/.exec(header || '');
  const mimeType = mimeMatch?.[1] || 'image/png';
  const binary = atob(base64Data || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

async function resolveImageUrlToDataUrl(url: string): Promise<{ dataUrl: string; mimeType: string; size: number }> {
  if (url.startsWith('data:image/')) {
    const mimeMatch = /data:([^;]+);/.exec(url);
    const approxBytes = Math.round(((url.split(',')[1]?.length ?? 0) * 3) / 4);
    return {
      dataUrl: url,
      mimeType: mimeMatch?.[1] || 'image/png',
      size: approxBytes,
    };
  }
  try {
    const imgRes = await fetch(url);
    if (!imgRes.ok) throw new Error('download failed');
    const blob = await imgRes.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(blob);
    });
    return {
      dataUrl: dataUrl || url,
      mimeType: blob.type || 'image/png',
      size: blob.size || 0,
    };
  } catch {
    return { dataUrl: url, mimeType: 'image/png', size: 0 };
  }
}

export interface GenerateImageFailoverOptions {
  apiKeys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  candidateModels: string[];
  prompt: string;
  sourceImageDataUrl?: string;
  signal?: AbortSignal;
  onKeySwitch?: (newKey: ApiKeyEntry, previousKey: ApiKeyEntry) => void;
}

export interface GenerateImageFailoverResult {
  imageDataUrl: string;
  mimeType: string;
  size: number;
  revisedPrompt?: string;
  usedModel: string;
  usedKey: ApiKeyEntry;
  switchedKey: boolean;
}

function extractImageFromJson(json: Record<string, unknown>): { b64?: string; url?: string; revisedPrompt?: string } {
  const data = json.data;
  if (Array.isArray(data) && data.length > 0 && data[0] && typeof data[0] === 'object') {
    const first = data[0] as { b64_json?: string; url?: string; revised_prompt?: string };
    return {
      b64: first.b64_json,
      url: first.url,
      revisedPrompt: first.revised_prompt,
    };
  }

  // Fallback: check chat completions style content containing markdown/data URL image
  const choices = json.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const msg = (choices[0] as { message?: { content?: unknown } })?.message;
    const content = typeof msg?.content === 'string' ? msg.content : JSON.stringify(msg?.content ?? '');
    const dataMatch = /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/.exec(content);
    if (dataMatch) return { url: dataMatch[0] };
    const mdImgMatch = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/.exec(content);
    if (mdImgMatch) return { url: mdImgMatch[1] };
  }

  return {};
}

export async function generateImageWithFailover(
  opts: GenerateImageFailoverOptions
): Promise<GenerateImageFailoverResult> {
  const orderedKeys = orderKeysForFailover(opts.apiKeys, opts.preferredKeyId);
  if (orderedKeys.length === 0) {
    throw new Error('لا توجد مفاتيح API افتراضية مضمّنة في هذه النسخة بعد.');
  }
  if (opts.candidateModels.length === 0) {
    throw new Error('لا توجد نماذج توليد صور متاحة حالياً.');
  }

  const PER_ATTEMPT_TIMEOUT_MS = 45_000;
  let lastError: Error | null = null;
  let switchedKey = false;
  let rateLimitedCount = 0;
  let busyCount = 0;
  let timeoutCount = 0;

  for (let mIdx = 0; mIdx < opts.candidateModels.length; mIdx++) {
    const model = opts.candidateModels[mIdx];
    const targetSize = model.toLowerCase().endsWith(':free') ? '512x512' : '1024x1024';

    for (let kIdx = 0; kIdx < orderedKeys.length; kIdx++) {
      if (opts.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const keyEntry = orderedKeys[kIdx];
      const base = normalizeBaseUrl(keyEntry.baseUrl);
      const authHeader = { Authorization: `Bearer ${keyEntry.key.trim()}` };

      if (kIdx > 0) {
        switchedKey = true;
        opts.onKeySwitch?.(keyEntry, orderedKeys[kIdx - 1]);
      }

      const attemptController = new AbortController();
      let timedOut = false;
      const timer = window.setTimeout(() => {
        timedOut = true;
        attemptController.abort();
      }, PER_ATTEMPT_TIMEOUT_MS);
      const onParentAbort = () => attemptController.abort();
      opts.signal?.addEventListener('abort', onParentAbort, { once: true });

      let skipRemainingKeysForModel = false;

      try {
        let res: Response;

        if (opts.sourceImageDataUrl) {
          // Try OpenAI-compatible /images/edits endpoint first
          const form = new FormData();
          form.append('model', model);
          form.append('prompt', opts.prompt);
          form.append('n', '1');
          if (opts.sourceImageDataUrl.startsWith('data:')) {
            form.append('image', dataUrlToBlob(opts.sourceImageDataUrl), 'source.png');
          }
          res = await fetch(`${base}/images/edits`, {
            method: 'POST',
            headers: authHeader,
            signal: attemptController.signal,
            body: form,
          });

          // If endpoint not supported for this model, try multimodal /chat/completions
          if (!res.ok && (res.status === 404 || res.status === 405 || res.status === 400)) {
            res = await fetch(`${base}/chat/completions`, {
              method: 'POST',
              headers: { ...authHeader, 'Content-Type': 'application/json' },
              signal: attemptController.signal,
              body: JSON.stringify({
                model,
                messages: [
                  {
                    role: 'user',
                    content: [
                      { type: 'text', text: opts.prompt },
                      { type: 'image_url', image_url: { url: opts.sourceImageDataUrl } },
                    ],
                  },
                ],
              }),
            });
          }
        } else {
          res = await fetch(`${base}/images/generations`, {
            method: 'POST',
            headers: { ...authHeader, 'Content-Type': 'application/json' },
            signal: attemptController.signal,
            body: JSON.stringify({
              model,
              prompt: opts.prompt,
              n: 1,
              size: targetSize,
            }),
          });

          // Retry without explicit size if model rejects size parameter
          if (!res.ok && res.status === 400) {
            const errTxt = await res.text().catch(() => '');
            if (/size|dimension|resolution|invalid.*param/i.test(errTxt)) {
              res = await fetch(`${base}/images/generations`, {
                method: 'POST',
                headers: { ...authHeader, 'Content-Type': 'application/json' },
                signal: attemptController.signal,
                body: JSON.stringify({ model, prompt: opts.prompt, n: 1 }),
              });
            } else {
              throw new Error(mapHttpError(res.status, errTxt));
            }
          }
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          if (res.status === 429) rateLimitedCount++;
          if (res.status === 503) {
            busyCount++;
            // Global provider overload affects all keys for the same model — jump to next model immediately
            skipRemainingKeysForModel = true;
          }
          throw new Error(mapHttpError(res.status, errText));
        }

        const json = (await res.json()) as Record<string, unknown>;
        const extracted = extractImageFromJson(json);

        if (extracted.b64) {
          const dataUrl = `data:image/png;base64,${extracted.b64}`;
          const size = Math.round((extracted.b64.length * 3) / 4);
          return {
            imageDataUrl: dataUrl,
            mimeType: 'image/png',
            size,
            revisedPrompt: extracted.revisedPrompt,
            usedModel: model,
            usedKey: keyEntry,
            switchedKey,
          };
        }

        if (extracted.url) {
          const resolved = await resolveImageUrlToDataUrl(extracted.url);
          return {
            imageDataUrl: resolved.dataUrl,
            mimeType: resolved.mimeType,
            size: resolved.size,
            revisedPrompt: extracted.revisedPrompt,
            usedModel: model,
            usedKey: keyEntry,
            switchedKey,
          };
        }

        throw new Error(`النموذج ${model} لم يُرجع بيانات صورة صالحة.`);
      } catch (err) {
        if (opts.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (timedOut) {
          timeoutCount++;
          skipRemainingKeysForModel = true;
          lastError = new Error(
            `انتهت مهلة انتظار نموذج ${model} (خادم AI Horde المجاني بطيء أو مزدحم حالياً).`
          );
        } else if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        } else {
          lastError = err instanceof Error ? err : new Error('تعذر إنشاء الصورة.');
        }
      } finally {
        window.clearTimeout(timer);
        opts.signal?.removeEventListener('abort', onParentAbort);
      }

      if (skipRemainingKeysForModel) break;
    }
  }

  if (rateLimitedCount > 0 || busyCount > 0 || timeoutCount > 0) {
    throw new Error(
      `جميع نماذج الصور المجانية على UnoRouter (AI Horde) مزدحمة حالياً أو وصلت إلى الحد المؤقت (${opts.candidateModels.length} نماذج تمت تجربتها).\nالسبب: الطبقة المجانية تفرض حداً مؤقتاً (مثل طلب واحد كل 60 دقيقة لبعض النماذج) وتعمل عبر خوادم تطوعية بطيئة. انتظر قليلاً ثم أعد المحاولة.`
    );
  }

  throw new Error(lastError?.message ?? 'تعذر إنشاء الصورة حالياً.');
}

export function detectVideoIntent(text: string): boolean {
  const clean = text.trim().toLowerCase();
  if (!clean) return false;
  // Exclude video-analysis questions (e.g., explain/summarize attached video)
  if (/(اشرح|لخص|صف|ماذا يحدث|حلل|ترجم|فرّغ|فرغ|استخرج).*(فيديو|المقطع|مقطع)/i.test(clean)) {
    return false;
  }
  return /(^|\s)(ولّد|ولد|انشئ|أنشئ|انشاء|إنشاء|اصنع|اعمل|سوي|سوّي|صمم|صمّم|توليد)\s+(لي\s+|لنا\s+)?(فيديو|مقطع فيديو|فديو|مقطع)|(generate|create|make)\s+(a\s+)?video/i.test(
    clean
  );
}

export interface GenerateVideoFailoverResult {
  videoUrl: string;
  mimeType: string;
  usedModel: string;
  usedKey: ApiKeyEntry;
  switchedKey: boolean;
}

export async function generateVideoWithFailover(opts: {
  apiKeys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  candidateModels: string[];
  prompt: string;
  signal?: AbortSignal;
  onKeySwitch?: (newKey: ApiKeyEntry, previousKey: ApiKeyEntry) => void;
}): Promise<GenerateVideoFailoverResult> {
  if (opts.candidateModels.length === 0) {
    throw new Error(
      'لا يتوفر حالياً أي نموذج مجاني لتوليد الفيديو في خادم UnoRouter ضمن المفاتيح المدمجة. يمكنك حالياً إرفاق مقاطع الفيديو لتحليلها وفهمها، وتوليد الصور مجاناً.'
    );
  }

  const orderedKeys = orderKeysForFailover(opts.apiKeys, opts.preferredKeyId);
  if (orderedKeys.length === 0) {
    throw new Error('لا توجد مفاتيح API افتراضية مضمّنة في هذه النسخة بعد.');
  }

  let lastError: Error | null = null;
  let switchedKey = false;

  for (const model of opts.candidateModels) {
    for (let kIdx = 0; kIdx < orderedKeys.length; kIdx++) {
      const keyEntry = orderedKeys[kIdx];
      if (kIdx > 0) {
        switchedKey = true;
        opts.onKeySwitch?.(keyEntry, orderedKeys[kIdx - 1]);
      }
      try {
        const res = await fetch(`${normalizeBaseUrl(keyEntry.baseUrl)}/videos/generations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${keyEntry.key.trim()}`,
          },
          signal: opts.signal,
          body: JSON.stringify({ model, prompt: opts.prompt }),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          throw new Error(mapHttpError(res.status, errText));
        }

        const json = (await res.json()) as {
          data?: Array<{ url?: string; b64_json?: string }>;
          url?: string;
        };
        const firstUrl = json.data?.[0]?.url || json.url;
        const firstB64 = json.data?.[0]?.b64_json;

        if (firstUrl) {
          return {
            videoUrl: firstUrl,
            mimeType: 'video/mp4',
            usedModel: model,
            usedKey: keyEntry,
            switchedKey,
          };
        }
        if (firstB64) {
          return {
            videoUrl: `data:video/mp4;base64,${firstB64}`,
            mimeType: 'video/mp4',
            usedModel: model,
            usedKey: keyEntry,
            switchedKey,
          };
        }
        throw new Error(`النموذج ${model} لم يُرجع رابط فيديو صالح.`);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        lastError = err instanceof Error ? err : new Error('تعذر توليد الفيديو.');
      }
    }
  }

  throw new Error(lastError?.message ?? 'تعذر توليد الفيديو حالياً.');
}



