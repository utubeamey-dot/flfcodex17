(() => {
  'use strict';

  const header = document.getElementById('site-header');
  const toggle = document.getElementById('mobile-menu-toggle');
  const menu = document.getElementById('mobile-menu');

  if (header) {
    let ticked = false;
    const syncHeader = () => {
      ticked = false;
      header.classList.toggle('is-scrolled', window.scrollY > 24);
    };
    window.addEventListener(
      'scroll',
      () => {
        if (!ticked) {
          ticked = true;
          requestAnimationFrame(syncHeader);
        }
      },
      { passive: true }
    );
    syncHeader();
  }

  const reveals = document.querySelectorAll('.reveal-item');
  if (reveals.length && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.remove('is-pending');
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px 6%' });
    for (const item of reveals) {
      if (item.getBoundingClientRect().top < innerHeight) continue;
      item.classList.add('is-pending');
      observer.observe(item);
    }
  }
  if (!toggle || !menu) return;

  const setOpen = (open) => {
    menu.hidden = !open;
    if (open) menu.querySelector('a')?.focus({preventScroll: true});
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close' : 'Menu';
  };

  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    setOpen(menu.hidden);
  });

  document.addEventListener('focusin', event => {
    if (!menu.hidden && event.target !== toggle && !menu.contains(event.target)) setOpen(false);
  });

  menu.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setOpen(false));
  });

  document.addEventListener('click', (event) => {
    if (menu.hidden) return;
    if (!menu.contains(event.target) && event.target !== toggle) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      setOpen(false);
      toggle.focus();
      event.stopPropagation();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 960 && !menu.hidden) {
      setOpen(false);
    }
  });
})();
