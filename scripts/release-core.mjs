export function releaseTagFor(packageName, version) {
  return packageName === "dsh-token-insights"
    ? `dsh-token-insights-v${version}`
    : `v${version}`;
}

export function isNewBrandFirstRelease(packageJson, version) {
  return Boolean(packageJson && packageJson.name === "dsh-token-insights" && packageJson.version === version);
}

export function upsertMarketPluginVersion(market, { packageJson, version, commit, timestamp, zh, en }) {
  if (packageJson?.name !== "dsh-token-insights") throw new Error("upsertMarketPluginVersion only updates dsh-token-insights; legacy packages are not listed in Discover");
  let plugin = market.plugins.find((item) => item.name === packageJson.name);
  const repo = String(packageJson.repository?.url || 'https://github.com/Amer-CN/dsh-token-insights').replace(/\.git$/, '');
  const webRepo = repo.replace(/^git\+/, '');
  const rawRepo = webRepo.replace(/^https:\/\/github\.com\//, 'https://raw.githubusercontent.com/');
  if (!plugin) {
    plugin = {
      name: packageJson.name,
      title: { en: en.meta.title, zh: zh.meta.title },
      description: { en: en.meta.description, zh: zh.meta.description },
      author: "Amer-CN",
      homepage: webRepo,
      repository: { url: webRepo },
      icon: `${rawRepo}/main/icon.svg`,
      metadata: { keywords: packageJson.keywords || [], labels: [], sortKeys: {} },
      versions: [],
    };
    market.plugins.push(plugin);
  }
  if (packageJson.name === 'dsh-token-insights') plugin.icon = `${rawRepo}/main/icon.svg`;
  const entry = {
    version,
    publishTimestamp: timestamp,
    source: { type: "git", url: `${repo}.git`, commit },
    engines: { dsh: packageJson.engines?.dsh || ">=0.2.1-rc.1" },
  };
  plugin.versions = [entry, ...(plugin.versions || []).filter((item) => item.version !== version)];
  return market;
}
