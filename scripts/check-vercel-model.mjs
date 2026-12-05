import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';

const artifacts = new URL('../ml/sentiment/artifacts/', import.meta.url);

async function sha256(filename) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(new URL(filename, artifacts))) hash.update(chunk);
  return hash.digest('hex');
}

try {
  const manifest = JSON.parse(await readFile(new URL('mlp-inference-manifest.json', artifacts), 'utf8'));
  const [source, inference] = await Promise.all([sha256('mlp.joblib'), sha256('mlp-inference.joblib')]);
  if (manifest.sourceSha256 !== source || manifest.inferenceSha256 !== inference) {
    throw new Error('The saved checksums do not match the MLP artifacts.');
  }
  console.log('Vercel MLP inference artifact verified.');
} catch (error) {
  console.error(`Vercel MLP artifact check failed. ${error.message}`);
  console.error('Regenerate it from the project root with python -m scripts.compact_mlp.');
  process.exitCode = 1;
}
