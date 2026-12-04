/* Vlaams Avontuur · Pro Flemish Learning TV Game (Ages 5-12, 1P & 2P Turn-Based, Zero-AI Audio, ES5-Safe) */
(function () {
  var FL_STATE = null;
  var FL_BEST_KEY = 'naim_tv_flemish_progress_v1';

  var FL_CHARS = [
    { id: 'leo', name: 'Leo', skin: '#FDBA74', hair: '#451A03', hairStyle: 'spiky', eyes: '#1E293B', cheek: '#FB7185' },
    { id: 'noor', name: 'Noor', skin: '#FED7AA', hair: '#92400E', hairStyle: 'pigtails', eyes: '#0F172A', cheek: '#F472B6' },
    { id: 'lucas', name: 'Lucas', skin: '#FDE68A', hair: '#CA8A04', hairStyle: 'swoosh', eyes: '#0284C7', cheek: '#FDA4AF' },
    { id: 'emma', name: 'Emma', skin: '#FDBA74', hair: '#1E293B', hairStyle: 'bob', eyes: '#15803D', cheek: '#FB7185' },
    { id: 'sam', name: 'Sam', skin: '#C2855A', hair: '#111827', hairStyle: 'curly', eyes: '#0F172A', cheek: '#E11D48' },
    { id: 'maya', name: 'Maya', skin: '#D99B66', hair: '#3B0764', hairStyle: 'long', eyes: '#1E1B4B', cheek: '#F43F5E' }
  ];

  var FL_OUTFITS = [
    { id: 'hero', name: 'Superhéroe', primary: '#EF4444', secondary: '#FACC15', cape: '#DC2626', icon: '⚡' },
    { id: 'explorer', name: 'Explorador', primary: '#16A34A', secondary: '#D97706', cape: '', icon: '🧭' },
    { id: 'soccer', name: 'Futbolista', primary: '#E11D48', secondary: '#111827', cape: '', icon: '⚽' },
    { id: 'astro', name: 'Astronauta', primary: '#E2E8F0', secondary: '#38BDF8', cape: '', icon: '🚀' },
    { id: 'chef', name: 'Chef Belga', primary: '#FFFFFF', secondary: '#F59E0B', cape: '', icon: '🧇' },
    { id: 'wizard', name: 'Mago', primary: '#7C3AED', secondary: '#FDE047', cape: '#4C1D95', icon: '✨' }
  ];

  var FL_FLAGS = [
    { id: 'be', name: 'Bélgica', nl: 'België', type: 'v3', c1: '#111827', c2: '#FACC15', c3: '#EF4444' },
    { id: 'vl', name: 'Flandes', nl: 'Vlaanderen', type: 'flanders', c1: '#FACC15', c2: '#111827', c3: '#EF4444' },
    { id: 'es', name: 'España', nl: 'Spanje', type: 'spain', c1: '#DC2626', c2: '#FACC15', c3: '#DC2626' },
    { id: 'ma', name: 'Marruecos', nl: 'Marokko', type: 'morocco', c1: '#C8102E', c2: '#006233', c3: '#C8102E' },
    { id: 'nl', name: 'Países Bajos', nl: 'Nederland', type: 'h3', c1: '#DC2626', c2: '#FFFFFF', c3: '#1D4ED8' },
    { id: 'fr', name: 'Francia', nl: 'Frankrijk', type: 'v3', c1: '#1D4ED8', c2: '#FFFFFF', c3: '#EF4444' },
    { id: 'it', name: 'Italia', nl: 'Italië', type: 'v3', c1: '#16A34A', c2: '#FFFFFF', c3: '#EF4444' },
    { id: 'br', name: 'Brasil', nl: 'Brazilië', type: 'brazil', c1: '#16A34A', c2: '#FACC15', c3: '#1D4ED8' },
    { id: 'de', name: 'Alemania', nl: 'Duitsland', type: 'h3', c1: '#111827', c2: '#DC2626', c3: '#FACC15' },
    { id: 'jp', name: 'Japón', nl: 'Japan', type: 'japan', c1: '#FFFFFF', c2: '#DC2626', c3: '#FFFFFF' },
    { id: 'pt', name: 'Portugal', nl: 'Portugal', type: 'portugal', c1: '#15803D', c2: '#DC2626', c3: '#FACC15' },
    { id: 'se', name: 'Suecia', nl: 'Zweden', type: 'sweden', c1: '#1D4ED8', c2: '#FACC15', c3: '#1D4ED8' }
  ];

  var FL_PETS = [
    { id: 'lion', name: 'León Flandes', nl: 'Leeuw', bg: '#F59E0B', accent: '#B45309' },
    { id: 'dog', name: 'Perrito', nl: 'Hond', bg: '#D97706', accent: '#78350F' },
    { id: 'cat', name: 'Gatito', nl: 'Kat', bg: '#FB923C', accent: '#FDBA74' },
    { id: 'panda', name: 'Panda', nl: 'Panda', bg: '#F8FAFC', accent: '#111827' },
    { id: 'owl', name: 'Búho', nl: 'Uil', bg: '#8B5CF6', accent: '#4C1D95' },
    { id: 'dolphin', name: 'Delfín', nl: 'Dolfijn', bg: '#38BDF8', accent: '#0284C7' }
  ];

  var FL_LEVELS = [
    { id: 1, title: 'Nivel 1 · Palabras y Colores', age: '5–6 años', badge: 'FÁCIL', color: '#22C55E', desc: 'Objetos, dibujos y colores básicos con voz en flamenco.' },
    { id: 2, title: 'Nivel 2 · Animales y Números', age: '6–7 años', badge: 'BÁSICO', color: '#06B6D4', desc: 'Cuenta animales y aprende los números del 1 al 10 en flamenco.' },
    { id: 3, title: 'Nivel 3 · Mates en Flamenco', age: '7–8 años', badge: 'MATES', color: '#F59E0B', desc: 'Sumas, restas y multiplicaciones visuales en flamenco (Rekenen).' },
    { id: 4, title: 'Nivel 4 · Banderas y Ciudades', age: '8–9 años', badge: 'MUNDO', color: '#EC4899', desc: 'Descubre banderas de Bélgica, Flandes y el mundo entero.' },
    { id: 5, title: 'Nivel 5 · Frases y Colegio', age: '9–10 años', badge: 'MEDIO', color: '#8B5CF6', desc: 'Frases reales para hablar en clase, casa y con amigos.' },
    { id: 6, title: 'Nivel 6 · Maestro de Flandes', age: '11–12 años', badge: 'PRO', color: '#EF4444', desc: 'Reto experto: verbos, mates pro, geografía y comprensión auditiva.' }
  ];

  /* --- TIZEN-NATIVE HARDWARE SOUND ENGINE (Real WAV SFX + MP3 Flemish Voice, 0 EUR / Zero AI) --- */
  function flBeep(freq, dur, type, vol) {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.playSfx === 'function') {
      window.TV_AUDIO.playSfx('click', 0.72);
      return;
    }
    if (typeof playTvGameBeep === 'function') {
      playTvGameBeep(freq, dur, type || 'sine', vol || 0.08);
    }
  }
  function flPlaySuccessSfx(streak) {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.playSfx === 'function') {
      window.TV_AUDIO.playSfx(streak >= 3 ? 'powerup' : 'correct', 0.96);
      return;
    }
    var base = streak >= 3 ? 587 : 523;
    flBeep(base, 0.11, 'triangle', 0.11);
  }
  function flPlayWrongSfx() {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.playSfx === 'function') {
      window.TV_AUDIO.playSfx('wrong', 0.92);
      return;
    }
    flBeep(240, 0.16, 'sawtooth', 0.07);
  }
  function flPlayWinSfx() {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.playSfx === 'function') {
      window.TV_AUDIO.playSfx('win', 1.0);
      return;
    }
    flBeep(784, 0.28, 'triangle', 0.12);
  }
  function flSpeak(text, slowMode) {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.speakFlemish === 'function') {
      window.TV_AUDIO.speakFlemish(text, slowMode, 'nl');
      return;
    }
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text || ''));
      u.lang = 'nl-BE';
      u.rate = slowMode ? 0.72 : 0.92;
      u.volume = 1.0;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  /* --- GIANT HD FLAGS & 3D SPRITE RENDERERS --- */
  function renderFlagSvg(flagObj, w, h) {
    var f = flagObj || FL_FLAGS[0];
    var W = w || 110;
    var H = h || 74;
    if (f.id && f.id !== 'vl') {
      return '<img src="/tv/assets/flags/' + f.id + '.png" alt="' + f.name + '" width="' + W + '" height="' + H + '" style="width:' + W + 'px;height:' + H + 'px;object-fit:cover;border-radius:10px;border:3px solid rgba(255,255,255,0.45);box-shadow:0 6px 20px rgba(0,0,0,0.45);display:inline-block;vertical-align:middle;" />';
    }
    var inner = '';
    if (f.type === 'v3') {
      inner = '<rect x="0" y="0" width="32" height="64" fill="' + f.c1 + '"/>' +
        '<rect x="32" y="0" width="32" height="64" fill="' + f.c2 + '"/>' +
        '<rect x="64" y="0" width="32" height="64" fill="' + f.c3 + '"/>';
    } else if (f.type === 'h3') {
      inner = '<rect x="0" y="0" width="96" height="21.5" fill="' + f.c1 + '"/>' +
        '<rect x="0" y="21.5" width="96" height="21.5" fill="' + f.c2 + '"/>' +
        '<rect x="0" y="43" width="96" height="21" fill="' + f.c3 + '"/>';
    } else if (f.type === 'spain') {
      inner = '<rect x="0" y="0" width="96" height="16" fill="#DC2626"/>' +
        '<rect x="0" y="16" width="96" height="32" fill="#FACC15"/>' +
        '<rect x="0" y="48" width="96" height="16" fill="#DC2626"/>' +
        '<rect x="20" y="22" width="14" height="20" rx="3" fill="#B91C1C" stroke="#92400E" stroke-width="1.5"/>' +
        '<circle cx="27" cy="20" r="3.5" fill="#F59E0B"/>';
    } else if (f.type === 'flanders') {
      inner = '<rect x="0" y="0" width="96" height="64" fill="#FACC15"/>' +
        '<circle cx="48" cy="30" r="14" fill="#111827"/>' +
        '<circle cx="43" cy="26" r="2.5" fill="#FACC15"/><circle cx="53" cy="26" r="2.5" fill="#FACC15"/>' +
        '<path d="M44,34 L48,39 L52,34 Z" fill="#EF4444"/>' +
        '<path d="M32,46 Q48,36 64,46 L60,56 L36,56 Z" fill="#111827"/>' +
        '<circle cx="35" cy="48" r="3" fill="#EF4444"/><circle cx="61" cy="48" r="3" fill="#EF4444"/>';
    } else if (f.type === 'morocco') {
      inner = '<rect x="0" y="0" width="96" height="64" fill="#C8102E"/>' +
        '<polygon points="48,15 53,30 69,30 56,39 61,54 48,45 35,54 40,39 27,30 43,30" fill="none" stroke="#006233" stroke-width="3.6"/>';
    } else if (f.type === 'brazil') {
      inner = '<rect x="0" y="0" width="96" height="64" fill="#16A34A"/>' +
        '<polygon points="48,8 86,32 48,56 10,32" fill="#FACC15"/>' +
        '<circle cx="48" cy="32" r="13" fill="#1D4ED8"/>' +
        '<path d="M36,30 Q48,25 60,34" fill="none" stroke="#FFFFFF" stroke-width="3"/>';
    } else if (f.type === 'japan') {
      inner = '<rect x="0" y="0" width="96" height="64" fill="#FFFFFF"/>' +
        '<circle cx="48" cy="32" r="17" fill="#DC2626"/>';
    } else if (f.type === 'portugal') {
      inner = '<rect x="0" y="0" width="38" height="64" fill="#15803D"/>' +
        '<rect x="38" y="0" width="58" height="64" fill="#DC2626"/>' +
        '<circle cx="38" cy="32" r="12" fill="#FACC15" stroke="#92400E" stroke-width="2"/>' +
        '<rect x="33" y="26" width="10" height="12" rx="2" fill="#FFFFFF"/>';
    } else if (f.type === 'sweden') {
      inner = '<rect x="0" y="0" width="96" height="64" fill="#1D4ED8"/>' +
        '<rect x="28" y="0" width="13" height="64" fill="#FACC15"/>' +
        '<rect x="0" y="25" width="96" height="13" fill="#FACC15"/>';
    }
    return '<svg viewBox="0 0 96 64" width="' + W + '" height="' + H + '" style="border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,0.4);border:2px solid rgba(255,255,255,0.28);display:block;">' + inner + '</svg>';
  }

  function renderPetSvg(petObj, size) {
    var p = petObj || FL_PETS[0];
    var S = size || 66;
    var body = '';
    if (p.id === 'lion') {
      body = '<circle cx="40" cy="40" r="28" fill="#B45309"/>' +
        '<circle cx="40" cy="40" r="20" fill="#FBBF24"/>' +
        '<circle cx="24" cy="22" r="7" fill="#F59E0B"/><circle cx="56" cy="22" r="7" fill="#F59E0B"/>' +
        '<circle cx="33" cy="37" r="3.2" fill="#0F172A"/><circle cx="47" cy="37" r="3.2" fill="#0F172A"/>' +
        '<polygon points="36,43 44,43 40,48" fill="#92400E"/>' +
        '<path d="M35,51 Q40,55 45,51" fill="none" stroke="#78350F" stroke-width="2.5" stroke-linecap="round"/>';
    } else if (p.id === 'dog') {
      body = '<ellipse cx="20" cy="38" rx="9" ry="18" fill="#78350F"/>' +
        '<ellipse cx="60" cy="38" rx="9" ry="18" fill="#78350F"/>' +
        '<circle cx="40" cy="40" r="22" fill="#D97706"/>' +
        '<ellipse cx="40" cy="48" rx="12" ry="9" fill="#FEF3C7"/>' +
        '<circle cx="32" cy="35" r="3.5" fill="#0F172A"/><circle cx="48" cy="35" r="3.5" fill="#0F172A"/>' +
        '<ellipse cx="40" cy="45" rx="4.5" ry="3.2" fill="#111827"/>' +
        '<path d="M36,52 Q40,56 44,52" fill="none" stroke="#EF4444" stroke-width="3" stroke-linecap="round"/>';
    } else if (p.id === 'cat') {
      body = '<polygon points="18,34 22,12 36,24" fill="#FB923C"/><polygon points="62,34 58,12 44,24" fill="#FB923C"/>' +
        '<circle cx="40" cy="42" r="22" fill="#FB923C"/>' +
        '<circle cx="32" cy="39" r="3.5" fill="#0F172A"/><circle cx="48" cy="39" r="3.5" fill="#0F172A"/>' +
        '<polygon points="37,46 43,46 40,49" fill="#F43F5E"/>' +
        '<line x1="16" y1="45" x2="28" y2="46" stroke="#FFF" stroke-width="2"/><line x1="52" y1="46" x2="64" y2="45" stroke="#FFF" stroke-width="2"/>';
    } else if (p.id === 'panda') {
      body = '<circle cx="22" cy="22" r="9" fill="#111827"/><circle cx="58" cy="22" r="9" fill="#111827"/>' +
        '<circle cx="40" cy="42" r="23" fill="#F8FAFC"/>' +
        '<ellipse cx="31" cy="39" rx="7" ry="9" fill="#111827"/><ellipse cx="49" cy="39" rx="7" ry="9" fill="#111827"/>' +
        '<circle cx="32" cy="38" r="2.6" fill="#FFFFFF"/><circle cx="48" cy="38" r="2.6" fill="#FFFFFF"/>' +
        '<ellipse cx="40" cy="48" rx="4" ry="2.8" fill="#111827"/>';
    } else if (p.id === 'owl') {
      body = '<ellipse cx="40" cy="44" rx="22" ry="25" fill="#7C3AED"/>' +
        '<ellipse cx="40" cy="52" rx="14" ry="14" fill="#DDD6FE"/>' +
        '<circle cx="31" cy="35" r="9" fill="#FFFFFF"/><circle cx="49" cy="35" r="9" fill="#FFFFFF"/>' +
        '<circle cx="31" cy="35" r="4" fill="#0F172A"/><circle cx="49" cy="35" r="4" fill="#0F172A"/>' +
        '<polygon points="36,42 44,42 40,49" fill="#FACC15"/>';
    } else {
      body = '<path d="M16,46 Q30,16 56,28 Q68,36 62,54 Q46,60 22,54 Z" fill="#38BDF8"/>' +
        '<path d="M24,48 Q42,56 58,48 Q48,60 26,56 Z" fill="#E0F2FE"/>' +
        '<circle cx="48" cy="36" r="3.5" fill="#0F172A"/><circle cx="49" cy="35" r="1.2" fill="#FFF"/>' +
        '<path d="M60,40 L72,43 L60,47 Z" fill="#0284C7"/>';
    }
    return '<svg viewBox="0 0 80 80" width="' + S + '" height="' + S + '" style="display:block;">' + body + '</svg>';
  }

  function renderAvatarSvg(profile, size) {
    var c = FL_CHARS[profile.charIdx || 0] || FL_CHARS[0];
    var o = FL_OUTFITS[profile.outfitIdx || 0] || FL_OUTFITS[0];
    var S = size || 110;
    var capeSvg = o.cape ? '<path d="M26,74 L14,118 L86,118 L74,74 Z" fill="' + o.cape + '"/>' : '';
    var hairSvg = '';
    if (c.hairStyle === 'spiky') {
      hairSvg = '<path d="M24,44 Q28,14 50,16 Q72,14 76,44 L68,34 L58,24 L48,32 L38,22 L30,36 Z" fill="' + c.hair + '"/>';
    } else if (c.hairStyle === 'pigtails') {
      hairSvg = '<circle cx="18" cy="46" r="12" fill="' + c.hair + '"/><circle cx="82" cy="46" r="12" fill="' + c.hair + '"/>' +
        '<path d="M24,46 A26,26 0 0,1 76,46 Z" fill="' + c.hair + '"/>';
    } else if (c.hairStyle === 'curly') {
      hairSvg = '<circle cx="30" cy="28" r="11" fill="' + c.hair + '"/><circle cx="50" cy="22" r="12" fill="' + c.hair + '"/><circle cx="70" cy="28" r="11" fill="' + c.hair + '"/>';
    } else if (c.hairStyle === 'long') {
      hairSvg = '<rect x="20" y="34" width="60" height="44" rx="16" fill="' + c.hair + '"/>' +
        '<path d="M22,44 A28,28 0 0,1 78,44 Z" fill="' + c.hair + '"/>';
    } else {
      hairSvg = '<path d="M22,46 Q24,14 50,14 Q76,14 78,46 Q64,30 50,32 Q36,30 22,46 Z" fill="' + c.hair + '"/>';
    }
    var hatSvg = '';
    if (o.id === 'chef') {
      hatSvg = '<rect x="30" y="6" width="40" height="14" rx="6" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>' +
        '<circle cx="38" cy="9" r="8" fill="#FFFFFF"/><circle cx="50" cy="6" r="9" fill="#FFFFFF"/><circle cx="62" cy="9" r="8" fill="#FFFFFF"/>';
    } else if (o.id === 'wizard') {
      hatSvg = '<polygon points="24,22 76,22 50,-4" fill="#7C3AED" stroke="#FDE047" stroke-width="2"/>' +
        '<ellipse cx="50" cy="22" rx="30" ry="6" fill="#5B21B6"/>';
    } else if (o.id === 'explorer') {
      hatSvg = '<ellipse cx="50" cy="22" rx="30" ry="6" fill="#B45309"/><path d="M32,22 Q50,6 68,22 Z" fill="#D97706"/>';
    } else if (o.id === 'astro') {
      hatSvg = '<circle cx="50" cy="48" r="31" fill="none" stroke="#38BDF8" stroke-width="3.5" stroke-dasharray="6 3"/>';
    }
    var chestEmblem = o.id === 'hero'
      ? '<polygon points="50,82 44,96 52,96 47,108 58,92 50,92" fill="#FACC15"/>'
      : o.id === 'soccer'
      ? '<circle cx="50" cy="94" r="8" fill="#FFFFFF" stroke="#111827" stroke-width="2"/>'
      : '<circle cx="50" cy="94" r="7" fill="' + o.secondary + '"/>';

    return '<svg viewBox="0 0 100 120" width="' + S + '" height="' + Math.round(S * 1.2) + '" style="display:block;">' +
      capeSvg +
      '<rect x="26" y="72" width="48" height="44" rx="16" fill="' + o.primary + '" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>' +
      '<rect x="34" y="72" width="32" height="10" rx="4" fill="' + o.secondary + '"/>' +
      chestEmblem +
      hairSvg +
      '<circle cx="50" cy="48" r="24" fill="' + c.skin + '"/>' +
      '<circle cx="40" cy="46" r="3.4" fill="' + c.eyes + '"/><circle cx="60" cy="46" r="3.4" fill="' + c.eyes + '"/>' +
      '<circle cx="41" cy="44.8" r="1.2" fill="#FFFFFF"/><circle cx="61" cy="44.8" r="1.2" fill="#FFFFFF"/>' +
      '<circle cx="34" cy="54" r="4" fill="' + c.cheek + '" opacity="0.45"/><circle cx="66" cy="54" r="4" fill="' + c.cheek + '" opacity="0.45"/>' +
      '<path d="M41,57 Q50,65 59,57" fill="none" stroke="#7C2D12" stroke-width="2.8" stroke-linecap="round"/>' +
      hatSvg +
      '</svg>';
  }

  function render3dImg(key, size, cls) {
    var s = size || 168;
    return '<img src="/tv/assets/sprites/' + key + '.png" alt="" width="' + s + '" height="' + s + '" class="' + (cls || 'fl-float') + '" style="width:' + s + 'px;height:' + s + 'px;object-fit:contain;filter:drop-shadow(0 12px 22px rgba(0,0,0,0.5));display:inline-block;" />';
  }

  function renderVisualIllustration(kind) {
    if (kind === 'apple') return render3dImg('apple', 176);
    if (kind === 'sun') return render3dImg('sun', 176);
    if (kind === 'house') return render3dImg('house', 176);
    if (kind === 'water') return '<svg class="fl-float" viewBox="0 0 120 120" width="166" height="166"><path d="M60,12 C60,12 96,58 96,79 A36,36 0 1,1 24,79 C24,58 60,12 60,12 Z" fill="#38BDF8" stroke="#BAE6FD" stroke-width="4"/><ellipse cx="47" cy="72" rx="8" ry="15" fill="#FFFFFF" opacity="0.5"/></svg>';
    if (kind === 'star') return render3dImg('star', 176);
    if (kind === 'moon') return '<svg class="fl-float" viewBox="0 0 120 120" width="166" height="166"><path d="M78,18 A42,42 0 1,0 100,86 A34,34 0 1,1 78,18 Z" fill="#FDE047" stroke="#FEF08A" stroke-width="3"/></svg>';
    if (kind === 'book') return render3dImg('book', 176);
    if (kind === 'ball') return render3dImg('ball', 176);
    if (kind === 'color_red') return '<div class="fl-float" style="width:154px;height:154px;border-radius:36px;background:linear-gradient(135deg,#FF6B6B,#DC2626);border:7px solid #FFF;box-shadow:0 14px 36px rgba(239,68,68,0.6);"></div>';
    if (kind === 'color_blue') return '<div class="fl-float" style="width:154px;height:154px;border-radius:36px;background:linear-gradient(135deg,#60A5FA,#1D4ED8);border:7px solid #FFF;box-shadow:0 14px 36px rgba(37,99,235,0.6);"></div>';
    if (kind === 'color_green') return '<div class="fl-float" style="width:154px;height:154px;border-radius:36px;background:linear-gradient(135deg,#4ADE80,#15803D);border:7px solid #FFF;box-shadow:0 14px 36px rgba(34,197,94,0.6);"></div>';
    if (kind === 'color_yellow') return '<div class="fl-float" style="width:154px;height:154px;border-radius:36px;background:linear-gradient(135deg,#FEF08A,#EAB308);border:7px solid #FFF;box-shadow:0 14px 36px rgba(250,204,21,0.6);"></div>';
    if (kind === 'pet_dog') return render3dImg('dog', 180);
    if (kind === 'pet_cat') return render3dImg('cat', 180);
    if (kind === 'pet_lion') return render3dImg('lion', 180);
    if (kind === 'pet_owl') return render3dImg('owl', 180);
    if (kind === 'pet_dolphin') return render3dImg('dolphin', 180);
    if (kind === 'pet_panda') return render3dImg('panda', 180);
    return render3dImg('star', 164);
  }

  function renderCountDots(count, emoji) {
    var sprKey = 'star';
    if (emoji === '🍎') sprKey = 'apple';
    else if (emoji === '🚀') sprKey = 'rocket';
    else if (emoji === '⚽') sprKey = 'ball';
    var html = '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:14px;max-width:620px;">';
    for (var i = 0; i < count; i++) {
      html += render3dImg(sprKey, count > 7 ? 74 : 88, 'fl-float');
    }
    html += '</div>';
    return html;
  }

  /* --- 6 PROGRESSIVE QUESTION BANKS (AGES 5 TO 12) --- */
  function shuffleArr(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function buildQuestionsForLevel(levelId) {
    var bank = [];
    if (levelId === 1) {
      bank = [
        { speak: 'de appel', prompt: '¿Cómo se dice MANZANA en flamenco?', visual: renderVisualIllustration('apple'), correct: 'De appel', options: ['De appel', 'De zon', 'Het huis', 'De bal'], hint: 'Manzana = De appel' },
        { speak: 'de zon', prompt: '¿Cómo se dice SOL en flamenco?', visual: renderVisualIllustration('sun'), correct: 'De zon', options: ['De maan', 'De zon', 'De ster', 'Het water'], hint: 'Sol = De zon' },
        { speak: 'het huis', prompt: '¿Cómo se dice CASA en flamenco?', visual: renderVisualIllustration('house'), correct: 'Het huis', options: ['Het boek', 'De hond', 'Het huis', 'De kat'], hint: 'Casa = Het huis' },
        { speak: 'rood', prompt: '¿Qué color es este en flamenco?', visual: renderVisualIllustration('color_red'), correct: 'Rood', options: ['Rood', 'Blauw', 'Groen', 'Geel'], hint: 'Rojo = Rood' },
        { speak: 'blauw', prompt: '¿Qué color es este en flamenco?', visual: renderVisualIllustration('color_blue'), correct: 'Blauw', options: ['Geel', 'Blauw', 'Rood', 'Groen'], hint: 'Azul = Blauw' },
        { speak: 'groen', prompt: '¿Qué color es este en flamenco?', visual: renderVisualIllustration('color_green'), correct: 'Groen', options: ['Groen', 'Rood', 'Geel', 'Blauw'], hint: 'Verde = Groen' },
        { speak: 'geel', prompt: '¿Qué color es este en flamenco?', visual: renderVisualIllustration('color_yellow'), correct: 'Geel', options: ['Blauw', 'Groen', 'Geel', 'Rood'], hint: 'Amarillo = Geel' },
        { speak: 'het water', prompt: '¿Cómo se dice AGUA en flamenco?', visual: renderVisualIllustration('water'), correct: 'Het water', options: ['Het water', 'De appel', 'De zon', 'Het boek'], hint: 'Agua = Het water' },
        { speak: 'de ster', prompt: '¿Cómo se dice ESTRELLA en flamenco?', visual: renderVisualIllustration('star'), correct: 'De ster', options: ['De maan', 'De ster', 'De bal', 'Het huis'], hint: 'Estrella = De ster' },
        { speak: 'de bal', prompt: '¿Cómo se dice PELOTA en flamenco?', visual: renderVisualIllustration('ball'), correct: 'De bal', options: ['De bal', 'Het boek', 'De appel', 'De ster'], hint: 'Pelota = De bal' },
        { speak: 'het boek', prompt: '¿Cómo se dice LIBRO en flamenco?', visual: renderVisualIllustration('book'), correct: 'Het boek', options: ['Het huis', 'Het boek', 'De maan', 'De bal'], hint: 'Libro = Het boek' },
        { speak: 'de maan', prompt: '¿Cómo se dice LUNA en flamenco?', visual: renderVisualIllustration('moon'), correct: 'De maan', options: ['De zon', 'De maan', 'De ster', 'Het water'], hint: 'Luna = De maan' }
      ];
    } else if (levelId === 2) {
      bank = [
        { speak: 'de leeuw', prompt: '¿Qué animal es este en flamenco?', visual: renderVisualIllustration('pet_lion'), correct: 'De leeuw', options: ['De leeuw', 'De kat', 'De hond', 'De uil'], hint: 'León = De leeuw' },
        { speak: 'de hond', prompt: '¿Qué animal es este en flamenco?', visual: renderVisualIllustration('pet_dog'), correct: 'De hond', options: ['De kat', 'De hond', 'De vis', 'De panda'], hint: 'Perro = De hond' },
        { speak: 'de kat', prompt: '¿Qué animal es este en flamenco?', visual: renderVisualIllustration('pet_cat'), correct: 'De kat', options: ['De leeuw', 'De kat', 'De dolfijn', 'De uil'], hint: 'Gato = De kat' },
        { speak: 'de uil', prompt: '¿Qué animal es este en flamenco?', visual: renderVisualIllustration('pet_owl'), correct: 'De uil', options: ['De hond', 'De uil', 'De kat', 'De leeuw'], hint: 'Búho = De uil' },
        { speak: 'de dolfijn', prompt: '¿Qué animal es este en flamenco?', visual: renderVisualIllustration('pet_dolphin'), correct: 'De dolfijn', options: ['De dolfijn', 'De panda', 'De hond', 'De leeuw'], hint: 'Delfín = De dolfijn' },
        { speak: 'drie', prompt: 'Cuenta las estrellas · ¿Cómo se dice 3 en flamenco?', visual: renderCountDots(3, '⭐'), correct: 'Drie (3)', options: ['Twee (2)', 'Drie (3)', 'Vier (4)', 'Vijf (5)'], hint: '3 = Drie' },
        { speak: 'vijf', prompt: 'Cuenta las manzanas · ¿Cómo se dice 5 en flamenco?', visual: renderCountDots(5, '🍎'), correct: 'Vijf (5)', options: ['Vier (4)', 'Vijf (5)', 'Zes (6)', 'Acht (8)'], hint: '5 = Vijf' },
        { speak: 'zeven', prompt: 'Cuenta los cohetes · ¿Cómo se dice 7 en flamenco?', visual: renderCountDots(7, '🚀'), correct: 'Zeven (7)', options: ['Zes (6)', 'Zeven (7)', 'Acht (8)', 'Negen (9)'], hint: '7 = Zeven' },
        { speak: 'acht', prompt: 'Cuenta los balones · ¿Cómo se dice 8 en flamenco?', visual: renderCountDots(8, '⚽'), correct: 'Acht (8)', options: ['Zeven (7)', 'Acht (8)', 'Negen (9)', 'Tien (10)'], hint: '8 = Acht' },
        { speak: 'tien', prompt: 'Cuenta las estrellas · ¿Cómo se dice 10 en flamenco?', visual: renderCountDots(10, '🌟'), correct: 'Tien (10)', options: ['Acht (8)', 'Negen (9)', 'Tien (10)', 'Zes (6)'], hint: '10 = Tien' }
      ];
    } else if (levelId === 3) {
      bank = [
        { speak: 'drie plus twee is vijf', prompt: 'Mates en Flamenco: Drie + Twee = ?', visual: '<div class="fl-math-card">3 + 2 = ?<div class="fl-math-sub">🍎🍎🍎 + 🍎🍎</div></div>', correct: 'Vijf (5)', options: ['Vier (4)', 'Vijf (5)', 'Zes (6)', 'Zeven (7)'], hint: '3 + 2 = 5 (Vijf)' },
        { speak: 'vier plus vier is acht', prompt: 'Mates en Flamenco: Vier + Vier = ?', visual: '<div class="fl-math-card">4 + 4 = ?<div class="fl-math-sub">⭐⭐⭐⭐ + ⭐⭐⭐⭐</div></div>', correct: 'Acht (8)', options: ['Zes (6)', 'Zeven (7)', 'Acht (8)', 'Negen (9)'], hint: '4 + 4 = 8 (Acht)' },
        { speak: 'tien min drie is zeven', prompt: 'Resta en Flamenco: Tien - Drie = ?', visual: '<div class="fl-math-card">10 − 3 = ?<div class="fl-math-sub">Rekenen · Resta</div></div>', correct: 'Zeven (7)', options: ['Zes (6)', 'Zeven (7)', 'Acht (8)', 'Vijf (5)'], hint: '10 - 3 = 7 (Zeven)' },
        { speak: 'zes plus vier is tien', prompt: 'Mates en Flamenco: Zes + Vier = ?', visual: '<div class="fl-math-card">6 + 4 = ?<div class="fl-math-sub">⚽⚽⚽⚽⚽⚽ + ⚽⚽⚽⚽</div></div>', correct: 'Tien (10)', options: ['Negen (9)', 'Tien (10)', 'Elf (11)', 'Acht (8)'], hint: '6 + 4 = 10 (Tien)' },
        { speak: 'negen min vijf is vier', prompt: 'Resta en Flamenco: Negen - Vijf = ?', visual: '<div class="fl-math-card">9 − 5 = ?<div class="fl-math-sub">Rekenen · Resta</div></div>', correct: 'Vier (4)', options: ['Drie (3)', 'Vier (4)', 'Vijf (5)', 'Twee (2)'], hint: '9 - 5 = 4 (Vier)' },
        { speak: 'twee maal drie is zes', prompt: 'Multiplica: Twee × Drie = ?', visual: '<div class="fl-math-card">2 × 3 = ?<div class="fl-math-sub">🌟🌟🌟 · 🌟🌟🌟</div></div>', correct: 'Zes (6)', options: ['Vijf (5)', 'Zes (6)', 'Acht (8)', 'Negen (9)'], hint: '2 × 3 = 6 (Zes)' },
        { speak: 'vijf plus zeven is twaalf', prompt: 'Mates en Flamenco: Vijf + Zeven = ?', visual: '<div class="fl-math-card">5 + 7 = ?<div class="fl-math-sub">Rekenen · Suma</div></div>', correct: 'Twaalf (12)', options: ['Elf (11)', 'Twaalf (12)', 'Dertien (13)', 'Tien (10)'], hint: '5 + 7 = 12 (Twaalf)' },
        { speak: 'drie maal vijf is vijftien', prompt: 'Multiplica: Drie × Vijf = ?', visual: '<div class="fl-math-card">3 × 5 = ?<div class="fl-math-sub">Rekenen · Tablas</div></div>', correct: 'Vijftien (15)', options: ['Twaalf (12)', 'Veertien (14)', 'Vijftien (15)', 'Zestien (16)'], hint: '3 × 5 = 15 (Vijftien)' },
        { speak: 'twintig min vijf is vijftien', prompt: 'Resta en Flamenco: Twintig - Vijf = ?', visual: '<div class="fl-math-card">20 − 5 = ?<div class="fl-math-sub">Rekenen Pro</div></div>', correct: 'Vijftien (15)', options: ['Tien (10)', 'Veertien (14)', 'Vijftien (15)', 'Zestien (16)'], hint: '20 - 5 = 15 (Vijftien)' },
        { speak: 'tien plus tien is twintig', prompt: 'Mates en Flamenco: Tien + Tien = ?', visual: '<div class="fl-math-card">10 + 10 = ?<div class="fl-math-sub">Rekenen · Suma</div></div>', correct: 'Twintig (20)', options: ['Achttien (18)', 'Twintig (20)', 'Vijftien (15)', 'Twaalf (12)'], hint: '10 + 10 = 20 (Twintig)' }
      ];
    } else if (levelId === 4) {
      bank = [
        { speak: 'België', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[0], 176, 118), correct: 'België (Bélgica)', options: ['België (Bélgica)', 'Duitsland (Alemania)', 'Frankrijk (Francia)', 'Spanje (España)'], hint: 'België = Bélgica' },
        { speak: 'Vlaanderen', prompt: '¿Qué bandera es esta del León?', visual: renderFlagSvg(FL_FLAGS[1], 176, 118), correct: 'Vlaanderen (Flandes)', options: ['Vlaanderen (Flandes)', 'Nederland (Países Bajos)', 'Zweden (Suecia)', 'België (Bélgica)'], hint: 'Vlaanderen = Flandes' },
        { speak: 'Spanje', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[2], 176, 118), correct: 'Spanje (España)', options: ['Italië (Italia)', 'Portugal (Portugal)', 'Spanje (España)', 'België (Bélgica)'], hint: 'Spanje = España' },
        { speak: 'Marokko', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[3], 176, 118), correct: 'Marokko (Marruecos)', options: ['Marokko (Marruecos)', 'Japan (Japón)', 'Brazilië (Brasil)', 'Spanje (España)'], hint: 'Marokko = Marruecos' },
        { speak: 'Nederland', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[4], 176, 118), correct: 'Nederland (Países Bajos)', options: ['Frankrijk (Francia)', 'Nederland (Países Bajos)', 'Duitsland (Alemania)', 'Zweden (Suecia)'], hint: 'Nederland = Países Bajos' },
        { speak: 'Frankrijk', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[5], 176, 118), correct: 'Frankrijk (Francia)', options: ['Italië (Italia)', 'België (Bélgica)', 'Frankrijk (Francia)', 'Nederland (Países Bajos)'], hint: 'Frankrijk = Francia' },
        { speak: 'Italië', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[6], 176, 118), correct: 'Italië (Italia)', options: ['Italië (Italia)', 'Portugal (Portugal)', 'Frankrijk (Francia)', 'Spanje (España)'], hint: 'Italië = Italia' },
        { speak: 'Brazilië', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[7], 176, 118), correct: 'Brazilië (Brasil)', options: ['Portugal (Portugal)', 'Brazilië (Brasil)', 'Zweden (Suecia)', 'Marokko (Marruecos)'], hint: 'Brazilië = Brasil' },
        { speak: 'Duitsland', prompt: '¿De qué país es esta bandera en flamenco?', visual: renderFlagSvg(FL_FLAGS[8], 176, 118), correct: 'Duitsland (Alemania)', options: ['België (Bélgica)', 'Duitsland (Alemania)', 'Nederland (Países Bajos)', 'Spanje (España)'], hint: 'Duitsland = Alemania' },
        { speak: 'Brussel is de hoofdstad van België', prompt: '¿Cuál es la capital de Bélgica en flamenco?', visual: renderFlagSvg(FL_FLAGS[0], 150, 100), correct: 'Brussel', options: ['Antwerpen', 'Brussel', 'Gent', 'Brugge'], hint: 'Bruselas = Brussel' }
      ];
    } else if (levelId === 5) {
      bank = [
        { speak: 'Goedemorgen! Hoe gaat het?', prompt: 'Escucha y elige qué significa: "Goedemorgen!"', visual: '<div class="fl-phrase-card">☀️ Goedemorgen!</div>', correct: '¡Buenos días!', options: ['¡Buenos días!', '¡Buenas noches!', '¡Hasta mañana!', '¡Muchas gracias!'], hint: 'Goedemorgen = Buenos días' },
        { speak: 'Hoe heet jij?', prompt: '¿Qué significa la pregunta "Hoe heet jij?"?', visual: '<div class="fl-phrase-card">👋 Hoe heet jij?</div>', correct: '¿Cómo te llamas?', options: ['¿Cuántos años tienes?', '¿Cómo te llamas?', '¿Dónde vives?', '¿Qué hora es?'], hint: 'Hoe heet jij? = ¿Cómo te llamas?' },
        { speak: 'Ik ga naar school', prompt: 'Completa la frase: "Ik ga naar ___" (Voy al colegio)', visual: '<div class="fl-phrase-card">🎒 Ik ga naar ___</div>', correct: 'school', options: ['school', 'water', 'zon', 'appel'], hint: 'Colegio = school' },
        { speak: 'Mag ik water alstublieft?', prompt: '¿Qué significa "alstublieft" en flamenco?', visual: '<div class="fl-phrase-card">💧 Mag ik water, alstublieft?</div>', correct: 'Por favor', options: ['Por favor', 'Adiós', 'Rápido', 'Mañana'], hint: 'Alstublieft = Por favor' },
        { speak: 'Dank je wel!', prompt: '¿Cómo se dice "¡Muchas gracias!" en flamenco?', visual: '<div class="fl-phrase-card">💛 ¡Muchas gracias!</div>', correct: 'Dank je wel!', options: ['Tot ziens!', 'Dank je wel!', 'Goedemorgen!', 'Sorry!'], hint: 'Dank je wel = Muchas gracias' },
        { speak: 'Ik speel graag voetbal', prompt: '¿Qué significa "Ik speel graag voetbal"?', visual: '<div class="fl-phrase-card">⚽ Ik speel graag voetbal</div>', correct: 'Me gusta jugar al fútbol', options: ['Me gusta leer libros', 'Me gusta jugar al fútbol', 'Voy a la playa', 'Tengo hambre'], hint: 'Spelen = jugar, graag = con gusto' },
        { speak: 'Het is vandaag zonnig', prompt: '¿Qué tiempo hace en "Het is vandaag zonnig"?', visual: '<div class="fl-phrase-card">☀️ Het is vandaag zonnig</div>', correct: 'Hoy hace sol', options: ['Hoy llueve', 'Hoy nieva', 'Hoy hace sol', 'Hoy hace frío'], hint: 'Zonnig = soleado' },
        { speak: 'Tot morgen!', prompt: '¿Qué significa "Tot morgen!"?', visual: '<div class="fl-phrase-card">🌙 Tot morgen!</div>', correct: '¡Hasta mañana!', options: ['¡Hola amigo!', '¡Hasta mañana!', '¡Buen provecho!', '¡Felicidades!'], hint: 'Morgen = mañana' },
        { speak: 'Ik woon in Vlaanderen', prompt: '¿Qué significa "Ik woon in Vlaanderen"?', visual: renderFlagSvg(FL_FLAGS[1], 140, 94), correct: 'Vivo en Flandes', options: ['Viajo a España', 'Vivo en Flandes', 'Tengo un león', 'Estudio música'], hint: 'Wonen = vivir' },
        { speak: 'Mijn beste vriend', prompt: '¿Qué significa "Mijn beste vriend"?', visual: '<div class="fl-phrase-card">🤝 Mijn beste vriend</div>', correct: 'Mi mejor amigo', options: ['Mi hermano mayor', 'Mi mejor amigo', 'Mi perro blanco', 'Mi bicicleta nueva'], hint: 'Vriend = amigo' }
      ];
    } else {
      bank = [
        { speak: 'zeven maal zes is tweeënveertig', prompt: 'Mates Pro: Zeven × Zes = ?', visual: '<div class="fl-math-card">7 × 6 = ?<div class="fl-math-sub">Rekenen Maestro</div></div>', correct: 'Tweeënveertig (42)', options: ['Zesendertig (36)', 'Tweeënveertig (42)', 'Achtenveertig (48)', 'Vijftig (50)'], hint: '7 × 6 = 42 (tweeënveertig)' },
        { speak: 'Wij hebben twee fietsen', prompt: 'Verbo HEBBEN: "Wij ___ twee fietsen" (Nosotros tenemos)', visual: '<div class="fl-phrase-card">🚲 Wij ___ twee fietsen</div>', correct: 'hebben', options: ['heb', 'hebt', 'hebben', 'bent'], hint: 'Wij hebben = Nosotros tenemos' },
        { speak: 'Jij bent heel slim', prompt: 'Verbo ZIJN: "Jij ___ heel slim" (Tú eres muy listo)', visual: '<div class="fl-phrase-card">🧠 Jij ___ heel slim!</div>', correct: 'bent', options: ['ben', 'bent', 'is', 'zijn'], hint: 'Jij bent = Tú eres' },
        { speak: 'Antwerpen ligt aan de Schelde', prompt: 'Geografía de Flandes: ¿Qué gran ciudad flamenca tiene famoso puerto?', visual: renderFlagSvg(FL_FLAGS[1], 150, 100), correct: 'Antwerpen (Amberes)', options: ['Antwerpen (Amberes)', 'Madrid', 'Parijs', 'Lissabon'], hint: 'Amberes = Antwerpen' },
        { speak: 'acht maal vier is tweeëndertig', prompt: 'Mates Pro: Acht × Vier = ?', visual: '<div class="fl-math-card">8 × 4 = ?<div class="fl-math-sub">Rekenen Maestro</div></div>', correct: 'Tweeëndertig (32)', options: ['Achtentwintig (28)', 'Tweeëndertig (32)', 'Veertig (40)', 'Zesendertig (36)'], hint: '8 × 4 = 32 (tweeëndertig)' },
        { speak: 'Zij lezen een spannend boek', prompt: '¿Qué significa "Zij lezen een spannend boek"?', visual: '<div class="fl-phrase-card">📖 Zij lezen een spannend boek</div>', correct: 'Ellos leen un libro emocionante', options: ['Ellos escriben una carta', 'Ellos leen un libro emocionante', 'Nosotros compramos pan', 'Yo dibujo un mapa'], hint: 'Lezen = leer, spannend = emocionante' },
        { speak: 'honderd gedeeld door vier is vijfentwintig', prompt: 'División Pro: Honderd ÷ Vier = ?', visual: '<div class="fl-math-card">100 ÷ 4 = ?<div class="fl-math-sub">Gedeeld door</div></div>', correct: 'Vijfentwintig (25)', options: ['Twintig (20)', 'Vijfentwintig (25)', 'Dertig (30)', 'Vijftig (50)'], hint: '100 ÷ 4 = 25 (vijfentwintig)' },
        { speak: 'Brugge is beroemd om zijn grachten', prompt: '¿Qué ciudad flamenca es famosa por sus canales medievales?', visual: renderFlagSvg(FL_FLAGS[0], 150, 100), correct: 'Brugge (Brujas)', options: ['Brugge (Brujas)', 'Rome', 'Berlijn', 'Tokio'], hint: 'Brujas = Brugge' },
        { speak: 'Morgen gaan wij naar de dierentuin', prompt: '¿Adónde vamos en "Morgen gaan wij naar de dierentuin"?', visual: renderVisualIllustration('pet_lion'), correct: 'Al zoológico', options: ['Al estadio', 'Al zoológico', 'Al aeropuerto', 'A la panadería'], hint: 'Dierentuin = zoológico' },
        { speak: 'Zweden', prompt: 'Bandera Experto: ¿Qué país europeo es este en flamenco?', visual: renderFlagSvg(FL_FLAGS[11], 176, 118), correct: 'Zweden (Suecia)', options: ['Zweden (Suecia)', 'Portugal (Portugal)', 'Duitsland (Alemania)', 'Nederland (Países Bajos)'], hint: 'Zweden = Suecia' }
      ];
    }
    return shuffleArr(bank).slice(0, 8);
  }

  function loadBestStars() {
    try { return JSON.parse(localStorage.getItem(FL_BEST_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveBestStars(levelId, stars) {
    try {
      var data = loadBestStars();
      if (!data[levelId] || stars > data[levelId]) {
        data[levelId] = stars;
        localStorage.setItem(FL_BEST_KEY, JSON.stringify(data));
      }
    } catch (e) {}
  }

  /* --- MAIN SCREEN ENGINE --- */
  function startFlemishGame(scr) {
    FL_STATE = {
      scr: scr,
      phase: 'setup', // setup -> level -> play -> finish
      playersCount: 1, // 1 or 2
      setupPlayerIdx: 0, // 0 or 1
      setupRow: 0, // 0:mode, 1:char, 2:outfit, 3:flag, 4:pet, 5:next/start
      levelIdx: 0,
      profiles: [
        { name: 'Jugador 1', charIdx: 0, outfitIdx: 0, flagIdx: 0, petIdx: 0, score: 0, correct: 0, streak: 0 },
        { name: 'Jugador 2', charIdx: 1, outfitIdx: 2, flagIdx: 2, petIdx: 2, score: 0, correct: 0, streak: 0 }
      ],
      questions: [],
      qIdx: 0,
      turnPlayer: 0,
      focusOptIdx: 0,
      locked: false,
      feedback: null
    };
    if (window.TV_AUDIO && typeof window.TV_AUDIO.startBgm === 'function') {
      window.TV_AUDIO.startBgm(0.16);
    }
    renderFlemishScreen();
    bindFlemishKeys();
  }

  function renderFlemishScreen() {
    if (!FL_STATE || !FL_STATE.scr) return;
    var st = FL_STATE;
    var css = '<style>' +
      '@keyframes flFloat{0%,100%{-webkit-transform:translateY(0px);transform:translateY(0px);}50%{-webkit-transform:translateY(-8px);transform:translateY(-8px);}}' +
      '.fl-float{-webkit-animation:flFloat 2.4s ease-in-out infinite;animation:flFloat 2.4s ease-in-out infinite;}' +
      '.fl-root{position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%;background:#0F172A;background-image:radial-gradient(circle at 20% 8%,#312E81 0%,#0F172A 52%,#05070E 100%);color:#F8FAFC;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;font-family:\'Plus Jakarta Sans\',Arial,sans-serif;overflow:hidden;box-sizing:border-box;padding:22px 36px;}' +
      '.fl-top{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;margin-bottom:14px;border-bottom:2px solid rgba(255,255,255,0.14);padding-bottom:12px;}' +
      '.fl-brand{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;font-size:28px;font-weight:900;color:#FACC15;}' +
      '.fl-brand>*{margin-right:12px;}' +
      '.fl-badge{background:#FACC15;color:#111827;font-size:15px;font-weight:900;padding:5px 12px;border-radius:10px;text-transform:uppercase;}' +
      '.fl-btn-sm{background:#1E293B;color:#FFF;border:3px solid rgba(255,255,255,0.28);border-radius:14px;padding:12px 22px;font-size:20px;font-weight:900;cursor:pointer;}' +
      '.fl-btn-sm:focus,.fl-btn-sm.fl-foc{outline:none;border-color:#FACC15;background:#2563EB;}' +
      '.fl-setup-grid{-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-align-items:stretch;align-items:stretch;width:100%;min-height:0;}' +
      '.fl-preview-box{width:420px;margin-right:28px;background:rgba(15,23,42,0.92);border:4px solid rgba(250,204,21,0.58);border-radius:26px;padding:20px;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;box-sizing:border-box;}' +
      '.fl-controls-col{-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-justify-content:center;justify-content:center;}' +
      '.fl-row{background:rgba(30,41,59,0.78);border:3px solid rgba(255,255,255,0.16);border-radius:18px;padding:14px 20px;margin-bottom:12px;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;}' +
      '.fl-row.fl-foc{border-color:#FACC15;background:rgba(37,99,235,0.45);}' +
      '.fl-row-lbl{font-size:20px;font-weight:900;color:#CBD5E1;width:230px;}' +
      '.fl-row-val{-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;font-size:24px;font-weight:900;color:#FFF;}' +
      '.fl-row-val>*{margin:0 8px;}' +
      '.fl-arrow{color:#FACC15;font-size:28px;font-weight:900;padding:0 8px;}' +
      '.fl-cta{background:#16A34A;color:#FFF;border:4px solid #86EFAC;border-radius:20px;padding:18px 30px;font-size:26px;font-weight:900;text-align:center;cursor:pointer;margin-top:4px;}' +
      '.fl-cta.fl-foc{border-color:#FACC15;background:#22C55E;}' +
      '.fl-lvl-grid{-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;-webkit-align-content:center;align-content:center;-webkit-justify-content:space-between;justify-content:space-between;}' +
      '.fl-lvl-card{width:31.5%;margin-bottom:20px;background:rgba(15,23,42,0.94);border:4px solid rgba(255,255,255,0.18);border-radius:22px;padding:22px;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;cursor:pointer;text-align:left;box-sizing:border-box;}' +
      '.fl-lvl-card.fl-foc{border-color:#FACC15;background:rgba(30,58,138,0.72);}' +
      '.fl-hud{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;margin-bottom:14px;}' +
      '.fl-pcard{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;background:rgba(15,23,42,0.94);border:4px solid rgba(255,255,255,0.18);border-radius:20px;padding:10px 16px;min-width:320px;}' +
      '.fl-pcard>*{margin-right:12px;}' +
      '.fl-pcard.active-turn{border-color:#FACC15;background:rgba(30,58,138,0.68);}' +
      '.fl-stage{-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;background:rgba(15,23,42,0.82);border:3px solid rgba(255,255,255,0.16);border-radius:26px;padding:20px 30px;min-height:0;}' +
      '.fl-q-title{font-size:32px;font-weight:900;text-align:center;color:#FFF;margin:4px 0;}' +
      '.fl-visual-wrap{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;min-height:175px;margin:4px 0;}' +
      '.fl-math-card{background:#1D4ED8;border:5px solid #93C5FD;border-radius:26px;padding:20px 48px;font-size:58px;font-weight:900;color:#FFF;text-align:center;}' +
      '.fl-math-sub{font-size:24px;font-weight:800;color:#FDE047;margin-top:8px;}' +
      '.fl-phrase-card{background:#6D28D9;border:5px solid #C4B5FD;border-radius:26px;padding:22px 44px;font-size:38px;font-weight:900;color:#FFF;text-align:center;}' +
      '.fl-opts{width:100%;display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;-webkit-justify-content:space-between;justify-content:space-between;margin-top:8px;}' +
      '.fl-opt{width:48.8%;margin-bottom:14px;background:#1E293B;border:4px solid rgba(255,255,255,0.26);border-radius:20px;padding:20px 24px;font-size:26px;font-weight:900;color:#FFF;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;cursor:pointer;text-align:left;box-sizing:border-box;}' +
      '.fl-opt.fl-foc{border-color:#FACC15;background:#2563EB;}' +
      '.fl-opt.ok{background:#16A34A !important;border-color:#86EFAC !important;}' +
      '.fl-opt.bad{background:#DC2626 !important;border-color:#FCA5A5 !important;}' +
      '.fl-opt-num{width:44px;height:44px;margin-right:16px;border-radius:12px;background:rgba(0,0,0,0.4);color:#FACC15;display:-webkit-inline-flex;display:inline-flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;font-size:22px;font-weight:900;-webkit-flex-shrink:0;flex-shrink:0;}' +
      '.fl-feedback{font-size:24px;font-weight:900;padding:10px 24px;border-radius:16px;margin-top:6px;}' +
      '.fl-podium{-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;text-align:center;}' +
      '</style>';

    var body = '';
    if (st.phase === 'setup') {
      var pIdx = st.setupPlayerIdx;
      var prof = st.profiles[pIdx];
      var ch = FL_CHARS[prof.charIdx];
      var outf = FL_OUTFITS[prof.outfitIdx];
      var flg = FL_FLAGS[prof.flagIdx];
      var pet = FL_PETS[prof.petIdx];
      var isLastSetupPlayer = (st.playersCount === 1 || pIdx === 1);
      var ctaLabel = isLastSetupPlayer ? 'Elegir Nivel (5–12 años) ➔' : 'Personalizar Jugador 2 ➔';

      body = '<div class="fl-top">' +
        '<div class="fl-brand">' + renderFlagSvg(FL_FLAGS[1], 42, 28) + '<span>VLAAMS AVONTUUR · Aprende Flamenco</span><span class="fl-badge">5–12 Años · Sin IA</span></div>' +
        '<div style="font-size:15px;color:#94A3B8;font-weight:700;">▲▼ Fila · ◀▶ Cambiar · OK Continuar · BACK Salir</div>' +
        '</div>' +
        '<div class="fl-setup-grid">' +
        '<div class="fl-preview-box">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;width:100%;">' +
            '<span style="font-size:20px;font-weight:900;color:#FACC15;">' + (pIdx === 0 ? 'JUGADOR 1' : 'JUGADOR 2') + '</span>' +
            renderFlagSvg(flg, 54, 36) +
          '</div>' +
          '<div style="display:flex;align-items:flex-end;justify-content:center;gap:10px;margin:8px 0;">' +
            renderAvatarSvg(prof, 148) +
            '<div style="display:flex;flex-direction:column;align-items:center;">' + renderPetSvg(pet, 82) + '<span style="font-size:12px;font-weight:800;color:#FDE047;">' + pet.name + '</span></div>' +
          '</div>' +
          '<div style="width:100%;background:rgba(255,255,255,0.06);border-radius:14px;padding:10px;text-align:center;">' +
            '<div style="font-size:22px;font-weight:900;color:#FFF;">' + ch.name + ' · ' + outf.icon + ' ' + outf.name + '</div>' +
            '<div style="font-size:14px;color:#93C5FD;font-weight:700;margin-top:3px;">Bandera: ' + flg.name + ' (' + flg.nl + ') · Mascota: ' + pet.nl + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="fl-controls-col">' +
          '<div class="fl-row' + (st.setupRow === 0 ? ' fl-foc' : '') + '" data-row="0">' +
            '<div class="fl-row-lbl">🎮 Modo de Juego</div>' +
            '<div class="fl-row-val"><span class="fl-arrow">◀</span><span>' + (st.playersCount === 1 ? '1 Jugador · Aventura' : '2 Jugadores · Por Turnos') + '</span><span class="fl-arrow">▶</span></div>' +
          '</div>' +
          '<div class="fl-row' + (st.setupRow === 1 ? ' fl-foc' : '') + '" data-row="1">' +
            '<div class="fl-row-lbl">🧑 Personaje</div>' +
            '<div class="fl-row-val"><span class="fl-arrow">◀</span><span>' + ch.name + ' (' + (prof.charIdx + 1) + '/' + FL_CHARS.length + ')</span><span class="fl-arrow">▶</span></div>' +
          '</div>' +
          '<div class="fl-row' + (st.setupRow === 2 ? ' fl-foc' : '') + '" data-row="2">' +
            '<div class="fl-row-lbl">👕 Vestimenta</div>' +
            '<div class="fl-row-val"><span class="fl-arrow">◀</span><span>' + outf.icon + ' ' + outf.name + '</span><span class="fl-arrow">▶</span></div>' +
          '</div>' +
          '<div class="fl-row' + (st.setupRow === 3 ? ' fl-foc' : '') + '" data-row="3">' +
            '<div class="fl-row-lbl">🚩 Bandera Favorita</div>' +
            '<div class="fl-row-val"><span class="fl-arrow">◀</span>' + renderFlagSvg(flg, 44, 30) + '<span>' + flg.name + ' (' + flg.nl + ')</span><span class="fl-arrow">▶</span></div>' +
          '</div>' +
          '<div class="fl-row' + (st.setupRow === 4 ? ' fl-foc' : '') + '" data-row="4">' +
            '<div class="fl-row-lbl">🐾 Animal Favorito</div>' +
            '<div class="fl-row-val"><span class="fl-arrow">◀</span>' + renderPetSvg(pet, 34) + '<span>' + pet.name + ' (' + pet.nl + ')</span><span class="fl-arrow">▶</span></div>' +
          '</div>' +
          '<div class="fl-cta' + (st.setupRow === 5 ? ' fl-foc' : '') + '" data-row="5">' + ctaLabel + '</div>' +
        '</div>' +
        '</div>';
    } else if (st.phase === 'level') {
      var bestMap = loadBestStars();
      var cardsHtml = '';
      for (var li = 0; li < FL_LEVELS.length; li++) {
        var lv = FL_LEVELS[li];
        var earned = bestMap[lv.id] || 0;
        var starStr = '';
        for (var s = 0; s < 3; s++) starStr += s < earned ? '⭐' : '☆';
        cardsHtml += '<div class="fl-lvl-card' + (st.levelIdx === li ? ' fl-foc' : '') + '" data-lvl="' + li + '">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="background:' + lv.color + ';color:#FFF;font-size:12px;font-weight:900;padding:4px 10px;border-radius:8px;">' + lv.badge + ' · ' + lv.age + '</span>' +
            '<span style="font-size:18px;color:#FACC15;">' + starStr + '</span>' +
          '</div>' +
          '<div style="font-size:20px;font-weight:900;color:#FFF;margin-top:4px;">' + lv.title + '</div>' +
          '<div style="font-size:14px;color:#CBD5E1;line-height:1.35;">' + lv.desc + '</div>' +
          '</div>';
      }
      body = '<div class="fl-top">' +
        '<div class="fl-brand">' + renderFlagSvg(FL_FLAGS[0], 42, 28) + '<span>Elige Nivel de Dificultad (5 a 12 años)</span></div>' +
        '<div style="font-size:15px;color:#94A3B8;font-weight:700;">◀▶▲▼ Elegir · OK Empezar · BACK Volver al Avatar</div>' +
        '</div>' +
        '<div class="fl-lvl-grid">' + cardsHtml + '</div>';
    } else if (st.phase === 'play') {
      var q = st.questions[st.qIdx];
      var lvlMeta = FL_LEVELS[st.levelIdx];
      var p1 = st.profiles[0];
      var p2 = st.profiles[1];
      var curP = st.profiles[st.turnPlayer];
      var curName = FL_CHARS[curP.charIdx].name;

      var hudHtml = '<div class="fl-hud">' +
        '<div class="fl-pcard' + (st.turnPlayer === 0 ? ' active-turn' : '') + '">' +
          renderAvatarSvg(p1, 52) +
          '<div style="flex:1;">' +
            '<div style="display:flex;align-items:center;gap:8px;">' + renderFlagSvg(FL_FLAGS[p1.flagIdx], 30, 20) + '<span style="font-size:17px;font-weight:900;">' + FL_CHARS[p1.charIdx].name + ' (J1)</span></div>' +
            '<div style="font-size:18px;font-weight:900;color:#FACC15;">⭐ ' + p1.score + ' pts' + (p1.streak >= 2 ? ' · 🔥×' + p1.streak : '') + '</div>' +
          '</div>' +
          renderPetSvg(FL_PETS[p1.petIdx], 44) +
        '</div>' +
        '<div style="text-align:center;">' +
          '<div style="font-size:14px;font-weight:900;color:#93C5FD;text-transform:uppercase;">' + lvlMeta.title + ' · Pregunta ' + (st.qIdx + 1) + '/' + st.questions.length + '</div>' +
          '<div style="font-size:19px;font-weight:900;color:#FACC15;margin-top:3px;">' + (st.playersCount === 2 ? '🎯 ¡Turno de ' + curName + ' (J' + (st.turnPlayer + 1) + ')!' : '🎯 Turno de ' + curName) + '</div>' +
        '</div>';

      if (st.playersCount === 2) {
        hudHtml += '<div class="fl-pcard' + (st.turnPlayer === 1 ? ' active-turn' : '') + '">' +
          renderPetSvg(FL_PETS[p2.petIdx], 44) +
          '<div style="flex:1;text-align:right;">' +
            '<div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;"><span style="font-size:17px;font-weight:900;">' + FL_CHARS[p2.charIdx].name + ' (J2)</span>' + renderFlagSvg(FL_FLAGS[p2.flagIdx], 30, 20) + '</div>' +
            '<div style="font-size:18px;font-weight:900;color:#FACC15;">⭐ ' + p2.score + ' pts' + (p2.streak >= 2 ? ' · 🔥×' + p2.streak : '') + '</div>' +
          '</div>' +
          renderAvatarSvg(p2, 52) +
        '</div>';
      } else {
        hudHtml += '<button type="button" class="fl-btn-sm' + (st.focusOptIdx === 4 ? ' fl-foc' : '') + '" id="fl-btn-speak">🔊 Escuchar Voz (0)</button>';
      }
      hudHtml += '</div>';

      var optsHtml = '';
      for (var oi = 0; oi < q.options.length; oi++) {
        var oText = q.options[oi];
        var cls = 'fl-opt';
        if (st.focusOptIdx === oi) cls += ' fl-foc';
        if (st.feedback) {
          if (oText === q.correct) cls += ' ok';
          else if (st.feedback.chosen === oText) cls += ' bad';
        }
        optsHtml += '<button type="button" class="' + cls + '" data-opt="' + oi + '"><span class="fl-opt-num">' + (oi + 1) + '</span><span>' + oText + '</span></button>';
      }

      var fbHtml = st.feedback
        ? '<div class="fl-feedback" style="background:' + (st.feedback.isRight ? '#15803D' : '#991B1B') + ';color:#FFF;">' +
            (st.feedback.isRight ? '🎉 ¡GENIAL! Goed gedaan! · ' : '💡 Casi: ') + q.hint + '</div>'
        : '<div style="font-size:15px;color:#94A3B8;font-weight:700;margin-top:6px;">Pulsa <b style="color:#FACC15;">OK</b> para responder · <b style="color:#38BDF8;">0 / Arriba</b> para escuchar otra vez en flamenco 🔊</div>';

      body = hudHtml +
        '<div class="fl-stage">' +
          '<div style="display:flex;align-items:center;gap:14px;">' +
            '<div class="fl-q-title">' + q.prompt + '</div>' +
            (st.playersCount === 2 ? '<button type="button" class="fl-btn-sm' + (st.focusOptIdx === 4 ? ' fl-foc' : '') + '" id="fl-btn-speak">🔊 Escuchar (0)</button>' : '') +
          '</div>' +
          '<div class="fl-visual-wrap">' + q.visual + '</div>' +
          '<div class="fl-opts">' + optsHtml + '</div>' +
          fbHtml +
        '</div>';
    } else {
      var p1f = st.profiles[0];
      var p2f = st.profiles[1];
      var winnerTitle = '';
      var winnerProf = p1f;
      if (st.playersCount === 2) {
        if (p1f.score > p2f.score) { winnerTitle = '🏆 ¡Gana ' + FL_CHARS[p1f.charIdx].name + ' (Jugador 1)!'; winnerProf = p1f; }
        else if (p2f.score > p1f.score) { winnerTitle = '🏆 ¡Gana ' + FL_CHARS[p2f.charIdx].name + ' (Jugador 2)!'; winnerProf = p2f; }
        else { winnerTitle = '🏆 ¡EMPATE DE CAMPEONES!'; winnerProf = p1f; }
      } else {
        var ratio = p1f.correct / Math.max(1, st.questions.length);
        var stars = ratio >= 0.85 ? 3 : ratio >= 0.55 ? 2 : 1;
        saveBestStars(FL_LEVELS[st.levelIdx].id, stars);
        winnerTitle = (stars === 3 ? '⭐⭐⭐ ¡SUPER MAESTRO FLAMENCO!' : stars === 2 ? '⭐⭐ ¡MUY BIEN HECHO!' : '⭐ ¡BUEN INTENTO!');
      }
      body = '<div class="fl-podium">' +
        '<div style="font-size:38px;font-weight:900;color:#FACC15;">' + winnerTitle + '</div>' +
        '<div style="display:flex;align-items:flex-end;gap:28px;">' +
          '<div style="display:flex;flex-direction:column;align-items:center;background:rgba(15,23,42,0.9);border:3px solid #FACC15;border-radius:22px;padding:18px 28px;">' +
            '<div style="display:flex;align-items:flex-end;gap:8px;">' + renderAvatarSvg(p1f, 118) + renderPetSvg(FL_PETS[p1f.petIdx], 64) + '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;margin-top:8px;">' + renderFlagSvg(FL_FLAGS[p1f.flagIdx], 38, 25) + '<b style="font-size:20px;">' + FL_CHARS[p1f.charIdx].name + '</b></div>' +
            '<div style="font-size:24px;font-weight:900;color:#FACC15;margin-top:4px;">⭐ ' + p1f.score + ' pts · ' + p1f.correct + ' aciertos</div>' +
          '</div>' +
          (st.playersCount === 2
            ? '<div style="display:flex;flex-direction:column;align-items:center;background:rgba(15,23,42,0.9);border:3px solid #38BDF8;border-radius:22px;padding:18px 28px;">' +
                '<div style="display:flex;align-items:flex-end;gap:8px;">' + renderAvatarSvg(p2f, 118) + renderPetSvg(FL_PETS[p2f.petIdx], 64) + '</div>' +
                '<div style="display:flex;align-items:center;gap:8px;margin-top:8px;">' + renderFlagSvg(FL_FLAGS[p2f.flagIdx], 38, 25) + '<b style="font-size:20px;">' + FL_CHARS[p2f.charIdx].name + '</b></div>' +
                '<div style="font-size:24px;font-weight:900;color:#38BDF8;margin-top:4px;">⭐ ' + p2f.score + ' pts · ' + p2f.correct + ' aciertos</div>' +
              '</div>'
            : '') +
        '</div>' +
        '<div style="display:flex;gap:16px;margin-top:8px;">' +
          '<button type="button" class="fl-cta' + (st.focusOptIdx === 0 ? ' fl-foc' : '') + '" id="fl-btn-nextlvl">Siguiente Nivel ➔</button>' +
          '<button type="button" class="fl-btn-sm' + (st.focusOptIdx === 1 ? ' fl-foc' : '') + '" id="fl-btn-replay" style="font-size:19px;padding:14px 22px;">Repetir Nivel</button>' +
          '<button type="button" class="fl-btn-sm' + (st.focusOptIdx === 2 ? ' fl-foc' : '') + '" id="fl-btn-setup" style="font-size:19px;padding:14px 22px;">Cambiar Avatar</button>' +
        '</div>' +
        '</div>';
    }

    st.scr.innerHTML = css + '<div class="fl-root">' + body + '</div>';
    wireFlemishClicks();
  }

  function wireFlemishClicks() {
    if (!FL_STATE || !FL_STATE.scr) return;
    var st = FL_STATE;
    var rows = st.scr.querySelectorAll('[data-row]');
    for (var i = 0; i < rows.length; i++) {
      (function (el) {
        var r = parseInt(el.getAttribute('data-row'), 10);
        el.onclick = function () {
          st.setupRow = r;
          if (r === 5) advanceSetup();
          else cycleSetupRow(r, 1);
        };
      })(rows[i]);
    }
    var lvls = st.scr.querySelectorAll('[data-lvl]');
    for (var j = 0; j < lvls.length; j++) {
      (function (el) {
        var idx = parseInt(el.getAttribute('data-lvl'), 10);
        el.onclick = function () { st.levelIdx = idx; launchLevel(); };
      })(lvls[j]);
    }
    var opts = st.scr.querySelectorAll('[data-opt]');
    for (var k = 0; k < opts.length; k++) {
      (function (el) {
        var idx = parseInt(el.getAttribute('data-opt'), 10);
        el.onclick = function () { st.focusOptIdx = idx; submitAnswer(idx); };
      })(opts[k]);
    }
    var spk = st.scr.querySelector('#fl-btn-speak');
    if (spk) spk.onclick = function () {
      var q = st.questions[st.qIdx];
      if (q) flSpeak(q.speak, true);
    };
    var bNext = st.scr.querySelector('#fl-btn-nextlvl');
    if (bNext) bNext.onclick = function () {
      st.levelIdx = (st.levelIdx + 1) % FL_LEVELS.length;
      launchLevel();
    };
    var bRep = st.scr.querySelector('#fl-btn-replay');
    if (bRep) bRep.onclick = function () { launchLevel(); };
    var bSet = st.scr.querySelector('#fl-btn-setup');
    if (bSet) bSet.onclick = function () { st.phase = 'setup'; st.setupPlayerIdx = 0; st.setupRow = 0; renderFlemishScreen(); };
  }

  function cycleSetupRow(row, dir) {
    var st = FL_STATE;
    if (!st) return;
    var prof = st.profiles[st.setupPlayerIdx];
    flBeep(520, 0.06, 'sine', 0.06);
    if (row === 0) {
      st.playersCount = st.playersCount === 1 ? 2 : 1;
    } else if (row === 1) {
      prof.charIdx = (prof.charIdx + dir + FL_CHARS.length) % FL_CHARS.length;
    } else if (row === 2) {
      prof.outfitIdx = (prof.outfitIdx + dir + FL_OUTFITS.length) % FL_OUTFITS.length;
    } else if (row === 3) {
      prof.flagIdx = (prof.flagIdx + dir + FL_FLAGS.length) % FL_FLAGS.length;
      flSpeak(FL_FLAGS[prof.flagIdx].nl, false);
    } else if (row === 4) {
      prof.petIdx = (prof.petIdx + dir + FL_PETS.length) % FL_PETS.length;
      flSpeak(FL_PETS[prof.petIdx].nl, false);
    }
    renderFlemishScreen();
  }

  function advanceSetup() {
    var st = FL_STATE;
    if (!st) return;
    flBeep(660, 0.09, 'triangle', 0.09);
    if (st.playersCount === 2 && st.setupPlayerIdx === 0) {
      st.setupPlayerIdx = 1;
      st.setupRow = 1;
      renderFlemishScreen();
      return;
    }
    st.phase = 'level';
    renderFlemishScreen();
  }

  function launchLevel() {
    var st = FL_STATE;
    if (!st) return;
    st.phase = 'play';
    st.questions = buildQuestionsForLevel(FL_LEVELS[st.levelIdx].id);
    st.qIdx = 0;
    st.turnPlayer = 0;
    st.focusOptIdx = 0;
    st.locked = false;
    st.feedback = null;
    st.profiles[0].score = 0; st.profiles[0].correct = 0; st.profiles[0].streak = 0;
    st.profiles[1].score = 0; st.profiles[1].correct = 0; st.profiles[1].streak = 0;
    renderFlemishScreen();
    if (st.questions[0]) {
      setTimeout(function () { flSpeak(st.questions[0].speak, false); }, 260);
    }
  }

  function submitAnswer(optIdx) {
    var st = FL_STATE;
    if (!st || st.locked || st.phase !== 'play') return;
    var q = st.questions[st.qIdx];
    if (!q || optIdx < 0 || optIdx >= q.options.length) return;
    st.locked = true;
    var chosen = q.options[optIdx];
    var isRight = chosen === q.correct;
    var prof = st.profiles[st.turnPlayer];
    if (isRight) {
      prof.correct += 1;
      prof.streak += 1;
      prof.score += 100 + Math.min(3, prof.streak - 1) * 25;
      flPlaySuccessSfx(prof.streak);
      flSpeak('Goed gedaan! ' + q.speak, false);
    } else {
      prof.streak = 0;
      flPlayWrongSfx();
      flSpeak(q.speak, true);
    }
    st.feedback = { chosen: chosen, isRight: isRight };
    renderFlemishScreen();

    setTimeout(function () {
      if (!FL_STATE || FL_STATE.phase !== 'play') return;
      st.qIdx += 1;
      if (st.qIdx >= st.questions.length) {
        st.phase = 'finish';
        st.focusOptIdx = 0;
        st.locked = false;
        flPlayWinSfx();
        flSpeak('Proficiat! Fantastisch gedaan!', false);
        renderFlemishScreen();
        return;
      }
      if (st.playersCount === 2) {
        st.turnPlayer = st.turnPlayer === 0 ? 1 : 0;
      }
      st.focusOptIdx = 0;
      st.feedback = null;
      st.locked = false;
      renderFlemishScreen();
      if (st.questions[st.qIdx]) {
        setTimeout(function () { flSpeak(st.questions[st.qIdx].speak, false); }, 240);
      }
    }, 1850);
  }

  function bindFlemishKeys() {
    tvGameKeyHandler = function (e, code) {
      var st = FL_STATE;
      if (!st) return false;
      var left = (code === 37 || code === 21);
      var right = (code === 39 || code === 22);
      var up = (code === 38 || code === 19);
      var down = (code === 40 || code === 20);
      var ok = (code === 13 || code === 23 || code === 66 || code === 32);

      if (st.phase === 'setup') {
        if (up) { if (e.preventDefault) e.preventDefault(); st.setupRow = (st.setupRow + 5) % 6; flBeep(420, 0.04, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (down) { if (e.preventDefault) e.preventDefault(); st.setupRow = (st.setupRow + 1) % 6; flBeep(420, 0.04, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (left && st.setupRow < 5) { if (e.preventDefault) e.preventDefault(); cycleSetupRow(st.setupRow, -1); return true; }
        if (right && st.setupRow < 5) { if (e.preventDefault) e.preventDefault(); cycleSetupRow(st.setupRow, 1); return true; }
        if (ok) {
          if (e.preventDefault) e.preventDefault();
          if (st.setupRow === 5) advanceSetup();
          else cycleSetupRow(st.setupRow, 1);
          return true;
        }
        return true;
      }

      if (st.phase === 'level') {
        if (left) { if (e.preventDefault) e.preventDefault(); st.levelIdx = (st.levelIdx + FL_LEVELS.length - 1) % FL_LEVELS.length; flBeep(440, 0.05, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (right) { if (e.preventDefault) e.preventDefault(); st.levelIdx = (st.levelIdx + 1) % FL_LEVELS.length; flBeep(440, 0.05, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (up) { if (e.preventDefault) e.preventDefault(); st.levelIdx = (st.levelIdx + 3) % FL_LEVELS.length; flBeep(440, 0.05, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (down) { if (e.preventDefault) e.preventDefault(); st.levelIdx = (st.levelIdx + 3) % FL_LEVELS.length; flBeep(440, 0.05, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (ok) { if (e.preventDefault) e.preventDefault(); launchLevel(); return true; }
        return true;
      }

      if (st.phase === 'play') {
        if (code === 48 || code === 96) {
          if (e.preventDefault) e.preventDefault();
          var q0 = st.questions[st.qIdx];
          if (q0) flSpeak(q0.speak, true);
          return true;
        }
        if (code >= 49 && code <= 52) {
          if (e.preventDefault) e.preventDefault();
          submitAnswer(code - 49);
          return true;
        }
        if (left) { if (e.preventDefault) e.preventDefault(); st.focusOptIdx = st.focusOptIdx === 4 ? 0 : (st.focusOptIdx % 2 === 1 ? st.focusOptIdx - 1 : st.focusOptIdx + 1); flBeep(420, 0.04, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (right) { if (e.preventDefault) e.preventDefault(); st.focusOptIdx = st.focusOptIdx === 4 ? 1 : (st.focusOptIdx % 2 === 0 ? st.focusOptIdx + 1 : st.focusOptIdx - 1); flBeep(420, 0.04, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (up) {
          if (e.preventDefault) e.preventDefault();
          if (st.focusOptIdx >= 2 && st.focusOptIdx <= 3) st.focusOptIdx -= 2;
          else if (st.focusOptIdx <= 1) st.focusOptIdx = 4;
          else st.focusOptIdx = 2;
          flBeep(420, 0.04, 'sine', 0.05);
          renderFlemishScreen();
          return true;
        }
        if (down) {
          if (e.preventDefault) e.preventDefault();
          if (st.focusOptIdx === 4) st.focusOptIdx = 0;
          else if (st.focusOptIdx <= 1) st.focusOptIdx += 2;
          else st.focusOptIdx -= 2;
          flBeep(420, 0.04, 'sine', 0.05);
          renderFlemishScreen();
          return true;
        }
        if (ok) {
          if (e.preventDefault) e.preventDefault();
          if (st.focusOptIdx === 4) {
            var qSpeak = st.questions[st.qIdx];
            if (qSpeak) flSpeak(qSpeak.speak, true);
          } else {
            submitAnswer(st.focusOptIdx);
          }
          return true;
        }
        return true;
      }

      if (st.phase === 'finish') {
        if (left) { if (e.preventDefault) e.preventDefault(); st.focusOptIdx = (st.focusOptIdx + 2) % 3; flBeep(420, 0.04, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (right) { if (e.preventDefault) e.preventDefault(); st.focusOptIdx = (st.focusOptIdx + 1) % 3; flBeep(420, 0.04, 'sine', 0.05); renderFlemishScreen(); return true; }
        if (ok) {
          if (e.preventDefault) e.preventDefault();
          if (st.focusOptIdx === 0) { st.levelIdx = (st.levelIdx + 1) % FL_LEVELS.length; launchLevel(); }
          else if (st.focusOptIdx === 1) { launchLevel(); }
          else { st.phase = 'setup'; st.setupPlayerIdx = 0; st.setupRow = 0; renderFlemishScreen(); }
          return true;
        }
        return true;
      }
      return false;
    };
  }

  function closeFlemishGame() {
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    FL_STATE = null;
  }

  window.startFlemishGame = startFlemishGame;
  window.closeFlemishGame = closeFlemishGame;
})();
