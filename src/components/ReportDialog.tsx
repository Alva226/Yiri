import { useState } from 'react';
import { sendReport, type ReportTarget } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { REASON_LABELS, type ReportReason } from '../lib/types';
import { Modal, toast } from './ui';

export function ReportDialog({
  target,
  what,
  onClose,
  onSent,
}: {
  target: ReportTarget;
  what: string;
  onClose: () => void;
  onSent?: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await sendReport(target, reason, details);
      toast('Signalement envoyé. Merci, la modération va regarder.');
      onSent?.();
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Signaler ${what}`} onClose={onClose}>
      <p className="muted">Pourquoi ce contenu pose-t-il problème ?</p>
      <div className="radio-list">
        {(Object.keys(REASON_LABELS) as ReportReason[]).map((r) => (
          <label key={r} className={`radio-item${reason === r ? ' selected' : ''}`}>
            <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />
            {REASON_LABELS[r]}
          </label>
        ))}
      </div>
      <textarea
        className="input"
        rows={3}
        maxLength={500}
        placeholder="Précisions (facultatif)"
        value={details}
        onChange={(e) => setDetails(e.target.value)}
      />
      {error && <p className="form-error">{error}</p>}
      <button className="btn btn-primary btn-block" disabled={!reason || busy} onClick={submit}>
        {busy ? 'Envoi…' : 'Envoyer le signalement'}
      </button>
    </Modal>
  );
}
