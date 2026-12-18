import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { copy, project, supportLinks } from '../src/client/config/support';

test('links match the issue repository, README support section and GitHub funding entry', () => {
  const readme = readFileSync('README.md', 'utf8');
  const funding = readFileSync('.github/FUNDING.yml', 'utf8');
  const { github, donation } = supportLinks();
  assert.ok(github && donation);
  assert.equal(github, readme.match(/\[open an issue\]\((https:\/\/github.com\/[^)]+)\/issues\)/)?.[1]);
  assert.equal(donation, 'https://nowpayments.io/donation/hesam_innovation');
  assert.equal(funding.trim(), `custom: ["${donation}"]`);
  assert.equal(readme.split('### Support this project\n').length, 2);
  assert.ok(readme.includes(`[${copy.star}](${github})`));
  assert.ok(readme.includes(`[${copy.support}](${donation})`));
  assert.ok(copy.contribute.includes('Dreamwebapp'));
});

test('a private, unknown or different build cannot publish the project actions', () => {
  for (const repo of [null, '', 'other/fork', 'eamaster/another-project']) {
    assert.deepEqual(supportLinks(repo), { github: null, donation: null });
  }
  assert.deepEqual(supportLinks(project.publicRepository), supportLinks());
});

test('untrusted URLs, credentials, traversal and malformed handles fail closed', () => {
  for (const invalid of ['', 'http://evil.test', '//evil.test', 'name?x', 'name#id', 'a@b',
    'a%2fb', 'a\\b', '../name', 'a/..', 'a/b/extra', ' name', 'name\n']) {
    assert.equal(supportLinks(invalid, { ...project, publicRepository: invalid }).github, null);
    assert.equal(supportLinks(undefined, { ...project, donationHandle: invalid }).donation, null);
  }
  assert.equal(supportLinks(undefined, { ...project, recipient: '' }).donation, null);
});
