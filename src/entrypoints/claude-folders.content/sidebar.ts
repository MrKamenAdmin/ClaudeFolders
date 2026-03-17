import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { SIDEBAR_SELECTORS, CHAT_LINK_PATTERN, MUTATION_DEBOUNCE_MS, SIDEBAR_RETRY_MAX, SIDEBAR_RETRY_BASE_MS } from '@/shared/constants';
import { loadFolderData, watchFolderData } from '@/shared/storage';
import { renderFolderUI, updateFolderUI } from './folders-ui';

export interface ChatItem {
  id: string;
  title: string;
  element: HTMLElement;
}

function findSidebar(): HTMLElement | null {
  // Tier 1: known selectors
  for (const selector of SIDEBAR_SELECTORS) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement) return el;
  }

  // Tier 2: heuristic — find <nav> containing chat links
  const navs = document.querySelectorAll('nav');
  for (const nav of navs) {
    const links = nav.querySelectorAll('a[href^="/chat/"]');
    if (links.length > 0) return nav as HTMLElement;
  }

  return null;
}

function findChatListContainer(sidebar: HTMLElement): HTMLElement {
  // Injection point: parentElement of the first chat link
  const firstLink = sidebar.querySelector('a[href^="/chat/"]');
  if (firstLink?.parentElement) {
    return firstLink.parentElement;
  }
  return sidebar;
}

export function extractChatItems(sidebar: HTMLElement): ChatItem[] {
  const links = sidebar.querySelectorAll('a[href^="/chat/"]');
  const items: ChatItem[] = [];

  for (const link of links) {
    const href = link.getAttribute('href');
    if (!href) continue;

    const match = href.match(CHAT_LINK_PATTERN);
    if (!match) continue;

    // Title extraction strategy:
    // 1. First child element text (usually just the title)
    // 2. Full text content (may include badges/dates)
    // 3. Fallback
    const title =
      (link as HTMLElement).firstElementChild?.textContent?.trim() ||
      link.textContent?.trim() ||
      'Untitled';

    items.push({
      id: match[1],
      title,
      element: link as HTMLElement,
    });
  }

  return items;
}

function debounce(fn: () => void, ms: number): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
}

export function initSidebar(ctx: ContentScriptContext): void {
  let currentObserver: MutationObserver | null = null;
  let currentUnwatch: (() => void) | null = null;

  function cleanup() {
    if (currentObserver) {
      currentObserver.disconnect();
      currentObserver = null;
    }
    if (currentUnwatch) {
      currentUnwatch();
      currentUnwatch = null;
    }
    // Remove existing cf-container to prevent duplicates
    document.querySelector('.cf-container')?.remove();
    document.querySelector('.cf-unfiled-label')?.remove();
  }

  function setupSidebar(sidebar: HTMLElement) {
    const container = findChatListContainer(sidebar);
    const chatItems = extractChatItems(sidebar);

    loadFolderData().then((data) => {
      renderFolderUI(container, data, chatItems);
    });

    // MutationObserver for lazy-loaded chats and React re-renders
    const debouncedUpdate = debounce(() => {
      if (ctx.isInvalid) return;
      const freshChatItems = extractChatItems(sidebar);
      loadFolderData().then((data) => {
        updateFolderUI(container, data, freshChatItems);
      });
    }, MUTATION_DEBOUNCE_MS);

    currentObserver = new MutationObserver(debouncedUpdate);
    currentObserver.observe(sidebar, { childList: true, subtree: true });

    // Multi-tab sync
    currentUnwatch = watchFolderData((newData) => {
      if (ctx.isInvalid) return;
      const freshChatItems = extractChatItems(sidebar);
      updateFolderUI(container, newData, freshChatItems);
    });
  }

  function waitForSidebar(attempt = 0) {
    if (ctx.isInvalid) return;

    const sidebar = findSidebar();
    if (sidebar) {
      console.log('Claude Folders: sidebar found');
      setupSidebar(sidebar);
      return;
    }

    if (attempt >= SIDEBAR_RETRY_MAX) {
      console.warn('Claude Folders: sidebar not detected after max retries');
      showErrorBanner();
      return;
    }

    const delay = Math.min(SIDEBAR_RETRY_BASE_MS * (attempt + 1), 3000);
    setTimeout(() => waitForSidebar(attempt + 1), delay);
  }

  function reinitialize() {
    cleanup();
    waitForSidebar();
  }

  // Initial setup
  waitForSidebar();

  // SPA navigation handling
  ctx.addEventListener(window, 'wxt:locationchange' as any, () => {
    reinitialize();
  });

  // Cleanup on context invalidation
  ctx.onInvalidated(cleanup);
}

function showErrorBanner() {
  if (document.querySelector('.cf-error-banner')) return;
  const banner = document.createElement('div');
  banner.className = 'cf-error-banner';
  banner.textContent = 'Claude Folders: sidebar not detected. Extension may need an update.';
  document.body.appendChild(banner);
}
