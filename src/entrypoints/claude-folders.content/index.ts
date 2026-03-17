import { defineContentScript } from 'wxt/utils/define-content-script';
import { initSidebar } from './sidebar';
import './style.css';

export default defineContentScript({
  matches: ['*://claude.ai/*'],
  runAt: 'document_idle',
  main(ctx) {
    initSidebar(ctx);
  },
});
