import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: {
    max: 4,
    max_bytes: 262144
  },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000
};

mkdirSync(outputDir, { recursive: true });

const gameSrc = join(here, 'game');
const gameDest = join(outputDir, 'game');
cpSync(gameSrc, gameDest, { recursive: true });
console.log(gameDest);

const screenshotsSrc = join(here, 'screenshots');
const screenshotsDest = join(outputDir, 'screenshots');
cpSync(screenshotsSrc, screenshotsDest, { recursive: true });
console.log(screenshotsDest);

const dossierBytes = buildDossier(outputDir, caps);
const dossierPath = join(outputDir, 'dossier.json');
writeFileSync(dossierPath, dossierBytes);
console.log(dossierPath);
