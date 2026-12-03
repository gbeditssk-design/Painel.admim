'use strict';

const router = require('express').Router();
const { db, Timestamp } = require('../firebase');
const { collections } = require('../config');
const { requireAny, requirePerm } = require('../middleware/auth');
const { asyncHandler, HttpError, parseSkinId, cleanText, iso, writeAudit } = require('../utils');

const RARITIES = ['common', 'rare', 'epic', 'legendary', 'mythic'];

const pub = (id, d) => ({
  id, name: d.name || id, rarity: RARITIES.includes(d.rarity) ? d.rarity : 'common',
  active: d.active === true, createdAt: iso(d.createdAt)
});

router.get('/', requireAny('viewPlayers', 'sendSkins', 'manageCatalog'), asyncHandler(async (req, res) => {
  const snap = await db.collection(collections.skins).get();
  const skins = snap.docs.map((d) => pub(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name));
  res.json({ skins });
}));

router.post('/', requirePerm('manageCatalog'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const id = parseSkinId(body.id);
  const name = cleanText(body.name, 50);
  if (name.length < 2) throw new HttpError(400, 'Nome da skin demasiado curto.', 'INVALID_NAME');
  if (!RARITIES.includes(body.rarity)) throw new HttpError(400, 'Raridade inválida.', 'INVALID_RARITY');

  const data = { name, rarity: body.rarity, active: true, createdAt: Timestamp.now(), createdBy: req.admin.uid };
  try {
    await db.collection(collections.skins).doc(id).create(data);
  } catch (e) {
    if (e.code === 6) throw new HttpError(409, 'Já existe uma skin com este ID.', 'SKIN_EXISTS');
    throw e;
  }
  await writeAudit(req, 'catalog.create', { skinId: id, name, rarity: body.rarity });
  res.status(201).json({ skin: pub(id, data) });
}));

router.patch('/:id', requirePerm('manageCatalog'), asyncHandler(async (req, res) => {
  const id = parseSkinId(req.params.id);
  const body = req.body || {};
  const patch = {};
  if (body.name !== undefined) {
    const name = cleanText(body.name, 50);
    if (name.length < 2) throw new HttpError(400, 'Nome da skin demasiado curto.', 'INVALID_NAME');
    patch.name = name;
  }
  if (body.rarity !== undefined) {
    if (!RARITIES.includes(body.rarity)) throw new HttpError(400, 'Raridade inválida.', 'INVALID_RARITY');
    patch.rarity = body.rarity;
  }
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw new HttpError(400, 'Valor "active" inválido.', 'INVALID_ACTIVE');
    patch.active = body.active;
  }
  if (!Object.keys(patch).length) throw new HttpError(400, 'Nada para alterar.', 'EMPTY_PATCH');

  const ref = db.collection(collections.skins).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, 'Skin não encontrada.', 'SKIN_NOT_FOUND');
  await ref.update({ ...patch, updatedAt: Timestamp.now(), updatedBy: req.admin.uid });
  await writeAudit(req, 'catalog.update', { skinId: id, ...patch });
  res.json({ skin: pub(id, { ...snap.data(), ...patch }) });
}));

module.exports = router;
