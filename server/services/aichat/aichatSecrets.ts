const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._\-]+/gi,
  /nvapi-[A-Za-z0-9_\-]+/gi,
  /gsk_[A-Za-z0-9_\-]+/gi,
  /sk-[A-Za-z0-9_\-]+/gi,
  /cf[_-]?api[_-]?token["']?\s*[:=]\s*["']?[^"'&\s]+/gi,
  /api[_-]?key["']?\s*[:=]\s*["']?[^"'&\s]+/gi,
  /authorization["']?\s*[:=]\s*["']?[^"'&\s]+/gi,
];

export function envValue(name: string): string {
  return process.env[name]?.trim() || '';
}

export function envFlag(name: string): boolean {
  return /^(1|true|yes)$/i.test(envValue(name));
}

export function envFlagDefaultOn(name: string): boolean {
  const raw = envValue(name);
  if (!raw) return true;
  return !/^(0|false|no|off)$/i.test(raw);
}

export function amdTokenLabApiKey(): string {
  return envValue('AMD_TOKENLAB_API_KEY') || envValue('AMD_TOKEN_LAB_API_KEY') || envValue('CINESTUDIO_TOKENLAB_API_KEY');
}

export function redactSecrets(raw: unknown, extraSecrets: string[] = []): string {
  let text = String(raw ?? '');
  for (const secret of extraSecrets) {
    const value = secret.trim();
    if (value.length >= 6) {
      text = text.split(value).join('[redacted]');
    }
  }
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, (match) => {
      if (/^Bearer\s+/i.test(match)) return 'Bearer [redacted]';
      return '[redacted]';
    });
  }
  return text.replace(/\s+/g, ' ').trim();
}

export function collectConfiguredSecrets(): string[] {
  return [
    'NVIDIA_NIM_API_KEY',
    'GROQ_API_KEY',
    'CLOUDFLARE_API_TOKEN',
    'CLOUDFLARE_ACCOUNT_ID',
    'AMD_TOKENLAB_API_KEY',
    'AMD_TOKEN_LAB_API_KEY',
    'CINESTUDIO_TOKENLAB_API_KEY',
    'FREEAI_API_KEY',
    'AMD_TOKEN_FACTORY_API_KEY',
    'RIFFAN_ORNITH_API_KEY',
    'RIFFAN_QWEN_API_KEY',
    'KAGGLE_TPU_API_KEY',
    'REQUESTY_API_KEY',
    'OPENROUTER_API_KEY',
    'ZAI_API_KEY',
    'KILO_API_KEY',
    'VAAYA_API_KEY',
    'SAMBANOVA_API_KEY',
    'GEMINI_API_KEY',
  ]
    .map((name) => envValue(name))
    .filter(Boolean);
}

export function publicErrorMessage(error: unknown, fallback = 'No se pudo completar la solicitud de AICHAT.'): string {
  const raw = error instanceof Error ? error.message : String(error || fallback);
  return redactSecrets(raw, collectConfiguredSecrets()).slice(0, 280) || fallback;
}

export function assertNoSecretLeak(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const secret of collectConfiguredSecrets()) {
    if (secret.length >= 8 && serialized.includes(secret)) {
      throw new Error('AICHAT blocked a response that would leak a secret.');
    }
  }
}
