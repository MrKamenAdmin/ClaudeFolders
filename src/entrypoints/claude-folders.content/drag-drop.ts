import { MAX_FOLDER_DEPTH } from '@/shared/constants';
import type { FolderData } from '@/shared/types';

export interface DragDropCallbacks {
  onChatDroppedInFolder: (chatId: string, folderId: string) => void;
  onChatRemovedFromFolder: (chatId: string) => void;
  onChatReorderedInFolder: (chatId: string, folderId: string, newIndex: number) => void;
  onFolderReordered: (folderId: string, newParentId: string | null, newIndex: number) => void;
  getData: () => FolderData;
}

let ghostEl: HTMLElement | null = null;
let dropIndicator: HTMLElement | null = null;

export function initDragDrop(container: HTMLElement, callbacks: DragDropCallbacks): () => void {
  function handleDragStart(e: DragEvent) {
    const target = e.target as HTMLElement;

    // Find the dragged item
    const chatEl = target.closest('.cf-chat') as HTMLElement | null;
    const folderRow = target.closest('.cf-folder-row') as HTMLElement | null;
    const folderEl = folderRow?.closest('.cf-folder') as HTMLElement | null;

    if (!chatEl && !folderEl) return;

    const dragData = chatEl
      ? { type: 'chat', id: chatEl.dataset.chatId! }
      : { type: 'folder', id: folderEl!.dataset.folderId! };

    e.dataTransfer!.setData('text/plain', JSON.stringify(dragData));
    e.dataTransfer!.effectAllowed = 'move';

    // Add dragging class
    const draggedEl = chatEl || folderEl!;
    draggedEl.classList.add('cf-dragging');

    // Custom drag image
    ghostEl = document.createElement('div');
    ghostEl.className = 'cf-drag-ghost';
    ghostEl.textContent = chatEl
      ? chatEl.querySelector('a')?.textContent || 'Chat'
      : folderEl!.querySelector('.cf-name')?.textContent || 'Folder';
    document.body.appendChild(ghostEl);
    e.dataTransfer!.setDragImage(ghostEl, 10, 10);
  }

  function handleDragOver(e: DragEvent) {
    const target = e.target as HTMLElement;

    // Remove previous indicators
    clearDropIndicators(container);

    // Check if over a folder row (drop into folder)
    const folderRow = target.closest('.cf-folder-row') as HTMLElement | null;
    if (folderRow) {
      const folderEl = folderRow.closest('.cf-folder') as HTMLElement;
      if (!folderEl) return;

      const folderId = folderEl.dataset.folderId;
      if (!folderId) return;

      // Depth check for folder drops
      const rawData = getDragData(e);
      if (rawData?.type === 'folder') {
        const depth = parseInt(folderEl.dataset.depth || '0');
        if (depth >= MAX_FOLDER_DEPTH - 1) return; // Don't allow nesting too deep

        // Prevent dropping folder into itself
        if (rawData.id === folderId) return;
      }

      e.preventDefault();
      e.dataTransfer!.dropEffect = 'move';
      folderEl.classList.add('cf-drop-target');
      return;
    }

    // Check if between items (reorder)
    const chatEl = target.closest('.cf-chat') as HTMLElement | null;
    const siblingFolder = target.closest('.cf-folder') as HTMLElement | null;
    const overEl = chatEl || siblingFolder;

    if (overEl) {
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'move';

      const rect = overEl.getBoundingClientRect();
      const insertBefore = e.clientY < rect.top + rect.height / 2;

      // Show drop indicator
      if (!dropIndicator) {
        dropIndicator = document.createElement('div');
        dropIndicator.className = 'cf-drop-indicator';
      }

      if (insertBefore) {
        overEl.parentElement?.insertBefore(dropIndicator, overEl);
      } else {
        overEl.parentElement?.insertBefore(dropIndicator, overEl.nextSibling);
      }
      return;
    }

    // Over unfiled section
    const unfiledLabel = target.closest('.cf-unfiled-label');
    if (unfiledLabel) {
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'move';
    }
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    clearDropIndicators(container);

    const rawData = getDragData(e);
    if (!rawData) return;

    const target = e.target as HTMLElement;

    // Drop onto a folder
    const folderRow = target.closest('.cf-folder-row') as HTMLElement | null;
    if (folderRow) {
      const folderEl = folderRow.closest('.cf-folder') as HTMLElement;
      const targetFolderId = folderEl?.dataset.folderId;
      if (!targetFolderId) return;

      if (rawData.type === 'chat') {
        callbacks.onChatDroppedInFolder(rawData.id, targetFolderId);
      } else if (rawData.type === 'folder' && rawData.id !== targetFolderId) {
        const depth = parseInt(folderEl.dataset.depth || '0');
        if (depth < MAX_FOLDER_DEPTH - 1) {
          callbacks.onFolderReordered(rawData.id, targetFolderId, 0);
        }
      }
      return;
    }

    // Drop between items (reorder)
    if (dropIndicator?.parentElement) {
      const parent = dropIndicator.parentElement;
      const children = Array.from(parent.children).filter(
        (c) => c !== dropIndicator && !c.classList.contains('cf-dragging'),
      );
      const dropIndex = Array.from(parent.children).indexOf(dropIndicator);

      // Determine the parent folder
      const parentFolderEl = parent.closest('.cf-folder') as HTMLElement | null;
      const parentFolderId = parentFolderEl?.dataset.folderId || null;

      if (rawData.type === 'chat' && parentFolderId) {
        // Count real children before the indicator to get the insertion index
        let index = 0;
        for (const child of parent.children) {
          if (child === dropIndicator) break;
          if (
            child.classList.contains('cf-chat') ||
            child.classList.contains('cf-folder')
          ) {
            index++;
          }
        }
        callbacks.onChatReorderedInFolder(rawData.id, parentFolderId, index);
      } else if (rawData.type === 'folder') {
        let index = 0;
        for (const child of parent.children) {
          if (child === dropIndicator) break;
          if (child.classList.contains('cf-folder')) {
            index++;
          }
        }
        callbacks.onFolderReordered(rawData.id, parentFolderId, index);
      }
      return;
    }

    // Drop onto unfiled
    const unfiledLabel = target.closest('.cf-unfiled-label');
    if (unfiledLabel && rawData.type === 'chat') {
      callbacks.onChatRemovedFromFolder(rawData.id);
    }
  }

  function handleDragEnd() {
    clearDropIndicators(container);

    // Remove dragging class from all elements
    container.querySelectorAll('.cf-dragging').forEach((el) => {
      el.classList.remove('cf-dragging');
    });

    // Remove ghost
    if (ghostEl) {
      ghostEl.remove();
      ghostEl = null;
    }

    // Remove drop indicator
    if (dropIndicator) {
      dropIndicator.remove();
      dropIndicator = null;
    }
  }

  container.addEventListener('dragstart', handleDragStart);
  container.addEventListener('dragover', handleDragOver);
  container.addEventListener('drop', handleDrop);
  container.addEventListener('dragend', handleDragEnd);
  container.addEventListener('dragleave', (e) => {
    const target = e.target as HTMLElement;
    const folderEl = target.closest('.cf-folder');
    if (folderEl) {
      folderEl.classList.remove('cf-drop-target');
    }
  });

  return () => {
    container.removeEventListener('dragstart', handleDragStart);
    container.removeEventListener('dragover', handleDragOver);
    container.removeEventListener('drop', handleDrop);
    container.removeEventListener('dragend', handleDragEnd);
  };
}

function clearDropIndicators(container: HTMLElement) {
  container.querySelectorAll('.cf-drop-target').forEach((el) => {
    el.classList.remove('cf-drop-target');
  });
}

function getDragData(e: DragEvent): { type: string; id: string } | null {
  try {
    const raw = e.dataTransfer?.getData('text/plain');
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
