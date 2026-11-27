export function formatMoney(
  amount: number | string | null | undefined,
  symbol = '$',
  locale = 'es-CO'
): string {
  const num = Number(amount || 0);
  return `${symbol}${num.toLocaleString(locale, { maximumFractionDigits: 0 })}`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTime(dt: string | null | undefined): string {
  if (!dt) return '—';
  const datePart = formatDateShort(dt.slice(0, 10));
  const timePart = dt.length >= 16 ? dt.slice(11, 16) : '';
  return timePart ? `${datePart} ${timePart}` : datePart;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const clean = String(phone || '').replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(message);
  return clean ? `https://wa.me/${clean}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function getContrastForeground(hexColor: string): string {
  const hex = hexColor.replace('#', '');
  if (hex.length !== 6) return '#090d06';
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#090d06' : '#ffffff';
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Synthesized Web Audio feedback for Kiosk Check-In (zero external audio files needed!) */
export function playAccessSound(type: 'granted' | 'warning' | 'denied'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const beep = (freq: number, start: number, dur: number, wave: OscillatorType = 'sine', gainVal = 0.16) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(gainVal, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };

    if (type === 'granted') {
      beep(880, now, 0.12, 'sine');
      beep(1174.66, now + 0.11, 0.22, 'sine');
    } else if (type === 'warning') {
      beep(660, now, 0.14, 'triangle');
      beep(520, now + 0.15, 0.2, 'triangle');
    } else {
      beep(240, now, 0.22, 'sawtooth', 0.12);
      beep(180, now + 0.2, 0.28, 'sawtooth', 0.12);
    }
  } catch {
    // ignore autoplay restriction
  }
}

export const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
