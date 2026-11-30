// 品牌与分发配置（gmcut 发行版）：产品名称、官网、仓库、更新源与遥测地址统一从这里读取，
// 各端不再写死上游 Toonflow 的地址。说明见 .agent/gatemuxContext.md。
const repository = "https://github.com/emmelleai/gmcut";

export default {
  name: "gmcut",
  website: "https://gmcut.gatemux.cn",
  repository,
  repositoryName: "emmelleai/gmcut",
  releasesUrl: `${repository}/releases/latest`,
  // 桌面更新源：官方源为阿里云 OSS + CDN（发布流水线同步），GitHub 源作为备用。
  officialUpdateUrl: "https://gmcut.gatemux.cn/releases/latest",
  githubUpdateUrl: `${repository}/releases/latest/download`,
  // 匿名遥测上报地址；留空时不上报。
  telemetryUrl: "",
};
