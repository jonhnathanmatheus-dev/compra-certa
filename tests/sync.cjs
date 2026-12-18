const { chromium, devices } = require('playwright');
const URL = 'http://localhost:4174/#ajustes';
const OUT = require('path').resolve(__dirname, '../docs/telas');
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const mk = async () => { const c = await b.newContext({ ...devices['iPhone 13'], locale: 'pt-BR' }); const p = await c.newPage(); p.on('pageerror', (e) => console.log('ERRO PÁGINA', String(e))); return [c, p]; };
  const [cj, john] = await mk();
  const [cb, bia] = await mk();
  const conta = async (p, email) => {
    await p.goto(URL);
    await p.waitForSelector('text=Não conectado');
    await p.getByLabel('E-mail').fill(email);
    await p.getByLabel('Senha').fill('senha-teste-123');
    await p.getByRole('button', { name: 'Criar conta' }).click();
    await p.waitForSelector('text=Conectado, sem família', { timeout: 15000 });
  };
  await conta(john, 'john@teste.local');
  await john.getByRole('button', { name: /Criar nossa família/ }).click();
  await john.waitForSelector('text=Sincronizado', { timeout: 20000 });
  ok(true, 'John criou a família e enviou a lista');
  await john.getByRole('button', { name: 'Convidar alguém da família' }).click();
  const code = (await john.locator('.alert strong').innerText()).trim();
  ok(/^[A-Z2-9]{8}$/.test(code), 'código de convite gerado: ' + code);
  await john.screenshot({ path: `${OUT}/09-familia-convite.png` });

  await conta(bia, 'bianca@teste.local');
  await bia.getByPlaceholder('Código do convite').fill(code);
  await bia.getByRole('button', { name: 'Entrar', exact: true }).click();
  await bia.waitForSelector('text=Sincronizado', { timeout: 20000 });
  await bia.waitForSelector('text=john@teste.local', { timeout: 10000 });
  ok(true, 'Bianca entrou com o código e vê a família');

  // Bianca marca urgente; John vê
  await bia.locator('.nav button', { hasText: 'Lista' }).click();
  const t0 = Date.now();
  await bia.locator('.item', { hasText: 'Fubá' }).click();
  await bia.getByRole('switch', { name: 'Urgente' }).click();
  await bia.getByRole('button', { name: 'Salvar', exact: true }).click();
  await john.locator('.nav button', { hasText: 'Lista' }).click();
  await john.locator('.item', { hasText: 'Fubá' }).locator('.badge', { hasText: 'URGENTE' }).waitFor({ timeout: 15000 });
  ok(true, `John viu o "urgente" da Bianca em ${Date.now() - t0} ms`);

  // John desmarca o quadradinho; Bianca vê
  await john.locator('.item', { hasText: 'Cenoura' }).getByRole('checkbox').click();
  await bia.waitForFunction(() => [...document.querySelectorAll('.item')].some((e) => e.textContent.includes('Cenoura') && e.querySelector('.check:not(.on)')), null, { timeout: 15000 });
  ok(true, 'Bianca viu o John desmarcar a cenoura');

  // Bianca sem internet: muda, volta, John recebe
  await cb.setOffline(true);
  await bia.locator('.item', { hasText: 'Alho' }).getByRole('checkbox').click();
  await bia.waitForTimeout(1500);
  await cb.setOffline(false);
  await john.waitForFunction(() => [...document.querySelectorAll('.item')].some((e) => e.textContent.includes('Alho') && e.querySelector('.check:not(.on)')), null, { timeout: 30000 });
  ok(true, 'mudança feita sem internet chegou ao John quando a internet voltou');

  // Novo item criado pelo John aparece para a Bianca
  await john.getByPlaceholder('Buscar ou adicionar item').fill('Café em cápsula');
  await john.getByRole('button', { name: 'Novo item' }).click();
  await john.getByRole('button', { name: 'Salvar', exact: true }).click();
  await john.getByPlaceholder('Buscar ou adicionar item').fill('');
  await bia.locator('.item', { hasText: 'Café em cápsula' }).waitFor({ timeout: 15000 });
  ok(true, 'item novo do John apareceu para a Bianca');
  await bia.screenshot({ path: `${OUT}/10-lista-sincronizada.png` });

  console.log('FAMILY_CODE=' + code);
  await b.close();
})().catch((e) => { console.error('FALHA', e.message); process.exit(1); });
