# Compra Certa

App da família para a compra do mês. Ele diz **onde ir, em que dia e com qual lista**, para gastar menos.

## Situação (fase 1a)
- Telas: Início (plano), Lista do mês, Preços, Local e mercados, Ajustes.
- Local por CEP (ViaCEP/BrasilAPI), endereço ou GPS (Nominatim). Mercados pelo OpenStreetMap (Overpass, com Nominatim de reserva). Distância de carro pelo OSRM.
- Cálculo do plano em código, com testes automáticos (`src/core`): uma ida, dois mercados na mesma saída, duas idas em até 3 dias e pedido por app de entrega (iFood), em todos os dias possíveis dos próximos 14 dias.
- Os dados ficam no próprio aparelho. A sincronização entre os dois celulares entra na fase 1b (Firebase).

## Sincronização (fase 1b)
- Firebase gratuito (Spark): login com e-mail e senha, Firestore com cópia offline em cada aparelho.
- Os dados ficam separados por família (`families/{id}`). Para entrar numa família, é preciso um convite de 8 letras, que vale uma vez só por 7 dias.
- As regras de segurança estão em `firestore.rules`. Testes com os emuladores oficiais:
  ```bash
  npx firebase-tools emulators:start --only auth,firestore --project demo-compra-certa
  node tests/regras.cjs     # intruso não lê, não grava, não entra
  ```

## Comandos
```bash
npm install
npm test          # testes do cálculo
npm run dev       # abrir no navegador
npm run build     # versão para publicar
```

## Regras que o código garante
- Compara por kg, litro ou unidade, e nunca mistura itens diferentes.
- Oferta só vale se estiver válida no **dia da ida**. Atacado só com a quantidade mínima, e o limite por cliente é respeitado.
- Preço com cartão da loja é ignorado por padrão, mas o app avisa.
- Item sem preço nunca deixa um mercado "mais barato": conta pelo maior preço conhecido, mais o custo de uma parada extra, e só para comparar (nunca aparece como preço).
- A segunda parada ou ida só é recomendada se a economia líquida passar do mínimo (padrão R$ 30).
- Cobertura abaixo de 70% gera o aviso "recomendação fraca".

Os prints de teste ficam fora do repositório, porque mostram o endereço usado no teste.

## Preços automáticos (coletor diário)

Todo dia às 06:17 (Brasília), o GitHub Actions roda `coletor/index.mjs` (workflow **Coletar preços**), de graça:

- **Atacadão e Prezunic**: busca pública de produtos dos sites, regionalizada pelo CEP de `coletor/config.json`.
- **Assaí** (loja de `assaiLoja`) e **Guanabara**: fotos do encarte lidas pelo Gemini (plano gratuito). Precisa do segredo
  `GEMINI_API_KEY` em Settings → Secrets and variables → Actions. Cada página é lida uma vez só (cache em `coletor/cache/`).
- Respeita o robots.txt (10 s entre acessos onde é pedido). Não usa login, carrinho nem área bloqueada.
- O resultado vai para `public/dados/precos.json`, que o app baixa ao abrir. A IA só transcreve o encarte;
  a escolha do produto, os tamanhos e as contas são feitos por código com testes (`coletor/__tests__`).
- Rodar na mão: `node coletor/index.mjs` (ou `node coletor/index.mjs atacadao` para uma rede só).
