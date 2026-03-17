import type { FolderIcon } from '@/shared/types';
import { EMOJI_CATALOG, LUCIDE_CATALOG, lucideIcon } from '@/shared/icons';

let activePicker: HTMLElement | null = null;

export function showIconPicker(
  anchor: HTMLElement,
  currentIcon: FolderIcon,
  onSelect: (icon: FolderIcon) => void,
  onCancel: () => void,
): void {
  closePicker();

  const picker = document.createElement('div');
  picker.className = 'cf-icon-picker';

  let activeTab: 'emoji' | 'lucide' = currentIcon.type;

  // Tabs
  const tabs = document.createElement('div');
  tabs.className = 'cf-icon-picker-tabs';

  const emojiTab = document.createElement('button');
  emojiTab.className = `cf-icon-picker-tab${activeTab === 'emoji' ? ' active' : ''}`;
  emojiTab.textContent = 'Emoji';
  tabs.appendChild(emojiTab);

  const lucideTab = document.createElement('button');
  lucideTab.className = `cf-icon-picker-tab${activeTab === 'lucide' ? ' active' : ''}`;
  lucideTab.textContent = 'Icons';
  tabs.appendChild(lucideTab);

  picker.appendChild(tabs);

  // Search
  const search = document.createElement('input');
  search.className = 'cf-picker-search';
  search.placeholder = 'Search...';
  search.type = 'text';
  picker.appendChild(search);

  // Content area
  const content = document.createElement('div');
  picker.appendChild(content);

  function renderContent(filter = '') {
    content.innerHTML = '';
    const lowerFilter = filter.toLowerCase();

    if (activeTab === 'emoji') {
      for (const [category, emojis] of Object.entries(EMOJI_CATALOG)) {
        const filtered = emojis.filter(
          (e) => !lowerFilter || category.toLowerCase().includes(lowerFilter) || e.includes(lowerFilter),
        );
        if (filtered.length === 0) continue;

        const catLabel = document.createElement('div');
        catLabel.className = 'cf-icon-picker-category';
        catLabel.textContent = category;
        content.appendChild(catLabel);

        const grid = document.createElement('div');
        grid.className = 'cf-icon-picker-grid';
        for (const emoji of filtered) {
          const btn = document.createElement('button');
          btn.className = 'cf-icon-picker-item';
          btn.textContent = emoji;
          btn.addEventListener('click', () => {
            closePicker();
            onSelect({ type: 'emoji', value: emoji });
          });
          grid.appendChild(btn);
        }
        content.appendChild(grid);
      }
    } else {
      for (const [category, icons] of Object.entries(LUCIDE_CATALOG)) {
        const filtered = icons.filter(
          (name) =>
            !lowerFilter ||
            category.toLowerCase().includes(lowerFilter) ||
            name.toLowerCase().includes(lowerFilter),
        );
        if (filtered.length === 0) continue;

        const catLabel = document.createElement('div');
        catLabel.className = 'cf-icon-picker-category';
        catLabel.textContent = category;
        content.appendChild(catLabel);

        const grid = document.createElement('div');
        grid.className = 'cf-icon-picker-grid';
        for (const name of filtered) {
          const btn = document.createElement('button');
          btn.className = 'cf-icon-picker-item';
          btn.innerHTML = lucideIcon(name, 16);
          btn.title = name;
          btn.addEventListener('click', () => {
            closePicker();
            onSelect({ type: 'lucide', value: name });
          });
          grid.appendChild(btn);
        }
        content.appendChild(grid);
      }
    }
  }

  // Tab switching
  emojiTab.addEventListener('click', () => {
    activeTab = 'emoji';
    emojiTab.classList.add('active');
    lucideTab.classList.remove('active');
    renderContent(search.value);
  });

  lucideTab.addEventListener('click', () => {
    activeTab = 'lucide';
    lucideTab.classList.add('active');
    emojiTab.classList.remove('active');
    renderContent(search.value);
  });

  // Search filtering
  search.addEventListener('input', () => {
    renderContent(search.value);
  });

  // Initial render
  renderContent();

  // Position relative to anchor with viewport bounds
  document.body.appendChild(picker);
  activePicker = picker;

  const anchorRect = anchor.getBoundingClientRect();
  let top = anchorRect.bottom + 4;
  let left = anchorRect.left;

  const pickerRect = picker.getBoundingClientRect();
  if (top + pickerRect.height > window.innerHeight) {
    top = anchorRect.top - pickerRect.height - 4;
  }
  if (left + pickerRect.width > window.innerWidth) {
    left = window.innerWidth - pickerRect.width - 8;
  }
  if (top < 0) top = 8;
  if (left < 0) left = 8;

  picker.style.left = `${left}px`;
  picker.style.top = `${top}px`;

  // Focus search
  search.focus();

  // Close on click outside
  const closeHandler = (e: MouseEvent) => {
    if (!picker.contains(e.target as Node)) {
      closePicker();
      onCancel();
      document.removeEventListener('mousedown', closeHandler);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', closeHandler), 0);

  // Close on Escape
  const escHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closePicker();
      onCancel();
      document.removeEventListener('keydown', escHandler);
    }
  };
  document.addEventListener('keydown', escHandler);
}

function closePicker() {
  if (activePicker) {
    activePicker.remove();
    activePicker = null;
  }
}
