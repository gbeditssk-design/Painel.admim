import { api } from './api.js';
import { h, svg, fmtNum, fmtDate, toast, confirmDialog, pageHead, RARITY_LABEL } from './ui.js';

const can = (ctx, p) => ctx.me.permissions[p] === true;
const loading = () => h('div', { class: 'loading' }, 'A carregar…');

/* ============================ DASHBOARD ============================ */
function chart(series) {
  const W = 620, H = 220, padL = 40, padB = 28, padT = 12;
  const max = Math.max(1, ...series.map((s) => s.diamonds));
  const bw = (W - padL) / series.length;
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Diamantes enviados nos últimos 7 dias' });
  const defs = svg('defs', {});
  const grad = svg('linearGradient', { id: 'barGrad', x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svg('stop', { offset: '0%', 'stop-color': '#38d4ff' }), svg('stop', { offset: '100%', 'stop-color': '#8b3dff' }));
  defs.append(grad);
  el.append(defs, svg('line', { class: 'axis', x1: padL, y1: H - padB, x2: W, y2: H - padB }));
  const top = svg('text', { x: 0, y: padT + 8 }); top.textContent = fmtNum(max);
  el.append(top);
  series.forEach((s, i) => {
    const bh = Math.round(((H - padB - padT) * s.diamonds) / max);
    const x = padL + i * bw + bw * 0.2;
    const bar = svg('rect', { class: 'bar', x, y: H - padB - bh, width: bw * 0.6, height: Math.max(bh, 2) });
    const t = svg('title', {}); t.textContent = `${s.day}: ${fmtNum(s.diamonds)} 💎, ${s.skins} skins`;
    bar.append(t);
    const lab = svg('text', { x: x + bw * 0.3, y: H - 8, 'text-anchor': 'middle' });
    lab.textContent = s.day.slice(8, 10) + '/' + s.day.slice(5, 7);
    el.append(bar, lab);
  });
  return el;
}

function opRow(t) {
  return h('tr', null,
    h('td', null, fmtDate(t.createdAt)),
    h('td', null, h('span', { class: 'tag ' + (t.type === 'skin' ? 'skin' : '') }, t.type === 'skin' ? 'Skin' : 'Diamantes')),
    h('td', null, t.playerName ? `${t.playerName} (${t.playerId})` : t.playerId),
    h('td', { class: 'num' }, t.type === 'skin' ? (t.skinName || t.skinId) : '+' + fmtNum(t.amount) + ' 💎'),
    h('td', null, t.adminEmail));
}

export async function dashboard(root, ctx) {
  root.replaceChildren(pageHead('Dashboard', 'Resumo da atividade do BLOXFIRE'), loading());
  const s = await api('/stats');
  const stat = (label, value, hot) => h('div', { class: 'panel stat' + (hot ? ' hot' : '') }, h('span', null, label), h('strong', null, value));
  root.replaceChildren(
    pageHead('Dashboard', 'Resumo da atividade do BLOXFIRE'),
    h('div', { class: 'grid stats' },
      stat('Jogadores registados', fmtNum(s.players)),
      stat('Diamantes enviados', fmtNum(s.totals.diamonds), true),
      stat('Skins enviadas', fmtNum(s.totals.skins)),
      stat('Operações totais', fmtNum(s.totals.operations)),
      stat('Operações (24 h)', s.last24h === null ? '—' : fmtNum(s.last24h)),
      stat('Administradores ativos', fmtNum(s.activeAdmins))),
    can(ctx, 'viewHistory') ? h('div', { class: 'grid two' },
      h('section', { class: 'panel' }, h('h3', null, 'Diamantes enviados por dia (UTC)'), chart(s.series)),
      h('section', { class: 'panel' }, h('h3', null, 'Últimas operações'),
        s.recent.length
          ? h('div', { class: 'table-wrap' }, h('table', null,
            h('thead', null, h('tr', null, ['Data', 'Tipo', 'Jogador', 'Valor', 'Admin'].map((t) => h('th', null, t)))),
            h('tbody', null, s.recent.map(opRow))))
          : h('div', { class: 'empty' }, 'Ainda não há envios registados.'))) : null);
}

/* ============================ JOGADORES ============================ */
export async function players(root, ctx) {
  let catalog = [];
  try { catalog = (await api('/skins')).skins; } catch (_) { /* sem permissão ou vazio */ }
  const skinMap = new Map(catalog.map((s) => [s.id, s]));
  const result = h('div', { class: 'grid' });
  const input = h('input', {
    type: 'text', placeholder: 'ID único do jogador', maxlength: 40, required: true,
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'ID do jogador'
  });

  async function load(id) {
    result.replaceChildren(loading());
    try {
      const { player } = await api('/players/' + encodeURIComponent(id));
      renderPlayer(player);
    } catch (e) {
      result.replaceChildren(h('div', { class: 'panel' }, e.message));
    }
  }

  function diamondForm(p) {
    let state = { sig: '', rid: '' };
    const amount = h('input', { type: 'number', min: 1, max: ctx.limits.maxDiamondsPerOperation, step: 1, inputmode: 'numeric', required: true, placeholder: 'Quantidade' });
    const reason = h('input', { type: 'text', maxlength: 200, placeholder: 'Motivo (opcional)' });
    const btn = h('button', { class: 'btn gold', type: 'submit' }, 'Enviar diamantes');
    const quick = h('div', { class: 'quick' }, [100, 500, 1000, 5000].map((n) =>
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => { amount.value = n; } }, '+' + fmtNum(n))));
    return h('form', {
      class: 'panel form-grid',
      onsubmit: async (e) => {
        e.preventDefault();
        const value = Number(amount.value);
        if (!Number.isSafeInteger(value) || value < 1) { toast('Indica uma quantidade inteira válida.', 'err'); return; }
        const note = reason.value.trim();
        const sig = value + '|' + note;
        // Mesma operação repetida (ex.: falha de rede) reutiliza o mesmo requestId => o servidor não duplica.
        if (sig !== state.sig) state = { sig, rid: crypto.randomUUID() };
        const ok = await confirmDialog({
          title: 'Confirmar envio de diamantes',
          lines: [`Jogador: ${p.name || '(sem nome)'} (${p.id})`, `Quantidade: ${fmtNum(value)} 💎`, note ? `Motivo: ${note}` : 'Sem motivo indicado'],
          confirmText: 'Enviar'
        });
        if (!ok) return;
        btn.disabled = true;
        try {
          const r = await api(`/players/${encodeURIComponent(p.id)}/diamonds`, { method: 'POST', body: { amount: value, reason: note, requestId: state.rid } });
          toast(r.duplicate ? 'Esta operação já tinha sido processada. Nada foi duplicado.' : `Enviado: ${fmtNum(value)} 💎`, 'ok');
          state = { sig: '', rid: '' };
          await load(p.id);
        } catch (err) { toast(err.message, 'err'); } finally { btn.disabled = false; }
      }
    }, h('h3', null, 'Enviar diamantes'), h('label', null, 'Quantidade', amount), quick, h('label', null, 'Motivo', reason), btn);
  }

  function skinForm(p) {
    let state = { sig: '', rid: '' };
    const available = catalog.filter((s) => s.active && !p.skins.includes(s.id));
    if (!available.length) {
      return h('section', { class: 'panel' }, h('h3', null, 'Enviar skin'),
        h('div', { class: 'empty' }, catalog.length ? 'Este jogador já tem todas as skins ativas do catálogo.' : 'O catálogo está vazio.'));
    }
    const select = h('select', { required: true }, available.map((s) => h('option', { value: s.id }, `${s.name} (${RARITY_LABEL[s.rarity]})`)));
    const reason = h('input', { type: 'text', maxlength: 200, placeholder: 'Motivo (opcional)' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Enviar skin');
    return h('form', {
      class: 'panel form-grid',
      onsubmit: async (e) => {
        e.preventDefault();
        const skin = skinMap.get(select.value);
        const note = reason.value.trim();
        const sig = select.value + '|' + note;
        if (sig !== state.sig) state = { sig, rid: crypto.randomUUID() };
        const ok = await confirmDialog({
          title: 'Confirmar envio de skin',
          lines: [`Jogador: ${p.name || '(sem nome)'} (${p.id})`, `Skin: ${skin.name} (${RARITY_LABEL[skin.rarity]})`, 'Fica guardada permanentemente no inventário.'],
          confirmText: 'Enviar'
        });
        if (!ok) return;
        btn.disabled = true;
        try {
          const r = await api(`/players/${encodeURIComponent(p.id)}/skins`, { method: 'POST', body: { skinId: skin.id, reason: note, requestId: state.rid } });
          toast(r.duplicate ? 'Esta operação já tinha sido processada. Nada foi duplicado.' : `Skin enviada: ${skin.name}`, 'ok');
          state = { sig: '', rid: '' };
          await load(p.id);
        } catch (err) { toast(err.message, 'err'); } finally { btn.disabled = false; }
      }
    }, h('h3', null, 'Enviar skin'), h('label', null, 'Skin do catálogo', select), h('label', null, 'Motivo', reason), btn);
  }

  function renderPlayer(p) {
    const chips = p.skins.length
      ? p.skins.map((id) => {
        const s = skinMap.get(id);
        return h('span', { class: 'chip rarity-' + (s ? s.rarity : 'common') }, s ? s.name : id);
      })
      : [h('span', { class: 'muted' }, 'Sem skins no inventário.')];
    result.replaceChildren(
      h('section', { class: 'panel' },
        h('div', { class: 'player-head' },
          h('div', { class: 'avatar', 'aria-hidden': 'true' }, (p.name || '?').slice(0, 1).toUpperCase()),
          h('div', null, h('h2', null, p.name || '(sem nome)'), h('span', { class: 'pid' }, 'ID ' + p.id)),
          h('div', { class: 'balance' }, h('span', { class: 'muted' }, 'Diamantes'), h('br'), h('strong', null, fmtNum(p.diamonds) + ' 💎'))),
        h('h3', { class: 'sub' }, `Skins (${p.skins.length})`),
        h('div', { class: 'chips' }, chips)),
      (can(ctx, 'sendDiamonds') || can(ctx, 'sendSkins'))
        ? h('div', { class: 'grid two' }, can(ctx, 'sendDiamonds') ? diamondForm(p) : null, can(ctx, 'sendSkins') ? skinForm(p) : null)
        : null);
  }

  root.replaceChildren(
    pageHead('Jogadores', 'Pesquisa pelo ID único e envia recompensas'),
    h('form', { class: 'search', onsubmit: (e) => { e.preventDefault(); load(input.value.trim()); } },
      input, h('button', { class: 'btn primary', type: 'submit' }, 'Pesquisar')),
    result);
}

/* ============================ CATÁLOGO ============================ */
export async function catalog(root, ctx) {
  root.replaceChildren(pageHead('Catálogo de skins'), loading());
  const { skins } = await api('/skins');

  const grid = h('div', { class: 'skin-grid' }, skins.length ? skins.map((s) => h('article', { class: `skin rarity-${s.rarity}` + (s.active ? '' : ' off') },
    h('div', { class: 'swatch', 'aria-hidden': 'true' }, '◆'),
    h('h3', null, s.name),
    h('span', { class: 'meta' }, RARITY_LABEL[s.rarity]),
    h('code', null, s.id),
    h('span', { class: 'tag ' + (s.active ? 'ok' : 'off') }, s.active ? 'Ativa' : 'Desativada'),
    can(ctx, 'manageCatalog') ? h('button', {
      class: 'btn ghost small', type: 'button',
      onclick: async () => {
        try { await api('/skins/' + encodeURIComponent(s.id), { method: 'PATCH', body: { active: !s.active } }); await catalog(root, ctx); }
        catch (e) { toast(e.message, 'err'); }
      }
    }, s.active ? 'Desativar' : 'Ativar') : null))
    : [h('div', { class: 'empty' }, 'O catálogo está vazio. Adiciona a primeira skin.')]);

  let addForm = null;
  if (can(ctx, 'manageCatalog')) {
    const id = h('input', { type: 'text', maxlength: 40, required: true, placeholder: 'ex.: skin_chama_azul', autocapitalize: 'off' });
    const name = h('input', { type: 'text', maxlength: 50, required: true, placeholder: 'Nome visível' });
    const rarity = h('select', null, Object.entries(RARITY_LABEL).map(([v, l]) => h('option', { value: v }, l)));
    addForm = h('form', {
      class: 'panel form-grid',
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          await api('/skins', { method: 'POST', body: { id: id.value.trim(), name: name.value.trim(), rarity: rarity.value } });
          toast('Skin adicionada ao catálogo.', 'ok');
          await catalog(root, ctx);
        } catch (err) { toast(err.message, 'err'); }
      }
    }, h('h3', null, 'Adicionar skin'),
    h('p', { class: 'muted' }, 'O ID tem de ser exatamente o ID que o jogo usa para esta skin.'),
    h('div', { class: 'row' }, h('label', null, 'ID da skin', id), h('label', null, 'Nome', name), h('label', null, 'Raridade', rarity)),
    h('button', { class: 'btn primary', type: 'submit' }, 'Adicionar'));
  }

  root.replaceChildren(pageHead('Catálogo de skins', 'Skins que podem ser enviadas aos jogadores'), addForm, grid);
  if (addForm) addForm.style.marginBottom = '20px';
}

/* ============================ HISTÓRICO ============================ */
export async function history(root, ctx) {
  let mode = 'ops';
  const filterId = h('input', { type: 'text', maxlength: 40, placeholder: 'Filtrar por ID do jogador', autocapitalize: 'off' });
  const filterType = h('select', null,
    h('option', { value: '' }, 'Todos os tipos'), h('option', { value: 'diamonds' }, 'Diamantes'), h('option', { value: 'skin' }, 'Skins'));
  const out = h('div', null);

  async function refresh() {
    out.replaceChildren(loading());
    try {
      if (mode === 'audit') {
        const { items } = await api('/history/audit');
        out.replaceChildren(items.length ? h('div', { class: 'panel table-wrap' }, h('table', null,
          h('thead', null, h('tr', null, ['Data', 'Ação', 'Administrador', 'Detalhes'].map((t) => h('th', null, t)))),
          h('tbody', null, items.map((i) => h('tr', null, h('td', null, fmtDate(i.createdAt)), h('td', null, h('span', { class: 'tag' }, i.action)),
            h('td', null, i.adminEmail), h('td', null, JSON.stringify(i.details))))))) : h('div', { class: 'empty' }, 'Sem registos.'));
        return;
      }
      const q = new URLSearchParams();
      if (filterId.value.trim()) q.set('playerId', filterId.value.trim());
      if (filterType.value) q.set('type', filterType.value);
      const { items } = await api('/history?' + q.toString());
      out.replaceChildren(items.length ? h('div', { class: 'panel table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ['Data', 'Tipo', 'Jogador', 'Valor', 'Saldo', 'Admin', 'Motivo'].map((t) => h('th', null, t)))),
        h('tbody', null, items.map((t) => h('tr', null,
          h('td', null, fmtDate(t.createdAt)),
          h('td', null, h('span', { class: 'tag ' + (t.type === 'skin' ? 'skin' : '') }, t.type === 'skin' ? 'Skin' : 'Diamantes')),
          h('td', null, t.playerName ? `${t.playerName} (${t.playerId})` : t.playerId),
          h('td', { class: 'num' }, t.type === 'skin' ? (t.skinName || t.skinId) : '+' + fmtNum(t.amount)),
          h('td', { class: 'num' }, t.type === 'diamonds' ? `${fmtNum(t.balanceBefore)} → ${fmtNum(t.balanceAfter)}` : '—'),
          h('td', null, t.adminEmail),
          h('td', null, t.reason || '—')))))) : h('div', { class: 'empty' }, 'Sem operações para estes filtros.'));
    } catch (e) { out.replaceChildren(h('div', { class: 'panel' }, e.message)); }
  }

  const tabs = h('div', { class: 'tabs' });
  const filters = h('form', { class: 'search', onsubmit: (e) => { e.preventDefault(); refresh(); } },
    filterId, filterType, h('button', { class: 'btn primary', type: 'submit' }, 'Filtrar'));
  function drawTabs() {
    const mk = (id, label) => h('button', { class: 'btn', type: 'button', 'aria-pressed': String(mode === id), onclick: () => { mode = id; drawTabs(); refresh(); } }, label);
    tabs.replaceChildren(mk('ops', 'Envios'), can(ctx, 'manageAdmins') ? mk('audit', 'Auditoria de ações') : null);
    filters.hidden = mode === 'audit';
  }
  drawTabs();
  root.replaceChildren(pageHead('Histórico', 'Todas as operações ficam registadas e não podem ser editadas aqui'), tabs, filters, out);
  await refresh();
}

/* ============================ ADMINISTRADORES ============================ */
const PERM_LABELS = {
  viewPlayers: 'Consultar jogadores', sendDiamonds: 'Enviar diamantes', sendSkins: 'Enviar skins',
  manageCatalog: 'Gerir catálogo', viewHistory: 'Ver histórico e estatísticas'
};

export async function admins(root, ctx) {
  root.replaceChildren(pageHead('Administradores'), loading());
  const { admins: list } = await api('/admins');

  const permBoxes = (current, disabled) => {
    const boxes = {};
    const wrap = h('div', { class: 'perms' }, Object.entries(PERM_LABELS).map(([k, label]) => {
      boxes[k] = h('input', { type: 'checkbox', checked: current[k] === true ? true : null, disabled: disabled ? true : null });
      return h('label', null, boxes[k], label);
    }));
    return { wrap, read: () => Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, b.checked])) };
  };

  const cards = list.map((a) => {
    const locked = a.role === 'owner' || a.uid === ctx.me.uid;
    const perms = permBoxes(a.permissions, locked);
    const limit = h('input', { type: 'number', min: 0, step: 1, value: a.dailyDiamondLimit, disabled: locked ? true : null });
    const save = h('button', {
      class: 'btn primary small', type: 'button',
      onclick: async () => {
        try {
          await api('/admins/' + encodeURIComponent(a.uid), { method: 'PATCH', body: { permissions: perms.read(), dailyDiamondLimit: Number(limit.value) } });
          toast('Permissões guardadas.', 'ok');
        } catch (e) { toast(e.message, 'err'); }
      }
    }, 'Guardar permissões');
    const toggle = h('button', {
      class: 'btn small ' + (a.active ? 'danger' : 'primary'), type: 'button',
      onclick: async () => {
        const ok = await confirmDialog({
          title: a.active ? 'Desativar administrador' : 'Reativar administrador',
          lines: [a.email, a.active ? 'A sessão fica invalidada de imediato.' : 'Poderá voltar a iniciar sessão.'],
          confirmText: a.active ? 'Desativar' : 'Reativar', danger: a.active
        });
        if (!ok) return;
        try { await api('/admins/' + encodeURIComponent(a.uid), { method: 'PATCH', body: { active: !a.active } }); await admins(root, ctx); }
        catch (e) { toast(e.message, 'err'); }
      }
    }, a.active ? 'Desativar' : 'Reativar');
    return h('article', { class: 'panel admin-card' },
      h('div', { class: 'admin-top' },
        h('div', null, h('strong', null, a.displayName || a.email), h('div', { class: 'muted' }, a.email)),
        h('div', { class: 'chips' },
          h('span', { class: 'tag' }, a.role === 'owner' ? 'Proprietário' : 'Administrador'),
          h('span', { class: 'tag' }, a.method === 'google' ? 'Google' : 'Email'),
          h('span', { class: 'tag ok' }, 'Verificado'),
          h('span', { class: 'tag ' + (a.active ? 'ok' : 'off') }, a.active ? 'Ativo' : 'Desativado'))),
      perms.wrap,
      a.role === 'owner' ? h('p', { class: 'muted' }, 'O proprietário tem todas as permissões e não pode ser alterado aqui.')
        : [h('label', null, 'Limite diário de diamantes', limit), locked ? null : h('div', { class: 'row' }, save, toggle)]);
  });

  const email = h('input', { type: 'email', required: true, autocomplete: 'off' });
  const name = h('input', { type: 'text', maxlength: 60, autocomplete: 'off' });
  const method = h('select', null, h('option', { value: 'google' }, 'Conta Google (sem palavra-passe)'), h('option', { value: 'password' }, 'Email e palavra-passe'));
  const pass = h('input', { type: 'password', minlength: 12, autocomplete: 'new-password' });
  const passLabel = h('label', { hidden: true }, 'Palavra-passe inicial (mín. 12)', pass);
  method.addEventListener('change', () => { passLabel.hidden = method.value !== 'password'; });
  const limit = h('input', { type: 'number', min: 0, step: 1, value: 100000 });
  const perms = permBoxes({ viewPlayers: true, viewHistory: true }, false);
  const form = h('form', {
    class: 'panel form-grid',
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        await api('/admins', { method: 'POST', body: { email: email.value.trim(), displayName: name.value.trim(), method: method.value, password: method.value === 'password' ? pass.value : undefined, permissions: perms.read(), dailyDiamondLimit: Number(limit.value) } });
        toast('Administrador criado.', 'ok');
        await admins(root, ctx);
      } catch (err) { toast(err.message, 'err'); }
    }
  }, h('h3', null, 'Novo administrador'),
  h('div', { class: 'row' }, h('label', null, 'Email', email), h('label', null, 'Nome', name)),
  h('div', { class: 'row' }, h('label', null, 'Tipo de acesso', method), passLabel, h('label', null, 'Limite diário 💎', limit)),
  perms.wrap, h('button', { class: 'btn primary', type: 'submit' }, 'Criar administrador'));

  root.replaceChildren(pageHead('Administradores', 'Só o proprietário cria contas e define permissões'), h('div', { class: 'grid' }, form, cards));
}
