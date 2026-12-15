import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const TEST_DIR = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(TEST_DIR, '../..');
export const FIXTURES_DIR = path.join(TEST_DIR, 'fixtures');
export const PAGES_DIR = path.join(FIXTURES_DIR, 'pages');
export const MEDIA_DIR = path.join(FIXTURES_DIR, 'media');
