'use strict';

const { auth, db } = require('../firebase');
const { collections, limits } = require('../config');
const { HttpError, asyncHandler } = require('../utils');
const { ownerEmail, ensureOwner, isReady } = require('../bootstrapOwner');

const ASSIGNABLE = ['viewPlayers', 'sendDiamonds', 'sendSkins', 'manageCatalog', 'viewHistory'];
const ALL_PERMISSIONS = [...ASSIGNABLE, 'manageAdmins'];

function effectivePermissions(doc) {
  const out = {};
  if (doc.role === 'owner') {
    for (const p of ALL_PERMISSIONS) out[p] = true;
    return out;
  }
  const given = doc.permissions || {};
  for (const p of ASSIGNABLE) out[p] = given[p] === true;
  out.manageAdmins = false; // só o proprietário gere administradores
  return out;
}

/**
 * Verifica o token do Firebase E confirma no servidor que a conta existe em
 * adminUsers, está ativa e tem email verificado. Ser jogador (ou ter conta
 * Firebase) não dá acesso nenhum.
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) throw new HttpError(401, 'Sessão em falta. Inicia sessão.', 'NO_TOKEN');

  let decoded;
  try {
    decoded = await auth.verifyIdToken(m[1], true);
  } catch (_) {
    throw new HttpError(401, 'Sessão inválida ou expirada. Inicia sessão outra vez.', 'BAD_TOKEN');
  }
  const provider = decoded.firebase && decoded.firebase.sign_in_provider;
  if (!['google.com', 'password'].includes(provider)) {
    throw new HttpError(403, 'Método de login não permitido.', 'BAD_PROVIDER');
  }
  const email = String(decoded.email || '').toLowerCase();
  if (!email || decoded.email_verified !== true) {
    throw new HttpError(403, 'Conta sem email verificado.', 'NOT_VERIFIED');
  }

  // Se for o email do proprietário e o arranque não conseguiu criá-lo (ex.: falha temporária), tenta já.
  const owner = ownerEmail();
  if (owner && email === owner && provider === 'google.com' && !isReady()) {
    try { await ensureOwner(); } catch (e) { console.error('Falha ao garantir o proprietário:', e.message); }
  }

  // A autorização é por EMAIL: tem de existir em adminUsers (ativo). Google ou palavra-passe, tanto faz.
  const qs = await db.collection(collections.admins).where('email', '==', email).limit(2).get();
  if (qs.empty) throw new HttpError(403, 'Este email não está autorizado como administrador.', 'NOT_ADMIN');
  if (qs.size > 1) throw new HttpError(403, 'Configuração de administrador duplicada. Contacta o proprietário.', 'DUPLICATE_ADMIN');
  const snap = qs.docs[0];
  if (snap.data().active !== true) {
    throw new HttpError(403, 'Esta conta de administrador está desativada.', 'ADMIN_DISABLED');
  }
  const d = snap.data();
  let role = d.role === 'owner' ? 'owner' : 'admin';
  // Com OWNER_EMAIL definido, SÓ esse email (entrando com Google) pode ser proprietário,
  // mesmo que alguém consiga escrever role "owner" noutro registo.
  if (role === 'owner' && owner && (email !== owner || provider !== 'google.com')) role = 'admin';
  req.admin = {
    uid: snap.id, // identificador do administrador no painel (ID do documento)
    authUid: decoded.uid,
    email,
    displayName: d.displayName || '',
    role,
    permissions: effectivePermissions({ ...d, role }),
    dailyDiamondLimit: Number.isSafeInteger(d.dailyDiamondLimit) ? d.dailyDiamondLimit : limits.defaultDailyLimit
  };
  next();
});

const requirePerm = (perm) => (req, res, next) => {
  if (!req.admin || req.admin.permissions[perm] !== true) {
    return next(new HttpError(403, 'Não tens permissão para esta operação.', 'FORBIDDEN'));
  }
  next();
};

const requireAny = (...perms) => (req, res, next) => {
  if (!req.admin || !perms.some((p) => req.admin.permissions[p] === true)) {
    return next(new HttpError(403, 'Não tens permissão para esta operação.', 'FORBIDDEN'));
  }
  next();
};

module.exports = { authenticate, requirePerm, requireAny, ASSIGNABLE, ALL_PERMISSIONS };
