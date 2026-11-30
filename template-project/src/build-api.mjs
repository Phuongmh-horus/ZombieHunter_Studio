import { createHash } from 'node:crypto';

export function createExportJob({ source, artifactPath, jobId, projectId, inputRevision, profileId }) {
  return {
    schemaVersion: '0.1.0',
    jobId,
    projectId,
    inputRevision,
    profileId,
    state: 'succeeded',
    deterministic: true,
    artifact: {
      path: artifactPath,
      sha256: createHash('sha256').update(source).digest('hex'),
      bytes: Buffer.byteLength(source)
    }
  };
}
