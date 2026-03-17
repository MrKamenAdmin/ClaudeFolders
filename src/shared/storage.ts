import { storage } from 'wxt/utils/storage';
import type { FolderData, Folder, FolderIcon } from './types';
import { STORAGE_KEY, SCHEMA_VERSION, FOLDER_COLORS, MAX_FOLDER_DEPTH } from './constants';

function getDefaultData(): FolderData {
  return {
    version: SCHEMA_VERSION,
    rootOrder: [],
    folders: {},
    chatFolderMap: {},
    collapsedFolders: {},
  };
}

const folderDataItem = storage.defineItem<FolderData>(STORAGE_KEY, {
  defaultValue: getDefaultData(),
});

export async function loadFolderData(): Promise<FolderData> {
  try {
    const data = await folderDataItem.getValue();
    if (!data || data.version !== SCHEMA_VERSION) {
      return getDefaultData();
    }
    return data;
  } catch {
    return getDefaultData();
  }
}

export async function saveFolderData(data: FolderData): Promise<void> {
  await folderDataItem.setValue(data);
}

export async function createFolder(
  name: string,
  parentId?: string,
  icon?: FolderIcon,
  color?: string,
): Promise<Folder> {
  const data = await loadFolderData();

  if (parentId) {
    const parent = data.folders[parentId];
    if (!parent) throw new Error(`Parent folder ${parentId} not found`);
    const parentDepth = getFolderDepth(data, parentId);
    if (parentDepth >= MAX_FOLDER_DEPTH - 1) {
      throw new Error('Maximum folder nesting depth reached');
    }
  }

  const folder: Folder = {
    id: crypto.randomUUID(),
    name: name.trim(),
    parentId: parentId ?? null,
    childOrder: [],
    color: color ?? FOLDER_COLORS[0],
    icon: icon ?? { type: 'emoji', value: '📁' },
    createdAt: Date.now(),
  };

  data.folders[folder.id] = folder;

  if (parentId) {
    data.folders[parentId].childOrder.push(folder.id);
  } else {
    data.rootOrder.push(folder.id);
  }

  await saveFolderData(data);
  return folder;
}

export async function renameFolder(folderId: string, name: string): Promise<void> {
  const data = await loadFolderData();
  const folder = data.folders[folderId];
  if (!folder) return;

  folder.name = name.trim();
  await saveFolderData(data);
}

export async function deleteFolder(folderId: string): Promise<void> {
  const data = await loadFolderData();
  deleteFolderRecursive(data, folderId);
  await saveFolderData(data);
}

function deleteFolderRecursive(data: FolderData, folderId: string): void {
  const folder = data.folders[folderId];
  if (!folder) return;

  // Recursively delete child folders
  for (const childId of [...folder.childOrder]) {
    if (data.folders[childId]) {
      deleteFolderRecursive(data, childId);
    }
  }

  // Remove chats from this folder (they become unfiled)
  for (const [chatId, mapFolderId] of Object.entries(data.chatFolderMap)) {
    if (mapFolderId === folderId) {
      delete data.chatFolderMap[chatId];
    }
  }

  // Remove from parent's childOrder or rootOrder
  if (folder.parentId && data.folders[folder.parentId]) {
    const parent = data.folders[folder.parentId];
    parent.childOrder = parent.childOrder.filter((id) => id !== folderId);
  } else {
    data.rootOrder = data.rootOrder.filter((id) => id !== folderId);
  }

  // Delete the folder itself
  delete data.folders[folderId];
  delete data.collapsedFolders[folderId];
}

export async function moveChat(chatId: string, folderId: string | null): Promise<void> {
  const data = await loadFolderData();

  // Remove from old folder's childOrder
  const oldFolderId = data.chatFolderMap[chatId];
  if (oldFolderId && data.folders[oldFolderId]) {
    data.folders[oldFolderId].childOrder = data.folders[oldFolderId].childOrder.filter(
      (id) => id !== chatId,
    );
  }

  if (folderId) {
    const folder = data.folders[folderId];
    if (!folder) return;
    data.chatFolderMap[chatId] = folderId;
    if (!folder.childOrder.includes(chatId)) {
      folder.childOrder.push(chatId);
    }
  } else {
    delete data.chatFolderMap[chatId];
  }

  await saveFolderData(data);
}

export async function moveChatToPosition(
  chatId: string,
  folderId: string,
  index: number,
): Promise<void> {
  const data = await loadFolderData();
  const folder = data.folders[folderId];
  if (!folder) return;

  // Remove from old folder
  const oldFolderId = data.chatFolderMap[chatId];
  if (oldFolderId && data.folders[oldFolderId]) {
    data.folders[oldFolderId].childOrder = data.folders[oldFolderId].childOrder.filter(
      (id) => id !== chatId,
    );
  }

  // Add to new folder at position
  data.chatFolderMap[chatId] = folderId;
  folder.childOrder = folder.childOrder.filter((id) => id !== chatId);
  folder.childOrder.splice(index, 0, chatId);

  await saveFolderData(data);
}

export async function toggleFolderCollapse(folderId: string): Promise<void> {
  const data = await loadFolderData();
  data.collapsedFolders[folderId] = !data.collapsedFolders[folderId];
  await saveFolderData(data);
}

export async function setFolderIcon(folderId: string, icon: FolderIcon): Promise<void> {
  const data = await loadFolderData();
  const folder = data.folders[folderId];
  if (!folder) return;

  folder.icon = icon;
  await saveFolderData(data);
}

export async function setFolderColor(folderId: string, color: string): Promise<void> {
  const data = await loadFolderData();
  const folder = data.folders[folderId];
  if (!folder) return;

  folder.color = color;
  await saveFolderData(data);
}

export async function reorderFolders(
  parentId: string | null,
  newOrder: string[],
): Promise<void> {
  const data = await loadFolderData();

  if (parentId) {
    const folder = data.folders[parentId];
    if (!folder) return;
    folder.childOrder = newOrder;
  } else {
    data.rootOrder = newOrder;
  }

  await saveFolderData(data);
}

export async function exportData(): Promise<FolderData> {
  return loadFolderData();
}

export async function importData(data: FolderData): Promise<void> {
  if (data.version !== SCHEMA_VERSION) {
    throw new Error(`Unsupported data version: ${data.version}`);
  }
  await saveFolderData(data);
}

export async function resetData(): Promise<void> {
  await saveFolderData(getDefaultData());
}

export function watchFolderData(callback: (data: FolderData) => void): () => void {
  return folderDataItem.watch((newValue) => {
    if (newValue) {
      callback(newValue);
    }
  });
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
