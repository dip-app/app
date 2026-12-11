import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp } from 'firebase/firestore';

// Team-targeted events: `audience` is ['all'] or the event's teamIds; members see an event when it shares an entry
// with ['all'] + their users/{uid}.teamIds. Legacy documents without `audience` stay open to the whole company.
let env: RulesTestEnvironment;
const company = 'audience-alpha';
const start = Timestamp.fromMillis(2_000_000_000_000);
const client = (uid: string) => env.authenticatedContext(uid, { email_verified: true }).firestore();
const events = `companies/${company}/events`;

/** The iOS feed: tenant, status in, startTime range, ordered by startTime + __name__, bounded. */
function feed(uid: string, audience?: string[]) {
  let query = client(uid).collection(events).where('companyId', '==', company)
    .where('status', 'in', ['scheduled', 'completed']).where('startTime', '>=', start);
  if (audience) query = query.where('audience', 'array-contains-any', audience);
  return query.orderBy('startTime').orderBy('__name__').limit(100);
}

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-dip', firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('gcp/firestore.rules', 'utf8') } });
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const users: Array<[string, string, string[] | undefined]> = [
      ['aud-eng', 'member', ['eng']],
      ['aud-ops', 'member', ['ops']],
      ['aud-none', 'member', undefined],
      ['aud-joined', 'member', []],
      ['aud-organizer', 'organizer', []],
      ['aud-many', 'member', [...Array.from({ length: 10 }, (_, i) => `team-${i}`), 'eng', 'ops']],
    ];
    for (const [uid, role, teamIds] of users) {
      await db.doc(`users/${uid}`).set({ companyId: company, role, ...(teamIds ? { teamIds } : {}) });
    }
    const base = { companyId: company, status: 'scheduled', startTime: start };
    await db.doc(`${events}/everyone`).set({ ...base, title: 'everyone', teamIds: [], audience: ['all'] });
    await db.doc(`${events}/eng-only`).set({ ...base, title: 'eng', teamIds: ['eng'], audience: ['eng'] });
    await db.doc(`${events}/eng-ops`).set({ ...base, title: 'eng+ops', teamIds: ['eng', 'ops'], audience: ['eng', 'ops'] });
    await db.doc(`${events}/legacy`).set({ ...base, title: 'legacy' });
    await db.doc(`${events}/eng-only/rsvps/aud-joined`).set({ companyId: company, eventId: 'eng-only', userId: 'aud-joined', status: 'going' });
    await db.doc(`${events}/eng-only/rsvps/aud-eng`).set({ companyId: company, eventId: 'eng-only', userId: 'aud-eng', status: 'going' });
    await db.doc(`${events}/eng-only/photos/p1`).set({ companyId: company, eventId: 'eng-only', uploaderId: 'aud-eng' });
    await db.doc(`${events}/eng-only/photos/p1/comments/c1`).set({ companyId: company, photoId: 'p1', authorId: 'aud-eng', text: 'hi' });
  });
});
after(async () => { await env?.cleanup(); });

test('a team member gets the team event and lists it through the audience-filtered feed', async () => {
  await assertSucceeds(client('aud-eng').doc(`${events}/eng-only`).get());
  await assertSucceeds(client('aud-eng').doc(`${events}/eng-ops`).get());
  const page = await assertSucceeds(feed('aud-eng', ['all', 'eng']).get());
  assert.deepEqual(page.docs.map(d => d.id).sort(), ['eng-only', 'eng-ops', 'everyone']);
  const ops = await assertSucceeds(feed('aud-ops', ['all', 'ops']).get());
  assert.deepEqual(ops.docs.map(d => d.id).sort(), ['eng-ops', 'everyone']);
});

test('a member outside the team is denied the event and any feed that could return it', async () => {
  await assertFails(client('aud-ops').doc(`${events}/eng-only`).get());
  await assertFails(client('aud-none').doc(`${events}/eng-only`).get());
  // Without an audience filter the query could return team events: denied (rules are not filters).
  await assertFails(feed('aud-ops').get());
  await assertFails(feed('aud-none').get());
  // Claiming a team the member is not in is denied.
  await assertFails(feed('aud-ops', ['all', 'eng']).get());
  // Only the company-wide events for a member without teams.
  const page = await assertSucceeds(feed('aud-none', ['all']).get());
  assert.deepEqual(page.docs.map(d => d.id), ['everyone']);
});

test('the album and attendee rows of a team event follow its audience', async () => {
  for (const uid of ['aud-eng', 'aud-joined', 'aud-organizer']) {
    const db = client(uid);
    await assertSucceeds(db.doc(`${events}/eng-only/photos/p1`).get());
    await assertSucceeds(db.collection(`${events}/eng-only/photos`).limit(10).get());
    await assertSucceeds(db.doc(`${events}/eng-only/photos/p1/comments/c1`).get());
    await assertSucceeds(db.collection(`${events}/eng-only/rsvps`).where('companyId', '==', company).where('status', '==', 'going').limit(10).get());
  }
  const outsider = client('aud-ops');
  await assertFails(outsider.doc(`${events}/eng-only/photos/p1`).get());
  await assertFails(outsider.collection(`${events}/eng-only/photos`).limit(10).get());
  await assertFails(outsider.doc(`${events}/eng-only/photos/p1/comments/c1`).get());
  await assertFails(outsider.collection(`${events}/eng-only/photos/p1/comments`).limit(10).get());
  await assertFails(outsider.doc(`${events}/eng-only/rsvps/aud-eng`).get());
  await assertFails(outsider.collection(`${events}/eng-only/rsvps`).where('companyId', '==', company).where('status', '==', 'going').limit(10).get());
  // A missing own row stays observable ("not joined yet").
  const own = await assertSucceeds(outsider.doc(`${events}/eng-only/rsvps/aud-ops`).get());
  assert.equal(own.exists, false);
});

test('organizers see every event, with or without an audience filter', async () => {
  await assertSucceeds(client('aud-organizer').doc(`${events}/eng-only`).get());
  const page = await assertSucceeds(feed('aud-organizer').get());
  assert.deepEqual(page.docs.map(d => d.id).sort(), ['eng-only', 'eng-ops', 'everyone', 'legacy']);
});

test('a legacy event without audience stays readable by every member', async () => {
  for (const uid of ['aud-eng', 'aud-ops', 'aud-none']) await assertSucceeds(client(uid).doc(`${events}/legacy`).get());
});

test('a member with their own RSVP row can still get a team event they are not targeted by', async () => {
  await assertSucceeds(client('aud-joined').doc(`${events}/eng-only`).get());
  // The feed stays audience-only: the joined event comes from My Events, not the feed.
  await assertFails(feed('aud-joined').get());
});

test('the feed fits Firestore query limits with status in [2 values] and at most 12 audience values', async () => {
  // Normalized, the query has (statuses x audience values) disjunctions of 4 filters each and Firestore caps a query at
  // 100 filters: 2 x 12 = 24 disjunctions (96 filters) is the maximum, so the app sends ['all'] + at most 11 teamIds.
  const many = ['all', ...Array.from({ length: 10 }, (_, i) => `team-${i}`), 'eng'];
  const page = await assertSucceeds(feed('aud-many', many).get());
  assert.deepEqual(page.docs.map(d => d.id).sort(), ['eng-only', 'eng-ops', 'everyone']);
  // A 13th value is over the limit even when every value is one of the member's teams (Firestore rejects the query itself).
  await assert.rejects(feed('aud-many', [...many, 'ops']).get(), /100 filters/);
});
