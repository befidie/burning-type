import { appAcceptance } from "../src/app/app-acceptance-data";

type DomainSpecFile = `e2e/product-${string}.spec.ts`;
type ScenarioRegistry = ReadonlyMap<string, () => void>;

/** Registers the browser tests for the acceptance rows assigned to one domain spec file. */
export function domainScenarios(file: DomainSpecFile, ...registries: readonly ScenarioRegistry[]): void {
  domainScenariosExcept(file, [], ...registries);
}

/**
 * Same as `domainScenarios`, but skips `inlineNames`: tests the spec file declares itself
 * (video artifact inspection must be called from the spec module that owns the test).
 */
export function domainScenariosExcept(
  file: DomainSpecFile,
  inlineNames: readonly string[],
  ...registries: readonly ScenarioRegistry[]
): void {
  const names = [
    ...new Set(
      appAcceptance.filter((row) => row.browser.file === file).map((row) => row.browser.testName),
    ),
  ];
  for (const name of names) {
    if (inlineNames.includes(name)) continue;
    const register = registries.map((registry) => registry.get(name)).find(Boolean);
    if (!register) throw new Error(`No browser scenario implements "${name}".`);
    register();
  }
}
