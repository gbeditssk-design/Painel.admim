'use strict';
/**
 * Cria skins de EXEMPLO no catálogo (npm run seed-demo) e, com --with-player,
 * um jogador de teste (ID TEST0001) na coleção configurada em GAME_PLAYERS_COLLECTION.
 * Troca os IDs das skins pelos IDs REAIS do teu jogo antes de usar em produção.
 */
require('dotenv').config();
const { db, Timestamp } = require('../server/firebase');
const { collections, game } = require('../server/config');

const skins = [
  { id: 'skin_chama_azul', name: 'Chama Azul', rarity: 'epic' },
  { id: 'skin_trovao_roxo', name: 'Trovão Roxo', rarity: 'legendary' },
  { id: 'skin_ninja_sombra', name: 'Ninja Sombra', rarity: 'rare' },
  { id: 'skin_mascara_preta', name: 'Máscara Preta', rarity: 'common' },
  { id: 'skin_rei_diamante', name: 'Rei Diamante', rarity: 'mythic' }
];

(async () => {
  for (const s of skins) {
    try {
      await db.collection(collections.skins).doc(s.id).create({
        name: s.name, rarity: s.rarity, active: true, createdAt: Timestamp.now(), createdBy: 'seed'
      });
      console.log('Skin criada:', s.id);
    } catch (e) {
      if (e.code === 6) console.log('Skin já existe:', s.id); else throw e;
    }
  }
  if (process.argv.includes('--with-player')) {
    const f = game.fields;
    const ref = db.collection(game.playersCollection).doc('TEST0001');
    try {
      await ref.create({ [f.name]: 'Jogador Teste', [f.diamonds]: 0, [f.skins]: [],
        ...(game.idMode === 'field' ? { [game.idField]: game.idType === 'number' ? 1 : 'TEST0001' } : {}) });
      console.log('Jogador de teste criado: TEST0001');
    } catch (e) {
      if (e.code === 6) console.log('Jogador TEST0001 já existe.'); else throw e;
    }
  }
  process.exit(0);
})().catch((e) => { console.error('Erro:', e.message); process.exit(1); });
