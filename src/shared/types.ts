export interface FolderIcon {
  type: 'emoji' | 'lucide';
  value: string;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  childOrder: string[];
  color: string;
  icon: FolderIcon;
  createdAt: number;
}

export interface FolderData {
  version: number;
  rootOrder: string[];
  folders: Record<string, Folder>;
  chatFolderMap: Record<string, string>;
  collapsedFolders: Record<string, boolean>;
}
