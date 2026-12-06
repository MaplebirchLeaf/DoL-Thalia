import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as TOML from '@iarna/toml';

export interface UpstreamConfig {
  url: string;
  ref: string;
  path: string;
}

export type ModSourceConfig = {
  local_dir?: string;
  asset_extensions?: string[];
  asset_keywords?: string[];
  asset_urls?: string[];
  release_tag?: string;
  repository?: string;
};

export interface ThaliaConfig {
  project: {
    name: string;
  };

  game: {
    default_mod_list: string;
    release_date?: string;
    version: string;
  };

  mod_sources?: Record<string, ModSourceConfig>;

  localization_data?: {
    repository: string;
    release_tag: string;
    asset_name: string;
    sha256: string;
    game_version: string;
  };

  upstreams: {
    sugarcube_vrelnir: UpstreamConfig;
    modloader: UpstreamConfig;
  };

  paths: {
    source_html: string;
    mod_list?: string;
    builtin_mods: string;
    output_html: string;
    output_zip: string;
    output_apk_dir: string;
    story_format: string;
    cordova_project: string;
  };

  apk: {
    id: string;
    name: string;
    toolchain: {
      build_tools: string;
      command_line_tools: string;
      cordova_android: string;
      gradle: string;
      java: number;
      sdk: number;
    };
  };
}

export async function loadConfig(configPath = 'thalia.config.toml'): Promise<ThaliaConfig> {
  const fullPath = resolve(configPath);
  if (!existsSync(fullPath)) throw new Error(`Config file not found: ${fullPath}`);
  const content = await Bun.file(fullPath).text();
  const config = TOML.parse(content) as unknown as ThaliaConfig;
  validateConfig(config);
  return config;
}

function validateConfig(config: ThaliaConfig): void {
  validateRequiredString(config.project?.name, 'project.name');

  validateRequiredString(config.game?.default_mod_list, 'game.default_mod_list');
  validateRequiredString(config.game?.version, 'game.version');

  validateRequiredString(config.upstreams?.sugarcube_vrelnir?.url, 'upstreams.sugarcube_vrelnir.url');
  validateRequiredString(config.upstreams?.sugarcube_vrelnir?.ref, 'upstreams.sugarcube_vrelnir.ref');
  validateRequiredString(config.upstreams?.sugarcube_vrelnir?.path, 'upstreams.sugarcube_vrelnir.path');

  validateRequiredString(config.upstreams?.modloader?.url, 'upstreams.modloader.url');
  validateRequiredString(config.upstreams?.modloader?.ref, 'upstreams.modloader.ref');
  validateRequiredString(config.upstreams?.modloader?.path, 'upstreams.modloader.path');

  validateRequiredString(config.paths?.source_html, 'paths.source_html');
  validateRequiredString(config.paths?.builtin_mods, 'paths.builtin_mods');
  validateRequiredString(config.paths?.output_html, 'paths.output_html');
  validateRequiredString(config.paths?.output_zip, 'paths.output_zip');
  validateRequiredString(config.paths?.output_apk_dir, 'paths.output_apk_dir');
  validateRequiredString(config.paths?.story_format, 'paths.story_format');
  validateRequiredString(config.paths?.cordova_project, 'paths.cordova_project');

  validateRequiredString(config.apk?.id, 'apk.id');
  validateRequiredString(config.apk?.name, 'apk.name');
  validateRequiredString(config.apk?.toolchain?.cordova_android, 'apk.toolchain.cordova_android');
  validateRequiredString(config.apk?.toolchain?.build_tools, 'apk.toolchain.build_tools');
  validateRequiredString(config.apk?.toolchain?.command_line_tools, 'apk.toolchain.command_line_tools');
  validateRequiredString(config.apk?.toolchain?.gradle, 'apk.toolchain.gradle');
  validatePositiveInteger(config.apk?.toolchain?.java, 'apk.toolchain.java');
  validatePositiveInteger(config.apk?.toolchain?.sdk, 'apk.toolchain.sdk');

  if (config.localization_data) {
    for (const key of ['repository', 'release_tag', 'asset_name', 'sha256', 'game_version'] as const) {
      validateRequiredString(config.localization_data[key], `localization_data.${key}`);
    }
    if (!/^[a-f0-9]{64}$/.test(config.localization_data.sha256)) throw new Error('Invalid localization_data.sha256');
    if (!/^[^/\\]+\.zip$/.test(config.localization_data.asset_name)) throw new Error('Invalid localization_data.asset_name');
  }

  for (const [name, source] of Object.entries(config.mod_sources || {})) {
    const hasReleaseSource = typeof source.repository === 'string' && source.repository.trim() !== '';
    if (hasReleaseSource && (!Array.isArray(source.asset_keywords) || source.asset_keywords.length === 0 || !source.asset_keywords.every(item => typeof item === 'string' && item.trim() !== ''))) {
      throw new Error(`Missing required config field: mod_sources.${name}.asset_keywords`);
    }
    if (source.asset_urls && !source.asset_urls.every(item => typeof item === 'string' && /^https?:\/\//i.test(item))) throw new Error(`Invalid config field: mod_sources.${name}.asset_urls`);
    if (source.asset_extensions && (!Array.isArray(source.asset_extensions) || !source.asset_extensions.every(item => typeof item === 'string' && item.startsWith('.')))) {
      throw new Error(`Invalid config field: mod_sources.${name}.asset_extensions`);
    }
  }
}

function validateRequiredString(value: unknown, name: string): void {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Missing required config field: ${name}`);
}

function validatePositiveInteger(value: unknown, name: string): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) throw new Error(`Invalid config field: ${name}`);
}
