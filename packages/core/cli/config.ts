export type ProjectConfig = {
  readonly entry: string,
  readonly watch: string[],
  readonly outDir?: string
};

export function defineConfig(config: ProjectConfig) {
  return config;
}
