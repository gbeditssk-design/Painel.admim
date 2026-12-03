'use strict';

const router = require('express').Router();
const { auth, db, Timestamp } = require('../firebase');
const { collections, limits } = require('../config');
const { requirePerm, ASSIGNABLE } = require('../middleware/auth');
const { asyncHandler, HttpError, cleanText, iso, writeAudit, EMAIL_RE, UID_RE } = require('../utils');

router.use(requirePerm('manageAdmins'));

const parsePerms = (input) => {
  const out = {};
  for (const p of ASSIGNABLE) out[p] = !!(input && input[p] === true);
  return out;
};

const parseLimit = (v) => {
  if (v === undefined) return limits.defaultDailyLimit;
  if (!Number.isSafeInteger(v) || v < 0 || v > limits.maxBalance) {
    throw new HttpError(400, 'Limite diário inválido.', 'INVALID_LIMIT');
  }
  return v;
};

const pub = (id, d) => ({
  uid: id, email: d.email, displayName: d.displayName || '', role: d.role,
  method: d.method === 'google' ? 'google' : 'password',
  active: d.active === true, verified: d.verified === true,
  permissions: d.role === 'owner' ? Object.fromEntries([...ASSIGNABLE, 'manageAdmins'].map((p) => [p, true])) : parsePerms(d.permissions),
  dailyDiamondLimit: Number.isSafeInteger(d.dailyDiamondLimit) ? d.dailyDiamondLimit : limits.defaultDailyLimit,
  createdAt: iso(d.createdAt)
});

router.get('/', asyncHandler(async (req, res) => {
  const snap = await db.collection(collections.admins).get();
  const admins = snap.docs.map((d) => pub(d.id, d.data()))
    .sort((a, b) => (a.role === b.role ? a.email.localeCompare(b.email) : a.role === 'owner' ? -1 : 1));
  res.json({ admins });
}));

router.post('/', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Email inválido.', 'INVALID_EMAIL');
  const method = body.method === 'password' ? 'password' : 'google';
  const displayName = cleanText(body.displayName, 60);
  const permissions = parsePerms(body.permissions);
  const dailyDiamondLimit = parseLimit(body.dailyDiamondLimit);

  const dup = await db.collection(collections.admins).where('email', '==', email).limit(1).get();
  if (!dup.empty) throw new HttpError(409, 'Este email já é administrador.', 'ADMIN_EXISTS');

  const base = {
    email, displayName, role: 'admin', method, active: true, verified: true,
    permissions, dailyDiamondLimit, createdAt: Timestamp.now(), createdBy: req.admin.uid
  };

  let id;
  if (method === 'google') {
    // Só autoriza o email. A conta Google entra por si; NÃO se cria nem altera nenhum utilizador do Firebase.
    const ref = db.collection(collections.admins).doc();
    await ref.create(base);
    id = ref.id;
  } else {
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 12 || password.length > 128) {
      throw new HttpError(400, 'A palavra-passe deve ter entre 12 e 128 caracteres.', 'WEAK_PASSWORD');
    }
    let user;
    try {
      user = await auth.createUser({ email, password, displayName: displayName || undefined, emailVerified: true });
    } catch (e) {
      if (e.code === 'auth/email-already-exists') {
        throw new HttpError(409, 'Já existe uma conta Firebase com este email. Usa o tipo "Conta Google" para o autorizar.', 'EMAIL_EXISTS');
      }
      if (e.code === 'auth/invalid-password' || e.code === 'auth/invalid-email') {
        throw new HttpError(400, 'Email ou palavra-passe inválidos.', 'INVALID_CREDENTIALS');
      }
      throw e;
    }
    try {
      await db.collection(collections.admins).doc(user.uid).create(base);
    } catch (e) {
      await auth.deleteUser(user.uid).catch(() => {});
      throw e;
    }
    id = user.uid;
  }
  await writeAudit(req, 'admin.create', { id, email, method, permissions, dailyDiamondLimit });
  res.status(201).json({ admin: pub(id, base) });
}));

router.patch('/:uid', asyncHandler(async (req, res) => {
  const id = req.params.uid;
  if (!UID_RE.test(id)) throw new HttpError(400, 'Administrador inválido.', 'INVALID_UID');
  if (id === req.admin.uid) throw new HttpError(403, 'Não podes alterar a tua própria conta.', 'SELF_EDIT');

  const ref = db.collection(collections.admins).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, 'Administrador não encontrado.', 'ADMIN_NOT_FOUND');
  const current = snap.data();
  if (current.role === 'owner') throw new HttpError(403, 'A conta de proprietário não pode ser alterada aqui.', 'OWNER_PROTECTED');

  const body = req.body || {};
  const patch = {};
  if (body.permissions !== undefined) patch.permissions = parsePerms(body.permissions);
  if (body.dailyDiamondLimit !== undefined) patch.dailyDiamondLimit = parseLimit(body.dailyDiamondLimit);
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw new HttpError(400, 'Valor "active" inválido.', 'INVALID_ACTIVE');
    patch.active = body.active;
  }
  if (!Object.keys(patch).length) throw new HttpError(400, 'Nada para alterar.', 'EMPTY_PATCH');

  await ref.update({ ...patch, updatedAt: Timestamp.now(), updatedBy: req.admin.uid });

  // Desativar no painel bloqueia logo (o servidor consulta adminUsers em cada pedido).
  // Só desativamos a conta Firebase se foi criada PELO painel (email+palavra-passe):
  // uma conta Google pode ser também um jogador do BLOXFIRE e não podemos bloqueá-lo do jogo.
  if (patch.active !== undefined && current.method === 'password') {
    await auth.updateUser(id, { disabled: !patch.active }).catch(() => {});
    if (!patch.active) await auth.revokeRefreshTokens(id).catch(() => {});
  }
  await writeAudit(req, 'admin.update', { id, ...patch });
  res.json({ admin: pub(id, { ...current, ...patch }) });
}));

module.exports = router;
