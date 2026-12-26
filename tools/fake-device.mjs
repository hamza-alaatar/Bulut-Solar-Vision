import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { firmwareHello, firmwareTelemetry } from './firmware-packets.mjs';

const PERIOD_MS = 50;

/**
 * Test double for the ESP32. It sends the packet format of the real sketch over
 * a real socket, on this computer only. Every packet carries the TEST_DEVICE
 * fault, so the interface visibly marks its readings as not coming from hardware.
 */
export class FakeDevice {
  /** @type {import('node:http').Server | null} */ #http = null;
  /** @type {WebSocketServer | null} */ #ws = null;
  /** @type {NodeJS.Timeout | undefined} */ #timer;
  #seq = 0;
  #startedAt = 0;
  /** @type {(number | null)[]} */ ldr = [850, 320, 790, 310];
  boot = 'test-device-1';
  /** Messages received from browsers. Must stay empty: the browser never commands the device. */
  /** @type {string[]} */ received = [];

  packet() {
    return firmwareTelemetry({ boot: this.boot, seq: this.#seq, up: Date.now() - this.#startedAt, ldr: this.ldr, faults: ['TEST_DEVICE'] });
  }

  /** @param {number} [port] 0 picks a free port */
  async start(port = 0) {
    this.#startedAt = Date.now();
    this.#seq = 0;
    const http = createServer((request, response) => {
      if (request.url !== '/api/v1/sensors') return void response.writeHead(404).end();
      response.writeHead(200, { 'content-type': 'application/json' }).end(this.packet());
    });
    const ws = new WebSocketServer({ server: http, path: '/ws' });
    ws.on('connection', (socket) => {
      socket.send(firmwareHello({ boot: this.boot, fw: 'test-0.1.0' }));
      socket.on('message', (data) => this.received.push(Buffer.isBuffer(data) ? data.toString() : '[fragmented]'));
    });
    await new Promise((resolve) => http.listen(port, '127.0.0.1', () => resolve(undefined)));
    this.#http = http;
    this.#ws = ws;
    this.resume();
    return this.port;
  }

  get port() {
    const address = this.#http?.address();
    return typeof address === 'object' && address !== null ? address.port : 0;
  }

  /** @param {string} text */
  sendRaw(text) {
    for (const client of this.#ws?.clients ?? []) client.send(text);
  }

  resume() {
    clearInterval(this.#timer);
    // Windows fires short timers late. Following a schedule keeps the real 20 Hz.
    let due = performance.now() + PERIOD_MS;
    this.#timer = setInterval(() => {
      const now = performance.now();
      if (now < due) return;
      due = Math.max(due + PERIOD_MS, now - PERIOD_MS);
      this.#seq += 1;
      this.sendRaw(this.packet());
    }, 5);
  }

  /** Keeps sockets open but sends nothing. */
  silence() {
    clearInterval(this.#timer);
  }

  async stop() {
    this.silence();
    for (const client of this.#ws?.clients ?? []) client.terminate();
    this.#ws?.close();
    await new Promise((resolve) => (this.#http ? this.#http.close(resolve) : resolve(undefined)));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const device = new FakeDevice();
  await device.start(Number(process.argv[2] ?? 8181));
  console.log(`Test device on 127.0.0.1:${device.port}. Enter this address in Configuration. Ctrl+C stops it.`);
}
