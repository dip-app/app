import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

// getRewardCodesV1: placeholder reward codes derived from the reward id and the caller's uid.
const schema = JSON.parse(readFileSync(new URL('../v1/models.schema.json', import.meta.url)));
const ajv = new Ajv({strict: true});
addFormats(ajv);
const validate = name => ajv.compile({...schema, $ref: `#/$defs/${name}`});
const accepts = (name, value) => { const check = validate(name); assert.equal(check(value), true, `${name}: ${JSON.stringify(check.errors)}`); };
const rejects = (name, value, label = '') => assert.equal(validate(name)(value), false, `${name} should reject ${label || JSON.stringify(value)}`);

test('getRewardCodesV1 request is strict', () => {
  accepts('GetRewardCodesRequest', {contractVersion: 1});
  accepts('GetRewardCodesRequest', {contractVersion: 1, rewardIds: ['challenge-strava', 'strava']});
  rejects('GetRewardCodesRequest', {contractVersion: 2});
  rejects('GetRewardCodesRequest', {contractVersion: 1, rewardIds: ['Strava']});
  rejects('GetRewardCodesRequest', {contractVersion: 1, rewardIds: Array.from({length: 21}, (_, i) => `r-${i}`)});
  rejects('GetRewardCodesRequest', {contractVersion: 1, uid: 'someone-else'}, 'a supplied uid');
});

test('getRewardCodesV1 response carries XXXXX-XXXXX codes', () => {
  accepts('GetRewardCodesResponse', {contractVersion: 1, rewards: [{id: 'challenge-strava', code: 'QG88C-0TP7S'}]});
  rejects('GetRewardCodesResponse', {contractVersion: 1, rewards: [{id: 'strava', code: 'DIP-STRAVA-3M'}]});
  rejects('GetRewardCodesResponse', {contractVersion: 1});
});

// redeemRewardV1: a persisted, idempotent redemption per member and reward.
test('redeemRewardV1 request is strict', () => {
  accepts('RedeemRewardRequest', {contractVersion: 1, rewardId: 'challenge-strava'});
  rejects('RedeemRewardRequest', {contractVersion: 1});
  rejects('RedeemRewardRequest', {rewardId: 'strava'});
  rejects('RedeemRewardRequest', {contractVersion: 2, rewardId: 'strava'});
  rejects('RedeemRewardRequest', {contractVersion: 1, rewardId: 'Strava'});
  rejects('RedeemRewardRequest', {contractVersion: 1, rewardId: 'x'.repeat(41)});
  rejects('RedeemRewardRequest', {contractVersion: 1, rewardId: 'strava', uid: 'someone-else'}, 'a supplied uid');
});

test('redeemRewardV1 response carries the stored redemption', () => {
  const redemption = {rewardId: 'challenge-strava', code: 'QG88C-0TP7S', redeemedAt: '2026-12-11T10:00:00.000Z'};
  accepts('RedeemRewardResponse', {contractVersion: 1, redemption, alreadyRedeemed: false});
  accepts('RedeemRewardResponse', {contractVersion: 1, redemption, alreadyRedeemed: true});
  rejects('RedeemRewardResponse', {contractVersion: 1, redemption});
  rejects('RedeemRewardResponse', {contractVersion: 1, redemption: {...redemption, code: 'DIP-STRAVA-3M'}, alreadyRedeemed: false});
  rejects('RedeemRewardResponse', {contractVersion: 1, redemption: {...redemption, redeemedAt: 'yesterday'}, alreadyRedeemed: false});
  rejects('RedeemRewardResponse', {contractVersion: 1, redemption: {rewardId: 'strava', code: 'QG88C-0TP7S'}, alreadyRedeemed: false});
});
