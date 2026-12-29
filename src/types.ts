export type ThemeMode = 'dark' | 'light';

export type VideoMode = 'frames' | 'direct';

export type ReasoningEffort = 'fast' | 'medium' | 'thinking';

export interface ApiKeyEntry {
  id: string;
  label: string;
  key: string;
  baseUrl: string;
  defaultModel?: string;
  createdAt: number;
  isDefault?: boolean;
}

export interface VideoFrame {
  timestampSec: number;
  dataUrl: string;
}

export interface Attachment {
  id: string;
  kind: 'image' | 'video' | 'file';
  name: string;
  mimeType: string;
  size: number;
  /** Compressed base64 data URL (for images), original data URL (for videos/files saved locally) */
  dataUrl: string;
  /** Extracted UTF-8 text content for documents and code files */
  textContent?: string;
  /** Poster thumbnail for video clips */
  thumbnailUrl?: string;
  /** Video duration in seconds */
  durationSec?: number;
  /** Extracted keyframes for universal vision model compatibility */
  frames?: VideoFrame[];
  /** How this video should be sent to the model */
  videoMode?: VideoMode;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  reasoningContent?: string;
  attachments?: Attachment[];
  model?: string;
  createdAt: number;
  error?: string;
  isGeneratingImage?: boolean;
  isGeneratingVideo?: boolean;
  isImageEdit?: boolean;
  imagePrompt?: string;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface ModelInfo {
  id: string;
  ownedBy: string;
  provider: string;
  supportsVisionHint: boolean;
  isFree: boolean;
  isImageGen?: boolean;
  isVideoGen?: boolean;
  isEmbedding?: boolean;
  endpointTypes?: string[];
  isCustom?: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  apiKeys: ApiKeyEntry[];
  activeKeyId: string | null;
  activeModel: string;
  favoriteModels: string[];
  customModels: string[];
  systemPrompt: string;
  temperature: number;
  videoMode: VideoMode;
  videoFrameCount: number;
  streamEnabled: boolean;
  reasoningEffort: ReasoningEffort;
}

export const DEFAULT_BASE_URL = 'https://api.unorouter.com/v1';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  apiKeys: [],
  activeKeyId: null,
  activeModel: '',
  favoriteModels: [],
  customModels: [],
  systemPrompt: '',
  temperature: 0.7,
  videoMode: 'frames',
  videoFrameCount: 6,
  streamEnabled: true,
  reasoningEffort: 'medium',
};
