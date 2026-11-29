// Firmantes externos para Mado: página de configuración y visitantes del blog (se empaqueta en
// assets/js/vendor/nostr-signer.js con `npm ci && npm run build` en esta carpeta).
// Mado no ve ni guarda ninguna nsec: firma una extensión (NIP-07), un bunker (NIP-46) o Amber.
// Con bunker se guarda solo la clave temporal de esa conexión. Incluye QR y LNURL para los zaps.
import { BunkerSigner, parseBunkerInput } from "nostr-tools/nip46";
import { SimplePool } from "nostr-tools/pool";
import { finalizeEvent, generateSecretKey, getEventHash, verifyEvent } from "nostr-tools/pure";
import { bytesToHex, hexToBytes } from "nostr-tools/utils";

const pool = new SimplePool();
const bunkers = new Map();

export const verify = ev => { try { return verifyEvent(ev); } catch { return false; } };
export const eventHash = getEventHash;

/** Conecta con un bunker (bunker://… o NIP-05). Devuelve { pubkey, sk, bp } para guardar la sesión. */
export async function bunkerConnect(input, onauth) {
  const bp = await parseBunkerInput(String(input || "").trim());
  if (!bp || !bp.relays?.length) throw new Error("bunker");
  const sk = generateSecretKey();
  const s = BunkerSigner.fromBunker(sk, bp, { pool, onauth });
  await s.connect();
  const pubkey = await s.getPublicKey();
  bunkers.set(pubkey, s);
  return { pubkey, sk: bytesToHex(sk), bp };
}
/** Firma con una sesión de bunker guardada. */
export function bunkerSign(session, template, onauth) {
  let s = bunkers.get(session.pubkey);
  if (!s) { s = BunkerSigner.fromBunker(hexToBytes(session.sk), session.bp, { pool, onauth }); bunkers.set(session.pubkey, s); }
  return s.signEvent({ kind: template.kind, created_at: template.created_at, tags: template.tags, content: template.content });
}
export function bunkerClose(pubkey) { const s = bunkers.get(pubkey); bunkers.delete(pubkey); try { s?.close(); } catch {} }

/* ---------- Zaps desde el blog (visitantes) ---------- */
import { bech32 } from "@scure/base";
import qrcode from "qrcode-generator";

/** Decodifica un LNURL (lud06, bech32 sin límite de longitud) a su URL. */
export function lnurlDecode(s) {
  const { words } = bech32.decode(String(s).toLowerCase(), 2000);
  return new TextDecoder().decode(new Uint8Array(bech32.fromWords(words)));
}
/** Firma con una clave de un solo uso (zap anónimo, NIP-57 `anon`): no se guarda en ningún sitio. */
export function signAnon(template) {
  return finalizeEvent({ kind: template.kind, created_at: template.created_at, tags: template.tags, content: template.content }, generateSecretKey());
}
/** Código QR en SVG (para pagar una factura Lightning con el móvil). */
export function qrSvg(text, cell = 4) {
  const qr = qrcode(0, "L"); qr.addData(text); qr.make();
  return qr.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}

/* ---------- Mensajes privados (NIP-17, visor) ---------- */
import { getConversationKey, encrypt as nip44enc } from "nostr-tools/nip44";

const bunkerFor = session => {
  let s = bunkers.get(session.pubkey);
  if (!s) { s = BunkerSigner.fromBunker(hexToBytes(session.sk), session.bp, { pool }); bunkers.set(session.pubkey, s); }
  return s;
};
/** Cifrado NIP-44 con una sesión de bunker (para el sello de NIP-17). */
export const bunkerEncrypt = (session, peer, text) => bunkerFor(session).nip44Encrypt(peer, text);
export const bunkerDecrypt = (session, peer, data) => bunkerFor(session).nip44Decrypt(peer, data);
/** Id del mensaje sin firmar (rumor, kind 14). */
export const rumorId = r => getEventHash(r);
/** Envoltorio (kind 1059) de un sello firmado para `recipient`, con una clave de un solo uso. */
export function giftWrap(seal, recipient) {
  const sk = generateSecretKey();
  const content = nip44enc(JSON.stringify(seal), getConversationKey(sk, recipient));
  const created_at = Math.floor(Date.now() / 1000) - Math.floor(Math.random() * 172800);
  return finalizeEvent({ kind: 1059, created_at, tags: [["p", recipient]], content }, sk);
}
/** NIP-19 (visor): leer referencias nostr: (npub, nprofile, note, nevent, naddr) y crear nevent. */
export { decode as nip19decode, neventEncode, nprofileEncode } from "nostr-tools/nip19";
