(() => {
  'use strict';

  /* ---------------------------------------------------------------
     1. Two-state Theme Toggle (mirrors dark-mode-toggle guidance)
  --------------------------------------------------------------- */
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  const themeToggle = document.getElementById('theme-toggle');
  const mqlDark = window.matchMedia('(prefers-color-scheme: dark)');

  const systemScheme = () => (mqlDark.matches ? 'dark' : 'light');
  const currentStored = () => {
    const val = metaScheme.content;
    return val === 'light' || val === 'dark' ? val : null;
  };
  const renderedScheme = () => currentStored() ?? systemScheme();

  const updateThemeLabel = () => {
    const next = renderedScheme() === 'dark' ? 'light' : 'dark';
    themeToggle.setAttribute('aria-label', `Switch to ${next} theme`);
  };

  const applyStoredTheme = (value) => {
    if (value === 'light' || value === 'dark') {
      metaScheme.content = value;
      try { localStorage.setItem('color-scheme', value); } catch {}
    } else {
      metaScheme.content = 'light dark';
      try { localStorage.removeItem('color-scheme'); } catch {}
    }
    updateThemeLabel();
  };

  themeToggle.addEventListener('click', () => {
    const target = renderedScheme() === 'dark' ? 'light' : 'dark';
    // Undo override when toggling back to current system preference
    if (target === systemScheme()) {
      applyStoredTheme(null);
    } else {
      applyStoredTheme(target);
    }
  });

  mqlDark.addEventListener('change', updateThemeLabel);
  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') {
      metaScheme.content = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'light dark';
      updateThemeLabel();
    }
  });
  updateThemeLabel();

  /* ---------------------------------------------------------------
     2. Responsive Navbar (measurement-driven is-wide + popover sync)
  --------------------------------------------------------------- */
  const header = document.getElementById('site-header');
  const headerInner = document.getElementById('header-inner');
  const siteMenu = document.getElementById('site-menu');
  let lastCollapsedWidth = 0;

  const updateHeaderScroll = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 12);
  };
  window.addEventListener('scroll', updateHeaderScroll, { passive: true });
  updateHeaderScroll();

  const measureNav = () => {
    const wasOpen = siteMenu.matches && (() => {
      try { return siteMenu.matches(':popover-open'); } catch { return false; }
    })();

    header.classList.add('is-measuring');
    const wasWide = header.classList.contains('is-wide');
    const widthNow = header.clientWidth;

    // Avoid thrashing while collapsed unless container grew
    if (!wasWide && widthNow <= lastCollapsedWidth && lastCollapsedWidth > 0) {
      requestAnimationFrame(() => header.classList.remove('is-measuring'));
      return;
    }

    header.classList.add('is-wide');
    siteMenu.removeAttribute('popover');

    const fits = headerInner.scrollWidth <= headerInner.clientWidth + 1;
    if (fits) {
      lastCollapsedWidth = 0;
    } else {
      header.classList.remove('is-wide');
      siteMenu.setAttribute('popover', 'auto');
      lastCollapsedWidth = widthNow;
      if (wasOpen && typeof siteMenu.showPopover === 'function') {
        try { siteMenu.showPopover(); } catch {}
      }
    }
    requestAnimationFrame(() => header.classList.remove('is-measuring'));
  };

  // Close mobile popover when clicking an anchor link inside it
  siteMenu.addEventListener('click', (e) => {
    if (e.target.closest('a') && !header.classList.contains('is-wide')) {
      if (typeof siteMenu.hidePopover === 'function') {
        try { siteMenu.hidePopover(); } catch {}
      }
    }
  });

  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(measureNav);
    ro.observe(header);
    ro.observe(siteMenu);
  }
  window.addEventListener('resize', measureNav, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(measureNav);
  }
  measureNav();

  /* ---------------------------------------------------------------
     3. Scrollspy (single active section underline + aria-current)
  --------------------------------------------------------------- */
  const navLinks = [...siteMenu.querySelectorAll('a[href^="#"]')].filter((l) => !l.closest('.mobile-cta-item'));
  const spySections = navLinks
    .map((l) => ({ link: l, el: document.querySelector(l.getAttribute('href')) }))
    .filter((item) => item.el);

  let spyTicking = false;
  const updateScrollSpy = () => {
    spyTicking = false;
    const markerY = window.innerHeight * 0.32;
    let activeItem = null;
    for (const item of spySections) {
      const rect = item.el.getBoundingClientRect();
      if (rect.top <= markerY && rect.bottom > markerY) {
        activeItem = item;
        break;
      }
    }
    if (!activeItem && spySections.length) {
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48;
      if (atBottom) activeItem = spySections[spySections.length - 1];
    }
    spySections.forEach(({ link }) => {
      const active = activeItem && link === activeItem.link;
      link.classList.toggle('is-active', Boolean(active));
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  };

  window.addEventListener('scroll', () => {
    if (!spyTicking) {
      spyTicking = true;
      requestAnimationFrame(updateScrollSpy);
    }
  }, { passive: true });
  window.addEventListener('resize', updateScrollSpy, { passive: true });
  updateScrollSpy();

  /* ---------------------------------------------------------------
     4. Scroll-entry reveal fallback when view() timeline unsupported
  --------------------------------------------------------------- */
  if (!(CSS.supports && CSS.supports('(animation-timeline: view()) and (animation-range: entry)')) &&
      window.matchMedia('(prefers-reduced-motion: no-preference)').matches &&
      'IntersectionObserver' in window) {
    const revealEls = document.querySelectorAll('.reveal');
    revealEls.forEach((el) => el.classList.add('reveal-fallback'));
    const roReveal = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });
    revealEls.forEach((el) => roReveal.observe(el));
  }

  /* ---------------------------------------------------------------
     5. Accessible Copy Button (Invoker Commands + click fallback)
  --------------------------------------------------------------- */
  const copyTimers = new WeakMap();
  let lastCopyMsg = '';

  function legacyCopy(text) {
    const prev = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.className = 'copy-fallback-field';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      prev?.focus({ preventScroll: true });
    }
  }

  function reportCopy(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastCopyMsg) message += '\u00A0';
    lastCopyMsg = message;
    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => {
      if (tip) tip.textContent = message;
    });
    copyTimers.set(button, setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 2000));
  }

  async function performCopy(button, target) {
    const text = target.matches('input, textarea') ? target.value : target.innerText.trim();
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (!legacyCopy(text)) {
        throw new Error('Copy unavailable');
      }
      reportCopy(button, true);
    } catch {
      if (legacyCopy(text)) reportCopy(button, true);
      else reportCopy(button, false);
    }
  }

  if ('CommandEvent' in window) {
    document.addEventListener('command', (event) => {
      if (event.command === '--copy' && event.source && event.target) {
        performCopy(event.source, event.target);
      }
    }, true);
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const btn = event.target.closest('button[command="--copy"]');
      if (!btn) return;
      const target = document.getElementById(btn.getAttribute('commandfor'));
      if (target) performCopy(btn, target);
    });
  }

  /* ---------------------------------------------------------------
     6. Accessible Tab Controllers (with arrow keys + beforematch)
  --------------------------------------------------------------- */
  function initTabs(groupName, onSelect) {
    const list = document.querySelector(`[data-tabs="${groupName}"]`);
    if (!list) return;
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panels = [...document.querySelectorAll(`[data-panel="${groupName}"]`)];

    const selectTab = (activeTab, focusIt = false) => {
      tabs.forEach((tab, idx) => {
        const selected = tab === activeTab;
        tab.setAttribute('aria-selected', String(selected));
        tab.toggleAttribute('focusgroupstart', selected);
        tab.setAttribute('tabindex', selected ? '0' : '-1');
        const panel = panels[idx];
        if (panel) {
          if (selected) {
            panel.removeAttribute('hidden');
            if (!panel.querySelector('a, button, input, textarea, [tabindex="0"]')) {
              panel.setAttribute('tabindex', '0');
            }
          } else {
            panel.setAttribute('hidden', 'until-found');
            panel.removeAttribute('tabindex');
          }
        }
      });
      if (focusIt) activeTab.focus();
      activeTab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      if (onSelect) onSelect(activeTab);
    };

    tabs.forEach((tab, idx) => {
      tab.setAttribute('tabindex', tab.getAttribute('aria-selected') === 'true' ? '0' : '-1');
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (e) => {
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabs.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          selectTab(tabs[nextIdx], true);
        }
      });
    });

    panels.forEach((panel, idx) => {
      panel.addEventListener('beforematch', () => selectTab(tabs[idx]));
    });
  }

  initTabs('pg');
  initTabs('fw');

  /* ---------------------------------------------------------------
     7. Hero Install Package Manager Switcher
  --------------------------------------------------------------- */
  const pmCmds = {
    pip: 'pip install pywind-css',
    uv: 'uv add pywind-css',
    poetry: 'poetry add pywind-css',
  };
  const installCmdEl = document.getElementById('hero-install-cmd');
  const pmTabs = [...document.querySelectorAll('.install-tab')];
  pmTabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => {
      pmTabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      installCmdEl.textContent = pmCmds[tab.dataset.pm] || pmCmds.pip;
    });
    tab.addEventListener('keydown', (e) => {
      let next = -1;
      if (e.key === 'ArrowRight') next = (idx + 1) % pmTabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + pmTabs.length) % pmTabs.length;
      if (next >= 0) {
        e.preventDefault();
        pmTabs[next].click();
        pmTabs[next].focus();
      }
    });
  });

  /* ---------------------------------------------------------------
     8. Native Dialog (Release Spec & Roadmap + closedby fallback)
  --------------------------------------------------------------- */
  const specDialog = document.getElementById('spec-dialog');
  const openSpecBtn = document.getElementById('open-spec-btn');
  openSpecBtn.addEventListener('click', () => specDialog.showModal());

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    specDialog.addEventListener('click', (e) => {
      if (e.target === specDialog) {
        const rect = specDialog.getBoundingClientRect();
        const inside = e.clientX >= rect.left && e.clientX <= rect.right &&
                       e.clientY >= rect.top && e.clientY <= rect.bottom;
        if (!inside) specDialog.close();
      }
    });
  }

  /* ---------------------------------------------------------------
     9. Lightweight Client-Side PyWind Utility Compiler (Safe Scoped)
  --------------------------------------------------------------- */
  const COLORS = {
    'white': '#ffffff',
    'black': '#0f1419',
    'transparent': 'transparent',
    'slate-50': '#f8fafc', 'slate-100': '#f1f5f9', 'slate-200': '#e2e8f0',
    'slate-300': '#cbd5e1', 'slate-500': '#64748b', 'slate-600': '#475569',
    'slate-700': '#334155', 'slate-800': '#1e293b', 'slate-900': '#0f172a',
    'slate-950': '#020617',
    'teal-50': '#f0fdfa', 'teal-100': '#ccfbf1', 'teal-600': '#0d7490',
    'teal-700': '#0b6680', 'teal-800': '#0a5064', 'teal-900': '#134e4a',
    'sky-50': '#f0f9ff', 'sky-600': '#0284c7', 'sky-700': '#0369a1',
    'cyan-500': '#06b6d4', 'cyan-700': '#0e7490',
    'amber-50': '#fffbeb', 'amber-100': '#fef3c7', 'amber-500': '#d97706',
    'amber-600': '#b45309', 'amber-700': '#92400e', 'amber-800': '#78350f',
    'emerald-50': '#ecfdf5', 'emerald-600': '#059669', 'emerald-700': '#047857',
    'rose-50': '#fff1f2', 'rose-600': '#e11d48', 'rose-700': '#be123c',
    'red-600': '#dc2626', 'blue-600': '#2563eb', 'indigo-600': '#4f46e5',
  };

  const SPACING = {
    '0': '0px', '0.5': '0.125rem', '1': '0.25rem', '1.5': '0.375rem',
    '2': '0.5rem', '2.5': '0.625rem', '3': '0.75rem', '3.5': '0.875rem',
    '4': '1rem', '5': '1.25rem', '6': '1.5rem', '7': '1.75rem',
    '8': '2rem', '10': '2.5rem', '12': '3rem', '14': '3.5rem', '16': '4rem',
  };

  const RADII = {
    'none': '0px', 'sm': '0.125rem', '': '0.25rem', 'md': '0.375rem',
    'lg': '0.5rem', 'xl': '0.75rem', '2xl': '1rem', '3xl': '1.5rem',
    'full': '9999px',
  };

  const SHADOWS = {
    'none': 'none',
    'sm': '0 1px 2px rgba(15, 23, 42, 0.08)',
    '': '0 1px 3px rgba(15, 23, 42, 0.12), 0 1px 2px rgba(15, 23, 42, 0.08)',
    'md': '0 6px 16px -4px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08)',
    'lg': '0 12px 26px -6px rgba(15, 23, 42, 0.20), 0 4px 10px rgba(15, 23, 42, 0.08)',
    'xl': '0 22px 44px -12px rgba(15, 23, 42, 0.28), 0 6px 14px rgba(15, 23, 42, 0.08)',
  };

  const MAX_W = {
    'xs': '20rem', 'sm': '24rem', 'md': '28rem', 'lg': '32rem',
    'xl': '36rem', '2xl': '42rem', 'full': '100%',
  };

  const FONT_SIZES = {
    'xs': ['0.75rem', '1rem'], 'sm': ['0.875rem', '1.25rem'],
    'base': ['1rem', '1.5rem'], 'lg': ['1.125rem', '1.75rem'],
    'xl': ['1.25rem', '1.75rem'], '2xl': ['1.5rem', '2rem'],
    '3xl': ['1.875rem', '2.25rem'],
  };

  const FONT_WEIGHTS = {
    'normal': '400', 'medium': '500', 'semibold': '600',
    'bold': '700', 'extrabold': '800',
  };

  function safeArb(raw) {
    if (!raw || /[;{}<>()\\]/.test(raw) || /url/i.test(raw)) return null;
    return raw.replace(/_/g, ' ');
  }

  function resolveColor(key) {
    if (key in COLORS) return COLORS[key];
    const m = key.match(/^\[(#?[a-zA-Z0-9,%.+-]+)\]$/);
    if (m) return safeArb(m[1]);
    return null;
  }

  function resolveSpacing(key) {
    if (key in SPACING) return SPACING[key];
    const m = key.match(/^\[(.+)\]$/);
    if (m) return safeArb(m[1]);
    return null;
  }

  function resolveBaseUtility(tok) {
    const staticMap = {
      'block': [['display', 'block']],
      'inline-block': [['display', 'inline-block']],
      'inline': [['display', 'inline']],
      'flex': [['display', 'flex']],
      'inline-flex': [['display', 'inline-flex']],
      'grid': [['display', 'grid']],
      'hidden': [['display', 'none']],
      'flex-row': [['flex-direction', 'row']],
      'flex-col': [['flex-direction', 'column']],
      'flex-wrap': [['flex-wrap', 'wrap']],
      'items-start': [['align-items', 'flex-start']],
      'items-center': [['align-items', 'center']],
      'items-end': [['align-items', 'flex-end']],
      'justify-start': [['justify-content', 'flex-start']],
      'justify-center': [['justify-content', 'center']],
      'justify-end': [['justify-content', 'flex-end']],
      'justify-between': [['justify-content', 'space-between']],
      'w-full': [['inline-size', '100%']],
      'w-fit': [['inline-size', 'fit-content']],
      'w-auto': [['inline-size', 'auto']],
      'border': [['border-width', '1px'], ['border-style', 'solid'], ['border-color', 'rgba(100,116,139,0.28)']],
      'border-0': [['border-width', '0px']],
      'border-2': [['border-width', '2px'], ['border-style', 'solid']],
      'border-4': [['border-width', '4px'], ['border-style', 'solid']],
      'text-left': [['text-align', 'left']],
      'text-center': [['text-align', 'center']],
      'text-right': [['text-align', 'right']],
      'uppercase': [['text-transform', 'uppercase']],
      'tracking-tight': [['letter-spacing', '-0.025em']],
      'tracking-wide': [['letter-spacing', '0.04em']],
      'leading-tight': [['line-height', '1.25']],
      'leading-normal': [['line-height', '1.5']],
      'leading-relaxed': [['line-height', '1.625']],
      'font-mono': [['font-family', 'var(--font-mono)']],
      'transition': [['transition', 'all 180ms cubic-bezier(0.2, 0.7, 0.2, 1)']],
    };
    if (staticMap[tok]) return staticMap[tok];

    let m;
    if ((m = tok.match(/^grid-cols-([1-4])$/))) {
      return [['grid-template-columns', `repeat(${m[1]}, minmax(0, 1fr))`]];
    }
    if ((m = tok.match(/^(p|px|py|pt|pb|pl|pr)-(.+)$/))) {
      const val = resolveSpacing(m[2]);
      if (!val) return null;
      const map = {
        p: [['padding', val]],
        px: [['padding-inline', val]],
        py: [['padding-block', val]],
        pt: [['padding-block-start', val]],
        pb: [['padding-block-end', val]],
        pl: [['padding-inline-start', val]],
        pr: [['padding-inline-end', val]],
      };
      return map[m[1]];
    }
    if ((m = tok.match(/^(m|mx|my|mt|mb)-(.+)$/))) {
      const val = m[2] === 'auto' ? 'auto' : resolveSpacing(m[2]);
      if (!val) return null;
      const map = {
        m: [['margin', val]],
        mx: [['margin-inline', val]],
        my: [['margin-block', val]],
        mt: [['margin-block-start', val]],
        mb: [['margin-block-end', val]],
      };
      return map[m[1]];
    }
    if ((m = tok.match(/^gap-(.+)$/))) {
      const val = resolveSpacing(m[1]);
      return val ? [['gap', val]] : null;
    }
    if ((m = tok.match(/^max-w-(.+)$/))) {
      const val = MAX_W[m[1]] || (m[1].startsWith('[') ? safeArb(m[1].slice(1, -1)) : null);
      return val ? [['max-inline-size', val]] : null;
    }
    if ((m = tok.match(/^rounded(?:-(none|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?$/))) {
      const key = m[1] ?? '';
      const val = key in RADII ? RADII[key] : safeArb(key.slice(1, -1));
      return val ? [['border-radius', val]] : null;
    }
    if ((m = tok.match(/^shadow(?:-(none|sm|md|lg|xl))?$/))) {
      const key = m[1] ?? '';
      return [['box-shadow', SHADOWS[key]]];
    }
    if ((m = tok.match(/^bg-(.+)$/))) {
      const c = resolveColor(m[1]);
      return c ? [['background-color', c]] : null;
    }
    if ((m = tok.match(/^border-(.+)$/))) {
      const c = resolveColor(m[1]);
      return c ? [['border-color', c]] : null;
    }
    if ((m = tok.match(/^text-(.+)$/))) {
      if (m[1] in FONT_SIZES) {
        const [fs, lh] = FONT_SIZES[m[1]];
        return [['font-size', fs], ['line-height', lh]];
      }
      const c = resolveColor(m[1]);
      return c ? [['color', c]] : null;
    }
    if ((m = tok.match(/^font-(.+)$/))) {
      return m[1] in FONT_WEIGHTS ? [['font-weight', FONT_WEIGHTS[m[1]]]] : null;
    }
    if ((m = tok.match(/^scale-(\d+)$/))) {
      const s = (parseInt(m[1], 10) / 100).toFixed(2).replace(/\.00$/, '');
      return [['transform', `scale(${s})`]];
    }
    if ((m = tok.match(/^opacity-(\d+)$/))) {
      const o = Math.min(100, parseInt(m[1], 10)) / 100;
      return [['opacity', String(o)]];
    }
    if ((m = tok.match(/^space-y-(.+)$/))) {
      const val = resolveSpacing(m[1]);
      return val ? [['gap', val]] : null;
    }
    return null;
  }

  const cssEscapeClass = (cls) => {
    if (window.CSS && CSS.escape) return CSS.escape(cls);
    return cls.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  };

  function compileClasses(rawString, scopeSelector, options = {}) {
    const tokens = [...new Set(rawString.trim().split(/\s+/).filter(Boolean))];
    const rules = [];
    const unknown = [];
    const minify = Boolean(options.minify);

    for (const fullToken of tokens) {
      const parts = [];
      let buf = '';
      let bracket = 0;
      for (const ch of fullToken) {
        if (ch === '[') bracket++;
        if (ch === ']') bracket--;
        if (ch === ':' && bracket === 0) {
          parts.push(buf);
          buf = '';
        } else {
          buf += ch;
        }
      }
      const base = buf;
      const decls = resolveBaseUtility(base);
      if (!decls) {
        unknown.push(fullToken);
        continue;
      }

      let selector = `${scopeSelector} .${cssEscapeClass(fullToken)}`;
      let wrapDark = false;
      let wrapSm = false;
      let wrapMd = false;

      for (const mod of parts) {
        if (mod === 'hover') selector += ':hover';
        else if (mod === 'focus') selector += ':focus-visible';
        else if (mod === 'dark') wrapDark = true;
        else if (mod === 'sm') wrapSm = true;
        else if (mod === 'md') wrapMd = true;
      }

      if (wrapDark) {
        selector = `${scopeSelector}.preview-dark .${cssEscapeClass(fullToken)}`;
        if (parts.includes('hover')) selector += ':hover';
      }

      const propStr = decls.map(([k, v]) => (minify ? `${k}:${v}` : `  ${k}: ${v};`)).join(minify ? ';' : '\n');
      let rule = minify ? `${selector}{${propStr}}` : `${selector} {\n${propStr}\n}`;

      // Human-readable output strips internal preview scope prefix
      const displaySel = (wrapDark ? `.dark .${cssEscapeClass(fullToken)}` : `.${cssEscapeClass(fullToken)}`) +
        (parts.includes('hover') ? ':hover' : '') +
        (parts.includes('focus') ? ':focus-visible' : '');
      let displayRule = minify ? `${displaySel}{${propStr}}` : `${displaySel} {\n${propStr}\n}`;

      if (wrapSm) {
        rule = `${scopeSelector}.is-wide-bp .${cssEscapeClass(fullToken)}${parts.includes('hover') ? ':hover' : ''} {\n${propStr}\n}`;
        displayRule = `@media (min-width: 40rem) { ${displayRule} }`;
      } else if (wrapMd) {
        rule = `${scopeSelector}.is-wide-bp .${cssEscapeClass(fullToken)}${parts.includes('hover') ? ':hover' : ''} {\n${propStr}\n}`;
        displayRule = `@media (min-width: 48rem) { ${displayRule} }`;
      }

      rules.push({ css: rule, display: displayRule, token: fullToken });
    }

    const scopedStyle = rules.length ? `@layer utilities {\n${rules.map((r) => r.css).join('\n')}\n}` : '';
    const prettyDisplay = rules.length
      ? (minify
          ? `@layer utilities{${rules.map((r) => r.display).join('')}}`
          : `@layer utilities {\n${rules.map((r) => '  ' + r.display.replace(/\n/g, '\n  ')).join('\n\n')}\n}`)
      : '/* Add utility classes to emit CSS */';

    return { scopedStyle, prettyDisplay, count: rules.length, unknown };
  }

  function makeEl(tag, className, text, children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    if (children) node.append(...children);
    return node;
  }

  function renderCssCode(target, code, minify) {
    if (minify) {
      target.textContent = code;
      return;
    }
    const tokenRe = /(\/\*[\s\S]*?\*\/)|(@(?:layer|media|theme))|(\.[a-zA-Z0-9_\\:\[\]#.%+-]+(?:[ \t]+(?:\.[a-zA-Z0-9_\\:\[\]#.%+-]+))?(?::[a-z-]+)?)(?=\s*\{)|([a-z-]+)(?=\s*:)/g;
    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    let match;
    while ((match = tokenRe.exec(code)) !== null) {
      if (match.index > lastIdx) {
        frag.append(document.createTextNode(code.slice(lastIdx, match.index)));
      }
      let cls = '';
      if (match[1]) cls = 'tk-com';
      else if (match[2]) cls = 'tk-at';
      else if (match[3]) cls = 'tk-sel';
      else if (match[4]) cls = 'tk-prop';
      if (cls) frag.append(makeEl('span', cls, match[0]));
      else frag.append(document.createTextNode(match[0]));
      lastIdx = tokenRe.lastIndex;
    }
    if (lastIdx < code.length) {
      frag.append(document.createTextNode(code.slice(lastIdx)));
    }
    target.replaceChildren(frag);
  }

  /* ---------------------------------------------------------------
     10. Wire Hero Live Presets
  --------------------------------------------------------------- */
  const heroPresets = {
    deploy: {
      classes: 'flex flex-col gap-3 p-5 bg-white border rounded-xl shadow-md w-full max-w-sm transition hover:scale-105',
      dark: false,
      render: (cls) => makeEl('div', cls, undefined, [
        makeEl('div', 'pw-preset-row', undefined, [
          makeEl('strong', 'pw-preset-title-dark', 'fast-api-billing'),
          makeEl('span', 'pw-preset-badge-ok', 'deployed'),
        ]),
        makeEl('p', 'pw-preset-copy-dark', undefined, [
          document.createTextNode('Built 42 Jinja templates into '),
          makeEl('code', '', '4.8 KB'),
          document.createTextNode(' gzipped CSS in pure Python.'),
        ]),
        makeEl('div', 'pw-preset-meta', undefined, [
          makeEl('span', '', '0 node modules'),
          makeEl('span', '', '3.9 ms'),
        ]),
      ]),
    },
    notice: {
      classes: 'flex flex-col gap-2 p-5 bg-teal-700 text-white rounded-xl shadow-lg w-full max-w-sm',
      dark: false,
      render: (cls) => makeEl('div', cls, undefined, [
        makeEl('div', 'pw-preset-row-tight', undefined, [
          makeEl('span', 'pw-preset-mono-muted', 'pywind doctor'),
          makeEl('span', 'pw-preset-mono-sm', 'exit 0'),
        ]),
        makeEl('strong', 'pw-preset-title-md', 'All 184 template classes valid'),
        makeEl('span', 'pw-preset-copy-light', 'Zero dynamic f-string gaps or stale CSS output detected.'),
      ]),
    },
    pricing: {
      classes: 'flex flex-col gap-3 p-6 bg-slate-900 text-white border border-slate-700 rounded-2xl shadow-xl w-full max-w-xs',
      dark: true,
      render: (cls) => makeEl('div', cls, undefined, [
        makeEl('span', 'pw-preset-mono-accent', 'MIT LICENSE'),
        makeEl('div', 'pw-preset-row-baseline', undefined, [
          makeEl('strong', 'pw-preset-price', '$0'),
          makeEl('span', 'pw-preset-unit', 'forever · pure Python'),
        ]),
        makeEl('p', 'pw-preset-copy-sm', 'Ship inside commercial FastAPI, Django, and Flask apps with zero Node sidecars.'),
      ]),
    },
  };

  const heroSandbox = document.getElementById('hero-sandbox');
  const heroPreviewArea = document.getElementById('hero-preview-area');
  const heroCssOut = document.getElementById('hero-css-out');
  const heroStats = document.getElementById('hero-compile-stats');
  const heroPresetBtns = [...document.querySelectorAll('[data-hero-preset]')];

  const heroSheet = typeof CSSStyleSheet === 'function' ? new CSSStyleSheet() : null;
  const pgSheet = typeof CSSStyleSheet === 'function' ? new CSSStyleSheet() : null;
  if (heroSheet && pgSheet && Array.isArray(document.adoptedStyleSheets)) {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, heroSheet, pgSheet];
  }

  function applySheet(sheet, cssText) {
    if (sheet && typeof sheet.replaceSync === 'function') {
      sheet.replaceSync(cssText);
    }
  }

  function renderHeroPreset(name) {
    const preset = heroPresets[name] || heroPresets.deploy;
    const t0 = performance.now();
    const compiled = compileClasses(preset.classes, '#hero-sandbox', { minify: false });
    const elapsed = Math.max(0.2, performance.now() - t0).toFixed(1);

    applySheet(heroSheet, compiled.scopedStyle);
    heroPreviewArea.classList.toggle('preview-dark', preset.dark);
    heroSandbox.classList.toggle('preview-dark', preset.dark);
    heroSandbox.replaceChildren(preset.render(preset.classes));
    renderCssCode(heroCssOut, compiled.prettyDisplay, false);
    heroStats.textContent = `${compiled.count} utilities · ${elapsed} ms`;

    heroPresetBtns.forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.heroPreset === name));
    });
  }

  heroPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => renderHeroPreset(btn.dataset.heroPreset));
  });
  renderHeroPreset('deploy');

  /* ---------------------------------------------------------------
     11. Wire Interactive Playground
  --------------------------------------------------------------- */
  const pgInput = document.getElementById('pg-class-input');
  const pgTarget = document.getElementById('pg-target');
  const pgSandbox = document.getElementById('pg-sandbox');
  const pgWrap = document.getElementById('pg-preview-wrap');
  const pgViewport = document.getElementById('pg-viewport');
  const pgCssCode = document.getElementById('pg-css-code');
  const pgStats = document.getElementById('pg-stats');
  const pgUnknown = document.getElementById('pg-unknown');
  const pgDarkBtn = document.getElementById('pg-dark-toggle');
  const pgMobileBtn = document.getElementById('pg-mobile-toggle');
  const pgMinifyBtn = document.getElementById('pg-minify-toggle');
  const pgResetBtn = document.getElementById('pg-reset-btn');
  const pgChips = [...document.querySelectorAll('.token-chip')];
  const DEFAULT_PG_CLASSES = 'flex flex-col gap-3 p-6 bg-white dark:bg-slate-900 border rounded-xl shadow-md max-w-sm';

  let pgMinify = false;

  function syncPlayground() {
    const raw = pgInput.value;
    const tokens = raw.trim().split(/\s+/).filter(Boolean);
    const activeSet = new Set(tokens);
    const compiled = compileClasses(raw, '#pg-sandbox', { minify: pgMinify });

    applySheet(pgSheet, compiled.scopedStyle);
    pgTarget.className = raw;

    const hasExplicitTextColor = tokens.some((t) => /^text-(?!xs|sm|base|lg|xl|2xl|3xl|left|center|right)/.test(t));
    const isDarkPreview = pgWrap.classList.contains('preview-dark');
    pgTarget.classList.remove('pg-ink-dark-bg', 'pg-ink-vivid-bg', 'pg-ink-light-bg');
    if (!hasExplicitTextColor) {
      if (isDarkPreview && activeSet.has('dark:bg-slate-900')) {
        pgTarget.classList.add('pg-ink-dark-bg');
      } else if (activeSet.has('bg-slate-900') || activeSet.has('bg-teal-700')) {
        pgTarget.classList.add('pg-ink-vivid-bg');
      } else {
        pgTarget.classList.add('pg-ink-light-bg');
      }
    }

    pgCssCode.classList.toggle('is-minified', pgMinify);
    renderCssCode(pgCssCode, compiled.prettyDisplay, pgMinify);
    pgStats.textContent = `${compiled.count} rules · ${compiled.prettyDisplay.length} bytes`;
    if (compiled.unknown.length) {
      pgUnknown.className = 'pg-note-warn';
      pgUnknown.textContent = `Simulated subset skipped: ${compiled.unknown.slice(0, 3).join(', ')}`;
    } else {
      pgUnknown.className = '';
      pgUnknown.textContent = '0 unresolved tokens';
    }

    pgChips.forEach((chip) => {
      chip.setAttribute('aria-pressed', String(activeSet.has(chip.dataset.tok)));
    });
  }

  pgChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const tok = chip.dataset.tok;
      const group = chip.dataset.group;
      let list = pgInput.value.trim().split(/\s+/).filter(Boolean);
      const alreadyActive = list.includes(tok);
      if (group) {
        const siblings = new Set(
          pgChips.filter((c) => c.dataset.group === group).map((c) => c.dataset.tok)
        );
        list = list.filter((item) => !siblings.has(item));
      } else if (alreadyActive) {
        list = list.filter((item) => item !== tok);
      }
      if (!alreadyActive) list.push(tok);
      pgInput.value = list.join(' ');
      syncPlayground();
    });
  });

  pgInput.addEventListener('input', syncPlayground);

  pgDarkBtn.addEventListener('click', () => {
    const next = pgDarkBtn.getAttribute('aria-pressed') !== 'true';
    pgDarkBtn.setAttribute('aria-pressed', String(next));
    pgWrap.classList.toggle('preview-dark', next);
    pgSandbox.classList.toggle('preview-dark', next);
    syncPlayground();
  });

  pgMobileBtn.addEventListener('click', () => {
    const next = pgMobileBtn.getAttribute('aria-pressed') !== 'true';
    pgMobileBtn.setAttribute('aria-pressed', String(next));
    pgViewport.classList.toggle('is-mobile', next);
    pgSandbox.classList.toggle('is-wide-bp', !next);
  });

  pgMinifyBtn.addEventListener('click', () => {
    pgMinify = !pgMinify;
    pgMinifyBtn.setAttribute('aria-pressed', String(pgMinify));
    syncPlayground();
  });

  pgResetBtn.addEventListener('click', () => {
    pgInput.value = DEFAULT_PG_CLASSES;
    syncPlayground();
  });

  pgSandbox.classList.add('is-wide-bp');
  syncPlayground();
})();
