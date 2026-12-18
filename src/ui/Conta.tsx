import { useState, useSyncExternalStore } from 'react';
import { criarFamilia, entrar, entrarComCodigo, esqueciSenha, firebaseConfigured, gerarConvite, getSyncInfo, sair, subscribeSync } from '../sync/firebase';
import { Field } from './common';

export const useSync = () => useSyncExternalStore(subscribeSync, getSyncInfo);

const LABEL: Record<string, string> = {
  local: 'Só neste aparelho', 'sem-login': 'Não conectado', 'sem-familia': 'Conectado, sem família', conectando: 'Conectando…',
  sincronizado: 'Sincronizado', offline: 'Sem internet: salva e envia depois', erro: 'Erro na sincronização',
};
export const syncLabel = (s: string) => LABEL[s] ?? s;

export function Conta() {
  const si = useSync();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const run = async (fn: () => Promise<void>, done?: string) => {
    setErr(''); setOk(''); setBusy(true);
    try { await fn(); if (done) setOk(done); } catch (e: any) { setErr(e?.message ?? 'Algo deu errado.'); } finally { setBusy(false); }
  };

  return (
    <div className="card">
      <div className="row">
        <h2 className="grow" style={{ margin: 0 }}>Família e sincronização</h2>
        <span className={`chip ${si.status === 'sincronizado' ? 'on' : si.status === 'erro' ? 'warn' : ''}`}>{syncLabel(si.status)}</span>
      </div>

      {!firebaseConfigured && (
        <p className="small muted">A sincronização entre os dois celulares liga assim que o projeto gratuito do Firebase for criado. Até lá, os dados ficam neste aparelho.</p>
      )}

      {si.status === 'sem-login' && (
        <div style={{ marginTop: 12 }}>
          <Field label="E-mail"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Senha"><input className="input" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></Field>
          <div className="row">
            <button className="btn grow" disabled={busy} onClick={() => run(() => entrar(email, senha, false))}>Entrar</button>
            <button className="btn ghost grow" disabled={busy} onClick={() => run(() => entrar(email, senha, true))}>Criar conta</button>
          </div>
          <button className="btn ghost block small" style={{ marginTop: 10, minHeight: 40 }} disabled={busy || !email} onClick={() => run(() => esqueciSenha(email), 'Enviamos um e-mail para trocar a senha.')}>Esqueci a senha</button>
        </div>
      )}

      {si.status === 'sem-familia' && (
        <div style={{ marginTop: 12 }} className="stack">
          <p className="small" style={{ margin: 0 }}>Conectado como <strong>{si.email}</strong>.</p>
          <button className="btn block" disabled={busy} onClick={() => run(criarFamilia)}>Criar nossa família (envia a lista deste celular)</button>
          <p className="small muted" style={{ margin: '14px 0 0' }}>Ou entre na família de quem já criou:</p>
          <div className="row">
            <input className="input grow" placeholder="Código do convite" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" />
            <button className="btn" disabled={busy || code.trim().length < 6} onClick={() => run(() => entrarComCodigo(code))}>Entrar</button>
          </div>
          <button className="btn ghost block small" style={{ minHeight: 40 }} onClick={() => run(sair)}>Sair da conta</button>
        </div>
      )}

      {si.familyId && (
        <div style={{ marginTop: 12 }} className="stack">
          <p className="small" style={{ margin: 0 }}>Conectado como <strong>{si.email}</strong>.</p>
          {si.members && <p className="small muted" style={{ margin: 0 }}>Na família: {si.members.join(', ')}</p>}
          {si.invite ? (
            <div className="alert" style={{ background: 'var(--brand-soft)', color: 'var(--text)' }}>
              Código para a outra pessoa entrar: <strong style={{ fontSize: 22, letterSpacing: '.12em', display: 'block', margin: '6px 0' }}>{si.invite.code}</strong>
              Vale até {si.invite.until}. No celular dela: Ajustes → criar conta → “Entrar” com este código.
            </div>
          ) : (
            <button className="btn ghost block" disabled={busy} onClick={() => run(gerarConvite)}>Convidar alguém da família</button>
          )}
          <button className="btn ghost block small" style={{ minHeight: 40 }} onClick={() => run(sair)}>Sair da conta</button>
        </div>
      )}

      {si.error && si.status === 'erro' && <div className="alert urgent">{si.error}</div>}
      {err && <div className="alert urgent">{err}</div>}
      {ok && <div className="small muted" style={{ marginTop: 8 }}>{ok}</div>}
    </div>
  );
}
