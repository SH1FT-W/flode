import { describe, expect, it } from 'vitest';
import { FlowTranspiler } from '../FlowTranspiler';
import { normalizeHaConfig } from '../ha-equal';
import { buildAutomationSaveConfig } from '../save-config';
import { dumpHaYaml } from '../yaml';

/** Opens and saves `config` the way the panel does. */
async function panelSave(config: Record<string, unknown>) {
  const transpiler = new FlowTranspiler();
  const parsed = await transpiler.fromYaml(dumpHaYaml(config), { keepBlocks: true });
  if (!parsed.graph) throw new Error(parsed.errors?.join('\n') ?? 'not parsed');
  const saved = buildAutomationSaveConfig(transpiler, parsed.graph, {
    alias: parsed.graph.name,
    description: '',
  });
  return { warnings: parsed.warnings ?? [], config: normalizeHaConfig(saved.config) };
}

const automation = (parts: Record<string, unknown>) => ({
  alias: 'Fields',
  triggers: [{ trigger: 'state', entity_id: 'input_text.a' }],
  actions: [{ action: 'light.turn_on' }],
  ...parts,
});

describe('fields HA has a meaning for survive opening and saving', () => {
  it.each([
    [
      'a wait for a trigger FLODE cannot model',
      { wait_for_trigger: [{ trigger: 'mqtt', topic: 'a/b', payload: true }], timeout: 5 },
    ],
    [
      'a wait for a nested trigger list',
      { wait_for_trigger: [{ triggers: [{ trigger: 'state', entity_id: 'a.b' }] }] },
    ],
    ['clearing the conversation response', { set_conversation_response: null }],
    ['a note on a conversation response', { set_conversation_response: 'Hi', note: 'Why' }],
    [
      'note and continue_on_error of a variables step',
      { variables: { a: 1 }, note: 'Why', continue_on_error: true },
    ],
    ['continue_on_error: false', { action: 'a.b', continue_on_error: false }],
    ['error: false of a stop', { stop: 'Done', error: false }],
  ])('%s', async (_name, step) => {
    const config = automation({ actions: [step, { action: 'light.turn_off' }] });
    const saved = await panelSave(config);
    expect(saved.config).toEqual(normalizeHaConfig(config));
    expect(saved.warnings).toEqual([]);
  });

  it("empty text in triggers and conditions (`state: ''`, `to: ''`, `payload: ''`)", async () => {
    const config = automation({
      triggers: [
        { trigger: 'state', entity_id: 'input_text.a', to: '' },
        { trigger: 'mqtt', topic: 'a/b', payload: '' },
      ],
      conditions: [
        { condition: 'state', entity_id: 'input_text.a', state: '' },
        { condition: 'not', conditions: [{ condition: 'state', entity_id: 'a.b', state: '' }] },
      ],
      actions: [{ condition: 'state', entity_id: 'input_text.a', state: '' }, { stop: 'x' }],
    });
    expect((await panelSave(config)).config).toEqual(normalizeHaConfig(config));
  });
});
