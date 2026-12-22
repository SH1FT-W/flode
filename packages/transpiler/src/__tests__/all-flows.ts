/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPlainObject } from '@flode/shared';
import { loadHaYaml } from '../yaml';

const REPO = join(__dirname, '../../../..');

export interface Flow {
  name: string;
  config: Record<string, unknown>;
  kind: 'automation' | 'script';
}

/** Every automation and script the tests and the release gate have. */
export const FLOWS: Flow[] = ['__tests__/yaml-automation-fixtures', 'dev/gate/flows'].flatMap(
  (dir) =>
    readdirSync(join(REPO, dir))
      .filter((name) => name.endsWith('.yaml'))
      .sort()
      .map((name) => {
        const loaded = loadHaYaml(readFileSync(join(REPO, dir, name), 'utf8'));
        const config = Array.isArray(loaded) ? loaded[0] : loaded;
        if (!isPlainObject(config)) throw new Error(`${name}: not a mapping`);
        return { name, config, kind: 'sequence' in config ? 'script' : 'automation' };
      })
);
