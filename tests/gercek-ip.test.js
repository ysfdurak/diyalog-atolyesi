// Gerçek IP: istemcinin yazdığı X-Forwarded-For / CF-Connecting-IP başlığıyla kullanım sınırları aşılamaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gercekIp, sinirAnahtari } from '../server/gercek-ip.js';

test('gerçek IP yalnız güvenilen vekilden okunur', () => {
  const r = (soket, h = {}) => gercekIp({ socket: { remoteAddress: soket }, headers: h });
  // Doğrudan internetten gelen istek: başlıklar yok sayılır.
  assert.equal(r('203.0.113.9', { 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '2.2.2.2' }), '203.0.113.9');
  // Caddy arkası (özel ağ), Cloudflare yok: XFF'nin son elemanı; sahte CF başlığı yok sayılır.
  assert.equal(r('172.18.0.5', { 'x-forwarded-for': '203.0.113.9', 'cf-connecting-ip': '9.9.9.9' }), '203.0.113.9');
  assert.equal(r('::ffff:172.18.0.5', { 'x-forwarded-for': '5.5.5.5, 203.0.113.9' }), '203.0.113.9');
  // Caddy arkası, bağlantı Cloudflare'den: CF-Connecting-IP kullanılır.
  assert.equal(r('172.18.0.5', { 'x-forwarded-for': '162.158.1.2', 'cf-connecting-ip': '198.51.100.7' }), '198.51.100.7');
  assert.equal(r('172.18.0.5', { 'x-forwarded-for': '2606:4700::1', 'cf-connecting-ip': '2001:db8::5' }), '2001:db8::5');
  // Geçersiz başlıklar
  assert.equal(r('172.18.0.5', { 'x-forwarded-for': 'çöp' }), '172.18.0.5');
  assert.equal(r('172.18.0.5', { 'x-forwarded-for': '162.158.1.2', 'cf-connecting-ip': 'çöp' }), '162.158.1.2');
});

test('sınır anahtarı: IPv6 /64 bloğuna indirgenir, IPv4 olduğu gibi kalır', () => {
  assert.equal(sinirAnahtari('203.0.113.9'), '203.0.113.9');
  assert.equal(sinirAnahtari('2a02:1:2:3::1'), '2a02:1:2:3::/64');
  assert.equal(sinirAnahtari('2A02:0001:2:3:aaaa:bbbb:cccc:dddd'), '2a02:1:2:3::/64');
  assert.equal(sinirAnahtari('2a02::1'), '2a02:0:0:0::/64');
  assert.equal(sinirAnahtari('::1'), '0:0:0:0::/64');
  assert.equal(sinirAnahtari('2a02:1:2:3:4:5:6::'), '2a02:1:2:3::/64');
  assert.notEqual(sinirAnahtari('2a02:1:2:3::1'), sinirAnahtari('2a02:1:2:4::1'));
  assert.equal(sinirAnahtari(''), '');
});
