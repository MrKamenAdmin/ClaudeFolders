import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  manifest: {
    name: 'Claude Folders',
    description: 'Organize your Claude.ai conversations into folders',
    version: '1.0.0',
    permissions: ['storage'],
  },
});
