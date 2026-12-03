'use strict';

/**
 * Garante, no arranque do servidor, que o proprietário (OWNER) existe em adminUsers.
 * O email vem da variável de ambiente OWNER_EMAIL (Render > Environment). Não é segredo.
 * Não precisa de terminal nem de comandos: basta definir OWNER_EMAIL e (re)iniciar o serviço.
 *
 * - É idempotente: pode correr quantas vezes quiser, nunca cria duplicados.
 * - Usa um documento com ID fixo, por isso dois arranques em simultâneo não duplicam o proprietário.
 * - Se mudares OWNER_EMAIL, o proprietário passa para o novo email.
 */
const { db, Timestamp } = require('./firebase');
const { collections } = require('./config');
const { EMAIL_RE } = require('./utils');

const OWNER_DOC_ID = 'ownerprincipal';
let ready = false;

const ownerEmail = () => {
  const e = String(process.env.OWNER_EMAIL || '').trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : '';
};

async function ensureOwner() {
  const email = ownerEmail();
  if (!email) {
    console.warn('AVISO: OWNER_EMAIL não definido (ou inválido). Nenhum proprietário foi criado automaticamente.');
    return null;
  }
  const col = db.collection(collections.admins);
  const snap = await col.where('email', '==', email).limit(2).get();
  if (snap.size > 1) {
    throw new Error(`Existem vários registos em ${collections.admins} com o email ${email}. Apaga os duplicados na Firebase Console.`);
  }

  if (snap.empty) {
    await col.doc(OWNER_DOC_ID).set({
      email, displayName: 'Proprietário', role: 'owner', method: 'google', active: true, verified: true,
      permissions: {}, createdAt: Timestamp.now(), createdBy: 'bootstrap'
    }, { merge: true });
    console.log(`Proprietário criado: ${email}`);
  } else {
    const d = snap.docs[0].data();
    if (d.role !== 'owner' || d.active !== true || d.verified !== true) {
      await snap.docs[0].ref.update({
        role: 'owner', active: true, verified: true, updatedAt: Timestamp.now(), updatedBy: 'bootstrap'
      });
      console.log(`Proprietário confirmado/reativado: ${email}`);
    } else {
      console.log(`Proprietário OK: ${email}`);
    }
  }

  const owners = await col.where('role', '==', 'owner').get();
  const others = owners.docs.map((x) => x.data().email).filter((e) => e !== email);
  if (others.length) {
    console.warn(`AVISO: outros registos com role "owner" (${others.join(', ')}) são ignorados: só ${email} é proprietário.`);
  }
  ready = true;
  return email;
}

module.exports = { ensureOwner, ownerEmail, isReady: () => ready };
