const artifactPath = (name) => `runs/{runId}/stages/{stageId}/attempts/{attempt}/artifacts/${name}`;

const output = (artifactId, artifactType, fileName, contractRef = null) => ({
  artifactId, artifactType, contractRef, pathTemplate: artifactPath(fileName), consumers: [{ type: 'external', id: 'v1-3-review' }]
});

function stage({ id, key, name, dependencies, outputs }) {
  return {
    id,
    key,
    name,
    dependencies,
    outputs,
    gate: { requiredEvidenceKinds: ['artifact'] },
    retry: { automaticAllowed: true, maxAutomaticAttempts: 3, findingCodePrefix: `V1_3_${key.toUpperCase().replaceAll('-', '_')}_` }
  };
}

export const templateProjectManifest = Object.freeze({
  schemaVersion: '0.1.0',
  manifestId: 'template-project-v1-3',
  evidenceContracts: { manifest: 'EvidenceManifest', finding: 'ValidationFinding' },
  stages: [
    stage({ id: 7, key: 'validate', name: 'Validate TemplateProject', dependencies: [], outputs: [
      output('validation-report', 'report', 'validation-report.json', 'ValidationFinding'),
      output('asset-manifest', 'data-pack', 'asset-manifest.json', 'AssetManifest')
    ] }),
    stage({ id: 8, key: 'build', name: 'Build inherited StudioCore editor', dependencies: [7], outputs: [output('studio-editor-html', 'build', 'TemplateProject.html')] }),
    stage({ id: 9, key: 'export', name: 'Export inherited StudioCore playable', dependencies: [8], outputs: [
      output('playable-html', 'build', 'TemplateProject.playable.html'),
      output('export-job', 'report', 'export-job.json', 'ExportJob')
    ] })
  ]
});
