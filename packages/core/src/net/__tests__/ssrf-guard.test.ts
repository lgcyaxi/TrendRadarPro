import { lookup } from 'node:dns/promises';
import { type Mock, afterEach, describe, expect, it, vi } from 'vitest';
import { SsrfError, assertPublicUrl, isPrivateIPv4, isPrivateIPv6, isPrivateIp } from '../ssrf-guard.js';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
const lookupMock = lookup as unknown as Mock;

afterEach(() => lookupMock.mockReset());

describe('isPrivateIPv4', () => {
  it('flags private/loopback/link-local/reserved', () => {
    for (const ip of [
      '0.0.0.0',
      '10.0.0.1',
      '127.0.0.1',
      '169.254.169.254', // cloud metadata
      '172.16.5.4',
      '192.168.1.1',
      '100.64.0.1', // CGNAT
      '224.0.0.1', // multicast
    ]) {
      expect(isPrivateIPv4(ip)).toBe(true);
    }
  });

  it('allows public addresses', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34']) expect(isPrivateIPv4(ip)).toBe(false);
  });
});

describe('isPrivateIPv6', () => {
  it('flags loopback/ULA/link-local/IPv4-mapped', () => {
    for (const ip of ['::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:127.0.0.1']) {
      expect(isPrivateIPv6(ip)).toBe(true);
    }
  });

  it('allows public v6', () => {
    expect(isPrivateIPv6('2606:4700:4700::1111')).toBe(false);
    expect(isPrivateIp('2606:4700:4700::1111')).toBe(false);
  });
});

describe('assertPublicUrl', () => {
  it('rejects non-http(s) schemes', async () => {
    await expect(assertPublicUrl('javascript:alert(1)')).rejects.toBeInstanceOf(SsrfError);
    await expect(assertPublicUrl('file:///etc/passwd')).rejects.toBeInstanceOf(SsrfError);
  });

  it('rejects embedded credentials', async () => {
    await expect(assertPublicUrl('http://user:pass@8.8.8.8/')).rejects.toThrow(/Credentials/);
  });

  it('rejects private IP literals incl. cloud metadata', async () => {
    await expect(assertPublicUrl('http://127.0.0.1/')).rejects.toBeInstanceOf(SsrfError);
    await expect(assertPublicUrl('http://169.254.169.254/latest/meta-data')).rejects.toBeInstanceOf(
      SsrfError,
    );
  });

  it('rejects localhost / .internal hostnames without a DNS call', async () => {
    await expect(assertPublicUrl('http://localhost:3000/')).rejects.toBeInstanceOf(SsrfError);
    await expect(assertPublicUrl('http://db.internal/')).rejects.toBeInstanceOf(SsrfError);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('allows a public IP literal (no DNS needed)', async () => {
    await expect(assertPublicUrl('https://8.8.8.8/')).resolves.toBeInstanceOf(URL);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('rejects a hostname that resolves to a private address (DNS rebinding defense)', async () => {
    lookupMock.mockResolvedValue([{ address: '127.0.0.1' }]);
    await expect(assertPublicUrl('http://evil.example/')).rejects.toThrow(/private address/);
  });

  it('allows a hostname that resolves to a public address', async () => {
    lookupMock.mockResolvedValue([{ address: '93.184.216.34' }]);
    await expect(assertPublicUrl('https://example.com/')).resolves.toBeInstanceOf(URL);
  });
});
