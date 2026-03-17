export const STORAGE_KEY = 'local:claudeFoldersData';

export const SCHEMA_VERSION = 1;

export const MAX_FOLDER_DEPTH = 2;

export const MAX_FOLDER_NAME_LENGTH = 50;

export const MUTATION_DEBOUNCE_MS = 100;

export const SIDEBAR_RETRY_MAX = 20;

export const SIDEBAR_RETRY_BASE_MS = 500;

export const SIDEBAR_SELECTORS = [
  'nav[aria-label="Chat history"]',
  '[data-testid="chat-history"]',
  'nav[aria-label*="chat" i]',
  'nav[aria-label*="conversation" i]',
] as const;

export const CHAT_LINK_PATTERN = /\/chat\/([a-f0-9-]+)/;

export const FOLDER_COLORS = [
  '#6366f1',
  '#8b5cf6',
  '#a855f7',
  '#d946ef',
  '#ec4899',
  '#f43f5e',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#84cc16',
  '#22c55e',
  '#14b8a6',
  '#06b6d4',
  '#3b82f6',
  '#64748b',
  '#78716c',
] as const;
