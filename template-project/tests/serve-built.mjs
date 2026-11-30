import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadProjectContext, templateProjectRoot } from '../src/project-context.mjs';

const { config } = await loadProjectContext();

const port = Number(process.env.TEMPLATE_PROJECT_SMOKE_PORT ?? 4173);
const routes = new Map([
  ['/', resolve(templateProjectRoot, config.outputs.editor)],
  ['/TemplateProject.html', resolve(templateProjectRoot, config.outputs.editor)],
  ['/playable.html', resolve(templateProjectRoot, 'build', 'export', 'TemplateProject.html')]
]);
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, `http://127.0.0.1:${port}`).pathname;
  const file = routes.get(pathname);
  if (!file) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(await readFile(file));
  } catch (error) {
    response.writeHead(500).end(error.message);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`TemplateProject StudioCore build: http://127.0.0.1:${port}/TemplateProject.html`);
});
