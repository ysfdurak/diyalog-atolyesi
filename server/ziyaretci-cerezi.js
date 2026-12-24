// Ziyaretçi çerezi (DIY-03): günlük hak kişi başınadır. Eskiden yalnız IP adresiyle sayılıyordu; aynı ofisten bağlanan herkes tek
// ziyaretçi sayılıyor, dördüncü kişi kapıda kalıyordu. Çerezde rastgele bir kimlik ve sunucunun imzası vardır; ad ya da adres
// yoktur. İmza, istemcinin kendi kimliğini uydurmasını önler. İki gün yaşar: sayaçlar da o kadar tutulur.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const CEREZ = 'diyalog_ziyaretci';
const SURE_SN = 2 * 86400;
const imza = (tuz, id) => createHmac('sha256', tuz).update('ziyaretci-cerezi:' + id).digest('base64url').slice(0, 22);

/** İstekteki geçerli ziyaretçi kimliği; çerez yok, bozuk ya da imzası tutmuyorsa null. */
export function cerezOku(req, tuz) {
  for (const parca of String(req.headers.cookie || '').split(';')) {
    const esit = parca.indexOf('=');
    if (parca.slice(0, esit).trim() !== CEREZ) continue;
    const [id, im] = parca.slice(esit + 1).trim().split('.');
    if (!/^[\w-]{22}$/.test(id || '') || !/^[\w-]{22}$/.test(im || '')) continue;
    if (timingSafeEqual(Buffer.from(im), Buffer.from(imza(tuz, id)))) return id;
  }
  return null;
}

/** Yeni kimlik için Set-Cookie değeri. JavaScript okuyamaz (HttpOnly), başka siteden gelen istekle gitmez (SameSite). */
export function cerezYaz(tuz, { guvenli }) {
  const id = randomBytes(17).toString('base64url').slice(0, 22);
  return `${CEREZ}=${id}.${imza(tuz, id)}; Path=/; Max-Age=${SURE_SN}; HttpOnly; SameSite=Lax${guvenli ? '; Secure' : ''}`;
}
