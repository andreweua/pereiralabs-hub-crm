import React, { useState, useMemo } from 'react';
import { 
  KeyRound, 
  Eye, 
  EyeOff, 
  Copy, 
  Check, 
  ShieldAlert, 
  ShieldCheck, 
  Plus, 
  Search, 
  Trash2,
  Lock,
  Upload,
  FileCode2,
  Terminal
} from 'lucide-react';

function detectServiceFromKey(keyName) {
  const k = keyName.toUpperCase();
  if (k.includes('KEYSTORE') || k.includes('ANDROID') || k.includes('JKS')) return 'Google Play / Android';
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

const VALID_ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]*$/;
const BINARY_KEYSTORE_EXT = /\.(keystore|jks|p12|pfx|cer|der)$/i;

function parseEnvContent(rawText) {
  if (!rawText) return [];
  const parsed = [];
  const seen = new Map();

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIdx = cleaned.indexOf('=');
    if (eqIdx <= 0) continue;

    const key = cleaned.slice(0, eqIdx).trim().toUpperCase();
    let value = cleaned.slice(eqIdx + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!key || !value || !VALID_ENV_KEY_REGEX.test(key)) continue;

    const item = {
      chave_identificador: key,
      segredo_valor: value,
      servico: detectServiceFromKey(key),
    };

    if (seen.has(key)) {
      parsed[seen.get(key)] = item;
    } else {
      seen.set(key, parsed.length);
      parsed.push(item);
    }
  }

  return parsed;
}

export default function SecretsVault({ 
  secrets, 
  activeUnit, 
  onSaveSecret, 
  onBulkSaveSecrets,
  onDeleteSecret,
  currentUser
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [revealedIds, setRevealedIds] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const [newSecret, setNewSecret] = useState({
    projeto_nome: '',
    servico: 'Supabase',
    unidade: 'pereiralabs',
    ambiente: 'production',
    chave_identificador: '',
    segredo_valor: '',
    descricao: '',
  });

  const [importForm, setImportForm] = useState({
    projeto_nome: '',
    unidade: 'pereiralabs',
    ambiente: 'production',
    descricao: 'Importado em lote via .env',
    rawEnv: '',
  });

  const parsedEnvKeys = useMemo(
    () => parseEnvContent(importForm.rawEnv),
    [importForm.rawEnv]
  );

  const isMaster = !currentUser?.role || currentUser.role.toLowerCase().includes('master');

  if (!isMaster) {
    return (
      <div className="bg-slate-900/60 border border-rose-900/60 rounded-2xl p-10 text-center max-w-2xl mx-auto my-8 space-y-4">
        <div className="inline-flex p-4 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/30">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-bold text-white">Acesso Bloqueado por Row Level Security (RLS)</h2>
        <p className="text-xs text-slate-400 leading-relaxed">
          O Cofre de Credenciais (<code className="text-cyan-300">projeto_credenciais</code>) é restrito exclusivamente ao papel{' '}
          <strong className="text-white">Master / Superadmin</strong>. Seu perfil atual é{' '}
          <span className="text-amber-400 font-semibold">{currentUser?.role}</span>.
        </p>
      </div>
    );
  }

  const toggleReveal = (id) => {
    setRevealedIds(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId(null);
    }, 2000);
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!newSecret.projeto_nome || !newSecret.chave_identificador || !newSecret.segredo_valor) {
      alert('Preencha os campos obrigatórios.');
      return;
    }
    onSaveSecret(newSecret);
    setNewSecret({
      projeto_nome: '',
      servico: 'Supabase',
      unidade: 'pereiralabs',
      ambiente: 'production',
      chave_identificador: '',
      segredo_valor: '',
      descricao: '',
    });
    setIsModalOpen(false);
  };

  const handleEnvFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Arquivos binários (ex: release.keystore, .jks, .p12) são convertidos automaticamente para Base64
    if (BINARY_KEYSTORE_EXT.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        const safeKeyName =
          file.name
            .replace(/[^a-zA-Z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .toUpperCase() + '_BASE64';

        setImportForm((prev) => ({
          ...prev,
          rawEnv: `${safeKeyName}=${base64}`,
          descricao: `Arquivo binário ${file.name} codificado em Base64`,
          projeto_nome: prev.projeto_nome || file.name.replace(/\.[^.]+$/, '') || 'Android Release',
        }));
      };
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (content.includes('\u0000') || content.includes('\uFFFD')) {
        alert(
          'Arquivo binário detectado. Para certificados/keystores (.keystore, .jks, .p12), renomeie com a extensão correta para conversão automática em Base64.'
        );
        return;
      }
      setImportForm((prev) => ({
        ...prev,
        rawEnv: content,
        projeto_nome: prev.projeto_nome || file.name.replace(/^\.env\.?/, '') || 'Projeto Importado',
      }));
    };
    reader.readAsText(file);
  };

  const handleBulkImportSubmit = async (e) => {
    e.preventDefault();
    if (!importForm.projeto_nome.trim()) {
      alert('Informe o nome do projeto para agrupar as chaves.');
      return;
    }
    if (parsedEnvKeys.length === 0) {
      alert('Nenhuma variável válida (CHAVE=valor) encontrada no conteúdo.');
      return;
    }

    setIsImporting(true);
    try {
      const payload = parsedEnvKeys.map((item) => ({
        projeto_nome: importForm.projeto_nome.trim(),
        servico: item.servico,
        unidade: importForm.unidade,
        ambiente: importForm.ambiente,
        chave_identificador: item.chave_identificador,
        segredo_valor: item.segredo_valor,
        descricao: importForm.descricao.trim() || 'Importado em lote via .env',
        criado_por: currentUser?.name || 'Andrew Pereira',
      }));

      if (onBulkSaveSecrets) {
        await onBulkSaveSecrets(payload);
      } else {
        for (const item of payload) {
          await onSaveSecret(item);
        }
      }

      setImportForm({
        projeto_nome: '',
        unidade: 'pereiralabs',
        ambiente: 'production',
        descricao: 'Importado em lote via .env',
        rawEnv: '',
      });
      setIsImportModalOpen(false);
    } finally {
      setIsImporting(false);
    }
  };

  const filteredSecrets = secrets.filter((s) => {
    const matchUnit = activeUnit === 'todas' || s.unidade === activeUnit;
    const search = searchTerm.toLowerCase();
    const matchSearch =
      s.projeto_nome.toLowerCase().includes(search) ||
      s.servico.toLowerCase().includes(search) ||
      s.chave_identificador.toLowerCase().includes(search);
    return matchUnit && matchSearch;
  });

  return (
    <div className="space-y-6">
      {/* Banner de Segurança RLS Master */}
      <div className="bg-gradient-to-r from-cyan-950/40 via-slate-900 to-indigo-950/40 p-5 rounded-2xl border border-cyan-800/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Cofre de Segredos &amp; API Keys</h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> RLS Ativo
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Tabela <code className="text-cyan-300">projeto_credenciais</code> protegida por Row Level Security. Suporta importação de <code className="text-slate-300">.env</code> em lote e sync via CLI/SSH.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold border border-cyan-800/60 transition-all"
          >
            <Upload className="w-4 h-4" />
            Importar .env
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold shadow-md shadow-cyan-500/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            Nova Chave / Segredo
          </button>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por projeto, serviço ou nome da chave..."
            className="w-full bg-slate-950/80 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
          />
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300">
            <Terminal className="w-3.5 h-3.5 text-cyan-400" />
            npm run sync:vault -- --ssh user@vps --remote-path /app/.env
          </span>
          <span>
            Total: <strong className="text-white">{filteredSecrets.length}</strong>
          </span>
        </div>
      </div>

      {/* Grid de Credenciais */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredSecrets.map((secret) => {
          const isRevealed = !!revealedIds[secret.id];
          const isCopied = copiedId === secret.id;

          return (
            <div
              key={secret.id}
              className="bg-[#111827]/90 rounded-2xl border border-slate-800 p-5 space-y-4 hover:border-cyan-500/30 transition-all shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-slate-800 text-cyan-400 border border-slate-700">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">{secret.projeto_nome}</h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] text-slate-400 font-medium">{secret.servico}</span>
                      <span className="text-slate-600">•</span>
                      <span className="text-[10px] font-mono px-2 py-0.2 rounded bg-slate-800 text-slate-300">
                        {secret.ambiente}
                      </span>
                      <span className="text-slate-600">•</span>
                      <span className="text-[10px] uppercase font-bold text-cyan-400">
                        {secret.unidade}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => onDeleteSecret(secret.id)}
                  title="Excluir Credencial"
                  className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Identificador da Chave */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Identificador da Variável (KEY NAME)
                </label>
                <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 font-mono text-xs text-cyan-300 flex items-center justify-between">
                  <span className="truncate">{secret.chave_identificador}</span>
                  <button
                    onClick={() => handleCopy(`id-${secret.id}`, secret.chave_identificador)}
                    className="text-slate-400 hover:text-white text-[11px] ml-2"
                    title="Copiar nome da variável"
                  >
                    {copiedId === `id-${secret.id}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Valor Mascarado / Revelado */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-400">
                    Valor Secreto (SECRET VALUE)
                  </label>
                  <span className="text-[10px] text-slate-500">Criptografado em repouso</span>
                </div>
                <div className="relative flex items-center">
                  <div className="w-full bg-slate-950 px-3.5 py-2.5 rounded-xl border border-slate-800 font-mono text-xs text-slate-200 tracking-wider truncate pr-24">
                    {isRevealed ? secret.segredo_valor : '••••••••••••••••••••••••••••••••••••••••'}
                  </div>

                  <div className="absolute right-2 flex items-center gap-1">
                    <button
                      onClick={() => toggleReveal(secret.id)}
                      title={isRevealed ? 'Ocultar Valor' : 'Revelar Valor'}
                      className="p-1.5 text-slate-400 hover:text-cyan-400 rounded hover:bg-slate-800 transition-colors"
                    >
                      {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>

                    <button
                      onClick={() => handleCopy(secret.id, secret.segredo_valor)}
                      title="Copiar Chave Secreta"
                      className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition-all ${
                        isCopied 
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' 
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {secret.descricao && (
                <p className="text-xs text-slate-400 bg-slate-950/40 p-2.5 rounded-xl border border-slate-800/60">
                  {secret.descricao}
                </p>
              )}
            </div>
          );
        })}

        {filteredSecrets.length === 0 && (
          <div className="col-span-full p-12 text-center bg-slate-900/40 rounded-2xl border border-dashed border-slate-800 text-slate-500">
            Nenhuma credencial encontrada para o filtro atual.
          </div>
        )}
      </div>

      {/* Modal para Adicionar Novo Segredo */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0F172A] border border-slate-800 w-full max-w-lg rounded-2xl shadow-2xl p-6 text-slate-100">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-cyan-400" />
                Cadastrar Nova Credencial
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Nome do Projeto / Aplicação *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Dra. Camilla Louzada Advocacia"
                  value={newSecret.projeto_nome}
                  onChange={(e) => setNewSecret({ ...newSecret, projeto_nome: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Serviço</label>
                  <select
                    value={newSecret.servico}
                    onChange={(e) => setNewSecret({ ...newSecret, servico: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    <option value="Supabase">Supabase</option>
                    <option value="OpenAI">OpenAI API</option>
                    <option value="Google Cloud">Google Cloud (GCP)</option>
                    <option value="Z-API WhatsApp">Z-API WhatsApp</option>
                    <option value="Stripe">Stripe Payments</option>
                    <option value="Stone Ton">Stone Ton Partner</option>
                    <option value="n8n">n8n</option>
                    <option value="Outro">Outro Provedor</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Unidade</label>
                  <select
                    value={newSecret.unidade}
                    onChange={(e) => setNewSecret({ ...newSecret, unidade: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    <option value="pereiralabs">PereiraLabs</option>
                    <option value="ton">Ton Afiliados</option>
                    <option value="films">Louzada Films</option>
                    <option value="drone">Drone Ops</option>
                    <option value="holding">Holding</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Ambiente</label>
                  <select
                    value={newSecret.ambiente}
                    onChange={(e) => setNewSecret({ ...newSecret, ambiente: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    <option value="production">production</option>
                    <option value="staging">staging</option>
                    <option value="development">development</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Identificador da Chave (ex: OPENAI_API_KEY) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="EXEMPLO_API_KEY"
                  value={newSecret.chave_identificador}
                  onChange={(e) => setNewSecret({ ...newSecret, chave_identificador: e.target.value.toUpperCase() })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Valor do Segredo (Token / Private Key) *
                </label>
                <textarea
                  rows="3"
                  required
                  placeholder="Insira o token ou string confidencial..."
                  value={newSecret.segredo_valor}
                  onChange={(e) => setNewSecret({ ...newSecret, segredo_valor: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Descrição / Finalidade</label>
                <input
                  type="text"
                  placeholder="Ex: Utilizado no chatbot de atendimento IA"
                  value={newSecret.descricao}
                  onChange={(e) => setNewSecret({ ...newSecret, descricao: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                >
                  Gravar no Cofre
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Importação em Lote (.env) */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-[#0F172A] border border-slate-800 w-full max-w-2xl rounded-2xl shadow-2xl p-6 text-slate-100 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <FileCode2 className="w-5 h-5 text-cyan-400" />
                Importar Variáveis em Lote (.env)
              </h3>
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleBulkImportSubmit} className="space-y-4 text-xs overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Nome do Projeto *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: VPS n8n Produção"
                    value={importForm.projeto_nome}
                    onChange={(e) => setImportForm({ ...importForm, projeto_nome: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Unidade</label>
                  <select
                    value={importForm.unidade}
                    onChange={(e) => setImportForm({ ...importForm, unidade: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    <option value="pereiralabs">PereiraLabs</option>
                    <option value="ton">Ton Afiliados</option>
                    <option value="films">Louzada Films</option>
                    <option value="drone">Drone Ops</option>
                    <option value="holding">Holding</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Ambiente</label>
                  <select
                    value={importForm.ambiente}
                    onChange={(e) => setImportForm({ ...importForm, ambiente: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    <option value="production">production</option>
                    <option value="staging">staging</option>
                    <option value="development">development</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-slate-300 font-semibold">
                    Conteúdo do .env (ou selecione o arquivo)
                  </label>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    Carregar arquivo .env
                    <input
                      type="file"
                      accept=".env,.txt,.keystore,.jks,.p12,.pfx,text/plain"
                      onChange={handleEnvFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  rows="6"
                  placeholder={`# Cole as linhas do seu .env aqui\nOPENAI_API_KEY=sk-proj-...\nZAPI_INSTANCE_TOKEN=...\nSTRIPE_SECRET_KEY=sk_live_...`}
                  value={importForm.rawEnv}
                  onChange={(e) => setImportForm({ ...importForm, rawEnv: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-100 font-mono text-[11px] focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              {/* Preview das chaves detectadas */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-300">
                    Chaves detectadas (upsert automático sem duplicatas)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-800 font-bold">
                    {parsedEnvKeys.length} {parsedEnvKeys.length === 1 ? 'chave' : 'chaves'}
                  </span>
                </div>

                {parsedEnvKeys.length > 0 ? (
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {parsedEnvKeys.map((item) => (
                      <div
                        key={item.chave_identificador}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800/80 font-mono text-[11px]"
                      >
                        <span className="text-cyan-300 truncate">{item.chave_identificador}</span>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-[10px] text-slate-400 font-sans">{item.servico}</span>
                          <span className="text-slate-500">••••••••</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-500 text-[11px]">
                    Cole variáveis no formato <code>CHAVE=valor</code> ou carregue um arquivo <code>.env</code>.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isImporting || parsedEnvKeys.length === 0}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold disabled:opacity-40"
                >
                  {isImporting
                    ? 'Sincronizando...'
                    : `Importar ${parsedEnvKeys.length} ${parsedEnvKeys.length === 1 ? 'Chave' : 'Chaves'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
