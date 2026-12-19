// Test for F-214: the check on GitHub's Windows went red. Its machines have no GPU, and the
// gallery's shaders drawn there by the processor froze the page for seconds each, while three
// browser files at once on four cores starved one another into timeouts. Here: software WebGL
// is told by its name, and the browser files run one after another. The page itself is
// pressed in tests/browser/f189-look-gallery.browser.ts, in the scenario with no GPU.
import { describe, expect, it } from 'vitest';
import { softwareRenderer } from '../apps/web/src/looks/shader.js';
import browserConfig from '../vitest.browser.config.js';

describe('F-214 без відеокарти сторінка не замерзає, а перевірка на Windows зелена', () => {
  it('програмну графіку впізнано за назвою: SwiftShader, WARP із Windows, llvmpipe — так; справжні відеокарти — ні', () => {
    // Names as browsers report them: the processor draws in the first four, a GPU in the rest.
    for (const name of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'Google SwiftShader',
    ]) expect(softwareRenderer(name), name).toBe(true);
    for (const name of [
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)',
      'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Apple GPU',
      'Adreno (TM) 740',
    ]) expect(softwareRenderer(name), name).toBe(false);
  });

  it('браузерні тести йдуть по одному: кожен відкриває свій Chrome, і поруч вони душили одне одного', () => {
    expect(browserConfig.test?.fileParallelism).toBe(false);
  });
});
