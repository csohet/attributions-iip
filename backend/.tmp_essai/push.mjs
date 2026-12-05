import crypto from 'node:crypto';
import Database from 'better-sqlite3';
const d = new Database(process.env.DB_PATH); d.exec("CREATE TABLE IF NOT EXISTS lucie_config (cle TEXT PRIMARY KEY, valeur TEXT)"); d.close();
const { envoyerPush, clesVapid } = await import('../src/lib/pushWeb.js');
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const deB = s => Buffer.from(s.replace(/-/g,'+').replace(/_/g,'/'),'base64');
// le « téléphone »
const ua = crypto.createECDH('prime256v1'); const uaPub = ua.generateKeys(); const auth = crypto.randomBytes(16);
let capt;
globalThis.fetch = async (url, o) => { capt = o; return { status: 201 }; };
const r = await envoyerPush({ endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: b64u(uaPub), auth: b64u(auth) } }, { titre: 'Bonjour Lucie', corps: 'éé' });
console.log('ok', r);
// déchiffrer (RFC 8291)
const body = capt.body; const sel = body.subarray(0,16); const idlen = body[20]; const asPub = body.subarray(21, 21+idlen); const ct = body.subarray(21+idlen);
const h = (k,dd)=>crypto.createHmac('sha256',k).update(dd).digest();
const secret = ua.computeSecret(asPub); const prkKey = h(auth, secret);
const ikm = h(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub, Buffer.from([1])]));
const prk = h(sel, ikm); const cek = h(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0,16); const nonce = h(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0,12);
const dc = crypto.createDecipheriv('aes-128-gcm', cek, nonce); dc.setAuthTag(ct.subarray(ct.length-16));
const pt = Buffer.concat([dc.update(ct.subarray(0, ct.length-16)), dc.final()]);
console.log('clair:', pt.subarray(0, pt.length-1).toString(), 'délimiteur', pt[pt.length-1]);
// VAPID : vérifier la signature du jeton
const a = capt.headers.Authorization; const t = /t=([^,]+)/.exec(a)[1]; const k = /k=(.+)$/.exec(a)[1];
const [eh, ec, es] = t.split('.'); const pub = deB(k);
const cle = crypto.createPublicKey({ key: { kty:'EC', crv:'P-256', x: b64u(pub.subarray(1,33)), y: b64u(pub.subarray(33)) }, format:'jwk' });
console.log('jeton valide:', crypto.verify('sha256', Buffer.from(`${eh}.${ec}`), { key: cle, dsaEncoding:'ieee-p1363' }, deB(es)), JSON.parse(deB(ec)));
