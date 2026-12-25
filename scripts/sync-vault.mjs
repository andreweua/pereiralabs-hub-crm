#!/usr/bin/env node
/**
 * PereiraLabs Hub CRM — Sincronizador CLI de Credenciais (Local & SSH)
 *
 * Lê variáveis de um arquivo .env local ou diretamente de um servidor remoto via SSH
 * (em memória, sem salvar o .env remoto em disco) e faz upsert na tabela
 * `public.projeto_credenciais` no Supabase.
 *
 * Exemplos:
 *   Local:
 *     npm run sync:vault -- --file ./.env --project "PereiraLabs Hub" --unit pereiralabs --env production
 *
 *   SSH (VPS):
 *     npm run sync:vault -- --ssh root@123.45.67.89 --remote-path /var/www/app/.env --project "VPS Prod" --unit pereiralabs --env production
 *
 *   Pré-visualização sem gravar:
 *     npm run sync:vault -- --file ./.env --project "Teste" --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import readline from 'node:readline';
import { createClient } from '@supabase/supabase-js';

function loadLocalDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const content = fs.readFileSync(envPath, 'utf8');
  const vars = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    vars[k] = v;
  }
  return vars;
}

function parseArgs(argv) {
  const args = {
    unit: 'pereiralabs',
    env: 'production',
    port: '22',
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--dry-run') args.dryRun = true;
    else if (flag === '--file') args.file = argv[++i];
    else if (flag === '--ssh') args.ssh = argv[++i];
    else if (flag === '--remote-path') args.remotePath = argv[++i];
    else if (flag === '--port') args.port = argv[++i];
    else if (flag === '--identity' || flag === '-i') args.identity = argv[++i];
    else if (flag === '--project') args.project = argv[++i];
    else if (flag === '--unit') args.unit = argv[++i];
    else if (flag === '--env') args.env = argv[++i];
    else if (flag === '--description') args.description = argv[++i];
    else if (flag === '--email') args.email = argv[++i];
    else if (flag === '--password') args.password = argv[++i];
  }
  return args;
}

function detectService(keyName) {
  const k = keyName.toUpperCase();
  if (k.includes('SUPABASE')) return 'Supabase';
  if (k.includes('OPENAI') || k.includes('GPT')) return 'OpenAI';
  if (k.includes('GEMINI') || k.includes('GCP') || k.includes('GOOGLE')) return 'Google Cloud';
  if (k.includes('ZAPI') || k.includes('WHATSAPP')) return 'Z-API WhatsApp';
  if (k.includes('STRIPE')) return 'Stripe';
  if (k.includes('STONE') || k.includes('TON')) return 'Stone Ton';
  if (k.includes('N8N')) return 'n8n';
  if (k.includes('GITHUB') || k.includes('GH_')) return 'GitHub';
  if (k.includes('AWS')) return 'AWS';
  return 'Outro';
}

function parseEnvContent(rawText) {
  const items = [];
  const seen = new Map();

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = cleaned.indexOf('=');
    if (eq <= 0) continue;

    const key = cleaned.slice(0, eq).trim().toUpperCase();
    let value = cleaned.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!key || !value || !/^[A-Z_][A-Z0-9_]*$/.test(key)) continue;

    const entry = { key, value, service: detectService(key) };
    if (seen.has(key)) items[seen.get(key)] = entry;
    else {
      seen.set(key, items.length);
      items.push(entry);
    }
  }

  return items;
}

function promptInput(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function printHelp() {
  console.log(`
PereiraLabs Hub CRM — Sync Vault CLI (Local & SSH)

Uso:
  Local:
    npm run sync:vault -- --file <caminho/.env> --project "<Nome>" [--unit pereiralabs] [--env production]

  SSH (VPS):
    npm run sync:vault -- --ssh <user@host> --remote-path </caminho/.env> --project "<Nome>" [--port 22] [--identity ~/.ssh/id_ed25519]

Opções:
  --unit        Unidade (pereiralabs | ton | films | drone | holding) [padrão: pereiralabs]
  --env         Ambiente (production | staging | development) [padrão: production]
  --description Descrição padrão das chaves importadas
  --dry-run     Apenas lista as chaves detectadas sem gravar no Supabase
  --email       E-mail do usuário Supabase Auth (ou env SUPABASE_EMAIL)
  --password    Senha do usuário Supabase Auth (ou env SUPABASE_PASSWORD)

Dica: se SUPABASE_SERVICE_ROLE_KEY estiver definida no ambiente local, o script não precisa pedir login.
`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help || (!args.file && !args.ssh)) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }

  if (!args.project) {
    console.error('Erro: informe o nome do projeto com --project "<Nome do Projeto>".');
    process.exit(1);
  }

  if (args.ssh && !args.remotePath) {
    console.error('Erro: no modo --ssh informe o caminho remoto com --remote-path /caminho/.env.');
    process.exit(1);
  }

  // 1. Ler conteúdo do .env (local ou remoto via SSH)
  let rawEnv = '';
  let sourceLabel = '';

  if (args.ssh) {
    sourceLabel = `ssh://${args.ssh}:${args.port}${args.remotePath}`;
    console.log(`[SSH] Lendo ${sourceLabel} diretamente em memória...`);
    const sshArgs = ['-p', String(args.port)];
    if (args.identity) sshArgs.push('-i', args.identity);
    // Evita shell injection passando caminho entre aspas simples escapadas
    const safeRemotePath = `'${args.remotePath.replace(/'/g, `'\\''`)}'`;
    sshArgs.push(args.ssh, `cat ${safeRemotePath}`);

    try {
      rawEnv = execFileSync('ssh', sshArgs, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });
    } catch (err) {
      console.error('Falha ao ler arquivo remoto via SSH:', err.message);
      process.exit(1);
    }
  } else {
    const resolved = path.resolve(args.file);
    sourceLabel = resolved;
    if (!fs.existsSync(resolved)) {
      console.error(`Arquivo não encontrado: ${resolved}`);
      process.exit(1);
    }
    rawEnv = fs.readFileSync(resolved, 'utf8');
  }

  const parsed = parseEnvContent(rawEnv);
  if (parsed.length === 0) {
    console.warn('Nenhuma variável CHAVE=valor válida encontrada.');
    process.exit(0);
  }

  console.log(`\nEncontradas ${parsed.length} chaves em ${sourceLabel}:`);
  for (const item of parsed) {
    console.log(`  - ${item.key} (${item.service})`);
  }

  if (args.dryRun) {
    console.log('\n[--dry-run] Nenhuma alteração foi enviada ao Supabase.');
    process.exit(0);
  }

  // 2. Carregar URL/Key do Supabase a partir do .env local do CRM ou env do sistema
  const localEnv = loadLocalDotEnv(path.resolve(process.cwd(), '.env'));
  const supabaseUrl =
    process.env.VITE_SUPABASE_URL ||
    localEnv.VITE_SUPABASE_URL ||
    'https://ibbaflwmwzovdfedohvf.supabase.co';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || localEnv.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    localEnv.VITE_SUPABASE_ANON_KEY ||
    'sb_publishable_WKOiacRDBZVP9WoKH0agng_r-V3IqmX';

  const supabase = createClient(supabaseUrl, serviceRoleKey || anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 3. Autenticar via Supabase Auth se não houver service_role
  if (!serviceRoleKey) {
    const email = args.email || process.env.SUPABASE_EMAIL || (await promptInput('\nE-mail Supabase Auth: '));
    const password = args.password || process.env.SUPABASE_PASSWORD || (await promptInput('Senha Supabase Auth: '));

    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError) {
      console.error('Falha na autenticação Supabase:', authError.message);
      process.exit(1);
    }
    console.log('Autenticado no Supabase Auth com sucesso.');
  }

  // 4. Montar payload e fazer upsert
  const records = parsed.map((item) => ({
    projeto_nome: args.project,
    servico: item.service,
    unidade: args.unit,
    ambiente: args.env,
    chave_identificador: item.key,
    segredo_valor: item.value,
    descricao: args.description || `Sincronizado via CLI (${args.ssh ? 'SSH' : 'Local'})`,
    criado_por: 'Andrew Pereira (CLI)',
  }));

  const { data, error } = await supabase
    .from('projeto_credenciais')
    .upsert(records, { onConflict: 'projeto_nome,ambiente,chave_identificador' })
    .select('id, chave_identificador');

  if (error) {
    console.error('\nErro ao gravar no Supabase:', error.message);
    if (error.message.includes('unique') || error.message.includes('constraint')) {
      console.error(
        'Dica: execute o supabase-schema.sql atualizado no SQL Editor do Supabase para criar o índice único idx_projeto_credenciais_unique_key.'
      );
    }
    process.exit(1);
  }

  console.log(`\nSucesso! ${data?.length || records.length} credenciais sincronizadas no Cofre RLS (${args.project} / ${args.env}).`);
}

main();
