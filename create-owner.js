'use strict';
/**
 * Cria (ou promove) o PROPRIETÁRIO do painel. Corre uma vez, no teu computador:
 *
 *   Login com Google (recomendado):   npm run create-owner -- o.teu@gmail.com "Nome" --google
 *   Login com email e palavra-passe:  npm run create-owner -- o.teu@email.com "Nome"
 *
 * --google só autoriza o email em adminUsers; depois entras com "Continuar com Google".
 * Sem --google cria a conta Firebase e imprime um link seguro para definires a palavra-passe.
 */
require('dotenv').config();
const { auth, db, Timestamp } = require('../server/firebase');
const { collections } = require('../server/config');

(async () => {
  const args = process.argv.slice(2);
  const google = args.includes('--google');
  const [emailArg, nameArg] = args.filter((a) => !a.startsWith('--'));
  const email = String(emailArg || '').trim().toLowerCase();
  const displayName = String(nameArg || 'Proprietário').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Uso: npm run create-owner -- email@exemplo.com "Nome" [--google]');
    process.exit(1);
  }

  const col = db.collection(collections.admins);
  const existing = await col.where('email', '==', email).limit(1).get();
  const base = {
    email, displayName, role: 'owner', method: google ? 'google' : 'password', active: true, verified: true,
    permissions: {}, createdAt: Timestamp.now(), createdBy: 'script'
  };

  if (google) {
    const ref = existing.empty ? col.doc() : existing.docs[0].ref;
    await ref.set(base, { merge: true });
    console.log(`\nProprietário autorizado: ${email}\nAbre o painel e usa "Continuar com Google" com essa conta.\n`);
    process.exit(0);
  }

  let user;
  let created = false;
  try {
    user = await auth.getUserByEmail(email);
    await auth.updateUser(user.uid, { emailVerified: true, disabled: false });
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    const pwd = require('crypto').randomBytes(24).toString('base64url');
    user = await auth.createUser({ email, password: pwd, displayName, emailVerified: true });
    created = true;
  }
  const ref = existing.empty ? col.doc(user.uid) : existing.docs[0].ref;
  await ref.set(base, { merge: true });
  console.log(`\nProprietário ${created ? 'criado' : 'promovido'}: ${email}`);
  const link = await auth.generatePasswordResetLink(email);
  console.log('\nAbre este link para DEFINIR A PALAVRA-PASSE (não o partilhes):\n' + link + '\n');
  process.exit(0);
})().catch((e) => { console.error('Erro:', e.message); process.exit(1); });
