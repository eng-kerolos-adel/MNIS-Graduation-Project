import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { AiService } from '../../src/ai/ai.service';
import { env } from '../../src/config/env';
import { classifyClinicalSignal } from '../../src/common/clinical-signal.util';

const day = new Date('2026-12-18T10:00:00Z');

function setup() {
  const prisma = {
    prescription: {
      findMany: jest.fn().mockResolvedValue([
        {
          createdAt: day,
          diagnosisEn: 'Acute gastroenteritis',
          diagnosisAr: '',
          items: [],
          patient: { governorate: 'أسيوط' },
        },
        {
          createdAt: day,
          diagnosisEn: 'gastroenteritis',
          diagnosisAr: '',
          items: [],
          patient: { governorate: 'Asyut' },
        },
        {
          createdAt: day,
          diagnosisEn: 'Follow-up',
          diagnosisAr: '',
          items: [],
          patient: { governorate: 'Cairo' },
        },
      ]),
    },
    erCase: {
      findMany: jest.fn().mockResolvedValue([
        {
          arrivedAt: day,
          complaintEn: 'Road traffic accident',
          complaintAr: '',
          acuity: 1,
          patient: { governorate: 'Giza' },
        },
        {
          arrivedAt: day,
          complaintEn: 'Minor cut',
          complaintAr: '',
          acuity: 4,
          patient: { governorate: 'Giza' },
        },
      ]),
    },
    visit: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return { svc: new AiService(prisma as never), prisma };
}

describe('AiService', () => {
  const original = { url: env.AI_SERVICE_URL, key: env.AI_SERVICE_KEY };
  const realFetch = global.fetch;

  afterEach(() => {
    env.AI_SERVICE_URL = original.url;
    env.AI_SERVICE_KEY = original.key;
    global.fetch = realFetch;
  });

  it('builds anonymous daily counts per governorate and syndrome', async () => {
    const { svc } = setup();
    const rows = await svc.liveSignals();
    expect(rows).toEqual(
      expect.arrayContaining([
        { date: '2026-12-18', governorate: 'ASYUT', syndrome: 'ENTERIC_GI', count: 2 },
        { date: '2026-12-18', governorate: 'GIZA', syndrome: 'CRITICAL_ER_SURGE', count: 1 },
      ]),
    );
    // Unclassifiable, non-critical encounters are not counted as critical ER cases.
    expect(rows).toHaveLength(2);
    // Nothing that identifies a patient leaves MNIS.
    expect(JSON.stringify(rows)).not.toMatch(/patient|gastroenteritis|accident/i);
  });

  it('answers 503 AI_SERVICE_UNAVAILABLE when the service is not configured', async () => {
    env.AI_SERVICE_URL = undefined;
    const { svc } = setup();
    await expect(svc.call('/v1/overview')).rejects.toThrow(ServiceUnavailableException);
    expect(await svc.status()).toEqual({ configured: false, reachable: false });
  });

  it('sends the service key and the live counts', async () => {
    env.AI_SERVICE_URL = 'http://ai.test';
    env.AI_SERVICE_KEY = 'k'.repeat(32);
    const fetchMock = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    global.fetch = fetchMock as never;
    const { svc } = setup();
    await expect(svc.call('/v1/ask', { question: 'q' })).resolves.toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://ai.test/v1/ask');
    expect(init.headers['x-service-key']).toBe('k'.repeat(32));
    const body = JSON.parse(init.body);
    expect(body.question).toBe('q');
    expect(body.live.length).toBe(2);
  });

  it('maps service errors to API errors', async () => {
    env.AI_SERVICE_URL = 'http://ai.test';
    const { svc } = setup();
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ detail: 'UNKNOWN_GOVERNORATE' }), { status: 400 }),
      ) as never;
    await expect(svc.call('/v1/forecast')).rejects.toThrow(BadRequestException);
    global.fetch = jest.fn().mockResolvedValue(new Response('{}', { status: 500 })) as never;
    await expect(svc.call('/v1/forecast')).rejects.toThrow(ServiceUnavailableException);
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) as never;
    await expect(svc.call('/v1/forecast')).rejects.toThrow(ServiceUnavailableException);
  });

  it('classifies clinical text into syndromes', () => {
    expect(classifyClinicalSignal('نزلة معوية واسهال')).toBe('ENTERIC_GI');
    expect(classifyClinicalSignal('Influenza-like illness')).toBe('RESPIRATORY_ILI');
    expect(classifyClinicalSignal('Augmentin 1g')).toBe('ANTIMICROBIAL_SURGE');
  });
});
