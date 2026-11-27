import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, ExternalLink, MessageCircle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { buildWhatsAppUrl, formatDateShort } from '../utils/format';
import { Modal } from './Modal';

export interface MemberCardQRProps {
  open: boolean;
  onClose: () => void;
  member: {
    fullName: string;
    memberCode: string;
    qrToken: string;
    phone?: string;
    photoUrl?: string;
    planName?: string | null;
    endDate?: string | null;
  } | null;
}

export function MemberCardQRModal({ open, onClose, member }: MemberCardQRProps) {
  const { gym } = useAuth();
  const { toast } = useTheme();
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    if (!open || !member) return;
    QRCode.toDataURL(member.qrToken, {
      width: 240,
      margin: 2,
      color: { dark: '#0a0d12', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [open, member]);

  if (!member || !gym) return null;

  const publicUrl = `${window.location.origin}/carnet/${member.qrToken}`;

  const copyLink = () => {
    navigator.clipboard?.writeText(publicUrl);
    toast('Enlace del carnet digital copiado');
  };

  const waMessage = `¡Hola ${member.fullName}! Aquí tienes tu Carnet Digital QR de ${gym.name} 💪\nCódigo: ${member.memberCode}\nÁbrelo en tu celular para ingresar al gym y ver tu rutina:\n${publicUrl}`;

  return (
    <Modal open={open} onClose={onClose} title="Carnet Digital & Código QR" size="sm">
      <div
        className="rounded-2xl overflow-hidden border border-[var(--border-strong)] shadow-xl"
        style={{
          background: `linear-gradient(155deg, ${gym.primaryColor}22 0%, var(--bg-surface-2) 55%, var(--bg-surface) 100%)`,
        }}
      >
        <div
          className="px-5 py-4 flex items-center justify-between"
          style={{ background: gym.primaryColor, color: 'var(--brand-primary-fg)' }}
        >
          <div className="flex items-center gap-2.5">
            {gym.logoUrl ? (
              <img src={gym.logoUrl} alt={gym.name} className="w-8 h-8 rounded-lg object-cover bg-white/90 p-0.5" />
            ) : (
              <ShieldCheck className="w-6 h-6" />
            )}
            <div>
              <div className="font-display font-bold text-sm leading-tight">{gym.name}</div>
              <div className="text-[10px] opacity-80 uppercase tracking-wider">Pase de Acceso Digital</div>
            </div>
          </div>
          <span className="font-mono font-bold text-xs px-2 py-1 rounded bg-black/15">
            #{member.memberCode}
          </span>
        </div>

        <div className="p-5 flex flex-col items-center text-center">
          {member.photoUrl ? (
            <img
              src={member.photoUrl}
              alt={member.fullName}
              className="w-16 h-16 rounded-full object-cover border-2 mb-2"
              style={{ borderColor: gym.primaryColor }}
            />
          ) : (
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center font-display font-bold text-xl mb-2"
              style={{ background: `${gym.primaryColor}25`, color: gym.primaryColor }}
            >
              {member.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}

          <h4 className="font-display font-bold text-lg">{member.fullName}</h4>
          <p className="text-xs text-[var(--text-secondary)]">
            {member.planName || 'Sin plan activo'}
            {member.endDate ? ` · Vence ${formatDateShort(member.endDate)}` : ''}
          </p>

          <div className="my-4 p-3 bg-white rounded-2xl shadow-lg">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="QR Acceso" className="w-44 h-44" />
            ) : (
              <div className="w-44 h-44 flex items-center justify-center text-black text-xs">Generando QR...</div>
            )}
          </div>

          <div className="text-[11px] font-mono text-[var(--text-muted)] tracking-wider bg-[var(--bg-surface)] px-3 py-1 rounded-full border border-[var(--border-subtle)]">
            {member.qrToken}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-4">
        <button
          onClick={copyLink}
          className="btn-secondary py-2.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          Copiar Link
        </button>
        <a
          href={publicUrl}
          target="_blank"
          rel="noreferrer"
          className="btn-secondary py-2.5 text-xs flex items-center justify-center gap-1.5"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Ver Móvil
        </a>
        <a
          href={buildWhatsAppUrl(member.phone, waMessage)}
          target="_blank"
          rel="noreferrer"
          className="btn-primary py-2.5 text-xs flex items-center justify-center gap-1.5"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          WhatsApp
        </a>
      </div>
    </Modal>
  );
}
