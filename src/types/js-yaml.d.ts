declare module 'js-yaml' {
  interface LoadOptions {
    schema?: unknown;
  }
  interface TypeOptions {
    kind: 'scalar' | 'sequence' | 'mapping';
    resolve?: (data: unknown) => boolean;
    construct?: (data: unknown) => unknown;
    instanceOf?: unknown;
    represent?: unknown;
  }
  const yaml: {
    load(text: string, options?: LoadOptions): unknown;
    JSON_SCHEMA: { extend(types: unknown): unknown };
    Type: new (tag: string, options: TypeOptions) => unknown;
  };
  export default yaml;
}
