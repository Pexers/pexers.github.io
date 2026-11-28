// Mobile sidebar: the hamburger opens it; the overlay, Escape or a nav link closes it.
// The current page link is highlighted server-side (aria-current in _layouts/default.html).
(() => {
    const mobile = window.matchMedia('(max-width: 768px)'); // keep in sync with $mobile in _sass/_layout.scss
    const hamburger = document.getElementById('hamburger-toggle');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (!hamburger || !sidebar || !overlay) return;

    const navLinks = sidebar.querySelectorAll('.nav-link');
    let isOpen = false;

    function setOpen(open) {
        if (open === isOpen) return;
        isOpen = open;
        sidebar.classList.toggle('sidebar-open', open);
        overlay.classList.toggle('overlay-active', open);
        hamburger.setAttribute('aria-expanded', String(open));
        overlay.setAttribute('aria-hidden', String(!open));
        if (mobile.matches) (open ? navLinks[0] : hamburger)?.focus();
    }

    // Keep Tab focus inside the open sidebar
    function trapFocus(event) {
        const focusable = sidebar.querySelectorAll('a, button, [tabindex]:not([tabindex="-1"])');
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    hamburger.addEventListener('click', () => setOpen(!isOpen));
    overlay.addEventListener('click', () => setOpen(false));
    navLinks.forEach(link => link.addEventListener('click', () => setOpen(false)));

    document.addEventListener('keydown', event => {
        if (!isOpen) return;
        if (event.key === 'Escape') setOpen(false);
        else if (event.key === 'Tab' && mobile.matches) trapFocus(event);
    });

    mobile.addEventListener('change', event => {
        if (!event.matches) setOpen(false);
    });
})();
