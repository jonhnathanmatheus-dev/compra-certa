const req = require('module').createRequire(require('path').resolve(__dirname, '../package.json'));
const { initializeApp } = req('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = req('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, setDoc, updateDoc, arrayUnion, arrayRemove, Timestamp } = req('firebase/firestore');
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) process.exitCode = 1; };
const denied = async (p) => { try { await p; return false; } catch (e) { return String(e.code).includes('permission-denied'); } };
(async () => {
  const r = await fetch('http://127.0.0.1:8080/v1/projects/demo-compra-certa/databases/(default)/documents/families', { headers: { Authorization: 'Bearer owner' } });
  const fid = (await r.json()).documents[0].name.split('/').pop();
  const app = initializeApp({ apiKey: 'fake-key', projectId: 'demo-compra-certa', appId: '1:1:web:1' }, 'intruso');
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  await createUserWithEmailAndPassword(auth, 'intruso@teste.local', 'senha-teste-123');
  const uid = auth.currentUser.uid;
  ok(await denied(getDoc(doc(db, 'families', fid))), 'intruso NÃO lê os dados da família');
  ok(await denied(getDocs(collection(db, 'families', fid, 'items'))), 'intruso NÃO lê a lista');
  ok(await denied(setDoc(doc(db, 'families', fid, 'items', 'x'), { id: 'x', name: 'invasão' })), 'intruso NÃO grava na lista');
  ok(await denied(updateDoc(doc(db, 'families', fid), { members: arrayUnion(uid) })), 'intruso NÃO entra na família sem código');
  ok(await denied(updateDoc(doc(db, 'families', fid), { members: arrayUnion(uid), joinCode: 'CODIGOFALSO' })), 'intruso NÃO entra com código falso');
  const used = (await (await fetch('http://127.0.0.1:8080/v1/projects/demo-compra-certa/databases/(default)/documents/invites', { headers: { Authorization: 'Bearer owner' } })).json()).documents[0].name.split('/').pop();
  ok(await denied(updateDoc(doc(db, 'families', fid), { members: arrayUnion(uid), joinCode: used })), 'intruso NÃO reaproveita o código que a Bianca já usou');
  const { writeBatch } = req('firebase/firestore');
  const wb = writeBatch(db); wb.update(doc(db, 'families', fid), { members: arrayUnion(uid), joinCode: used }); wb.update(doc(db, 'invites', used), { usedBy: uid });
  ok(await denied(wb.commit()), 'intruso NÃO reaproveita o código nem marcando como usado');
  ok(await denied(setDoc(doc(db, 'invites', 'MEUCODIGO'), { familyId: fid, createdBy: uid, expiresAt: Timestamp.fromDate(new Date(Date.now() + 86400000)) })), 'intruso NÃO cria convite para a família');
  ok(await denied(getDoc(doc(db, 'users', 'outro-usuario'))), 'intruso NÃO lê a conta de outra pessoa');
  // convite vencido
  await fetch(`http://127.0.0.1:8080/v1/projects/demo-compra-certa/databases/(default)/documents/invites?documentId=VENCIDO1`, {
    method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { familyId: { stringValue: fid }, createdBy: { stringValue: 'x' }, expiresAt: { timestampValue: '2020-01-01T00:00:00Z' } } }),
  });
  ok(await denied(updateDoc(doc(db, 'families', fid), { members: arrayUnion(uid), joinCode: 'VENCIDO1' })), 'convite vencido NÃO funciona');
  // Bianca (membro) não consegue tirar o John
  await signInWithEmailAndPassword(auth, 'bianca@teste.local', 'senha-teste-123');
  const fam = (await getDoc(doc(db, 'families', fid))).data();
  ok(fam.members.length === 2 && !fam.members.includes(uid), 'membro lê a família (2 membros)');
  const john = fam.members.find((m) => m !== auth.currentUser.uid);
  ok(await denied(updateDoc(doc(db, 'families', fid), { members: arrayRemove(john) })), 'ninguém tira outro membro da família');
  process.exit();
})().catch((e) => { console.error('FALHA', e); process.exit(1); });
