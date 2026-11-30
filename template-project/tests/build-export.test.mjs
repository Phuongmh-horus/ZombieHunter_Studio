import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createExportJob } from '../src/build-api.mjs';

test('export job satisfies the frozen deterministic artifact shape', () => {
  const source = 'window.TemplateProjectSmoke = { ok: true };\n';
  const job = createExportJob({
    source,
    artifactPath: 'build/export/TemplateProject.html',
    jobId: 'template-project-v1-export',
    projectId: 'template-project-v1',
    inputRevision: 'sample-input-v1',
    profileId: 'local-browser-smoke'
  });

  assert.deepEqual(job, {
    schemaVersion: '0.1.0',
    jobId: 'template-project-v1-export',
    projectId: 'template-project-v1',
    inputRevision: 'sample-input-v1',
    profileId: 'local-browser-smoke',
    state: 'succeeded',
    deterministic: true,
    artifact: {
      path: 'build/export/TemplateProject.html',
      sha256: createHash('sha256').update(source).digest('hex'),
      bytes: Buffer.byteLength(source)
    }
  });
});
