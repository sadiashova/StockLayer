import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MAIL_TRANSPORT, type MailTransport } from '../../src/core/mail/mailer.service.js';

export const API = '/api/v1';

/** Options: `mailTransport` replaces the SMTP transport with a fake one (no network). */
export async function createTestApp(options: { mailTransport?: MailTransport } = {}): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.mailTransport) builder.overrideProvider(MAIL_TRANSPORT).useValue(options.mailTransport);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: ['error'] });
  configureApp(app);
  await app.init();
  return app;
}

/**
 * Acts like one browser: keeps cookies between requests and sends the CSRF
 * token header on every write request, exactly like the web app does.
 */
export class TestClient {
  readonly agent: TestAgent;
  private csrf: string | undefined;

  constructor(app: INestApplication) {
    this.agent = request.agent(app.getHttpServer());
  }

  async csrfToken(): Promise<string> {
    if (!this.csrf) {
      const res = await this.agent.get(`${API}/auth/csrf`).expect(200);
      this.csrf = res.body.csrfToken as string;
    }
    return this.csrf;
  }

  get(path: string) {
    return this.agent.get(`${API}${path}`);
  }

  async post(path: string, body?: object) {
    return this.write('post', path, body);
  }

  async patch(path: string, body?: object) {
    return this.write('patch', path, body);
  }

  async put(path: string, body?: object) {
    return this.write('put', path, body);
  }

  async delete(path: string) {
    return this.write('delete', path);
  }

  async login(email: string, password: string) {
    const res = await this.post('/auth/login', { email, password });
    if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    return res;
  }

  private async write(method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: object) {
    const token = await this.csrfToken();
    const res = await this.agent[method](`${API}${path}`).set('x-csrf-token', token).send(body);
    // Login and register give a fresh CSRF token: pick it up like the browser would.
    const fresh = readCookie(res.headers['set-cookie'], 'sl_csrf');
    if (fresh) this.csrf = fresh;
    return res;
  }
}

export function readCookie(setCookie: string | string[] | undefined, name: string): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  for (const line of list) {
    const match = line.match(new RegExp(`^${name}=([^;]*)`));
    if (match && match[1]) return decodeURIComponent(match[1]);
  }
  return undefined;
}

/** A valid onboarding body; override parts per test. */
export function registerBody(overrides: { orgEmail?: string; ownerEmail?: string; password?: string; orgName?: string } = {}) {
  return {
    organization: {
      name: overrides.orgName ?? 'Test Org Ltd',
      email: overrides.orgEmail ?? 'contact@testorg.test',
      businessType: 'RETAILER',
    },
    owner: {
      name: 'Test Owner',
      email: overrides.ownerEmail ?? 'owner@testorg.test',
      password: overrides.password ?? 'Strong-pass-123',
    },
    settings: {
      currency: 'BDT',
      timezone: 'Asia/Dhaka',
      dateFormat: 'DD/MM/YYYY',
      taxEnabled: true,
      taxRatePercent: 15,
      pricesIncludeTax: false,
      taxRegistrationNo: 'BIN-12345',
      defaultUnit: 'pcs',
    },
  };
}
