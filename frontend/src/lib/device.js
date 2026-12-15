// Same fingerprint the old login sent, so the backend keeps recognising devices.
export const getDeviceFingerprint = async () => {
  const components = [];
  
  try {
    // Screen info
    components.push(window.screen.width + 'x' + window.screen.height);
    components.push(window.screen.colorDepth || 24);
    components.push(window.devicePixelRatio || 1);
    
    // Timezone
    components.push(Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown');
    components.push(new Date().getTimezoneOffset());
    
    // Language
    components.push(navigator.language || 'en');
    
    // Platform
    components.push(navigator.platform || 'unknown');
    components.push(navigator.hardwareConcurrency || 0);
    components.push(navigator.maxTouchPoints || 0);
    
    // User agent
    components.push(navigator.userAgent || 'unknown');
    
    // Canvas fingerprint (safe)
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        canvas.width = 200;
        canvas.height = 50;
        ctx.textBaseline = 'top';
        ctx.font = '14px Arial';
        ctx.fillStyle = '#f60';
        ctx.fillRect(0, 0, 100, 50);
        ctx.fillStyle = '#069';
        ctx.fillText('OneTap', 2, 15);
        components.push(canvas.toDataURL().slice(-50));
      }
    } catch (e) {
      components.push('canvas-na');
    }
    
    // WebGL (safe)
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl) {
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
          components.push(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || 'unknown');
          components.push(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || 'unknown');
        }
      }
    } catch (e) {
      components.push('webgl-na');
    }
  } catch (e) {
    components.push('error-' + Date.now());
  }
  
  // Create hash
  const str = components.join('|||');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  
  return Math.abs(hash).toString(16).padStart(16, '0');
};
