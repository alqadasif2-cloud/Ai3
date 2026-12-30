import { MANUAL_API_KEYS } from '../config/keys';
import { ApiKeyEntry, DEFAULT_BASE_URL } from '../types';

interface RawDefaultKeyConfig {
  label?: string;
  key?: string;
  baseUrl?: string;
  defaultModel?: string;
}

function normalizeUrl(raw?: string): string {
  const trimmed = (raw || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

function parseDefaultKeysEnv(
  rawList: string | undefined,
  singleKey: string | undefined,
  fallbackBaseUrl: string,
  fallbackModel: string | undefined
): RawDefaultKeyConfig[] {
  const configs: RawDefaultKeyConfig[] = [];

  if (rawList && rawList.trim()) {
    const trimmed = rawList.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && item.trim()) {
              configs.push({ key: item.trim() });
            } else if (item && typeof item === 'object') {
              const obj = item as RawDefaultKeyConfig;
              if (typeof obj.key === 'string' && obj.key.trim()) {
                configs.push({
                  label: typeof obj.label === 'string' ? obj.label.trim() : undefined,
                  key: obj.key.trim(),
                  baseUrl: typeof obj.baseUrl === 'string' ? obj.baseUrl.trim() : undefined,
                  defaultModel: typeof obj.defaultModel === 'string' ? obj.defaultModel.trim() : undefined,
                });
              }
            }
          }
        }
      } catch {
        // Fallback to comma/newline splitting if JSON parsing fails
      }
    }

    if (configs.length === 0) {
      const parts = trimmed
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const part of parts) {
        configs.push({ key: part });
      }
    }
  }

  if (singleKey && singleKey.trim()) {
    configs.unshift({
      key: singleKey.trim(),
      baseUrl: fallbackBaseUrl,
      defaultModel: fallbackModel,
    });
  }

  return configs;
}

/**
 * Loads default API keys injected at build time via environment variables
 * (`.env.local` for local builds or GitHub Actions Secrets for APK builds).
 */
export function getDefaultApiKeys(): ApiKeyEntry[] {
  const env = import.meta.env as Record<string, string | undefined>;
  const fallbackBaseUrl = normalizeUrl(env.VITE_UNOROUTER_BASE_URL);
  const fallbackModel = env.VITE_UNOROUTER_DEFAULT_MODEL?.trim() || undefined;

  const envConfigs = parseDefaultKeysEnv(
    env.VITE_UNOROUTER_API_KEYS,
    env.VITE_UNOROUTER_API_KEY,
    fallbackBaseUrl,
    fallbackModel
  );

  const manualConfigs: RawDefaultKeyConfig[] = MANUAL_API_KEYS.filter(
    (item) => typeof item.key === 'string' && item.key.trim().length > 0
  ).map((item) => ({
    label: item.label?.trim() || undefined,
    key: item.key.trim(),
    baseUrl: item.baseUrl?.trim() || undefined,
    defaultModel: item.defaultModel?.trim() || undefined,
  }));

  const rawConfigs = [...envConfigs, ...manualConfigs];

  const seen = new Set<string>();
  const entries: ApiKeyEntry[] = [];

  for (const cfg of rawConfigs) {
    const key = cfg.key?.trim();
    if (!key) continue;
    const baseUrl = normalizeUrl(cfg.baseUrl || fallbackBaseUrl);
    const dedupeKey = `${baseUrl}::${key}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const index = entries.length;
    entries.push({
      id: `default-key-${index}`,
      label: cfg.label || (rawConfigs.length > 1 ? `مفتاح افتراضي ${index + 1}` : 'المفتاح الافتراضي'),
      key,
      baseUrl,
      defaultModel: cfg.defaultModel || fallbackModel,
      createdAt: 0,
      isDefault: true,
    });
  }

  return entries;
}
