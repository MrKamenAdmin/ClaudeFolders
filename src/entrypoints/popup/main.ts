import { loadFolderData, importData, resetData } from '@/shared/storage';
import type { FolderData } from '@/shared/types';
import './style.css';

const folderCountEl = document.getElementById('cf-folder-count')!;
const chatCountEl = document.getElementById('cf-chat-count')!;
const exportBtn = document.getElementById('cf-export-btn')!;
const importBtn = document.getElementById('cf-import-btn')!;
const resetBtn = document.getElementById('cf-reset-btn')!;
const importFileInput = document.getElementById('cf-import-file') as HTMLInputElement;
const statusEl = document.getElementById('cf-status')!;

async function loadStats() {
  const data = await loadFolderData();
  const folderCount = Object.keys(data.folders).length;
  const chatCount = Object.keys(data.chatFolderMap).length;
  folderCountEl.textContent = `${folderCount} folder${folderCount !== 1 ? 's' : ''}`;
  chatCountEl.textContent = `${chatCount} organized chat${chatCount !== 1 ? 's' : ''}`;
}

function showStatus(message: string, isError = false) {
  statusEl.textContent = message;
  statusEl.className = `cf-popup-status${isError ? ' cf-popup-status-error' : ' cf-popup-status-success'}`;
  setTimeout(() => {
    statusEl.textContent = '';
    statusEl.className = 'cf-popup-status';
  }, 3000);
}

// Export
exportBtn.addEventListener('click', async () => {
  try {
    const data = await loadFolderData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `claude-folders-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();

    URL.revokeObjectURL(url);
    showStatus('Data exported successfully');
  } catch {
    showStatus('Export failed', true);
  }
});

// Import
importBtn.addEventListener('click', () => {
  importFileInput.click();
});

importFileInput.addEventListener('change', async () => {
  const file = importFileInput.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data: FolderData = JSON.parse(text);
    await importData(data);
    await loadStats();
    showStatus('Data imported successfully');
  } catch (e) {
    showStatus(`Import failed: ${e instanceof Error ? e.message : 'Invalid file'}`, true);
  }

  // Reset file input so same file can be re-imported
  importFileInput.value = '';
});

// Reset
resetBtn.addEventListener('click', async () => {
  if (confirm('This will delete all folders and organization. Are you sure?')) {
    await resetData();
    await loadStats();
    showStatus('All data has been reset');
  }
});

// Initial load
loadStats();
