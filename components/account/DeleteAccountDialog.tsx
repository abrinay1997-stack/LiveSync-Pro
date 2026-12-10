import React, { useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { api, ApiError } from '../../lib/api';

interface DeleteAccountDialogProps {
  email: string;
  onClose: () => void;
  /** La cuenta ya no existe: la aplicación cierra la sesión local. */
  onDeleted: () => void;
}

/** Mensajes para los códigos que el servidor puede devolver (el resto se muestra tal cual). */
const HINT: Record<string, string> = {
  SUBSCRIPTION_ACTIVE: 'Cancela primero tu suscripción en «Gestionar suscripción» (Planes y licencia). Cuando su baja quede programada, vuelve aquí.',
  TEAM_HAS_MEMBERS: 'Elimina a los miembros de tu equipo o disuelve el equipo y vuelve aquí.',
  CONFIRM_MISMATCH: 'El correo no coincide con el de tu cuenta.',
  REAUTH_REQUIRED: 'Por seguridad, cierra sesión y vuelve a entrar con Google; después podrás eliminar tu cuenta (la sesión debe ser de los últimos 15 minutos).',
  STRIPE_DELETE_FAILED: 'No se pudo cerrar tu cliente de pagos y no se ha borrado nada. Inténtalo de nuevo en unos minutos.',
  RATE_LIMITED: 'Demasiados intentos. Inténtalo de nuevo dentro de una hora.',
};

/**
 * Eliminar la cuenta (derecho de supresión). Dice qué se borra y qué se conserva, y exige escribir el correo de la cuenta.
 * El servidor decide: no borra con una suscripción de pago vigente ni con un equipo con miembros.
 */
export const DeleteAccountDialog: React.FC<DeleteAccountDialogProps> = ({ email, onClose, onDeleted }) => {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === email.trim().toLowerCase();

  const submit = async () => {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount(typed.trim());
      onDeleted();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      setError(HINT[code] ?? (e instanceof ApiError ? e.message : 'No se pudo eliminar la cuenta. Inténtalo de nuevo.'));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="Eliminar mi cuenta">
      <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-slate-950 p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-red-300">
            <AlertTriangle size={18} />
            <h2 className="text-base font-bold">Eliminar mi cuenta</h2>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="text-slate-500 hover:text-white"><X size={18} /></button>
        </div>

        <div className="space-y-3 text-xs leading-relaxed text-slate-300">
          <p><strong className="text-white">Se borra de inmediato y no se puede deshacer:</strong> tu cuenta, tus proyectos en la nube, el uso y el registro del asistente de IA, tus sesiones y tu equipo si no tiene otros miembros.</p>
          <p><strong className="text-white">Se conserva, sin datos personales:</strong> los registros de facturación que la ley exige (Stripe guarda además los suyos) y la bitácora de seguridad, anonimizada.</p>
          <p className="text-amber-300/90">Si pagaste con una clave de licencia, la perderás. Exporta antes lo que quieras conservar (PDF, DXF).</p>
        </div>

        <label className="mt-5 block text-xs text-slate-400">
          Para confirmar, escribe tu correo: <span className="font-mono text-white">{email}</span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}
            autoComplete="off"
            spellCheck={false}
            aria-label="Correo de la cuenta para confirmar"
            className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 font-mono text-sm text-white outline-none focus:border-red-500/60"
          />
        </label>

        {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}

        <div className="mt-5 flex items-center justify-end gap-3">
          <button onClick={onClose} disabled={busy} className="text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-white disabled:opacity-40">Cancelar</button>
          <button
            onClick={() => void submit()}
            disabled={!matches || busy}
            className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy && <Loader2 size={13} className="animate-spin" />} Eliminar definitivamente
          </button>
        </div>
      </div>
    </div>
  );
};
