// Sincronização entre os celulares da família (Firebase, plano gratuito Spark).
// Sem configuração, o app funciona só no aparelho (modo local).
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator, createUserWithEmailAndPassword, getAuth, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type Auth, type User,
} from 'firebase/auth';
import {
  Timestamp, arrayUnion, collection, connectFirestoreEmulator, doc, getDoc, initializeFirestore, onSnapshot, persistentLocalCache, persistentMultipleTabManager,
  serverTimestamp, setDoc, writeBatch, type Firestore, type Unsubscribe,
} from 'firebase/firestore';
import { getState, setState, subscribe, type FamilyData } from '../store';
import { FIREBASE_CONFIG } from '../firebase-config';

// A configuração web do Firebase não é segredo (identifica o projeto); quem protege os dados são as regras.
// Fica em src/firebase-config.ts. Variáveis VITE_FIREBASE_* (usadas nos testes com emulador) têm prioridade.
const env = import.meta.env;
const cfg = {
  apiKey: (env.VITE_FIREBASE_API_KEY as string | undefined) || FIREBASE_CONFIG.apiKey,
  authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) || FIREBASE_CONFIG.authDomain,
  projectId: (env.VITE_FIREBASE_PROJECT_ID as string | undefined) || FIREBASE_CONFIG.projectId,
  appId: (env.VITE_FIREBASE_APP_ID as string | undefined) || FIREBASE_CONFIG.appId,
};
export const firebaseConfigured = !!(cfg.apiKey && cfg.projectId && cfg.appId);

export type SyncStatus = 'local' | 'sem-login' | 'sem-familia' | 'conectando' | 'sincronizado' | 'offline' | 'erro';
export interface SyncInfo { status: SyncStatus; email?: string; familyId?: string; members?: string[]; error?: string; invite?: { code: string; until: string } }

let info: SyncInfo = { status: firebaseConfigured ? 'conectando' : 'local' };
const infoListeners = new Set<() => void>();
const setInfo = (p: Partial<SyncInfo>) => { info = { ...info, ...p }; infoListeners.forEach((l) => l()); };
export const getSyncInfo = () => info;
export const subscribeSync = (l: () => void) => { infoListeners.add(l); return () => infoListeners.delete(l); };

let app: FirebaseApp, auth: Auth, db: Firestore;
let user: User | null = null;
let unsubs: Unsubscribe[] = [];

// Coleções sincronizadas (cada registro vira um documento). Distâncias e tema ficam em cada aparelho.
const COLS = ['items', 'stores', 'prices'] as const;
type Col = (typeof COLS)[number];
const CONFIG_KEYS = ['settings', 'home', 'storesSource', 'archive'] as const;

const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
let baseline: Partial<Record<Col | 'config', Map<string, string> | string>> = {};
let applyingRemote = false;
let pending: ReturnType<typeof setTimeout> | null = null;

function configOf(s: FamilyData) {
  const c: Record<string, unknown> = {};
  for (const k of CONFIG_KEYS) c[k] = s[k] ?? null;
  return c;
}

/** Grava no Firestore só o que mudou desde a última versão conhecida. */
async function flush() {
  pending = null;
  if (!info.familyId || applyingRemote) return;
  const s = getState();
  const fid = info.familyId;
  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  for (const c of COLS) {
    const base = baseline[c] as Map<string, string> | undefined;
    if (!base) continue; // ainda não recebeu a versão da nuvem
    const now = new Map((s[c] as Array<{ id: string }>).map((x) => [x.id, JSON.stringify(clean(x))]));
    for (const [id, json] of now) if (base.get(id) !== json) ops.push((b) => b.set(doc(db, 'families', fid, c, id), JSON.parse(json)));
    for (const id of base.keys()) if (!now.has(id)) ops.push((b) => b.delete(doc(db, 'families', fid, c, id)));
    baseline[c] = now;
  }
  if (typeof baseline.config === 'string') {
    const cj = JSON.stringify(clean(configOf(s)));
    if (cj !== baseline.config) { ops.push((b) => b.set(doc(db, 'families', fid, 'meta', 'config'), JSON.parse(cj))); baseline.config = cj; }
  }
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => op(b));
    b.commit().catch((e) => setInfo({ status: 'erro', error: String(e?.message ?? e) }));
  }
}

function listen(fid: string) {
  unsubs.forEach((u) => u()); unsubs = []; baseline = {};
  setInfo({ status: 'conectando', familyId: fid });
  unsubs.push(onSnapshot(doc(db, 'families', fid), (d) => {
    const data = d.data();
    setInfo({ members: data ? Object.values(data.memberEmails ?? {}) as string[] : [] });
  }, (e) => setInfo({ status: 'erro', error: e.message })));
  for (const c of COLS) {
    unsubs.push(onSnapshot(collection(db, 'families', fid, c), { includeMetadataChanges: true }, (snap) => {
      const arr = snap.docs.map((d) => d.data());
      applyingRemote = true;
      setState((s) => ({ ...s, [c]: arr } as FamilyData));
      applyingRemote = false;
      baseline[c] = new Map(arr.map((x) => [x.id as string, JSON.stringify(clean(x))]));
      setInfo({ status: snap.metadata.fromCache && !navigator.onLine ? 'offline' : 'sincronizado' });
    }, (e) => setInfo({ status: 'erro', error: e.message })));
  }
  unsubs.push(onSnapshot(doc(db, 'families', fid, 'meta', 'config'), (d) => {
    const c = d.data();
    if (c) {
      applyingRemote = true;
      setState((s) => {
        const n = { ...s } as Record<string, unknown>;
        for (const k of CONFIG_KEYS) if (c[k] !== undefined && c[k] !== null) n[k] = c[k];
        if (JSON.stringify(c.home) !== JSON.stringify(s.home)) n.travelKey = '';
        return n as unknown as FamilyData;
      });
      applyingRemote = false;
    }
    baseline.config = JSON.stringify(clean(configOf(getState())));
  }));
}

export function initSync() {
  if (!firebaseConfigured || app) return;
  app = initializeApp(cfg as Required<typeof cfg>);
  auth = getAuth(app);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (import.meta.env.VITE_USE_EMULATORS === '1') {
    // só para testes automáticos
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  subscribe(() => { if (!applyingRemote && info.familyId) { if (pending) clearTimeout(pending); pending = setTimeout(flush, 400); } });
  window.addEventListener('online', () => info.familyId && setInfo({ status: 'sincronizado' }));
  window.addEventListener('offline', () => info.familyId && setInfo({ status: 'offline' }));
  onAuthStateChanged(auth, async (u) => {
    user = u;
    unsubs.forEach((x) => x()); unsubs = [];
    if (!u) return setInfo({ status: 'sem-login', email: undefined, familyId: undefined, members: undefined });
    setInfo({ status: 'conectando', email: u.email ?? undefined });
    try {
      const me = await getDoc(doc(db, 'users', u.uid));
      const fid = me.data()?.familyId as string | undefined;
      if (fid) listen(fid); else setInfo({ status: 'sem-familia', familyId: undefined });
    } catch (e: any) {
      setInfo({ status: 'erro', error: e?.message });
    }
  });
}

const msg = (e: any) => {
  const c = String(e?.code ?? '');
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'E-mail ou senha incorretos.';
  if (c.includes('email-already-in-use')) return 'Esse e-mail já tem conta. Use "Entrar".';
  if (c.includes('weak-password')) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (c.includes('invalid-email')) return 'E-mail inválido.';
  if (c.includes('network')) return 'Sem internet agora.';
  if (c.includes('permission-denied')) return 'Sem permissão. Confira o código ou peça um novo.';
  return e?.message ?? 'Algo deu errado.';
};

export async function entrar(email: string, senha: string, criar: boolean) {
  try {
    if (criar) await createUserWithEmailAndPassword(auth, email.trim(), senha);
    else await signInWithEmailAndPassword(auth, email.trim(), senha);
  } catch (e) { throw new Error(msg(e)); }
}
export async function esqueciSenha(email: string) {
  try { await sendPasswordResetEmail(auth, email.trim()); } catch (e) { throw new Error(msg(e)); }
}
export async function sair() { await signOut(auth); }

/** Cria a família e envia para a nuvem o que está neste aparelho. */
export async function criarFamilia() {
  if (!user) throw new Error('Entre primeiro.');
  const ref = doc(collection(db, 'families'));
  try {
    await setDoc(ref, { members: [user.uid], memberEmails: { [user.uid]: user.email }, createdAt: serverTimestamp() });
    const s = getState();
    const writes: Array<[string[], unknown]> = [];
    for (const c of COLS) for (const x of s[c] as Array<{ id: string }>) writes.push([[c, x.id], clean(x)]);
    writes.push([['meta', 'config'], clean(configOf(s))]);
    for (let i = 0; i < writes.length; i += 400) {
      const b = writeBatch(db);
      for (const [path, data] of writes.slice(i, i + 400)) b.set(doc(db, 'families', ref.id, ...path), data as object);
      await b.commit();
    }
    await setDoc(doc(db, 'users', user.uid), { familyId: ref.id });
    listen(ref.id);
  } catch (e) { throw new Error(msg(e)); }
}

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export async function gerarConvite() {
  if (!user || !info.familyId) throw new Error('Crie a família primeiro.');
  const rnd = crypto.getRandomValues(new Uint32Array(8));
  const code = Array.from(rnd, (n) => ALPHA[n % ALPHA.length]).join('');
  const until = new Date(Date.now() + 7 * 86400000);
  try {
    await setDoc(doc(db, 'invites', code), { familyId: info.familyId, createdBy: user.uid, expiresAt: Timestamp.fromDate(until) });
  } catch (e) { throw new Error(msg(e)); }
  setInfo({ invite: { code, until: until.toLocaleDateString('pt-BR') } });
}

/** Entra na família de outra pessoa com o código. A lista deste aparelho é trocada pela da família. */
export async function entrarComCodigo(codeRaw: string) {
  if (!user) throw new Error('Entre primeiro.');
  const code = codeRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  try {
    const inv = await getDoc(doc(db, 'invites', code));
    if (!inv.exists()) throw new Error('Código não encontrado.');
    if (inv.data().usedBy) throw new Error('Esse código já foi usado. Peça um novo.');
    const fid = inv.data().familyId as string;
    const b = writeBatch(db);
    b.update(doc(db, 'families', fid), { members: arrayUnion(user.uid), [`memberEmails.${user.uid}`]: user.email, joinCode: code });
    b.update(doc(db, 'invites', code), { usedBy: user.uid });
    await b.commit();
    await setDoc(doc(db, 'users', user.uid), { familyId: fid });
    listen(fid);
  } catch (e: any) { throw new Error(e?.code ? msg(e) : e?.message ?? msg(e)); }
}
