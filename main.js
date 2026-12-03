import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  initializeAuth, browserSessionPersistence, browserPopupRedirectResolver, GoogleAuthProvider,
  signInWithPopup, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { api, publicConfig, setTokenProvider } from './api.js';
import { h, toast } from './ui.js';
import * as pages from './pages.js';

const $ = (id) => document.getElementById(id);
const loginView = $('login-view');
const appView = $('app-view');
const loginError = $('login-error');
let auth;
let ctx = null;
let pendingMessage = '';
let idleTimer;

const ROUTES = [
  { id: 'dashboard', label: 'Dashboard', fn: pages.dashboard, perm: null },
  { id: 'jogadores', label: 'Jogadores', fn: pages.players, perm: 'viewPlayers' },
  { id: 'catalogo', label: 'Catálogo', fn: pages.catalog, perm: null },
  { id: 'historico', label: 'Histórico', fn: pages.history, perm: 'viewHistory' },
  { id: 'admins', label: 'Administradores', fn: pages.admins, perm: 'manageAdmins' }
];

function available() {
  return ROUTES.filter((r) => !r.perm || ctx.me.permissions[r.perm] === true);
}

async function route() {
  if (!ctx) return;
  const list = available();
  const id = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const r = list.find((x) => x.id === id) || list[0];
  $('nav').replaceChildren(...list.map((x) => h('a', { href: '#/' + x.id, 'aria-current': x.id === r.id ? 'page' : null }, x.label)));
  const content = $('content');
  try {
    await r.fn(content, ctx);
  } catch (e) {
    if (e.status === 401 || e.status === 403) return forceLogout(e.message);
    content.replaceChildren(h('div', { class: 'panel' }, e.message));
  }
}

function resetIdle() {
  clearTimeout(idleTimer);
  if (!ctx) return;
  idleTimer = setTimeout(() => forceLogout('Sessão terminada por inatividade.'), 20 * 60 * 1000);
}
['click', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));

async function forceLogout(message) {
  pendingMessage = message || '';
  await signOut(auth);
}

function showLogin() {
  ctx = null;
  clearTimeout(idleTimer);
  appView.hidden = true;
  loginView.hidden = false;
  loginError.textContent = pendingMessage;
  pendingMessage = '';
  $('login-pass').value = '';
}

async function showApp() {
  const me = await api('/me');
  ctx = { me: me.admin, limits: me.limits };
  $('me-name').textContent = ctx.me.displayName || ctx.me.email;
  $('me-role').textContent = ctx.me.role === 'owner' ? 'Proprietário' : 'Administrador';
  loginView.hidden = true;
  appView.hidden = false;
  resetIdle();
  await route();
}

async function boot() {
  let cfg;
  try {
    cfg = await publicConfig();
  } catch (e) {
    loginView.hidden = false;
    loginError.textContent = e.message;
    $('login-btn').disabled = true;
    return;
  }
  const app = initializeApp(cfg);
  auth = initializeAuth(app, { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  setTokenProvider(async () => (auth.currentUser ? auth.currentUser.getIdToken() : null));

  onAuthStateChanged(auth, async (user) => {
    if (!user) return showLogin();
    try {
      await showApp();
    } catch (e) {
      const who = user.email ? ` (${user.email})` : '';
      pendingMessage = e.status === 403 || e.status === 401 ? `${e.message}${who}` : e.message;
      await signOut(auth);
    }
  });
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.textContent = '';
  const btn = $('login-btn');
  btn.disabled = true;
  try {
    await signInWithEmailAndPassword(auth, $('login-email').value.trim(), $('login-pass').value);
  } catch (err) {
    // Mensagem genérica: não revela se o email existe.
    loginError.textContent = err.code === 'auth/too-many-requests'
      ? 'Demasiadas tentativas. Aguarda uns minutos.'
      : 'Email ou palavra-passe incorretos.';
  } finally {
    btn.disabled = false;
  }
});

const GOOGLE_ERRORS = {
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Permite pop-ups para este site e tenta outra vez.',
  'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase (Authentication > Settings > Domínios autorizados).',
  'auth/operation-not-allowed': 'O login com Google não está ativado no Firebase (Authentication > Sign-in method).',
  'auth/account-exists-with-different-credential': 'Já existe uma conta com este email e outro método de login.',
  'auth/network-request-failed': 'Falha de rede. Verifica a ligação e tenta outra vez.',
  'auth/too-many-requests': 'Demasiadas tentativas. Aguarda uns minutos.'
};
$('google-btn').addEventListener('click', async () => {
  loginError.textContent = '';
  const btn = $('google-btn');
  btn.disabled = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider); // o resto (verificar se é admin) acontece em onAuthStateChanged
  } catch (err) {
    if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
    loginError.textContent = GOOGLE_ERRORS[err.code] || 'Não foi possível entrar com Google.';
  } finally {
    btn.disabled = false;
  }
});

$('logout').addEventListener('click', () => { pendingMessage = ''; signOut(auth); });
window.addEventListener('hashchange', route);
boot().catch((e) => toast(e.message, 'err'));
