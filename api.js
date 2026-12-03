// Cliente da API. O token do Firebase é pedido a cada chamada (renova-se sozinho).
const base = (document.querySelector('meta[name="api-base"]')?.content || '').replace(/\/$/, '');
let tokenProvider = async () => null;

export const setTokenProvider = (fn) => { tokenProvider = fn; };

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = await tokenProvider();
    if (!token) { const e = new Error('Sessão em falta.'); e.status = 401; throw e; }
    headers.Authorization = 'Bearer ' + token;
  }
  let res;
  try {
    res = await fetch(base + '/api' + path, {
      method, headers, cache: 'no-store', body: body ? JSON.stringify(body) : undefined
    });
  } catch (_) {
    const e = new Error('Sem ligação ao servidor. Verifica a internet e tenta outra vez.');
    e.status = 0;
    throw e;
  }
  let data = null;
  try { data = await res.json(); } catch (_) { /* resposta sem JSON */ }
  if (!res.ok) {
    const e = new Error((data && data.error) || 'Erro do servidor (' + res.status + ').');
    e.status = res.status;
    e.code = data && data.code;
    throw e;
  }
  return data;
}

export const api = (path, opts) => request(path, opts);
export const publicConfig = () => request('/public-config', { auth: false });
