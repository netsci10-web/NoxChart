import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { activityLog } from './utils/activityLogger';

activityLog.installGlobalHooks();

// Tier 1 Google Maps Platform quota & auth failure listener
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  activityLog.error('system', 'maps.auth_failure', 'Google Maps 인증/할당량 오류(gm_authFailure)');
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

createRoot(document.getElementById('root')!).render(<App />);
