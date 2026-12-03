// Helpers de interface. Nunca usa innerHTML com dados: tudo vai por textContent (anti-XSS).
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const svg = (tag, attrs, ...children) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
  for (const c of children) if (c) el.append(c);
  return el;
};

export const fmtNum = (n) => (typeof n === 'number' ? n.toLocaleString('pt-PT') : '—');
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export function toast(message, type = 'info') {
  const box = document.getElementById('toasts');
  const el = h('div', { class: 'toast ' + type, role: type === 'err' ? 'alert' : 'status' }, message);
  box.append(el);
  setTimeout(() => el.remove(), type === 'err' ? 7000 : 4000);
}

export function confirmDialog({ title, lines = [], confirmText = 'Confirmar', danger = false }) {
  const dlg = document.getElementById('confirm');
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-lines').replaceChildren(h('ul', null, lines.map((l) => h('li', null, l))));
  const ok = document.getElementById('confirm-ok');
  ok.textContent = confirmText;
  ok.className = 'btn ' + (danger ? 'danger' : 'primary');
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.returnValue = 'cancel';
    dlg.showModal();
  });
}

export const pageHead = (title, subtitle) =>
  h('div', { class: 'page-head' }, h('h1', null, title), subtitle ? h('p', null, subtitle) : null);

export const RARITY_LABEL = { common: 'Comum', rare: 'Rara', epic: 'Épica', legendary: 'Lendária', mythic: 'Mítica' };
