'use strict';

const router = require('express').Router();
const { db } = require('../firebase');
const { collections } = require('../config');
const { requirePerm } = require('../middleware/auth');
const { asyncHandler, parsePlayerId, serializeTx, iso } = require('../utils');

// GET /api/history?playerId=&type=diamonds|skin&limit=50
router.get('/', requirePerm('viewHistory'), asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
  const type = ['diamonds', 'skin'].includes(req.query.type) ? req.query.type : null;
  const col = db.collection(collections.transactions);

  let q;
  if (req.query.playerId) q = col.where('playerId', '==', parsePlayerId(String(req.query.playerId))).limit(200);
  else q = col.orderBy('createdAt', 'desc').limit(200);

  const snap = await q.get();
  let items = snap.docs.map((d) => serializeTx(d.id, d.data()));
  if (type) items = items.filter((i) => i.type === type);
  items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  res.json({ items: items.slice(0, limit) });
}));

// GET /api/history/audit  -> auditoria de ações administrativas (só proprietário)
router.get('/audit', requirePerm('manageAdmins'), asyncHandler(async (req, res) => {
  const snap = await db.collection(collections.audit).orderBy('createdAt', 'desc').limit(100).get();
  res.json({
    items: snap.docs.map((d) => {
      const x = d.data();
      return { id: d.id, action: x.action, adminEmail: x.adminEmail, details: x.details || {}, createdAt: iso(x.createdAt) };
    })
  });
}));

module.exports = router;
