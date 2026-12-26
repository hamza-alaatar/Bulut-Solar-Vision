/** The address that the router gave the real ESP32. It can change, so the user can always enter another one. */
export const DEFAULT_DEVICE_ADDRESS = '192.168.1.106';

export interface DeviceEndpoints {
  /** host or host:port, normalised */
  address: string;
  telemetryUrl: string;
  diagnosticUrl: string;
}

export type AddressResult = { ok: true; endpoints: DeviceEndpoints } | { ok: false; error: string };

const HOSTNAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

function isValidHost(host: string): boolean {
  // Anything made only of digits and dots must be a complete IPv4 address.
  if (/^[\d.]+$/.test(host)) {
    const parts = host.split('.');
    return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
  }
  return HOSTNAME.test(host);
}

/** Accepts "192.168.x.y", "name.local", an optional port, or a pasted ws:// or http:// URL. */
export function parseDeviceAddress(input: string): AddressResult {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/^(ws|http):\/\//, '')
    .replace(/\/(ws|api\/v1\/sensors)?\/?$/, '');
  if (text === '') return { ok: false, error: 'Enter the IP address of the ESP32.' };

  const match = /^([^:/?#@\s]+)(?::(\d{1,5}))?$/.exec(text);
  const host = match?.[1];
  const port = match?.[2];
  if (!host || !isValidHost(host)) {
    return { ok: false, error: 'Enter an IPv4 address or a host name, for example the address printed by the ESP32.' };
  }
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) {
    return { ok: false, error: 'The port must be between 1 and 65535.' };
  }

  const address = port === undefined ? host : `${host}:${Number(port)}`;
  return {
    ok: true,
    endpoints: {
      address,
      telemetryUrl: `ws://${address}/ws`,
      diagnosticUrl: `http://${address}/api/v1/sensors`,
    },
  };
}
