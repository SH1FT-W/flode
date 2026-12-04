/** A value that comes from a blueprint's input: written as `!input <key>` in YAML. */
export class BlueprintInput {
  constructor(readonly key: string) {}
}
