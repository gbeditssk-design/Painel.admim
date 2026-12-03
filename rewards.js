'use strict';

const crypto = require('crypto');
const router = require('express').Router();
const { db, FieldValue, Timestamp } = require('../firebase');
const { collections, limits } = require('../config');
const { requirePerm } = require('../middleware/auth');
const {
  asyncHandler, HttpError, parsePlayerId, parseSkinId, parseAmount, parseRequestId, cleanText, serializeTx
} = require('../utils');
const game = require('../gameAdapter');

const dayKey = () => new Date().toISOString().slice(0, 10);
const txIdFor = (adminUid, requestId) =>
  'tx_' + crypto.createHash('sha256').update(`${adminUid}:${requestId}`).digest('hex').slice(0, 40);

/**
 * POST /api/players/:id/diamonds   { amount, requestId, reason? }
 *
 * Tudo acontece dentro de UMA transação do Firestore:
 *  - se o requestId já foi processado, devolve o registo original (sem duplicar);
 *  - confirma que o jogador existe;
 *  - aplica o limite diário do administrador;
 *  - lê o saldo atual no servidor e grava o novo saldo + registo + estatísticas.
 */
router.post('/:id/diamonds', requirePerm('sendDiamonds'), asyncHandler(async (req, res) => {
  const playerId = parsePlayerId(req.params.id);
  const body = req.body || {};
  const amount = parseAmount(body.amount, limits.maxDiamondsPerOperation);
  const requestId = parseRequestId(body.requestId);
  const reason = cleanText(body.reason, 200);
  const admin = req.admin;

  const txRef = db.collection(collections.transactions).doc(txIdFor(admin.uid, requestId));
  const usageRef = db.collection(collections.admins).doc(admin.uid).collection('usage').doc(dayKey());
  const statsRef = db.collection(collections.stats).doc('global');

  const out = await db.runTransaction(async (t) => {
    // ---- leituras ----
    const txSnap = await t.get(txRef);
    if (txSnap.exists) return { duplicate: true, id: txRef.id, data: txSnap.data() };

    const player = await game.findPlayer(t, playerId);
    if (!player) throw new HttpError(404, 'Jogador não encontrado.', 'PLAYER_NOT_FOUND');
    const usageSnap = await t.get(usageRef);

    const used = usageSnap.exists ? usageSnap.data().diamonds || 0 : 0;
    if (admin.role !== 'owner' && used + amount > admin.dailyDiamondLimit) {
      throw new HttpError(403, `Limite diário excedido (${used}/${admin.dailyDiamondLimit} 💎 hoje).`, 'DAILY_LIMIT');
    }
    const before = game.readDiamonds(player.data);
    const after = before + amount;
    if (after > limits.maxBalance) {
      throw new HttpError(422, 'O saldo resultante excede o máximo permitido.', 'BALANCE_LIMIT');
    }

    // ---- escritas ----
    const record = {
      type: 'diamonds', status: 'completed',
      adminUid: admin.uid, adminEmail: admin.email,
      playerId, playerName: game.playerName(player.data),
      amount, balanceBefore: before, balanceAfter: after,
      reason, requestId, ip: req.ip || null, createdAt: Timestamp.now()
    };
    t.update(player.ref, game.diamondsUpdate(after));
    t.set(usageRef, { diamonds: used + amount, updatedAt: Timestamp.now() }, { merge: true });
    t.set(txRef, record);
    t.set(statsRef, {
      totalDiamondsSent: FieldValue.increment(amount),
      totalTransactions: FieldValue.increment(1)
    }, { merge: true });
    return { duplicate: false, id: txRef.id, data: record };
  });

  res.status(out.duplicate ? 200 : 201).json({ duplicate: out.duplicate, transaction: serializeTx(out.id, out.data) });
}));

/**
 * POST /api/players/:id/skins   { skinId, requestId, reason? }
 * A skin tem de existir e estar ativa no catálogo; se o jogador já a tem, recusa.
 */
router.post('/:id/skins', requirePerm('sendSkins'), asyncHandler(async (req, res) => {
  const playerId = parsePlayerId(req.params.id);
  const body = req.body || {};
  const skinId = parseSkinId(body.skinId);
  const requestId = parseRequestId(body.requestId);
  const reason = cleanText(body.reason, 200);
  const admin = req.admin;

  const txRef = db.collection(collections.transactions).doc(txIdFor(admin.uid, requestId));
  const skinRef = db.collection(collections.skins).doc(skinId);
  const statsRef = db.collection(collections.stats).doc('global');

  const out = await db.runTransaction(async (t) => {
    const txSnap = await t.get(txRef);
    if (txSnap.exists) return { duplicate: true, id: txRef.id, data: txSnap.data() };

    const skinSnap = await t.get(skinRef);
    if (!skinSnap.exists || skinSnap.data().active !== true) {
      throw new HttpError(404, 'Skin não existe no catálogo ou está desativada.', 'SKIN_NOT_FOUND');
    }
    const player = await game.findPlayer(t, playerId);
    if (!player) throw new HttpError(404, 'Jogador não encontrado.', 'PLAYER_NOT_FOUND');
    if (game.hasSkin(player.data, skinId)) {
      throw new HttpError(409, 'O jogador já possui esta skin.', 'ALREADY_OWNED');
    }

    const record = {
      type: 'skin', status: 'completed',
      adminUid: admin.uid, adminEmail: admin.email,
      playerId, playerName: game.playerName(player.data),
      skinId, skinName: skinSnap.data().name || skinId,
      reason, requestId, ip: req.ip || null, createdAt: Timestamp.now()
    };
    t.update(player.ref, game.skinUpdate(player.data, skinId));
    t.set(txRef, record);
    t.set(statsRef, {
      totalSkinsSent: FieldValue.increment(1),
      totalTransactions: FieldValue.increment(1)
    }, { merge: true });
    return { duplicate: false, id: txRef.id, data: record };
  });

  res.status(out.duplicate ? 200 : 201).json({ duplicate: out.duplicate, transaction: serializeTx(out.id, out.data) });
}));

module.exports = router;
