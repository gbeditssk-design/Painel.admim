'use strict';

const router = require('express').Router();
const { requirePerm } = require('../middleware/auth');
const { asyncHandler, parsePlayerId, HttpError } = require('../utils');
const game = require('../gameAdapter');

// GET /api/players/:id  -> consulta (só leitura)
router.get('/:id', requirePerm('viewPlayers'), asyncHandler(async (req, res) => {
  const id = parsePlayerId(req.params.id);
  const p = await game.findPlayerDirect(id);
  if (!p) throw new HttpError(404, 'Jogador não encontrado.', 'PLAYER_NOT_FOUND');
  res.json({ player: game.toPublic(p) });
}));

module.exports = router;
