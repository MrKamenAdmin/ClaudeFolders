import type { FolderData, Folder } from '@/shared/types';
import type { ChatItem } from './sidebar';
import {
  loadFolderData,
  createFolder,
  renameFolder,
  deleteFolder,
  moveChat,
  moveChatToPosition,
  toggleFolderCollapse,
  setFolderIcon,
  setFolderColor,
  reorderFolders,
} from '@/shared/storage';
import { lucideIcon } from '@/shared/icons';
import { MAX_FOLDER_NAME_LENGTH } from '@/shared/constants';
import { initDragDrop } from './drag-drop';
import { initContextMenu, showFolderContextMenu, showChatContextMenu } from './context-menu';
import { showIconPicker } from './icon-picker';

// Map of chatId -> original DOM element, for SPA click delegation
const chatElementMap = new Map<string, HTMLElement>();

// Cleanup functions for event listeners
let cleanupDragDrop: (() => void) | null = null;
let cleanupContextMenu: (() => void) | null = null;

export function renderFolderUI(
  container: HTMLElement,
  data: FolderData,
  chatItems: ChatItem[],
): void {
  // Remove existing cf-container
  container.querySelector('.cf-container')?.remove();
  container.querySelector('.cf-unfiled-label')?.remove();

  // Build chatElementMap
  chatElementMap.clear();
  for (const item of chatItems) {
    chatElementMap.set(item.id, item.element);
  }

  // Create main container
  const cfContainer = document.createElement('div');
  cfContainer.className = 'cf-container';
  applyTheme(cfContainer);

  // Header with "New folder" button
  cfContainer.appendChild(buildHeader());

  // Search input
  const searchInput = buildSearchInput(cfContainer, data);
  cfContainer.appendChild(searchInput);

  // Folder tree
  const tree = document.createElement('div');
  tree.className = 'cf-tree';
  renderFolderTree(tree, data, chatItems);
  cfContainer.appendChild(tree);

  // Unfiled label
  const unfiledLabel = document.createElement('div');
  unfiledLabel.className = 'cf-unfiled-label';
  unfiledLabel.textContent = 'Unfiled';
  cfContainer.appendChild(unfiledLabel);

  // Inject as first child of chat list container
  container.insertBefore(cfContainer, container.firstChild);

  // Hide chats that are in folders
  applyChatVisibility(data, chatItems);

  // Theme observer
  observeTheme(cfContainer);

  // Initialize drag & drop
  if (cleanupDragDrop) cleanupDragDrop();
  cleanupDragDrop = initDragDrop(cfContainer, {
    onChatDroppedInFolder: (chatId, folderId) => {
      moveChat(chatId, folderId).then(() => refreshUI());
    },
    onChatRemovedFromFolder: (chatId) => {
      moveChat(chatId, null).then(() => refreshUI());
    },
    onChatReorderedInFolder: (chatId, folderId, newIndex) => {
      moveChatToPosition(chatId, folderId, newIndex).then(() => refreshUI());
    },
    onFolderReordered: (folderId, newParentId, newIndex) => {
      // For now, use moveChat-like logic for folder reorder
      loadFolderData().then((d) => {
        const folder = d.folders[folderId];
        if (!folder) return;

        // Remove from old parent
        if (folder.parentId && d.folders[folder.parentId]) {
          d.folders[folder.parentId].childOrder = d.folders[folder.parentId].childOrder.filter(
            (id) => id !== folderId,
          );
        } else {
          d.rootOrder = d.rootOrder.filter((id) => id !== folderId);
        }

        // Add to new parent
        folder.parentId = newParentId;
        if (newParentId && d.folders[newParentId]) {
          d.folders[newParentId].childOrder.splice(newIndex, 0, folderId);
        } else {
          d.rootOrder.splice(newIndex, 0, folderId);
        }

        import('@/shared/storage').then(({ saveFolderData }) => {
          saveFolderData(d).then(() => refreshUI());
        });
      });
    },
    getData: () => {
      // Sync access is not ideal but needed for depth checks during drag
      // Return empty data as fallback — depth checks use DOM data-depth attribute
      return { version: 1, rootOrder: [], folders: {}, chatFolderMap: {}, collapsedFolders: {} };
    },
  });

  // Initialize context menus
  if (cleanupContextMenu) cleanupContextMenu();
  cleanupContextMenu = initContextMenu(cfContainer, {
    onFolderMenu: (folderId, event) => {
      loadFolderData().then((d) => {
        const folder = d.folders[folderId];
        if (!folder) return;
        const depth = getFolderDepth(d, folderId);
        showFolderContextMenu(event, folderId, depth, folder.color, {
          onRename: () => {
            const folderEl = cfContainer.querySelector(`[data-folder-id="${folderId}"]`);
            if (folderEl) startInlineRename(folderEl as HTMLElement, folderId, folder.name);
          },
          onChangeIcon: () => {
            const iconBtn = cfContainer.querySelector(
              `[data-folder-id="${folderId}"] .cf-icon`,
            );
            if (iconBtn) {
              showIconPicker(iconBtn as HTMLElement, folder.icon, (newIcon) => {
                setFolderIcon(folderId, newIcon).then(() => refreshUI());
              }, () => {});
            }
          },
          onChangeColor: (color) => {
            setFolderColor(folderId, color).then(() => refreshUI());
          },
          onCreateSubfolder: () => {
            createFolder('New Subfolder', folderId).then((sub) => {
              refreshUI().then(() => {
                const subEl = document.querySelector(`[data-folder-id="${sub.id}"]`);
                if (subEl) startInlineRename(subEl as HTMLElement, sub.id, sub.name);
              });
            });
          },
          onDelete: () => {
            deleteFolder(folderId).then(() => refreshUI());
          },
        });
      });
    },
    onChatMenu: (chatId, event) => {
      loadFolderData().then((d) => {
        const currentFolderId = d.chatFolderMap[chatId] || null;
        showChatContextMenu(event, chatId, currentFolderId, d.folders, {
          onMoveToFolder: (folderId) => {
            moveChat(chatId, folderId).then(() => refreshUI());
          },
          onRemoveFromFolder: () => {
            moveChat(chatId, null).then(() => refreshUI());
          },
        });
      });
    },
  });
}

export function updateFolderUI(
  container: HTMLElement,
  data: FolderData,
  chatItems: ChatItem[],
): void {
  const cfContainer = container.querySelector('.cf-container');
  if (!cfContainer) {
    // First render needed
    renderFolderUI(container, data, chatItems);
    return;
  }

  // Orphan cleanup: remove chats from storage that no longer exist in DOM
  const activeChatIds = new Set(chatItems.map((c) => c.id));
  const orphanIds = Object.keys(data.chatFolderMap).filter((id) => !activeChatIds.has(id));
  if (orphanIds.length > 0) {
    for (const id of orphanIds) {
      delete data.chatFolderMap[id];
      // Remove from childOrder of each folder
      for (const folder of Object.values(data.folders)) {
        folder.childOrder = folder.childOrder.filter((cid) => cid !== id);
      }
    }
    import('@/shared/storage').then(({ saveFolderData }) => saveFolderData(data));
  }

  // Update chatElementMap with new items
  for (const item of chatItems) {
    chatElementMap.set(item.id, item.element);
  }

  // Rebuild tree content
  const tree = cfContainer.querySelector('.cf-tree');
  if (tree) {
    tree.innerHTML = '';
    renderFolderTree(tree as HTMLElement, data, chatItems);
  }

  // Update chat visibility
  applyChatVisibility(data, chatItems);
}

function renderFolderTree(
  tree: HTMLElement,
  data: FolderData,
  chatItems: ChatItem[],
): void {
  const chatMap = new Map(chatItems.map((c) => [c.id, c]));

  for (const folderId of data.rootOrder) {
    const folder = data.folders[folderId];
    if (!folder) continue;
    tree.appendChild(buildFolderElement(folder, data, chatMap, 0));
  }
}

function buildFolderElement(
  folder: Folder,
  data: FolderData,
  chatMap: Map<string, ChatItem>,
  depth: number,
): HTMLElement {
  const isCollapsed = !!data.collapsedFolders[folder.id];

  const el = document.createElement('div');
  el.className = `cf-folder${isCollapsed ? ' collapsed' : ''}`;
  el.dataset.folderId = folder.id;
  el.dataset.depth = String(depth);

  // Folder row
  const row = document.createElement('div');
  row.className = 'cf-folder-row';
  row.draggable = true;

  // Chevron
  const chevron = document.createElement('button');
  chevron.className = 'cf-chevron';
  chevron.setAttribute('aria-expanded', String(!isCollapsed));
  chevron.innerHTML = lucideIcon(isCollapsed ? 'chevron-right' : 'chevron-down', 14);
  chevron.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFolderCollapse(folder.id).then(() => refreshUI());
  });
  row.appendChild(chevron);

  // Icon
  const iconBtn = document.createElement('button');
  iconBtn.className = 'cf-icon';
  iconBtn.setAttribute('aria-label', 'Change icon');
  if (folder.icon.type === 'emoji') {
    iconBtn.textContent = folder.icon.value;
  } else {
    iconBtn.innerHTML = lucideIcon(folder.icon.value, 16);
  }
  iconBtn.style.color = folder.color;
  iconBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showIconPicker(iconBtn, folder.icon, (newIcon) => {
      setFolderIcon(folder.id, newIcon).then(() => refreshUI());
    }, () => {});
  });
  row.appendChild(iconBtn);

  // Name
  const name = document.createElement('span');
  name.className = 'cf-name';
  name.textContent = folder.name;
  name.addEventListener('dblclick', () => startInlineRename(el, folder.id, folder.name));
  row.appendChild(name);

  // Count
  const count = document.createElement('span');
  count.className = 'cf-count';
  const chatCount = countChatsInFolder(folder, data);
  if (chatCount > 0) {
    count.textContent = String(chatCount);
  }
  row.appendChild(count);

  // Menu button
  const menuBtn = document.createElement('button');
  menuBtn.className = 'cf-menu-btn';
  menuBtn.innerHTML = lucideIcon('more-horizontal', 14);
  row.appendChild(menuBtn);

  el.appendChild(row);

  // Children area
  const children = document.createElement('div');
  children.className = 'cf-children';

  for (const childId of folder.childOrder) {
    // Check if it's a sub-folder
    const childFolder = data.folders[childId];
    if (childFolder) {
      children.appendChild(buildFolderElement(childFolder, data, chatMap, depth + 1));
      continue;
    }

    // It's a chat
    const chatItem = chatMap.get(childId);
    if (!chatItem) continue;

    children.appendChild(buildChatElement(childId, chatItem.title));
  }

  el.appendChild(children);
  return el;
}

function buildChatElement(chatId: string, title: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'cf-chat';
  el.dataset.chatId = chatId;
  el.draggable = true;

  const link = document.createElement('a');
  link.href = `/chat/${chatId}`;
  link.textContent = title;
  link.addEventListener('click', (e) => {
    e.preventDefault();
    // SPA navigation: click the original hidden element
    const original = chatElementMap.get(chatId);
    if (original && document.contains(original)) {
      original.click();
    } else {
      // Fallback: direct navigation
      window.location.href = `/chat/${chatId}`;
    }
  });

  el.appendChild(link);
  return el;
}

function buildHeader(): HTMLElement {
  const header = document.createElement('div');
  header.className = 'cf-header';

  const title = document.createElement('span');
  title.className = 'cf-title';
  title.textContent = 'Folders';
  header.appendChild(title);

  const addBtn = document.createElement('button');
  addBtn.className = 'cf-add-btn';
  addBtn.title = 'New folder';
  addBtn.innerHTML = lucideIcon('plus', 16);
  addBtn.addEventListener('click', () => {
    createFolder('New Folder').then((folder) => {
      refreshUI().then(() => {
        // Start inline rename on the newly created folder
        const folderEl = document.querySelector(`[data-folder-id="${folder.id}"]`);
        if (folderEl) {
          startInlineRename(folderEl as HTMLElement, folder.id, folder.name);
        }
      });
    });
  });
  header.appendChild(addBtn);

  return header;
}

function buildSearchInput(cfContainer: HTMLElement, data: FolderData): HTMLElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'cf-search';
  input.placeholder = 'Search chats...';

  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  input.addEventListener('input', () => {
    if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      applySearchFilter(cfContainer, input.value.trim(), data);
    }, 150);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      input.value = '';
      applySearchFilter(cfContainer, '', data);
      input.blur();
    }
  });

  // Ctrl+Shift+F keyboard shortcut
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key === 'F') {
      e.preventDefault();
      input.focus();
    }
  });

  return input;
}

function applySearchFilter(cfContainer: HTMLElement, query: string, data: FolderData): void {
  const lowerQuery = query.toLowerCase();
  const chatEls = cfContainer.querySelectorAll('.cf-chat');
  const folderEls = cfContainer.querySelectorAll('.cf-folder');

  if (!lowerQuery) {
    // Clear search: restore visibility and collapsed state
    chatEls.forEach((el) => {
      (el as HTMLElement).style.display = '';
    });
    folderEls.forEach((el) => {
      const folderId = (el as HTMLElement).dataset.folderId;
      if (folderId && data.collapsedFolders[folderId]) {
        el.classList.add('collapsed');
      } else {
        el.classList.remove('collapsed');
      }
    });
    return;
  }

  // Apply search: show matching chats, expand folders with matches
  const foldersWithMatches = new Set<string>();

  chatEls.forEach((el) => {
    const title = el.querySelector('a')?.textContent?.toLowerCase() || '';
    if (title.includes(lowerQuery)) {
      (el as HTMLElement).style.display = '';
      // Track parent folders that should be expanded
      let parent = el.closest('.cf-folder');
      while (parent) {
        const fid = (parent as HTMLElement).dataset.folderId;
        if (fid) foldersWithMatches.add(fid);
        parent = parent.parentElement?.closest('.cf-folder') || null;
      }
    } else {
      (el as HTMLElement).style.display = 'none';
    }
  });

  // Expand folders with matches, collapse others
  folderEls.forEach((el) => {
    const folderId = (el as HTMLElement).dataset.folderId;
    if (folderId && foldersWithMatches.has(folderId)) {
      el.classList.remove('collapsed');
    } else {
      el.classList.add('collapsed');
    }
  });
}

function startInlineRename(
  folderEl: HTMLElement,
  folderId: string,
  currentName: string,
): void {
  const nameSpan = folderEl.querySelector('.cf-name');
  if (!nameSpan) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'cf-name-input';
  input.value = currentName;
  input.maxLength = MAX_FOLDER_NAME_LENGTH;

  const commit = () => {
    const newName = input.value.trim();
    if (newName && newName !== currentName) {
      renameFolder(folderId, newName).then(() => refreshUI());
    } else {
      refreshUI();
    }
  };

  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      input.blur();
    }
    if (e.key === 'Escape') {
      input.value = currentName; // revert
      input.blur();
    }
  });

  nameSpan.replaceWith(input);
  input.focus();
  input.select();
}

function applyChatVisibility(data: FolderData, chatItems: ChatItem[]): void {
  for (const item of chatItems) {
    if (data.chatFolderMap[item.id]) {
      // Chat is in a folder — hide original
      item.element.style.display = 'none';
    } else {
      // Chat is unfiled — show original
      item.element.style.display = '';
    }
  }
}

function countChatsInFolder(folder: Folder, data: FolderData): number {
  let count = 0;
  for (const childId of folder.childOrder) {
    if (data.folders[childId]) {
      // Nested folder — count recursively
      count += countChatsInFolder(data.folders[childId], data);
    } else {
      count++;
    }
  }
  return count;
}

// Theme detection and application
function applyTheme(cfContainer: HTMLElement): void {
  if (detectTheme() === 'dark') {
    cfContainer.classList.add('cf-dark');
  } else {
    cfContainer.classList.remove('cf-dark');
  }
}

function detectTheme(): 'dark' | 'light' {
  if (document.documentElement.classList.contains('dark')) return 'dark';
  if (document.documentElement.getAttribute('data-theme') === 'dark') return 'dark';
  if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

function observeTheme(cfContainer: HTMLElement): void {
  const observer = new MutationObserver(() => {
    applyTheme(cfContainer);
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  });
}

// Refresh the entire UI by reloading data
async function refreshUI(): Promise<void> {
  const cfContainer = document.querySelector('.cf-container');
  if (!cfContainer) return;

  const container = cfContainer.parentElement;
  if (!container) return;

  const data = await loadFolderData();

  // Re-extract chat items from the sidebar
  const sidebar = findSidebarFromContainer(container);
  const chatItems = extractChatItemsLocal(sidebar);

  updateFolderUI(container, data, chatItems);
}

function getFolderDepth(data: FolderData, folderId: string): number {
  let depth = 0;
  let current = data.folders[folderId];
  while (current?.parentId) {
    depth++;
    current = data.folders[current.parentId];
  }
  return depth;
}

function findSidebarFromContainer(container: HTMLElement): HTMLElement {
  // Walk up to find nav or the container itself
  let el: HTMLElement | null = container;
  while (el) {
    if (el.tagName === 'NAV') return el;
    el = el.parentElement;
  }
  return container;
}

function extractChatItemsLocal(sidebar: HTMLElement): ChatItem[] {
  const links = sidebar.querySelectorAll('a[href^="/chat/"]');
  const items: ChatItem[] = [];
  const chatLinkPattern = /\/chat\/([a-f0-9-]+)/;

  for (const link of links) {
    const href = link.getAttribute('href');
    if (!href) continue;
    const match = href.match(chatLinkPattern);
    if (!match) continue;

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
