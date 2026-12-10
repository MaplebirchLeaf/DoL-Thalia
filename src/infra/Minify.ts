import { minify } from 'rolldown/experimental';

export async function minifyJs(source: string): Promise<string> {
  const result = await minify('script.js', source, {
    compress: true,
    mangle: true
  });
  if (!result.code) throw new Error('JS minify failed.');
  return result.code;
}
