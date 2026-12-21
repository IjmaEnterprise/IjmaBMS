import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import './index.css';
import App from './App';

const toEnglishDigits = (str: string) =>
  str.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

const insertIntoNumberInput = (el: HTMLInputElement, text: string) => {
  if (!document.execCommand('insertText', false, text)) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, el.value + text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
};

document.addEventListener(
  'beforeinput',
  (e) => {
    const target = e.target;
    if (
      target instanceof HTMLInputElement &&
      target.type === 'number' &&
      e.data &&
      /[০-৯]/.test(e.data)
    ) {
      e.preventDefault();
      insertIntoNumberInput(target, toEnglishDigits(e.data));
    }
  },
  true
);

document.addEventListener(
  'paste',
  (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.type === 'number') {
      const text = e.clipboardData?.getData('text');
      if (text && /[০-৯]/.test(text)) {
        e.preventDefault();
        insertIntoNumberInput(target, toEnglishDigits(text));
      }
    }
  },
  true
);

document.addEventListener(
  'wheel',
  (e) => {
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'number') {
      document.activeElement.blur();
    }
  },
  { passive: true }
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
