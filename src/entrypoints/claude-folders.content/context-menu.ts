import type { Folder } from '@/shared/types';
import { FOLDER_COLORS, MAX_FOLDER_DEPTH } from '@/shared/constants';
import { lucideIcon } from '@/shared/icons';

export interface FolderMenuCallbacks {
  onRename: () => void;
  onChangeIcon: () => void;
  onChangeColor: (color: string) => void;
  onCreateSubfolder: () => void;
  onDelete: () => void;
}

export interface ChatMenuCallbacks {
  onMoveToFolder: (folderId: string) => void;
  onRemoveFromFolder: () => void;
}

let activeMenu: HTMLElement | null = null;
let activeSubmenu: HTMLElement | null = null;

function closeAllMenus() {
  if (activeMenu) {
    activeMenu.remove();
    activeMenu = null;
  }
  if (activeSubmenu) {
    activeSubmenu.remove();
    activeSubmenu = null;
  }
}

function positionMenu(menu: HTMLElement, x: number, y: number) {
  document.body.appendChild(menu);

  // Viewport bounds check
  const rect = menu.getBoundingClientRect();
  if (y + rect.height > window.innerHeight) {
    y = window.innerHeight - rect.height - 8;
  }
  if (x + rect.width > window.innerWidth) {
    x = window.innerWidth - rect.width - 8;
  }
  if (y < 0) y = 8;
  if (x < 0) x = 8;

  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}

function createMenuItem(
  label: string,
  icon: string,
  onClick: () => void,
  danger = false,
): HTMLElement {
  const item = document.createElement('button');
  item.className = `cf-context-menu-item${danger ? ' cf-danger' : ''}`;

  const iconEl = document.createElement('span');
  iconEl.className = 'cf-context-menu-icon';
  iconEl.innerHTML = lucideIcon(icon, 16);
  item.appendChild(iconEl);

  const labelEl = document.createElement('span');
  labelEl.textContent = label;
  item.appendChild(labelEl);

  item.addEventListener('click', () => {
    closeAllMenus();
    onClick();
  });

  return item;
}

function createSeparator(): HTMLElement {
  const sep = document.createElement('div');
  sep.className = 'cf-context-menu-separator';
  return sep;
}

export function showFolderContextMenu(
  event: MouseEvent,
  folderId: string,
  folderDepth: number,
  currentColor: string,
  callbacks: FolderMenuCallbacks,
): void {
  event.preventDefault();
  event.stopPropagation();
  closeAllMenus();

  const menu = document.createElement('div');
  menu.className = 'cf-context-menu';

  menu.appendChild(createMenuItem('Rename', 'edit', callbacks.onRename));
  menu.appendChild(createMenuItem('Change icon', 'palette', callbacks.onChangeIcon));

  // Color picker inline
  const colorLabel = document.createElement('div');
  colorLabel.className = 'cf-context-menu-item';
  colorLabel.style.cursor = 'default';
  const colorIcon = document.createElement('span');
  colorIcon.className = 'cf-context-menu-icon';
  colorIcon.innerHTML = lucideIcon('palette', 16);
  colorLabel.appendChild(colorIcon);
  const colorText = document.createElement('span');
  colorText.textContent = 'Color';
  colorLabel.appendChild(colorText);
  menu.appendChild(colorLabel);

  const colorGrid = document.createElement('div');
  colorGrid.className = 'cf-color-grid';
  for (const color of FOLDER_COLORS) {
    const swatch = document.createElement('button');
    swatch.className = `cf-color-swatch${color === currentColor ? ' active' : ''}`;
    swatch.style.backgroundColor = color;
    swatch.addEventListener('click', () => {
      closeAllMenus();
      callbacks.onChangeColor(color);
    });
    colorGrid.appendChild(swatch);
  }
  menu.appendChild(colorGrid);

  if (folderDepth < MAX_FOLDER_DEPTH - 1) {
    menu.appendChild(
      createMenuItem('Create subfolder', 'folder-plus', callbacks.onCreateSubfolder),
    );
  }

  menu.appendChild(createSeparator());
  menu.appendChild(
    createMenuItem(
      'Delete folder',
      'trash',
      () => {
        if (confirm('Delete this folder? Chats inside will become unfiled.')) {
          callbacks.onDelete();
        }
      },
      true,
    ),
  );

  activeMenu = menu;
  positionMenu(menu, event.clientX, event.clientY);

  // Close on click outside
  const closeHandler = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) {
      closeAllMenus();
      document.removeEventListener('click', closeHandler);
    }
  };
  setTimeout(() => document.addEventListener('click', closeHandler), 0);

  // Close on Escape
  const escHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeAllMenus();
      document.removeEventListener('keydown', escHandler);
    }
  };
  document.addEventListener('keydown', escHandler);
}

export function showChatContextMenu(
  event: MouseEvent,
  chatId: string,
  currentFolderId: string | null,
  folders: Record<string, Folder>,
  callbacks: ChatMenuCallbacks,
): void {
  event.preventDefault();
  event.stopPropagation();
  closeAllMenus();

  const menu = document.createElement('div');
  menu.className = 'cf-context-menu';

  // "Move to" with folder list
  const moveItem = document.createElement('button');
  moveItem.className = 'cf-context-menu-item';
  const moveIcon = document.createElement('span');
  moveIcon.className = 'cf-context-menu-icon';
  moveIcon.innerHTML = lucideIcon('folder', 16);
  moveItem.appendChild(moveIcon);
  const moveLabel = document.createElement('span');
  moveLabel.textContent = 'Move to folder';
  moveItem.appendChild(moveLabel);
  const chevron = document.createElement('span');
  chevron.innerHTML = lucideIcon('chevron-right', 12);
  chevron.style.marginLeft = 'auto';
  moveItem.appendChild(chevron);

  moveItem.addEventListener('mouseenter', () => {
    if (activeSubmenu) activeSubmenu.remove();

    const submenu = document.createElement('div');
    submenu.className = 'cf-submenu';

    for (const folder of Object.values(folders)) {
      if (folder.id === currentFolderId) continue; // Skip current folder
      const folderItem = document.createElement('button');
      folderItem.className = 'cf-context-menu-item';

      const fi = document.createElement('span');
      fi.className = 'cf-context-menu-icon';
      if (folder.icon.type === 'emoji') {
        fi.textContent = folder.icon.value;
      } else {
        fi.innerHTML = lucideIcon(folder.icon.value, 16);
      }
      fi.style.color = folder.color;
      folderItem.appendChild(fi);

      const fl = document.createElement('span');
      fl.textContent = folder.name;
      folderItem.appendChild(fl);

      folderItem.addEventListener('click', () => {
        closeAllMenus();
        callbacks.onMoveToFolder(folder.id);
      });

      submenu.appendChild(folderItem);
    }

    if (Object.keys(folders).length === 0) {
      const empty = document.createElement('div');
      empty.className = 'cf-context-menu-item';
      empty.style.color = 'var(--cf-text-secondary)';
      empty.textContent = 'No folders yet';
      submenu.appendChild(empty);
    }

    activeSubmenu = submenu;

    // Position submenu to the right of the menu item
    const itemRect = moveItem.getBoundingClientRect();
    document.body.appendChild(submenu);
    const subRect = submenu.getBoundingClientRect();

    let left = itemRect.right + 4;
    let top = itemRect.top;

    if (left + subRect.width > window.innerWidth) {
      left = itemRect.left - subRect.width - 4;
    }
    if (top + subRect.height > window.innerHeight) {
      top = window.innerHeight - subRect.height - 8;
    }

    submenu.style.left = `${left}px`;
    submenu.style.top = `${top}px`;
  });

  menu.appendChild(moveItem);

  if (currentFolderId) {
    menu.appendChild(
      createMenuItem('Remove from folder', 'x', callbacks.onRemoveFromFolder),
    );
  }

  activeMenu = menu;
  positionMenu(menu, event.clientX, event.clientY);

  // Close handlers
  const closeHandler = (e: MouseEvent) => {
    const target = e.target as Node;
    if (!menu.contains(target) && !(activeSubmenu && activeSubmenu.contains(target))) {
      closeAllMenus();
      document.removeEventListener('click', closeHandler);
    }
  };
  setTimeout(() => document.addEventListener('click', closeHandler), 0);

  const escHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeAllMenus();
      document.removeEventListener('keydown', escHandler);
    }
  };
  document.addEventListener('keydown', escHandler);
}

export function initContextMenu(
  container: HTMLElement,
  callbacks: {
    onFolderMenu: (folderId: string, event: MouseEvent) => void;
    onChatMenu: (chatId: string, event: MouseEvent) => void;
  },
): () => void {
  function handleContextMenu(e: MouseEvent) {
    const target = e.target as HTMLElement;

    // Only intercept on our elements
    const folderRow = target.closest('.cf-folder-row');
    if (folderRow) {
      const folderId = (folderRow.closest('.cf-folder') as HTMLElement)?.dataset.folderId;
      if (folderId) {
        e.preventDefault();
        callbacks.onFolderMenu(folderId, e);
        return;
      }
    }

    const chatEl = target.closest('.cf-chat');
    if (chatEl) {
      const chatId = (chatEl as HTMLElement).dataset.chatId;
      if (chatId) {
        e.preventDefault();
        callbacks.onChatMenu(chatId, e);
        return;
      }
    }

    // Don't prevent default for other elements — native menu works
  }

  container.addEventListener('contextmenu', handleContextMenu);

  return () => {
    container.removeEventListener('contextmenu', handleContextMenu);
    closeAllMenus();
  };
}
