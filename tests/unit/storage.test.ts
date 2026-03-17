import { describe, it, expect, beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  loadFolderData,
  saveFolderData,
  createFolder,
  renameFolder,
  deleteFolder,
  moveChat,
  moveChatToPosition,
  toggleFolderCollapse,
  setFolderIcon,
  setFolderColor,
  reorderFolders,
  exportData,
  importData,
  resetData,
} from '@/shared/storage';
import type { FolderData } from '@/shared/types';

describe('storage', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await resetData();
  });

  describe('loadFolderData', () => {
    it('returns default data when storage is empty', async () => {
      const data = await loadFolderData();
      expect(data.version).toBe(1);
      expect(data.rootOrder).toEqual([]);
      expect(data.folders).toEqual({});
      expect(data.chatFolderMap).toEqual({});
      expect(data.collapsedFolders).toEqual({});
    });
  });

  describe('createFolder', () => {
    it('creates a root folder with defaults', async () => {
      const folder = await createFolder('Work');

      expect(folder.name).toBe('Work');
      expect(folder.parentId).toBeNull();
      expect(folder.childOrder).toEqual([]);
      expect(folder.icon).toEqual({ type: 'emoji', value: '📁' });
      expect(folder.color).toBe('#6366f1');
      expect(folder.id).toBeTruthy();

      const data = await loadFolderData();
      expect(data.rootOrder).toContain(folder.id);
      expect(data.folders[folder.id]).toEqual(folder);
    });

    it('creates a folder with custom icon and color', async () => {
      const folder = await createFolder(
        'Dev',
        undefined,
        { type: 'lucide', value: 'code' },
        '#ef4444',
      );

      expect(folder.icon).toEqual({ type: 'lucide', value: 'code' });
      expect(folder.color).toBe('#ef4444');
    });

    it('creates a nested folder', async () => {
      const parent = await createFolder('Parent');
      const child = await createFolder('Child', parent.id);

      expect(child.parentId).toBe(parent.id);

      const data = await loadFolderData();
      expect(data.folders[parent.id].childOrder).toContain(child.id);
      expect(data.rootOrder).not.toContain(child.id);
    });

    it('throws when parent does not exist', async () => {
      await expect(createFolder('Orphan', 'nonexistent')).rejects.toThrow(
        'Parent folder nonexistent not found',
      );
    });

    it('throws when max depth exceeded', async () => {
      const root = await createFolder('Root');
      const child = await createFolder('Child', root.id);
      await expect(createFolder('Grandchild', child.id)).rejects.toThrow(
        'Maximum folder nesting depth reached',
      );
    });

    it('trims folder name', async () => {
      const folder = await createFolder('  Spaces  ');
      expect(folder.name).toBe('Spaces');
    });
  });

  describe('renameFolder', () => {
    it('renames an existing folder', async () => {
      const folder = await createFolder('Old Name');
      await renameFolder(folder.id, 'New Name');

      const data = await loadFolderData();
      expect(data.folders[folder.id].name).toBe('New Name');
    });

    it('does nothing for nonexistent folder', async () => {
      await renameFolder('nonexistent', 'Name');
      // Should not throw
    });
  });

  describe('deleteFolder', () => {
    it('deletes a root folder', async () => {
      const folder = await createFolder('ToDelete');
      await deleteFolder(folder.id);

      const data = await loadFolderData();
      expect(data.folders[folder.id]).toBeUndefined();
      expect(data.rootOrder).not.toContain(folder.id);
    });

    it('cascades: unfiled chats when folder deleted', async () => {
      const folder = await createFolder('Work');
      await moveChat('chat-1', folder.id);
      await moveChat('chat-2', folder.id);

      await deleteFolder(folder.id);

      const data = await loadFolderData();
      expect(data.chatFolderMap['chat-1']).toBeUndefined();
      expect(data.chatFolderMap['chat-2']).toBeUndefined();
    });

    it('cascades: deletes nested folders recursively', async () => {
      const parent = await createFolder('Parent');
      const child = await createFolder('Child', parent.id);
      await moveChat('chat-in-child', child.id);

      await deleteFolder(parent.id);

      const data = await loadFolderData();
      expect(data.folders[parent.id]).toBeUndefined();
      expect(data.folders[child.id]).toBeUndefined();
      expect(data.chatFolderMap['chat-in-child']).toBeUndefined();
    });

    it('removes collapsed state', async () => {
      const folder = await createFolder('Folder');
      await toggleFolderCollapse(folder.id);
      await deleteFolder(folder.id);

      const data = await loadFolderData();
      expect(data.collapsedFolders[folder.id]).toBeUndefined();
    });

    it('removes child folder from parent childOrder', async () => {
      const parent = await createFolder('Parent');
      const child = await createFolder('Child', parent.id);

      await deleteFolder(child.id);

      const data = await loadFolderData();
      expect(data.folders[parent.id].childOrder).not.toContain(child.id);
    });
  });

  describe('moveChat', () => {
    it('moves a chat into a folder', async () => {
      const folder = await createFolder('Work');
      await moveChat('chat-1', folder.id);

      const data = await loadFolderData();
      expect(data.chatFolderMap['chat-1']).toBe(folder.id);
      expect(data.folders[folder.id].childOrder).toContain('chat-1');
    });

    it('moves a chat between folders', async () => {
      const folder1 = await createFolder('Work');
      const folder2 = await createFolder('Personal');
      await moveChat('chat-1', folder1.id);
      await moveChat('chat-1', folder2.id);

      const data = await loadFolderData();
      expect(data.chatFolderMap['chat-1']).toBe(folder2.id);
      expect(data.folders[folder1.id].childOrder).not.toContain('chat-1');
      expect(data.folders[folder2.id].childOrder).toContain('chat-1');
    });

    it('removes chat from folder (unfiled)', async () => {
      const folder = await createFolder('Work');
      await moveChat('chat-1', folder.id);
      await moveChat('chat-1', null);

      const data = await loadFolderData();
      expect(data.chatFolderMap['chat-1']).toBeUndefined();
      expect(data.folders[folder.id].childOrder).not.toContain('chat-1');
    });
  });

  describe('moveChatToPosition', () => {
    it('moves chat to specific position', async () => {
      const folder = await createFolder('Work');
      await moveChat('chat-1', folder.id);
      await moveChat('chat-2', folder.id);
      await moveChat('chat-3', folder.id);

      await moveChatToPosition('chat-3', folder.id, 0);

      const data = await loadFolderData();
      expect(data.folders[folder.id].childOrder).toEqual(['chat-3', 'chat-1', 'chat-2']);
    });

    it('moves chat from one folder to position in another', async () => {
      const folder1 = await createFolder('Folder1');
      const folder2 = await createFolder('Folder2');
      await moveChat('chat-1', folder1.id);
      await moveChat('chat-2', folder2.id);

      await moveChatToPosition('chat-1', folder2.id, 0);

      const data = await loadFolderData();
      expect(data.folders[folder1.id].childOrder).not.toContain('chat-1');
      expect(data.folders[folder2.id].childOrder).toEqual(['chat-1', 'chat-2']);
      expect(data.chatFolderMap['chat-1']).toBe(folder2.id);
    });
  });

  describe('toggleFolderCollapse', () => {
    it('toggles collapsed state', async () => {
      const folder = await createFolder('Work');

      await toggleFolderCollapse(folder.id);
      let data = await loadFolderData();
      expect(data.collapsedFolders[folder.id]).toBe(true);

      await toggleFolderCollapse(folder.id);
      data = await loadFolderData();
      expect(data.collapsedFolders[folder.id]).toBe(false);
    });
  });

  describe('setFolderIcon', () => {
    it('updates folder icon', async () => {
      const folder = await createFolder('Work');
      await setFolderIcon(folder.id, { type: 'lucide', value: 'briefcase' });

      const data = await loadFolderData();
      expect(data.folders[folder.id].icon).toEqual({ type: 'lucide', value: 'briefcase' });
    });
  });

  describe('setFolderColor', () => {
    it('updates folder color', async () => {
      const folder = await createFolder('Work');
      await setFolderColor(folder.id, '#ef4444');

      const data = await loadFolderData();
      expect(data.folders[folder.id].color).toBe('#ef4444');
    });
  });

  describe('reorderFolders', () => {
    it('reorders root folders', async () => {
      const a = await createFolder('A');
      const b = await createFolder('B');
      const c = await createFolder('C');

      await reorderFolders(null, [c.id, a.id, b.id]);

      const data = await loadFolderData();
      expect(data.rootOrder).toEqual([c.id, a.id, b.id]);
    });

    it('reorders children within a folder', async () => {
      const parent = await createFolder('Parent');
      await moveChat('chat-1', parent.id);
      await moveChat('chat-2', parent.id);
      await moveChat('chat-3', parent.id);

      await reorderFolders(parent.id, ['chat-3', 'chat-1', 'chat-2']);

      const data = await loadFolderData();
      expect(data.folders[parent.id].childOrder).toEqual(['chat-3', 'chat-1', 'chat-2']);
    });
  });

  describe('export/import/reset', () => {
    beforeEach(async () => {
      fakeBrowser.reset();
      await resetData();
    });

    it('exports current data', async () => {
      await createFolder('Work');
      const exported = await exportData();
      expect(Object.keys(exported.folders)).toHaveLength(1);
    });

    it('imports data', async () => {
      const folder = await createFolder('Original');
      const exported = await exportData();

      await resetData();
      let data = await loadFolderData();
      expect(Object.keys(data.folders)).toHaveLength(0);

      await importData(exported);
      data = await loadFolderData();
      expect(data.folders[folder.id]).toBeDefined();
    });

    it('rejects import with wrong version', async () => {
      const badData: FolderData = {
        version: 999,
        rootOrder: [],
        folders: {},
        chatFolderMap: {},
        collapsedFolders: {},
      };
      await expect(importData(badData)).rejects.toThrow('Unsupported data version');
    });

    it('resets to default', async () => {
      await createFolder('Work');
      await resetData();

      const data = await loadFolderData();
      expect(data.rootOrder).toEqual([]);
      expect(data.folders).toEqual({});
    });
  });
});
