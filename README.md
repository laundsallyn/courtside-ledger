# Courtside 球星卡行情

GitHub Pages 从 `main` 分支的 `/docs` 目录发布。网站包含卡牌搜索、产品和球队筛选、估值品相切换及价格历史视图。Pages 上展示示例卡牌与模拟报价。

运行 `node scripts/export-demo.mjs docs/index.html` 更新发布页面。也可运行 `npm run build`、`npm test` 和 `npm run dev`，在本机打开 `http://127.0.0.1:4173`。

## SportsCardsPro 数据接入

真实行情的读取与每日快照由 `lib/worker.mjs` 中的 Worker 负责，需要单独的服务端部署与数据授权。GitHub Pages 提供静态页面托管。

在 Sites 的服务端环境变量中设置 `SCP_FEED_URL`，以及数据源需要的 `SCP_FEED_TOKEN`。地址须指向获授权的 HTTPS 批量行情，响应格式如下。SportsCardsPro 的标准接口提供当前价格，可由已获授权的数据导出适配后提供此格式。需要将官方清单中的卡面球队、实际发行日、球员与产品归组按 SportsCardsPro 卡牌 ID 合并。原卡图片与价格数据应对应同一变体。

```json
{
  "date": "2026-12-03",
  "currency": "USD",
  "complete": true,
  "cardCount": 1,
  "cards": [
    {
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
    }
  ]
}
```

示例价格仅用于说明格式。所有价格字段使用美元分。API 的 `loose-price`、`graded-price`、`manual-only-price` 分别映射至 `raw`、`grade9`、`psa10`。API 返回整数分，CSV 返回美元。无估值使用 `null`。多文件时用同域 `parts` 地址列表替换 `cards`，各文件返回 `{date,cards}`，每个文件上限 4 MB。

网站按新加坡日期存储快照，同一天的重复采集复用成功结果。7 日均价使用含今天在内的七个自然日的可用快照，日涨跌幅需要当天和前一自然日的同品相报价。目录按发行日期滚动三年。

## 运行采集

通过站点的私有工具调用 `snapshot_status` 检查存储和数据源。确认有授权数据后，调用 `collect_daily_prices`，再调用 `snapshot_status` 核对成功日期和数量。值班任务使用相同工具，时区为 `Asia/Singapore`，每天 10:00。采集需要能够以当前新加坡日期提供完整数据的上游。若源订阅终止，按授权约定移除所需数据。
