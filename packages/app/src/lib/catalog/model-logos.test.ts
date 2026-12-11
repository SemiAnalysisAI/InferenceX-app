import fs from 'node:fs';
import path from 'node:path';

import matter from 'gray-matter';
import { describe, expect, it } from 'bun:test';

import { Model, getModelLogo } from '@/lib/catalog/data-mappings';
import {
  MODEL_DEVELOPER_LOGOS,
  getModelDeveloperLogo,
  isMonochromeLogo,
  logoDarkModeClass,
} from '@/lib/catalog/model-logos';

const MODELS_DIR = path.join(process.cwd(), 'content', 'models');
const LOGOS_DIR = path.join(process.cwd(), 'public', 'logos');

describe('model developer logos', () => {
  it('uses the full-color Meta mark for Muse Spark and Llama', () => {
    expect(getModelLogo(Model.Muse_Spark_Open)).toBe('meta-color.svg');
    expect(isMonochromeLogo(getModelLogo(Model.Muse_Spark_Open)!)).toBe(false);
    expect(getModelLogo(Model.Llama3_3_70B)).toBe('meta-color.svg');
  });

  it('maps every model-page developer to a logo', () => {
    const developers = new Set(
      fs
        .readdirSync(MODELS_DIR)
        .filter((f) => f.endsWith('.mdx'))
        .map((f) => {
          const { data } = matter(fs.readFileSync(path.join(MODELS_DIR, f), 'utf8'));
          return (data as { developer: string }).developer;
        }),
    );
    for (const developer of developers) {
      expect(
        getModelDeveloperLogo(developer),
        `missing logo mapping for '${developer}'`,
      ).toBeTruthy();
    }
  });

  it('points every developer mapping at an existing file under public/logos', () => {
    for (const [developer, logo] of Object.entries(MODEL_DEVELOPER_LOGOS)) {
      expect(
        fs.existsSync(path.join(LOGOS_DIR, logo)),
        `logo file '${logo}' for '${developer}' not found in public/logos`,
      ).toBe(true);
    }
  });

  it('points every model logo at an existing file under public/logos', () => {
    for (const model of Object.values(Model)) {
      const logo = getModelLogo(model);
      if (!logo) continue;
      expect(
        fs.existsSync(path.join(LOGOS_DIR, logo)),
        `logo file '${logo}' for model '${model}' not found in public/logos`,
      ).toBe(true);
    }
  });

  it('returns undefined for unknown developers', () => {
    expect(getModelDeveloperLogo('Unknown Lab')).toBeUndefined();
  });

  it('uses the actual Z.ai mark for GLM models', () => {
    expect(getModelLogo(Model.GLM_5)).toBe('zai-color.svg');
    expect(getModelLogo(Model.GLM_5_2)).toBe('zai-color.svg');
    expect(getModelLogo(Model.GLM_5_3_Flash)).toBe('zai-color.svg');
    expect(getModelDeveloperLogo('Z.ai (Zhipu AI)')).toBe('zai-color.svg');
  });

  it('keeps every model logo full-color except monochrome-by-design marks', () => {
    for (const model of Object.values(Model)) {
      const logo = getModelLogo(model);
      if (!logo || !logo.endsWith('.svg') || isMonochromeLogo(logo)) continue;
      const svg = fs.readFileSync(path.join(LOGOS_DIR, logo), 'utf8');
      expect(
        svg.includes('currentColor'),
        `logo '${logo}' for model '${model}' is not full-color`,
      ).toBe(false);
    }
  });

  it('draws Amazon as the plain black mark with the orange smile, inverted for dark mode', () => {
    const svg = fs.readFileSync(path.join(LOGOS_DIR, 'amazon-color.svg'), 'utf8');
    expect(svg).not.toContain('<rect');
    expect(svg).toContain('fill="#000000"');
    expect(svg).toContain('fill="#FF9900"');
    expect(logoDarkModeClass('amazon-color.svg')).toBe('dark:invert dark:hue-rotate-180');
    expect(logoDarkModeClass('openai.svg')).toBe('dark:invert');
    expect(logoDarkModeClass('kimi-color.svg')).toBeUndefined();
  });
});
