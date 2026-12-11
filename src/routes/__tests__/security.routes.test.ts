import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../app';
import { config } from '../../config/env';
import { ReservationModel } from '../../models/Reservation.model';
import { ResourceModel } from '../../models/Resource.model';
import { issueDevToken } from '../../services/auth.service';

// Lab 10 security tests: authentication, IDOR / access control, NoSQL injection and
// parameter pollution. Same setup as reservation.routes.test.ts (real app, in-memory DB).

const API = '/api/v1';
const START = '2026-12-01T10:00:00.000Z';
const END = '2026-12-01T11:00:00.000Z';

let roomId: string;

beforeEach(async () => {
  const room = await ResourceModel.create({
    name: 'Study Room 302',
    type: 'ROOM',
    location: 'Snell Library, Floor 3',
    isAvailable: true,
  });
  roomId = room._id.toString();
});

function bearer(userId: string): string {
  return `Bearer ${issueDevToken(userId)}`;
}

async function bookAs(userId: string): Promise<string> {
  const res = await request(app)
    .post(`${API}/reservations`)
    .set('Authorization', bearer(userId))
    .send({ resourceId: roomId, userId, startTime: START, endTime: END })
    .expect(201);
  return res.body.id;
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('authentication (401)', () => {
  it.each([
    ['POST', '/reservations'],
    ['GET', '/reservations/user/user-456'],
    ['PATCH', '/reservations/000000000000000000000000/cancel'],
    ['PATCH', '/reservations/000000000000000000000000/confirm'],
  ])('%s %s without a token returns 401', async (method, path) => {
    const res = await request(app)[method.toLowerCase() as 'post' | 'get' | 'patch'](
      `${API}${path}`,
    );
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('rejects a header that is not a Bearer token', async () => {
    const res = await request(app)
      .get(`${API}/reservations/user/user-456`)
      .set('Authorization', 'Basic dXNlcjpwYXNz');
    expect(res.status).toBe(401);
  });

  it('rejects an empty Bearer token', async () => {
    const res = await request(app)
      .get(`${API}/reservations/user/user-456`)
      .set('Authorization', 'Bearer   ');
    expect(res.status).toBe(401);
  });

  it('rejects a token signed with a different secret (forged)', async () => {
    const forged = jwt.sign({}, 'attacker-secret', { subject: 'user-456', expiresIn: '1h' });
    const res = await request(app)
      .get(`${API}/reservations/user/user-456`)
      .set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it('rejects an unsigned token with alg "none"', async () => {
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: 'user-456' })}.`;
    const res = await request(app)
      .get(`${API}/reservations/user/user-456`)
      .set('Authorization', `Bearer ${unsigned}`);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const expired = jwt.sign({}, config.jwtSecret, { subject: 'user-456', expiresIn: -10 });
    const res = await request(app)
      .get(`${API}/reservations/user/user-456`)
      .set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects a validly signed token that has no subject', async () => {
    const noSubject = jwt.sign({ role: 'ADMIN' }, config.jwtSecret, { expiresIn: '1h' });
    const res = await request(app)
      .get(`${API}/reservations/user/user-456`)
      .set('Authorization', `Bearer ${noSubject}`);
    expect(res.status).toBe(401);
  });
});

describe('access control / IDOR (403)', () => {
  it('does not let another user cancel my reservation, and the booking stays active', async () => {
    const id = await bookAs('alice');

    const res = await request(app)
      .patch(`${API}/reservations/${id}/cancel`)
      .set('Authorization', bearer('mallory'));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    const stored = await ReservationModel.findById(id);
    expect(stored?.status).toBe('PENDING');
  });

  it('does not let another user confirm my reservation', async () => {
    const id = await bookAs('alice');

    const res = await request(app)
      .patch(`${API}/reservations/${id}/confirm`)
      .set('Authorization', bearer('mallory'));

    expect(res.status).toBe(403);
  });

  it('lets the owner cancel their own reservation', async () => {
    const id = await bookAs('alice');

    const res = await request(app)
      .patch(`${API}/reservations/${id}/cancel`)
      .set('Authorization', bearer('alice'));

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('CANCELLED');
  });

  it("does not let a user list someone else's bookings", async () => {
    await bookAs('alice');

    const res = await request(app)
      .get(`${API}/reservations/user/alice`)
      .set('Authorization', bearer('mallory'));

    expect(res.status).toBe(403);
  });

  it('does not let a user book in someone else’s name', async () => {
    const res = await request(app)
      .post(`${API}/reservations`)
      .set('Authorization', bearer('mallory'))
      .send({ resourceId: roomId, userId: 'alice', startTime: START, endTime: END });

    expect(res.status).toBe(403);
    expect(await ReservationModel.countDocuments()).toBe(0);
  });
});

describe('POST /api/v1/auth/dev-token', () => {
  it('returns a token that works on the reservation routes', async () => {
    const res = await request(app).post(`${API}/auth/dev-token`).send({ userId: 'alice' });
    expect(res.status).toBe(200);

    await request(app)
      .get(`${API}/reservations/user/alice`)
      .set('Authorization', `Bearer ${res.body.token}`)
      .expect(200);
  });

  it.each([{}, { userId: '' }, { userId: { $ne: null } }])(
    'returns 400 for a bad userId: %j',
    async (body) => {
      const res = await request(app).post(`${API}/auth/dev-token`).send(body);
      expect(res.status).toBe(400);
    },
  );

  it('is switched off (404) when NODE_ENV is production', async () => {
    const original = config.nodeEnv;
    config.nodeEnv = 'production';
    try {
      const res = await request(app).post(`${API}/auth/dev-token`).send({ userId: 'alice' });
      expect(res.status).toBe(404);
    } finally {
      config.nodeEnv = original;
    }
  });

  it('stays on in production only when ENABLE_DEMO_LOGIN is set (class demo deploy)', async () => {
    const originalEnv = config.nodeEnv;
    const originalFlag = config.enableDemoLogin;
    config.nodeEnv = 'production';
    config.enableDemoLogin = true;
    try {
      const res = await request(app).post(`${API}/auth/dev-token`).send({ userId: 'alice' });
      expect(res.status).toBe(200);
    } finally {
      config.nodeEnv = originalEnv;
      config.enableDemoLogin = originalFlag;
    }
  });
});

describe('NoSQL injection and parameter pollution', () => {
  it('rejects a Mongo operator in place of userId (400) and saves nothing', async () => {
    const res = await request(app)
      .post(`${API}/reservations`)
      .set('Authorization', bearer('alice'))
      .send({ resourceId: roomId, userId: { $ne: null }, startTime: START, endTime: END });

    expect(res.status).toBe(400);
    expect(await ReservationModel.countDocuments()).toBe(0);
  });

  it('rejects a Mongo operator in place of resourceId (400)', async () => {
    const res = await request(app)
      .post(`${API}/reservations`)
      .set('Authorization', bearer('alice'))
      .send({ resourceId: { $gt: '' }, userId: 'alice', startTime: START, endTime: END });

    expect(res.status).toBe(400);
  });

  it('strips $where / __proto__ keys from the body without polluting Object.prototype', async () => {
    const res = await request(app)
      .post(`${API}/reservations`)
      .set('Authorization', bearer('alice'))
      .set('Content-Type', 'application/json')
      // written as a raw string because "__proto__" in an object literal sets the
      // prototype instead of making a key, so JSON.stringify would drop it
      .send(
        `{"resourceId": "${roomId}", "userId": "alice", "startTime": "${START}", ` +
          `"endTime": "${END}", "$where": "sleep(1000)", "__proto__": {"isAdmin": true}}`,
      );

    expect(res.status).toBe(201);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
  });

  it.each([
    '?type[$ne]=ROOM',
    '?$where=1',
    '?type=ROOM&type=LAB',
    '?isAvailable=true&isAvailable=false',
  ])('rejects the query string %s with 400', async (query) => {
    const res = await request(app).get(`${API}/resources${query}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a date-time that is far too long before running the regex', async () => {
    const res = await request(app)
      .post(`${API}/reservations`)
      .set('Authorization', bearer('alice'))
      .send({
        resourceId: roomId,
        userId: 'alice',
        startTime: `2026-12-01T10:00:00.${'1'.repeat(5000)}Z`,
        endTime: END,
      });

    expect(res.status).toBe(400);
  });
});
