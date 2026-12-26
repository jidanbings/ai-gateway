/**
 * 对外模型目录。
 *
 * /v1/models 与首页共用同一份口径：只列出「已启用且当前至少有一个启用渠道能服务」
 * 的模型。否则调用方会在列表里看到没有任何渠道映射的模型，选中后才收到
 * 「没有可用渠道支持模型」—— 列表结构与真实可调用能力不一致。
 *
 * 只要存在 allow_all_models 的启用渠道，就等于全部模型都能透传。
 */

import { all, first } from './db.js';
import type { Env, ModelRow } from '../types.js';

/**
 * 当前可服务的模型名集合。
 *
 * 返回 null 表示「全部模型都可服务」（存在 allow_all_models 的启用渠道）。
 */
export async function servableModelIds(env: Env): Promise<Set<string> | null> {
  const anyAll = await first<{ n: number }>(
    env.DB.prepare(
      "SELECT COUNT(*) AS n FROM channels WHERE status = 'enabled' AND allow_all_models = 1",
    ),
  );
  if ((anyAll?.n ?? 0) > 0) return null;

  const rows = await all<{ model: string }>(
    env.DB.prepare(
      `SELECT DISTINCT cm.model AS model
         FROM channel_models cm
         JOIN channels c ON c.id = cm.channel_id
        WHERE c.status = 'enabled'`,
    ),
  );
  return new Set(rows.map((r) => r.model));
}

/** 已启用且可服务的模型行（保留全部字段，供 /v1/models 与首页各自映射） */
export async function listServableModels(env: Env): Promise<ModelRow[]> {
  const [models, servable] = await Promise.all([
    all<ModelRow>(env.DB.prepare('SELECT * FROM models WHERE enabled = 1 ORDER BY id ASC')),
    servableModelIds(env),
  ]);
  return servable ? models.filter((m) => servable.has(m.id)) : models;
}

/** 公开首页使用的模型字段：只暴露可公开的元数据与单价，不带内部时间戳等 */
export interface PublicModel {
  id: string;
  display_name: string;
  description: string;
  prompt_price: number;
  completion_price: number;
  cache_hit_price: number | null;
}

export function toPublicModel(row: ModelRow): PublicModel {
  return {
    id: row.id,
    display_name: row.display_name || row.id,
    description: row.description || '',
    prompt_price: row.prompt_price,
    completion_price: row.completion_price,
    cache_hit_price: row.cache_hit_price ?? null,
  };
}

export async function listPublicModels(env: Env): Promise<PublicModel[]> {
  return (await listServableModels(env)).map(toPublicModel);
}
