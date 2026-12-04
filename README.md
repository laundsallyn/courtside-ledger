# Courtside 球星卡行情

[公开网站](https://laundsallyn.github.io/courtside-ledger/)使用 GitHub Pages。仓库中的 `docs/index.html` 是可直接打开的演示版。生产页面由 [Courtside Pages 工作流](https://github.com/laundsallyn/courtside-ledger/actions/workflows/courtside-pages.yml)生成和发布。

## 启用 CompSniper 成交行情

默认数据源为 CompSniper。先在 [CompSniper Dashboard → API keys](https://compsniper.com/dashboard) 创建密钥，再到 [GitHub Actions Secrets](https://github.com/laundsallyn/courtside-ledger/settings/secrets/actions) 新建 `COMPSNIPER_API_KEY`。密钥供 GitHub Actions 使用。

在 [Courtside Pages](https://github.com/laundsallyn/courtside-ledger/actions/workflows/courtside-pages.yml) 点 **Run workflow**。选中 **Collect today's configured market data** 采集球星卡行情。也可以勾选 **Run one Nintendo Switch OLED CompSniper API test** 执行连通性测试，日志只输出中位价、币种和样本量。若本机已在环境变量中配置 `COMPSNIPER_API_KEY`，可运行 `node scripts/compsniper-smoke.mjs`。

试点使用已核对的五个系列、十四张卡。默认每天查询目录前 3 张，每次每张请求一页，最多消耗 93 次/月（按 31 天计），手动测试和账户的其他查询另计。可在 [Actions Variables](https://github.com/laundsallyn/courtside-ledger/settings/variables/actions) 通过 `COMPSNIPER_DAILY_CARDS` 调整每日追踪数，范围为 1–14。十四张每日采集最多约 434 次/月。 [套餐额度](https://compsniper.com/pricing)

成交取自 eBay 美国站。按赛季、卡号、版本和裸卡／PSA 9／PSA 10 分开计算。Best Offer 只保留已知的实际出价，金额不含运费。7 日成交均价以成交笔数加权，涨跌幅比较有成交的相邻自然日。成交日期使用 eBay 返回的日期，任务每天新加坡时间 10:00 触发。网站发布日级聚合值、成交笔数及 eBay 搜索链接。没有匹配成交或暂时超出试点范围的卡显示空值，上游错误时保留上一次发布。 [CompSniper 说明](https://compsniper.com/methodology) · [使用条款](https://api.compsniper.com/terms)

## SportsCardsPro 备选数据源

在 Actions Variables 中把 `COURTSIDE_PRICE_SOURCE` 设为 `sportscardspro`，可使用下方批量快照接入方式。设为 `demo` 并手动发布，可恢复演示页面。

1. 到 [SportsCardsPro 联系页](https://www.sportscardspro.com/page/contact-us)找 **Commercial Data Licenses**。申请书面授权，说明公开站点的地址、最近三年 Topps NBA 系列、裸卡／Grade 9／PSA 10、卡图和每日快照展示，以及采集时区与更新频率。请对方提供获授权的批量数据交付方式，并确认每天新加坡时间 10:00 是否已有当天数据。
2. 在仓库的 [Actions Secrets](https://github.com/laundsallyn/courtside-ledger/settings/secrets/actions)存入 `SCP_FEED_URL`。值是下文描述的授权快照清单 HTTPS 地址。如果该地址需要 Bearer 认证，再添加 `SCP_FEED_TOKEN`。经授权的数据提供方如采用其他认证或文件格式，需要按其实际交付方式适配。SportsCardsPro 普通订阅的 API token 使用 `t` 参数，无法直接替代此处的 Bearer token。
3. 获得公开展示许可后，在 [Actions Variables](https://github.com/laundsallyn/courtside-ledger/settings/variables/actions)创建 `SCP_REPUBLICATION_ALLOWED`，值为 `true`。
4. 在 [Courtside Pages](https://github.com/laundsallyn/courtside-ledger/actions/workflows/courtside-pages.yml)点击 **Run workflow**，选择 `main` 并保留采集勾选。成功的运行摘要会列出快照日期、系列数和卡牌数。之后工作流每天 02:00 UTC（新加坡 10:00）触发。

[SportsCardsPro Premium](https://www.sportscardspro.com/sportscardspro-premium)列出普通订阅选项。付费用户可在 SportsCardsPro 的 **Subscription → API/Download** 查看普通 API token。普通 API 主要适合逐卡查价，标准 CSV 按系列下载；限速与商用许可见 [API 文档](https://www.sportscardspro.com/api-documentation)。全量每日采集采用书面许可约定的批量数据，避免用逐卡接口扫全库。

## 授权数据格式

`SCP_FEED_URL` 返回当天（新加坡日期）的 HTTPS JSON 清单。它是本项目的数据接入格式。如果供应商交付标准 CSV，可用官方价格列配合带同一卡 ID 的产品清单数据。需要确认交付覆盖范围含近三年的各 Topps NBA 系列、插卡与变体。

```json
{
  "date": "2026-12-03",
  "currency": "USD",
  "complete": true,
  "cardCount": 1,
  "cards": [{
    "id": "示例卡的 SportsCardsPro ID",
    "productId": "2025-topps-chrome",
    "product": "2025–26 Topps Chrome",
    "releaseDate": "2025-12-18",
    "playerId": "cooper-flagg",
    "player": "Cooper Flagg",
    "playerZh": "库珀·弗拉格",
    "team": "DAL",
    "name": "Cooper Flagg [Refractor]",
    "number": "251",
    "parallel": "Refractor",
    "rookie": true,
    "image": null,
    "sourceUrl": "https://www.sportscardspro.com/game/basketball-cards-2025-topps-chrome/cooper-flagg-refractor-251",
    "prices": { "raw": 1250, "grade9": null, "psa10": null }
  }]
}
```

- 直接 JSON 使用整数美元分，缺价使用 `null`。上面的价格仅用于说明格式。
- 分片 JSON 用 `parts` 同域地址数组替换 `cards`。每个分片返回 `{ "date": "YYYY-MM-DD", "cards": [...] }`，`cardCount` 是所有分片的合计，卡 ID 全局唯一。
- CSV 方案用同域字段 `csv` 和 `catalog` 替换 `cards`。CSV 必须带 `id`、`loose-price`、`graded-price` 与 `manual-only-price`，金额用美元。目录返回同日的 `{date,cards}`，每张卡提供上面的元数据字段。`id` 集合必须和 CSV 一致，`cardCount` 是合并前的行数。
- 发行日使用产品实际发行日，球队使用卡面或 Topps 官方清单所标的球队代码。卡图使用获授权且可直接公开访问的 HTTPS 链接。网页会把用户带到 SportsCardsPro 原卡详情页。

## 更新与历史

采集成功后，工作流从已发布站点保留最近八个自然日所需的快照，并发布新的 Pages 产物。报价和凭据保存在不同位置。凭据在 Actions Secrets，公开报价只在 Pages 产物和已部署网站里，Git 提交不包含报价快照。

覆盖范围按实际发行日滚动三年。当日价格使用同日快照，日涨跌幅与前一自然日同品相比较，缺任一天则显示空值。7 日均价包含当天，只计算窗口内已有价格的天数。官方普通接口无历史估值，首日开始累积，详情会显示有效天数。采集失败时，GitHub Pages 会继续提供上次成功部署。

GitHub Actions 到点会排队，整点可能延迟。公开仓库长期无活动时，GitHub 可能停用定时工作流。需要撤下报价时，将 `SCP_REPUBLICATION_ALLOWED` 设为 `false`，再手动运行工作流并取消采集勾选，发布演示页。历史工作流产物的清理按授权约定处理。

## 本地开发

运行 `npm run build`、`npm test` 和 `npm run dev`，打开 `http://127.0.0.1:4173`。用 `node scripts/export-demo.mjs docs/index.html` 更新可离线打开的演示版。
