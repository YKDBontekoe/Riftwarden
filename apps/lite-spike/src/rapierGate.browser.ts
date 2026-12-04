// Browser entry for G12(c): same gate, same deterministic WASM, result exposed for Playwright.
import { runGate } from './rapierGate';

(globalThis as { gate?: Promise<unknown> }).gate = runGate(`chromium ${navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? ''}`);
