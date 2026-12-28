import React from 'react';
import { DatabaseZap } from 'lucide-react';

export function ConfigWarning() {
  return (
    <div className="mb-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
      <div className="flex items-start gap-3">
        <DatabaseZap className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-300">
            Supabase ainda não configurado
          </p>
          <p className="leading-relaxed text-amber-100/85">
            Copie <code className="rounded bg-black/40 px-1.5 py-0.5">.env.example</code> para{' '}
            <code className="rounded bg-black/40 px-1.5 py-0.5">.env</code>, preencha{' '}
            <code className="rounded bg-black/40 px-1.5 py-0.5">VITE_SUPABASE_URL</code> e{' '}
            <code className="rounded bg-black/40 px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code>, e
            execute <code className="rounded bg-black/40 px-1.5 py-0.5">supabase_schema.sql</code> no
            SQL Editor.
          </p>
        </div>
      </div>
    </div>
  );
}
