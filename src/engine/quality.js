// Quality presets. Selected from ?q=low|medium|high|ultra, otherwise from a quick
// capability probe. Every preset runs the same content; only costs change.

export const PRESETS = {
  low:    { auroraSteps: 8, probeSize: 128, renderScale: 0.67, maxPixelRatio: 1,   msaa: 0, ao: false,  bloom: true,  shadows: true, shadowSize: 1024, atmoSteps: 8,  starCount: 20000, cloudOctaves: 3 },
  medium: { earthTiles: 12, cloudSteps: 4, auroraSteps: 12, maxDrawn: 1.6e6, taa: true, probeSize: 128, renderScale: 0.85, maxPixelRatio: 1.5, msaa: 2, ao: 'low',  bloom: true,  shadows: true, shadowSize: 2048, atmoSteps: 12, starCount: 40000, cloudOctaves: 4 },
  high:   { rayTracing: 0.5, earthTiles: 13, cloudSteps: 6, auroraSteps: 20, maxDrawn: 2.6e6, taa: true, nearShadow: true, probeSize: 256, renderScale: 1.0,  maxPixelRatio: 2,   msaa: 4, ao: 'low',  bloom: true,  shadows: true, shadowSize: 4096, atmoSteps: 16, starCount: 60000, cloudOctaves: 5 },
  ultra:  { rayTracing: 0.5, earthTiles: 13, cloudSteps: 9, auroraSteps: 32, maxDrawn: 4.2e6, taa: true, nearShadow: true, probeSize: 256, renderScale: 1.0,  maxPixelRatio: 2,   msaa: 4, ao: 'high', bloom: true,  shadows: true, shadowSize: 4096, atmoSteps: 24, starCount: 90000, cloudOctaves: 6 },
};

export function pickQuality(params = new URLSearchParams(), chosen = 'auto') {
  let name = params.get('q') ?? chosen;
  if (!PRESETS[name]) {
    name = 'high';
    try {
      const c = document.createElement('canvas').getContext('webgl2');
      const dbg = c && c.getExtension('WEBGL_debug_renderer_info');
      const gpu = dbg ? c.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
      if (!c) name = 'low';
      else if (/Intel|Mali|Adreno|PowerVR|SwiftShader|llvmpipe/i.test(gpu)) name = 'medium';
      if (/SwiftShader|llvmpipe/i.test(gpu)) name = 'low';
      if (matchMedia('(pointer:coarse)').matches) name = 'low';
    } catch { name = 'medium'; }
  }
  const q = { name, ...PRESETS[name] };
  if (params.has('capture')) { q.capture = true; q.renderScale = 1; q.maxPixelRatio = parseFloat(params.get('dpr') || '1'); }
  if (params.has('scale')) q.renderScale = parseFloat(params.get('scale'));
  q.adaptive = !params.has('capture') && params.get('adaptive') !== '0';
  if (params.has('taa')) q.taa = params.get('taa') !== '0';
  if (params.has('msaa')) q.msaa = +params.get('msaa');
  return q;
}
