// Koneksi WebSocket ruang nobar: wss://<server>/ws/rooms/<KODE>?token=<JWT>
// - menyambung ulang otomatis (jeda bertambah) bila koneksi putus, kecuali ruang ditutup
// - ping berkala untuk mengukur selisih jam HP vs server (dipakai sinkron pemutaran)
import { roomSocketUrl } from '../config';
import { clockOffset } from '../utils/sync';

const PING_MS = 15000;
const MAX_ATTEMPTS = 6; // ~30 detik mencoba, lalu menyerah ('failed') dan tampilkan tombol coba lagi

export default class RoomSocket {
  /**
   * @param {string} code
   * @param {string} token
   * @param {{ onMessage: (msg) => void, onStatus: (status: 'connecting'|'open'|'reconnecting'|'closed'|'failed') => void }} handlers
   */
  constructor(code, token, { onMessage, onStatus }) {
    this.code = code;
    this.token = token;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.offsetMs = 0;
    this.bestRtt = Infinity;
    this.attempt = 0;
    this.stopped = false;
    this.pending = null;
    this.connect();
  }

  connect() {
    if (this.stopped) return;
    this.onStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(roomSocketUrl(this.code, this.token));
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      this.onStatus('open');
      this.ping();
      this.pingTimer = setInterval(() => this.ping(), PING_MS);
    };
    ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === 'pong') return this.handlePong(msg);
      if (msg.type === 'closed') this.stopped = true;
      this.onMessage(msg);
    };
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (this.stopped) return this.onStatus('closed');
      this.attempt += 1;
      if (this.attempt > MAX_ATTEMPTS) {
        this.stopped = true;
        return this.onStatus('failed');
      }
      const delay = Math.min(1000 * 2 ** (this.attempt - 1), 15000);
      this.retryTimer = setTimeout(() => this.connect(), delay);
      this.onStatus('reconnecting');
    };
    ws.onerror = () => {
      // onclose akan menyusul dan menangani sambung ulang
    };
  }

  ping() {
    this.pending = Date.now();
    this.send({ type: 'ping' });
  }

  handlePong({ serverTime }) {
    if (!this.pending) return;
    const now = Date.now();
    const rtt = now - this.pending;
    // Pakai sampel dengan waktu bolak-balik tercepat: paling akurat.
    if (rtt <= this.bestRtt) {
      this.bestRtt = rtt;
      this.offsetMs = clockOffset(this.pending, serverTime, now);
    }
    this.pending = null;
  }

  send(msg) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  close() {
    this.stopped = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    if (this.ws) this.ws.close();
  }
}
