import { createClient } from '@supabase/supabase-js';

// Credenciais com fallback seguro para build e produção (projeto Supabase compartilhado)
const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://ibbaflwmwzovdfedohvf.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_WKOiacRDBZVP9WoKH0agng_r-V3IqmX';

let clientInstance = null;

try {
  if (supabaseUrl && supabaseAnonKey) {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
} catch (err) {
  console.warn('[PereiraLabs Hub] Falha ao inicializar client Supabase:', err);
}

export const supabase = clientInstance;

/**
 * Função utilitária para checar a conectividade real com o Supabase
 */
export async function testSupabaseConnection() {
  if (!supabase) {
    return { success: false, message: 'Cliente Supabase não inicializado (modo offline/local).' };
  }
  try {
    const { error } = await supabase.from('clientes_crm').select('id').limit(1);
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) {
      return {
        success: true,
        needsSchema: true,
        message: 'Conectado! Tabela clientes_crm não criada ainda (execute o supabase-schema.sql).',
      };
    }
    if (error) {
      return { success: false, message: error.message };
    }
    return { success: true, message: 'Conectado com sucesso ao Supabase!' };
  } catch (err) {
    return { success: false, message: err?.message || 'Falha de rede ao conectar' };
  }
}
