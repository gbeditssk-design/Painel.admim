'use strict';

const router = require('express').Router();
const { db, Timestamp } = require('../firebase');
const { collections, game } = require('../config');
const { asyncHandler, serializeTx } = require('../utils');

router.get('/', asyncHandler(async (req, res) => {
  const canHistory = req.admin.permissions.viewHistory === true;
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const since = Timestamp.fromMillis(startOfToday.getTime() - 6 * 86400000);

  const [playersCount, adminsCount, globalSnap, seriesSnap, recentSnap] = await Promise.all([
    db.collection(game.playersCollection).count().get(),
    db.collection(collections.admins).where('active', '==', true).count().get(),
    db.collection(collections.stats).doc('global').get(),
    canHistory
      ? db.collection(collections.transactions).where('createdAt', '>=', since).orderBy('createdAt', 'desc').limit(5000).get()
      : Promise.resolve(null),
    canHistory
      ? db.collection(collections.transactions).orderBy('createdAt', 'desc').limit(6).get()
      : Promise.resolve(null)
  ]);

  const g = globalSnap.exists ? globalSnap.data() : {};
  const series = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(startOfToday.getTime() - i * 86400000);
    series.push({ day: d.toISOString().slice(0, 10), diamonds: 0, skins: 0, operations: 0 });
  }
  let last24h = 0;
  if (seriesSnap) {
    const cutoff = Date.now() - 86400000;
    for (const doc of seriesSnap.docs) {
      const x = doc.data();
      const ms = x.createdAt.toMillis();
      const row = series.find((s) => s.day === new Date(ms).toISOString().slice(0, 10));
      if (row) {
        row.operations += 1;
        if (x.type === 'diamonds') row.diamonds += x.amount || 0;
        if (x.type === 'skin') row.skins += 1;
      }
      if (ms >= cutoff) last24h += 1;
    }
  }

  res.json({
    players: playersCount.data().count,
    activeAdmins: adminsCount.data().count,
    totals: {
      diamonds: g.totalDiamondsSent || 0,
      skins: g.totalSkinsSent || 0,
      operations: g.totalTransactions || 0
    },
    last24h: canHistory ? last24h : null,
    series: canHistory ? series : [],
    recent: recentSnap ? recentSnap.docs.map((d) => serializeTx(d.id, d.data())) : []
  });
}));

module.exports = router;
